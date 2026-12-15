import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../api';
import { dateTime } from '../../format';
import { useResource } from '../../hooks';
import { subscribe } from '../../realtime';
import { ErrorMsg, PageHeader } from '../../components/ui';

type N = { id: number; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };
type List = { items: N[]; unread: number };

function useNotifications() {
  const r = useResource<List>('/notifications');
  useEffect(() => subscribe((e) => { if (e.topic === 'notification') r.reload(); }), [r.reload]);
  const read = async (ids?: number[]) => { await api('/notifications/read', { method: 'POST', body: JSON.stringify({ ids }) }); r.reload(); };
  return { ...r, read };
}

/** Campana del encabezado con las últimas notificaciones, en tiempo real. */
export function NotificationBell() {
  const n = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const unread = n.data?.unread ?? 0;
  const go = async (x: N) => {
    setOpen(false);
    if (!x.readAt) await n.read([x.id]);
    if (x.link) nav(x.link);
  };
  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" aria-label={`Notificaciones${unread ? ` (${unread} sin leer)` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell size={18} />{unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="dropdown pop">
          {n.data?.items.slice(0, 8).map((x) => (
            <button key={x.id} className={`item ${x.readAt ? '' : 'unread'}`} onClick={() => go(x)}>
              <strong>{x.title}</strong>{x.body && <span>{x.body}</span>}<small>{dateTime(x.createdAt)}</small>
            </button>
          ))}
          {n.data?.items.length === 0 && <p className="empty">Sin notificaciones.</p>}
          <div className="dropdown-foot">
            {unread > 0 && <button className="secondary" onClick={() => n.read()}>Marcar todo leído</button>}
            <Link to="/notificaciones" onClick={() => setOpen(false)}>Ver todas</Link>
          </div>
        </div>
      )}
    </div>
  );
}

export function Notifications() {
  const n = useNotifications();
  return (
    <>
      <PageHeader title="Notificaciones">{(n.data?.unread ?? 0) > 0 && <button className="secondary" onClick={() => n.read()}>Marcar todo leído</button>}</PageHeader>
      <ErrorMsg error={n.error} />
      <table>
        <tbody>
          {n.data?.items.map((x) => (
            <tr key={x.id} className={x.readAt ? 'inactive' : ''}>
              <td>{dateTime(x.createdAt)}</td>
              <td>{x.link ? <Link to={x.link} onClick={() => !x.readAt && n.read([x.id])}>{x.title}</Link> : x.title}</td>
              <td>{x.body}</td>
              <td className="actions">{!x.readAt && <button className="secondary" onClick={() => n.read([x.id])}>Leída</button>}</td>
            </tr>
          ))}
          {n.data?.items.length === 0 && <tr><td className="empty">Sin notificaciones.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
