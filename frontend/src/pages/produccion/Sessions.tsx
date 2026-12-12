import { useState } from 'react';
import { dateTime } from '../../format';
import { Paged, qs, useResource } from '../../hooks';
import { ErrorMsg, PageHeader, Pager } from '../../components/ui';
import { minutes } from './tickets';

type S = {
  id: number; startedAt: string; endedAt: string | null; minutes: number; quantity: number | null; notes: string | null;
  user: { id: string; name: string }; ticket: { id: number; process: string; orderId: number } | null; task: { id: number; name: string } | null;
};

/** Sesiones de tiempo registradas por los operarios. */
export function Sessions() {
  const [f, setF] = useState({ userId: '', from: '', to: '', open: false, page: 0 });
  const rows = 50;
  const users = useResource<{ id: string; name: string }[]>('/users');
  const list = useResource<Paged<S> & { totalMinutes: number }>(`/sessions?${qs({ ...f, open: f.open || undefined, rows })}`, ['tickets']);
  return (
    <>
      <PageHeader title="Sesiones de tiempo" />
      <div className="filters">
        <select value={f.userId} onChange={(e) => setF({ ...f, page: 0, userId: e.target.value })}>
          <option value="">Todos los usuarios</option>
          {users.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <label>Desde <input type="date" value={f.from} onChange={(e) => setF({ ...f, page: 0, from: e.target.value })} /></label>
        <label>Hasta <input type="date" value={f.to} onChange={(e) => setF({ ...f, page: 0, to: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, page: 0, open: e.target.checked })} />Solo en curso</label>
        {list.data && <strong>Total: {minutes(list.data.totalMinutes) || '0h 00m'}</strong>}
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Usuario</th><th>Trabajo</th><th>Inicio</th><th>Fin</th><th className="num">Duración</th><th className="num">Cantidad</th><th>Notas</th></tr></thead>
        <tbody>
          {list.data?.items.map((s) => (
            <tr key={s.id}>
              <td>{s.user.name}</td>
              <td>{s.ticket ? `Orden ${s.ticket.orderId} · ${s.ticket.process}` : s.task?.name}</td>
              <td>{dateTime(s.startedAt)}</td>
              <td>{s.endedAt ? dateTime(s.endedAt) : <span className="chip">En curso</span>}</td>
              <td className="num">{minutes(s.minutes) || '0h 00m'}</td>
              <td className="num">{s.quantity ?? ''}</td>
              <td>{s.notes}</td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={7} className="empty">Sin sesiones.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
