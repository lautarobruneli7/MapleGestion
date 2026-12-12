import { useState } from 'react';
import { ErrorMsg, PageHeader } from '../../components/ui';
import { money, OPP_STATUS } from '../../format';
import { qs, useResource } from '../../hooks';

type Stats = {
  total: number; approved: number; conversion: number | null;
  byStatus: { status: string; currency: string; n: number; amount: string | null }[];
  bySeller: { sellerId: string | null; seller: string | null; n: number; approved: number; approvedAmount: string }[];
  byMonth: { month: string; n: number; approved: number }[];
};

const firstOfYear = () => `${new Date().getFullYear()}-01-01`;

export function Stats() {
  const [f, setF] = useState({ from: firstOfYear(), to: '' });
  const s = useResource<Stats>(`/stats/commercial?${qs(f)}`, ['opportunities']);
  const d = s.data;
  const counts = Object.keys(OPP_STATUS).map((k) => ({ k, n: d?.byStatus.filter((b) => b.status === k).reduce((a, b) => a + b.n, 0) ?? 0 }));
  const max = Math.max(1, ...counts.map((c) => c.n));
  const maxMonth = Math.max(1, ...(d?.byMonth.map((m) => m.n) ?? [1]));

  return (
    <>
      <PageHeader title="Estadísticas comerciales" />
      <div className="filters">
        <label>Desde<input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label>Hasta<input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
      </div>
      <ErrorMsg error={s.error} />
      {d && (
        <>
          <div className="kpis">
            <div className="card"><small>Presupuestos</small><strong>{d.total}</strong></div>
            <div className="card"><small>Aprobados</small><strong>{d.approved}</strong></div>
            <div className="card"><small>Conversión (sobre cerrados)</small><strong>{d.conversion === null ? '-' : `${Math.round(d.conversion * 100)}%`}</strong></div>
            {d.byStatus.filter((b) => b.status === 'aprobada').map((b) => (
              <div className="card" key={b.currency}><small>Monto aprobado {b.currency}</small><strong>{money(b.amount ?? 0, b.currency)}</strong></div>
            ))}
          </div>
          <div className="two-cols">
            <div className="card">
              <h4>Por estado</h4>
              {counts.map((c) => (
                <div className="bar-row" key={c.k}>
                  <span>{OPP_STATUS[c.k].label}</span>
                  <div className="bar"><div style={{ width: `${(c.n / max) * 100}%`, background: OPP_STATUS[c.k].color }} /></div>
                  <strong>{c.n}</strong>
                </div>
              ))}
            </div>
            <div className="card">
              <h4>Por mes (total / aprobados)</h4>
              {d.byMonth.map((m) => (
                <div className="bar-row" key={m.month}>
                  <span>{m.month}</span>
                  <div className="bar"><div style={{ width: `${(m.n / maxMonth) * 100}%`, background: '#9fb0cc' }} /><div style={{ width: `${(m.approved / maxMonth) * 100}%`, background: '#2e8540', marginTop: -10 }} /></div>
                  <strong>{m.n} / {m.approved}</strong>
                </div>
              ))}
            </div>
          </div>
          <h3>Por vendedor</h3>
          <table>
            <thead><tr><th>Vendedor</th><th className="num">Presupuestos</th><th className="num">Aprobados</th><th className="num">Conversión</th><th className="num">Monto aprobado (ARS)</th></tr></thead>
            <tbody>
              {d.bySeller.map((r) => (
                <tr key={r.sellerId ?? 'none'}>
                  <td>{r.seller ?? 'Sin responsable'}</td><td className="num">{r.n}</td><td className="num">{r.approved}</td>
                  <td className="num">{r.n ? `${Math.round((r.approved / r.n) * 100)}%` : '-'}</td><td className="num">{money(r.approvedAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
