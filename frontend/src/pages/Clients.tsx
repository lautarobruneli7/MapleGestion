import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorMsg, PageHeader, Pager } from '../components/ui';
import { Paged, qs, useResource } from '../hooks';
import { Client } from '../types';

export function Clients() {
  const navigate = useNavigate();
  const [f, setF] = useState({ search: '', type: '', active: 'true', page: 0 });
  const rows = 25;
  const list = useResource<Paged<Client>>(`/clients?${qs({ ...f, active: f.active || 'all', rows })}`);
  const set = (patch: Partial<typeof f>) => setF({ ...f, page: 0, ...patch });

  return (
    <>
      <PageHeader title="Clientes"><button onClick={() => navigate('/clientes/nuevo')}>Nuevo cliente</button></PageHeader>
      <div className="filters">
        <input placeholder="Buscar por nombre, razón social, documento o email" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        <select value={f.type} onChange={(e) => set({ type: e.target.value })}>
          <option value="">Personas y empresas</option><option value="contacto">Personas</option><option value="empresa">Empresas</option>
        </select>
        <label className="check"><input type="checkbox" checked={f.active === 'true'} onChange={(e) => set({ active: e.target.checked ? 'true' : '' })} />Solo activos</label>
      </div>
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Nombre</th><th>Tipo</th><th>Documento</th><th>Email</th><th>Teléfono</th><th>Vendedor</th></tr></thead>
        <tbody>
          {list.data?.items.map((c) => (
            <tr key={c.id} className={c.active ? 'clickable' : 'clickable inactive'} onClick={() => navigate(`/clientes/${c.id}`)}>
              <td><Link to={`/clientes/${c.id}`}>{c.name}</Link>{c.legalName && <small> · {c.legalName}</small>}</td>
              <td>{c.type === 'empresa' ? 'Empresa' : 'Persona'}</td>
              <td>{[c.docType, c.docNumber].filter(Boolean).join(' ')}</td>
              <td>{c.email}</td>
              <td>{c.mobile || c.phone}</td>
              <td>{c.seller?.name}</td>
            </tr>
          ))}
          {list.data?.items.length === 0 && <tr><td colSpan={6} className="empty">No hay clientes con estos filtros.</td></tr>}
        </tbody>
      </table>
      {list.data && <Pager page={f.page} rows={rows} total={list.data.total} onPage={(page) => setF({ ...f, page })} />}
    </>
  );
}
