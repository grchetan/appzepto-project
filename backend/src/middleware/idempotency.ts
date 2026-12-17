import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { IdempotencyRecord } from '../models/IdempotencyRecord';
import { Errors } from '../utils/errors';

function hashBody(body: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(body ?? {}))
    .digest('hex');
}

/**
 * Enforces idempotency when `Idempotency-Key` header is supplied.
 * Replays stored responses for identical (key, scope, requestHash),
 * rejects payload mismatches (422), and prevents concurrent duplicate execution (409).
 */
export function idempotencyMiddleware(scopePrefix: string, required = false) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawKey = req.header('idempotency-key')?.trim();

    if (!rawKey) {
      if (required) {
        return next(
          Errors.badRequest('Idempotency-Key header is required', undefined, 'MISSING_IDEMPOTENCY_KEY')
        );
      }
      return next();
    }

    if (rawKey.length > 128) {
      return next(Errors.badRequest('Idempotency-Key exceeds maximum length of 128 characters'));
    }

    const userPart = req.user?.id ?? 'anon';
    const scope = `${scopePrefix}:${userPart}`;
    const requestHash = hashBody(req.body);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    try {
      const existing = await IdempotencyRecord.findOne({ key: rawKey, scope });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return next(
            Errors.unprocessable(
              'Idempotency-Key was already used with a different request payload',
              'IDEMPOTENCY_PAYLOAD_MISMATCH'
            )
          );
        }
        if (existing.status === 'PROCESSING') {
          return next(
            Errors.conflict(
              'A request with this Idempotency-Key is currently in progress',
              'IDEMPOTENCY_IN_PROGRESS'
            )
          );
        }
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(existing.statusCode ?? 200).json(existing.responseBody);
        return;
      }

      try {
        await IdempotencyRecord.create({
          key: rawKey,
          scope,
          requestHash,
          status: 'PROCESSING',
          expiresAt,
        });
      } catch (err: unknown) {
        const mongoErr = err as { code?: number };
        if (mongoErr?.code === 11000) {
          const raced = await IdempotencyRecord.findOne({ key: rawKey, scope });
          if (raced?.status === 'COMPLETED' && raced.requestHash === requestHash) {
            res.setHeader('X-Idempotent-Replay', 'true');
            res.status(raced.statusCode ?? 200).json(raced.responseBody);
            return;
          }
          return next(
            Errors.conflict(
              'Duplicate concurrent request detected for Idempotency-Key',
              'IDEMPOTENCY_IN_PROGRESS'
            )
          );
        }
        throw err;
      }

      // Intercept json() so successful or deterministic error responses are saved cleanly
      const originalJson = res.json.bind(res);
      let recorded = false;
      res.json = ((body: unknown) => {
        if (!recorded) {
          recorded = true;
          const statusCode = res.statusCode;
          if (statusCode < 500) {
            IdempotencyRecord.updateOne(
              { key: rawKey, scope },
              {
                $set: {
                  status: 'COMPLETED',
                  statusCode,
                  responseBody: body,
                },
              }
            ).catch(() => undefined);
          } else {
            // Allow retries if server encountered transient 5xx failure
            IdempotencyRecord.deleteOne({ key: rawKey, scope }).catch(() => undefined);
          }
        }
        return originalJson(body);
      }) as Response['json'];

      res.on('close', () => {
        if (!recorded) {
          IdempotencyRecord.deleteOne({ key: rawKey, scope, status: 'PROCESSING' }).catch(
            () => undefined
          );
        }
      });

      next();
    } catch (err) {
      next(err);
    }
  };
}
