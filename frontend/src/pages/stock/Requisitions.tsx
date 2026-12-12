import { FormEvent, useState } from 'react';
import { api } from '../../api';
import { FieldInput } from '../../components/CatalogPage';
import { dateTime } from '../../format';
import { Paged, qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';
import { num } from './Items';

export const REQ_STATUS: Record<string, { label: string; color: string }> = {
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  sin_stock: { label: 'Sin stock', color: '#b54708' },
  pedido: { label: 'Pedido al proveedor', color: '#c27a00' },
  confirmado: { label: 'Reservado', color: '#3b63d6' },
  parcialmente_consumido: { label: 'Consumido parcial', color: '#6941c6' },
  consumido: { label: 'Consumido', color: '#2e8540' },
  anulado: { label: 'Anulado', color: '#a0a0a0' },
};

type Req = {
  id: number; orderId: number; quantity: string; consumed: string; status: string; notes: string | null; createdAt: string;
  item: { id: number; name: string; unit: string; kind: string }; supplier: { id: number; name: string } | null;
};

/** Suministros: materiales e insumos que necesita cada orden, con su reserva y consumo. */
export function Requisitions({ orderId }: { orderId?: number }) {
  const [f, setF] = useState({ status: '', kind: '', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Req>>(`/requisitions?${qs({ ...f, orderId, rows })}`, ['stock', 'items']);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const [consume, setConsume] = useState<{ req: Req; warehouseId: string; quantity: string } | null>(null);
  const act = useAction();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (await act.run(() => api('/requisitions', { method: 'POST', body: JSON.stringify({ ...form, orderId: orderId ?? form!.orderId }) }))) { setForm(null); list.reload(); }
  };
  const action = async (r: Req, a: string, body: object = {}) => {
    if (await act.run(() => api(`/requisitions/${r.id}/${a}`, { method: 'POST', body: JSON.stringify(body) }))) { setConsume(null); list.reload(); }
  };

  return (
    <>
      {orderId ? <h3>Suministros <button className="secondary" onClick={() => setForm({})}>Agregar</button></h3> : (
        <PageHeader title="Suministros"><button onClick={() => setForm({})}>Nuevo suministro</button></PageHeader>
      )}
      {form && (
        <form className="card form" onSubmit={create}>
          {!orderId && <FieldInput field={{ name: 'orderId', label: 'Orden N°', type: 'number', required: true }} value={form.orderId} onChange={(v) => setForm({ ...form, orderId: v })} />}
          <FieldInput field={{ name: 'itemId', label: 'Material / insumo', type: 'select', required: true }} source="/items?active=true" value={form.itemId} onChange={(v) => setForm({ ...form, itemId: v })} />
          <FieldInput field={{ name: 'quantity', label: 'Cantidad', type: 'number', required: true }} value={form.quantity} onChange={(v) => setForm({ ...form, quantity: v })} />
          <FieldInput field={{ name: 'notes', label: 'Notas' }} value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} />
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      )}
      {consume && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); action(consume.req, 'consumir', { warehouseId: consume.warehouseId, quantity: consume.quantity }); }}>
          <h3 className="full">Consumir {consume.req.item.name} (orden {consume.req.orderId})</h3>
          <FieldInput field={{ name: 'warehouseId', label: 'Depósito', type: 'select', required: true }} source="/warehouses" value={consume.warehouseId} onChange={(v) => setConsume({ ...consume, warehouseId: v })} />
          <FieldInput field={{ name: 'quantity', label: 'Cantidad', type: 'number', required: true }} value={consume.quantity} onChange={(v) => setConsume({ ...consume, quantity: v })} />
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Consumir</button> <button type="button" className="secondary" onClick={() => setConsume(null)}>Cancelar</button></div>
        </form>
      )}
      {!orderId && (
        <div className="filters">
          <select value={f.status} onChange={(e) => setF({ ...f, page: 0, status: e.target.value })}>
            <option value="">Todos los estados</option>
            {Object.entries(REQ_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select value={f.kind} onChange={(e) => setF({ ...f, page: 0, kind: e.target.value })}>
            <option value="">Materiales e insumos</option>
            <option value="material">Materiales</option>
            <option value="insumo">Insumos</option>
          </select>
        </div>
      )}
      {!form && !consume && <ErrorMsg error={act.error || list.error} />}
      <table>
        <thead><tr>{!orderId && <th>Orden</th>}<th>Artículo</th><th className="num">Cantidad</th><th className="num">Consumido</th><th>Estado</th><th>Proveedor</th><th>Alta</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((r) => {
            const open = !['consumido', 'anulado'].includes(r.status);
            return (
              <tr key={r.id}>
                {!orderId && <td>{r.orderId}</td>}
                <td>{r.item.name}</td>
                <td className="num">{num(r.quantity)} {r.item.unit}</td>
                <td className="num">{num(r.consumed)}</td>
                <td><Badge status={r.status} map={REQ_STATUS} /></td>
                <td>{r.supplier?.name}</td>
                <td>{dateTime(r.createdAt)}</td>
                <td className="actions">
                  {['pendiente', 'sin_stock', 'pedido'].includes(r.status) && <button className="secondary" onClick={() => action(r, 'confirmar')}>Reservar</button>}
                  {['pendiente', 'sin_stock'].includes(r.status) && <button className="secondary" onClick={() => action(r, 'pedir')}>Pedido</button>}
                  {open && <button className="secondary" onClick={() => setConsume({ req: r, warehouseId: '', quantity: String(Number(r.quantity) - Number(r.consumed)) })}>Consumir</button>}
                  {open && <button className="secondary" onClick={() => action(r, 'anular')}>Anular</button>}
                </td>
              </tr>
            );
          })}
          {list.data?.items.length === 0 && <tr><td colSpan={8} className="empty">Sin suministros.</td></tr>}
        </tbody>
      </table>
      {list.data && !orderId && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
