import { BadRequestException } from '@nestjs/common';
import { z, ZodType } from 'zod';

export function parse<T extends ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    throw new BadRequestException(msg);
  }
  return r.data;
}

export const pageQuery = z.object({
  page: z.coerce.number().int().min(0).default(0),
  rows: z.coerce.number().int().min(1).max(200).default(25),
});

export const optText = z.string().trim().max(2000).optional().nullable().transform((v) => (v ? v : null));
export const idParam = z.coerce.number().int().positive();

// Helpers para esquemas de ABM
export const reqText = z.string().trim().min(1).max(300);
export const optEmail = z.string().trim().email().optional().nullable().or(z.literal('')).transform((v) => v || null);
export const moneyStr = z.coerce.number().min(0).default(0).transform((v) => v.toFixed(2));
export const pctStr = z.coerce.number().min(0).max(1000).default(0).transform((v) => String(v));
export const optInt = z.union([z.null(), z.literal(''), z.coerce.number().int()]).optional().transform((v) => (v === '' || v === undefined ? null : v));
export const optNum = z.union([z.null(), z.literal(''), z.coerce.number()]).optional().transform((v) => (v === '' || v === undefined || v === null ? null : String(v)));
export const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')).transform((v) => v || null);
export const optUuid = z.string().uuid().optional().nullable().or(z.literal('')).transform((v) => v || null);
export const active = z.boolean().default(true);
