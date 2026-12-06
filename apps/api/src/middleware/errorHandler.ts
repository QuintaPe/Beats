import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '@beats/shared';
import { isUniqueViolation } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  const body: ApiErrorBody = { error: { code: 'ROUTE_NOT_FOUND', message: 'Ruta no encontrada' } };
  res.status(404).json(body);
};

/** Manejador central: traduce errores conocidos y oculta los detalles internos de los inesperados. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const requestId = String(req.id ?? '');
    let status = 500;
    let body: ApiErrorBody['error'] = {
      code: 'INTERNAL_ERROR',
      message: 'Ha ocurrido un error inesperado. Inténtalo de nuevo más tarde.',
    };

    if (err instanceof AppError) {
      status = err.status;
      body = { code: err.code, message: err.message, details: err.details };
    } else if (err instanceof ZodError) {
      status = 400;
      body = {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message ?? 'Datos no válidos',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      };
    } else if (isUniqueViolation(err)) {
      status = 409;
      body = { code: 'DUPLICATE', message: 'Ya existe un registro con esos datos' };
    } else if (err?.type === 'entity.too.large') {
      status = 413;
      body = { code: 'PAYLOAD_TOO_LARGE', message: 'La petición es demasiado grande' };
    } else if (err?.type === 'entity.parse.failed') {
      status = 400;
      body = { code: 'INVALID_JSON', message: 'El cuerpo de la petición no es JSON válido' };
    }

    if (status >= 500) logger.error({ err, requestId, method: req.method, url: req.originalUrl }, 'Error no controlado');
    else if (status === 403) logger.warn({ requestId, url: req.originalUrl, userId: req.user?.id }, 'Acceso denegado');

    res.status(status).json({ error: { ...body, requestId } } satisfies ApiErrorBody);
  };
}
