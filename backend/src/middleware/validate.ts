import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodSchema } from 'zod';
import { Errors } from '../utils/errors';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      // Zod strips unknown fields (unless .passthrough() is used), preventing mass assignment
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        next(
          Errors.badRequest(
            'Validation failed',
            err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
            'VALIDATION_ERROR'
          )
        );
      } else {
        next(err);
      }
    }
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.parse(req.query);
      (req as Request & { validatedQuery: T }).validatedQuery = parsed;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        next(
          Errors.badRequest(
            'Invalid query parameters',
            err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
            'VALIDATION_ERROR'
          )
        );
      } else {
        next(err);
      }
    }
  };
}
