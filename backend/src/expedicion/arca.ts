import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import forge from 'node-forge';
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { settings } from '../db/schema';

/**
 * Cliente de factura electrónica de ARCA (ex AFIP): WSAA para autenticarse y WSFEv1 para pedir CAE.
 *
 * Configuración por variables de entorno (nunca en el repositorio):
 *   ARCA_ENV=homologacion|produccion   ARCA_CUIT=20123456789
 *   ARCA_CERT_PATH / ARCA_CERT (PEM del certificado)   ARCA_KEY_PATH / ARCA_KEY (PEM de la clave privada)
 */
const URLS = {
  homologacion: { wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx' },
  produccion: { wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms', wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx' },
};
const FE_NS = 'http://ar.gov.afip.dif.FEV1/';

/** Códigos de alícuota de IVA de ARCA. */
export const IVA_IDS: Record<string, number> = { '0': 3, '10.5': 4, '21': 5, '27': 6, '5': 8, '2.5': 9 };

export type FeVoucher = {
  pointOfSale: number;
  voucherType: number;
  number: number;
  concept: 1 | 2 | 3; // 1 productos, 2 servicios, 3 ambos
  docType: number;
  docNumber: string;
  issueDate: string; // AAAA-MM-DD
  ivaCondition: number;
  currency: 'PES' | 'DOL';
  rate: number;
  net: number;
  exempt: number;
  vat: { id: number; base: number; amount: number }[];
  total: number;
  serviceFrom?: string;
  serviceTo?: string;
  paymentDue?: string;
};

export type FeResult = { result: 'A' | 'R' | 'P'; cae: string | null; caeDue: string | null; messages: string[] };

const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ymd = (d: string) => d.replace(/-/g, '');
const fromYmd = (d: string | undefined) => (d && d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : null);
const n2 = (v: number) => v.toFixed(2);
const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** Arma el XML de FECAESolicitar para un comprobante. Se exporta para poder probarlo sin red. */
export function buildFecaeRequest(auth: { token: string; sign: string; cuit: string }, v: FeVoucher) {
  const iva = v.vat.length
    ? `<ar:Iva>${v.vat.map((a) => `<ar:AlicIva><ar:Id>${a.id}</ar:Id><ar:BaseImp>${n2(a.base)}</ar:BaseImp><ar:Importe>${n2(a.amount)}</ar:Importe></ar:AlicIva>`).join('')}</ar:Iva>`
    : '';
  const vatTotal = v.vat.reduce((s, a) => s + a.amount, 0);
  const services = v.concept !== 1
    ? `<ar:FchServDesde>${ymd(v.serviceFrom ?? v.issueDate)}</ar:FchServDesde><ar:FchServHasta>${ymd(v.serviceTo ?? v.issueDate)}</ar:FchServHasta><ar:FchVtoPago>${ymd(v.paymentDue ?? v.issueDate)}</ar:FchVtoPago>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="${FE_NS}">
<soapenv:Body><ar:FECAESolicitar>
<ar:Auth><ar:Token>${esc(auth.token)}</ar:Token><ar:Sign>${esc(auth.sign)}</ar:Sign><ar:Cuit>${auth.cuit}</ar:Cuit></ar:Auth>
<ar:FeCAEReq>
<ar:FeCabReq><ar:CantReg>1</ar:CantReg><ar:PtoVta>${v.pointOfSale}</ar:PtoVta><ar:CbteTipo>${v.voucherType}</ar:CbteTipo></ar:FeCabReq>
<ar:FeDetReq><ar:FECAEDetRequest>
<ar:Concepto>${v.concept}</ar:Concepto><ar:DocTipo>${v.docType}</ar:DocTipo><ar:DocNro>${v.docNumber.replace(/\D/g, '') || '0'}</ar:DocNro>
<ar:CbteDesde>${v.number}</ar:CbteDesde><ar:CbteHasta>${v.number}</ar:CbteHasta><ar:CbteFch>${ymd(v.issueDate)}</ar:CbteFch>
<ar:ImpTotal>${n2(v.total)}</ar:ImpTotal><ar:ImpTotConc>0.00</ar:ImpTotConc><ar:ImpNeto>${n2(v.net)}</ar:ImpNeto><ar:ImpOpEx>${n2(v.exempt)}</ar:ImpOpEx>
<ar:ImpTrib>0.00</ar:ImpTrib><ar:ImpIVA>${n2(vatTotal)}</ar:ImpIVA>${services}
<ar:MonId>${v.currency}</ar:MonId><ar:MonCotiz>${v.rate}</ar:MonCotiz>
<ar:CondicionIVAReceptorId>${v.ivaCondition}</ar:CondicionIVAReceptorId>${iva}
</ar:FECAEDetRequest></ar:FeDetReq>
</ar:FeCAEReq>
</ar:FECAESolicitar></soapenv:Body></soapenv:Envelope>`;
}

/** Interpreta la respuesta de FECAESolicitar. */
export function parseFecaeResponse(xml: string): FeResult {
  const body = parser.parse(xml)?.Envelope?.Body;
  const fault = body?.Fault;
  if (fault) return { result: 'R', cae: null, caeDue: null, messages: [String(fault.faultstring ?? 'Error SOAP')] };
  const r = body?.FECAESolicitarResponse?.FECAESolicitarResult ?? {};
  const det = asArray(r.FeDetResp?.FECAEDetResponse)[0] ?? {};
  const messages = [
    ...asArray(r.Errors?.Err).map((e: any) => `Error ${e.Code}: ${e.Msg}`),
    ...asArray(det.Observaciones?.Obs).map((o: any) => `Obs ${o.Code}: ${o.Msg}`),
  ];
  const result = (det.Resultado ?? r.FeCabResp?.Resultado ?? 'R') as FeResult['result'];
  return { result, cae: det.CAE || null, caeDue: fromYmd(det.CAEFchVto), messages };
}

@Injectable()
export class ArcaClient {
  private readonly log = new Logger('ARCA');
  constructor(@Inject(DB) private readonly db: Db) {}

  get env(): 'homologacion' | 'produccion' {
    return process.env.ARCA_ENV === 'produccion' ? 'produccion' : 'homologacion';
  }

  private pem(name: 'CERT' | 'KEY') {
    const inline = process.env[`ARCA_${name}`];
    if (inline) return inline.replace(/\\n/g, '\n');
    const path = process.env[`ARCA_${name}_PATH`];
    return path ? readFileSync(path, 'utf8') : null;
  }

  status() {
    const missing = [!process.env.ARCA_CUIT && 'ARCA_CUIT', !this.pem('CERT') && 'ARCA_CERT', !this.pem('KEY') && 'ARCA_KEY'].filter(Boolean);
    return { env: this.env, configured: missing.length === 0, missing, cuit: process.env.ARCA_CUIT ?? null };
  }

  private requireConfig() {
    const s = this.status();
    if (!s.configured) throw new ServiceUnavailableException(`Factura electrónica no configurada: faltan ${s.missing.join(', ')}`);
    return { cuit: process.env.ARCA_CUIT!.replace(/\D/g, ''), cert: this.pem('CERT')!, key: this.pem('KEY')! };
  }

  /** Firma el TRA en CMS (PKCS#7) con el certificado, como pide WSAA. */
  private signTra(cert: string, key: string) {
    const now = Date.now();
    const iso = (t: number) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const tra = `<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header><uniqueId>${Math.floor(now / 1000)}</uniqueId><generationTime>${iso(now - 600_000)}</generationTime><expirationTime>${iso(now + 600_000)}</expirationTime></header><service>wsfe</service></loginTicketRequest>`;
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(tra, 'utf8');
    const certificate = forge.pki.certificateFromPem(cert);
    p7.addCertificate(certificate);
    p7.addSigner({
      key: forge.pki.privateKeyFromPem(key),
      certificate,
      digestAlgorithm: forge.pki.oids.sha256,
      authenticatedAttributes: [
        { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
        { type: forge.pki.oids.messageDigest },
        { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
      ],
    });
    p7.sign();
    return forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes());
  }

  private async soap(url: string, action: string, xml: string) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: action }, body: xml, signal: AbortSignal.timeout(30_000) });
    const text = await res.text();
    if (!res.ok && !text.includes('Fault')) throw new ServiceUnavailableException(`ARCA respondió ${res.status}`);
    return text;
  }

  /** Obtiene (o reutiliza) el ticket de acceso; WSAA no da uno nuevo mientras el anterior siga vigente. */
  private async ticket() {
    const cfg = this.requireConfig();
    const key = `arcaTicket:${this.env}`;
    const [cached] = await this.db.select().from(settings).where(eq(settings.key, key));
    const ta = cached?.value as { token: string; sign: string; expires: string } | undefined;
    if (ta && new Date(ta.expires).getTime() - Date.now() > 300_000) return { ...ta, cuit: cfg.cuit };
    const cms = this.signTra(cfg.cert, cfg.key);
    const xml = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"><soapenv:Body><wsaa:loginCms><wsaa:in0>${cms}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`;
    const res = parser.parse(await this.soap(URLS[this.env].wsaa, '', xml))?.Envelope?.Body;
    if (res?.Fault) throw new ServiceUnavailableException(`WSAA: ${res.Fault.faultstring}`);
    const login = parser.parse(res?.loginCmsResponse?.loginCmsReturn ?? '')?.loginTicketResponse;
    if (!login?.credentials) throw new ServiceUnavailableException('WSAA no devolvió credenciales');
    const value = { token: login.credentials.token, sign: login.credentials.sign, expires: login.header.expirationTime };
    await this.db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    this.log.log(`Ticket de acceso obtenido (${this.env}), vence ${value.expires}`);
    return { ...value, cuit: cfg.cuit };
  }

  /** Valida la configuración y deja el ticket de acceso en caché antes de una operación. */
  async prepare() {
    await this.ticket();
  }

  async lastAuthorized(pointOfSale: number, voucherType: number) {
    const t = await this.ticket();
    const xml = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="${FE_NS}"><soapenv:Body><ar:FECompUltimoAutorizado><ar:Auth><ar:Token>${esc(t.token)}</ar:Token><ar:Sign>${esc(t.sign)}</ar:Sign><ar:Cuit>${t.cuit}</ar:Cuit></ar:Auth><ar:PtoVta>${pointOfSale}</ar:PtoVta><ar:CbteTipo>${voucherType}</ar:CbteTipo></ar:FECompUltimoAutorizado></soapenv:Body></soapenv:Envelope>`;
    const r = parser.parse(await this.soap(URLS[this.env].wsfe, `${FE_NS}FECompUltimoAutorizado`, xml))?.Envelope?.Body?.FECompUltimoAutorizadoResponse?.FECompUltimoAutorizadoResult;
    const err = asArray(r?.Errors?.Err)[0];
    if (err) throw new ServiceUnavailableException(`WSFE ${err.Code}: ${err.Msg}`);
    return Number(r?.CbteNro ?? 0);
  }

  async authorize(v: Omit<FeVoucher, 'number'>): Promise<FeResult & { number: number }> {
    const t = await this.ticket();
    const number = (await this.lastAuthorized(v.pointOfSale, v.voucherType)) + 1;
    const xml = buildFecaeRequest(t, { ...v, number });
    const res = parseFecaeResponse(await this.soap(URLS[this.env].wsfe, `${FE_NS}FECAESolicitar`, xml));
    return { ...res, number };
  }
}
