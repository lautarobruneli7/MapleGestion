import { resetDemo } from './store';

/** Aviso fijo del modo demo: datos ficticios guardados en este navegador. */
export function DemoBanner() {
  const reset = () => {
    resetDemo();
    window.location.assign(import.meta.env.BASE_URL);
  };
  return (
    <div className="demo-banner" role="status">
      <span><strong>Demo</strong> · Datos ficticios guardados solo en este navegador. Ingresá con cualquier e-mail y contraseña.</span>
      <button type="button" onClick={reset}>Reiniciar datos</button>
    </div>
  );
}
