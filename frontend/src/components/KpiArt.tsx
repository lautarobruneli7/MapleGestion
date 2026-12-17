import aprobacion from '../assets/kpi/aprobacion.webp';
import cartera from '../assets/kpi/cartera.webp';
import entregas from '../assets/kpi/entregas.webp';
import ordenes from '../assets/kpi/ordenes.webp';
import presupuestos from '../assets/kpi/presupuestos.webp';

/** Foto de fondo de cada tarjeta de indicadores (fotos de Unsplash, ver assets/kpi/CREDITOS.md). */
const PHOTOS = { docs: presupuestos, check: aprobacion, orders: ordenes, wallet: cartera, truck: entregas } as const;
export type KpiArtKind = keyof typeof PHOTOS;

export function KpiArt({ kind }: { kind: KpiArtKind }) {
  return <img className="kpi-art" src={PHOTOS[kind]} alt="" loading="lazy" decoding="async" />;
}
