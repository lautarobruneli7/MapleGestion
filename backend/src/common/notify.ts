import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { notifications } from '../db/schema';
import { EventBus } from './events';

@Injectable()
export class Notifier {
  constructor(@Inject(DB) private readonly db: Db, private readonly bus: EventBus) {}

  async notify(userId: string | null | undefined, title: string, body?: string, link?: string) {
    if (!userId) return;
    const [n] = await this.db.insert(notifications).values({ userId, title, body, link }).returning();
    this.bus.emit({ topic: 'notification', userId, data: n });
  }
}
