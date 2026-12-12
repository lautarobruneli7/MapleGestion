import { FormEvent, useEffect, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { FieldInput } from '../../components/CatalogPage';
import { useAction, useResource } from '../../hooks';
import { ErrorMsg, PageHeader } from '../../components/ui';

const IVA = [{ value: 'RI', label: 'Responsable inscripto' }, { value: 'MONO', label: 'Monotributo' }, { value: 'EXENTO', label: 'Exento' }];

/** Configuración general de la empresa y de los procesos. */
export function GeneralSettings() {
  const { user } = useAuth();
  const s = useResource<Record<string, any>>('/settings');
  const [form, setForm] = useState<Record<string, any>>({});
  const [saved, setSaved] = useState(false);
  const act = useAction();
  useEffect(() => { if (s.data) setForm(s.data); }, [s.data]);
  const set = (k: string) => (v: unknown) => { setSaved(false); setForm({ ...form, [k]: v }); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await act.run(() => api('/settings', { method: 'PUT', body: JSON.stringify(form) }))) setSaved(true);
  };
  return (
    <>
      <PageHeader title="Configuración general" />
      <ErrorMsg error={s.error} />
      <form className="card form" onSubmit={save}>
        <FieldInput field={{ name: 'companyName', label: 'Nombre de la empresa', required: true }} value={form.companyName} onChange={set('companyName')} />
        <FieldInput field={{ name: 'companyIvaCondition', label: 'Condición frente al IVA', type: 'select', options: IVA, required: true }} value={form.companyIvaCondition} onChange={set('companyIvaCondition')} />
        <FieldInput field={{ name: 'emailFrom', label: 'Remitente de los emails', type: 'email', required: true }} value={form.emailFrom} onChange={set('emailFrom')} />
        <FieldInput field={{ name: 'quoteEmailDays', label: 'Días para responder una cotización enviada', type: 'number', required: true }} value={form.quoteEmailDays} onChange={set('quoteEmailDays')} />
        <FieldInput field={{ name: 'quoteValidityDays', label: 'Validez de las cotizaciones (días)', type: 'number', required: true }} value={form.quoteValidityDays} onChange={set('quoteValidityDays')} />
        <FieldInput field={{ name: 'usdRate', label: 'Cotización del dólar', type: 'money', required: true }} value={form.usdRate} onChange={set('usdRate')} />
        <FieldInput field={{ name: 'invoicePointOfSale', label: 'Punto de venta ARCA', type: 'number', required: true }} value={form.invoicePointOfSale} onChange={set('invoicePointOfSale')} />
        <h3 className="full">Cotizador</h3>
        <FieldInput field={{ name: 'quoterBleedMm', label: 'Sangrado por lado (mm)', type: 'number', required: true }} value={form.quoterBleedMm} onChange={set('quoterBleedMm')} />
        <FieldInput field={{ name: 'quoterGripperMm', label: 'Pinza (mm)', type: 'number', required: true }} value={form.quoterGripperMm} onChange={set('quoterGripperMm')} />
        <FieldInput field={{ name: 'quoterMarginMm', label: 'Margen de pliego (mm)', type: 'number', required: true }} value={form.quoterMarginMm} onChange={set('quoterMarginMm')} />
        <FieldInput field={{ name: 'quoterSetupSheets', label: 'Hojas de arranque por pasada', type: 'number', required: true }} value={form.quoterSetupSheets} onChange={set('quoterSetupSheets')} />
        <FieldInput field={{ name: 'quoterWastePct', label: 'Demasía de tiraje %', type: 'pct', required: true }} value={form.quoterWastePct} onChange={set('quoterWastePct')} />
        <ErrorMsg error={act.error} />
        {user?.role === 'admin'
          ? <div className="full"><button disabled={act.busy}>Guardar</button> {saved && <span className="hint">Guardado.</span>}</div>
          : <p className="full hint">Solo un administrador puede cambiar la configuración.</p>}
      </form>
    </>
  );
}
