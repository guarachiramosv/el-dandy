import { requireQuantityForUnit } from './inventory-safety';
import { inventoryTransaction } from '../lib/inventory-transaction';
// src/services/product.service.ts
import { prisma } from '../lib/prisma';
import { Prisma, ProductStatus, PurchaseOrigin } from '@prisma/client';
import { StockService } from './stock.service';
import { ProductAuditService } from './productAudit.service';
import { filterAndSortBySearch, getSearchTerms } from '../utils/fuzzySearch';
import { PurchaseRecordService } from './purchase-record.service';

const stockService = new StockService();
const productAuditService = new ProductAuditService();
const purchaseRecordService = new PurchaseRecordService();
const DEFAULT_PRODUCT_BRAND = 'Sin marca';
const SEARCH_CANDIDATE_LIMIT = 1000;
const DEFAULT_PRODUCT_LIMIT = 50;
const MAX_PRODUCT_LIMIT = 500;
const DEFAULT_CATALOG_LIMIT = 30;
const MAX_CATALOG_LIMIT = 100;

const positiveInt = (value: unknown, fallback: number, max = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), max);
};

const roundCurrency = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const productInclude = {
  categoria: true,
  sucursal: true,
  proveedor: true,
  stockSucursales: {
    include: { sucursal: true },
    orderBy: { createdAt: 'asc' as const },
  },
  imagenes: { orderBy: { orden: 'asc' as const } },
};

const productSaleSelect = {
  imagen: true,
  imagenes: { select: { id: true, url: true, orden: true }, orderBy: { orden: 'asc' as const } },
  id: true,
  codigo: true,
  codigoRepuesto: true,
  descripcion: true,
  descripcionDetallada: true,
  marca: true,
  condicion: true,
  unidadVenta: true,
  stock: true,
  stockMinimo: true,
  ubicacion: true,
  activo: true,
  estado: true,
  precioVenta: true,
  categoriaId: true,
  sucursalId: true,
  createdAt: true,
  categoria: { select: { id: true, nombre: true } },
  sucursal: { select: { id: true, nombre: true } },
  stockSucursales: {
    select: {
      id: true,
      productoId: true,
      sucursalId: true,
      stock: true,
      ubicacion: true,
      activo: true,
      estado: true,
      sucursal: { select: { id: true, nombre: true } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
};

const customerCatalogSelect = {
  id: true,
  codigo: true,
  codigoRepuesto: true,
  descripcion: true,
  descripcionDetallada: true,
  marca: true,
  condicion: true,
  unidadVenta: true,
  stock: true,
  stockMinimo: true,
  ubicacion: true,
  precioVenta: true,
  imagen: true,
  imagenes: { select: { id: true, url: true, orden: true }, orderBy: { orden: 'asc' as const } },
  categoriaId: true,
  sucursalId: true,
  stockSucursales: {
    select: {
      id: true,
      sucursalId: true,
      stock: true,
      ubicacion: true,
      activo: true,
      estado: true,
      sucursal: { select: { id: true, nombre: true, whatsapp: true } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  createdAt: true,
  categoria: { select: { id: true, nombre: true } },
  sucursal: { select: { id: true, nombre: true, whatsapp: true } },
};

const productSearchFields = (product: any) => [
  { value: product.codigo, weight: 2 },
  { value: product.codigoRepuesto, weight: 1.9 },
  { value: product.descripcion, weight: 1.5 },
  { value: product.descripcionDetallada, weight: 0.8 },
  { value: product.ubicacion, weight: 1.25 },
  { value: product.marca, weight: 1 },
  { value: product.categoria?.nombre, weight: 0.9 },
  { value: product.sucursal?.nombre, weight: 0.7 },
];

const trackedProductFields: Record<string, string> = {
  codigo: 'Codigo',
  codigoRepuesto: 'Codigo repuesto',
  descripcion: 'Descripcion',
  descripcionDetallada: 'Descripcion detallada',
  marca: 'Marca',
  condicion: 'Condicion',
  unidadVenta: 'Unidad de venta',
  stockMinimo: 'Stock minimo',
  ubicacion: 'Estante',
  activo: 'Activo',
  estado: 'Estado',
  precioCompra: 'Precio compra',
  precioCompraReales: 'Precio compra en reales',
  tipoCambioCompra: 'Tipo de cambio de compra',
  precioVenta: 'Precio venta',
  imagen: 'Imagen principal',
  proveedorId: 'Proveedor',
  categoriaId: 'Categoria',
  sucursalId: 'Sucursal',
};

const valuesAreEqual = (before: unknown, after: unknown) => {
  if (before === after) return true;
  if (before === null || before === undefined) return after === null || after === undefined || after === '';
  if (after === null || after === undefined) return before === null || before === undefined || before === '';
  return String(before) === String(after);
};

const buildProductChanges = (before: Record<string, unknown>, after: Record<string, unknown>) =>
  Object.entries(trackedProductFields).flatMap(([field, label]) => {
    if (!(field in after)) return [];
    const previousValue = before[field] ?? null;
    const nextValue = after[field] ?? null;
    if (valuesAreEqual(previousValue, nextValue)) return [];
    return [{ campo: field, etiqueta: label, anterior: previousValue, nuevo: nextValue }];
  });

type PurchaseStockInput = {
  proveedorId?: string | null;
  precioCompraUnitario: number;
  precioCompraUnitarioReales: number;
  tipoCambio: number;
  cantidad?: number;
  comprobante?: string | null;
  notas?: string | null;
};

export class ProductService {
  private buildSearchFilter(search: string): Prisma.ProductoWhereInput {
    const terms = getSearchTerms(search).slice(0, 6);
    if (terms.length === 0) return {};

    return {
      AND: terms.map((term) => ({
        OR: [
          { codigo: { contains: term, mode: 'insensitive' as const } },
          { codigoRepuesto: { contains: term, mode: 'insensitive' as const } },
          { descripcion: { contains: term, mode: 'insensitive' as const } },
          { descripcionDetallada: { contains: term, mode: 'insensitive' as const } },
          { ubicacion: { contains: term, mode: 'insensitive' as const } },
          { marca: { contains: term, mode: 'insensitive' as const } },
          { categoria: { nombre: { contains: term, mode: 'insensitive' as const } } },
          { sucursal: { nombre: { contains: term, mode: 'insensitive' as const } } },
        ],
      })),
    };
  }

  private formatSequentialCode(value: number) {
    return String(value).padStart(4, '0');
  }

  private async nextSequentialCode(tx: Pick<typeof prisma, 'producto'> = prisma) {
    const products = await tx.producto.findMany({
      select: { codigo: true },
    });
    const maxCode = products.reduce((max, product) => {
      if (!/^\d+$/.test(product.codigo)) return max;
      return Math.max(max, Number(product.codigo));
    }, -1);
    return this.formatSequentialCode(maxCode + 1);
  }

  private async ensureUniqueCode(codigo: string, productId?: string) {
    const existing = await prisma.producto.findFirst({
      where: {
        codigo,
        id: productId ? { not: productId } : undefined,
      },
      select: { codigo: true, descripcion: true },
    });

    if (existing) {
      throw Object.assign(
        new Error(`Ya existe el codigo ${codigo} como ${existing.descripcion}. Usa el boton Agregar stock para cargarlo en otra sucursal.`),
        { status: 409 }
      );
    }
  }

  private async syncProductTotalStock(tx: any, productoId: string) {
    const result = await tx.productoStockSucursal.aggregate({
      where: { productoId, estado: 'ACTIVO', activo: true },
      _sum: { stock: true },
    });
    const stock = result._sum.stock ?? 0;
    const activeBranches = await tx.productoStockSucursal.count({
      where: { productoId, estado: 'ACTIVO', activo: true },
    });
    await tx.producto.update({
      where: { id: productoId },
      data: { stock, activo: activeBranches > 0, estado: activeBranches > 0 ? 'ACTIVO' : 'INACTIVO' },
    });
    return stock;
  }

  private applySucursalStock(product: any, sucursalId?: string) {
    if (!sucursalId) return product;
    const branchStock = product.stockSucursales?.find((item: any) => item.sucursalId === sucursalId && item.estado === 'ACTIVO' && item.activo);
    if (!branchStock) return product;
    return {
      ...product,
      stock: branchStock.stock,
      ubicacion: (product.sucursalId === sucursalId ? product.ubicacion : null) || branchStock.ubicacion,
      sucursalId,
      sucursal: branchStock.sucursal || product.sucursal,
    };
  }

  async getAll(params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: 'active' | 'inactive' | 'discontinued' | 'all';
    sucursalId?: string;
    view?: 'full' | 'sale';
  }) {
    const page = positiveInt(params.page, 1);
    const limit = positiveInt(params.limit, DEFAULT_PRODUCT_LIMIT, MAX_PRODUCT_LIMIT);
    const search = typeof params.search === 'string' ? params.search.trim() : '';
    const projection = params.view === 'sale'
      ? { select: productSaleSelect }
      : { include: productInclude };
    const where: Prisma.ProductoWhereInput = {};
    const and: Prisma.ProductoWhereInput[] = [];
    if (params.sucursalId) {
      and.push({
        OR: [
          { stockSucursales: { some: { sucursalId: params.sucursalId, estado: 'ACTIVO', activo: true } } },
          { sucursalId: params.sucursalId },
        ],
      });
    }
    if (params.view === 'sale' && params.sucursalId) {
      and.push({ stockSucursales: { some: { sucursalId: params.sucursalId, activo: true, estado: 'ACTIVO' } } });
    }
    if (params.status === 'inactive') where.estado = 'INACTIVO';
    else if (params.status === 'discontinued') where.estado = 'DESCONTINUADO';
    else if (params.status !== 'all') where.estado = 'ACTIVO';
    const baseWhere: Prisma.ProductoWhereInput = {
      ...where,
      ...(and.length > 0 ? { AND: [...and] } : {}),
    };
    if (search) and.push(this.buildSearchFilter(search));
    if (and.length > 0) where.AND = and;

    // Full lists paginate database matches directly so later matches remain reachable.
    if (search && params.view === 'sale') {
      const candidateLimit = Math.min(Math.max(page * limit * 4, 200), SEARCH_CANDIDATE_LIMIT);
      let candidates = await prisma.producto.findMany({
        where,
        ...projection,
        take: candidateLimit,
        orderBy: { codigo: 'asc' },
      } as any);
      if (candidates.length === 0) {
        candidates = await prisma.producto.findMany({
          where: baseWhere,
          ...projection,
          take: candidateLimit,
          orderBy: { codigo: 'asc' },
        } as any);
      }
      const matchedItems = filterAndSortBySearch(
        candidates.map((item) => this.applySucursalStock(item, params.sucursalId)),
        search,
        productSearchFields,
        (product) => product.descripcion,
      );
      const total = matchedItems.length;
      const start = (page - 1) * limit;
      const items = matchedItems.slice(start, start + limit);
      return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    const [items, total] = await Promise.all([
      prisma.producto.findMany({
        where,
        ...projection,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { codigo: 'asc' },
      } as any),
      prisma.producto.count({ where }),
    ]);
    return { items: items.map((item) => this.applySucursalStock(item, params.sucursalId)), total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getById(id: string) {
    return prisma.producto.findUnique({
      where: { id },
      include: productInclude,
    });
  }

  async getCustomerCatalog(params: { search?: string; page?: number; limit?: number }) {
    const page = positiveInt(params.page, 1);
    const limit = positiveInt(params.limit, DEFAULT_CATALOG_LIMIT, MAX_CATALOG_LIMIT);
    const baseWhere: Prisma.ProductoWhereInput = { estado: 'ACTIVO', activo: true };
    const where: Prisma.ProductoWhereInput = { ...baseWhere };
    const search = typeof params.search === 'string' ? params.search.trim() : '';
    if (search) where.AND = [this.buildSearchFilter(search)];

    if (search) {
      const candidateLimit = Math.min(Math.max(page * limit * 4, 150), SEARCH_CANDIDATE_LIMIT);
      let products = await prisma.producto.findMany({
        where,
        select: customerCatalogSelect,
        orderBy: { createdAt: 'desc' },
        take: candidateLimit,
      });
      if (products.length === 0) {
        products = await prisma.producto.findMany({
          where: baseWhere,
          select: customerCatalogSelect,
          orderBy: { createdAt: 'desc' },
          take: candidateLimit,
        });
      }
      const matchedItems = filterAndSortBySearch(products, search, productSearchFields, (product) => product.descripcion);
      const total = matchedItems.length;
      const start = (page - 1) * limit;
      const items = matchedItems.slice(start, start + limit);
      return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    const [items, total] = await Promise.all([
      prisma.producto.findMany({
        where,
        select: customerCatalogSelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.producto.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async create(data: Prisma.ProductoUncheckedCreateInput & { deletedImageUrls?: string[]; compraInicial?: PurchaseStockInput | null }, usuarioId?: string | null) {
    if (typeof data.codigoRepuesto === 'string') {
      data.codigoRepuesto = data.codigoRepuesto.trim() || null;
    }
    if (typeof data.descripcionDetallada === 'string') {
      data.descripcionDetallada = data.descripcionDetallada.trim() || null;
    }
    data.marca = typeof data.marca === 'string' && data.marca.trim()
      ? data.marca.trim()
      : DEFAULT_PRODUCT_BRAND;
    const initialPurchase = data.compraInicial || null;
    const initialStock = typeof initialPurchase?.cantidad === 'number'
      ? initialPurchase.cantidad
      : typeof data.stock === 'number' ? data.stock : 0;
    const initialUnitCostBs = initialPurchase
      ? initialPurchase.precioCompraUnitarioReales > 0
        ? roundCurrency(initialPurchase.precioCompraUnitarioReales * initialPurchase.tipoCambio)
        : roundCurrency(initialPurchase.precioCompraUnitario)
      : 0;
    
    // Remove deletedImageUrls so it's not passed to Prisma during creation
    const { deletedImageUrls, compraInicial, ...createData } = data as any;
    createData.stock = initialStock;
    if (initialPurchase) {
      createData.precioCompra = initialUnitCostBs;
      createData.precioCompraReales = initialPurchase.precioCompraUnitarioReales;
      createData.tipoCambioCompra = initialPurchase.tipoCambio;
      createData.proveedorId = initialPurchase.proveedorId || null;
    }

    requireQuantityForUnit(initialStock, data.unidadVenta || 'UNIDAD');
    return inventoryTransaction(async (tx) => {
      if (initialPurchase?.proveedorId) {
        if (!usuarioId) throw Object.assign(new Error('Sesion requerida para registrar la compra inicial'), { status: 401 });
        const provider = await tx.proveedor.findFirst({
          where: { id: initialPurchase.proveedorId, activo: true },
          select: { id: true },
        });
        if (!provider) throw Object.assign(new Error('Proveedor no encontrado o inactivo'), { status: 404 });
      }
      createData.codigo = await this.nextSequentialCode(tx);
      const product = await tx.producto.create({
        data: createData,
        include: productInclude,
      });
      await tx.productoStockSucursal.create({
        data: {
          productoId: product.id,
          sucursalId: data.sucursalId,
          stock: initialStock,
          ubicacion: product.ubicacion,
        },
      });
      const initialPurchaseRecord = initialPurchase?.proveedorId && usuarioId
        ? await purchaseRecordService.create(tx, {
            proveedorId: initialPurchase.proveedorId,
            sucursalId: data.sucursalId,
            usuarioId,
            items: [{
              productoId: product.id,
              cantidad: initialStock,
              precioUnitario: initialUnitCostBs,
              precioUnitarioReales: initialPurchase.precioCompraUnitarioReales,
            }],
            origen: PurchaseOrigin.COMPRA_INICIAL_PRODUCTO,
            tipoCambio: initialPurchase.tipoCambio,
            comprobante: initialPurchase.comprobante,
            notas: initialPurchase.notas,
          })
        : null;
      if (initialStock > 0) {
        await stockService.recordMovement(tx, {
          tipoMovimiento: initialPurchase?.proveedorId ? 'COMPRA' : 'AJUSTE',
          productoId: product.id,
          sucursalId: data.sucursalId,
          stockAnterior: 0,
          stockNuevo: initialStock,
          cantidad: initialStock,
          proveedorId: initialPurchase?.proveedorId,
          precioCompraUnitario: initialPurchase ? initialUnitCostBs : undefined,
          precioCompraUnitarioReales: initialPurchase?.precioCompraUnitarioReales,
          tipoCambio: initialPurchase?.tipoCambio,
          costoTotal: initialPurchase ? roundCurrency(initialStock * initialUnitCostBs) : undefined,
          costoTotalReales: initialPurchase ? roundCurrency(initialStock * initialPurchase.precioCompraUnitarioReales) : undefined,
          estante: product.ubicacion,
          comprobante: initialPurchase?.comprobante?.trim() || null,
          usuarioId,
          referenciaId: initialPurchaseRecord?.id,
          referenciaTipo: initialPurchase?.proveedorId ? 'COMPRA' : 'ALTA_PRODUCTO',
          notas: initialPurchase?.notas?.trim() || 'Stock inicial al crear producto',
        });
      }
      await productAuditService.record(tx, {
        accion: 'CREADO',
        productoId: product.id,
        codigo: product.codigo,
        descripcion: product.descripcion,
        sucursalId: data.sucursalId,
        usuarioId,
        stockAnterior: 0,
        stockNuevo: initialStock,
        cantidad: initialStock,
        estadoNuevo: product.estado,
        detalle: 'Producto creado en inventario',
        cambios: {
          codigo: product.codigo,
          codigoRepuesto: product.codigoRepuesto,
          descripcion: product.descripcion,
          marca: product.marca,
          condicion: product.condicion,
          unidadVenta: product.unidadVenta,
          stockInicial: initialStock,
          stockMinimo: product.stockMinimo,
          ubicacion: product.ubicacion,
          precioCompra: product.precioCompra,
          precioCompraReales: product.precioCompraReales,
          tipoCambioCompra: product.tipoCambioCompra,
          precioVenta: product.precioVenta,
          categoriaId: product.categoriaId,
          proveedorId: product.proveedorId,
        },
      });
      return tx.producto.findUnique({
        where: { id: product.id },
        include: productInclude,
      });
    });
  }

  async update(id: string, data: Prisma.ProductoUncheckedUpdateInput & { deletedImageUrls?: string[]; stockEsperado?: number }, usuarioId?: string | null) {
    return inventoryTransaction(async (tx) => {
      const current = await tx.producto.findUnique({
        where: { id },
        select: {
          codigo: true,
          codigoRepuesto: true,
          descripcion: true,
          descripcionDetallada: true,
          marca: true,
          condicion: true,
          unidadVenta: true,
          stockMinimo: true,
          ubicacion: true,
          activo: true,
          estado: true,
          precioCompra: true,
          precioCompraReales: true,
          tipoCambioCompra: true,
          precioVenta: true,
          imagen: true,
          proveedorId: true,
          categoriaId: true,
          sucursalId: true,
        },
      });
      if (!current) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });

      const nextCodigo = typeof data.codigo === 'string' ? data.codigo.trim() : current.codigo;
      const nextSucursalId = typeof data.sucursalId === 'string' ? data.sucursalId : current.sucursalId;
      const nextStock = typeof data.stock === 'number' ? data.stock : undefined;
      const nextUbicacion: string | null | undefined = typeof data.ubicacion === 'string'
        ? data.ubicacion.trim() || null
        : data.ubicacion === null
          ? null
          : undefined;

      if (typeof data.codigo === 'string') data.codigo = nextCodigo;
      if (typeof data.codigoRepuesto === 'string') data.codigoRepuesto = data.codigoRepuesto.trim() || null;
      if (typeof data.descripcionDetallada === 'string') data.descripcionDetallada = data.descripcionDetallada.trim() || null;
      if (typeof data.marca === 'string') data.marca = data.marca.trim() || DEFAULT_PRODUCT_BRAND;
      else if (data.marca === null) data.marca = DEFAULT_PRODUCT_BRAND;
      if (nextCodigo !== current.codigo) {
        await this.ensureUniqueCode(nextCodigo, id);
      }
      const updateData: any = { ...data };
      delete updateData.stock;
      delete updateData.stockEsperado;
      delete updateData.deletedImageUrls;
      delete updateData.compraInicial;
      if (nextSucursalId !== current.sucursalId) delete updateData.ubicacion;

      if (data.deletedImageUrls && data.deletedImageUrls.length > 0) {
        await tx.productoImagen.deleteMany({
          where: { productoId: id, url: { in: data.deletedImageUrls } },
        });
        if (
          (current.imagen && data.deletedImageUrls.includes(current.imagen)) ||
          (updateData.imagen && data.deletedImageUrls.includes(updateData.imagen))
        ) {
          const remainingImages = await tx.productoImagen.findMany({
            where: { productoId: id },
            orderBy: { orden: 'asc' },
          });
          updateData.imagen = remainingImages.length > 0 ? remainingImages[0].url : null;
        }
      }

      const updatedBase = await tx.producto.update({
        where: { id },
        data: updateData,
      });

      const changes = buildProductChanges(current as any, updatedBase as any);
      const deletedImages = data.deletedImageUrls?.length ? [...data.deletedImageUrls] : [];
      if (changes.length > 0 || deletedImages.length > 0) {
        await productAuditService.record(tx, {
          accion: 'EDITADO',
          productoId: id,
          codigo: updatedBase.codigo,
          descripcion: updatedBase.descripcion,
          sucursalId: nextSucursalId,
          usuarioId,
          estadoAnterior: current.estado,
          estadoNuevo: updatedBase.estado,
          detalle: [
            changes.length > 0 ? `Campos editados: ${changes.map((change) => change.etiqueta).join(', ')}` : null,
            deletedImages.length > 0 ? `${deletedImages.length} imagen(es) eliminada(s)` : null,
          ].filter(Boolean).join('. '),
          cambios: { campos: changes, imagenesEliminadas: deletedImages },
        });
      }

      if (nextStock !== undefined || nextSucursalId !== current.sucursalId || nextUbicacion !== undefined) {
        const existingStock = await tx.productoStockSucursal.findUnique({
          where: { productoId_sucursalId: { productoId: id, sucursalId: nextSucursalId } },
        });
        const stockAnterior = existingStock?.stock ?? 0;
        const stockNuevo = nextStock ?? stockAnterior;
        if (nextStock !== undefined && stockNuevo !== stockAnterior && (!current.activo || current.estado !== 'ACTIVO' || (existingStock && (!existingStock.activo || existingStock.estado !== 'ACTIVO')))) {
          throw Object.assign(new Error('Restaura el producto y su sucursal antes de ajustar stock.'), { status: 409 });
        }
        if (nextStock !== undefined && stockNuevo !== stockAnterior && (data.stockEsperado === undefined || Math.abs(data.stockEsperado - stockAnterior) > 0.000001)) {
          throw Object.assign(new Error('El stock cambio desde que abriste el formulario. Actualiza el producto antes de confirmar un ajuste.'), { status: 409 });
        }
        requireQuantityForUnit(stockNuevo, updatedBase.unidadVenta);
        await tx.productoStockSucursal.upsert({
          where: { productoId_sucursalId: { productoId: id, sucursalId: nextSucursalId } },
          update: {
            stock: stockNuevo,
            ...(nextUbicacion !== undefined ? { ubicacion: nextUbicacion } : {}),
          },
          create: {
            productoId: id,
            sucursalId: nextSucursalId,
            stock: stockNuevo,
            ubicacion: nextUbicacion ?? null,
          },
        });
        if (nextStock !== undefined || nextSucursalId !== current.sucursalId) {
          await this.syncProductTotalStock(tx, id);
        }

        if (nextStock !== undefined && stockNuevo !== stockAnterior) {
          await stockService.recordMovement(tx, {
            tipoMovimiento: 'AJUSTE',
            productoId: id,
            sucursalId: nextSucursalId,
            stockAnterior,
            stockNuevo,
            cantidad: stockNuevo - stockAnterior,
            usuarioId,
            referenciaTipo: 'EDICION_STOCK_ADMIN',
            notas: 'Ajuste manual desde edicion de producto',
          });
          await productAuditService.record(tx, {
            accion: 'STOCK_AJUSTADO',
            productoId: id,
            codigo: updatedBase.codigo,
            descripcion: updatedBase.descripcion,
            sucursalId: nextSucursalId,
            usuarioId,
            stockAnterior,
            stockNuevo,
            cantidad: stockNuevo - stockAnterior,
            detalle: 'Stock ajustado desde edicion de producto',
          });
        }
      }

      return tx.producto.findUnique({
        where: { id },
        include: productInclude,
      });
    });
  }

  async addStock(id: string, data: {
    sucursalId: string;
    cantidad: number;
    ubicacion?: string | null;
    proveedorId?: string | null;
    precioCompraUnitario: number;
    precioCompraUnitarioReales: number;
    tipoCambio: number;
    comprobante?: string | null;
    usuarioId?: string | null;
    notas?: string | null;
  }) {
    const product = await inventoryTransaction(async (tx) => {
      const precioCompraUnitarioBs = data.precioCompraUnitarioReales > 0
        ? roundCurrency(data.precioCompraUnitarioReales * data.tipoCambio)
        : roundCurrency(data.precioCompraUnitario);
      const current = await tx.producto.findUnique({
        where: { id },
        include: { stockSucursales: true },
      });
      if (!current) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });
      if (data.cantidad > 0) {
        if (!current.activo || current.estado !== 'ACTIVO') throw Object.assign(new Error('Restaura el producto antes de agregar stock.'), { status: 409 });
        if (!data.usuarioId) throw Object.assign(new Error('Sesion requerida para registrar la compra'), { status: 401 });
        if (data.proveedorId) {
          const provider = await tx.proveedor.findFirst({
            where: { id: data.proveedorId, activo: true },
            select: { id: true },
          });
          if (!provider) throw Object.assign(new Error('Proveedor no encontrado o inactivo'), { status: 404 });
        }
      }

      requireQuantityForUnit(data.cantidad, current.unidadVenta);
      const branchStock = current.stockSucursales.find((item) => item.sucursalId === data.sucursalId);
      if (branchStock && (!branchStock.activo || branchStock.estado !== 'ACTIVO')) {
        throw Object.assign(new Error('La sucursal del producto esta inactiva. Restaurala antes de agregar stock.'), { status: 409 });
      }
      const stockAnterior = branchStock?.stock ?? 0;
      const stockNuevo = stockAnterior + data.cantidad;
      const fallbackUbicacion = current.sucursalId === data.sucursalId ? current.ubicacion : null;
      const ubicacion = typeof data.ubicacion === 'string'
        ? data.ubicacion.trim() || fallbackUbicacion
        : branchStock?.ubicacion || fallbackUbicacion;

      await tx.productoStockSucursal.upsert({
        where: { productoId_sucursalId: { productoId: id, sucursalId: data.sucursalId } },
        update: { stock: stockNuevo, ubicacion },
        create: {
          productoId: id,
          sucursalId: data.sucursalId,
          stock: stockNuevo,
          ubicacion,
          activo: true,
          estado: 'ACTIVO',
        },
      });
      await this.syncProductTotalStock(tx, id);
      if (data.cantidad > 0) {
        await tx.producto.update({
          where: { id },
          data: {
            precioCompra: precioCompraUnitarioBs,
            precioCompraReales: data.precioCompraUnitarioReales,
            tipoCambioCompra: data.tipoCambio,
            proveedorId: data.proveedorId || null,
          },
        });
      }

      if (data.cantidad > 0) {
        const purchase = data.proveedorId ? await purchaseRecordService.create(tx, {
          proveedorId: data.proveedorId,
          sucursalId: data.sucursalId,
          usuarioId: data.usuarioId!,
          items: [{
            productoId: id,
            cantidad: data.cantidad,
            precioUnitario: precioCompraUnitarioBs,
            precioUnitarioReales: data.precioCompraUnitarioReales,
          }],
          origen: PurchaseOrigin.AGREGAR_STOCK,
          tipoCambio: data.tipoCambio,
          comprobante: data.comprobante,
          notas: data.notas,
        }) : null;
        await stockService.recordMovement(tx, {
          tipoMovimiento: data.proveedorId ? 'COMPRA' : 'AJUSTE',
          productoId: id,
          sucursalId: data.sucursalId,
          stockAnterior,
          stockNuevo,
          cantidad: data.cantidad,
          proveedorId: data.proveedorId,
          precioCompraUnitario: precioCompraUnitarioBs,
          precioCompraUnitarioReales: data.precioCompraUnitarioReales,
          tipoCambio: data.tipoCambio,
          costoTotal: roundCurrency(data.cantidad * precioCompraUnitarioBs),
          costoTotalReales: roundCurrency(data.cantidad * data.precioCompraUnitarioReales),
          estante: ubicacion,
          comprobante: data.comprobante?.trim() || null,
          usuarioId: data.usuarioId,
          referenciaId: purchase?.id,
          referenciaTipo: data.proveedorId ? 'COMPRA' : 'INGRESO_SIN_PROVEEDOR',
          notas: data.notas,
        });
      }
      await productAuditService.record(tx, {
        accion: 'STOCK_AGREGADO',
        productoId: id,
        codigo: current.codigo,
        descripcion: current.descripcion,
        sucursalId: data.sucursalId,
        usuarioId: data.usuarioId,
        stockAnterior,
        stockNuevo,
        cantidad: data.cantidad,
        detalle: data.notas || (data.cantidad > 0 ? 'Stock agregado manualmente' : 'Sucursal preparada con stock cero'),
      });

      return tx.producto.findUnique({
        where: { id },
        include: productInclude,
      });
    });

    return product;
  }

  async updateBranchStatus(id: string, sucursalId: string, estado: ProductStatus, usuarioId?: string | null) {
    return inventoryTransaction(async (tx) => {
      const current = await tx.producto.findUnique({ where: { id }, include: { stockSucursales: true } });
      if (!current) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });

      const branch = current.stockSucursales.find((item) => item.sucursalId === sucursalId);
      if (!branch) throw Object.assign(new Error('El producto no tiene stock registrado en esa sucursal'), { status: 404 });

      await tx.productoStockSucursal.update({
        where: { productoId_sucursalId: { productoId: id, sucursalId } },
        data: {
          estado,
          activo: estado === 'ACTIVO',
        },
      });

      await productAuditService.record(tx, {
        accion: 'ESTADO_CAMBIADO',
        productoId: id,
        codigo: current.codigo,
        descripcion: current.descripcion,
        sucursalId,
        usuarioId,
        stockAnterior: branch.stock,
        stockNuevo: branch.stock,
        estadoAnterior: branch.estado,
        estadoNuevo: estado,
        detalle: `Estado de sucursal cambiado a ${estado}`,
      });

      await this.syncProductTotalStock(tx, id);

      const activeBranches = await tx.productoStockSucursal.count({
        where: { productoId: id, estado: 'ACTIVO', activo: true },
      });
      const discontinuedBranches = await tx.productoStockSucursal.count({
        where: { productoId: id, estado: 'DESCONTINUADO' },
      });
      if (activeBranches === 0 && estado === 'DESCONTINUADO' && discontinuedBranches > 0) {
        await tx.producto.update({ where: { id }, data: { estado: 'DESCONTINUADO', activo: false, stock: 0 } });
      }

      return tx.producto.findUnique({
        where: { id },
        include: productInclude,
      });
    });
  }

  async deletionHistory() {
    return prisma.productoEliminacionHistorial.findMany({
      include: {
        producto: { select: { id: true, codigo: true, codigoRepuesto: true, descripcion: true, marca: true, ubicacion: true } },
        sucursal: { select: { id: true, nombre: true } },
        usuario: { select: { id: true, nombre: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  async addImages(id: string, images: Array<{ url: string; publicId?: string; orden?: number }>, usuarioId?: string | null) {
    if (images.length === 0) return this.getById(id);

    return inventoryTransaction(async (tx) => {
      const product = await tx.producto.findUnique({
        where: { id },
        select: { id: true, codigo: true, descripcion: true, sucursalId: true, imagen: true },
      });
      if (!product) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });

      const currentCount = await tx.productoImagen.count({ where: { productoId: id } });
      await tx.productoImagen.createMany({
        data: images.map((image, index) => ({
          productoId: id,
          url: image.url,
          publicId: image.publicId,
          orden: image.orden ?? currentCount + index,
        })),
      });

      if (!product.imagen && images[0]?.url) {
        await tx.producto.update({ where: { id }, data: { imagen: images[0].url } });
      }

      await productAuditService.record(tx, {
        accion: 'EDITADO',
        productoId: id,
        codigo: product.codigo,
        descripcion: product.descripcion,
        sucursalId: product.sucursalId,
        usuarioId,
        detalle: images.length === 1 ? 'Imagen agregada al producto' : `${images.length} imagenes agregadas al producto`,
        cambios: {
          imagenesAgregadas: images.map((image) => ({
            url: image.url,
            publicId: image.publicId || null,
          })),
        },
      });

      return tx.producto.findUnique({ where: { id }, include: productInclude });
    });
  }

  async delete(id: string, data: { motivo: string; sucursalId?: string | null; usuarioId?: string | null }) {
    return inventoryTransaction(async (tx) => {
      const current = await tx.producto.findUnique({
        where: { id },
        include: { stockSucursales: true },
      });
      if (!current) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });

      const branches = data.sucursalId
        ? current.stockSucursales.filter((branch) => branch.sucursalId === data.sucursalId)
        : current.stockSucursales;

      if (branches.length === 0) {
        throw Object.assign(new Error('El producto no tiene stock registrado en esa sucursal'), { status: 404 });
      }

      for (const branch of branches) {
        await tx.productoEliminacionHistorial.create({
          data: {
            productoId: id,
            sucursalId: branch.sucursalId,
            usuarioId: data.usuarioId || null,
            motivo: data.motivo.trim(),
            stockAnterior: branch.stock,
            estadoAnterior: branch.estado,
          },
        });
        await productAuditService.record(tx, {
          accion: 'ELIMINADO',
          productoId: id,
          codigo: current.codigo,
          descripcion: current.descripcion,
          sucursalId: branch.sucursalId,
          usuarioId: data.usuarioId || null,
          stockAnterior: branch.stock,
          stockNuevo: 0,
          cantidad: -branch.stock,
          estadoAnterior: branch.estado,
          estadoNuevo: 'INACTIVO',
          detalle: data.motivo.trim(),
        });
        await tx.productoStockSucursal.update({
          where: { productoId_sucursalId: { productoId: id, sucursalId: branch.sucursalId } },
          data: { activo: false, estado: 'INACTIVO' },
        });
      }

      await this.syncProductTotalStock(tx, id);
      return tx.producto.findUnique({ where: { id }, include: productInclude });
    });
  }

  async restore(id: string, usuarioId?: string | null) {
    return inventoryTransaction(async (tx) => {
      const current = await tx.producto.findUnique({
        where: { id },
        select: { codigo: true, descripcion: true, sucursalId: true, stock: true, estado: true },
      });
      if (!current) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });

      const activeDuplicate = await tx.producto.findFirst({
        where: {
          codigo: current.codigo,
          id: { not: id },
          estado: 'ACTIVO',
        },
        select: { descripcion: true },
      });
      if (activeDuplicate) {
        throw Object.assign(
          new Error(`No se puede restaurar porque ya existe un producto activo con el codigo ${current.codigo}. Agrega stock al producto activo.`),
          { status: 409 }
        );
      }

      await tx.productoStockSucursal.updateMany({
        where: { productoId: id },
        data: { activo: true, estado: 'ACTIVO' },
      });
      await this.syncProductTotalStock(tx, id);
      const restored = await tx.producto.findUnique({ where: { id }, select: { stock: true, estado: true } });
      await productAuditService.record(tx, {
        accion: 'RESTAURADO',
        productoId: id,
        codigo: current.codigo,
        descripcion: current.descripcion,
        sucursalId: current.sucursalId,
        usuarioId,
        stockAnterior: current.stock,
        stockNuevo: restored?.stock ?? current.stock,
        estadoAnterior: current.estado,
        estadoNuevo: restored?.estado ?? 'ACTIVO',
        detalle: 'Producto restaurado al inventario activo',
      });
      return tx.producto.findUnique({ where: { id }, include: productInclude });
    });
  }

  async discontinue(id: string, usuarioId?: string | null) {
    return inventoryTransaction(async (tx) => {
      const current = await tx.producto.findUnique({
        where: { id },
        select: { codigo: true, descripcion: true, sucursalId: true, stock: true, estado: true },
      });
      if (!current) throw Object.assign(new Error('Producto no encontrado'), { status: 404 });
      await tx.productoStockSucursal.updateMany({
        where: { productoId: id },
        data: { activo: false, estado: 'DESCONTINUADO' },
      });
      await tx.producto.update({
        where: { id },
        data: { activo: false, estado: 'DESCONTINUADO', stock: 0 },
      });
      await productAuditService.record(tx, {
        accion: 'DESCONTINUADO',
        productoId: id,
        codigo: current.codigo,
        descripcion: current.descripcion,
        sucursalId: current.sucursalId,
        usuarioId,
        stockAnterior: current.stock,
        stockNuevo: 0,
        cantidad: -current.stock,
        estadoAnterior: current.estado,
        estadoNuevo: 'DESCONTINUADO',
        detalle: 'Producto marcado como descontinuado',
      });
      return tx.producto.findUnique({ where: { id }, include: productInclude });
    });
  }
}
