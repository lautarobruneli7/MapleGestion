export const money = (amount: string | number | null | undefined, currency = 'ARS') =>
  amount === null || amount === undefined || amount === ''
    ? 'Sin precio'
    : new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(amount));

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

export const dateOnly = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

type Label = { label: string; color: string };

export const OPP_STATUS: Record<string, Label> = {
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  enviada: { label: 'Enviada', color: '#3b63d6' },
  aprobada: { label: 'Aprobada', color: '#2e8540' },
  cancelada: { label: 'Cancelada', color: '#808080' },
  denegada: { label: 'Denegada', color: '#b54708' },
  cerrada: { label: 'Cerrada', color: '#5f5f5f' },
};

export const QUOTE_STATUS: Record<string, Label> = {
  borrador: { label: 'Borrador', color: '#808080' },
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  cotizado: { label: 'Cotizado', color: '#c27a00' },
  enviado: { label: 'Enviado', color: '#3b63d6' },
  aprobado: { label: 'Aprobado', color: '#2e8540' },
  denegado: { label: 'Denegado', color: '#b54708' },
  omitido: { label: 'Omitido', color: '#a0a0a0' },
  vencido: { label: 'Vencido', color: '#d92d20' },
};

export const ORDER_STATUS: Record<string, Label> = {
  en_espera: { label: 'En espera', color: '#5f5f5f' },
  archivos_recibidos: { label: 'Archivos recibidos', color: '#c27a00' },
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  diseno_a_confirmar: { label: 'Diseño a confirmar', color: '#d92d20' },
  archivo_ok: { label: 'Archivo OK', color: '#3b63d6' },
  en_produccion: { label: 'En producción', color: '#3b63d6' },
  terminado: { label: 'Terminado', color: '#c2410c' },
  entregado: { label: 'Entregado', color: '#2e8540' },
  anulado: { label: 'Anulado', color: '#a0a0a0' },
};
