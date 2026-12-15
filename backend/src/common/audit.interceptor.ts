import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { catchError, tap, throwError } from 'rxjs';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { auditLog } from '../db/schema';
import { EventBus } from './events';

const SECRET = /pass(word)?|secret|token/i;
const READ_ONLY_POSTS = new Set(['/quoter/calculate']);
/** Oculta contraseñas en cualquier nivel del cuerpo (objetos y listas anidados). */
export const redact = (body: unknown): unknown => {
  if (body === undefined || body === null) return null;
  if (Array.isArray(body)) return body.map(redact);
  if (typeof body !== 'object') return body;
  return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, SECRET.test(k) ? '***' : redact(v)]));
};

/** Registra cada operación de escritura en la auditoría y avisa por tiempo real. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(@Inject(DB) private readonly db: Db, private readonly bus: EventBus) {}

  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest();
    // El token de la página pública de cotización da acceso a aprobarla: no se guarda ni se difunde.
    const path: string = req.originalUrl.split('?')[0].replace(/^\/api/, '').replace(/^\/public\/quotes\/[^/]+/, '/public/quotes/***');
    // Lecturas y cálculos que no modifican datos no se auditan.
    if (req.method === 'GET' || READ_ONLY_POSTS.has(path)) return next.handle();
    const write = (status: number) =>
      this.db
        .insert(auditLog)
        .values({ userId: req.auth?.sub ?? null, method: req.method, path, status, payload: redact(req.body) })
        .catch(() => undefined);
    return next.handle().pipe(
      tap(() => {
        void write(ctx.switchToHttp().getResponse().statusCode);
        const topic = path.split('/').filter(Boolean)[0];
        this.bus.emit({ topic: `changed:${topic}`, data: { path, by: req.auth?.sub } });
      }),
      catchError((err) => {
        void write(err?.status ?? 500);
        return throwError(() => err);
      }),
    );
  }
}
