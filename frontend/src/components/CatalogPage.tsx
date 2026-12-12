import { FormEvent, ReactNode, useState } from 'react';
import { api } from '../api';
import { Paged, qs, useAction, useResource } from '../hooks';
import { ErrorMsg, PageHeader, Pager } from './ui';

export type Field = {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'money' | 'pct' | 'bool' | 'select' | 'textarea' | 'email' | 'date';
  /** Opciones fijas o un endpoint del que se cargan ({ id, name }). */
  options?: { value: string; label: string }[];
  source?: string;
  required?: boolean;
  list?: boolean;
  default?: unknown;
  render?: (row: any) => ReactNode;
};

type Props = { title: string; endpoint: string; fields: Field[]; intro?: ReactNode; searchable?: boolean };

const blank = (fields: Field[]) =>
  Object.fromEntries(fields.map((f) => [f.name, f.default ?? (f.type === 'bool' ? (f.name === 'active' ? true : false) : '')]));

/** Pantalla ABM estándar: listado con búsqueda, alta/edición en el mismo lugar y baja/deshabilitación. */
export function CatalogPage({ title, endpoint, fields, intro, searchable = true }: Props) {
  const [f, setF] = useState({ search: '', page: 0, active: 'true' });
  const rows = 25;
  const hasActive = fields.some((x) => x.name === 'active');
  const list = useResource<Paged<any>>(`${endpoint}?${qs({ ...f, active: hasActive ? f.active || 'all' : undefined, rows })}`);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const act = useAction();
  const sources = Object.fromEntries(
    fields.filter((x) => x.source).map((x) => [x.name, x.source!]),
  );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, ...data } = form!;
    const payload = Object.fromEntries(fields.map((x) => [x.name, x.type === 'bool' ? !!data[x.name] : data[x.name] === '' ? null : data[x.name]]));
    const ok = await act.run(() => api(id ? `${endpoint}/${id}` : endpoint, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) }));
    if (ok) { setForm(null); list.reload(); }
  };
  const remove = async (row: any) => {
    if (await act.run(() => api(`${endpoint}/${row.id}`, { method: 'DELETE' }))) list.reload();
  };
  const listFields = fields.filter((x) => x.list !== false && x.type !== 'textarea');

  return (
    <>
      <PageHeader title={title}><button onClick={() => setForm(blank(fields))}>Nuevo</button></PageHeader>
      {intro}
      {form && (
        <form className="card form" onSubmit={save}>
          {fields.map((x) => <FieldInput key={x.name} field={x} source={sources[x.name]} value={form[x.name]} onChange={(v) => setForm({ ...form, [x.name]: v })} />)}
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      )}
      <div className="filters">
        {searchable && <input placeholder="Buscar" value={f.search} onChange={(e) => setF({ ...f, page: 0, search: e.target.value })} />}
        {hasActive && <label className="check"><input type="checkbox" checked={f.active === 'true'} onChange={(e) => setF({ ...f, page: 0, active: e.target.checked ? 'true' : '' })} />Solo activos</label>}
      </div>
      {!form && <ErrorMsg error={act.error || list.error} />}
      <table>
        <thead><tr>{listFields.map((x) => <th key={x.name} className={['money', 'number', 'pct'].includes(x.type ?? '') ? 'num' : ''}>{x.label}</th>)}<th /></tr></thead>
        <tbody>
          {list.data?.items.map((r) => (
            <tr key={r.id} className={r.active === false ? 'inactive' : ''}>
              {listFields.map((x) => <td key={x.name} className={['money', 'number', 'pct'].includes(x.type ?? '') ? 'num' : ''}><Cell field={x} row={r} /></td>)}
              <td className="actions">
                <button className="secondary" onClick={() => setForm({ ...blank(fields), ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])) })}>Editar</button>
                <button className="secondary" onClick={() => remove(r)}>Borrar</button>
              </td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={listFields.length + 1} className="empty">Sin registros.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}

function useOptions(field: Field, source?: string) {
  const r = useResource<Paged<{ id: number | string; name: string }> | { id: string; name: string }[]>(source ? `${source}${source.includes('?') ? '&' : '?'}rows=200` : null);
  if (field.options) return field.options;
  const data = r.data ? (Array.isArray(r.data) ? r.data : r.data.items) : [];
  return data.map((o) => ({ value: String(o.id), label: o.name }));
}

function Cell({ field, row }: { field: Field; row: any }) {
  const opts = useOptions(field, field.source);
  const v = row[field.name];
  if (field.render) return <>{field.render(row)}</>;
  if (field.type === 'bool') return <>{v ? 'Sí' : 'No'}</>;
  if (field.type === 'money') return <>{v !== null && v !== '' ? Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2 }) : ''}</>;
  if (field.type === 'pct') return <>{v !== null && v !== '' ? `${Number(v)}%` : ''}</>;
  if (field.type === 'select') return <>{opts.find((o) => o.value === String(v))?.label ?? ''}</>;
  return <>{v ?? ''}</>;
}

export function FieldInput({ field, value, onChange, source }: { field: Field; value: any; onChange: (v: any) => void; source?: string }) {
  const opts = useOptions(field, source);
  const t = field.type ?? 'text';
  if (t === 'bool') return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />{field.label}</label>;
  if (t === 'select') {
    return (
      <label>{field.label}{field.required && ' *'}
        <select required={field.required} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">{field.required ? 'Elegí una opción' : 'Ninguno'}</option>
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
    );
  }
  if (t === 'textarea') return <label className="full">{field.label}<textarea rows={3} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></label>;
  const type = t === 'money' || t === 'pct' ? 'number' : t;
  return (
    <label>{field.label}{field.required && ' *'}
      <input type={type} required={field.required} step={t === 'money' ? '0.01' : t === 'pct' ? '0.01' : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
