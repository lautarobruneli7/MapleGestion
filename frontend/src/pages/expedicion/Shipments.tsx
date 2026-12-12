import { FormEvent, useState } from 'react';
import { api } from '../../api';
import { FieldInput } from '../../components/CatalogPage';
import { dateOnly } from '../../format';
import { Paged, qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';

export const SHIPMENT_STATUS: Record<string, { label: string; color: string }> = {
  sin_confirmar: { label: 'Sin confirmar', color: '#5f5f5f' },
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  coordinada: { label: 'Coordinada', color: '#c27a00' },
  facturada: { label: 'Facturada', color: '#6941c6' },
  en_transito: { label: 'En tránsito', color: '#3b63d6' },
  entregada: { label: 'Entregada', color: '#2e8540' },
};
const FLOW = Object.keys(SHIPMENT_STATUS);

type Pkg = { units: number | string; weightKg?: number | string | null };
export type Shipment = {
  id: number; orderId: number; quantity: number; status: string; scheduledDate: string | null; routeOrder: number; address: string | null;
  carrier: string | null; packages: Pkg[]; invoiceId: number | null; receivedBy: string | null; notes: string | null;
  client: { id: number; name: string; address: string | null }; product: { id: number; name: string };
};
type Pending = { id: number; quantity: number; shipped: number; status: string; deliveryDate: string | null; client: string; address: string | null; product: string };

const editable = (s: Shipment) => ({ scheduledDate: s.scheduledDate ?? '', address: s.address ?? '', carrier: s.carrier ?? '', notes: s.notes ?? '', packages: s.packages });

export function Shipments() {
  const [f, setF] = useState({ status: '', open: true, page: 0 });
  const rows = 50;
  const list = useResource<Paged<Shipment>>(`/shipments?${qs({ status: f.status, open: f.open || undefined, page: f.page, rows })}`, ['orders', 'invoices']);
  const pending = useResource<Pending[]>('/shipments/pending-orders', ['orders', 'tickets']);
  const [create, setCreate] = useState<Record<string, any> | null>(null);
  const [edit, setEdit] = useState<{ id: number; data: ReturnType<typeof editable> } | null>(null);
  const [deliver, setDeliver] = useState<{ s: Shipment; receivedBy: string } | null>(null);
  const [labels, setLabels] = useState<Shipment | null>(null);
  const act = useAction();
  const reload = () => { list.reload(); pending.reload(); };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (await act.run(() => api('/shipments', { method: 'POST', body: JSON.stringify(create) }))) { setCreate(null); reload(); }
  };
  const submitEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (await act.run(() => api(`/shipments/${edit!.id}`, { method: 'PUT', body: JSON.stringify(edit!.data) }))) { setEdit(null); reload(); }
  };
  const setStatus = async (s: Shipment, status: string, receivedBy?: string) => {
    if (await act.run(() => api(`/shipments/${s.id}/status`, { method: 'POST', body: JSON.stringify({ status, receivedBy }) }))) { setDeliver(null); reload(); }
  };
  const nextOf = (s: Shipment) => {
    let n = FLOW[FLOW.indexOf(s.status) + 1];
    if (n === 'facturada' && !s.invoiceId) n = 'en_transito';
    return n;
  };

  if (labels) return <PackingLabels s={labels} onClose={() => setLabels(null)} />;

  return (
    <>
      <PageHeader title="Entregas" />
      <h3>Órdenes para entregar</h3>
      <table>
        <thead><tr><th>Orden</th><th>Cliente</th><th>Producto</th><th>Entrega pactada</th><th className="num">Pendiente</th><th /></tr></thead>
        <tbody>
          {pending.data?.map((o) => (
            <tr key={o.id}>
              <td>{o.id}</td><td>{o.client}</td><td>{o.product}</td><td>{dateOnly(o.deliveryDate)}</td>
              <td className="num">{o.quantity - o.shipped} de {o.quantity}</td>
              <td className="actions"><button className="secondary" onClick={() => setCreate({ orderId: o.id, quantity: o.quantity - o.shipped, address: o.address ?? '', scheduledDate: o.deliveryDate ?? '' })}>Crear entrega</button></td>
            </tr>
          ))}
          {pending.data?.length === 0 && <tr><td colSpan={6} className="empty">No hay órdenes pendientes de entrega.</td></tr>}
        </tbody>
      </table>
      {create && (
        <form className="card form" onSubmit={submitCreate}>
          <h3 className="full">Nueva entrega · Orden {create.orderId}</h3>
          <FieldInput field={{ name: 'quantity', label: 'Unidades', type: 'number', required: true }} value={create.quantity} onChange={(v) => setCreate({ ...create, quantity: v })} />
          <FieldInput field={{ name: 'scheduledDate', label: 'Fecha', type: 'date' }} value={create.scheduledDate} onChange={(v) => setCreate({ ...create, scheduledDate: v })} />
          <FieldInput field={{ name: 'address', label: 'Dirección' }} value={create.address} onChange={(v) => setCreate({ ...create, address: v })} />
          <FieldInput field={{ name: 'carrier', label: 'Transporte' }} value={create.carrier} onChange={(v) => setCreate({ ...create, carrier: v })} />
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Crear</button> <button type="button" className="secondary" onClick={() => setCreate(null)}>Cancelar</button></div>
        </form>
      )}
      {edit && (
        <form className="card form" onSubmit={submitEdit}>
          <h3 className="full">Entrega {edit.id}: datos y packing</h3>
          <FieldInput field={{ name: 'scheduledDate', label: 'Fecha', type: 'date' }} value={edit.data.scheduledDate} onChange={(v) => setEdit({ ...edit, data: { ...edit.data, scheduledDate: v } })} />
          <FieldInput field={{ name: 'address', label: 'Dirección' }} value={edit.data.address} onChange={(v) => setEdit({ ...edit, data: { ...edit.data, address: v } })} />
          <FieldInput field={{ name: 'carrier', label: 'Transporte' }} value={edit.data.carrier} onChange={(v) => setEdit({ ...edit, data: { ...edit.data, carrier: v } })} />
          <FieldInput field={{ name: 'notes', label: 'Notas' }} value={edit.data.notes} onChange={(v) => setEdit({ ...edit, data: { ...edit.data, notes: v } })} />
          <div className="full">
            <strong>Bultos</strong>
            {edit.data.packages.map((p, i) => (
              <div key={i} className="inline">
                Bulto {i + 1}:
                <input type="number" min={1} placeholder="Unidades" value={p.units} onChange={(e) => setEdit({ ...edit, data: { ...edit.data, packages: edit.data.packages.map((x, j) => (j === i ? { ...x, units: e.target.value } : x)) } })} />
                <input type="number" step="0.01" placeholder="Peso kg" value={p.weightKg ?? ''} onChange={(e) => setEdit({ ...edit, data: { ...edit.data, packages: edit.data.packages.map((x, j) => (j === i ? { ...x, weightKg: e.target.value } : x)) } })} />
                <button type="button" className="secondary" onClick={() => setEdit({ ...edit, data: { ...edit.data, packages: edit.data.packages.filter((_, j) => j !== i) } })}>Quitar</button>
              </div>
            ))}
            <button type="button" className="secondary" onClick={() => setEdit({ ...edit, data: { ...edit.data, packages: [...edit.data.packages, { units: '', weightKg: '' }] } })}>Agregar bulto</button>
          </div>
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setEdit(null)}>Cancelar</button></div>
        </form>
      )}
      {deliver && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); setStatus(deliver.s, 'entregada', deliver.receivedBy); }}>
          <h3 className="full">Confirmar entrega {deliver.s.id}</h3>
          <FieldInput field={{ name: 'receivedBy', label: 'Recibió (nombre y DNI)', required: true }} value={deliver.receivedBy} onChange={(v) => setDeliver({ ...deliver, receivedBy: v })} />
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Confirmar</button> <button type="button" className="secondary" onClick={() => setDeliver(null)}>Cancelar</button></div>
        </form>
      )}
      <h3>Entregas</h3>
      <div className="filters">
        <select value={f.status} onChange={(e) => setF({ ...f, page: 0, status: e.target.value })}>
          <option value="">Todos los estados</option>
          {FLOW.map((k) => <option key={k} value={k}>{SHIPMENT_STATUS[k].label}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, page: 0, open: e.target.checked })} />Ocultar entregadas</label>
      </div>
      {!create && !edit && !deliver && <ErrorMsg error={act.error || list.error} />}
      <table>
        <thead><tr><th>N°</th><th>Orden</th><th>Cliente</th><th>Producto</th><th className="num">Unidades</th><th>Fecha</th><th>Dirección</th><th className="num">Bultos</th><th>Factura</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((s) => {
            const next = s.status === 'entregada' ? null : nextOf(s);
            return (
              <tr key={s.id}>
                <td>{s.id}</td><td>{s.orderId}</td><td>{s.client.name}</td><td>{s.product.name}</td><td className="num">{s.quantity}</td>
                <td>{dateOnly(s.scheduledDate)}</td><td>{s.address}</td><td className="num">{s.packages.length}</td><td>{s.invoiceId ?? ''}</td>
                <td><Badge status={s.status} map={SHIPMENT_STATUS} />{s.receivedBy && <><br /><small>Recibió: {s.receivedBy}</small></>}</td>
                <td className="actions">
                  {s.status !== 'entregada' && <button className="secondary" onClick={() => setEdit({ id: s.id, data: editable(s) })}>Packing</button>}
                  <button className="secondary" onClick={() => setLabels(s)}>Etiquetas</button>
                  {next && next !== 'entregada' && <button className="secondary" onClick={() => setStatus(s, next)}>{SHIPMENT_STATUS[next].label}</button>}
                  {next && <button onClick={() => setDeliver({ s, receivedBy: '' })}>Entregada</button>}
                </td>
              </tr>
            );
          })}
          {list.data?.items.length === 0 && <tr><td colSpan={11} className="empty">Sin entregas.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}

/** Etiquetas imprimibles, una por bulto. */
function PackingLabels({ s, onClose }: { s: Shipment; onClose: () => void }) {
  const pkgs = s.packages.length ? s.packages : [{ units: s.quantity, weightKg: null }];
  return (
    <div className="labels">
      <div className="no-print actions-row"><button onClick={() => window.print()}>Imprimir</button> <button className="secondary" onClick={onClose}>Volver</button></div>
      {pkgs.map((p, i) => (
        <div key={i} className="label">
          <strong>{s.client.name}</strong>
          <span>{s.address ?? s.client.address ?? ''}</span>
          <span>Orden {s.orderId} · {s.product.name}</span>
          <span>Bulto {i + 1} de {pkgs.length} · {p.units} u.{p.weightKg ? ` · ${p.weightKg} kg` : ''}</span>
          <small>Entrega {s.id}{s.carrier ? ` · ${s.carrier}` : ''}</small>
        </div>
      ))}
    </div>
  );
}
