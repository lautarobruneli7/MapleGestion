import { CornerDownLeft, Search } from 'lucide-react';
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { NAV } from '../nav';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Buscador de pantallas (Ctrl+K): filtra el menú y navega con el teclado. */
export function CommandPalette({ open, onClose, isAdmin }: { open: boolean; onClose: () => void; isAdmin: boolean }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const results = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return NAV.flatMap((g) => g.items.filter((it) => !it.adminOnly || isAdmin).map((it) => ({ ...it, group: g.title, Icon: g.icon })))
      .filter((r) => words.every((w) => norm(`${r.label} ${r.group}`).includes(w)));
  }, [q, isAdmin]);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setSel(0);
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  if (!open) return null;

  const go = (to: string) => { onClose(); navigate(to); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter' && results[sel]) go(results[sel].to);
    else if (e.key === 'Escape') onClose();
  };

  return (
    <div className="overlay palette-overlay" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Ir a una pantalla" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <div className="palette-search">
          <Search size={18} aria-hidden />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ir a… (presupuestos, stock, facturación)"
            aria-label="Buscar pantalla" role="combobox" aria-expanded="true" aria-controls="palette-list" />
          <kbd>Esc</kbd>
        </div>
        <ul id="palette-list" ref={list} role="listbox">
          {results.map((r, idx) => (
            <li key={r.to} role="option" aria-selected={idx === sel} onMouseEnter={() => setSel(idx)} onClick={() => go(r.to)}>
              <r.Icon size={16} aria-hidden />
              <span>{r.label}</span>
              <small>{r.group}</small>
              {idx === sel && <CornerDownLeft size={14} className="enter" aria-hidden />}
            </li>
          ))}
          {results.length === 0 && <li className="none">Sin resultados para “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}
