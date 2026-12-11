import { loadMailConfig } from './mail.config.js';

const VALID_ENV = {
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  MAIL_FROM: 'Zyncro Collections <collections@zyncro.local>',
};

describe('loadMailConfig(env), solved rung by rung from top to bottom', () => {
  describe('rung 1: reads SMTP_HOST, SMTP_PORT and MAIL_FROM and returns { host, port, from } with the port as a number', () => {
    it('returns the host, the port and the sender when all three are valid', () => {
      expect(loadMailConfig(VALID_ENV)).toEqual({
        host: '127.0.0.1',
        port: 1025,
        from: 'Zyncro Collections <collections@zyncro.local>',
      });
    });
  });

  describe('rung 2: throws when SMTP_HOST is missing or empty', () => {
    it('rejects a missing SMTP_HOST', () => {
      expect(() =>
        loadMailConfig({ ...VALID_ENV, SMTP_HOST: undefined }),
      ).toThrow('SMTP_HOST is not set');
    });

    it('rejects an empty SMTP_HOST', () => {
      expect(() => loadMailConfig({ ...VALID_ENV, SMTP_HOST: '' })).toThrow(
        'SMTP_HOST is empty',
      );
    });
  });

  describe('rung 3: throws when SMTP_PORT is missing or not an integer between 1 and 65535', () => {
    it('rejects a missing SMTP_PORT', () => {
      expect(() =>
        loadMailConfig({ ...VALID_ENV, SMTP_PORT: undefined }),
      ).toThrow('SMTP_PORT is not set');
    });

    it.each(['', 'abc', '0', '-1', '25.5', '65536', '1025x'])(
      'rejects SMTP_PORT=%j',
      (port) => {
        expect(() => loadMailConfig({ ...VALID_ENV, SMTP_PORT: port })).toThrow(
          'SMTP_PORT must be an integer between 1 and 65535',
        );
      },
    );
  });

  describe('rung 4: throws when MAIL_FROM is missing or empty', () => {
    it('rejects a missing MAIL_FROM', () => {
      expect(() =>
        loadMailConfig({ ...VALID_ENV, MAIL_FROM: undefined }),
      ).toThrow('MAIL_FROM is not set');
    });

    it('rejects an empty MAIL_FROM', () => {
      expect(() => loadMailConfig({ ...VALID_ENV, MAIL_FROM: '' })).toThrow(
        'MAIL_FROM is empty',
      );
    });
  });
});
