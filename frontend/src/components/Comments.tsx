import { FormEvent, useState } from 'react';
import { api } from '../api';
import { dateTime } from '../format';
import { useResource } from '../hooks';

type Comment = { id: number; body: string; createdAt: string; user: { id: string; name: string } };

/** Feed de comentarios de cualquier entidad (presupuesto, orden, incidente…). */
export function Comments({ entity, id }: { entity: string; id: string | number }) {
  const list = useResource<Comment[]>(`/comments/${entity}/${id}`);
  const [text, setText] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    await api(`/comments/${entity}/${id}`, { method: 'POST', body: JSON.stringify({ text }) });
    setText('');
    list.reload();
  };
  return (
    <div className="card comments">
      <h4>Comentarios</h4>
      {list.data?.map((c) => (
        <p key={c.id}><strong>{c.user.name}</strong> <small>{dateTime(c.createdAt)}</small><br />{c.body}</p>
      ))}
      {list.data?.length === 0 && <small>Sin comentarios.</small>}
      <form className="inline-form" onSubmit={add}>
        <input required placeholder="Escribí un comentario" value={text} onChange={(e) => setText(e.target.value)} />
        <button>Comentar</button>
      </form>
    </div>
  );
}
