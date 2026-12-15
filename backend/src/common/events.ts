import { Controller, Global, Inject, Injectable, MessageEvent, Module, Query, Sse, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { filter, interval, map, merge, Observable, Subject } from 'rxjs';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { users } from '../db/schema';
import { Public } from './auth.guard';

export type AppEvent = { topic: string; userId?: string; data?: unknown };

/** Bus de eventos en memoria para actualizar las pantallas en tiempo real. */
@Injectable()
export class EventBus {
  private readonly subject = new Subject<AppEvent>();
  emit(e: AppEvent) {
    this.subject.next(e);
  }
  stream() {
    return this.subject.asObservable();
  }
}

@Controller('events')
export class EventsController {
  constructor(private readonly bus: EventBus, private readonly jwt: JwtService, @Inject(DB) private readonly db: Db) {}

  /** EventSource no permite headers, así que el token viaja como parámetro solo en este endpoint. */
  @Public()
  @Sse()
  async stream(@Query('token') token: string): Promise<Observable<MessageEvent>> {
    let sub: string;
    try {
      sub = (await this.jwt.verifyAsync<{ sub: string }>(token)).sub;
    } catch {
      throw new UnauthorizedException();
    }
    const [user] = await this.db.select({ active: users.active }).from(users).where(eq(users.id, sub));
    if (!user?.active) throw new UnauthorizedException();
    const events = this.bus.stream().pipe(
      filter((e) => !e.userId || e.userId === sub),
      map((e) => ({ data: e })),
    );
    const ping = interval(25_000).pipe(map(() => ({ data: { topic: 'ping' } })));
    return merge(events, ping);
  }
}

@Global()
@Module({ providers: [EventBus], controllers: [EventsController], exports: [EventBus] })
export class EventsModule {}
