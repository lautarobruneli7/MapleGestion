import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CSSProperties, ReactNode } from 'react';

export function Badge({ status, map }: { status: string; map: Record<string, { label: string; color: string }> }) {
  const s = map[status] ?? { label: status, color: '#777' };
  return <span className="badge" style={{ '--c': s.color } as CSSProperties}>{s.label}</span>;
}

export function Pager({ page, rows, total, onPage }: { page: number; rows: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / rows));
  return (
    <div className="pager">
      <span>{total} resultados</span>
      <button className="secondary" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft size={16} aria-hidden />Anterior</button>
      <span>Página {page + 1} de {pages}</span>
      <button className="secondary" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Siguiente<ChevronRight size={16} aria-hidden /></button>
    </div>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-header">
      <h2>{title}</h2>
      <div className="actions">{children}</div>
    </div>
  );
}

export function ErrorMsg({ error }: { error: string }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}
