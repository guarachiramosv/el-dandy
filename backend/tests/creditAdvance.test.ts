import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditAdvance } from '../src/services/creditAdvance';

test('credito sin adelanto', () => {
  assert.deepEqual(creditAdvance(100), { montoPagado: 0, saldo: 100, estado: 'PENDIENTE' });
});
test('adelanto parcial en efectivo y saldo en centavos', () => {
  assert.deepEqual(creditAdvance(100, 30), { montoPagado: 30, saldo: 70, estado: 'PARCIAL' });
  assert.equal(creditAdvance(10.1, 8.99).saldo, 1.11);
});
test('rechaza adelantos invalidos o sin saldo restante', () => {
  for (const amount of [-1, NaN, 0.001, 100, 110]) assert.throws(() => creditAdvance(100, amount));
});
