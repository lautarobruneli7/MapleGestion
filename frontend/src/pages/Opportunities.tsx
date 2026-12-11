import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, ErrorMsg, PageHeader, Pager } from '../components/ui';
import { dateTime, money, OPP_STATUS } from '../format';
import { Paged, qs, useResource } from '../hooks';
import { OpportunityRow } from '../types';

const monthAgo = () => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

export function Opportunities() {
  const navigate = useNavigate();
  const [f, setF] = useState({ status: '', search: '', from: monthAgo(), to: '', page: 0 });
  const rows = 25;
  const list = useResource<Paged<OpportunityRow>>(`/opportunities?${qs({ ...f, rows })}`);
  const stats = useResource<Record<string, number>>(`/opportunities/stats?${qs({ search: f.search, from: f.from, to: f.to })}`);
  const set = (patch: Partial<typeof f>) => setF({ ...f, page: 0, ...patch });

  return (
    <>
      <PageHeader title="Presupuestos">
        <button onClick={() => navigate('/presupuestos/nuevo')}>Nuevo presupuesto</button>
      </PageHeader>
      <div className="filters">
        <input placeholder="Buscar por Nº, cliente, producto o descripción" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        <label>Desde<input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label>Hasta<input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
      </div>
      <div className="chips">
        <button className={f.status === '' ? 'chip active' : 'chip'} onClick={() => set({ status: '' })}>Todos</button>
        {Object.entries(OPP_STATUS).map(([k, v]) => (
          <button key={k} className={f.status === k ? 'chip active' : 'chip'} onClick={() => set({ status: k })}>
            {v.label} <strong>{stats.data?.[k] ?? 0}</strong>
          </button>
        ))}
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Nº</th><th>Fecha</th><th>Estado</th><th>Cliente</th><th>Producto</th><th>Responsable</th><th className="num">Precio</th></tr></thead>
        <tbody>
          {list.data?.items.map((o) => (
            <tr key={o.id} className="clickable" onClick={() => navigate(`/presupuestos/${o.id}`)}>
              <td><Link to={`/presupuestos/${o.id}`}>{o.id}</Link></td>
              <td>{dateTime(o.createdAt)}</td>
              <td><Badge status={o.status} map={OPP_STATUS} /></td>
              <td>{o.client.name}</td>
              <td>{o.product.name}{o.description ? <small> · {o.description}</small> : null}</td>
              <td>{o.responsible?.name}</td>
              <td className="num">
                {o.price ? <>{money(o.price.amount, o.price.currency)} <small>x {o.price.quantity}</small></> : <small>Precio sin definir</small>}
                {o.quoteCount > 1 && <small> ({o.quoteCount} cotiz.)</small>}
              </td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={7} className="empty">No hay presupuestos con estos filtros.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
