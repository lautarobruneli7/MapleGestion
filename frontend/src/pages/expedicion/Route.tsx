import { useState } from 'react';
import { api } from '../../api';
import { useAction, useResource, Paged } from '../../hooks';
import { Badge, ErrorMsg, PageHeader } from '../../components/ui';
import { Shipment, SHIPMENT_STATUS } from './Shipments';

const today = () => new Date().toISOString().slice(0, 10);

/** Hoja de ruta: entregas de un día en el orden de recorrido. */
export function Route() {
  const [date, setDate] = useState(today());
  const list = useResource<Paged<Shipment>>(`/shipments?date=${date}&rows=200`);
  const act = useAction();
  const items = list.data?.items ?? [];
  const move = async (i: number, dir: -1 | 1) => {
    const ids = items.map((s) => s.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    if (await act.run(() => api('/shipments/route', { method: 'POST', body: JSON.stringify({ date, ids }) }))) list.reload();
  };
  return (
    <>
      <PageHeader title="Hoja de ruta">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="secondary" onClick={() => window.print()}>Imprimir</button>
      </PageHeader>
      <ErrorMsg error={act.error || list.error} />
      <table>
        <thead><tr><th>#</th><th>Cliente</th><th>Dirección</th><th>Orden / producto</th><th className="num">Bultos</th><th>Estado</th><th>Firma</th><th className="no-print" /></tr></thead>
        <tbody>
          {items.map((s, i) => (
            <tr key={s.id}>
              <td>{i + 1}</td><td>{s.client.name}</td><td>{s.address ?? s.client.address}</td>
              <td>{s.orderId} · {s.product.name} × {s.quantity}</td><td className="num">{s.packages.length}</td>
              <td><Badge status={s.status} map={SHIPMENT_STATUS} /></td><td className="sign">{s.receivedBy}</td>
              <td className="actions no-print">
                <button className="secondary" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button className="secondary" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
              </td>
            </tr>
          ))}
          {items.length === 0 && <tr><td colSpan={8} className="empty">No hay entregas programadas para ese día.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
