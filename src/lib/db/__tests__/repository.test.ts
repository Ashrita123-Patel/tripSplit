import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError, ConflictError, ForbiddenError } from '@/lib/db/errors';
import {
  createExpense,
  createTrip,
  deleteStop,
  insertStop,
  joinTrip,
  reorderStops,
  toggleSettlementPaid,
  updateMember,
  updateStop,
  updateTrip,
} from '@/lib/db/repository';

const DB_FILE_PATH = path.join(process.cwd(), '.tripsplit-local-db.json');

describe('Repository business rules & invariants', () => {
  let originalDbContent: string | null = null;

  beforeAll(() => {
    if (fs.existsSync(DB_FILE_PATH)) {
      originalDbContent = fs.readFileSync(DB_FILE_PATH, 'utf8');
    }
  });

  afterAll(() => {
    if (originalDbContent !== null) {
      fs.writeFileSync(DB_FILE_PATH, originalDbContent, 'utf8');
    } else if (fs.existsSync(DB_FILE_PATH)) {
      fs.unlinkSync(DB_FILE_PATH);
    }
  });

  it('normalizes stop types and enforces minimum 2 stops & optimistic locking', async () => {
    const { bundle } = await createTrip({
      name: 'Route Invariant Trip',
      origin: 'Delhi',
      destination: 'Manali',
      start_date: '2026-12-01',
      end_date: '2026-12-05',
      base_currency: 'INR',
      creator_name: 'Asha',
      initial_travel_mode: 'car',
    });

    const adminId = bundle.members[0].id;
    const afterInsert = await insertStop(bundle.trip.id, {
      name: 'Chandigarh',
      insert_index: 1,
      travel_mode_from_prev: 'car',
      actor_member_id: adminId,
    });

    expect(afterInsert.map((s) => [s.name, s.stop_type])).toEqual([
      ['Delhi', 'origin'],
      ['Chandigarh', 'stop'],
      ['Manali', 'destination'],
    ]);
    expect(afterInsert[0].travel_mode_from_prev).toBeNull();

    // Optimistic conflict when updating stop with stale version
    const middleStop = afterInsert[1];
    const updatedStop = await updateStop(bundle.trip.id, middleStop.id, {
      notes: 'Lunch break',
      expected_version: middleStop.version,
      actor_member_id: adminId,
    });
    expect(updatedStop.version).toBe(middleStop.version + 1);

    await expect(
      updateStop(bundle.trip.id, middleStop.id, {
        notes: 'Stale edit',
        expected_version: middleStop.version,
        actor_member_id: adminId,
      })
    ).rejects.toBeInstanceOf(ConflictError);

    // Reorder stops moves Manali to intermediate and Chandigarh to destination
    const reordered = await reorderStops(
      bundle.trip.id,
      [afterInsert[0].id, afterInsert[2].id, afterInsert[1].id],
      adminId
    );
    expect(reordered.map((s) => [s.name, s.stop_type])).toEqual([
      ['Delhi', 'origin'],
      ['Manali', 'stop'],
      ['Chandigarh', 'destination'],
    ]);

    // Reject incomplete stop set during reorder
    await expect(
      reorderStops(bundle.trip.id, [afterInsert[0].id, afterInsert[1].id], adminId)
    ).rejects.toBeInstanceOf(AppError);

    // Deleting middle stop succeeds; deleting down below 2 stops fails
    const afterDelete = await deleteStop(bundle.trip.id, middleStop.id, adminId);
    expect(afterDelete).toHaveLength(2);
    await expect(
      deleteStop(bundle.trip.id, afterDelete[0].id, adminId)
    ).rejects.toBeInstanceOf(AppError);
  });

  it('enforces last-admin invariant, settlement membership checks, and closed-trip lock', async () => {
    const { bundle } = await createTrip({
      name: 'Member & Lock Test',
      origin: 'Mumbai',
      destination: 'Goa',
      start_date: '2026-12-10',
      end_date: '2026-12-14',
      base_currency: 'INR',
      creator_name: 'Riya',
    });

    const admin = bundle.members[0];
    const joined = await joinTrip(bundle.trip.id, { display_name: 'Kabir' });
    expect(joined.role).toBe('member');

    // Cannot demote or mark-left the only active Admin
    await expect(
      updateMember(bundle.trip.id, admin.id, {
        role: 'member',
        actor_member_id: admin.id,
      })
    ).rejects.toThrow(/at least one active Admin/i);

    await expect(
      updateMember(bundle.trip.id, admin.id, {
        status: 'left',
        actor_member_id: admin.id,
      })
    ).rejects.toThrow(/at least one active Admin/i);

    // Non-admin cannot promote members
    await expect(
      updateMember(bundle.trip.id, joined.id, {
        role: 'admin',
        actor_member_id: joined.id,
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Same-member or cross-trip settlements are rejected
    await expect(
      toggleSettlementPaid(bundle.trip.id, {
        from_member_id: admin.id,
        to_member_id: admin.id,
        amount_minor: 5000,
        is_marked_paid: true,
        actor_member_id: admin.id,
      })
    ).rejects.toThrow(/different trip members/i);

    await expect(
      toggleSettlementPaid(bundle.trip.id, {
        from_member_id: admin.id,
        to_member_id: '99999999-9999-4999-8999-999999999999',
        amount_minor: 5000,
        is_marked_paid: true,
        actor_member_id: admin.id,
      })
    ).rejects.toThrow(/must belong to this trip/i);

    // Closing the trip blocks adding expenses until reopened
    await updateTrip(bundle.trip.id, {
      status: 'closed',
      expected_version: bundle.trip.version,
      actor_member_id: admin.id,
    });

    await expect(
      createExpense(bundle.trip.id, {
        title: 'Blocked Dinner',
        amount_minor: 10000,
        category: 'food',
        expense_at: '2026-12-11T19:00:00Z',
        paid_by_member_id: admin.id,
        split_type: 'equal',
        created_by_member_id: admin.id,
      })
    ).rejects.toThrow(/Reopen the trip/i);
  });
});
