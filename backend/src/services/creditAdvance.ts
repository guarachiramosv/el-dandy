export function creditAdvance(total: number, amount = 0) {
  const cents = Math.round(amount * 100);
  const balance = Math.round(total * 100) - cents;
  if (!Number.isSafeInteger(cents) || amount < 0 || cents / 100 !== amount || balance <= 0) {
    throw Object.assign(new Error('El adelanto debe ser menor al total y tener hasta dos decimales. Si paga todo, usa contado.'), { status: 400 });
  }
  return {
    montoPagado: amount,
    saldo: balance / 100,
    estado: amount > 0 ? 'PARCIAL' as const : 'PENDIENTE' as const,
  };
}
