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
