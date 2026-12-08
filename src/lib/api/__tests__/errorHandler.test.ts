import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/errorHandler';
import { enforceRateLimit, resetRateLimitsForTests } from '@/lib/api/rateLimit';
import { fromLocalDateTimeInput, toLocalDateTimeInput } from '@/lib/date/datetime';
import { ConflictError, RateLimitError } from '@/lib/db/errors';
import { getCurrencyInfo, isCurrencyCode, toMinorUnits } from '@/lib/finance/currency';

describe('API error handling, rate limit, currency, and date utilities', () => {
  afterEach(() => {
    resetRateLimitsForTests();
    vi.restoreAllMocks();
  });

  it('maps AppError, ZodError, missing DB schema, and unexpected errors safely', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const conflictRes = handleApiError(new ConflictError('Stale version'));
    expect(conflictRes.status).toBe(409);
    await expect(conflictRes.json()).resolves.toEqual({
      error: 'Stale version',
      code: 'VERSION_CONFLICT',
    });

    const schema = z.object({ title: z.string().min(3, 'Title too short') });
    let zodErr: unknown;
    try {
      schema.parse({ title: 'a' });
    } catch (err) {
      zodErr = err;
    }
    const zodRes = handleApiError(zodErr);
    expect(zodRes.status).toBe(400);
    await expect(zodRes.json()).resolves.toEqual({
      error: 'Title too short',
      code: 'VALIDATION_ERROR',
    });

    const missingTableRes = handleApiError({ code: 'PGRST205', message: 'secret schema detail' });
    expect(missingTableRes.status).toBe(503);
    const missingBody = await missingTableRes.json();
    expect(missingBody.code).toBe('DB_NOT_INITIALIZED');
    expect(missingBody.error).not.toContain('secret schema detail');

    const unexpectedRes = handleApiError(new Error('internal postgres connection string'));
    expect(unexpectedRes.status).toBe(500);
    const unexpectedBody = await unexpectedRes.json();
    expect(unexpectedBody.error).toBe('An unexpected server error occurred. Please try again.');
    expect(unexpectedBody.error).not.toContain('postgres');
  });

  it('enforces sliding-window rate limits per IP and bucket', () => {
    resetRateLimitsForTests();
    const req = new Request('http://localhost/api/trips', {
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });

    enforceRateLimit(req, 'test-bucket', { limit: 2, windowMs: 60_000 });
    enforceRateLimit(req, 'test-bucket', { limit: 2, windowMs: 60_000 });
    expect(() =>
      enforceRateLimit(req, 'test-bucket', { limit: 2, windowMs: 60_000 })
    ).toThrow(RateLimitError);
  });

  it('validates currency codes and converts minor units accurately', () => {
    expect(isCurrencyCode('INR')).toBe(true);
    expect(isCurrencyCode('JPY')).toBe(true);
    expect(isCurrencyCode('XYZ')).toBe(false);
    expect(getCurrencyInfo('XYZ').code).toBe('INR');
    expect(toMinorUnits(1200, 'JPY')).toBe(1200);
    expect(toMinorUnits(12.34, 'USD')).toBe(1234);
  });

  it('formats and parses local datetime-local values without throwing on invalid input', () => {
    const formatted = toLocalDateTimeInput('2026-12-08T10:30:00.000Z');
    expect(formatted).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    const roundTripped = fromLocalDateTimeInput(formatted);
    expect(roundTripped).toBe('2026-12-08T10:30:00.000Z');
    expect(fromLocalDateTimeInput('')).toBeNull();
    expect(fromLocalDateTimeInput('not-a-date')).toBeNull();
  });
});
