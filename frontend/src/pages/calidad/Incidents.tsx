import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../../api';
import { Comments } from '../../components/Comments';
import { Field, FieldInput } from '../../components/CatalogPage';
import { dateTime, money } from '../../format';
import { Paged, qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';

export const INCIDENT_STATUS: Record<string, { label: string; color: string }> = {
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  analisis: { label: 'En análisis', color: '#c27a00' },
  ejecucion: { label: 'En ejecución', color: '#3b63d6' },
  verificacion: { label: 'En verificación', color: '#6941c6' },
  cerrado: { label: 'Cerrado', color: '#2e8540' },
  no_procedente: { label: 'No procedente', color: '#a0a0a0' },
};
const ORIGINS = [{ value: 'interno', label: 'Interno' }, { value: 'cliente', label: 'Reclamo de cliente' }, { value: 'proveedor', label: 'Proveedor' }];
const SEVERITIES = [{ value: 'observacion', label: 'Observación' }, { value: 'menor', label: 'Menor' }, { value: 'mayor', label: 'Mayor' }, { value: 'critica', label: 'Crítica' }];

const FIELDS: Field[] = [
  { name: 'title', label: 'Título', required: true },
  { name: 'origin', label: 'Origen', type: 'select', options: ORIGINS, required: true, default: 'interno' },
  { name: 'severity', label: 'Gravedad', type: 'select', options: SEVERITIES, required: true, default: 'menor' },
  { name: 'orderId', label: 'Orden N°', type: 'number' },
  { name: 'clientId', label: 'Cliente', type: 'select', source: '/clients?active=true' },
  { name: 'supplierId', label: 'Proveedor', type: 'select', source: '/suppliers?active=true' },
  { name: 'responsibleId', label: 'Responsable', type: 'select', source: '/users' },
  { name: 'cost', label: 'Costo estimado', type: 'money' },
  { name: 'description', label: 'Descripción', type: 'textarea' },
  { name: 'rootCause', label: 'Causa raíz', type: 'textarea' },
  { name: 'correctiveAction', label: 'Acción correctiva', type: 'textarea' },
  { name: 'verification', label: 'Verificación de eficacia', type: 'textarea' },
];

type Incident = Record<string, any> & { id: number; title: string; status: string; origin: string; severity: string; createdAt: string; next?: string[] };

const toPayload = (form: Record<string, any>) => Object.fromEntries(FIELDS.map((f) => [f.name, form[f.name] === '' || form[f.name] === undefined ? null : form[f.name]]));

export function Incidents() {
  const [f, setF] = useState({ search: '', status: '', origin: '', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Incident> & { byStatus?: Record<string, number> }>(`/incidents?${qs({ ...f, rows })}`);
  const nav = useNavigate();
  return (
    <>
      <PageHeader title="Incidentes"><button onClick={() => nav('/calidad/incidentes/nuevo')}>Nuevo incidente</button></PageHeader>
      <div className="tabs">
        <button className={f.status === '' ? 'on' : ''} onClick={() => setF({ ...f, page: 0, status: '' })}>Todos</button>
        {Object.entries(INCIDENT_STATUS).map(([k, v]) => (
          <button key={k} className={f.status === k ? 'on' : ''} onClick={() => setF({ ...f, page: 0, status: k })}>{v.label} ({list.data?.byStatus?.[k] ?? 0})</button>
        ))}
      </div>
      <div className="filters">
        <input placeholder="Buscar" value={f.search} onChange={(e) => setF({ ...f, page: 0, search: e.target.value })} />
        <select value={f.origin} onChange={(e) => setF({ ...f, page: 0, origin: e.target.value })}>
          <option value="">Todos los orígenes</option>
          {ORIGINS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>N°</th><th>Título</th><th>Origen</th><th>Gravedad</th><th>Cliente / proveedor</th><th>Orden</th><th>Responsable</th><th>Alta</th><th>Estado</th></tr></thead>
        <tbody>
          {list.data?.items.map((i) => (
            <tr key={i.id}>
              <td>{i.id}</td>
              <td><Link to={`/calidad/incidentes/${i.id}`}>{i.title}</Link></td>
              <td>{ORIGINS.find((o) => o.value === i.origin)?.label}</td>
              <td>{SEVERITIES.find((o) => o.value === i.severity)?.label}</td>
              <td>{i.client?.name ?? i.supplier?.name}</td>
              <td>{i.orderId}</td>
              <td>{i.responsible?.name}</td>
              <td>{dateTime(i.createdAt)}</td>
              <td><Badge status={i.status} map={INCIDENT_STATUS} /></td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={9} className="empty">Sin incidentes.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}

export function IncidentDetail() {
  const { id } = useParams();
  const isNew = id === 'nuevo';
  const inc = useResource<Incident>(isNew ? null : `/incidents/${id}`);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const act = useAction();
  const nav = useNavigate();
  const data = isNew ? Object.fromEntries(FIELDS.map((f) => [f.name, f.default ?? ''])) : inc.data;
  const values = form ?? (data ? Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? ''])) : null);
  if (!values) return <ErrorMsg error={inc.error} />;
  const closed = !isNew && ['cerrado', 'no_procedente'].includes(inc.data!.status);

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    let created: Incident | undefined;
    const ok = await act.run(async () => {
      created = await api<Incident>(isNew ? '/incidents' : `/incidents/${id}`, { method: isNew ? 'POST' : 'PUT', body: JSON.stringify(toPayload(values)) });
    });
    if (!ok) return false;
    setForm(null);
    if (isNew) nav(`/calidad/incidentes/${created!.id}`, { replace: true });
    else inc.reload();
    return true;
  };
  const advance = async (status: string) => {
    // Guarda primero lo editado: el paso de estado exige causa raíz, acción y verificación cargadas.
    if (form && !(await save())) return;
    if (await act.run(() => api(`/incidents/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }))) inc.reload();
  };

  return (
    <>
      <PageHeader title={isNew ? 'Nuevo incidente' : `Incidente ${id}`}>
        {!isNew && <Badge status={inc.data!.status} map={INCIDENT_STATUS} />}
        {!isNew && inc.data!.next?.map((s) => <button key={s} className="secondary" disabled={act.busy} onClick={() => advance(s)}>Pasar a {INCIDENT_STATUS[s].label.toLowerCase()}</button>)}
      </PageHeader>
      <form className="card form" onSubmit={save}>
        {FIELDS.map((f) => <FieldInput key={f.name} field={f} source={f.source} value={values[f.name]} onChange={(v) => setForm({ ...values, [f.name]: v })} />)}
        <ErrorMsg error={act.error} />
        {!closed && <div className="full"><button disabled={act.busy || (!form && !isNew)}>Guardar</button></div>}
        {!isNew && inc.data!.cost && <p className="full hint">Costo de no calidad: {money(inc.data!.cost)}</p>}
      </form>
      {!isNew && <Comments entity="incident" id={id!} />}
    </>
  );
}
