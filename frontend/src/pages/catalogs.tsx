import { CatalogPage, Field } from '../components/CatalogPage';

const active: Field = { name: 'active', label: 'Activo', type: 'bool', default: true };
const name: Field = { name: 'name', label: 'Nombre', required: true };
const isDefault: Field = { name: 'isDefault', label: 'Por defecto', type: 'bool' };

export const MACHINE_TYPES = [
  ['offset', 'Offset'], ['digital', 'Digital'], ['gran_formato', 'Gran formato'], ['filmadora', 'Filmadora / CTP'], ['guillotina', 'Guillotina'],
  ['troqueladora', 'Troqueladora'], ['plegadora', 'Plegadora'], ['laminadora', 'Laminadora'], ['otra', 'Otra'],
].map(([value, label]) => ({ value, label }));

export const PaymentMethods = () => (
  <CatalogPage title="Formas de pago" endpoint="/payment-methods" fields={[
    name,
    { name: 'surchargePct', label: 'Recargo %', type: 'pct' },
    { name: 'fixedSurchargeArs', label: 'Recargo fijo $', type: 'money' },
    { name: 'fixedSurchargeUsd', label: 'Recargo fijo US$', type: 'money' },
    isDefault, active,
  ]} />
);

export const QuoteTypes = () => (
  <CatalogPage title="Tipos de cotización" endpoint="/quote-types"
    intro={<p className="hint">Márgenes que usa el cotizador automático sobre el costo de cada rubro. El margen general se aplica sobre el total.</p>}
    fields={[
      name,
      { name: 'marginMaterialsPct', label: 'Margen materiales %', type: 'pct' },
      { name: 'marginPrintingPct', label: 'Margen impresión %', type: 'pct' },
      { name: 'marginProcessesPct', label: 'Margen procesos %', type: 'pct' },
      { name: 'marginExtrasPct', label: 'Margen extras %', type: 'pct' },
      { name: 'marginPct', label: 'Margen general %', type: 'pct' },
      isDefault, active,
    ]} />
);

export const CommissionAgents = () => (
  <CatalogPage title="Comisionistas" endpoint="/commission-agents" fields={[
    name, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Teléfono' },
    { name: 'commissionPct', label: 'Comisión %', type: 'pct' }, active,
  ]} />
);

export const RejectionReasons = () => <CatalogPage title="Motivos de rechazo" endpoint="/rejection-reasons" fields={[name, active]} />;

export const Sectors = () => (
  <CatalogPage title="Sectores" endpoint="/sectors" fields={[name, { name: 'sequence', label: 'Orden en el flujo', type: 'number' }, active]} />
);

export const Areas = () => (
  <CatalogPage title="Áreas" endpoint="/areas" fields={[
    name, { name: 'sectorId', label: 'Sector', type: 'select', source: '/sectors' }, { name: 'costPerHour', label: 'Costo por hora', type: 'money' }, active,
  ]} />
);

export const Machines = () => (
  <CatalogPage title="Máquinas" endpoint="/machines" fields={[
    name,
    { name: 'type', label: 'Tipo', type: 'select', options: MACHINE_TYPES, required: true },
    { name: 'sectorId', label: 'Sector', type: 'select', source: '/sectors' },
    { name: 'costPerHour', label: 'Costo por hora', type: 'money' },
    { name: 'costPerClick', label: 'Costo por click/pasada', type: 'money', list: false },
    { name: 'setupMinutes', label: 'Preparación (min)', type: 'number' },
    { name: 'speedPerHour', label: 'Velocidad (pliegos/h)', type: 'number' },
    { name: 'colors', label: 'Colores', type: 'number', list: false },
    { name: 'maxSheetWidthMm', label: 'Pliego máx. ancho (mm)', type: 'number', list: false },
    { name: 'maxSheetHeightMm', label: 'Pliego máx. alto (mm)', type: 'number', list: false },
    { name: 'minThicknessMm', label: 'Espesor mín. (mm)', type: 'number', list: false },
    { name: 'maxThicknessMm', label: 'Espesor máx. (mm)', type: 'number', list: false },
    active,
  ]} />
);

export const Dies = () => (
  <CatalogPage title="Troqueles" endpoint="/dies" fields={[
    { name: 'code', label: 'Código', required: true }, name,
    { name: 'type', label: 'Tipo', type: 'select', options: [{ value: 'plano', label: 'Plano' }, { value: 'rotativo', label: 'Rotativo' }], default: 'plano' },
    { name: 'widthMm', label: 'Ancho (mm)', type: 'number' }, { name: 'heightMm', label: 'Alto (mm)', type: 'number' },
    { name: 'unitsPerSheet', label: 'Poses por pliego', type: 'number', default: 1 },
    { name: 'location', label: 'Ubicación' }, { name: 'notes', label: 'Notas', type: 'textarea' }, active,
  ]} />
);

export const Cylinders = () => (
  <CatalogPage title="Cilindros" endpoint="/cylinders" fields={[
    { name: 'code', label: 'Código', required: true },
    { name: 'type', label: 'Tipo', type: 'select', default: 'impresion', options: [
      { value: 'impresion', label: 'Impresión' }, { value: 'magnetico', label: 'Magnético' }, { value: 'anilox', label: 'Anilox' }, { value: 'otro', label: 'Otro' }] },
    { name: 'teeth', label: 'Dientes', type: 'number' }, { name: 'circumferenceMm', label: 'Desarrollo (mm)', type: 'number' },
    { name: 'widthMm', label: 'Ancho (mm)', type: 'number' }, { name: 'notes', label: 'Notas', type: 'textarea' }, active,
  ]} />
);

export const Warehouses = () => <CatalogPage title="Depósitos" endpoint="/warehouses" fields={[name, { name: 'address', label: 'Dirección' }, active]} />;

export const Suppliers = () => (
  <CatalogPage title="Proveedores" endpoint="/suppliers" fields={[
    name, { name: 'legalName', label: 'Razón social' }, { name: 'docNumber', label: 'CUIT' }, { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Teléfono' }, { name: 'address', label: 'Dirección', list: false }, { name: 'notes', label: 'Notas', type: 'textarea' }, active,
  ]} />
);

export const JobProfiles = () => (
  <CatalogPage title="Perfiles de cargo" endpoint="/job-profiles"
    intro={<p className="hint">Un usuario puede tener varios perfiles. El sector del perfil define qué tickets ve en "Mi trabajo".</p>}
    fields={[
      name,
      { name: 'type', label: 'Tipo', type: 'select', default: 'operativo', options: [{ value: 'operativo', label: 'Operativo' }, { value: 'supervisor', label: 'Supervisor' }] },
      { name: 'sectorId', label: 'Sector', type: 'select', source: '/sectors' },
      { name: 'reportsToId', label: 'Responde a', type: 'select', source: '/job-profiles' },
      { name: 'costPerHour', label: 'Costo por hora', type: 'money' },
      active,
    ]} />
);

export const RoutineTasks = () => (
  <CatalogPage title="Tareas habituales" endpoint="/routine-tasks"
    intro={<p className="hint">Tareas que no dependen de una orden (por ejemplo, pago a proveedores). Aparecen en "Mi trabajo" de cada perfil y se les mide el tiempo.</p>}
    fields={[
      name,
      { name: 'jobProfileId', label: 'Perfil', type: 'select', source: '/job-profiles', required: true },
      { name: 'periodicity', label: 'Periodicidad', type: 'select', default: 'ninguna', options: [
        { value: 'ninguna', label: 'Sin periodicidad' }, { value: 'diaria', label: 'Diaria' }, { value: 'semanal', label: 'Semanal' }, { value: 'mensual', label: 'Mensual' }] },
      { name: 'status', label: 'Estado', type: 'select', default: 'habilitada', options: [
        { value: 'habilitada', label: 'Habilitada' }, { value: 'deshabilitada', label: 'Deshabilitada' }, { value: 'finalizada', label: 'Finalizada' }] },
      { name: 'description', label: 'Descripción', type: 'textarea' },
    ]} />
);
