import { FormEvent, useState } from 'react';
import { api } from '../api';
import { ErrorMsg, PageHeader, Pager } from '../components/ui';
import { Paged, qs, useResource } from '../hooks';
import { Product } from '../types';

const empty = { name: '', description: '', vatRate: '21', vatExempt: false, active: true };

export function Products() {
  const [f, setF] = useState({ search: '', active: 'true', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Product>>(`/products?${qs({ ...f, active: f.active || 'all', rows })}`);
  const [form, setForm] = useState<typeof empty & { id?: number }>(empty);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const { id, ...data } = form;
      await api(id ? `/products/${id}` : '/products', { method: id ? 'PUT' : 'POST', body: JSON.stringify({ ...data, vatRate: Number(data.vatRate) }) });
      setShow(false);
      list.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      <PageHeader title="Productos"><button onClick={() => { setForm(empty); setShow(true); }}>Nuevo producto</button></PageHeader>
      {show && (
        <form className="card form" onSubmit={submit}>
          <label>Nombre *<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>IVA %<input type="number" min={0} max={100} step="0.5" value={form.vatRate} onChange={(e) => setForm({ ...form, vatRate: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={form.vatExempt} onChange={(e) => setForm({ ...form, vatExempt: e.target.checked })} />Exento de IVA</label>
          <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Activo</label>
          <label className="full">Descripción<textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <ErrorMsg error={error} />
          <div className="full"><button>Guardar</button> <button type="button" className="secondary" onClick={() => setShow(false)}>Cancelar</button></div>
        </form>
      )}
      <div className="filters">
        <input placeholder="Buscar producto" value={f.search} onChange={(e) => setF({ ...f, page: 0, search: e.target.value })} />
        <label className="check"><input type="checkbox" checked={f.active === 'true'} onChange={(e) => setF({ ...f, page: 0, active: e.target.checked ? 'true' : '' })} />Solo activos</label>
      </div>
      <table>
        <thead><tr><th>Nombre</th><th>IVA</th><th>Descripción</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((p) => (
            <tr key={p.id} className={p.active ? '' : 'inactive'}>
              <td>{p.name}</td>
              <td>{p.vatExempt ? 'Exento' : `${Number(p.vatRate)}%`}</td>
              <td>{p.description}</td>
              <td className="actions"><button className="secondary" onClick={() => { setForm({ id: p.id, name: p.name, description: p.description ?? '', vatRate: String(Number(p.vatRate)), vatExempt: p.vatExempt, active: p.active }); setShow(true); }}>Editar</button></td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={4} className="empty">No hay productos.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
