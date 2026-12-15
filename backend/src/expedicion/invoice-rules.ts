import { BadRequestException } from '@nestjs/common';
import { IVA_IDS } from './arca';

/** Condición frente al IVA del cliente en ARCA: 1 = Responsable Inscripto. */
const CLIENT_RI = 1;

/**
 * Tipo de comprobante según emisor y receptor: RI a RI = Factura A (1); RI a otros = B (6);
 * monotributista = C (11, sin IVA discriminado).
 */
export function voucherFor(companyIva: string, clientIvaCondition: number | null) {
  const voucherType = companyIva === 'MONO' ? 11 : clientIvaCondition === CLIENT_RI ? 1 : 6;
  const letter = voucherType === 1 ? 'A' : voucherType === 11 ? 'C' : 'B';
  return { voucherType, letter } as const;
}

type Line = { net: string | number; vatRate: string | number };

/**
 * Importes que se informan a ARCA: neto gravado e IVA agrupados por alícuota, exento y total.
 * En Factura C no se discrimina IVA y el neto es el total del comprobante.
 */
export function arcaAmounts(voucherType: number, invoiceTotal: string | number, lines: Line[]) {
  const byRate = new Map<string, { base: number; amount: number }>();
  let exempt = 0;
  for (const l of lines) {
    const rate = String(Number(l.vatRate));
    if (voucherType !== 11 && rate === '0') {
      exempt += Number(l.net);
      continue;
    }
    const cur = byRate.get(rate) ?? { base: 0, amount: 0 };
    cur.base += Number(l.net);
    cur.amount += (Number(l.net) * Number(rate)) / 100;
    byRate.set(rate, cur);
  }
  const vat =
    voucherType === 11
      ? []
      : [...byRate.entries()].map(([rate, v]) => {
          if (!IVA_IDS[rate]) throw new BadRequestException(`Alícuota de IVA no soportada por ARCA: ${rate}%`);
          return { id: IVA_IDS[rate], base: Math.round(v.base * 100) / 100, amount: Math.round(v.amount * 100) / 100 };
        });
  const net = voucherType === 11 ? Number(invoiceTotal) : vat.reduce((s, a) => s + a.base, 0);
  const total = Math.round((net + exempt + vat.reduce((s, a) => s + a.amount, 0)) * 100) / 100;
  return { net, exempt, vat, total };
}
