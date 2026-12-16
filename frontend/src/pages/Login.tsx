import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth';

/** Mensajes del panel ilustrado; rotan solos y se pueden elegir con los puntos. */
const SLIDES = [
  { title: 'Bienvenido de nuevo.', text: 'Presupuestos, producción, stock y facturación en un solo lugar.' },
  { title: 'Cotizá por costos.', text: 'Imposición, demasías y procesos calculados al instante.' },
  { title: 'Seguí cada trabajo.', text: 'Planificación y sesiones por máquina, en tiempo real.' },
];
const SLIDE_MS = 6000;

export function Login() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [slide, setSlide] = useState(0);
  const next = params.get('continue') ?? '/';

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => setSlide((s) => (s + 1) % SLIDES.length), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [slide]);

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
      <div className="login-card">
        <section className="login-art">
          <svg className="waves" viewBox="0 0 400 500" preserveAspectRatio="none" aria-hidden>
            <path d="M0 210 C 90 170, 170 250, 260 230 S 380 170, 400 190 L400 500 L0 500 Z" fill="rgb(255 255 255 / .07)" />
            <path d="M0 300 C 80 250, 150 330, 230 360 S 360 330, 400 300 L400 500 L0 500 Z" fill="url(#w2)" />
            <path d="M0 230 C 60 225, 120 300, 170 380 S 260 480, 400 450 L400 500 L0 500 Z" fill="url(#w3)" />
            <defs>
              <linearGradient id="w2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c3aed" stopOpacity=".55" /><stop offset="1" stopColor="#312e81" stopOpacity=".9" /></linearGradient>
              <linearGradient id="w3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0e7490" stopOpacity=".95" /><stop offset="1" stopColor="#1e3a8a" stopOpacity=".95" /></linearGradient>
            </defs>
          </svg>
          <div className="slide" key={slide} aria-live="polite">
            <h2>{SLIDES[slide].title}</h2>
            <p>{SLIDES[slide].text}</p>
          </div>
          <div className="dots" role="tablist" aria-label="Mensajes">
            {SLIDES.map((s, i) => (
              <button key={s.title} type="button" role="tab" aria-selected={i === slide} aria-label={`Mensaje ${i + 1}`} className={i === slide ? 'on' : ''} onClick={() => setSlide(i)} />
            ))}
          </div>
        </section>
        <section className="login-form">
          <form onSubmit={submit} noValidate>
            <div className="mark" aria-hidden>G</div>
            <h1>Ingresá a tu cuenta</h1>
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            <label htmlFor="password">Contraseña</label>
            <div className="field">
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
      </div>
    </main>
  );
}
