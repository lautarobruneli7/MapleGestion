import { FormEvent, useState } from 'react';
import { api } from '../../api';
import { Field, FieldInput } from '../../components/CatalogPage';
import { dateTime } from '../../format';
import { Paged, qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';

export const CLAIM_STATUS: Record<string, { label: string; color: string }> = {
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  revisado: { label: 'Revisado', color: '#c27a00' },
  enviado: { label: 'Enviado al proveedor', color: '#3b63d6' },
  respondido: { label: 'Respondido', color: '#6941c6' },
  verificando: { label: 'Verificando', color: '#b54708' },
  cerrado: { label: 'Cerrado', color: '#2e8540' },
};

const FIELDS: Field[] = [
  { name: 'supplierId', label: 'Proveedor', type: 'select', source: '/suppliers?active=true', required: true },
  { name: 'subject', label: 'Asunto', required: true },
  { name: 'incidentId', label: 'Incidente N°', type: 'number' },
  { name: 'description', label: 'Descripción del problema', type: 'textarea' },
  { name: 'response', label: 'Respuesta del proveedor', type: 'textarea' },
  { name: 'supplierActions', label: 'Acciones del proveedor', type: 'textarea' },
];

type Claim = Record<string, any> & { id: number; subject: string; status: string; createdAt: string; supplier: { name: string }; next: string[] };

export function SupplierClaims() {
  const [f, setF] = useState({ status: '', supplierId: '', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Claim>>(`/supplier-claims?${qs({ ...f, rows })}`);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const act = useAction();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = Object.fromEntries(FIELDS.map((x) => [x.name, form![x.name] === '' || form![x.name] === undefined ? null : form![x.name]]));
    if (await act.run(() => api(form!.id ? `/supplier-claims/${form!.id}` : '/supplier-claims', { method: form!.id ? 'PUT' : 'POST', body: JSON.stringify(body) }))) { setForm(null); list.reload(); }
  };
  const advance = async (c: Claim, status: string) => {
    if (await act.run(() => api(`/supplier-claims/${c.id}/status`, { method: 'POST', body: JSON.stringify({ status }) }))) list.reload();
  };

  return (
    <>
      <PageHeader title="Reclamos a proveedores"><button onClick={() => setForm({})}>Nuevo reclamo</button></PageHeader>
      {form && (
        <form className="card form" onSubmit={save}>
          {FIELDS.map((x) => <FieldInput key={x.name} field={x} source={x.source} value={form[x.name]} onChange={(v) => setForm({ ...form, [x.name]: v })} />)}
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      )}
      <div className="filters">
        <select value={f.status} onChange={(e) => setF({ ...f, page: 0, status: e.target.value })}>
          <option value="">Todos los estados</option>
          {Object.entries(CLAIM_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      {!form && <ErrorMsg error={act.error || list.error} />}
      <table>
        <thead><tr><th>N°</th><th>Proveedor</th><th>Asunto</th><th>Incidente</th><th>Alta</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((c) => (
            <tr key={c.id}>
              <td>{c.id}</td><td>{c.supplier.name}</td><td>{c.subject}</td><td>{c.incidentId}</td><td>{dateTime(c.createdAt)}</td>
              <td><Badge status={c.status} map={CLAIM_STATUS} /></td>
              <td className="actions">
                <button className="secondary" onClick={() => setForm(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ?? ''])))}>Editar</button>
                {(c.next ?? []).map((s) => <button key={s} className="secondary" onClick={() => advance(c, s)}>{CLAIM_STATUS[s].label}</button>)}
              </td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={7} className="empty">Sin reclamos.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
