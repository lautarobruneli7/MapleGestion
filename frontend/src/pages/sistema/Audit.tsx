import { Fragment, useState } from 'react';
import { dateTime } from '../../format';
import { Paged, qs, useResource } from '../../hooks';
import { ErrorMsg, PageHeader, Pager } from '../../components/ui';

type Log = { id: number; method: string; path: string; status: number; payload: unknown; createdAt: string; user: { id: string; name: string } | null };
const METHOD: Record<string, string> = { POST: 'Alta / acción', PUT: 'Modificación', PATCH: 'Modificación', DELETE: 'Baja' };

/** Registro de todas las operaciones que modificaron datos (solo administradores). */
export function Audit() {
  const [f, setF] = useState({ userId: '', page: 0 });
  const rows = 50;
  const users = useResource<{ id: string; name: string }[]>('/users');
  const list = useResource<Paged<Log>>(`/audit?${qs({ ...f, rows })}`);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <PageHeader title="Auditoría" />
      <div className="filters">
        <select value={f.userId} onChange={(e) => setF({ page: 0, userId: e.target.value })}>
          <option value="">Todos los usuarios</option>
          {users.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Fecha</th><th>Usuario</th><th>Operación</th><th>Recurso</th><th>Resultado</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((l) => (
            <Fragment key={l.id}>
              <tr>
                <td>{dateTime(l.createdAt)}</td><td>{l.user?.name ?? '-'}</td><td>{METHOD[l.method] ?? l.method}</td><td><code>{l.path}</code></td>
                <td className={l.status >= 400 ? 'warn' : ''}>{l.status}</td>
                <td className="actions">{l.payload != null && <button className="secondary" onClick={() => setOpen(open === l.id ? null : l.id)}>Datos</button>}</td>
              </tr>
              {open === l.id && <tr><td colSpan={6}><pre>{JSON.stringify(l.payload, null, 2)}</pre></td></tr>}
            </Fragment>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={6} className="empty">Sin registros.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
