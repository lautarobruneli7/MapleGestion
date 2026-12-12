import { FormEvent, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { useAction, useResource } from '../../hooks';
import { ErrorMsg, PageHeader } from '../../components/ui';

export function Profile() {
  const { user } = useAuth();
  const profiles = useResource<{ id: number; name: string; type: string }[]>('/me/job-profiles');
  const [pw, setPw] = useState({ current: '', next: '' });
  const [ok, setOk] = useState(false);
  const act = useAction();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setOk(false);
    if (await act.run(() => api('/me/password', { method: 'POST', body: JSON.stringify(pw) }))) { setPw({ current: '', next: '' }); setOk(true); }
  };
  return (
    <>
      <PageHeader title="Mi cuenta" />
      <p>{user?.name} · {user?.email} · rol {user?.role}</p>
      <p>Perfiles de cargo: {profiles.data?.map((p) => p.name).join(', ') || 'ninguno'}</p>
      <form className="card form" onSubmit={save}>
        <h3 className="full">Cambiar contraseña</h3>
        <label>Contraseña actual<input type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
        <label>Nueva contraseña<input type="password" autoComplete="new-password" minLength={8} required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
        <ErrorMsg error={act.error} />
        <div className="full"><button disabled={act.busy}>Cambiar</button> {ok && <span className="hint">Contraseña actualizada.</span>}</div>
      </form>
    </>
  );
}
