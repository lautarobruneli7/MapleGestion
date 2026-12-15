import { ChevronDown, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth';
import { CommandPalette } from '../components/CommandPalette';
import { findNav, NAV } from '../nav';
import { useTheme } from '../theme';
import { NotificationBell } from './sistema/Notifications';

const ROLE_LABEL: Record<string, string> = { admin: 'Administrador', operador: 'Operador', consulta: 'Consulta' };
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function usePersisted<T>(key: string, init: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : init; } catch { return init; }
  });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(v)); }, [key, v]);
  return [v, setV] as const;
}

export function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = findNav(pathname);
  const isAdmin = user?.role === 'admin';

  const [rail, setRail] = usePersisted('nav-rail', false);
  const [closed, setClosed] = usePersisted<string[]>('nav-closed', ['Ajustes']);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);

  useEffect(() => { setDrawer(false); document.querySelector('main')?.scrollTo(0, 0); }, [pathname]);
  // El grupo de la pantalla actual siempre queda abierto.
  useEffect(() => {
    if (current && closed.includes(current.group.title)) setClosed(closed.filter((t) => t !== current.group.title));
  }, [current?.group.title]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleGroup = (title: string) =>
    setClosed(closed.includes(title) ? closed.filter((t) => t !== title) : [...closed, title]);

  return (
    <div className={`shell${rail ? ' rail' : ''}${drawer ? ' drawer-open' : ''}`}>
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <aside className="sidebar" aria-label="Menú principal">
        <div className="brand">
          <Link to="/inicio" className="logo" aria-label="Ir al panel">
            <span className="mark" aria-hidden>G</span>
            <span className="brand-name">Gestión</span>
          </Link>
          <button className="icon-btn only-mobile" aria-label="Cerrar menú" onClick={() => setDrawer(false)}><X size={18} /></button>
        </div>
        <nav>
          {NAV.map((g) => {
            const open = !closed.includes(g.title);
            const active = current?.group.title === g.title;
            const items = g.items.filter((it) => !it.adminOnly || isAdmin);
            return (
              <div key={g.title} className={`nav-group${active ? ' has-active' : ''}`}>
                <button className="group-btn" aria-expanded={open} title={rail ? g.title : undefined}
                  onClick={() => (rail ? navigate(items[0]!.to) : toggleGroup(g.title))}>
                  <g.icon size={18} aria-hidden />
                  <span className="txt">{g.title}</span>
                  <ChevronDown size={16} className="chev" aria-hidden />
                </button>
                <div className={`group-items${open ? ' open' : ''}`}>
                  <div>
                    {items.map((it) => <NavLink key={it.to} to={it.to}>{it.label}</NavLink>)}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
        <button className="rail-toggle only-desktop" onClick={() => setRail(!rail)} aria-label={rail ? 'Expandir menú' : 'Contraer menú'}>
          {rail ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span className="txt">Contraer menú</span>
        </button>
      </aside>
      <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />

      <div className="main-col">
        <header className="topbar">
          <button className="icon-btn only-mobile" aria-label="Abrir menú" onClick={() => setDrawer(true)}><Menu size={20} /></button>
          <div className="crumbs" aria-label="Ubicación">
            {current ? <><span>{current.group.title}</span><span className="sep" aria-hidden>/</span><strong>{current.item.label}</strong></> : <strong>Gestión</strong>}
          </div>
          <button className="search-trigger" onClick={() => setPalette(true)} aria-label="Buscar pantalla">
            <Search size={16} aria-hidden /><span>Buscar…</span><kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <button className="icon-btn" onClick={toggle} aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema oscuro'} title="Cambiar tema">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <NotificationBell />
          <NavLink to="/mi-cuenta" className="user-chip" title="Mi cuenta">
            <span className="avatar" aria-hidden>{initials(user?.name)}</span>
            <span className="who"><strong>{user?.name}</strong><small>{ROLE_LABEL[user?.role ?? ''] ?? user?.role}</small></span>
          </NavLink>
          <button className="icon-btn" onClick={logout} aria-label="Salir" title="Salir"><LogOut size={18} /></button>
        </header>
        <main id="contenido" tabIndex={-1}>
          <div className="page" key={pathname}><Outlet /></div>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} isAdmin={isAdmin} />
    </div>
  );
}
