import mongoose from 'mongoose';
import { AppError } from './apiResponse';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/** Returns trimmed string if `val` is a non-empty primitive string; rejects arrays/objects. */
export function queryString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Parses bounded positive integers safely for pagination and limits. */
export function parseBoundedInt(
  val: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const num = typeof val === 'number' ? val : typeof val === 'string' ? Number(val) : NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

/** Validates a MongoDB ObjectId string before running `findById` / `findByIdAndUpdate`. */
export function assertValidObjectId(id: string, label = 'Resource'): void {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${label} identifier`, 400, 'INVALID_ID');
  }
}

/**
 * Builds a filter matching either a domain custom identifier (case-preserving or uppercased)
 * or a valid MongoDB `_id`, avoiding repeated regex/null checks across route files.
 */
export function buildCustomOrIdFilter(
  customField: string,
  rawIdentifier: string,
  uppercase = false
): Record<string, unknown> {
  const trimmed = rawIdentifier.trim();
  const normalized = uppercase ? trimmed.toUpperCase() : trimmed;
  if (mongoose.isValidObjectId(trimmed)) {
    return { $or: [{ [customField]: normalized }, { _id: trimmed }] };
  }
  return { [customField]: normalized };
}

/**
 * Safely encodes a CSV cell per RFC 4180 and neutralizes spreadsheet formula injection
 * (`=`, `+`, `-`, `@`, tab, CR prefixes).
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
