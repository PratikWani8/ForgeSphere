import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { ZodError, z } from 'zod';

const { mockHttpGet, mockHttpPost } = vi.hoisted(() => ({
  mockHttpGet: vi.fn(),
  mockHttpPost: vi.fn(),
}));

vi.mock('axios', () => ({
  default: {
    create: vi.fn(() => ({
      get: mockHttpGet,
      post: mockHttpPost,
    })),
  },
}));

import { aiClient } from '../services/aiClient';
import { errorHandler, notFoundHandler } from '../middleware/errorHandler';
import { sanitizeRequestInputs, stripUnsafeKeys } from '../middleware/sanitize';
import { requireRoles, verifyAiServiceSecret } from '../middleware/auth';
import { AppError } from '../utils/apiResponse';
import {
  assertValidObjectId,
  buildCustomOrIdFilter,
  escapeCsvCell,
  parseBoundedInt,
  queryString,
} from '../utils/dbHelpers';

function makeMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: Record<string, unknown> };
}

describe('Backend Security, Helpers & AI Client Unit Tests', () => {
  it('strips Mongo operators, dotted keys, and prototype pollution keys cleanly', () => {
    const dirty = JSON.parse(
      '{"status":"running","$where":"sleep(1)","nested":{"user.role":"Admin","$ne":1,"ok":true},"items":[{"$gt":0,"name":"CNC"}],"__proto__":{"polluted":true},"constructor":{}}'
    );
    const cleaned = stripUnsafeKeys(dirty) as Record<string, unknown>;
    expect(cleaned.status).toBe('running');
    expect(cleaned.$where).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>)['user.role']).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>).$ne).toBeUndefined();
    expect((cleaned.nested as Record<string, unknown>).ok).toBe(true);
    expect((cleaned.items as Array<Record<string, unknown>>)[0].$gt).toBeUndefined();
    expect((cleaned.items as Array<Record<string, unknown>>)[0].name).toBe('CNC');
    expect(Object.prototype.hasOwnProperty.call(cleaned, 'constructor')).toBe(false);

    const next = vi.fn();
    const req = {
      body: { $ne: 1, safe: 'yes' },
      query: { 'bad.key': '1', status: 'running' },
      params: { id: 'CNC-001' },
    } as unknown as Request;
    sanitizeRequestInputs(req, makeMockRes(), next);
    expect(next).toHaveBeenCalledOnce();
    expect(req.body).toEqual({ safe: 'yes' });
    expect(req.query).toEqual({ status: 'running' });
  });

  it('validates identifiers, bounded ints, query strings, and CSV formula cells', () => {
    expect(queryString('  CNC-001  ')).toBe('CNC-001');
    expect(queryString('   ')).toBeUndefined();
    expect(queryString({ $ne: 'x' })).toBeUndefined();

    expect(parseBoundedInt('250', 50, 1, 200)).toBe(200);
    expect(parseBoundedInt('-5', 50, 1, 200)).toBe(1);
    expect(parseBoundedInt('abc', 50, 1, 200)).toBe(50);

    const oid = new mongoose.Types.ObjectId().toString();
    expect(() => assertValidObjectId(oid, 'factory')).not.toThrow();
    expect(() => assertValidObjectId('not-an-object-id', 'factory')).toThrow(AppError);

    expect(buildCustomOrIdFilter('machineId', 'cnc-001', true)).toEqual({ machineId: 'CNC-001' });
    expect(buildCustomOrIdFilter('recommendationId', oid)).toEqual({
      $or: [{ recommendationId: oid }, { _id: oid }],
    });

    expect(escapeCsvCell('=CMD|calc')).toBe(`"'=CMD|calc"`);
    expect(escapeCsvCell('+1+1')).toBe(`"'+1+1"`);
    expect(escapeCsvCell('-2')).toBe(`"'-2"`);
    expect(escapeCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
    expect(escapeCsvCell('safe "quoted" text')).toBe('"safe ""quoted"" text"');
    expect(escapeCsvCell(null)).toBe('""');
  });

  it('maps AppError, ZodError, Mongoose CastError/ValidationError, duplicate keys, and JSON SyntaxError', () => {
    const next = vi.fn();
    const dummyReq = { method: 'GET', originalUrl: '/api/v1/unknown' } as Request;

    const res404 = makeMockRes();
    notFoundHandler(dummyReq, res404);
    expect(res404.statusCode).toBe(404);

    const resApp = makeMockRes();
    errorHandler(new AppError('Forbidden', 403, 'FORBIDDEN'), dummyReq, resApp, next);
    expect(resApp.statusCode).toBe(403);

    const resZod = makeMockRes();
    try {
      z.object({ count: z.number() }).parse({ count: 'bad' });
    } catch (e) {
      expect(e).toBeInstanceOf(ZodError);
      errorHandler(e, dummyReq, resZod, next);
    }
    expect(resZod.statusCode).toBe(400);

    const resCast = makeMockRes();
    errorHandler(new mongoose.Error.CastError('ObjectId', 'bad-id', '_id'), dummyReq, resCast, next);
    expect(resCast.statusCode).toBe(400);

    const resVal = makeMockRes();
    errorHandler(new mongoose.Error.ValidationError(), dummyReq, resVal, next);
    expect(resVal.statusCode).toBe(400);

    const resDup = makeMockRes();
    errorHandler({ code: 11000 }, dummyReq, resDup, next);
    expect(resDup.statusCode).toBe(409);

    const resSyntax = makeMockRes();
    const syntaxErr = Object.assign(new SyntaxError('Bad JSON'), { status: 400 });
    errorHandler(syntaxErr, dummyReq, resSyntax, next);
    expect(resSyntax.statusCode).toBe(400);

    const resGeneric = makeMockRes();
    errorHandler(new Error('Unexpected crash'), dummyReq, resGeneric, next);
    expect(resGeneric.statusCode).toBe(500);
  });

  it('rejects unauthenticated role guards and invalid internal AI secrets', () => {
    const req = { headers: {} } as unknown as Request;
    const res = makeMockRes();
    const roleNext = vi.fn();
    const secretNext = vi.fn();

    requireRoles('Admin')(req, res, roleNext);
    expect(roleNext).toHaveBeenCalledOnce();
    expect(roleNext.mock.calls[0][0]).toBeInstanceOf(AppError);
    expect((roleNext.mock.calls[0][0] as AppError).statusCode).toBe(401);

    const forbidNext = vi.fn();
    requireRoles('Admin')({ user: { role: 'Analyst' } } as unknown as Request, res, forbidNext);
    expect((forbidNext.mock.calls[0][0] as AppError).statusCode).toBe(403);

    verifyAiServiceSecret(req, res, secretNext);
    expect(secretNext).toHaveBeenCalledOnce();
    expect((secretNext.mock.calls[0][0] as AppError).statusCode).toBe(401);
  });

  it('calls every aiClient endpoint and handles healthCheck failure fallback', async () => {
    mockHttpGet.mockResolvedValueOnce({ data: { status: 'ok', groqConfigured: true } });
    expect(await aiClient.healthCheck()).toEqual({ status: 'ok', groqConfigured: true });

    mockHttpGet.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect(await aiClient.healthCheck()).toEqual({ status: 'unreachable', groqConfigured: false });

    mockHttpGet.mockResolvedValueOnce({ data: { mlModelsTrained: false } });
    expect(await aiClient.getMethods()).toEqual({ mlModelsTrained: false });

    mockHttpPost.mockResolvedValue({ data: { ok: true } });
    expect(await aiClient.analyzeAnomalies({})).toEqual({ ok: true });
    expect(await aiClient.analyzeMachineHealth({})).toEqual({ ok: true });
    expect(await aiClient.analyzeFailureRisk({})).toEqual({ ok: true });
    expect(await aiClient.analyzeRul({})).toEqual({ ok: true });
    expect(await aiClient.evaluateAdaptiveBaselines({})).toEqual({ ok: true });
    expect(await aiClient.analyzeEnergy({})).toEqual({ ok: true });
    expect(await aiClient.analyzeBottlenecks({})).toEqual({ ok: true });
    expect(await aiClient.optimizeProduction({})).toEqual({ ok: true });
    expect(await aiClient.simulateScenario({})).toEqual({ ok: true });
    expect(await aiClient.copilotChat({})).toEqual({ ok: true });
  });
});
