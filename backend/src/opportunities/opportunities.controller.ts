import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { ApiZodBody } from '../common/swagger';
import { Auth } from '../common/auth.decorator';
import type { AuthInfo } from '../common/auth.guard';
import { idParam, optText, pageQuery, parse } from '../common/validation';
import { OpportunitiesService } from './opportunities.service';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha AAAA-MM-DD');

const quoteBody = z.object({
  quantity: z.coerce.number().int().positive(),
  currency: z.enum(['ARS', 'USD']).default('ARS'),
  amount: z.union([z.null(), z.literal(''), z.coerce.number().nonnegative()]).optional()
    .transform((v) => (v === '' || v === undefined || v === null ? null : v.toFixed(2))),
  vatRate: z.coerce.number().min(0).max(100).optional().transform((v) => (v === undefined ? undefined : String(v))),
  vatExempt: z.boolean().optional(),
  validUntil: isoDate.optional().nullable().or(z.literal('')).transform((v) => v || null),
  notes: optText,
});

const oppBody = z.object({
  clientId: z.coerce.number().int().positive(),
  contactId: z.coerce.number().int().positive().optional().nullable().transform((v) => v ?? null),
  productId: z.coerce.number().int().positive(),
  responsibleId: z.string().uuid().optional().nullable().transform((v) => v ?? null),
  quoteTypeId: z.union([z.null(), z.literal(''), z.coerce.number().int().positive()]).optional().transform((v) => (v ? v : null)),
  paymentMethodId: z.union([z.null(), z.literal(''), z.coerce.number().int().positive()]).optional().transform((v) => (v ? v : null)),
  description: optText,
  reference: optText,
  notes: optText,
});

const listQuery = pageQuery.extend({
  status: z.enum(['pendiente', 'enviada', 'aprobada', 'cancelada', 'denegada', 'cerrada']).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  clientId: z.coerce.number().int().positive().optional(),
  responsibleId: z.string().uuid().optional(),
  search: z.string().trim().max(100).optional(),
});

@Controller('opportunities')
export class OpportunitiesController {
  constructor(private readonly svc: OpportunitiesService) {}

  @Get()
  list(@Query() q: unknown) {
    return this.svc.list(parse(listQuery, q));
  }

  @Get('stats')
  stats(@Query() q: unknown) {
    return this.svc.stats(parse(listQuery, q));
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.svc.get(parse(idParam, id));
  }

  @Post()
  @ApiZodBody(oppBody.extend({ quotes: z.array(quoteBody) }))
  create(@Body() body: unknown, @Auth() auth: AuthInfo) {
    const data = parse(oppBody.extend({ quotes: z.array(quoteBody).max(20).default([]) }), body);
    const { quotes, ...opp } = data;
    return this.svc.create(opp, quotes, auth.sub);
  }

  @Put(':id')
  @ApiZodBody(oppBody)
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.svc.update(parse(idParam, id), parse(oppBody, body));
  }

  @Post(':id/quotes')
  @ApiZodBody(quoteBody)
  addQuote(@Param('id') id: string, @Body() body: unknown, @Auth() auth: AuthInfo) {
    return this.svc.addQuote(parse(idParam, id), parse(quoteBody, body), auth.sub);
  }

  @Put(':id/quotes/:quoteId')
  @ApiZodBody(quoteBody)
  updateQuote(@Param('id') id: string, @Param('quoteId') quoteId: string, @Body() body: unknown) {
    return this.svc.updateQuote(parse(idParam, id), parse(idParam, quoteId), parse(quoteBody, body));
  }

  @Delete(':id/quotes/:quoteId')
  deleteQuote(@Param('id') id: string, @Param('quoteId') quoteId: string) {
    return this.svc.deleteQuote(parse(idParam, id), parse(idParam, quoteId));
  }

  @Post(':id/send')
  send(@Param('id') id: string) {
    return this.svc.send(parse(idParam, id));
  }

  @Post(':id/quotes/:quoteId/approve')
  approve(@Param('id') id: string, @Param('quoteId') quoteId: string, @Body() body: unknown, @Auth() auth: AuthInfo) {
    const { deliveryDate } = parse(z.object({ deliveryDate: isoDate.optional().nullable().transform((v) => v ?? null) }), body ?? {});
    return this.svc.approve(parse(idParam, id), parse(idParam, quoteId), deliveryDate, auth.sub);
  }

  @Post(':id/deny')
  deny(@Param('id') id: string, @Body() body: unknown) {
    const { reasonId } = parse(z.object({ reasonId: z.coerce.number().int().positive() }), body);
    return this.svc.deny(parse(idParam, id), reasonId);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string) {
    return this.svc.cancel(parse(idParam, id));
  }
}
