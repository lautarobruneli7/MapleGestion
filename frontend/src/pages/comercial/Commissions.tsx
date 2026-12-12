import { useState } from 'react';
import { api } from '../../api';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';
import { dateTime, money } from '../../format';
import { qs, useAction, useResource } from '../../hooks';

const STATUS = { pendiente: { label: 'Pendiente', color: '#c27a00' }, liquidada: { label: 'Liquidada', color: '#2e8540' }, anulada: { label: 'Anulada', color: '#808080' } };
type Row = { id: number; orderId: number; baseAmount: string; pct: string; amount: string; currency: string; status: string; createdAt: string; settledAt: string | null; seller: { name: string } | null; agent: { name: string } | null; client: { name: string } };

export function Commissions() {
  const [f, setF] = useState({ status: 'pendiente', page: 0 });
  const rows = 50;
  const list = useResource<{ items: Row[]; total: number; totals: { currency: string; status: string; amount: string }[] }>(`/commissions?${qs({ ...f, rows })}`);
  const [sel, setSel] = useState<number[]>([]);
  const act = useAction();
  const toggle = (id: number) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);

  return (
    <>
      <PageHeader title="Comisiones">
        {sel.length > 0 && <button disabled={act.busy} onClick={() => act.run(() => api('/commissions/settle', { method: 'POST', body: JSON.stringify({ ids: sel }) })).then(() => { setSel([]); list.reload(); })}>Liquidar {sel.length}</button>}
      </PageHeader>
      <p className="hint">Se generan solas al aprobar un presupuesto: el porcentaje del vendedor responsable y, si el cliente tiene, el del comisionista.</p>
      <div className="filters">
        <select value={f.status} onChange={(e) => { setF({ status: e.target.value, page: 0 }); setSel([]); }}>
          <option value="">Todas</option><option value="pendiente">Pendientes</option><option value="liquidada">Liquidadas</option>
        </select>
        <span>{list.data?.totals.map((t) => `${STATUS[t.status as keyof typeof STATUS]?.label}: ${money(t.amount, t.currency)}`).join(' · ')}</span>
      </div>
      <ErrorMsg error={act.error || list.error} />
      <table>
        <thead><tr><th /><th>Fecha</th><th>Beneficiario</th><th>Orden</th><th>Cliente</th><th className="num">Base</th><th className="num">%</th><th className="num">Comisión</th><th>Estado</th></tr></thead>
        <tbody>
          {list.data?.items.map((c) => (
            <tr key={c.id}>
              <td>{c.status === 'pendiente' && <input type="checkbox" checked={sel.includes(c.id)} onChange={() => toggle(c.id)} />}</td>
              <td>{dateTime(c.createdAt)}</td>
              <td>{c.seller?.name ?? c.agent?.name} <small>{c.seller ? 'vendedor' : 'comisionista'}</small></td>
              <td>{c.orderId}</td>
              <td>{c.client.name}</td>
              <td className="num">{money(c.baseAmount, c.currency)}</td>
              <td className="num">{Number(c.pct)}%</td>
              <td className="num">{money(c.amount, c.currency)}</td>
              <td><Badge status={c.status} map={STATUS} />{c.settledAt && <small> {dateTime(c.settledAt)}</small>}</td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={9} className="empty">Sin comisiones.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
