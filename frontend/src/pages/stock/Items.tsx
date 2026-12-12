import { FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api';
import { Field, FieldInput } from '../../components/CatalogPage';
import { money } from '../../format';
import { Paged, qs, useAction, useResource } from '../../hooks';
import { ErrorMsg, PageHeader, Pager } from '../../components/ui';

export const ITEM_KINDS = [
  { value: 'material', label: 'Material' },
  { value: 'insumo', label: 'Insumo' },
  { value: 'articulo', label: 'Otro artículo' },
];

export const ITEM_FIELDS: Field[] = [
  { name: 'kind', label: 'Tipo', type: 'select', options: ITEM_KINDS, required: true, default: 'material' },
  { name: 'name', label: 'Nombre', required: true },
  { name: 'code', label: 'Código' },
  { name: 'category', label: 'Categoría' },
  { name: 'unit', label: 'Unidad', default: 'unidad' },
  { name: 'format', label: 'Formato' },
  { name: 'grammage', label: 'Gramaje', type: 'number' },
  { name: 'widthMm', label: 'Ancho (mm)', type: 'number' },
  { name: 'heightMm', label: 'Alto (mm)', type: 'number' },
  { name: 'unitCost', label: 'Costo unitario', type: 'money' },
  { name: 'currency', label: 'Moneda', type: 'select', options: [{ value: 'ARS', label: 'ARS' }, { value: 'USD', label: 'USD' }], required: true, default: 'ARS' },
  { name: 'minStock', label: 'Stock mínimo', type: 'number', default: 0 },
  { name: 'supplierId', label: 'Proveedor habitual', type: 'select', source: '/suppliers' },
  { name: 'active', label: 'Activo', type: 'bool', default: true },
];

export type Item = {
  id: number; kind: string; name: string; code: string | null; category: string | null; unit: string; unitCost: string | null; currency: string;
  minStock: string; stock: string; reserved: string; available: string; supplier: { id: number; name: string } | null; active: boolean;
};

const blank = () => Object.fromEntries(ITEM_FIELDS.map((f) => [f.name, f.default ?? '']));
export const num = (v: string | number) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 3 });

export function ItemForm({ initial, onDone }: { initial: Record<string, any>; onDone: () => void }) {
  const [form, setForm] = useState(initial);
  const act = useAction();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const payload = Object.fromEntries(ITEM_FIELDS.map((f) => [f.name, f.type === 'bool' ? !!form[f.name] : form[f.name] === '' ? null : form[f.name]]));
    if (await act.run(() => api(form.id ? `/items/${form.id}` : '/items', { method: form.id ? 'PUT' : 'POST', body: JSON.stringify(payload) }))) onDone();
  };
  return (
    <form className="card form" onSubmit={save}>
      {ITEM_FIELDS.map((f) => <FieldInput key={f.name} field={f} source={f.source} value={form[f.name]} onChange={(v) => setForm({ ...form, [f.name]: v })} />)}
      <ErrorMsg error={act.error} />
      <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={onDone}>Cancelar</button></div>
    </form>
  );
}

export function Items() {
  const [f, setF] = useState({ search: '', kind: '', low: false, page: 0 });
  const rows = 25;
  const list = useResource<Paged<Item>>(`/items?${qs({ search: f.search, kind: f.kind, low: f.low || undefined, page: f.page, rows })}`, ['stock', 'requisitions']);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="Materiales e insumos"><button onClick={() => setCreating(true)}>Nuevo artículo</button></PageHeader>
      {creating && <ItemForm initial={blank()} onDone={() => { setCreating(false); list.reload(); }} />}
      <div className="filters">
        <input placeholder="Buscar por nombre, código o categoría" value={f.search} onChange={(e) => setF({ ...f, page: 0, search: e.target.value })} />
        <select value={f.kind} onChange={(e) => setF({ ...f, page: 0, kind: e.target.value })}>
          <option value="">Todos los tipos</option>
          {ITEM_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={f.low} onChange={(e) => setF({ ...f, page: 0, low: e.target.checked })} />Bajo stock mínimo</label>
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Código</th><th>Nombre</th><th>Tipo</th><th>Proveedor</th><th className="num">Costo</th><th className="num">Stock</th><th className="num">Reservado</th><th className="num">Disponible</th><th className="num">Mínimo</th></tr></thead>
        <tbody>
          {list.data?.items.map((i) => (
            <tr key={i.id} className={i.active ? '' : 'inactive'}>
              <td>{i.code}</td>
              <td><Link to={`/stock/articulos/${i.id}`}>{i.name}</Link></td>
              <td>{ITEM_KINDS.find((k) => k.value === i.kind)?.label}</td>
              <td>{i.supplier?.name}</td>
              <td className="num">{i.unitCost ? money(i.unitCost, i.currency) : ''}</td>
              <td className="num">{num(i.stock)} {i.unit}</td>
              <td className="num">{num(i.reserved)}</td>
              <td className={`num ${Number(i.stock) < Number(i.minStock) ? 'warn' : ''}`}>{num(i.available)}</td>
              <td className="num">{num(i.minStock)}</td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={9} className="empty">Sin artículos.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
