import { useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../api';
import { ErrorMsg } from '../components/ui';
import { money } from '../format';
import { useAction, useResource } from '../hooks';

type View = {
  company: string; status: string; response: string | null; canRespond: boolean;
  opportunity: { id: number; description: string | null; client: string; product: string };
  quotes: { id: number; quantity: number; amount: string; currency: string; vatRate: string; vatExempt: boolean; status: string }[];
};

/** Página pública que abre el cliente desde el email para ver y responder la cotización. */
export function PublicQuote() {
  const { token } = useParams();
  const view = useResource<View>(`/public/quotes/${token}`);
  const [quoteId, setQuoteId] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [done, setDone] = useState('');
  const act = useAction();
  const v = view.data;

  const respond = async (action: 'aprobar' | 'rechazar' | 'consultar') => {
    let msg = '';
    const ok = await act.run(async () => {
      msg = (await api<{ message: string }>(`/public/quotes/${token}/respond`, { method: 'POST', body: JSON.stringify({ action, quoteId, comment }) })).message;
    });
    if (ok) { setDone(msg); view.reload(); }
  };

  if (!v) return <main className="public"><ErrorMsg error={view.error} />{!view.error && <p>Cargando…</p>}</main>;
  return (
    <main className="public">
      <div className="card">
        <h2>{v.company}</h2>
        <p>Cotización Nº {v.opportunity.id} para <strong>{v.opportunity.client}</strong></p>
        <p>{v.opportunity.product}{v.opportunity.description && ` · ${v.opportunity.description}`}</p>
        <table>
          <thead><tr><th /><th>Cantidad</th><th className="num">Precio</th><th className="num">Unitario</th></tr></thead>
          <tbody>
            {v.quotes.map((q) => (
              <tr key={q.id} className={q.status === 'aprobado' ? 'priority' : ''}>
                <td>{v.canRespond && <input type="radio" name="q" checked={quoteId === q.id} onChange={() => setQuoteId(q.id)} />}</td>
                <td>{q.quantity.toLocaleString('es-AR')}</td>
                <td className="num">{money(q.amount, q.currency)}{!q.vatExempt && <small> + IVA {Number(q.vatRate)}%</small>}</td>
                <td className="num">{money(Number(q.amount) / q.quantity, q.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {done && <p className="ok">{done}. ¡Gracias!</p>}
        {v.canRespond ? (
          <div className="form" style={{ marginTop: '1rem' }}>
            <label className="full">Comentario (opcional)<textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
            <ErrorMsg error={act.error} />
            <div className="full actions-row">
              <button disabled={!quoteId || act.busy} onClick={() => respond('aprobar')}>Aprobar la cantidad elegida</button>
              <button className="secondary" disabled={act.busy || !comment} onClick={() => respond('consultar')}>Enviar consulta</button>
              <button className="secondary" disabled={act.busy} onClick={() => respond('rechazar')}>Rechazar</button>
            </div>
          </div>
        ) : (
          !done && <p><small>{v.response ? `Respuesta registrada: ${v.response}` : 'Esta cotización ya no admite respuestas.'}</small></p>
        )}
      </div>
    </main>
  );
}
