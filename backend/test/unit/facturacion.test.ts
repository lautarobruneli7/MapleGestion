import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { arcaAmounts, voucherFor } from '../../src/expedicion/invoice-rules';

describe('facturación: tipo de comprobante', () => {
  it('RI a RI es Factura A', () => assert.deepEqual(voucherFor('RI', 1), { voucherType: 1, letter: 'A' }));
  it('RI a consumidor final u otros es Factura B', () => {
    assert.deepEqual(voucherFor('RI', 5), { voucherType: 6, letter: 'B' });
    assert.deepEqual(voucherFor('RI', null), { voucherType: 6, letter: 'B' });
  });
  it('monotributista emite Factura C a cualquiera', () => assert.deepEqual(voucherFor('MONO', 1), { voucherType: 11, letter: 'C' }));
});

describe('facturación: importes para ARCA', () => {
  it('agrupa el IVA por alícuota y separa lo exento', () => {
    const r = arcaAmounts(1, 0, [
      { net: '1000.00', vatRate: '21' },
      { net: '500.00', vatRate: '21' },
      { net: '200.00', vatRate: '10.5' },
      { net: '300.00', vatRate: '0' },
    ]);
    assert.deepEqual(r.vat, [
      { id: 5, base: 1500, amount: 315 },
      { id: 4, base: 200, amount: 21 },
    ]);
    assert.equal(r.exempt, 300);
    assert.equal(r.net, 1700);
    assert.equal(r.total, 2336);
  });

  it('en Factura C no discrimina IVA: el neto es el total', () => {
    const r = arcaAmounts(11, '1210.00', [{ net: '1210.00', vatRate: '0' }]);
    assert.deepEqual(r.vat, []);
    assert.equal(r.net, 1210);
    assert.equal(r.total, 1210);
  });

  it('rechaza alícuotas que ARCA no admite', () => {
    assert.throws(() => arcaAmounts(1, 0, [{ net: 100, vatRate: 19 }]), /no soportada/);
  });
});
