import assert from 'node:assert/strict';
import type { ChildProcess } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import { ADMIN, api, BASE, login, resetDatabase, startApi } from './helpers';

/**
 * Flujos principales contra la API real y PostgreSQL. Los bloques corren en orden y comparten
 * datos (cliente, producto, orden), igual que un usuario usando el sistema.
 */
let server: ChildProcess;
let admin: string;
const ctx: { clientId?: number; productId?: number; oppId?: number; orderId?: number; operadorId?: string; consultaToken?: string; operadorToken?: string } = {};

before(async () => {
  await resetDatabase();
  server = await startApi();
  admin = await login(ADMIN.email, ADMIN.password);
});
after(() => {
  server?.kill();
});

describe('autenticación', () => {
  it('rechaza credenciales inválidas y pedidos sin token', async () => {
    assert.equal((await api('POST', '/auth/login', undefined, { email: ADMIN.email, password: 'mala' })).status, 401);
    assert.equal((await api('POST', '/auth/login', undefined, {})).status, 400);
    assert.equal((await api('GET', '/clients')).status, 401);
    assert.equal((await api('GET', '/clients', 'token-falso')).status, 401);
  });

  it('devuelve el usuario logueado', async () => {
    const r = await api('GET', '/auth/me', admin);
    assert.equal(r.status, 200);
    assert.equal(r.body.email, ADMIN.email);
    assert.equal(r.body.passwordHash, undefined);
  });
});

describe('usuarios y permisos', () => {
  it('el admin crea usuarios; la contraseña no queda en la auditoría', async () => {
    const op = await api('POST', '/users', admin, { email: 'op@test.local', name: 'Operador', role: 'operador', password: 'operador-123', commissionPct: 5, isSeller: true });
    assert.equal(op.status, 201);
    ctx.operadorId = op.body.id;
    const co = await api('POST', '/users', admin, { email: 'co@test.local', name: 'Consulta', role: 'consulta', password: 'consulta-123' });
    assert.equal(co.status, 201);
    const dup = await api('POST', '/users', admin, { email: 'OP@test.local', name: 'Otro', role: 'operador', password: 'operador-123' });
    assert.equal(dup.status, 409);

    const audit = await api('GET', '/audit?rows=10', admin);
    const entry = audit.body.items.find((i: { path: string; status: number }) => i.path === '/users' && i.status === 201);
    assert.equal(entry.payload.password, '***');

    ctx.operadorToken = await login('op@test.local', 'operador-123');
    ctx.consultaToken = await login('co@test.local', 'consulta-123');
  });

  it('el perfil consulta solo puede leer', async () => {
    assert.equal((await api('GET', '/clients', ctx.consultaToken)).status, 200);
    assert.equal((await api('POST', '/clients', ctx.consultaToken, { type: 'empresa', name: 'X' })).status, 403);
  });

  it('solo el admin administra usuarios, configuración y auditoría', async () => {
    assert.equal((await api('POST', '/users', ctx.operadorToken, { email: 'x@test.local', name: 'X', role: 'admin', password: '12345678' })).status, 403);
    assert.equal((await api('GET', '/audit', ctx.operadorToken)).status, 403);
    assert.equal((await api('PUT', '/settings', ctx.operadorToken, {})).status, 403);
  });

  it('un usuario desactivado pierde el acceso aunque su token no haya vencido', async () => {
    const tmp = await api('POST', '/users', admin, { email: 'tmp@test.local', name: 'Temporal', role: 'operador', password: 'temporal-123' });
    const token = await login('tmp@test.local', 'temporal-123');
    assert.equal((await api('GET', '/clients', token)).status, 200);
    const off = await api('PUT', `/users/${tmp.body.id}`, admin, { email: 'tmp@test.local', name: 'Temporal', role: 'operador', active: false });
    assert.equal(off.status, 200);
    assert.equal((await api('GET', '/clients', token)).status, 401);
  });

  it('un cambio de rol rige en el próximo pedido', async () => {
    const tmp = await api('POST', '/users', admin, { email: 'rol@test.local', name: 'Rol', role: 'operador', password: 'rol-12345' });
    const token = await login('rol@test.local', 'rol-12345');
    await api('PUT', `/users/${tmp.body.id}`, admin, { email: 'rol@test.local', name: 'Rol', role: 'consulta' });
    assert.equal((await api('POST', '/clients', token, { type: 'empresa', name: 'X' })).status, 403);
  });
});

describe('validación de ids y filtros', () => {
  it('responde 400 (no 500) ante ids y filtros mal formados', async () => {
    const cases: [string, string, unknown?][] = [
      ['GET', '/areas/abc'],
      ['DELETE', '/machines/abc'],
      ['PUT', '/sectors/abc', { name: 'X' }],
      ['GET', '/areas?sectorId=abc'],
      ['GET', '/machines?type=inexistente'],
      ['PUT', '/users/abc', { email: 'a@b.cd', name: 'X', role: 'operador' }],
      ['GET', '/audit?userId=abc'],
      ['GET', '/tickets?status=zzz'],
      ['GET', '/tickets?orderId=abc'],
      ['GET', '/sessions?from=ayer'],
      ['GET', '/shipments?date=2026-02-31'],
      ['GET', '/invoices?clientId=x'],
      ['GET', '/commissions?userId=x'],
      ['GET', '/requisitions?kind=zzz'],
      ['GET', '/incidents?status=zzz'],
      ['GET', '/planning?sectorId=abc'],
    ];
    for (const [method, path, body] of cases) {
      assert.equal((await api(method, path, admin, body)).status, 400, `${method} ${path}`);
    }
    assert.equal((await api('GET', '/areas/999999', admin)).status, 404);
  });
});

describe('circuito comercial: presupuesto → aprobación → orden', () => {
  it('crea cliente, producto y presupuesto con dos cantidades', async () => {
    const c = await api('POST', '/clients', admin, { type: 'empresa', name: 'Imprenta Test', docType: 'CUIT', docNumber: '30712345678', ivaCondition: 1 });
    assert.equal(c.status, 201);
    ctx.clientId = c.body.id;
    const p = await api('POST', '/products', admin, { name: 'Folleto A4', vatRate: 21 });
    assert.equal(p.status, 201);
    ctx.productId = p.body.id;
    const o = await api('POST', '/opportunities', ctx.operadorToken, {
      clientId: ctx.clientId,
      productId: ctx.productId,
      description: 'Folletos',
      quotes: [{ quantity: 1000, amount: 50000 }, { quantity: 2000, amount: 80000 }],
    });
    assert.equal(o.status, 201);
    ctx.oppId = o.body.id;
    assert.equal(o.body.responsibleId, ctx.operadorId);
  });

  it('valida referencias inexistentes', async () => {
    const r = await api('POST', '/opportunities', admin, { clientId: 999999, productId: ctx.productId });
    assert.equal(r.status, 400);
  });

  it('al aprobar una cantidad genera la orden, omite la otra y calcula la comisión del vendedor', async () => {
    const opp = await api('GET', `/opportunities/${ctx.oppId}`, admin);
    const q2000 = opp.body.quotes.find((q: { quantity: number }) => q.quantity === 2000);
    const sent = await api('POST', `/opportunities/${ctx.oppId}/send`, admin);
    assert.equal(sent.status, 201);
    assert.equal(sent.body.status, 'enviada');

    const ok = await api('POST', `/opportunities/${ctx.oppId}/quotes/${q2000.id}/approve`, admin, { deliveryDate: '2027-01-15' });
    assert.equal(ok.status, 201);
    ctx.orderId = ok.body.id;
    assert.equal(ok.body.amount, '80000.00');
    assert.equal(ok.body.quantity, 2000);

    const after = await api('GET', `/opportunities/${ctx.oppId}`, admin);
    assert.equal(after.body.status, 'aprobada');
    assert.deepEqual(after.body.quotes.map((q: { status: string }) => q.status).sort(), ['aprobado', 'omitido']);
    assert.equal(after.body.order.id, ctx.orderId);

    const com = await api('GET', `/commissions?userId=${ctx.operadorId}`, admin);
    assert.equal(com.body.items.length, 1);
    assert.equal(com.body.items[0].amount, '4000.00');
  });

  it('un presupuesto aprobado ya no admite cambios ni una segunda aprobación', async () => {
    const opp = await api('GET', `/opportunities/${ctx.oppId}`, admin);
    const q = opp.body.quotes[0];
    assert.equal((await api('POST', `/opportunities/${ctx.oppId}/quotes/${q.id}/approve`, admin, {})).status, 409);
    assert.equal((await api('POST', `/opportunities/${ctx.oppId}/cancel`, admin)).status, 409);
  });

  it('una orden solo se entrega si está terminada y se anula con motivo', async () => {
    assert.equal((await api('PATCH', `/orders/${ctx.orderId}/status`, admin, { status: 'entregado' })).status, 409);
    assert.equal((await api('PATCH', `/orders/${ctx.orderId}/status`, admin, { status: 'anulado' })).status, 400);
  });
});

describe('página pública de cotización', () => {
  it('el token del enlace no queda en la auditoría', async () => {
    const o = await api('POST', '/opportunities', admin, { clientId: ctx.clientId, productId: ctx.productId, quotes: [{ quantity: 500, amount: 30000 }] });
    const mail = await api('POST', `/opportunities/${o.body.id}/email`, admin, { recipients: ['cliente@test.local'], subject: 'Cotización', message: 'Hola' });
    assert.equal(mail.status, 201);
    const token = String(mail.body.link).split('/').pop()!;
    assert.equal((await api('GET', `/public/quotes/${token}`)).status, 200);
    assert.equal((await api('POST', `/public/quotes/${token}/respond`, undefined, { action: 'consultar', comment: '¿Plazo?' })).status, 201);
    const audit = await api('GET', '/audit?rows=50', admin);
    const paths: string[] = audit.body.items.map((i: { path: string }) => i.path);
    assert.ok(paths.includes('/public/quotes/***/respond'));
    assert.ok(!paths.some((p) => p.includes(token)));
  });
});

describe('stock', () => {
  it('dos egresos simultáneos no dejan el depósito en negativo', async () => {
    const w = await api('POST', '/warehouses', admin, { name: 'Central' });
    assert.equal(w.status, 201);
    const it = await api('POST', '/items', admin, { kind: 'material', name: 'Papel obra 80g', unit: 'hoja' });
    assert.equal(it.status, 201);
    const rec = await api('POST', '/stock/receipts', admin, { itemId: it.body.id, warehouseId: w.body.id, quantity: 10 });
    assert.equal(rec.status, 201);

    const out = { itemId: it.body.id, warehouseId: w.body.id, type: 'egreso', quantity: 7 };
    const results = await Promise.all([api('POST', '/stock/movements', admin, out), api('POST', '/stock/movements', admin, out), api('POST', '/stock/movements', admin, out)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);

    const detail = await api('GET', `/items/${it.body.id}`, admin);
    assert.equal(Number(detail.body.byWarehouse[0].qty), 3);
  });

  it('rechaza egresos de artículos inexistentes', async () => {
    const r = await api('POST', '/stock/movements', admin, { itemId: 999999, warehouseId: 1, type: 'egreso', quantity: 1 });
    assert.equal(r.status, 400);
  });
});

describe('facturación', () => {
  let invoiceId: number;

  it('dos pedidos simultáneos no facturan dos veces la misma orden', async () => {
    const body = { orderIds: [ctx.orderId] };
    const results = await Promise.all([api('POST', '/invoices', admin, body), api('POST', '/invoices', admin, body)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const created = results.find((r) => r.status === 201)!;
    invoiceId = created.body.id;
    // Emisor RI (configuración por defecto) a cliente RI: Factura A con IVA 21 %
    assert.equal(created.body.letter, 'A');
    assert.equal(created.body.net, '80000.00');
    assert.equal(created.body.vat, '16800.00');
    assert.equal(created.body.total, '96800.00');
  });

  it('sin certificado de ARCA no autoriza y la factura sigue en borrador', async () => {
    const r = await api('POST', `/invoices/${invoiceId}/authorize`, admin);
    assert.equal(r.status, 503);
    assert.equal((await api('GET', `/invoices/${invoiceId}`, admin)).body.status, 'borrador');
  });

  it('anular libera la orden para volver a facturarla', async () => {
    const r = await api('POST', `/invoices/${invoiceId}/cancel`, admin);
    assert.equal(r.status, 201);
    assert.equal(r.body.status, 'anulada');
    assert.equal((await api('POST', '/invoices', admin, { orderIds: [ctx.orderId] })).status, 201);
  });
});

describe('documentación', () => {
  it('publica Swagger con los endpoints', async () => {
    const r = await fetch(`${BASE}/docs-json`);
    const doc = (await r.json()) as { paths: Record<string, unknown> };
    assert.ok(doc.paths['/api/opportunities']);
    assert.ok(Object.keys(doc.paths).length > 90);
  });
});

describe('límite de intentos', () => {
  it('bloquea el login tras 10 intentos por minuto', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await api('POST', '/auth/login', undefined, { email: 'nadie@test.local', password: 'x' })).status);
    assert.ok(codes.includes(429), `códigos: ${codes.join(',')}`);
  });
});

