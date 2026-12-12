import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth';
import { NotificationBell } from './sistema/Notifications';

type Item = [to: string, label: string, adminOnly?: boolean];

const NAV: { title: string; items: Item[] }[] = [
  { title: 'Mi trabajo', items: [['/mi-trabajo', 'Mi trabajo']] },
  {
    title: 'Comercial',
    items: [
      ['/presupuestos', 'Presupuestos'], ['/ordenes', 'Órdenes'], ['/clientes', 'Clientes'], ['/productos', 'Productos'], ['/comercial/cotizador', 'Cotizador'],
      ['/comercial/plantillas', 'Plantillas'], ['/comercial/envios', 'Envíos por email'], ['/comercial/comisiones', 'Comisiones'],
      ['/comercial/estadisticas', 'Estadísticas'],
    ],
  },
  { title: 'Producción', items: [['/produccion/planificacion', 'Planificación'], ['/produccion/sesiones', 'Sesiones de tiempo']] },
  { title: 'Stock', items: [['/stock/articulos', 'Materiales e insumos'], ['/stock/suministros', 'Suministros']] },
  { title: 'Calidad', items: [['/calidad/incidentes', 'Incidentes'], ['/calidad/reclamos', 'Reclamos a proveedores']] },
  { title: 'Expedición', items: [['/expedicion/entregas', 'Entregas'], ['/expedicion/hoja-de-ruta', 'Hoja de ruta'], ['/facturas', 'Facturación']] },
  {
    title: 'Ajustes',
    items: [
      ['/comercial/formas-de-pago', 'Formas de pago'], ['/comercial/tipos-cotizacion', 'Tipos de cotización'], ['/comercial/motivos-rechazo', 'Motivos de rechazo'],
      ['/comercial/comisionistas', 'Comisionistas'], ['/recursos/sectores', 'Sectores'], ['/recursos/areas', 'Áreas'], ['/recursos/maquinas', 'Máquinas'],
      ['/recursos/troqueles', 'Troqueles'], ['/recursos/cilindros', 'Cilindros'], ['/stock/depositos', 'Depósitos'], ['/stock/proveedores', 'Proveedores'],
      ['/sistema/perfiles', 'Perfiles de cargo'], ['/sistema/tareas', 'Tareas habituales'], ['/sistema/usuarios', 'Usuarios'],
      ['/sistema/configuracion', 'Configuración'], ['/sistema/auditoria', 'Auditoría', true],
    ],
  },
];

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <header>
        <strong>Gestión</strong>
        <NotificationBell />
        <NavLink to="/mi-cuenta" className="user">{user?.name} ({user?.role})</NavLink>
        <button onClick={logout}>Salir</button>
      </header>
      <div className="body">
        <nav>
          {NAV.map((g) => (
            <div key={g.title} className="nav-group">
              <small>{g.title}</small>
              {g.items.filter(([, , admin]) => !admin || user?.role === 'admin').map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
            </div>
          ))}
        </nav>
        <main><Outlet /></main>
      </div>
    </div>
  );
}
