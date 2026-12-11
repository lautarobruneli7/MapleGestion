import { FormEvent, useState } from 'react';
import { api } from '../api';
import { ErrorMsg, PageHeader } from '../components/ui';
import { useResource } from '../hooks';

type Reason = { id: number; name: string; active: boolean };

export function Settings() {
  const reasons = useResource<Reason[]>('/rejection-reasons');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/rejection-reasons', { method: 'POST', body: JSON.stringify({ name }) });
      setName('');
      reasons.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const toggle = async (r: Reason) => {
    await api(`/rejection-reasons/${r.id}`, { method: 'PUT', body: JSON.stringify({ name: r.name, active: !r.active }) });
    reasons.reload();
  };

  return (
    <>
      <PageHeader title="Ajustes comerciales" />
      <h3>Motivos de rechazo</h3>
      <form className="inline-form" onSubmit={add}>
        <input required placeholder="Nuevo motivo" value={name} onChange={(e) => setName(e.target.value)} />
        <button>Agregar</button>
      </form>
      <ErrorMsg error={error} />
      <table>
        <tbody>
          {reasons.data?.map((r) => (
            <tr key={r.id} className={r.active ? '' : 'inactive'}>
              <td>{r.name}</td>
              <td className="actions"><button className="secondary" onClick={() => toggle(r)}>{r.active ? 'Deshabilitar' : 'Habilitar'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
