import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api';
import { ErrorMsg, PageHeader } from '../components/ui';
import { useResource } from '../hooks';
import { Client, Contact, Seller } from '../types';
import { FieldInput } from '../components/CatalogPage';

/** Condición frente al IVA del receptor, con los códigos de ARCA (obligatoria en la factura electrónica). */
export const IVA_CONDITIONS = [
  [1, 'IVA Responsable Inscripto'], [4, 'IVA Sujeto Exento'], [5, 'Consumidor Final'], [6, 'Responsable Monotributo'],
  [7, 'Sujeto No Categorizado'], [8, 'Proveedor del Exterior'], [9, 'Cliente del Exterior'], [10, 'IVA Liberado - Ley 19.640'],
  [13, 'Monotributista Social'], [15, 'IVA No Alcanzado'], [16, 'Monotributo Trabajador Independiente Promovido'],
].map(([value, label]) => ({ value: String(value), label: String(label) }));

const ORIGINS = { vendedor: 'Vendedor', meta: 'Meta', linkedin: 'LinkedIn', email: 'Email', tiktok: 'TikTok', recomendacion: 'Recomendación', web: 'Web', otros: 'Otros' };
const empty = { type: 'contacto', name: '', legalName: '', docType: '', docNumber: '', email: '', phone: '', mobile: '', address: '', origin: 'vendedor', sellerId: '', active: true, notes: '', ivaCondition: '5', commissionAgentId: '', paymentMethodId: '' };
const emptyContact = { name: '', position: '', email: '', phone: '', isDefault: false, active: true };

export function ClientForm() {
  const { id } = useParams();
  const isNew = id === 'nuevo';
  const navigate = useNavigate();
  const sellers = useResource<Seller[]>('/sellers');
  const client = useResource<Client>(isNew ? null : `/clients/${id}`);
  const [form, setForm] = useState(empty);
  const [contact, setContact] = useState<typeof emptyContact & { id?: number }>(emptyContact);
  const [showContact, setShowContact] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const c = client.data;
    if (c) setForm({ ...empty, ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ?? ''])) } as typeof empty);
  }, [client.data]);

  const field = (k: keyof typeof empty) => ({
    value: form[k] as string,
    onChange: (e: { target: { value: string } }) => { setForm({ ...form, [k]: e.target.value }); setSaved(false); },
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const payload = JSON.stringify({ ...form, sellerId: form.sellerId || null, commissionAgentId: form.commissionAgentId || null, paymentMethodId: form.paymentMethodId || null });
      const c = await api<Client>(isNew ? '/clients' : `/clients/${id}`, { method: isNew ? 'POST' : 'PUT', body: payload });
      if (isNew) navigate(`/clientes/${c.id}`, { replace: true });
      else { setSaved(true); client.reload(); }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const saveContact = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const { id: cid, ...data } = contact;
      await api(`/clients/${id}/contacts${cid ? `/${cid}` : ''}`, { method: cid ? 'PUT' : 'POST', body: JSON.stringify(data) });
      setShowContact(false);
      setContact(emptyContact);
      client.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      <PageHeader title={isNew ? 'Nuevo cliente' : form.name || 'Cliente'}>
        <Link to="/clientes">Volver</Link>
      </PageHeader>
      <form className="card form" onSubmit={submit}>
        <label>Tipo
          <select {...field('type')}><option value="contacto">Persona</option><option value="empresa">Empresa</option></select>
        </label>
        <label>Nombre *<input required {...field('name')} /></label>
        <label>Razón social<input {...field('legalName')} /></label>
        <label>Tipo de documento<input placeholder="CUIT, DNI…" {...field('docType')} /></label>
        <label>Número de documento<input {...field('docNumber')} /></label>
        <label>Email<input type="email" {...field('email')} /></label>
        <label>Teléfono<input {...field('phone')} /></label>
        <label>Celular<input {...field('mobile')} /></label>
        <label>Dirección<input {...field('address')} /></label>
        <FieldInput field={{ name: 'ivaCondition', label: 'Condición frente al IVA', type: 'select', options: IVA_CONDITIONS, required: true }} value={String(form.ivaCondition)} onChange={(v) => { setForm({ ...form, ivaCondition: v }); setSaved(false); }} />
        <FieldInput field={{ name: 'paymentMethodId', label: 'Forma de pago habitual', type: 'select' }} source="/payment-methods?active=true" value={String(form.paymentMethodId)} onChange={(v) => { setForm({ ...form, paymentMethodId: v }); setSaved(false); }} />
        <FieldInput field={{ name: 'commissionAgentId', label: 'Comisionista', type: 'select' }} source="/commission-agents?active=true" value={String(form.commissionAgentId)} onChange={(v) => { setForm({ ...form, commissionAgentId: v }); setSaved(false); }} />
        <label>Origen
          <select {...field('origin')}>{Object.entries(ORIGINS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label>Vendedor
          <select {...field('sellerId')}>
            <option value="">Sin asignar</option>
            {sellers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Activo</label>
        <label className="full">Notas<textarea rows={3} {...field('notes')} /></label>
        <ErrorMsg error={error} />
        <div className="full"><button>Guardar</button>{saved && <span className="ok"> Guardado</span>}</div>
      </form>

      {!isNew && client.data && (
        <>
          <PageHeader title="Contactos">
            <button className="secondary" onClick={() => { setContact(emptyContact); setShowContact(true); }}>Agregar contacto</button>
          </PageHeader>
          {showContact && (
            <form className="card form" onSubmit={saveContact}>
              <label>Nombre *<input required value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} /></label>
              <label>Cargo<input value={contact.position} onChange={(e) => setContact({ ...contact, position: e.target.value })} /></label>
              <label>Email<input type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></label>
              <label>Teléfono<input value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={contact.isDefault} onChange={(e) => setContact({ ...contact, isDefault: e.target.checked })} />Contacto principal</label>
              <label className="check"><input type="checkbox" checked={contact.active} onChange={(e) => setContact({ ...contact, active: e.target.checked })} />Activo</label>
              <div className="full"><button>Guardar contacto</button> <button type="button" className="secondary" onClick={() => setShowContact(false)}>Cancelar</button></div>
            </form>
          )}
          <table>
            <thead><tr><th>Nombre</th><th>Cargo</th><th>Email</th><th>Teléfono</th><th /></tr></thead>
            <tbody>
              {client.data.contacts?.map((c: Contact) => (
                <tr key={c.id} className={c.active ? '' : 'inactive'}>
                  <td>{c.name}{c.isDefault && <small> · principal</small>}</td><td>{c.position}</td><td>{c.email}</td><td>{c.phone}</td>
                  <td className="actions">
                    <button className="secondary" onClick={() => { setContact({ id: c.id, name: c.name, position: c.position ?? '', email: c.email ?? '', phone: c.phone ?? '', isDefault: c.isDefault, active: c.active }); setShowContact(true); }}>Editar</button>
                  </td>
                </tr>
              ))}
              {client.data.contacts?.length === 0 && <tr><td colSpan={5} className="empty">Sin contactos.</td></tr>}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
