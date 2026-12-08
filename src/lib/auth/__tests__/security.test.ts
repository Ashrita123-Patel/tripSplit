import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_SESSION_TOKEN_LENGTH,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionPayload,
  verifySessionToken,
} from '@/lib/auth/session';
import { resetRateLimitsForTests } from '@/lib/api/rateLimit';
import { resetDemoTrip } from '@/lib/db/repository';
import { DEMO_TRIP_ID } from '@/lib/db/demoSeed';
import { GET as getTrips, POST as postTrips } from '@/app/api/trips/route';
import { GET as getTripById, PATCH as patchTripById } from '@/app/api/trips/[id]/route';
import { POST as postMember, PATCH as patchMember } from '@/app/api/trips/[id]/members/route';
import {
  POST as postExpense,
  DELETE as deleteExpenseRoute,
} from '@/app/api/trips/[id]/expenses/route';
import { POST as postDemoActAs } from '@/app/api/demo/act-as/route';

const DB_FILE_PATH = path.join(process.cwd(), '.tripsplit-local-db.json');

function extractCookieValue(setCookieHeader: string | null): string {
  if (!setCookieHeader) throw new Error('Expected Set-Cookie header');
  const prefix = `${SESSION_COOKIE_NAME}=`;
  const idx = setCookieHeader.indexOf(prefix);
  if (idx === -1) throw new Error('Session cookie missing in Set-Cookie');
  const rest = setCookieHeader.slice(idx + prefix.length);
  const semi = rest.indexOf(';');
  return semi === -1 ? rest : rest.slice(0, semi);
}

describe('Signed session tokens', () => {
  const secret = 'test-secret-with-at-least-32-characters-12345';

  it('signs and verifies valid session payloads', () => {
    const tripId = '11111111-1111-4111-8111-111111111111';
    const memberId = '22222222-2222-4222-8222-222222222201';
    const token = signSessionPayload({ [tripId]: memberId }, { secret, nowSeconds: 1000 });
    const verified = verifySessionToken(token, { secret, nowSeconds: 1010 });
    expect(verified?.m).toEqual({ [tripId]: memberId });
  });

  it('rejects forged, tampered, expired, future-issued, overlong, and unbounded tokens', () => {
    const tripId = '11111111-1111-4111-8111-111111111111';
    const memberId = '22222222-2222-4222-8222-222222222201';
    const token = signSessionPayload({ [tripId]: memberId }, { secret, nowSeconds: 1000, ttlSeconds: 60 });

    // Plain UUID
    expect(verifySessionToken(memberId, { secret, nowSeconds: 1010 })).toBeNull();

    // Tampered payload
    const [payloadB64, sig] = token.split('.');
    const fakePayload = Buffer.from(
      JSON.stringify({ v: 1, m: { [tripId]: '22222222-2222-4222-8222-222222222299' }, iat: 1000, exp: 2000 })
    ).toString('base64url');
    expect(verifySessionToken(`${fakePayload}.${sig}`, { secret, nowSeconds: 1010 })).toBeNull();

    // Tampered signature
    expect(verifySessionToken(`${payloadB64}.invalid-sig`, { secret, nowSeconds: 1010 })).toBeNull();

    // Expired
    expect(verifySessionToken(token, { secret, nowSeconds: 1061 })).toBeNull();

    // Future-issued token (> 60s skew)
    const futureToken = signSessionPayload({ [tripId]: memberId }, { secret, nowSeconds: 2000 });
    expect(verifySessionToken(futureToken, { secret, nowSeconds: 1000 })).toBeNull();

    // Excessively long token
    expect(verifySessionToken('a'.repeat(MAX_SESSION_TOKEN_LENGTH + 1), { secret, nowSeconds: 1010 })).toBeNull();

    // Excessive expiry bound (> 30 days)
    const longLivedPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        m: { [tripId]: memberId },
        iat: 1000,
        exp: 1000 + SESSION_TTL_SECONDS + 3600,
      })
    ).toString('base64url');
    const longLivedSig = crypto.createHmac('sha256', secret).update(longLivedPayload).digest('base64url');
    expect(verifySessionToken(`${longLivedPayload}.${longLivedSig}`, { secret, nowSeconds: 1010 })).toBeNull();
  });
});

describe('API authentication, CSRF, authorization & privilege escalation protections', () => {
  let originalDbContent: string | null = null;

  beforeAll(() => {
    process.env.SESSION_SECRET = 'vitest-tripsplit-session-secret-0123456789abcdef';
    if (fs.existsSync(DB_FILE_PATH)) {
      originalDbContent = fs.readFileSync(DB_FILE_PATH, 'utf8');
    }
  });

  afterAll(() => {
    const g = globalThis as unknown as { __tripsplitLocalDb?: unknown };
    delete g.__tripsplitLocalDb;
    if (originalDbContent !== null) {
      fs.writeFileSync(DB_FILE_PATH, originalDbContent, 'utf8');
    } else if (fs.existsSync(DB_FILE_PATH)) {
      fs.unlinkSync(DB_FILE_PATH);
    }
  });

  beforeEach(() => {
    resetRateLimitsForTests();
  });

  it('enforces trip membership, blocks forged headers, blocks CSRF, and blocks unauthorized role escalation', async () => {
    // 1. Create Trip A as Admin "Alice"
    const createResA = await postTrips(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({
          name: 'Security Audit Trip A',
          origin: 'Delhi',
          destination: 'Jaipur',
          start_date: '2026-12-01',
          end_date: '2026-12-05',
          base_currency: 'INR',
          creator_name: 'Alice',
        }),
      })
    );
    expect(createResA.status).toBe(201);
    const adminCookieA = extractCookieValue(createResA.headers.get('set-cookie'));
    const dataA = await createResA.json();
    const tripAId: string = dataA.bundle.trip.id;
    const adminAId: string = dataA.creator_member.id;

    // 2. CSRF protection blocks cross-origin and missing-origin cookie mutations
    const crossOriginPatch = await patchTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example',
          Cookie: `${SESSION_COOKIE_NAME}=${adminCookieA}`,
        },
        body: JSON.stringify({ status: 'closed' }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(crossOriginPatch.status).toBe(403);

    const crossSiteFetchMeta = await patchTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          'Sec-Fetch-Site': 'cross-site',
          Cookie: `${SESSION_COOKIE_NAME}=${adminCookieA}`,
        },
        body: JSON.stringify({ status: 'closed' }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(crossSiteFetchMeta.status).toBe(403);

    const missingOriginPatch = await patchTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${adminCookieA}`,
        },
        body: JSON.stringify({ status: 'closed' }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(missingOriginPatch.status).toBe(403);

    // 3. Unauthenticated user cannot guess tripAId to read or modify it
    const unauthGet = await getTripById(
      new Request(`http://localhost/api/trips/${tripAId}`),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(unauthGet.status).toBe(401);

    // 4. Forged x-member-id & actor_member_id without valid signed cookie is rejected
    const forgedPatch = await patchTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          'x-member-id': adminAId,
        },
        body: JSON.stringify({
          status: 'closed',
          actor_member_id: adminAId,
        }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(forgedPatch.status).toBe(401);

    // 5. Demo persona switching cannot impersonate members on real trips
    const demoSwitchRealTrip = await postDemoActAs(
      new Request('http://localhost/api/demo/act-as', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({ trip_id: tripAId, member_id: adminAId }),
      })
    );
    expect(demoSwitchRealTrip.status).toBe(403);

    // 6. Signed session for a non-existent member UUID is rejected and omitted from listTrips
    const deletedMemberToken = signSessionPayload({
      [tripAId]: '99999999-9999-4999-8999-999999999999',
    });
    const staleGet = await getTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${deletedMemberToken}` },
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(staleGet.status).toBe(403);

    const staleList = await getTrips(
      new Request('http://localhost/api/trips', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${deletedMemberToken}` },
      })
    );
    const staleListData = await staleList.json();
    expect(staleListData.trips.some((t: { id: string }) => t.id === tripAId)).toBe(false);

    // 7. Public join ignores requested `role: "admin"` and assigns `role: "member"`
    const joinResB = await postMember(
      new Request(`http://localhost/api/trips/${tripAId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({
          display_name: 'Bob',
          joined_at: '2026-12-04T10:00:00.000Z',
          role: 'admin',
        }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(joinResB.status).toBe(201);
    const memberCookieB = extractCookieValue(joinResB.headers.get('set-cookie'));
    const bobData = await joinResB.json();
    expect(bobData.member.role).toBe('member');
    const bobId: string = bobData.member.id;

    // 8. Joining with existing admin's display name is rejected (prevents takeover)
    const hijackRes = await postMember(
      new Request(`http://localhost/api/trips/${tripAId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({ display_name: 'Alice' }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(hijackRes.status).toBe(409);

    // 9. Member Bob cannot promote himself to admin or close the trip
    const selfPromoteRes = await patchMember(
      new Request(`http://localhost/api/trips/${tripAId}/members`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          Cookie: `${SESSION_COOKIE_NAME}=${memberCookieB}`,
          'x-member-id': adminAId,
        },
        body: JSON.stringify({
          member_id: bobId,
          role: 'admin',
          actor_member_id: adminAId,
        }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(selfPromoteRes.status).toBe(403);

    const memberCloseTrip = await patchTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          Cookie: `${SESSION_COOKIE_NAME}=${memberCookieB}`,
        },
        body: JSON.stringify({ status: 'closed' }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(memberCloseTrip.status).toBe(403);

    // 10. Member Bob cannot override late-joiner eligibility on an earlier expense
    const badOverrideRes = await postExpense(
      new Request(`http://localhost/api/trips/${tripAId}/expenses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          Cookie: `${SESSION_COOKIE_NAME}=${memberCookieB}`,
        },
        body: JSON.stringify({
          title: 'Day 1 Hotel',
          amount_minor: 200000,
          category: 'stay',
          expense_at: '2026-12-01T15:00:00.000Z',
          paid_by_member_id: adminAId,
          split_type: 'equal',
          participant_ids: [adminAId, bobId],
        }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(badOverrideRes.status).toBe(403);

    // 11. Admin Alice CAN create an earlier expense with explicit override for late joiner Bob
    const adminExpRes = await postExpense(
      new Request(`http://localhost/api/trips/${tripAId}/expenses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          Cookie: `${SESSION_COOKIE_NAME}=${adminCookieA}`,
        },
        body: JSON.stringify({
          title: 'Day 1 Hotel',
          amount_minor: 200000,
          category: 'stay',
          expense_at: '2026-12-01T15:00:00.000Z',
          paid_by_member_id: adminAId,
          split_type: 'equal',
          admin_override_eligibility: true,
          participant_ids: [adminAId, bobId],
          override_member_ids: [bobId],
        }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(adminExpRes.status).toBe(201);
    const createdExp = await adminExpRes.json();
    expect(createdExp.expense.admin_override_eligibility).toBe(true);

    // 12. Member of Trip B cannot read, delete, or be injected into Trip A
    const createResB = await postTrips(
      new Request('http://localhost/api/trips', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
        },
        body: JSON.stringify({
          name: 'Trip B Private',
          origin: 'Mumbai',
          destination: 'Goa',
          start_date: '2026-12-01',
          end_date: '2026-12-03',
          base_currency: 'INR',
          creator_name: 'Charlie',
        }),
      })
    );
    const cookieB = extractCookieValue(createResB.headers.get('set-cookie'));
    const dataB = await createResB.json();
    const charlieId: string = dataB.creator_member.id;

    const crossTripGet = await getTripById(
      new Request(`http://localhost/api/trips/${tripAId}`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${cookieB}` },
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(crossTripGet.status).toBe(401);

    const crossTripDelete = await deleteExpenseRoute(
      new Request(`http://localhost/api/trips/${tripAId}/expenses?expense_id=${createdExp.expense.id}`, {
        method: 'DELETE',
        headers: {
          Origin: 'http://localhost',
          Cookie: `${SESSION_COOKIE_NAME}=${cookieB}`,
        },
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(crossTripDelete.status).toBe(401);

    const crossTripInject = await postExpense(
      new Request(`http://localhost/api/trips/${tripAId}/expenses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost',
          Cookie: `${SESSION_COOKIE_NAME}=${adminCookieA}`,
        },
        body: JSON.stringify({
          title: 'Cross-trip IDOR',
          amount_minor: 5000,
          category: 'food',
          expense_at: '2026-12-05T12:00:00.000Z',
          paid_by_member_id: charlieId,
          split_type: 'equal',
          participant_ids: [adminAId],
        }),
      }),
      { params: Promise.resolve({ id: tripAId }) }
    );
    expect(crossTripInject.status).toBe(400);
  });

  it('keeps demo seed idempotent under concurrent resets', async () => {
    const [b1, b2] = await Promise.all([resetDemoTrip(), resetDemoTrip()]);
    expect(b1.trip.id).toBe(DEMO_TRIP_ID);
    expect(b2.trip.id).toBe(DEMO_TRIP_ID);
    expect(b1.members).toHaveLength(4);
    expect(b2.expenses).toHaveLength(5);
  });
});
