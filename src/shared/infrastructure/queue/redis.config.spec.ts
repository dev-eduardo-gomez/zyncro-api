import { loadRedisConfig } from './redis.config.js';

describe('loadRedisConfig(env), solved rung by rung from top to bottom', () => {
  describe('rung 1: reads REDIS_HOST and REDIS_PORT and returns { host, port } with the port as a number', () => {
    it('returns the host and the port when both are valid', () => {
      expect(
        loadRedisConfig({ REDIS_HOST: '127.0.0.1', REDIS_PORT: '6379' }),
      ).toEqual({ host: '127.0.0.1', port: 6379 });
    });
  });

  describe('rung 2: throws when REDIS_HOST is missing or empty', () => {
    it('rejects a missing REDIS_HOST', () => {
      expect(() => loadRedisConfig({ REDIS_PORT: '6379' })).toThrow(
        'REDIS_HOST is not set',
      );
    });

    it('rejects an empty REDIS_HOST', () => {
      expect(() =>
        loadRedisConfig({ REDIS_HOST: '', REDIS_PORT: '6379' }),
      ).toThrow('REDIS_HOST is empty');
    });
  });

  describe('rung 3: throws when REDIS_PORT is missing', () => {
    it('rejects a missing REDIS_PORT', () => {
      expect(() => loadRedisConfig({ REDIS_HOST: '127.0.0.1' })).toThrow(
        'REDIS_PORT is not set',
      );
    });
  });

  describe('rung 4: throws when REDIS_PORT is not an integer between 1 and 65535', () => {
    it.each(['', 'abc', '0', '-1', '63.5', '65536', '6379x'])(
      'rejects REDIS_PORT=%j',
      (port) => {
        expect(() =>
          loadRedisConfig({ REDIS_HOST: '127.0.0.1', REDIS_PORT: port }),
        ).toThrow('REDIS_PORT must be an integer between 1 and 65535');
      },
    );

    it.each([
      ['1', 1],
      ['65535', 65535],
    ])('accepts REDIS_PORT=%j, which is on the boundary', (port, expected) => {
      expect(
        loadRedisConfig({ REDIS_HOST: 'redis', REDIS_PORT: port }).port,
      ).toBe(expected);
    });
  });
});
