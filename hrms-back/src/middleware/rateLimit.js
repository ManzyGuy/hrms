import { TooManyRequestsError } from '../utils/errors.js';

/**
 * Simple in-memory, per-IP fixed-window rate limiter.
 * State is per process, so it resets on restart. Use a shared store if the
 * API is later run behind multiple processes.
 */
export function createRateLimiter({ windowMs, max, message = 'Too many requests. Try again later.' }) {
  const hits = new Map();

  return function rateLimit(req, _res, next) {
    const now = Date.now();

    if (hits.size > 10_000) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(key);
      }
    }

    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      throw new TooManyRequestsError(message);
    }

    return next();
  };
}
