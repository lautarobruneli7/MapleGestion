import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth';

const NAV = [
  ['/presupuestos', 'Presupuestos'],
  ['/ordenes', 'Órdenes'],
  ['/clientes', 'Clientes'],
  ['/productos', 'Productos'],
  ['/ajustes', 'Ajustes'],
];

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <header>
        <strong>Gestión</strong>
        <span>{user?.name} ({user?.role})</span>
        <button onClick={logout}>Salir</button>
      </header>
      <div className="body">
        <nav>
          <small>Comercial</small>
          {NAV.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
        </nav>
        <main><Outlet /></main>
      </div>
    </div>
  );
}
