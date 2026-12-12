import { FormEvent, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../../api';
import { FieldInput } from '../../components/CatalogPage';
import { dateOnly, dateTime, money } from '../../format';
import { useAction, useResource } from '../../hooks';
import { ErrorMsg, PageHeader } from '../../components/ui';
import { ITEM_KINDS, ItemForm, num } from './Items';

type Detail = Record<string, any> & {
  id: number; name: string; kind: string; unit: string; unitCost: string | null; currency: string; minStock: string;
  byWarehouse: { warehouse: { id: number; name: string }; qty: string }[];
  lots: { id: number; code: string; warehouseId: number; receivedAt: string; expiresAt: string | null; qty: string }[];
  movements: { id: number; type: string; quantity: string; warehouse: string; user: string; reference: string | null; createdAt: string; orderId: number | null }[];
};

const MOVE_TYPES = [
  { value: 'ajuste', label: 'Ajuste (+/-)' },
  { value: 'egreso', label: 'Egreso' },
  { value: 'transferencia', label: 'Transferencia' },
];

export function ItemDetail() {
  const { id } = useParams();
  const item = useResource<Detail>(`/items/${id}`, ['stock', 'requisitions']);
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<'' | 'ingreso' | 'movimiento'>('');
  const [form, setForm] = useState<Record<string, any>>({});
  const act = useAction();
  const d = item.data;
  if (!d) return <ErrorMsg error={item.error} />;

  const open = (p: 'ingreso' | 'movimiento') => {
    setPanel(p);
    setForm(p === 'ingreso' ? { unitCost: d.unitCost ?? '' } : { type: 'ajuste' });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries({ ...form, itemId: d.id }).map(([k, v]) => [k, (v as unknown) === '' ? null : v]));
    const ok = await act.run(() => api(panel === 'ingreso' ? '/stock/receipts' : '/stock/movements', { method: 'POST', body: JSON.stringify(body) }));
    if (ok) { setPanel(''); item.reload(); }
  };
  const set = (k: string) => (v: unknown) => setForm({ ...form, [k]: v });
  const total = d.byWarehouse.reduce((s, w) => s + Number(w.qty), 0);

  return (
    <>
      <PageHeader title={d.name}>
        <button onClick={() => open('ingreso')}>Ingresar mercadería</button>
        <button className="secondary" onClick={() => open('movimiento')}>Ajuste / egreso / transferencia</button>
        <button className="secondary" onClick={() => setEditing(!editing)}>Editar</button>
      </PageHeader>
      {editing && <ItemForm initial={Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v ?? '']))} onDone={() => { setEditing(false); item.reload(); }} />}
      <p className="hint">
        {ITEM_KINDS.find((k) => k.value === d.kind)?.label} · Costo {d.unitCost ? money(d.unitCost, d.currency) : 'sin cargar'} por {d.unit} · Stock total {num(total)} · Mínimo {num(d.minStock)}
      </p>
      {panel && (
        <form className="card form" onSubmit={submit}>
          <h3 className="full">{panel === 'ingreso' ? 'Ingreso de mercadería' : 'Movimiento de stock'}</h3>
          {panel === 'movimiento' && <FieldInput field={{ name: 'type', label: 'Tipo', type: 'select', options: MOVE_TYPES, required: true }} value={form.type} onChange={set('type')} />}
          <FieldInput field={{ name: 'warehouseId', label: panel === 'movimiento' && form.type === 'transferencia' ? 'Depósito de origen' : 'Depósito', type: 'select', required: true }} source="/warehouses" value={form.warehouseId} onChange={set('warehouseId')} />
          {form.type === 'transferencia' && <FieldInput field={{ name: 'toWarehouseId', label: 'Depósito de destino', type: 'select', required: true }} source="/warehouses" value={form.toWarehouseId} onChange={set('toWarehouseId')} />}
          <FieldInput field={{ name: 'quantity', label: panel === 'movimiento' && form.type === 'ajuste' ? 'Cantidad (negativa para restar)' : 'Cantidad', type: 'number', required: true }} value={form.quantity} onChange={set('quantity')} />
          {panel === 'ingreso' && <>
            <FieldInput field={{ name: 'lotCode', label: 'Lote' }} value={form.lotCode} onChange={set('lotCode')} />
            <FieldInput field={{ name: 'expiresAt', label: 'Vencimiento', type: 'date' }} value={form.expiresAt} onChange={set('expiresAt')} />
            <FieldInput field={{ name: 'supplierId', label: 'Proveedor', type: 'select' }} source="/suppliers" value={form.supplierId} onChange={set('supplierId')} />
            <FieldInput field={{ name: 'unitCost', label: 'Costo unitario (actualiza el artículo)', type: 'money' }} value={form.unitCost} onChange={set('unitCost')} />
          </>}
          {panel === 'movimiento' && d.lots.length > 0 && (
            <FieldInput field={{ name: 'lotId', label: 'Lote', type: 'select', options: d.lots.map((l) => ({ value: String(l.id), label: `${l.code} (${num(l.qty)})` })) }} value={form.lotId} onChange={set('lotId')} />
          )}
          <FieldInput field={{ name: 'reference', label: 'Referencia (remito, motivo)' }} value={form.reference} onChange={set('reference')} />
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Registrar</button> <button type="button" className="secondary" onClick={() => setPanel('')}>Cancelar</button></div>
        </form>
      )}
      <div className="two-cols">
        <section>
          <h3>Stock por depósito</h3>
          <table>
            <thead><tr><th>Depósito</th><th className="num">Cantidad</th></tr></thead>
            <tbody>
              {d.byWarehouse.map((w) => <tr key={w.warehouse.id}><td>{w.warehouse.name}</td><td className="num">{num(w.qty)} {d.unit}</td></tr>)}
              {d.byWarehouse.length === 0 && <tr><td colSpan={2} className="empty">Sin stock.</td></tr>}
            </tbody>
          </table>
        </section>
        <section>
          <h3>Lotes</h3>
          <table>
            <thead><tr><th>Lote</th><th>Ingreso</th><th>Vence</th><th className="num">Saldo</th></tr></thead>
            <tbody>
              {d.lots.map((l) => <tr key={l.id}><td>{l.code}</td><td>{dateOnly(l.receivedAt)}</td><td>{dateOnly(l.expiresAt)}</td><td className="num">{num(l.qty)}</td></tr>)}
              {d.lots.length === 0 && <tr><td colSpan={4} className="empty">Sin lotes.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
      <h3>Últimos movimientos</h3>
      <table>
        <thead><tr><th>Fecha</th><th>Tipo</th><th>Depósito</th><th className="num">Cantidad</th><th>Referencia</th><th>Usuario</th></tr></thead>
        <tbody>
          {d.movements.map((m) => (
            <tr key={m.id}>
              <td>{dateTime(m.createdAt)}</td><td>{m.type}</td><td>{m.warehouse}</td>
              <td className={`num ${Number(m.quantity) < 0 ? 'warn' : ''}`}>{num(m.quantity)}</td>
              <td>{m.reference}</td><td>{m.user}</td>
            </tr>
          ))}
          {d.movements.length === 0 && <tr><td colSpan={6} className="empty">Sin movimientos.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
