import { registerAs } from '@nestjs/config';

export interface RedisConfig {
  host: string;
  port: number;
}

export const loadRedisConfig = (
  env: Record<string, string | undefined>,
): RedisConfig => {
  const host = env.REDIS_HOST;
  const port = env.REDIS_PORT;

  const portNumber = Number(port);

  if (host === undefined) throw new Error('REDIS_HOST is not set');
  if (host === '') throw new Error('REDIS_HOST is empty');
  if (port === undefined) throw new Error('REDIS_PORT is not set');
  if (!(Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535))
    throw new Error('REDIS_PORT must be an integer between 1 and 65535');

  return { host, port: portNumber };
};

export const redisConfig = registerAs('redis', (): RedisConfig =>
  loadRedisConfig(process.env),
);
