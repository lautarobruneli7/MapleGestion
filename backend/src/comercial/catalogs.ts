import { z } from 'zod';
import { crudController } from '../common/crud';
import { active, moneyStr, optEmail, optText, pctStr, reqText } from '../common/validation';
import { commissionAgents, paymentMethods, quoteTemplates, quoteTypes, rejectionReasons } from '../db/schema';

export const PaymentMethodsController = crudController({
  path: 'payment-methods',
  table: paymentMethods,
  singleDefault: true,
  search: ['name'],
  schema: z.object({ name: reqText, fixedSurchargeArs: moneyStr, fixedSurchargeUsd: moneyStr, surchargePct: pctStr, isDefault: z.boolean().default(false), active }),
});

export const QuoteTypesController = crudController({
  path: 'quote-types',
  table: quoteTypes,
  singleDefault: true,
  search: ['name'],
  schema: z.object({
    name: reqText, marginPct: pctStr, marginMaterialsPct: pctStr, marginPrintingPct: pctStr,
    marginProcessesPct: pctStr, marginExtrasPct: pctStr, isDefault: z.boolean().default(false), active,
  }),
});

export const CommissionAgentsController = crudController({
  path: 'commission-agents',
  table: commissionAgents,
  search: ['name', 'email'],
  schema: z.object({ name: reqText, email: optEmail, phone: optText, commissionPct: pctStr, active }),
});

export const RejectionReasonsController = crudController({
  path: 'rejection-reasons',
  table: rejectionReasons,
  search: ['name'],
  schema: z.object({ name: reqText, active }),
});

export const QuoteTemplatesController = crudController({
  path: 'quote-templates',
  table: quoteTemplates,
  search: ['name', 'description'],
  filters: ['productId'],
  schema: z.object({
    name: reqText,
    productId: z.coerce.number().int().positive(),
    description: optText,
    notes: optText,
    items: z
      .array(z.object({
        quantity: z.coerce.number().int().positive(),
        amount: z.union([z.null(), z.literal(''), z.coerce.number().nonnegative()]).optional().transform((v) => (v === '' || v === undefined || v === null ? null : v.toFixed(2))),
        currency: z.enum(['ARS', 'USD']).default('ARS'),
      }))
      .max(20)
      .default([]),
    active,
  }),
});
