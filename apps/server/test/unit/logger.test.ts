import { describe, it, expect } from 'vitest';
import { Writable } from 'node:stream';
import pino from 'pino';
import { LOG_REDACT_PATHS } from '../../src/logger';

describe('log redaction', () => {
  it('keeps session tokens out of request and response logs', () => {
    let out = '';
    const stream = new Writable({
      write(chunk, _enc, done) {
        out += chunk.toString();
        done();
      },
    });
    const log = pino({ redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' } }, stream);
    log.info({
      req: { headers: { cookie: 'chorusify_sid=secret-in', 'x-csrf-token': 'csrf-secret' } },
      res: { headers: { 'set-cookie': ['chorusify_sid=secret-out; HttpOnly'] } },
    });
    expect(out).not.toMatch(/secret/);
    expect(out).toContain('[redacted]');
  });
});
