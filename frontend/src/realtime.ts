import { getToken } from './api';

type Listener = (e: { topic: string; data?: unknown }) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;

/** Conexión única de eventos en tiempo real (SSE). En la demo no hay servidor, así que no se conecta. */
function connect() {
  if (source || import.meta.env.VITE_DEMO === 'true') return;
  const token = getToken();
  if (!token) return;
  source = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
  source.onmessage = (m) => {
    try {
      const e = JSON.parse(m.data);
      if (e.topic !== 'ping') listeners.forEach((l) => l(e));
    } catch {
      /* mensaje inválido: se ignora */
    }
  };
  source.onerror = () => {
    source?.close();
    source = null;
    setTimeout(connect, 5000);
  };
}

export function subscribe(l: Listener) {
  connect();
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function disconnect() {
  source?.close();
  source = null;
}
