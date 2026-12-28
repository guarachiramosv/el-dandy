import { assertPreviousCashClosed } from './cashClosingPolicy.service';
import bcrypt from 'bcryptjs';
import { CashClosingStatus, DebtStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

type CustomerInput = {
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  empresa?: string | null;
  ciudad?: string | null;
  nit?: string | null;
  direccion?: string | null;
  notas?: string | null;
  activo?: boolean;
};

type CustomerRegisterInput = {
  nombre: string;
  email: string;
  password: string;
  telefono?: string | null;
  ciudad?: string | null;
  nit?: string | null;
  direccion?: string | null;
};

const SALT_ROUNDS = 10;
const BOLIVIA_UTC_OFFSET_HOURS = 4;

function getBusinessDay(dateValue?: string | null) {
  const base = dateValue ? new Date(dateValue) : new Date();
  if (Number.isNaN(base.getTime())) {
    throw Object.assign(new Error('Fecha invalida'), { status: 400 });
  }

  const boliviaTime = new Date(base.getTime() - BOLIVIA_UTC_OFFSET_HOURS * 60 * 60 * 1000);
  const year = boliviaTime.getUTCFullYear();
  const month = boliviaTime.getUTCMonth();
  const day = boliviaTime.getUTCDate();
  const start = new Date(Date.UTC(year, month, day, BOLIVIA_UTC_OFFSET_HOURS, 0, 0, 0));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const label = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { start, end, label };
}

export class CustomerService {
  private async refreshOverdueAccounts() {
    await prisma.cuentaCobrar.updateMany({
      where: {
        saldo: { gt: 0 },
        fechaVencimiento: { lt: new Date() },
        estado: { in: [DebtStatus.PENDIENTE, DebtStatus.PARCIAL] },
      },
      data: { estado: DebtStatus.VENCIDA },
    });
  }

  private readonly creditDetails = {
    pagos: {
      orderBy: { createdAt: 'asc' },
      include: { usuario: { select: { nombre: true, role: true } } },
    },
    venta: { select: {
      sucursal: { select: { nombre: true } },
      detalles: { select: {
        id: true, cantidad: true, descripcion: true, subtotal: true,
        producto: { select: { descripcion: true } },
      } },
    } },
  } satisfies Prisma.CuentaCobrarInclude;

  private includeSummary = {
    ventas: {
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        detalles: { include: { producto: true } },
      },
    },
    cuentas: {
      orderBy: { createdAt: 'desc' },
      include: { pagos: true },
    },
  } satisfies Prisma.ClienteInclude;

  async getAll(params: { search?: string; activo?: boolean; conDeuda?: boolean }) {
    await this.refreshOverdueAccounts();
    const where: Prisma.ClienteWhereInput = {};
    if (params.conDeuda) where.cuentas = { some: { saldo: { gt: 0 } } };
    if (params.activo !== undefined) where.activo = params.activo;
    if (params.search) {
      where.OR = [
        { nombre: { contains: params.search, mode: 'insensitive' } },
        { telefono: { contains: params.search, mode: 'insensitive' } },
        { email: { contains: params.search, mode: 'insensitive' } },
        { empresa: { contains: params.search, mode: 'insensitive' } },
        { ciudad: { contains: params.search, mode: 'insensitive' } },
        { nit: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    const clientes = await prisma.cliente.findMany({
      where,
      include: this.includeSummary,
      orderBy: { createdAt: 'desc' },
    });

    return clientes.map((cliente) => this.toSummary(cliente));
  }

  async getById(id: string) {
    await this.refreshOverdueAccounts();
    const cliente = await prisma.cliente.findUnique({
      where: { id },
      include: {
        ventas: {
          orderBy: { createdAt: 'desc' },
          include: {
            usuario: { select: { id: true, nombre: true } },
            sucursal: true,
            detalles: { include: { producto: true } },
            cuenta: { include: { pagos: true } },
          },
        },
        cuentas: {
          orderBy: { createdAt: 'desc' },
          include: this.creditDetails,
        },
      },
    });
    return cliente ? this.toSummary(cliente) : null;
  }

  async create(data: CustomerInput) {
    return prisma.cliente.create({
      data: this.clean(data),
      include: this.includeSummary,
    }).then((cliente) => this.toSummary(cliente));
  }

  async register(data: CustomerRegisterInput) {
    const email = data.email.trim().toLowerCase();
    const existing = await prisma.cliente.findUnique({ where: { email } });
    if (existing) {
      throw Object.assign(new Error('Ya existe un cliente registrado con ese email'), { status: 409 });
    }

    const password = await bcrypt.hash(data.password, SALT_ROUNDS);
    return prisma.cliente.create({
      data: this.clean({
        nombre: data.nombre.trim(),
        email,
        password,
        telefono: data.telefono,
        ciudad: data.ciudad,
        nit: data.nit,
        direccion: data.direccion,
        activo: true,
      }),
      include: this.includeSummary,
    }).then((cliente) => this.toSummary(cliente));
  }

  async verifyLogin(email: string, password: string) {
    const cliente = await prisma.cliente.findUnique({
      where: { email },
      select: {
        id: true,
        nombre: true,
        telefono: true,
        email: true,
        password: true,
        empresa: true,
        ciudad: true,
        nit: true,
        direccion: true,
        notas: true,
        activo: true,
        createdAt: true,
      },
    });
    if (!cliente || !cliente.activo || !cliente.password) return null;
    const valid = await bcrypt.compare(password, cliente.password);
    return valid ? this.toSummary(cliente) : null;
  }

  async getPurchaseHistory(clienteId: string) {
    return prisma.venta.findMany({
      where: { clienteId },
      include: {
        sucursal: { select: { id: true, nombre: true } },
        cuenta: { include: { pagos: true } },
        detalles: {
          include: {
            producto: {
              select: {
                id: true,
                codigo: true,
                descripcion: true,
                marca: true,
                condicion: true,
                imagen: true,
                precioVenta: true,
                categoria: { select: { id: true, nombre: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(id: string, data: Partial<CustomerInput>) {
    return prisma.cliente.update({
      where: { id },
      data: this.clean(data),
      include: this.includeSummary,
    }).then((cliente) => this.toSummary(cliente));
  }

  async delete(id: string) {
    return prisma.$transaction(async tx => {
      const customer = await tx.cliente.findUniqueOrThrow({
        where: { id },
        select: { _count: { select: { ventas: true, cuentas: true } },
          cuentas: { where: { saldo: { gt: 0 } }, take: 1, select: { id: true } } },
      });
      if (customer.cuentas.length) {
        throw Object.assign(new Error('El cliente tiene saldo pendiente.'), { status: 409 });
      }
      if (customer._count.ventas || customer._count.cuentas) {
        return tx.cliente.update({ where: { id }, data: { activo: false } });
      }
      return tx.cliente.delete({ where: { id } });
    }, { isolationLevel: 'Serializable' });
  }

  async addPayment(cuentaId: string, data: { monto: number; metodoPago: any; usuarioId: string; notas?: string | null }) {
    return prisma.$transaction(async (tx) => {
      const cuenta = await tx.cuentaCobrar.findUnique({ where: { id: cuentaId } });
      if (!cuenta) throw Object.assign(new Error('Cuenta por cobrar no encontrada'), { status: 404 });
      const businessDay = getBusinessDay();
      await assertPreviousCashClosed(tx, data.usuarioId, cuenta.sucursalId);
      const [cierre, previousObserved] = await Promise.all([
        tx.cierreCaja.findFirst({
          where: {
            fecha: businessDay.start,
            usuarioId: data.usuarioId,
            sucursalId: cuenta.sucursalId,
          },
        }),
        tx.cierreCaja.findFirst({
          where: {
            usuarioId: data.usuarioId,
            sucursalId: cuenta.sucursalId,
            fecha: { lt: businessDay.start },
            estado: CashClosingStatus.OBSERVADO,
          },
          select: { id: true },
        }),
      ]);
      if (previousObserved) {
        throw Object.assign(new Error('Tienes un cierre observado pendiente. Corrigelo antes de registrar cobros de hoy.'), { status: 409 });
      }
      if (cierre && cierre.estado !== CashClosingStatus.OBSERVADO) {
        throw Object.assign(new Error('La caja de hoy ya fue cerrada. No se pueden registrar cobros de credito.'), { status: 409 });
      }
      if (data.monto > Math.round(cuenta.saldo * 100) / 100) {
        throw Object.assign(new Error(`El pago excede el saldo pendiente de Bs ${cuenta.saldo}`), { status: 400 });
      }

      const cents = Math.round(data.monto * 100);
      if (!Number.isSafeInteger(cents) || cents / 100 !== data.monto) {
        throw Object.assign(new Error('Usa hasta dos decimales.'), { status: 400 });
      }
      const montoPagado = (Math.round(cuenta.montoPagado * 100) + cents) / 100;
      const saldo = (Math.round(cuenta.saldo * 100) - cents) / 100;
      const estado: DebtStatus = saldo === 0 ? 'PAGADA' : 'PARCIAL';

      const changed = await tx.cuentaCobrar.updateMany({
        where: { id: cuentaId, saldo: cuenta.saldo },
        data: { montoPagado, saldo, estado },
      });
      if (!changed.count) {
        throw Object.assign(new Error('El saldo cambió. Vuelve a abrir el cliente antes de cobrar.'), { status: 409 });
      }

      await tx.pagoCredito.create({
        data: {
          cuentaId,
          monto: data.monto,
          metodoPago: data.metodoPago,
          usuarioId: data.usuarioId,
          fechaNegocio: businessDay.start,
          notas: data.notas,
        },
      });

      return tx.cuentaCobrar.findUniqueOrThrow({
        where: { id: cuentaId },
        include: this.creditDetails,
      });
    });
  }

  private clean<T extends Partial<CustomerInput & { password: string }>>(data: T) {
    return {
      ...data,
      email: data.email === '' ? null : data.email,
    };
  }

  private toSummary(cliente: any) {
    const { password: _password, ...safeCliente } = cliente;
    const ventas = cliente.ventas ?? [];
    const cuentas = cliente.cuentas ?? [];
    const totalGastado = ventas.reduce((sum: number, venta: any) => sum + venta.total, 0);
    const saldoPendiente = cuentas.reduce((sum: number, cuenta: any) => sum + cuenta.saldo, 0);
    return {
      ...safeCliente,
      totalGastado,
      saldoPendiente,
      cantidadCompras: ventas.length,
      clienteFrecuente: ventas.length >= 3 || totalGastado >= 3000,
      ultimosPedidos: ventas.slice(0, 5),
    };
  }
}
