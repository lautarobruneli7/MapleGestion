import { AlertTriangle, ArrowRight, Calculator, CalendarClock, CalendarDays, CheckCircle2, ClipboardList, FilePlus2, FileText, LucideIcon, Users, Wallet } from 'lucide-react';
import { CSSProperties, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth';
import { KpiArt, KpiArtKind } from '../components/KpiArt';
import { Badge, ErrorMsg } from '../components/ui';
import { dateOnly, dateTime, money, OPP_STATUS, ORDER_STATUS } from '../format';
import { Paged, qs, useResource } from '../hooks';
import { OpportunityRow, Order } from '../types';

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Número que sube hasta su valor al aparecer. */
function CountUp({ value, format = (n) => Math.round(n).toLocaleString('es-AR') }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduceMotion()) { setShown(value); return; }
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min((t - start) / 700, 1);
      setShown(value * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

function Kpi({ icon: Icon, art, label, value, hint, tone, format, to }: {
  icon: LucideIcon; art: KpiArtKind; label: string; value: number | null; hint: string; tone: string; format?: (n: number) => string; to: string;
}) {
  return (
    <Link to={to} className="kpi" style={{ '--tone': tone } as CSSProperties}>
      <KpiArt kind={art} />
      <span className="kpi-label"><Icon size={14} aria-hidden />{label}</span>
      <strong className="kpi-value">{value === null ? <span className="skeleton" style={{ width: '4ch' }} /> : <CountUp value={value} format={format} />}</strong>
      <small>{hint}</small>
      <span className="kpi-go" aria-hidden>Ver detalle <ArrowRight size={14} /></span>
    </Link>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
};

export function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const from = useMemo(() => isoDay(new Date(Date.now() - 30 * DAY)), []);
  const today = useMemo(() => isoDay(new Date()), []);

  const stats = useResource<Record<string, number>>(`/opportunities/stats?${qs({ from })}`);
  const recent = useResource<Paged<OpportunityRow>>(`/opportunities?${qs({ from, rows: 6 })}`);
  const orders = useResource<Paged<Order>>(`/orders?${qs({ open: 'true', rows: 200 })}`);

  const s = stats.data;
  const totalOpps = s ? Object.values(s).reduce((a, b) => a + b, 0) : null;
  const decided = s ? (s.aprobada ?? 0) + (s.denegada ?? 0) + (s.cancelada ?? 0) : 0;
  const approvalRate = s ? (decided ? ((s.aprobada ?? 0) / decided) * 100 : 0) : null;

  const open = orders.data?.items ?? [];
  const overdue = open.filter((o) => o.deliveryDate && o.deliveryDate.slice(0, 10) < today);
  const portfolio = orders.data ? open.filter((o) => o.currency === 'ARS').reduce((a, o) => a + Number(o.amount), 0) : null;
  const upcoming = [...open].filter((o) => o.deliveryDate).sort((a, b) => a.deliveryDate!.localeCompare(b.deliveryDate!)).slice(0, 6);
  const byStatus = Object.entries(ORDER_STATUS)
    .map(([k, v]) => ({ k, ...v, n: open.filter((o) => o.status === k).length }))
    .filter((x) => x.n > 0);
  const maxStatus = Math.max(1, ...byStatus.map((x) => x.n));

  return (
    <div className="dashboard">
      <section className="hero">
        <div>
          <span className="pill"><CalendarDays size={15} aria-hidden />{new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span>
          <h1>{greeting()}, <span className="accent-text">{user?.name?.split(' ')[0]}</span>.</h1>
          <p className="hint">Así viene el negocio en los últimos 30 días.</p>
        </div>
        <div className="quick">
          <button className="tile" onClick={() => navigate('/presupuestos/nuevo')}>
            <span className="tile-icon" aria-hidden><FilePlus2 size={24} /></span><strong>Nuevo presupuesto</strong><small>Cargá un pedido con sus cantidades.</small>
          </button>
          <button className="tile tone-pink" onClick={() => navigate('/comercial/cotizador')}>
            <span className="tile-icon" aria-hidden><Calculator size={24} /></span><strong>Cotizador</strong><small>Calculá el precio por costos.</small>
          </button>
          <button className="tile tone-sky" onClick={() => navigate('/clientes/nuevo')}>
            <span className="tile-icon" aria-hidden><Users size={24} /></span><strong>Nuevo cliente</strong><small>Dalo de alta con sus datos fiscales.</small>
          </button>
        </div>
      </section>

      <ErrorMsg error={stats.error || orders.error || recent.error} />

      <section className="kpi-grid" aria-label="Indicadores">
        <Kpi icon={FileText} art="docs" label="Presupuestos" value={totalOpps} hint="creados en 30 días" tone="#3b82f6" to="/presupuestos" />
        <Kpi icon={CheckCircle2} art="check" label="Tasa de aprobación" value={approvalRate} hint={`${s?.aprobada ?? 0} aprobados de ${decided} resueltos`} tone="#16a34a"
          format={(n) => `${n.toFixed(0)}%`} to="/comercial/estadisticas" />
        <Kpi icon={ClipboardList} art="orders" label="Órdenes abiertas" value={orders.data ? orders.data.total : null} hint="sin entregar ni anular" tone="#f97316" to="/ordenes" />
        <Kpi icon={Wallet} art="wallet" label="Cartera abierta" value={portfolio} hint="suma de órdenes abiertas en ARS" tone="#0891b2"
          format={(n) => money(Math.round(n)).replace(/,00$/, '')} to="/ordenes" />
        <Kpi icon={AlertTriangle} art="truck" label="Entregas vencidas" value={orders.data ? overdue.length : null} hint="con fecha de entrega pasada" tone={overdue.length ? '#dc2626' : '#64748b'} to="/ordenes" />
      </section>

      <div className="dash-grid">
        <section className="card panel">
          <header><h3>Embudo de presupuestos</h3><Link to="/presupuestos" className="more">Ver todos <ArrowRight size={14} aria-hidden /></Link></header>
          {totalOpps === null ? <div className="skeleton block" /> : totalOpps === 0 ? <p className="hint">Sin presupuestos en el período.</p> : (
            <>
              <div className="stack-bar" role="img" aria-label={Object.entries(OPP_STATUS).map(([k, v]) => `${v.label}: ${s?.[k] ?? 0}`).join(', ')}>
                {Object.entries(OPP_STATUS).map(([k, v]) => (s?.[k] ? (
                  <span key={k} style={{ flexGrow: s[k], background: v.color }} title={`${v.label}: ${s[k]}`} />
                ) : null))}
              </div>
              <ul className="legend">
                {Object.entries(OPP_STATUS).map(([k, v]) => (
                  <li key={k}>
                    <Link to="/presupuestos"><span className="dot" style={{ background: v.color }} />{v.label}<strong>{s?.[k] ?? 0}</strong></Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="card panel">
          <header><h3>Órdenes por estado</h3><Link to="/ordenes" className="more">Ver órdenes <ArrowRight size={14} aria-hidden /></Link></header>
          {!orders.data ? <div className="skeleton block" /> : byStatus.length === 0 ? <p className="hint">No hay órdenes abiertas.</p> : (
            <ul className="hbars">
              {byStatus.map((x) => (
                <li key={x.k}>
                  <span>{x.label}</span>
                  <span className="track"><span className="fill" style={{ width: `${(x.n / maxStatus) * 100}%`, background: x.color }} /></span>
                  <strong>{x.n}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card panel">
          <header><h3>Últimos presupuestos</h3><Link to="/presupuestos" className="more">Ver todos <ArrowRight size={14} aria-hidden /></Link></header>
          <ul className="feed">
            {!recent.data && [0, 1, 2].map((n) => <li key={n}><span className="skeleton" style={{ width: '100%' }} /></li>)}
            {recent.data?.items.map((o) => (
              <li key={o.id}>
                <Link to={`/presupuestos/${o.id}`}>
                  <span className="feed-main"><strong>#{o.id} · {o.client.name}</strong><small>{o.product.name} · {dateTime(o.createdAt)}</small></span>
                  <Badge status={o.status} map={OPP_STATUS} />
                </Link>
              </li>
            ))}
            {recent.data?.items.length === 0 && <li className="hint">Todavía no hay presupuestos.</li>}
          </ul>
        </section>

        <section className="card panel">
          <header><h3>Próximas entregas</h3><Link to="/expedicion/entregas" className="more">Entregas <ArrowRight size={14} aria-hidden /></Link></header>
          <ul className="feed">
            {!orders.data && [0, 1, 2].map((n) => <li key={n}><span className="skeleton" style={{ width: '100%' }} /></li>)}
            {upcoming.map((o) => {
              const late = o.deliveryDate!.slice(0, 10) < today;
              return (
                <li key={o.id}>
                  <Link to={`/ordenes?search=${o.id}`}>
                    <span className={`date-pill${late ? ' late' : ''}`}><CalendarClock size={14} aria-hidden />{dateOnly(o.deliveryDate)}</span>
                    <span className="feed-main"><strong>Orden {o.id} · {o.client.name}</strong><small>{o.product.name} · {o.quantity.toLocaleString('es-AR')} u.{late ? ' · vencida' : ''}</small></span>
                    <Badge status={o.status} map={ORDER_STATUS} />
                  </Link>
                </li>
              );
            })}
            {orders.data && upcoming.length === 0 && <li className="hint">No hay entregas con fecha.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
