import { AnyPgColumn, boolean, date, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['admin', 'operador', 'consulta']);

export const users = pgTable('users', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull().default('operador'),
  active: boolean('active').notNull().default(true),
  isSeller: boolean('is_seller').notNull().default(true),
  supervisorId: uuid('supervisor_id').references((): AnyPgColumn => users.id),
  commissionPct: numeric('commission_pct', { precision: 5, scale: 2 }).notNull().default('0'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;

// ---------- Comercial ----------

export const clientTypeEnum = pgEnum('client_type', ['contacto', 'empresa']);
export const clientOriginEnum = pgEnum('client_origin', [
  'vendedor', 'meta', 'linkedin', 'email', 'tiktok', 'recomendacion', 'web', 'otros',
]);
export const currencyEnum = pgEnum('currency', ['ARS', 'USD']);

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
const pct = (name: string) => numeric(name, { precision: 6, scale: 2 }).notNull().default('0');
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const paymentMethods = pgTable('payment_methods', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  fixedSurchargeArs: money('fixed_surcharge_ars').notNull().default('0'),
  fixedSurchargeUsd: money('fixed_surcharge_usd').notNull().default('0'),
  surchargePct: pct('surcharge_pct'),
  isDefault: boolean('is_default').notNull().default(false),
  active: boolean('active').notNull().default(true),
});

export const quoteTypes = pgTable('quote_types', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  marginPct: pct('margin_pct'),
  marginMaterialsPct: pct('margin_materials_pct'),
  marginPrintingPct: pct('margin_printing_pct'),
  marginProcessesPct: pct('margin_processes_pct'),
  marginExtrasPct: pct('margin_extras_pct'),
  isDefault: boolean('is_default').notNull().default(false),
  active: boolean('active').notNull().default(true),
});

export const commissionAgents = pgTable('commission_agents', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  commissionPct: pct('commission_pct'),
  active: boolean('active').notNull().default(true),
});

export const clients = pgTable('clients', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  type: clientTypeEnum('type').notNull().default('contacto'),
  name: text('name').notNull(),
  legalName: text('legal_name'),
  docType: text('doc_type'),
  docNumber: text('doc_number'),
  /** Condición frente al IVA del receptor (código ARCA): 1 RI, 4 exento, 5 consumidor final, 6 monotributo… */
  ivaCondition: integer('iva_condition').notNull().default(5),
  email: text('email'),
  phone: text('phone'),
  mobile: text('mobile'),
  address: text('address'),
  origin: clientOriginEnum('origin').notNull().default('vendedor'),
  sellerId: uuid('seller_id').references(() => users.id),
  commissionAgentId: integer('commission_agent_id').references(() => commissionAgents.id),
  paymentMethodId: integer('payment_method_id').references(() => paymentMethods.id),
  active: boolean('active').notNull().default(true),
  notes: text('notes'),
  categories: text('categories').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const contacts = pgTable('contacts', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  clientId: integer('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  position: text('position'),
  email: text('email'),
  phone: text('phone'),
  isDefault: boolean('is_default').notNull().default(false),
  active: boolean('active').notNull().default(true),
});

export const products = pgTable('products', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull().default('21'),
  vatExempt: boolean('vat_exempt').notNull().default(false),
  active: boolean('active').notNull().default(true),
  categories: text('categories').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rejectionReasons = pgTable('rejection_reasons', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  active: boolean('active').notNull().default(true),
});

export const opportunityStatusEnum = pgEnum('opportunity_status', [
  'pendiente', 'enviada', 'aprobada', 'cancelada', 'denegada', 'cerrada',
]);

export const opportunities = pgTable('opportunities', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  clientId: integer('client_id').notNull().references(() => clients.id),
  contactId: integer('contact_id').references(() => contacts.id),
  productId: integer('product_id').notNull().references(() => products.id),
  responsibleId: uuid('responsible_id').references(() => users.id),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  status: opportunityStatusEnum('status').notNull().default('pendiente'),
  description: text('description'),
  reference: text('reference'),
  notes: text('notes'),
  rejectionReasonId: integer('rejection_reason_id').references(() => rejectionReasons.id),
  quoteTypeId: integer('quote_type_id').references(() => quoteTypes.id),
  paymentMethodId: integer('payment_method_id').references(() => paymentMethods.id),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const quoteStatusEnum = pgEnum('quote_status', [
  'borrador', 'cotizado', 'enviado', 'aprobado', 'denegado', 'omitido', 'vencido', 'pendiente',
]);

export const quotes = pgTable('quotes', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  opportunityId: integer('opportunity_id').notNull().references(() => opportunities.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull(),
  currency: currencyEnum('currency').notNull().default('ARS'),
  amount: numeric('amount', { precision: 14, scale: 2 }),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull().default('21'),
  vatExempt: boolean('vat_exempt').notNull().default(false),
  validUntil: date('valid_until'),
  notes: text('notes'),
  status: quoteStatusEnum('status').notNull().default('borrador'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Producción ----------

export const orderStatusEnum = pgEnum('order_status', [
  'en_espera', 'archivos_recibidos', 'pendiente', 'diseno_a_confirmar', 'archivo_ok',
  'en_produccion', 'terminado', 'entregado', 'anulado',
]);

export const orders = pgTable('orders', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  opportunityId: integer('opportunity_id').notNull().references(() => opportunities.id),
  quoteId: integer('quote_id').notNull().unique().references(() => quotes.id),
  clientId: integer('client_id').notNull().references(() => clients.id),
  productId: integer('product_id').notNull().references(() => products.id),
  quantity: integer('quantity').notNull(),
  currency: currencyEnum('currency').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull(),
  vatExempt: boolean('vat_exempt').notNull(),
  reference: text('reference'),
  status: orderStatusEnum('status').notNull().default('en_espera'),
  deliveryDate: date('delivery_date'),
  priority: boolean('priority').notNull().default(false),
  cancelReason: text('cancel_reason'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Client = typeof clients.$inferSelect;
export type Opportunity = typeof opportunities.$inferSelect;
export type Quote = typeof quotes.$inferSelect;
export type Order = typeof orders.$inferSelect;


// ---------- Comercial: plantillas, envíos, comisiones ----------

export const quoteTemplates = pgTable('quote_templates', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  productId: integer('product_id').notNull().references(() => products.id),
  description: text('description'),
  notes: text('notes'),
  items: jsonb('items').$type<{ quantity: number; amount: string | null; currency: 'ARS' | 'USD' }[]>().notNull().default([]),
  active: boolean('active').notNull().default(true),
  createdAt: created(),
});

export const quoteEmailStatusEnum = pgEnum('quote_email_status', ['no_respondido', 'respondido', 'avisado', 'vencido', 'error']);

export const quoteEmails = pgTable('quote_emails', {
  id: serial('id').primaryKey(),
  opportunityId: integer('opportunity_id').notNull().references(() => opportunities.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  recipients: jsonb('recipients').$type<string[]>().notNull(),
  status: quoteEmailStatusEnum('status').notNull().default('no_respondido'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  sentById: uuid('sent_by_id').notNull().references(() => users.id),
  sentAt: created(),
  viewedAt: timestamp('viewed_at', { withTimezone: true }),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  reminderAt: timestamp('reminder_at', { withTimezone: true }),
  response: text('response'),
  error: text('error'),
});

export const commissionStatusEnum = pgEnum('commission_status', ['pendiente', 'liquidada', 'anulada']);

export const commissions = pgTable('commissions', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id),
  agentId: integer('agent_id').references(() => commissionAgents.id),
  baseAmount: money('base_amount').notNull(),
  pct: pct('pct'),
  amount: money('amount').notNull(),
  currency: currencyEnum('currency').notNull(),
  status: commissionStatusEnum('status').notNull().default('pendiente'),
  settledAt: timestamp('settled_at', { withTimezone: true }),
  createdAt: created(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
});

// ---------- Recursos ----------

export const sectors = pgTable('sectors', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  sequence: integer('sequence').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const areas = pgTable('areas', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  sectorId: integer('sector_id').references(() => sectors.id),
  costPerHour: money('cost_per_hour').notNull().default('0'),
  active: boolean('active').notNull().default(true),
});

export const machineTypeEnum = pgEnum('machine_type', [
  'offset', 'digital', 'gran_formato', 'filmadora', 'guillotina', 'troqueladora', 'plegadora', 'laminadora', 'otra',
]);

export const machines = pgTable('machines', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  type: machineTypeEnum('type').notNull(),
  sectorId: integer('sector_id').references(() => sectors.id),
  costPerHour: money('cost_per_hour').notNull().default('0'),
  setupMinutes: integer('setup_minutes').notNull().default(0),
  speedPerHour: integer('speed_per_hour').notNull().default(0),
  colors: integer('colors').notNull().default(0),
  maxSheetWidthMm: integer('max_sheet_width_mm'),
  maxSheetHeightMm: integer('max_sheet_height_mm'),
  minThicknessMm: numeric('min_thickness_mm', { precision: 6, scale: 3 }),
  maxThicknessMm: numeric('max_thickness_mm', { precision: 6, scale: 3 }),
  costPerClick: money('cost_per_click').notNull().default('0'),
  active: boolean('active').notNull().default(true),
});

export const dies = pgTable('dies', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  type: text('type').notNull().default('plano'),
  widthMm: integer('width_mm'),
  heightMm: integer('height_mm'),
  unitsPerSheet: integer('units_per_sheet').notNull().default(1),
  location: text('location'),
  notes: text('notes'),
  active: boolean('active').notNull().default(true),
});

export const cylinders = pgTable('cylinders', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  type: text('type').notNull().default('impresion'),
  teeth: integer('teeth'),
  circumferenceMm: numeric('circumference_mm', { precision: 8, scale: 2 }),
  widthMm: integer('width_mm'),
  notes: text('notes'),
  active: boolean('active').notNull().default(true),
});

// ---------- Stock ----------

export const warehouses = pgTable('warehouses', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  address: text('address'),
  active: boolean('active').notNull().default(true),
});

export const suppliers = pgTable('suppliers', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  legalName: text('legal_name'),
  docNumber: text('doc_number'),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  notes: text('notes'),
  active: boolean('active').notNull().default(true),
});

export const itemKindEnum = pgEnum('item_kind', ['material', 'insumo', 'articulo']);

/** Materiales (papeles y sustratos), insumos (tintas, chapas, barnices) y artículos varios. */
export const items = pgTable('items', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  kind: itemKindEnum('kind').notNull(),
  name: text('name').notNull(),
  code: text('code'),
  category: text('category'),
  unit: text('unit').notNull().default('unidad'),
  format: text('format'),
  grammage: integer('grammage'),
  widthMm: integer('width_mm'),
  heightMm: integer('height_mm'),
  unitCost: money('unit_cost').notNull().default('0'),
  currency: currencyEnum('currency').notNull().default('ARS'),
  minStock: numeric('min_stock', { precision: 14, scale: 3 }).notNull().default('0'),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  active: boolean('active').notNull().default(true),
});

export const lots = pgTable('lots', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  itemId: integer('item_id').notNull().references(() => items.id),
  warehouseId: integer('warehouse_id').notNull().references(() => warehouses.id),
  code: text('code').notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  unitCost: money('unit_cost'),
  receivedAt: date('received_at'),
  expiresAt: date('expires_at'),
  createdAt: created(),
});

export const movementTypeEnum = pgEnum('movement_type', ['ingreso', 'egreso', 'ajuste', 'consumo', 'transferencia']);

export const stockMovements = pgTable('stock_movements', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  itemId: integer('item_id').notNull().references(() => items.id),
  warehouseId: integer('warehouse_id').notNull().references(() => warehouses.id),
  lotId: integer('lot_id').references(() => lots.id),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  type: movementTypeEnum('type').notNull(),
  orderId: integer('order_id').references(() => orders.id),
  requisitionId: integer('requisition_id'),
  reference: text('reference'),
  userId: uuid('user_id').notNull().references(() => users.id),
  createdAt: created(),
});

export const requisitionStatusEnum = pgEnum('requisition_status', [
  'pendiente', 'sin_stock', 'pedido', 'confirmado', 'parcialmente_consumido', 'consumido', 'anulado',
]);

/** Suministros: material o insumo que necesita una orden. */
export const requisitions = pgTable('requisitions', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  itemId: integer('item_id').notNull().references(() => items.id),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  consumed: numeric('consumed', { precision: 14, scale: 3 }).notNull().default('0'),
  status: requisitionStatusEnum('status').notNull().default('pendiente'),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  notes: text('notes'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: created(),
});

// ---------- Producción ----------

export const ticketStatusEnum = pgEnum('ticket_status', ['en_cola', 'pendiente', 'activo', 'pausado', 'terminado', 'anulado']);

export const tickets = pgTable('tickets', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  sectorId: integer('sector_id').notNull().references(() => sectors.id),
  machineId: integer('machine_id').references(() => machines.id),
  assignedUserId: uuid('assigned_user_id').references(() => users.id),
  process: text('process').notNull(),
  description: text('description'),
  sequence: integer('sequence').notNull().default(1),
  priority: integer('priority').notNull().default(0),
  status: ticketStatusEnum('status').notNull().default('pendiente'),
  estimatedMinutes: integer('estimated_minutes'),
  plannedDate: date('planned_date'),
  quantityDone: integer('quantity_done').notNull().default(0),
  outsourced: boolean('outsourced').notNull().default(false),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: created(),
});

export const jobProfileTypeEnum = pgEnum('job_profile_type', ['operativo', 'supervisor']);

export const jobProfiles = pgTable('job_profiles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  type: jobProfileTypeEnum('type').notNull().default('operativo'),
  reportsToId: integer('reports_to_id').references((): AnyPgColumn => jobProfiles.id),
  sectorId: integer('sector_id').references(() => sectors.id),
  costPerHour: money('cost_per_hour').notNull().default('0'),
  active: boolean('active').notNull().default(true),
});

export const userJobProfiles = pgTable('user_job_profiles', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  jobProfileId: integer('job_profile_id').notNull().references(() => jobProfiles.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.userId, t.jobProfileId] })]);

export const routineStatusEnum = pgEnum('routine_status', ['habilitada', 'deshabilitada', 'finalizada']);

/** Tareas habituales de un perfil de cargo (no ligadas a una orden). */
export const routineTasks = pgTable('routine_tasks', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  jobProfileId: integer('job_profile_id').notNull().references(() => jobProfiles.id),
  periodicity: text('periodicity').notNull().default('ninguna'),
  status: routineStatusEnum('status').notNull().default('habilitada'),
});

export const workSessions = pgTable('work_sessions', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  ticketId: integer('ticket_id').references(() => tickets.id),
  routineTaskId: integer('routine_task_id').references(() => routineTasks.id),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  quantity: integer('quantity'),
  notes: text('notes'),
});

// ---------- Calidad ----------

export const incidentStatusEnum = pgEnum('incident_status', ['pendiente', 'analisis', 'ejecucion', 'verificacion', 'cerrado', 'no_procedente']);

export const incidents = pgTable('incidents', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  origin: text('origin').notNull().default('interno'),
  severity: text('severity').notNull().default('menor'),
  status: incidentStatusEnum('status').notNull().default('pendiente'),
  orderId: integer('order_id').references(() => orders.id),
  clientId: integer('client_id').references(() => clients.id),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  responsibleId: uuid('responsible_id').references(() => users.id),
  rootCause: text('root_cause'),
  correctiveAction: text('corrective_action'),
  verification: text('verification'),
  cost: money('cost'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: created(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
});

export const claimStatusEnum = pgEnum('claim_status', ['pendiente', 'revisado', 'enviado', 'respondido', 'verificando', 'cerrado']);

export const supplierClaims = pgTable('supplier_claims', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id').notNull().references(() => suppliers.id),
  incidentId: integer('incident_id').references(() => incidents.id),
  subject: text('subject').notNull(),
  description: text('description'),
  status: claimStatusEnum('status').notNull().default('pendiente'),
  response: text('response'),
  supplierActions: text('supplier_actions'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: created(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
});

// ---------- Expedición ----------

export const invoiceStatusEnum = pgEnum('invoice_status', ['borrador', 'autorizada', 'rechazada', 'anulada']);

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id').notNull().references(() => clients.id),
  letter: text('letter').notNull().default('B'),
  pointOfSale: integer('point_of_sale').notNull().default(1),
  number: integer('number'),
  issueDate: date('issue_date').notNull(),
  currency: currencyEnum('currency').notNull().default('ARS'),
  net: money('net').notNull(),
  vat: money('vat').notNull(),
  total: money('total').notNull(),
  status: invoiceStatusEnum('status').notNull().default('borrador'),
  /** Código de comprobante ARCA: 1 Factura A, 6 Factura B, 11 Factura C. */
  voucherType: integer('voucher_type').notNull().default(6),
  docType: integer('doc_type').notNull().default(99),
  docNumber: text('doc_number').notNull().default('0'),
  ivaCondition: integer('iva_condition').notNull().default(5),
  usdRate: numeric('usd_rate', { precision: 14, scale: 6 }).notNull().default('1'),
  cae: text('cae'),
  caeDueDate: date('cae_due_date'),
  arcaResult: text('arca_result'),
  arcaMessages: text('arca_messages'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: created(),
});

export const invoiceLines = pgTable('invoice_lines', {
  id: serial('id').primaryKey(),
  invoiceId: integer('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
  orderId: integer('order_id').references(() => orders.id),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unitPrice: numeric('unit_price', { precision: 14, scale: 4 }).notNull(),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull(),
  net: money('net').notNull(),
});

export const shipmentStatusEnum = pgEnum('shipment_status', ['sin_confirmar', 'pendiente', 'coordinada', 'facturada', 'en_transito', 'entregada']);

export const shipments = pgTable('shipments', {
  /** Referencia del registro de origen en Maple (importación). Null si se creó acá. */
  mapleRef: text('maple_ref').unique(),
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  quantity: integer('quantity').notNull(),
  status: shipmentStatusEnum('status').notNull().default('sin_confirmar'),
  scheduledDate: date('scheduled_date'),
  routeOrder: integer('route_order').notNull().default(0),
  address: text('address'),
  carrier: text('carrier'),
  packages: jsonb('packages').$type<{ units: number; weightKg?: number | null }[]>().notNull().default([]),
  invoiceId: integer('invoice_id').references(() => invoices.id),
  receivedBy: text('received_by'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  notes: text('notes'),
  createdById: uuid('created_by_id').notNull().references(() => users.id),
  createdAt: created(),
});

// ---------- Sistema ----------

export const comments = pgTable('comments', {
  id: serial('id').primaryKey(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  userId: uuid('user_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  createdAt: created(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body'),
  link: text('link'),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: created(),
});

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  method: text('method').notNull(),
  path: text('path').notNull(),
  status: integer('status').notNull(),
  payload: jsonb('payload'),
  createdAt: created(),
});
