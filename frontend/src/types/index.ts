export interface Category {
  id: string;
  nombre: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Sucursal {
  id: string;
  nombre: string;
  whatsapp?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  codigo: string;
  codigoRepuesto?: string | null;
  descripcion: string;
  descripcionDetallada?: string | null;
  marca: string;
  condicion: string;
  unidadVenta?: 'UNIDAD' | 'METRO';
  stock: number;
  stockMinimo?: number;
  ubicacion?: string | null;
  activo?: boolean;
  estado?: 'ACTIVO' | 'INACTIVO' | 'DESCONTINUADO';
  precioCompra: number;
  precioCompraReales?: number;
  tipoCambioCompra?: number;
  precioVenta: number;
  imagen?: string;
  imagenes?: ProductImage[];
  proveedorId?: string | null;
  proveedor?: Provider | null;
  categoriaId: string;
  categoria?: Category;
  sucursalId: string;
  sucursal?: Sucursal;
  stockSucursales?: ProductBranchStock[];
  movimientos?: StockMovement[];
  createdAt: string;
  updatedAt?: string;
}

export interface ProductBranchStock {
  id: string;
  productoId: string;
  sucursalId: string;
  sucursal?: Sucursal;
  stock: number;
  ubicacion?: string | null;
  activo?: boolean;
  estado?: 'ACTIVO' | 'INACTIVO' | 'DESCONTINUADO';
  createdAt?: string;
}

export interface ProductDeletionHistory {
  id: string;
  productoId: string;
  producto?: Pick<Product, 'id' | 'codigo' | 'codigoRepuesto' | 'descripcion' | 'marca' | 'ubicacion'>;
  sucursalId?: string | null;
  sucursal?: Pick<Sucursal, 'id' | 'nombre'> | null;
  usuarioId?: string | null;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'> | null;
  motivo: string;
  stockAnterior: number;
  estadoAnterior: 'ACTIVO' | 'INACTIVO' | 'DESCONTINUADO';
  createdAt: string;
}

export interface ProductImage {
  id: string;
  url: string;
  publicId?: string | null;
  orden: number;
  productoId?: string;
  createdAt?: string;
}

export interface Provider {
  id: string;
  nombre: string;
  contacto?: string | null;
  telefono?: string | null;
  email?: string | null;
  pais?: string | null;
  direccion?: string | null;
  notas?: string | null;
  deudaPendiente: number;
  activo: boolean;
  createdAt: string;
  compras?: Purchase[];
}

export interface Purchase {
  id: string;
  proveedorId: string;
  proveedor?: Provider;
  sucursalId: string;
  sucursal?: Sucursal;
  usuarioId: string;
  subtotal: number;
  total: number;
  totalReales?: number;
  tipoCambio?: number;
  estado: 'BORRADOR' | 'RECIBIDA' | 'ANULADA';
  estadoPago?: 'PENDIENTE' | 'PARCIAL' | 'PAGADA';
  montoPagado?: number;
  saldoPendiente?: number;
  metodoPago?: PaymentMethod | null;
  fechaVencimiento?: string | null;
  comprobante?: string | null;
  origen?: 'COMPRA_DIRECTA' | 'COMPRA_INICIAL_PRODUCTO' | 'AGREGAR_STOCK' | 'MIGRACION_HISTORICA';
  pagos?: PurchasePayment[];
  notas?: string | null;
  detalles?: PurchaseDetail[];
  createdAt: string;
}

export interface PurchasePayment {
  id: string;
  compraId: string;
  monto: number;
  metodoPago?: PaymentMethod | null;
  usuarioId: string;
  notas?: string | null;
  createdAt: string;
}

export interface PurchaseDetail {
  id: string;
  compraId: string;
  productoId: string;
  producto?: Product;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface StockMovement {
  id: string;
  tipoMovimiento: 'VENTA' | 'COMPRA' | 'AJUSTE' | 'TRANSFERENCIA_SALIDA' | 'TRANSFERENCIA_ENTRADA';
  productoId: string;
  producto?: Product;
  sucursalId: string;
  sucursal?: Pick<Sucursal, 'id' | 'nombre'>;
  proveedorId?: string | null;
  proveedor?: Pick<Provider, 'id' | 'nombre'> | null;
  stockAnterior: number;
  stockNuevo: number;
  cantidad: number;
  precioCompraUnitario?: number | null;
  precioCompraUnitarioReales?: number | null;
  tipoCambio?: number | null;
  costoTotal?: number | null;
  costoTotalReales?: number | null;
  estante?: string | null;
  comprobante?: string | null;
  usuarioId?: string | null;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'> | null;
  referenciaId?: string | null;
  referenciaTipo?: string | null;
  notas?: string | null;
  createdAt: string;
}

export interface ProductHistoryChange {
  campo?: string;
  etiqueta?: string;
  anterior?: unknown;
  nuevo?: unknown;
}

export interface ProductHistoryEvent {
  id: string;
  source: 'AUDITORIA' | 'MOVIMIENTO';
  action: string;
  title: string;
  detail?: string | null;
  createdAt: string;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'> | null;
  sucursal?: Pick<Sucursal, 'id' | 'nombre'> | null;
  stockAnterior?: number | null;
  stockNuevo?: number | null;
  cantidad?: number | null;
  estadoAnterior?: string | null;
  estadoNuevo?: string | null;
  changes?: { campos?: ProductHistoryChange[]; [key: string]: unknown } | null;
  reference?: {
    type: string;
    id: string;
    label: string;
    metodoPago?: string | null;
    tipoVenta?: string | null;
    cliente?: string | null;
    proveedor?: string | null;
    comprobante?: string | null;
    origen?: string | null;
    destino?: string | null;
    estadoPago?: string | null;
    cantidad?: number | null;
    precioUnitario?: number | null;
    subtotalLinea?: number | null;
    descuentoVenta?: number | null;
    totalVenta?: number | null;
    fechaNegocio?: string;
    esCorreccionCierre?: boolean;
    motivoCorreccion?: string | null;
    totalCompra?: number | null;
    totalCompraReales?: number | null;
    notas?: string | null;
  } | null;
  purchase?: {
    proveedor?: string | null;
    precioUnitario?: number | null;
    precioUnitarioReales?: number | null;
    tipoCambio?: number | null;
    costoTotal?: number | null;
    costoTotalReales?: number | null;
    comprobante?: string | null;
  } | null;
}

export interface ProductHistory {
  product: Pick<Product, 'id' | 'codigo' | 'descripcion'>;
  total: number;
  items: ProductHistoryEvent[];
}

export interface StockAlert {
  id: string;
  productoId: string;
  producto?: Product;
  tipo: 'STOCK_BAJO' | 'AGOTADO' | 'VENDIDO_STOCK_BAJO' | string;
  mensaje: string;
  leida: boolean;
  vendidosUltimos30Dias?: number;
  createdAt: string;
}

export interface CreditPayment {
  usuario?: Pick<User, 'nombre' | 'role'>;
  id: string;
  cuentaId: string;
  monto: number;
  metodoPago: PaymentMethod;
  usuarioId: string;
  notas?: string | null;
  cuenta?: CreditAccount & {
    cliente?: Customer | null;
    venta?: Sale | null;
  };
  createdAt: string;
}

export interface CashExpense {
  id: string;
  motivo: string;
  monto: number;
  metodoPago: 'EFECTIVO' | 'QR';
  notas?: string | null;
  usuarioId: string;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'>;
  sucursalId: string;
  sucursal?: Sucursal;
  createdAt: string;
}

export interface CreditAccount {
  venta?: Pick<Sale, 'detalles'> & { sucursal?: { nombre: string } };
  id: string;
  clienteId: string;
  ventaId: string;
  sucursalId: string;
  montoTotal: number;
  montoPagado: number;
  saldo: number;
  fechaVencimiento?: string | null;
  estado: 'PENDIENTE' | 'PARCIAL' | 'PAGADA' | 'VENCIDA';
  notas?: string | null;
  pagos?: CreditPayment[];
  createdAt: string;
}

export interface Customer {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  empresa?: string | null;
  ciudad?: string | null;
  nit?: string | null;
  direccion?: string | null;
  notas?: string | null;
  activo: boolean;
  createdAt: string;
  ventas?: Sale[];
  cuentas?: CreditAccount[];
  totalGastado?: number;
  saldoPendiente?: number;
  cantidadCompras?: number;
  clienteFrecuente?: boolean;
  ultimosPedidos?: Sale[];
}

export interface CustomerRegisterInput {
  nombre: string;
  email: string;
  password: string;
  telefono?: string | null;
  ciudad?: string | null;
  nit?: string | null;
  direccion?: string | null;
}

export interface CustomerSession {
  customer: Customer;
  token: string;
}

export type PaymentMethod = 'EFECTIVO' | 'TRANSFERENCIA' | 'QR' | 'TARJETA' | 'MIXTO';

export interface SalePayment {
  id?: string;
  metodoPago: PaymentMethod;
  monto: number;
  createdAt?: string;
}

export interface Sale {
  id: string;
  subtotal: number;
  descuento: number;
  total: number;
  metodoPago: PaymentMethod;
  tipoVenta: 'CONTADO' | 'CREDITO';
  usuarioId?: string;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'>;
  sucursalId?: string;
  sucursal?: Sucursal;
  clienteId?: string | null;
  cliente?: Customer | null;
  cuenta?: CreditAccount | null;
  solicitudAnulacion?: SaleVoidRequest | null;
  pagos?: SalePayment[];
  fechaNegocio?: string;
  esCorreccionCierre?: boolean;
  motivoCorreccion?: string | null;
  cierreCorregidoId?: string | null;
  detalles?: Array<{
    id: string;
    tipoLinea?: 'PRODUCTO' | 'REMACHADO';
    descripcion?: string | null;
    unidadVenta?: string | null;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
    productoId?: string | null;
    producto?: Product | null;
    remachadoTrabajoId?: string | null;
  }>;
  createdAt: string;
}

export interface SaleVoidRequest {
  id: string;
  ventaId: string;
  solicitanteId: string;
  solicitante?: Pick<User, 'id' | 'nombre' | 'email'>;
  administradorId?: string | null;
  administrador?: Pick<User, 'id' | 'nombre' | 'email'> | null;
  motivo: string;
  estado: 'PENDIENTE' | 'APROBADA';
  approvedAt?: string | null;
  createdAt: string;
}

export interface DailySalesSummary {
  fecha: string;
  cerrado: boolean;
  estadoCaja: 'ABIERTA' | 'PENDIENTE' | 'OBSERVADO' | 'APROBADO';
  cierre?: CashClosing | null;
  totals: {
    cantidadVentas: number;
    totalVentas: number;
    totalEfectivo: number;
    totalTransferencia: number;
    totalQr: number;
    totalTarjeta: number;
    totalCredito: number;
  };
  cobrosCredito: {
    totals: {
      totalCobrosCredito: number;
      totalEfectivo: number;
      totalTransferencia: number;
      totalQr: number;
      totalTarjeta: number;
    };
    items: CreditPayment[];
  };
  gastos: {
    totals: {
      totalGastos: number;
      totalEfectivo: number;
      totalQr: number;
    };
    items: CashExpense[];
  };
  netos: {
    totalEfectivo: number;
    totalQr: number;
    totalDisponible: number;
  };
  ventas: Sale[];
}

export interface CashClosing {
  id: string;
  fecha: string;
  usuarioId: string;
  sucursalId: string;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'>;
  sucursal?: Sucursal;
  cantidadVentas: number;
  totalVentas: number;
  totalEfectivo: number;
  totalTransferencia: number;
  totalQr: number;
  totalTarjeta: number;
  totalCredito: number;
  totalCobrosCredito: number;
  cobroCreditoEfectivo: number;
  cobroCreditoTransferencia: number;
  cobroCreditoQr: number;
  cobroCreditoTarjeta: number;
  gastoEfectivo: number;
  gastoQr: number;
  totalGastos: number;
  netoEfectivo: number;
  netoQr: number;
  montoDeclarado: number;
  diferencia: number;
  notas?: string | null;
  estado: 'PENDIENTE' | 'OBSERVADO' | 'APROBADO';
  administradorId?: string | null;
  administrador?: Pick<User, 'id' | 'nombre' | 'email'> | null;
  motivoObservacion?: string | null;
  notaAdministrador?: string | null;
  depositadoBanco?: boolean;
  montoDepositado?: number | null;
  fechaDeposito?: string | null;
  referenciaDeposito?: string | null;
  enviadoAt?: string;
  revisadoAt?: string | null;
  version?: number;
  historial?: CashClosingHistory[];
  createdAt: string;
}

export interface CashClosingHistory {
  id: string;
  accion: 'ENVIADO' | 'OBSERVADO' | 'REENVIADO' | 'APROBADO';
  comentario?: string | null;
  montoDeclarado: number;
  efectivoEsperado: number;
  diferencia: number;
  version: number;
  actor?: Pick<User, 'id' | 'nombre'>;
  createdAt: string;
}

export interface PendingCashClosing {
  fecha: string;
  cantidadVentas: number;
  totalVentas: number;
  totalGastos: number;
  cierreId?: string;
  estado: 'SIN_ENVIAR' | 'PENDIENTE' | 'OBSERVADO' | 'APROBADO';
  diferencia?: number;
  motivoObservacion?: string | null;
  version?: number;
}

export interface PaginatedProducts {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface User {
  id: string;
  nombre: string;
  email: string;
  role: 'ADMIN' | 'SELLER';
  activo: boolean;
  sucursalId: string;
  sucursal?: Sucursal;
  createdAt: string;
  updatedAt?: string;
}

export interface SaleItemInput {
  productoId: string;
  cantidad: number;
  descuentoItem?: number;
}

export interface SaleInput {
  adelantoEfectivo?: number;
  usuarioId: string;
  sucursalId: string;
  clienteId?: string | null;
  metodoPago: PaymentMethod;
  tipoVenta: 'CONTADO' | 'CREDITO';
  descuento: number;
  fechaVencimiento?: string | null;
  fechaNegocio?: string | null;
  cierreCorregidoId?: string | null;
  motivoCorreccion?: string | null;
  pagos?: Array<Pick<SalePayment, 'metodoPago' | 'monto'>>;
  items: SaleItemInput[];
}

export interface RemachadoMedida {
  ultimaVenta?: string;
  ultimoIngreso?: string;
  id: string;
  medida: string;
  descripcion?: string | null;
  stockJuegos: number;
  stockMinimoJuegos: number;
  precioJuego: number;
  precioMedioJuego: number;
  remachesPorJuego: number;
  remachesPorMedioJuego: number;
  activo: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface RemachadoRemache {
  ultimaVenta?: string;
  ultimoIngreso?: string;
  id: string;
  codigo: string;
  nombre: string;
  medida?: string | null;
  stock: number;
  stockMinimo: number;
  activo: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface RemachadoTrabajo {
  id: string;
  medidaId: string;
  medida?: RemachadoMedida;
  remacheId?: string | null;
  remache?: RemachadoRemache | null;
  usuarioId: string;
  usuario?: Pick<User, 'id' | 'nombre' | 'email'>;
  sucursalId: string;
  sucursal?: Sucursal;
  ventaId?: string | null;
  venta?: Sale | null;
  tipoTrabajo: 'JUEGO' | 'MEDIO_JUEGO';
  cantidadJuegos: number;
  cantidadBalatas: number;
  cantidadRemaches: number;
  resorteProductoId?: string | null;
  resorteProducto?: Product | null;
  cantidadResortes: number;
  gomaProductoId?: string | null;
  gomaProducto?: Product | null;
  cantidadGomas: number;
  seguroProductoId?: string | null;
  seguroProducto?: Product | null;
  cantidadSeguros: number;
  precioUnitario: number;
  total: number;
  notas?: string | null;
  createdAt: string;
}

export interface RemachadoMovimiento {
  id: string;
  tipo: 'INGRESO' | 'AJUSTE' | 'TRABAJO' | 'VENTA';
  medidaId?: string | null;
  medida?: RemachadoMedida | null;
  remacheId?: string | null;
  remache?: RemachadoRemache | null;
  trabajoId?: string | null;
  trabajo?: RemachadoTrabajo | null;
  usuarioId?: string | null;
  usuario?: Pick<User, 'id' | 'nombre'> | null;
  stockAnterior: number;
  stockNuevo: number;
  cantidad: number;
  notas?: string | null;
  createdAt: string;
}
