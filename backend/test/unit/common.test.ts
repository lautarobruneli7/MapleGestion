import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { redact } from '../../src/common/audit.interceptor';
import { queryDate, queryEnum, queryInt, queryUuid } from '../../src/common/query';

describe('filtros de query', () => {
  it('ignora valores ausentes o vacíos', () => {
    assert.equal(queryInt({}, 'id'), undefined);
    assert.equal(queryInt({ id: '' }, 'id'), undefined);
  });
  it('acepta valores válidos', () => {
    assert.equal(queryInt({ id: '12' }, 'id'), 12);
    assert.equal(queryUuid({ u: '0b6e5b2c-6f6e-4c8a-9a51-2c1b7c8c6d10' }, 'u'), '0b6e5b2c-6f6e-4c8a-9a51-2c1b7c8c6d10');
    assert.equal(queryEnum({ s: 'abierto' }, 's', ['abierto', 'cerrado'] as const), 'abierto');
    assert.equal(queryDate({ d: '2026-02-28' }, 'd'), '2026-02-28');
  });
  it('responde 400 ante valores inválidos', () => {
    for (const fn of [
      () => queryInt({ id: 'abc' }, 'id'),
      () => queryInt({ id: '-3' }, 'id'),
      () => queryInt({ id: '1.5' }, 'id'),
      () => queryUuid({ u: 'abc' }, 'u'),
      () => queryEnum({ s: 'otro' }, 's', ['abierto', 'cerrado'] as const),
      () => queryDate({ d: '2026-02-31' }, 'd'),
      () => queryDate({ d: 'ayer' }, 'd'),
    ]) assert.throws(fn, BadRequestException);
  });
});

describe('auditoría', () => {
  it('oculta contraseñas y secretos en cualquier nivel', () => {
    assert.deepEqual(redact({ email: 'a@b.c', password: 'x', nested: { smtpPass: 'y', list: [{ token: 'z', ok: 1 }] } }), {
      email: 'a@b.c',
      password: '***',
      nested: { smtpPass: '***', list: [{ token: '***', ok: 1 }] },
    });
    assert.equal(redact(undefined), null);
    assert.equal(redact('texto'), 'texto');
  });
});
