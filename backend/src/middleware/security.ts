import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from '../config/env';
import { Errors } from '../utils/errors';
import { sanitizeNoSql, sanitizeStringsDeep } from '../utils/sanitize';

export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", env.clientUrl],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

export const generalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 5000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => next(Errors.tooManyRequests()),
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(Errors.tooManyRequests('Too many authentication attempts, please try again later')),
});

export const checkoutRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 40,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(Errors.tooManyRequests('Too many checkout/payment requests, please slow down')),
});

/**
 * Strips MongoDB operator injection (`$`, `.`) and XSS payloads from req.body/query/params.
 */
export function sanitizeRequestMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeStringsDeep(sanitizeNoSql(req.body));
  }
  if (req.query && typeof req.query === 'object') {
    const cleanQuery = sanitizeNoSql(req.query) as Record<string, unknown>;
    for (const key of Object.keys(req.query)) {
      delete (req.query as Record<string, unknown>)[key];
    }
    Object.assign(req.query, cleanQuery);
  }
  if (req.params && typeof req.params === 'object') {
    const cleanParams = sanitizeNoSql(req.params) as Record<string, string>;
    Object.assign(req.params, cleanParams);
  }
  next();
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 * Requests authenticated via Authorization: Bearer are immune to browser CSRF,
 * while cookie-based sessions must match the X-CSRF-Token double-submit cookie.
 */
export function csrfProtectionMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  // Webhook calls are signed via HMAC; login & register issue fresh sessions
  if (
    req.path.startsWith('/api/webhooks') ||
    req.path === '/api/auth/login' ||
    req.path === '/api/auth/register'
  ) {
    return next();
  }

  const hasAuthCookie = Boolean(req.cookies?.access_token);
  const hasBearerHeader = Boolean(req.header('authorization')?.startsWith('Bearer '));

  if (hasAuthCookie && !hasBearerHeader) {
    const csrfCookie = req.cookies?.csrf_token;
    const csrfHeader = req.header('x-csrf-token');
    if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
      return next(Errors.forbidden('Invalid or missing CSRF token', 'CSRF_VALIDATION_FAILED'));
    }
  }

  next();
}
