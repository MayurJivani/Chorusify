import pino from 'pino';
import { env } from './env';

// pino-http logs every request and response header, and a new session or a login answers with
// the raw session token in Set-Cookie.
export const LOG_REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  'req.body.password',
  '*.password',
  '*.passwordHash',
  '*.password_hash',
];

export const logger = pino({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: {
    paths: LOG_REDACT_PATHS,
    censor: '[redacted]',
  },
  transport:
    env.NODE_ENV === 'development'
      ? {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
        }
      : undefined,
});
