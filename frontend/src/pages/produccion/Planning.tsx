import { FormEvent, useState } from 'react';
import { api } from '../../api';
import { Field, FieldInput } from '../../components/CatalogPage';
import { dateOnly } from '../../format';
import { qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader } from '../../components/ui';
import { minutes, Ticket, TICKET_STATUS } from './tickets';

type Planning = {
  sectors: { id: number; name: string }[];
  machines: { id: number; name: string; sectorId: number | null }[];
  tickets: Ticket[];
  load: { machineId: number; day: string; minutes: number }[];
};

const TICKET_FIELDS: Field[] = [
  { name: 'orderId', label: 'Orden N°', type: 'number', required: true },
  { name: 'process', label: 'Proceso', required: true },
  { name: 'sectorId', label: 'Sector', type: 'select', source: '/sectors?active=true', required: true },
  { name: 'machineId', label: 'Máquina', type: 'select', source: '/machines?active=true' },
  { name: 'assignedUserId', label: 'Operario', type: 'select', source: '/users' },
  { name: 'sequence', label: 'Paso N°', type: 'number', default: 1 },
  { name: 'estimatedMinutes', label: 'Minutos estimados', type: 'number' },
  { name: 'plannedDate', label: 'Fecha planificada', type: 'date' },
  { name: 'outsourced', label: 'Tercerizado', type: 'bool' },
  { name: 'supplierId', label: 'Proveedor (si es tercerizado)', type: 'select', source: '/suppliers?active=true' },
  { name: 'description', label: 'Indicaciones', type: 'textarea' },
];

/** Jornada laboral de referencia para marcar sobrecarga de una máquina. */
const DAY_MINUTES = 8 * 60;

export function Planning() {
  const [sectorId, setSectorId] = useState('');
  const plan = useResource<Planning>(`/planning?${qs({ sectorId })}`, ['tickets', 'sessions', 'orders']);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const act = useAction();
  const d = plan.data;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, ...rest } = form!;
    const body = Object.fromEntries(TICKET_FIELDS.map((f) => [f.name, f.type === 'bool' ? !!rest[f.name] : rest[f.name] === '' ? null : rest[f.name]]));
    if (id) delete body.orderId;
    if (id) body.priority = rest.priority ?? 0;
    if (await act.run(() => api(id ? `/tickets/${id}` : '/tickets', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }))) { setForm(null); plan.reload(); }
  };
  const post = async (path: string, body: object = {}) => {
    if (await act.run(() => api(path, { method: 'POST', body: JSON.stringify(body) }))) plan.reload();
  };
  /** Sube o baja un ticket dentro de su grupo y guarda el nuevo orden de toda la cola visible. */
  const move = (group: Ticket[], idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (!d || j < 0 || j >= group.length) return;
    const ids = d.tickets.map((t) => t.id);
    const a = ids.indexOf(group[idx].id);
    const b = ids.indexOf(group[j].id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    post('/tickets/reorder', { ids });
  };

  if (!d) return <ErrorMsg error={plan.error} />;
  const machines = d.machines.filter((m) => !sectorId || m.sectorId === Number(sectorId));
  // Agrupa en una sola pasada (mantiene el orden que manda el servidor).
  const byMachine = new Map<number | null, Ticket[]>(machines.map((m) => [m.id, []]));
  byMachine.set(null, []);
  for (const t of d.tickets) (byMachine.get(t.machineId ?? null) ?? byMachine.get(null)!).push(t);
  const groups: { key: string; title: string; machineId: number | null; tickets: Ticket[] }[] = [
    ...machines.map((m) => ({ key: `m${m.id}`, title: m.name, machineId: m.id, tickets: byMachine.get(m.id)! })),
    { key: 'none', title: 'Sin máquina asignada', machineId: null, tickets: byMachine.get(null)! },
  ].filter((g) => g.tickets.length || g.machineId);

  return (
    <>
      <PageHeader title="Planificación de producción"><button onClick={() => setForm({ sequence: 1, outsourced: false })}>Nuevo ticket</button></PageHeader>
      <div className="filters">
        <select value={sectorId} onChange={(e) => setSectorId(e.target.value)}>
          <option value="">Todos los sectores</option>
          {d.sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <span className="hint">{d.tickets.length} tickets abiertos. Se ordenan por prioridad de la orden, prioridad del ticket y fecha planificada.</span>
      </div>
      {form && (
        <form className="card form" onSubmit={save}>
          <h3 className="full">{form.id ? `Ticket ${form.id} · Orden ${form.orderId}` : 'Nuevo ticket de taller'}</h3>
          {TICKET_FIELDS.filter((f) => !(form.id && f.name === 'orderId')).map((f) => (
            <FieldInput key={f.name} field={f} source={f.source} value={form[f.name]} onChange={(v) => setForm({ ...form, [f.name]: v })} />
          ))}
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      )}
      {!form && <ErrorMsg error={act.error || plan.error} />}
      {groups.map((g) => {
        const load = d.load.filter((l) => l.machineId === g.machineId);
        return (
          <section key={g.key} className="plan-group">
            <h3>
              {g.title}
              {load.map((l) => (
                <span key={l.day} className={`chip ${l.minutes > DAY_MINUTES ? 'over' : ''}`} title="Carga estimada del día">{dateOnly(l.day)}: {minutes(l.minutes)}</span>
              ))}
            </h3>
            <table>
              <thead><tr><th>Orden</th><th>Cliente / producto</th><th>Proceso</th><th>Sector</th><th>Operario</th><th>Planificado</th><th>Entrega</th><th className="num">Estimado</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {g.tickets.map((t, i) => (
                  <tr key={t.id}>
                    <td>{t.orderId}{t.order.priority && <span className="chip over">Urgente</span>}</td>
                    <td>{t.client.name}<br /><small>{t.product.name} × {t.order.quantity}</small></td>
                    <td>{t.sequence}. {t.process}{t.outsourced && <small> (tercerizado{t.supplier ? `: ${t.supplier.name}` : ''})</small>}</td>
                    <td>{t.sector.name}</td>
                    <td>{t.assigned?.name ?? <small>Sector</small>}</td>
                    <td>{dateOnly(t.plannedDate)}</td>
                    <td>{dateOnly(t.order.deliveryDate)}</td>
                    <td className="num">{minutes(t.estimatedMinutes)}</td>
                    <td><Badge status={t.status} map={TICKET_STATUS} /></td>
                    <td className="actions">
                      <button className="secondary" title="Subir" disabled={i === 0} onClick={() => move(g.tickets, i, -1)}>↑</button>
                      <button className="secondary" title="Bajar" disabled={i === g.tickets.length - 1} onClick={() => move(g.tickets, i, 1)}>↓</button>
                      <button className="secondary" onClick={() => setForm(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v ?? ''])))}>Editar</button>
                      {t.outsourced && <button className="secondary" onClick={() => post(`/tickets/${t.id}/finish`)}>Terminar</button>}
                      <button className="secondary" onClick={() => post(`/tickets/${t.id}/cancel`)}>Anular</button>
                    </td>
                  </tr>
                ))}
                {g.tickets.length === 0 && <tr><td colSpan={10} className="empty">Sin tickets.</td></tr>}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}
