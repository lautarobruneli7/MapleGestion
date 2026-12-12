import { FormEvent, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { FieldInput } from '../../components/CatalogPage';
import { Paged, useAction, useResource } from '../../hooks';
import { ErrorMsg, PageHeader } from '../../components/ui';

type U = { id: string; email: string; name: string; role: string; active: boolean; isSeller: boolean; supervisorId: string | null; commissionPct: string | null; jobProfileIds: number[] };
const ROLES = [{ value: 'admin', label: 'Administrador' }, { value: 'operador', label: 'Operador' }, { value: 'consulta', label: 'Solo consulta' }];

export function Users() {
  const { user } = useAuth();
  const list = useResource<U[]>('/users');
  const profiles = useResource<Paged<{ id: number; name: string }>>('/job-profiles?rows=200&active=true');
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const act = useAction();
  const isAdmin = user?.role === 'admin';
  const set = (k: string) => (v: unknown) => setForm({ ...form, [k]: v });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, ...d } = form!;
    const body = { ...d, supervisorId: d.supervisorId || null, commissionPct: d.commissionPct === '' ? null : d.commissionPct, password: d.password || undefined };
    if (await act.run(() => api(id ? `/users/${id}` : '/users', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }))) { setForm(null); list.reload(); }
  };
  const profileName = (id: number) => profiles.data?.items.find((p) => p.id === id)?.name ?? id;

  return (
    <>
      <PageHeader title="Usuarios">{isAdmin && <button onClick={() => setForm({ role: 'operador', active: true, isSeller: false, jobProfileIds: [], password: '' })}>Nuevo usuario</button>}</PageHeader>
      {!isAdmin && <p className="hint">Solo un administrador puede crear o editar usuarios.</p>}
      {form && (
        <form className="card form" onSubmit={save}>
          <FieldInput field={{ name: 'name', label: 'Nombre', required: true }} value={form.name} onChange={set('name')} />
          <FieldInput field={{ name: 'email', label: 'Email', type: 'email', required: true }} value={form.email} onChange={set('email')} />
          <FieldInput field={{ name: 'role', label: 'Rol', type: 'select', options: ROLES, required: true }} value={form.role} onChange={set('role')} />
          <label>{form.id ? 'Nueva contraseña (opcional)' : 'Contraseña *'}<input type="password" autoComplete="new-password" minLength={8} required={!form.id} value={form.password ?? ''} onChange={(e) => set('password')(e.target.value)} /></label>
          <FieldInput field={{ name: 'isSeller', label: 'Es vendedor', type: 'bool' }} value={form.isSeller} onChange={set('isSeller')} />
          <FieldInput field={{ name: 'commissionPct', label: 'Comisión de vendedor %', type: 'pct' }} value={form.commissionPct} onChange={set('commissionPct')} />
          <FieldInput field={{ name: 'supervisorId', label: 'Supervisor', type: 'select', options: (list.data ?? []).filter((u) => u.id !== form.id).map((u) => ({ value: u.id, label: u.name })) }} value={form.supervisorId} onChange={set('supervisorId')} />
          <FieldInput field={{ name: 'active', label: 'Activo', type: 'bool' }} value={form.active} onChange={set('active')} />
          <fieldset className="full">
            <legend>Perfiles de cargo (definen qué ve en "Mi trabajo")</legend>
            {profiles.data?.items.map((p) => (
              <label key={p.id} className="check">
                <input type="checkbox" checked={form.jobProfileIds.includes(p.id)} onChange={(e) => set('jobProfileIds')(e.target.checked ? [...form.jobProfileIds, p.id] : form.jobProfileIds.filter((x: number) => x !== p.id))} />
                {p.name}
              </label>
            ))}
            {profiles.data?.items.length === 0 && <small>No hay perfiles cargados.</small>}
          </fieldset>
          <ErrorMsg error={act.error} />
          <div className="full"><button disabled={act.busy}>Guardar</button> <button type="button" className="secondary" onClick={() => setForm(null)}>Cancelar</button></div>
        </form>
      )}
      <ErrorMsg error={list.error} />
      <table>
        <thead><tr><th>Nombre</th><th>Email</th><th>Rol</th><th>Vendedor</th><th>Perfiles</th><th /></tr></thead>
        <tbody>
          {list.data?.map((u) => (
            <tr key={u.id} className={u.active ? '' : 'inactive'}>
              <td>{u.name}</td><td>{u.email}</td><td>{ROLES.find((r) => r.value === u.role)?.label}</td>
              <td>{u.isSeller ? `Sí${u.commissionPct ? ` (${Number(u.commissionPct)}%)` : ''}` : 'No'}</td>
              <td>{u.jobProfileIds.map(profileName).join(', ')}</td>
              <td className="actions">{isAdmin && <button className="secondary" onClick={() => setForm({ ...u, supervisorId: u.supervisorId ?? '', commissionPct: u.commissionPct ?? '', password: '' })}>Editar</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
