import { useEffect, useState } from 'react';
import { api } from '../../api';
import { dateOnly } from '../../format';
import { qs, useAction, useResource } from '../../hooks';
import { Badge, ErrorMsg, PageHeader } from '../../components/ui';
import { minutes, Ticket, TICKET_STATUS } from './tickets';

type Session = { id: number; startedAt: string; ticket: { id: number; process: string; orderId: number } | null; task: { id: number; name: string } | null };
type Work = {
  profiles: { id: number; name: string; type: string }[];
  tickets: Ticket[];
  tasks: { id: number; name: string; description: string | null; periodicity: string }[];
};

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return <span className="timer">{p(Math.floor(s / 3600))}:{p(Math.floor(s / 60) % 60)}:{p(s % 60)}</span>;
}

/** Panel del operario: su sesión en curso, los tickets de su sector o asignados y sus tareas habituales. */
export function MyWork() {
  const [profile, setProfile] = useState('');
  const work = useResource<Work>(`/my-work?${qs({ jobProfileId: profile })}`, ['tickets', 'sessions', 'routine-tasks']);
  const current = useResource<Session | null>('/sessions/current', ['tickets']);
  const [qty, setQty] = useState('');
  const act = useAction();
  const reload = () => { work.reload(); current.reload(); };
  const start = async (body: object) => { if (await act.run(() => api('/sessions/start', { method: 'POST', body: JSON.stringify(body) }))) reload(); };
  const stop = async (finish: boolean) => {
    if (await act.run(() => api('/sessions/stop', { method: 'POST', body: JSON.stringify({ finish, quantity: qty || null }) }))) { setQty(''); reload(); }
  };
  const s = current.data;
  const w = work.data;

  return (
    <>
      <PageHeader title="Mi trabajo">
        {w && w.profiles.length > 1 && (
          <select value={profile} onChange={(e) => setProfile(e.target.value)}>
            <option value="">Todos mis perfiles</option>
            {w.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </PageHeader>
      <ErrorMsg error={act.error || work.error || current.error} />
      <div className={`card session ${s ? 'running' : ''}`}>
        {s ? (
          <>
            <div>
              <small>Trabajando en</small>
              <strong>{s.ticket ? `Orden ${s.ticket.orderId} · ${s.ticket.process}` : s.task?.name}</strong>
            </div>
            <Elapsed since={s.startedAt} />
            {s.ticket && <input type="number" min={0} placeholder="Cantidad hecha" value={qty} onChange={(e) => setQty(e.target.value)} />}
            <button className="secondary" disabled={act.busy} onClick={() => stop(false)}>Pausar</button>
            {s.ticket && <button disabled={act.busy} onClick={() => stop(true)}>Terminar ticket</button>}
            {s.task && <button disabled={act.busy} onClick={() => stop(false)}>Finalizar tarea</button>}
          </>
        ) : <span>No tenés una sesión abierta. Elegí un ticket o una tarea para empezar a registrar tiempo.</span>}
      </div>
      {w && w.profiles.length === 0 && <p className="hint">No tenés perfiles de cargo asignados: solo vas a ver los tickets asignados a vos. Un administrador puede asignarte perfiles en Usuarios.</p>}
      <h3>Tickets</h3>
      <table>
        <thead><tr><th>Orden</th><th>Cliente / producto</th><th>Proceso</th><th>Máquina</th><th>Planificado</th><th>Entrega</th><th className="num">Estimado</th><th className="num">Hecho</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {w?.tickets.map((t) => (
            <tr key={t.id} className={s?.ticket?.id === t.id ? 'current' : ''}>
              <td>{t.orderId}</td>
              <td>{t.client.name}<br /><small>{t.product.name} × {t.order.quantity}</small></td>
              <td>{t.process}{t.description && <><br /><small>{t.description}</small></>}</td>
              <td>{t.machine?.name}</td>
              <td>{dateOnly(t.plannedDate)}</td>
              <td>{dateOnly(t.order.deliveryDate)}</td>
              <td className="num">{minutes(t.estimatedMinutes)}</td>
              <td className="num">{t.quantityDone}</td>
              <td><Badge status={t.status} map={TICKET_STATUS} /></td>
              <td className="actions">{s?.ticket?.id !== t.id && <button disabled={act.busy} onClick={() => start({ ticketId: t.id })}>▶ Empezar</button>}</td>
            </tr>
          ))}
          {w?.tickets.length === 0 && <tr><td colSpan={10} className="empty">No hay tickets pendientes.</td></tr>}
        </tbody>
      </table>
      <h3>Tareas habituales</h3>
      <table>
        <thead><tr><th>Tarea</th><th>Periodicidad</th><th /></tr></thead>
        <tbody>
          {w?.tasks.map((t) => (
            <tr key={t.id}>
              <td>{t.name}{t.description && <><br /><small>{t.description}</small></>}</td>
              <td>{t.periodicity}</td>
              <td className="actions">{s?.task?.id !== t.id && <button className="secondary" disabled={act.busy} onClick={() => start({ routineTaskId: t.id })}>▶ Empezar</button>}</td>
            </tr>
          ))}
          {w?.tasks.length === 0 && <tr><td colSpan={3} className="empty">Sin tareas habituales.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
