import { boolean, date, integer, numeric, pgEnum, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['admin', 'operador', 'consulta']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull().default('operador'),
  active: boolean('active').notNull().default(true),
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

export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  type: clientTypeEnum('type').notNull().default('contacto'),
  name: text('name').notNull(),
  legalName: text('legal_name'),
  docType: text('doc_type'),
  docNumber: text('doc_number'),
  email: text('email'),
  phone: text('phone'),
  mobile: text('mobile'),
  address: text('address'),
  origin: clientOriginEnum('origin').notNull().default('vendedor'),
  sellerId: uuid('seller_id').references(() => users.id),
  active: boolean('active').notNull().default(true),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const contacts = pgTable('contacts', {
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
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull().default('21'),
  vatExempt: boolean('vat_exempt').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rejectionReasons = pgTable('rejection_reasons', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  active: boolean('active').notNull().default(true),
});

export const opportunityStatusEnum = pgEnum('opportunity_status', [
  'pendiente', 'enviada', 'aprobada', 'cancelada', 'denegada',
]);

export const opportunities = pgTable('opportunities', {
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
  sentAt: timestamp('sent_at', { withTimezone: true }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const quoteStatusEnum = pgEnum('quote_status', [
  'borrador', 'cotizado', 'enviado', 'aprobado', 'denegado', 'omitido', 'vencido',
]);

export const quotes = pgTable('quotes', {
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
