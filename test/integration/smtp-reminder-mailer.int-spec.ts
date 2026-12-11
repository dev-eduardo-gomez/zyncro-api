import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { loadMailConfig } from '../../src/collections/infrastructure/mail/mail.config.js';
import { SmtpReminderMailer } from '../../src/collections/infrastructure/mail/smtp-reminder-mailer.js';
import type { ReminderEmail } from '../../src/collections/domain/models/reminder-delivery.js';

if (existsSync('.env')) process.loadEnvFile();

const MAILPIT_API = `http://127.0.0.1:${process.env.MAILPIT_UI_PORT ?? '8025'}/api/v1`;
const SENDER = 'Zyncro Collections <collections@zyncro.local>';

interface MailpitAddress {
  Name: string;
  Address: string;
}

interface MailpitMessage {
  From: MailpitAddress;
  To: MailpitAddress[];
  Subject: string;
  Text: string;
}

const searchQueryFor = (address: string) =>
  `query=${encodeURIComponent(`to:"${address}"`)}`;

const messagesTo = async (address: string): Promise<MailpitMessage[]> => {
  const search = await fetch(
    `${MAILPIT_API}/search?${searchQueryFor(address)}`,
  );
  const { messages } = (await search.json()) as { messages: { ID: string }[] };
  return Promise.all(
    messages.map(async ({ ID }) => {
      const message = await fetch(`${MAILPIT_API}/message/${ID}`);
      return (await message.json()) as MailpitMessage;
    }),
  );
};

describe('SmtpReminderMailer, solved rung by rung from top to bottom', () => {
  const config = loadMailConfig({ ...process.env, MAIL_FROM: SENDER });
  const runTag = `reminder-int-${Date.now()}`;
  const recipients: string[] = [];
  let sequence = 0;

  const reminderEmail = (): ReminderEmail => {
    sequence += 1;
    const to = `${runTag}-${sequence}@example.test`;
    recipients.push(to);
    return {
      to,
      subject: `Invoice #${sequence} is due in 2 days`,
      text: `Hello Acme, invoice #${sequence} is due on 2026-12-12 with a balance of 1160.00 MXN`,
    };
  };

  beforeAll(async () => {
    const info = await fetch(`${MAILPIT_API}/info`).catch(() => null);
    if (info === null || !info.ok)
      throw new Error(
        `Mailpit is not reachable at ${MAILPIT_API}; run "docker compose up -d mailpit"`,
      );
  });

  afterAll(async () => {
    await Promise.all(
      recipients.map((address) =>
        fetch(`${MAILPIT_API}/search?${searchQueryFor(address)}`, {
          method: 'DELETE',
        }),
      ),
    );
  });

  describe('rung 1: send() delivers an email to the SMTP server with the recipient, subject and text of the reminder', () => {
    it('leaves exactly one message in Mailpit for the recipient', async () => {
      const email = reminderEmail();

      await new SmtpReminderMailer(config).send(email);

      const messages = await messagesTo(email.to);
      expect(messages).toHaveLength(1);
      expect(messages[0].To.map((to) => to.Address)).toEqual([email.to]);
      expect(messages[0].Subject).toBe(email.subject);
      expect(messages[0].Text.trim()).toBe(email.text);
    });
  });

  describe('rung 2: the sender is MAIL_FROM, with its display name', () => {
    it('sends the message from the configured sender', async () => {
      const email = reminderEmail();

      await new SmtpReminderMailer(config).send(email);

      const [message] = await messagesTo(email.to);
      expect(message.From).toEqual({
        Name: 'Zyncro Collections',
        Address: 'collections@zyncro.local',
      });
    });
  });

  describe('rung 3: a failed delivery does not swallow the error, so the queue retries it (R5)', () => {
    it('rejects when the SMTP server refuses the connection', async () => {
      const email = reminderEmail();
      const unreachable = new SmtpReminderMailer({ ...config, port: 1 });

      await expect(unreachable.send(email)).rejects.toThrow();
      expect(await messagesTo(email.to)).toHaveLength(0);
    }, 15_000);
  });
});
