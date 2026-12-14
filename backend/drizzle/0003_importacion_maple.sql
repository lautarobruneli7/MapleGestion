ALTER TYPE "public"."opportunity_status" ADD VALUE 'cerrada';--> statement-breakpoint
ALTER TYPE "public"."quote_status" ADD VALUE 'pendiente';--> statement-breakpoint
ALTER TABLE "areas" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "categories" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "dies" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "machines" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "payment_methods" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "categories" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_types" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "rejection_reasons" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "requisitions" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "sectors" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "warehouses" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "work_sessions" ADD COLUMN "maple_ref" text;--> statement-breakpoint
ALTER TABLE "areas" ADD CONSTRAINT "areas_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "dies" ADD CONSTRAINT "dies_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "machines" ADD CONSTRAINT "machines_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "quote_types" ADD CONSTRAINT "quote_types_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "rejection_reasons" ADD CONSTRAINT "rejection_reasons_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "requisitions" ADD CONSTRAINT "requisitions_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "sectors" ADD CONSTRAINT "sectors_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_maple_ref_unique" UNIQUE("maple_ref");--> statement-breakpoint
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_maple_ref_unique" UNIQUE("maple_ref");