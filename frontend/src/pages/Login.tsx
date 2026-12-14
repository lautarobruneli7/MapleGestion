import { ArrowRight, BarChart3, Calculator, Eye, EyeOff, Factory, Loader2, Lock, Mail } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth';

export function Login() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const next = params.get('continue') ?? '/';

  if (user) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
      navigate(next, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <section className="login-art" aria-hidden>
        <div className="mark big">G</div>
        <h2>Toda la gráfica en un solo lugar.</h2>
        <p>Presupuestos, producción, stock y facturación conectados en tiempo real.</p>
        <ul>
          <li><Calculator size={18} />Cotizador por costos con imposición y demasías</li>
          <li><Factory size={18} />Planificación y sesiones de trabajo por máquina</li>
          <li><BarChart3 size={18} />Estadísticas comerciales y comisiones</li>
        </ul>
      </section>
      <section className="login-form">
        <form onSubmit={submit} noValidate>
          <div className="mark" aria-hidden>G</div>
          <h1>Ingresá a Gestión</h1>
          <p className="hint">Usá tu e-mail y contraseña de la empresa.</p>
          <label htmlFor="email">E-mail</label>
          <div className="field">
            <Mail size={18} aria-hidden />
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <label htmlFor="password">Contraseña</label>
          <div className="field">
            <Lock size={18} aria-hidden />
            <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="icon-btn ghost" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary-lg" disabled={busy || !email || !password}>
            {busy ? <><Loader2 size={18} className="spin" aria-hidden />Ingresando…</> : <>Ingresar<ArrowRight size={18} aria-hidden /></>}
          </button>
        </form>
      </section>
    </main>
  );
}
