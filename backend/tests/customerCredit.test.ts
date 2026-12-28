import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../src/lib/prisma';
import { CustomerService } from '../src/services/customer.service';

test('seller installment and administrator settlement preserve both receipts and reject stale balances', async () => {
  const original = prisma.$transaction;
  const account = { saldo: 400.30, montoPagado: 0, estado: 'PENDIENTE', sucursalId: 'central' };
  const receipts: string[] = [];
  const empty = { findMany: async () => [] };
  const tx = {
    venta: empty, gastoCaja: empty,
    cierreCaja: { ...empty, findFirst: async () => null },
    pagoCredito: { ...empty, create: async ({ data }: any) => receipts.push(data.usuarioId) },
    cuentaCobrar: {
      findUnique: async () => ({ ...account }),
      findUniqueOrThrow: async () => ({ ...account }),
      updateMany: async ({ where, data }: any) => {
        if (where.saldo !== account.saldo) return { count: 0 };
        Object.assign(account, data);
        return { count: 1 };
      },
    },
  };
  const service = new CustomerService();
  const pay = (usuarioId: string, monto: number) =>
    service.addPayment('credit', { usuarioId, monto, metodoPago: 'EFECTIVO' });
  try {
    prisma.$transaction = (async (run: any) => run(tx)) as typeof original;
    const attempts = await Promise.allSettled([pay('seller', 100.10), pay('admin', 400.30)]);
    assert.deepEqual(attempts.map(a => a.status), ['fulfilled', 'rejected']);
    assert.equal(account.saldo, 300.20);
    assert.equal(account.estado, 'PARCIAL');
    await assert.rejects(pay('admin', 300.21), /excede/);
    await pay('admin', 300.20);
    assert.equal(account.saldo, 0);
    assert.equal(account.montoPagado, 400.30);
    assert.equal(account.estado, 'PAGADA');
    assert.deepEqual(receipts, ['seller', 'admin']);
  } finally {
    prisma.$transaction = original;
  }
});
