import crypto from 'node:crypto';
import type { NextResponse } from 'next/server';
import { ServiceUnavailableError } from '@/lib/db/errors';

export const SESSION_COOKIE_NAME = 'tripsplit_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const MAX_CLOCK_SKEW_SECONDS = 60;
export const MAX_SESSION_TOKEN_LENGTH = 4096;
const MAX_STORED_TRIPS = 25;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TripSessionPayload {
  v: 1;
  /** Map of tripId -> verified memberId */
  m: Record<string, string>;
  iat: number;
  exp: number;
}

const globalForSession = globalThis as unknown as {
  __tripsplitDevSessionSecret?: string;
};

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

export function getSessionSecret(overrideSecret?: string): string {
  const configured = overrideSecret ?? process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (isProductionEnv() && !overrideSecret) {
    throw new ServiceUnavailableError(
      'Server session secret is missing or too short (SESSION_SECRET must be at least 32 characters).',
      'SESSION_CONFIG_ERROR'
    );
  }
  if (configured && configured.length > 0) {
    return configured;
  }
  if (!globalForSession.__tripsplitDevSessionSecret) {
    globalForSession.__tripsplitDevSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForSession.__tripsplitDevSessionSecret;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signData(encodedPayload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

export function signSessionPayload(
  memberships: Record<string, string>,
  options?: { secret?: string; nowSeconds?: number; ttlSeconds?: number }
): string {
  const secret = getSessionSecret(options?.secret);
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = Math.max(1, Math.min(options?.ttlSeconds ?? SESSION_TTL_SECONDS, SESSION_TTL_SECONDS));

  const entries = Object.entries(memberships).filter(
    ([tripId, memberId]) => UUID_REGEX.test(tripId) && UUID_REGEX.test(memberId)
  );
  const trimmed = entries.slice(-MAX_STORED_TRIPS);

  const payload: TripSessionPayload = {
    v: 1,
    m: Object.fromEntries(trimmed),
    iat: now,
    exp: now + ttl,
  };

  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = signData(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number }
): TripSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  if (token.length > MAX_SESSION_TOKEN_LENGTH) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  // Reject tokens with extra dots
  if (token.indexOf('.', dotIdx + 1) !== -1) return null;

  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || !/^[A-Za-z0-9_-]+$/.test(providedSig)) {
    return null;
  }

  let secret: string;
  try {
    secret = getSessionSecret(options?.secret);
  } catch {
    return null;
  }

  const expectedSig = signData(encoded, secret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as Partial<TripSessionPayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      !Number.isFinite(parsed.exp) ||
      parsed.iat <= 0 ||
      parsed.exp <= parsed.iat ||
      !parsed.m ||
      typeof parsed.m !== 'object' ||
      Array.isArray(parsed.m)
    ) {
      return null;
    }

    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    // Reject future-issued tokens beyond allowed clock skew
    if (parsed.iat > now + MAX_CLOCK_SKEW_SECONDS) return null;
    // Enforce upper bound on token lifetime (no multi-year / infinite tokens)
    if (parsed.exp - parsed.iat > SESSION_TTL_SECONDS + MAX_CLOCK_SKEW_SECONDS) return null;
    // Reject expired tokens
    if (parsed.exp <= now) return null;

    const entries = Object.entries(parsed.m);
    if (entries.length > MAX_STORED_TRIPS) return null;

    const cleanMemberships: Record<string, string> = {};
    for (const [tripId, memberId] of entries) {
      if (
        typeof memberId === 'string' &&
        UUID_REGEX.test(tripId) &&
        UUID_REGEX.test(memberId)
      ) {
        cleanMemberships[tripId] = memberId;
      }
    }

    return {
      v: 1,
      m: cleanMemberships,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookiesFromHeader(cookieHeader: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader || cookieHeader.length > MAX_SESSION_TOKEN_LENGTH * 2) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function getSessionMemberships(req: Request): Record<string, string> {
  const cookies = parseCookiesFromHeader(req.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  const verified = verifySessionToken(token);
  return verified?.m ?? {};
}

export function getVerifiedMemberIdForTrip(req: Request, tripId: string): string | null {
  if (!UUID_REGEX.test(tripId)) return null;
  const memberships = getSessionMemberships(req);
  return memberships[tripId] ?? null;
}

function shouldUseSecureCookie(req: Request): boolean {
  if (process.env.NODE_ENV === 'production') {
    const proto = req.headers.get('x-forwarded-proto');
    if (proto) return proto === 'https';
    try {
      return new URL(req.url).protocol === 'https:';
    } catch {
      return true;
    }
  }
  return false;
}

export function setTripSessionCookie(
  res: NextResponse,
  req: Request,
  tripId: string,
  memberId: string
): NextResponse {
  const current = getSessionMemberships(req);
  const updated: Record<string, string> = {};
  for (const [k, v] of Object.entries(current)) {
    if (k !== tripId) updated[k] = v;
  }
  updated[tripId] = memberId;

  const token = signSessionPayload(updated);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: shouldUseSecureCookie(req),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
