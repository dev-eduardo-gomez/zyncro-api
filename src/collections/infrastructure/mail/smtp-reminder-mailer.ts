import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { ReminderEmail } from '../../domain/models/reminder-delivery.js';
import { ReminderMailer } from '../../domain/ports/reminder-mailer.js';
import { mailConfig } from './mail.config.js';
import { createTransport, type Transporter } from 'nodemailer';

@Injectable()
export class SmtpReminderMailer extends ReminderMailer {
  private readonly transporter: Transporter;

  constructor(
    @Inject(mailConfig.KEY)
    private readonly config: ConfigType<typeof mailConfig>,
  ) {
    super();

    this.transporter = createTransport({
      host: this.config.host,
      port: this.config.port,
      secure: false,
    });
  }

  async send(email: ReminderEmail): Promise<void> {
    await this.transporter.sendMail({
      from: this.config.from,
      to: email.to,
      subject: email.subject,
      text: email.text,
    });
  }
}
