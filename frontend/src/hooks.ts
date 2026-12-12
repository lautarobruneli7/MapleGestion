import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { subscribe } from './realtime';

export type Paged<T> = { items: T[]; total: number };

/** Recurso de la API que se recarga al cambiar la ruta y cuando otro usuario modifica el mismo módulo. */
export function useResource<T>(path: string | null, extraTopics: string[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const r = await api<T>(path);
      if (pathRef.current === path) {
        setData(r);
        setError('');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => { reload(); }, [reload]);

  const topics = extraTopics.join(',');
  useEffect(() => {
    if (!path) return;
    const own = path.split(/[/?]/).filter(Boolean)[0];
    const watch = new Set([own, ...topics.split(',').filter(Boolean)]);
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe((e) => {
      if (!e.topic.startsWith('changed:') || !watch.has(e.topic.slice(8))) return;
      clearTimeout(t);
      t = setTimeout(reload, 300);
    });
    return () => { off(); clearTimeout(t); };
  }, [path, topics, reload]);

  return { data, error, loading, reload, setData };
}

export const qs = (params: Record<string, string | number | boolean | undefined | null>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();

/** Ejecuta una acción mostrando el error si falla. */
export function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run, setError };
}
