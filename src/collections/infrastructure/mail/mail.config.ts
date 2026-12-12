import { registerAs } from '@nestjs/config';

export interface MailConfig {
  host: string;
  port: number;
  from: string;
}

export const loadMailConfig = (
  env: Record<string, string | undefined>,
): MailConfig => {
  const host = env.SMTP_HOST;
  const port = env.SMTP_PORT;
  const from = env.MAIL_FROM;

  const portNumber = Number(port);

  if (host === undefined) throw new Error('SMTP_HOST is not set');
  if (host === '') throw new Error('SMTP_HOST is empty');
  if (port === undefined) throw new Error('SMTP_PORT is not set');
  if (!(Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535))
    throw new Error('SMTP_PORT must be an integer between 1 and 65535');
  if (from === undefined) throw new Error('MAIL_FROM is not set');
  if (from === '') throw new Error('MAIL_FROM is empty');

  return {
    host,
    port: portNumber,
    from,
  };
};

export const mailConfig = registerAs('mail', (): MailConfig =>
  loadMailConfig(process.env),
);
