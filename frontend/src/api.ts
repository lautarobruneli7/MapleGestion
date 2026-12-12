export type User = { id: string; email: string; name: string; role: 'admin' | 'operador' | 'consulta' };

const TOKEN_KEY = 'token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

/** En el build de demo (GitHub Pages) no hay API: las llamadas se resuelven en el navegador. */
const DEMO = import.meta.env.VITE_DEMO === 'true';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (DEMO) return (await import('./demo/mockApi')).mockApi<T>(path, init);
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (res.status === 401) setToken(null);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? `Error ${res.status}`);
  // Un endpoint que devuelve null responde con cuerpo vacío.
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}
