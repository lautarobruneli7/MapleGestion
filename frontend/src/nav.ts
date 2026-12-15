import {
  Briefcase, Factory, Home, LucideIcon, Package, Settings, ShieldAlert, Truck,
} from 'lucide-react';

export type NavItem = { to: string; label: string; adminOnly?: boolean };
export type NavGroup = { title: string; icon: LucideIcon; items: NavItem[] };

const i = (to: string, label: string, adminOnly = false): NavItem => ({ to, label, adminOnly });

/** Menú lateral y paleta de comandos comparten esta definición. */
export const NAV: NavGroup[] = [
  { title: 'Inicio', icon: Home, items: [i('/inicio', 'Panel'), i('/mi-trabajo', 'Mi trabajo')] },
  {
    title: 'Comercial',
    icon: Briefcase,
    items: [
      i('/presupuestos', 'Presupuestos'), i('/ordenes', 'Órdenes'), i('/clientes', 'Clientes'), i('/productos', 'Productos'),
      i('/comercial/cotizador', 'Cotizador'), i('/comercial/plantillas', 'Plantillas'), i('/comercial/envios', 'Envíos por email'),
      i('/comercial/comisiones', 'Comisiones'), i('/comercial/estadisticas', 'Estadísticas'),
    ],
  },
  { title: 'Producción', icon: Factory, items: [i('/produccion/planificacion', 'Planificación'), i('/produccion/sesiones', 'Sesiones de tiempo')] },
  { title: 'Stock', icon: Package, items: [i('/stock/articulos', 'Materiales e insumos'), i('/stock/suministros', 'Suministros')] },
  { title: 'Calidad', icon: ShieldAlert, items: [i('/calidad/incidentes', 'Incidentes'), i('/calidad/reclamos', 'Reclamos a proveedores')] },
  { title: 'Expedición', icon: Truck, items: [i('/expedicion/entregas', 'Entregas'), i('/expedicion/hoja-de-ruta', 'Hoja de ruta'), i('/facturas', 'Facturación')] },
  {
    title: 'Ajustes',
    icon: Settings,
    items: [
      i('/comercial/formas-de-pago', 'Formas de pago'), i('/comercial/tipos-cotizacion', 'Tipos de cotización'),
      i('/comercial/motivos-rechazo', 'Motivos de rechazo'), i('/comercial/comisionistas', 'Comisionistas'),
      i('/recursos/sectores', 'Sectores'), i('/recursos/areas', 'Áreas'), i('/recursos/maquinas', 'Máquinas'),
      i('/recursos/troqueles', 'Troqueles'), i('/recursos/cilindros', 'Cilindros'), i('/stock/depositos', 'Depósitos'),
      i('/stock/proveedores', 'Proveedores'), i('/sistema/perfiles', 'Perfiles de cargo'), i('/sistema/tareas', 'Tareas habituales'),
      i('/sistema/usuarios', 'Usuarios'), i('/sistema/configuracion', 'Configuración'), i('/sistema/auditoria', 'Auditoría', true),
    ],
  },
];

/** Grupo y pantalla que corresponden a una ruta (la coincidencia más larga gana). */
export function findNav(pathname: string) {
  let best: { group: NavGroup; item: NavItem } | null = null;
  for (const group of NAV) {
    for (const item of group.items) {
      if ((pathname === item.to || pathname.startsWith(`${item.to}/`)) && (!best || item.to.length > best.item.to.length)) best = { group, item };
    }
  }
  return best;
}
