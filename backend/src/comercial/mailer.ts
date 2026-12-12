import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';

export type Mail = { from: string; to: string[]; subject: string; text: string; html?: string };

/**
 * Envío de correos por SMTP (variables SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE).
 * Sin SMTP_HOST funciona en modo "bandeja local": no envía nada y deja el correo en el log y en memoria.
 */
@Injectable()
export class Mailer {
  private readonly log = new Logger('Mailer');
  private readonly transport: Transporter | null;
  readonly outbox: (Mail & { at: Date })[] = [];

  constructor() {
    const host = process.env.SMTP_HOST;
    this.transport = host
      ? nodemailer.createTransport({
          host,
          port: Number(process.env.SMTP_PORT ?? 587),
          secure: process.env.SMTP_SECURE === 'true',
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
        })
      : null;
  }

  get mode() {
    return this.transport ? 'smtp' : 'local';
  }

  async send(mail: Mail) {
    if (!this.transport) {
      this.outbox.push({ ...mail, at: new Date() });
      if (this.outbox.length > 100) this.outbox.shift();
      this.log.log(`[bandeja local] Para: ${mail.to.join(', ')} | Asunto: ${mail.subject}`);
      return;
    }
    await this.transport.sendMail({ ...mail, to: mail.to.join(', ') });
  }
}
