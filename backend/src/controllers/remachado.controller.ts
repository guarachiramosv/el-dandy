import { z } from 'zod';
import { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/asyncHandler';
import { RemachadoService } from '../services/remachado.service';
import {
  adjustRemachadoMedidaStockSchema,
  adjustRemachadoRemacheStockSchema,
  createRemachadoTrabajoSchema,
  upsertRemachadoMedidaSchema,
  upsertRemachadoRemacheSchema,
} from '../validators/remachadoValidator';

const service = new RemachadoService();

export const getRemachadoSummary = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await service.summary(req.user?.role === 'ADMIN') });
});

const historyQuery = z.object({
  medidaId: z.string().uuid().optional(),
  remacheId: z.string().uuid().optional(),
  tipo: z.enum(['INGRESO', 'AJUSTE', 'TRABAJO']).optional(),
  search: z.string().trim().max(120).optional(),
  cursor: z.string().uuid().optional(),
});

export const getHistory = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await service.history(historyQuery.parse(req.query)) });
});

const motivo = z.string().trim().min(1).max(240).optional();

export const createMedida = asyncHandler(async (req: Request, res: Response) => {
  const parsed = upsertRemachadoMedidaSchema.parse(req.body);
  res.status(201).json({ success: true, data: await service.createMedida(parsed, req.user?.id || null) });
});

export const updateMedida = asyncHandler(async (req: Request, res: Response) => {
  const { motivo: reason, ...parsed } = upsertRemachadoMedidaSchema.partial().extend({ motivo }).parse(req.body);
  res.json({ success: true, data: await service.updateMedida(String(req.params.id), parsed, req.user?.id || null, reason) });
});

export const adjustMedidaStock = asyncHandler(async (req: Request, res: Response) => {
  const parsed = adjustRemachadoMedidaStockSchema.parse(req.body);
  res.json({
    success: true,
    data: await service.adjustMedidaStock(String(req.params.id), {
      ...parsed,
      usuarioId: req.user?.id || null,
    }),
  });
});

export const createRemache = asyncHandler(async (req: Request, res: Response) => {
  const parsed = upsertRemachadoRemacheSchema.parse(req.body);
  res.status(201).json({ success: true, data: await service.createRemache(parsed, req.user?.id || null) });
});

export const updateRemache = asyncHandler(async (req: Request, res: Response) => {
  const { motivo: reason, ...parsed } = upsertRemachadoRemacheSchema.partial().extend({ motivo }).parse(req.body);
  res.json({ success: true, data: await service.updateRemache(String(req.params.id), parsed, req.user?.id || null, reason) });
});

export const adjustRemacheStock = asyncHandler(async (req: Request, res: Response) => {
  const parsed = adjustRemachadoRemacheStockSchema.parse(req.body);
  res.json({
    success: true,
    data: await service.adjustRemacheStock(String(req.params.id), {
      ...parsed,
      usuarioId: req.user?.id || null,
    }),
  });
});

export const createTrabajo = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createRemachadoTrabajoSchema.parse(req.body);
  const data = await service.createTrabajo({
    ...parsed,
    usuarioId: (req.user?.id ?? parsed.usuarioId) as string,
    sucursalId: (req.user?.role === 'SELLER' && req.user.sucursalId ? req.user.sucursalId : parsed.sucursalId) as string,
  });
  res.status(201).json({ success: true, data });
});
