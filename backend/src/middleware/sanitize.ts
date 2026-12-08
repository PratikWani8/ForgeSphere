import { NextFunction, Request, Response } from 'express';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips MongoDB query operators (`$...`), dotted keys, and
 * prototype-pollution keys from untrusted request payloads.
 */
export function stripUnsafeKeys(value: unknown, depth = 0): unknown {
  if (depth > 12 || value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripUnsafeKeys(item, depth + 1));
  }

  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = stripUnsafeKeys(nested, depth + 1);
    }
    return clean;
  }

  return value;
}

/** Express middleware that sanitizes `req.body`, `req.query`, and `req.params`. */
export function sanitizeRequestInputs(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripUnsafeKeys(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = stripUnsafeKeys(req.query) as Request['query'];
  }
  if (req.params && typeof req.params === 'object') {
    req.params = stripUnsafeKeys(req.params) as Request['params'];
  }
  next();
}
