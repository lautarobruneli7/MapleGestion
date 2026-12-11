import { useEffect, useState } from 'react';
import { api } from '../api';
import { Client } from '../types';

/** Selector de cliente con búsqueda. */
export function ClientPicker({ value, onChange }: { value: Client | null; onChange: (c: Client | null) => void }) {
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<Client[]>([]);

  useEffect(() => {
    if (value || search.trim().length < 2) return setOptions([]);
    const t = setTimeout(() => {
      api<{ items: Client[] }>(`/clients?rows=10&search=${encodeURIComponent(search)}`).then((r) => setOptions(r.items)).catch(() => setOptions([]));
    }, 250);
    return () => clearTimeout(t);
  }, [search, value]);

  if (value) {
    return (
      <div className="picked">
        <span>{value.name}</span>
        <button type="button" className="link" onClick={() => { onChange(null); setSearch(''); }}>cambiar</button>
      </div>
    );
  }
  return (
    <div className="picker">
      <input placeholder="Escribí al menos 2 letras del cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
      {options.length > 0 && (
        <ul>
          {options.map((c) => (
            <li key={c.id}><button type="button" className="link" onClick={async () => onChange(await api<Client>(`/clients/${c.id}`))}>{c.name}{c.docNumber ? ` (${c.docNumber})` : ''}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
