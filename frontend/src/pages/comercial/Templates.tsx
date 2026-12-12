import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api';
import { ErrorMsg, PageHeader } from '../../components/ui';
import { money } from '../../format';
import { Paged, useAction, useResource } from '../../hooks';
import { Product } from '../../types';

export type Template = { id: number; name: string; productId: number; description: string | null; notes: string | null; active: boolean; items: { quantity: number; amount: string | null; currency: 'ARS' | 'USD' }[] };
const empty = { name: '', productId: '', description: '', notes: '', active: true, items: [{ quantity: '', amount: '', currency: 'ARS' }] };

export function Templates() {
  const navigate = useNavigate();
  const list = useResource<Paged<Template>>('/quote-templates?rows=200&active=all');
  const products = useResource<Paged<Product>>('/products?rows=200');
  const [form, setForm] = useState<any>(null);
  const act = useAction();
  const pname = (id: number) => products.data?.items.find((p) => p.id === id)?.name ?? '';

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, ...d } = form;
    const body = { ...d, productId: Number(d.productId), items: d.items.filter((i: any) => i.quantity).map((i: any) => ({ ...i, amount: i.amount === '' ? null : i.amount })) };
    if (await act.run(() => api(id ? `/quote-templates/${id}` : '/quote-templates', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }))) {
      setForm(null);
      list.reload();
    }
  };
  const setItem = (i: number, patch: object) => setForm({ ...form, items: form.items.map((x: any, j: number) => (j === i ? { ...x, ...patch } : x)) });

  return (
    <>
      <PageHeader title="Plantillas de presupuesto"><button onClick={() => setForm(structuredClone(empty))}>Nueva plantilla</button></PageHeader>
      <p className="hint">Una plantilla guarda producto, descripción y cantidades habituales. Desde acá se crea un presupuesto nuevo eligiendo el cliente.</p>
      {form && (
        <form className="card form" onSubmit={save}>
          <label>Nombre *<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Producto *
            <select required value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
              <option value="">Elegí un producto</option>
              {products.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Descripción<input value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Activa</label>
          <label className="full">Notas<textarea rows={2} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <fieldset className="full">
            <legend>Cantidades</legend>
            {form.items.map((it: any, i: number) => (
              <div className="row" key={i}>
                <input type="number" min={1} placeholder="Cantidad" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} />
                <input type="number" min={0} step="0.01" placeholder="Precio (opcional)" value={it.amount ?? ''} onChange={(e) => setItem(i, { amount: e.target.value })} />
                <select value={it.currency} onChange={(e) => setItem(i, { currency: e.target.value })}><option>ARS</option><option>USD</option></select>
                <button type="button" className="secondary" onClick={() => setForm({ ...form, items: form.items.filter((_: any, j: number) => j !== i) })}>Quitar</button>
              </div>
            ))}
            <button type="button" className="secondary" onClick={() => setForm({ ...form, items: [...form.items, { quantity: '', amount: '', currency: 'ARS' }] })}>Agregar cantidad</button>
          </fieldset>
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      )}
      <table>
        <thead><tr><th>Nombre</th><th>Producto</th><th>Cantidades</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((t) => (
            <tr key={t.id} className={t.active ? '' : 'inactive'}>
              <td>{t.name}{t.description && <small> · {t.description}</small>}</td>
              <td>{pname(t.productId)}</td>
              <td>{t.items.map((i) => `${i.quantity}${i.amount ? ` (${money(i.amount, i.currency)})` : ''}`).join(', ')}</td>
              <td className="actions">
                <button onClick={() => navigate(`/presupuestos/nuevo?plantilla=${t.id}`)}>Usar</button>
                <button className="secondary" onClick={() => setForm({ ...t, items: t.items.map((i) => ({ ...i, amount: i.amount ?? '' })) })}>Editar</button>
              </td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={4} className="empty">Todavía no hay plantillas.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
