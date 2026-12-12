export const TICKET_STATUS: Record<string, { label: string; color: string }> = {
  en_cola: { label: 'En cola', color: '#5f5f5f' },
  pendiente: { label: 'Pendiente', color: '#d92d20' },
  activo: { label: 'Activo', color: '#2e8540' },
  pausado: { label: 'Pausado', color: '#c27a00' },
  terminado: { label: 'Terminado', color: '#3b63d6' },
  anulado: { label: 'Anulado', color: '#a0a0a0' },
};

export type Ticket = {
  id: number; orderId: number; sectorId: number; machineId: number | null; assignedUserId: string | null; process: string; description: string | null;
  sequence: number; priority: number; status: string; estimatedMinutes: number | null; plannedDate: string | null; outsourced: boolean;
  supplierId: number | null; quantityDone: number;
  order: { id: number; status: string; quantity: number; deliveryDate: string | null; priority: boolean };
  client: { id: number; name: string }; product: { id: number; name: string }; sector: { id: number; name: string };
  machine: { id: number; name: string } | null; assigned: { id: string; name: string } | null; supplier: { id: number; name: string } | null;
};

export const minutes = (m: number | null | undefined) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '');
