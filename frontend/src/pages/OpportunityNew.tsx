import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { FieldInput } from '../components/CatalogPage';
import type { Template } from './comercial/Templates';
import { api } from '../api';
import { useAuth } from '../auth';
import { ClientPicker } from '../components/ClientPicker';
import { ErrorMsg, PageHeader } from '../components/ui';
import { Paged, useResource } from '../hooks';
import { Client, Product, Seller } from '../types';

type QuoteRow = { quantity: string; amount: string; currency: 'ARS' | 'USD' };

export function OpportunityNew() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const products = useResource<Paged<Product>>('/products?rows=200');
  const sellers = useResource<Seller[]>('/sellers');
  const [client, setClient] = useState<Client | null>(null);
  const [form, setForm] = useState({ contactId: '', productId: '', responsibleId: user?.id ?? '', description: '', reference: '', notes: '', quoteTypeId: '', paymentMethodId: '' });
  const [quotes, setQuotes] = useState<QuoteRow[]>([{ quantity: '', amount: '', currency: 'ARS' }]);
  const [params] = useSearchParams();
  const template = useResource<Template>(params.get('plantilla') ? `/quote-templates/${params.get('plantilla')}` : null);
  // Al venir desde una plantilla se precargan producto, textos y cantidades.
  useEffect(() => {
    const t = template.data;
    if (!t) return;
    setForm((f) => ({ ...f, productId: String(t.productId), description: t.description ?? '', notes: t.notes ?? '' }));
    if (t.items.length) setQuotes(t.items.map((i) => ({ quantity: String(i.quantity), amount: i.amount ?? '', currency: i.currency })));
  }, [template.data]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const setQ = (i: number, patch: Partial<QuoteRow>) => setQuotes(quotes.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!client) return setError('Elegí un cliente');
    setBusy(true);
    try {
      const o = await api<{ id: number }>('/opportunities', {
        method: 'POST',
        body: JSON.stringify({
          clientId: client.id,
          contactId: form.contactId ? Number(form.contactId) : null,
          productId: Number(form.productId),
          responsibleId: form.responsibleId || null,
          description: form.description,
          reference: form.reference,
          notes: form.notes,
          quoteTypeId: form.quoteTypeId || null,
          paymentMethodId: form.paymentMethodId || (client?.paymentMethodId ?? null),
          quotes: quotes.filter((q) => q.quantity).map((q) => ({ quantity: Number(q.quantity), amount: q.amount === '' ? null : Number(q.amount), currency: q.currency })),
        }),
      });
      navigate(`/presupuestos/${o.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={template.data ? `Nuevo presupuesto desde "${template.data.name}"` : 'Nuevo presupuesto'}><Link to="/presupuestos">Volver</Link></PageHeader>
      <form className="card form" onSubmit={submit}>
        <label>Cliente *<ClientPicker value={client} onChange={(c) => { setClient(c); setForm({ ...form, contactId: '' }); }} /></label>
        {client?.contacts && client.contacts.length > 0 && (
          <label>Contacto
            <select value={form.contactId} onChange={(e) => setForm({ ...form, contactId: e.target.value })}>
              <option value="">Sin contacto</option>
              {client.contacts.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label>Producto *
          <select required value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
            <option value="">Elegí un producto</option>
            {products.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>Responsable
          <select value={form.responsibleId} onChange={(e) => setForm({ ...form, responsibleId: e.target.value })}>
            {sellers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <FieldInput field={{ name: 'quoteTypeId', label: 'Tipo de cotización', type: 'select' }} source="/quote-types?active=true" value={form.quoteTypeId} onChange={(v) => setForm({ ...form, quoteTypeId: v })} />
        <FieldInput field={{ name: 'paymentMethodId', label: 'Forma de pago', type: 'select' }} source="/payment-methods?active=true" value={form.paymentMethodId} onChange={(v) => setForm({ ...form, paymentMethodId: v })} />
        <label>Descripción<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label>Referencia<input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></label>
        <label className="full">Notas<textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>

        <fieldset className="full">
          <legend>Cotizaciones por cantidad</legend>
          {quotes.map((q, i) => (
            <div key={i} className="row">
              <input type="number" min={1} placeholder="Cantidad" value={q.quantity} onChange={(e) => setQ(i, { quantity: e.target.value })} />
              <input type="number" min={0} step="0.01" placeholder="Precio total (opcional)" value={q.amount} onChange={(e) => setQ(i, { amount: e.target.value })} />
              <select value={q.currency} onChange={(e) => setQ(i, { currency: e.target.value as 'ARS' | 'USD' })}><option>ARS</option><option>USD</option></select>
              {quotes.length > 1 && <button type="button" className="secondary" onClick={() => setQuotes(quotes.filter((_, j) => j !== i))}>Quitar</button>}
            </div>
          ))}
          <button type="button" className="secondary" onClick={() => setQuotes([...quotes, { quantity: '', amount: '', currency: 'ARS' }])}>Agregar cantidad</button>
        </fieldset>

        <ErrorMsg error={error} />
        <div className="full"><button disabled={busy}>{busy ? 'Guardando…' : 'Crear presupuesto'}</button></div>
      </form>
    </>
  );
}
