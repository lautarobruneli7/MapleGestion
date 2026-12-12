import { FormEvent, Fragment, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../../api';
import { FieldInput } from '../../components/CatalogPage';
import { ErrorMsg, PageHeader } from '../../components/ui';
import { money } from '../../format';
import { Paged, useAction, useResource } from '../../hooks';
import type { Opportunity } from '../../types';

type Ref = { id: number; name: string };
type Proc = { name: string; resource: string; setupMinutes: string; perHour: string; basis: 'pliegos' | 'unidades'; unitCost: string; fixedCost: string };
type Line = { group: string; concept: string; detail: string; cost: number; marginPct: number; price: number };
type QResult = { quantity: number; sheets: number; machineSheets: number; netMachineSheets: number; wasteSheets: number; printMinutes: number; lines: Line[]; cost: number; price: number; generalMarginPct: number; total: number; unitPrice: number };
type Result = {
  imposition: { sheetWidthMm: number; sheetHeightMm: number; poses: number; rotated: boolean; machineSheetsPerPaperSheet: number; passes: number };
  results: QResult[]; warnings: string[]; quoteType: Ref | null; currency: 'ARS' | 'USD';
};

const GROUPS: Record<string, string> = { materiales: 'Materiales', impresion: 'Impresión', procesos: 'Procesos', extras: 'Extras' };
const PRINTERS = ['offset', 'digital', 'gran_formato'];
const emptyProc: Proc = { name: '', resource: '', setupMinutes: '0', perHour: '0', basis: 'pliegos', unitCost: '0', fixedCost: '0' };
const toNum = (v: string) => (v === '' ? undefined : Number(v));

/** Cotizador automático: calcula el precio por cantidad a partir de máquinas, materiales, procesos y márgenes. */
export function Quoter() {
  const [params] = useSearchParams();
  const oppId = params.get('presupuesto');
  const opp = useResource<Opportunity>(oppId ? `/opportunities/${oppId}` : null);
  const machines = useResource<Paged<Ref & { type: string }>>('/machines?active=true&rows=200');
  const areas = useResource<Paged<Ref>>('/areas?active=true&rows=200');
  const settings = useResource<Record<string, number>>('/settings');
  const [f, setF] = useState<Record<string, string>>({ quantities: '1000', widthMm: '', heightMm: '', colorsFront: '4', colorsBack: '0', machineId: '', paperItemId: '', plateItemId: '', dieId: '', quoteTypeId: '', currency: 'ARS', bleedMm: '', gripperMm: '', marginMm: '', setupSheetsPerPass: '', wastePct: '' });
  const [procs, setProcs] = useState<Proc[]>([]);
  const [extras, setExtras] = useState<{ name: string; cost: string }[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [open, setOpen] = useState<number | null>(0);
  const act = useAction();
  const nav = useNavigate();
  const set = (k: string) => (v: string) => { setF({ ...f, [k]: v }); setResult(null); };

  // Valores por defecto de la configuración y cantidades del presupuesto de origen.
  useEffect(() => {
    const s = settings.data;
    if (s) setF((x) => ({ ...x, bleedMm: x.bleedMm || String(s.quoterBleedMm ?? 3), gripperMm: x.gripperMm || String(s.quoterGripperMm ?? 10), marginMm: x.marginMm || String(s.quoterMarginMm ?? 5), setupSheetsPerPass: x.setupSheetsPerPass || String(s.quoterSetupSheets ?? 50), wastePct: x.wastePct || String(s.quoterWastePct ?? 3) }));
  }, [settings.data]);
  useEffect(() => {
    const o = opp.data as (Opportunity & { quoteTypeId?: number | null }) | null;
    if (!o) return;
    setF((x) => ({ ...x, quantities: o.quotes.length ? o.quotes.map((q) => q.quantity).join(', ') : x.quantities, quoteTypeId: o.quoteTypeId ? String(o.quoteTypeId) : x.quoteTypeId }));
  }, [opp.data]);

  const resources = [
    ...(machines.data?.items ?? []).map((m) => ({ value: `m${m.id}`, label: `Máquina: ${m.name}` })),
    ...(areas.data?.items ?? []).map((a) => ({ value: `a${a.id}`, label: `Área: ${a.name}` })),
  ];

  const calculate = async (e: FormEvent) => {
    e.preventDefault();
    const quantities = f.quantities.split(/[,;\s]+/).map(Number).filter((n) => n > 0);
    const payload = {
      ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' ? null : v])),
      quantities,
      bleedMm: toNum(f.bleedMm), gripperMm: toNum(f.gripperMm), marginMm: toNum(f.marginMm), setupSheetsPerPass: toNum(f.setupSheetsPerPass), wastePct: toNum(f.wastePct),
      processes: procs.filter((p) => p.name).map((p) => ({
        name: p.name, machineId: p.resource.startsWith('m') ? Number(p.resource.slice(1)) : null, areaId: p.resource.startsWith('a') ? Number(p.resource.slice(1)) : null,
        setupMinutes: Number(p.setupMinutes || 0), perHour: Number(p.perHour || 0), basis: p.basis, unitCost: Number(p.unitCost || 0), fixedCost: Number(p.fixedCost || 0),
      })),
      extras: extras.filter((x) => x.name).map((x) => ({ name: x.name, cost: Number(x.cost || 0) })),
    };
    await act.run(async () => setResult(await api<Result>('/quoter/calculate', { method: 'POST', body: JSON.stringify(payload) })));
  };

  /** Pasa el precio total de cada cantidad a las cotizaciones del presupuesto (crea o actualiza). */
  const apply = async () => {
    const o = opp.data!;
    const ok = await act.run(async () => {
      for (const r of result!.results) {
        const q = o.quotes.find((x) => x.quantity === r.quantity);
        const body = JSON.stringify({ quantity: r.quantity, amount: r.total, currency: result!.currency, validUntil: q?.validUntil ?? null });
        await api(`/opportunities/${o.id}/quotes${q ? `/${q.id}` : ''}`, { method: q ? 'PUT' : 'POST', body });
      }
    });
    if (ok) nav(`/presupuestos/${o.id}`);
  };

  const cur = result?.currency ?? 'ARS';
  return (
    <>
      <PageHeader title={oppId ? `Cotizador · Presupuesto Nº ${oppId}` : 'Cotizador automático'}>
        {oppId && <Link to={`/presupuestos/${oppId}`}>Volver al presupuesto</Link>}
      </PageHeader>
      {opp.data && <p className="hint">{opp.data.client.name} · {opp.data.product.name}{opp.data.description ? ` · ${opp.data.description}` : ''}</p>}
      <form className="card form" onSubmit={calculate}>
        <h3 className="full">Trabajo</h3>
        <label>Cantidades (separadas por coma) *<input required value={f.quantities} onChange={(e) => set('quantities')(e.target.value)} /></label>
        <FieldInput field={{ name: 'widthMm', label: 'Ancho final (mm)', type: 'number', required: true }} value={f.widthMm} onChange={set('widthMm')} />
        <FieldInput field={{ name: 'heightMm', label: 'Alto final (mm)', type: 'number', required: true }} value={f.heightMm} onChange={set('heightMm')} />
        <FieldInput field={{ name: 'colorsFront', label: 'Colores frente', type: 'number' }} value={f.colorsFront} onChange={set('colorsFront')} />
        <FieldInput field={{ name: 'colorsBack', label: 'Colores dorso', type: 'number' }} value={f.colorsBack} onChange={set('colorsBack')} />
        <FieldInput field={{ name: 'machineId', label: 'Máquina de impresión', type: 'select', required: true, options: (machines.data?.items ?? []).filter((m) => PRINTERS.includes(m.type)).map((m) => ({ value: String(m.id), label: m.name })) }} value={f.machineId} onChange={set('machineId')} />
        <FieldInput field={{ name: 'paperItemId', label: 'Papel / sustrato', type: 'select', required: true }} source="/items?kind=material&active=true" value={f.paperItemId} onChange={set('paperItemId')} />
        <FieldInput field={{ name: 'plateItemId', label: 'Chapa (offset)', type: 'select' }} source="/items?kind=insumo&active=true" value={f.plateItemId} onChange={set('plateItemId')} />
        <FieldInput field={{ name: 'dieId', label: 'Troquel (define las poses)', type: 'select' }} source="/dies?active=true" value={f.dieId} onChange={set('dieId')} />
        <FieldInput field={{ name: 'quoteTypeId', label: 'Tipo de cotización (márgenes)', type: 'select' }} source="/quote-types?active=true" value={f.quoteTypeId} onChange={set('quoteTypeId')} />
        <FieldInput field={{ name: 'currency', label: 'Moneda', type: 'select', required: true, options: [{ value: 'ARS', label: 'ARS' }, { value: 'USD', label: 'USD' }] }} value={f.currency} onChange={set('currency')} />

        <details className="full">
          <summary>Parámetros de imposición y demasías</summary>
          <div className="form">
            <FieldInput field={{ name: 'bleedMm', label: 'Sangrado por lado (mm)', type: 'number' }} value={f.bleedMm} onChange={set('bleedMm')} />
            <FieldInput field={{ name: 'gripperMm', label: 'Pinza (mm)', type: 'number' }} value={f.gripperMm} onChange={set('gripperMm')} />
            <FieldInput field={{ name: 'marginMm', label: 'Margen de pliego (mm)', type: 'number' }} value={f.marginMm} onChange={set('marginMm')} />
            <FieldInput field={{ name: 'setupSheetsPerPass', label: 'Hojas de arranque por pasada', type: 'number' }} value={f.setupSheetsPerPass} onChange={set('setupSheetsPerPass')} />
            <FieldInput field={{ name: 'wastePct', label: 'Demasía de tiraje %', type: 'pct' }} value={f.wastePct} onChange={set('wastePct')} />
          </div>
        </details>

        <fieldset className="full">
          <legend>Procesos y terminaciones</legend>
          {procs.map((p, i) => {
            const up = (patch: Partial<Proc>) => { setProcs(procs.map((x, j) => (j === i ? { ...x, ...patch } : x))); setResult(null); };
            return (
              <div key={i} className="proc-row">
                <input placeholder="Proceso (p. ej. Laminado)" value={p.name} onChange={(e) => up({ name: e.target.value })} />
                <select value={p.resource} onChange={(e) => up({ resource: e.target.value })}>
                  <option value="">Sin recurso (tercerizado)</option>
                  {resources.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <label>Prep. min<input type="number" min={0} value={p.setupMinutes} onChange={(e) => up({ setupMinutes: e.target.value })} /></label>
                <label>Por hora<input type="number" min={0} value={p.perHour} onChange={(e) => up({ perHour: e.target.value })} /></label>
                <select value={p.basis} onChange={(e) => up({ basis: e.target.value as Proc['basis'] })}><option value="pliegos">por pliego</option><option value="unidades">por unidad</option></select>
                <label>Costo unit.<input type="number" min={0} step="0.01" value={p.unitCost} onChange={(e) => up({ unitCost: e.target.value })} /></label>
                <label>Fijo<input type="number" min={0} step="0.01" value={p.fixedCost} onChange={(e) => up({ fixedCost: e.target.value })} /></label>
                <button type="button" className="secondary" onClick={() => setProcs(procs.filter((_, j) => j !== i))}>Quitar</button>
              </div>
            );
          })}
          <button type="button" className="secondary" onClick={() => setProcs([...procs, { ...emptyProc }])}>Agregar proceso</button>
        </fieldset>
        <fieldset className="full">
          <legend>Extras (diseño, envío, otros costos fijos)</legend>
          {extras.map((x, i) => (
            <div key={i} className="inline">
              <input placeholder="Concepto" value={x.name} onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <input type="number" min={0} step="0.01" placeholder="Costo" value={x.cost} onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, cost: e.target.value } : y)))} />
              <button type="button" className="secondary" onClick={() => setExtras(extras.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          ))}
          <button type="button" className="secondary" onClick={() => setExtras([...extras, { name: '', cost: '' }])}>Agregar extra</button>
        </fieldset>
        <ErrorMsg error={act.error} />
        <div className="full"><button disabled={act.busy}>Calcular</button></div>
      </form>

      {result && (
        <>
          <div className="kpis">
            <div><small>Pliego de máquina</small><strong>{result.imposition.sheetWidthMm}×{result.imposition.sheetHeightMm} mm</strong></div>
            <div><small>Pliegos por hoja</small><strong>{result.imposition.machineSheetsPerPaperSheet}</strong></div>
            <div><small>Poses por pliego</small><strong>{result.imposition.poses}{result.imposition.rotated ? ' (girado)' : ''}</strong></div>
            <div><small>Pasadas</small><strong>{result.imposition.passes}</strong></div>
            <div><small>Márgenes</small><strong>{result.quoteType?.name ?? 'Sin tipo'}</strong></div>
          </div>
          {result.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
          <table>
            <thead><tr><th className="num">Cantidad</th><th className="num">Hojas</th><th className="num">Pliegos (neto + demasía)</th><th className="num">Impresión</th><th className="num">Costo</th><th className="num">Precio total</th><th className="num">Unitario</th><th /></tr></thead>
            <tbody>
              {result.results.map((r, idx) => (
                <Fragment key={r.quantity}>
                  <tr>
                    <td className="num">{r.quantity.toLocaleString('es-AR')}</td>
                    <td className="num">{r.sheets}</td>
                    <td className="num">{r.machineSheets} ({r.netMachineSheets} + {r.wasteSheets})</td>
                    <td className="num">{Math.floor(r.printMinutes / 60)}h {String(r.printMinutes % 60).padStart(2, '0')}m</td>
                    <td className="num">{money(r.cost, cur)}</td>
                    <td className="num"><strong>{money(r.total, cur)}</strong></td>
                    <td className="num">{money(r.unitPrice, cur)}</td>
                    <td className="actions"><button className="secondary" onClick={() => setOpen(open === idx ? null : idx)}>{open === idx ? 'Ocultar' : 'Detalle'}</button></td>
                  </tr>
                  {open === idx && (
                    <tr><td colSpan={8}>
                      <table className="breakdown">
                        <thead><tr><th>Rubro</th><th>Concepto</th><th>Detalle</th><th className="num">Costo</th><th className="num">Margen</th><th className="num">Precio</th></tr></thead>
                        <tbody>
                          {r.lines.map((l, j) => (
                            <tr key={j}><td>{GROUPS[l.group]}</td><td>{l.concept}</td><td><small>{l.detail}</small></td><td className="num">{money(l.cost, cur)}</td><td className="num">{l.marginPct}%</td><td className="num">{money(l.price, cur)}</td></tr>
                          ))}
                          <tr><td colSpan={5} className="num">Subtotal con márgenes por rubro</td><td className="num">{money(r.price, cur)}</td></tr>
                          <tr><td colSpan={5} className="num">Margen general {r.generalMarginPct}%</td><td className="num"><strong>{money(r.total, cur)}</strong></td></tr>
                        </tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {opp.data && (opp.data.status === 'pendiente' || opp.data.status === 'enviada') && (
            <div className="actions-row"><button disabled={act.busy} onClick={apply}>Cargar estos precios en el presupuesto</button><span className="hint">Actualiza las cotizaciones con la misma cantidad y crea las que falten.</span></div>
          )}
        </>
      )}
    </>
  );
}
