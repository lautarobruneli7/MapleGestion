import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api';
import { Badge, ErrorMsg, PageHeader, Pager } from '../../components/ui';
import { dateTime } from '../../format';
import { qs, useAction, useResource } from '../../hooks';

export const EMAIL_STATUS: Record<string, { label: string; color: string }> = {
  no_respondido: { label: 'No respondido', color: '#d92d20' },
  avisado: { label: 'Recordado', color: '#3b63d6' },
  respondido: { label: 'Respondido', color: '#2e8540' },
  vencido: { label: 'Vencido', color: '#808080' },
  error: { label: 'Error', color: '#b42318' },
};

type Row = {
  id: number; subject: string; recipients: string[]; status: string; sentAt: string; dueAt: string; viewedAt: string | null;
  respondedAt: string | null; response: string | null; error: string | null; opportunity: { id: number }; client: { name: string }; sentBy: { name: string };
};

export function QuoteEmails() {
  const [f, setF] = useState({ status: '', page: 0 });
  const rows = 25;
  const list = useResource<{ items: Row[]; total: number; byStatus: Record<string, number>; mode: string }>(`/quote-emails?${qs({ ...f, rows })}`);
  const act = useAction();

  return (
    <>
      <PageHeader title="Envíos de cotizaciones" />
      {list.data?.mode === 'local' && <p className="hint warn">Sin servidor de correo configurado: los envíos se registran pero no salen. Configurá SMTP_HOST para enviarlos de verdad.</p>}
      <div className="chips">
        <button className={f.status === '' ? 'chip active' : 'chip'} onClick={() => setF({ status: '', page: 0 })}>Todos</button>
        {Object.entries(EMAIL_STATUS).map(([k, v]) => (
          <button key={k} className={f.status === k ? 'chip active' : 'chip'} onClick={() => setF({ status: k, page: 0 })}>{v.label} <strong>{list.data?.byStatus[k] ?? 0}</strong></button>
        ))}
      </div>
      <ErrorMsg error={act.error || list.error} />
      <table>
        <thead><tr><th>Enviado</th><th>Presupuesto</th><th>Cliente</th><th>Para</th><th>Estado</th><th>Seguimiento</th><th /></tr></thead>
        <tbody>
          {list.data?.items.map((e) => (
            <tr key={e.id}>
              <td>{dateTime(e.sentAt)}<br /><small>{e.sentBy.name}</small></td>
              <td><Link to={`/presupuestos/${e.opportunity.id}`}>Nº {e.opportunity.id}</Link><br /><small>{e.subject}</small></td>
              <td>{e.client.name}</td>
              <td><small>{e.recipients.join(', ')}</small></td>
              <td><Badge status={e.status} map={EMAIL_STATUS} /></td>
              <td>
                <small>
                  {e.viewedAt ? `Visto ${dateTime(e.viewedAt)}` : 'Sin abrir'}<br />
                  {e.response ? `Respuesta: ${e.response}` : `Vence ${dateTime(e.dueAt)}`}
                  {e.error && <><br />{e.error}</>}
                </small>
              </td>
              <td className="actions">
                {['no_respondido', 'avisado', 'vencido'].includes(e.status) && (
                  <button className="secondary" disabled={act.busy} onClick={() => act.run(() => api(`/quote-emails/${e.id}/remind`, { method: 'POST', body: '{}' })).then(() => list.reload())}>Enviar recordatorio</button>
                )}
              </td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={7} className="empty">No hay envíos.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
