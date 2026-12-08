import fs from 'node:fs';
import path from 'node:path';
import type {
  Expense,
  SettlementPayment,
  Trip,
  TripBundle,
  TripMember,
  TripStop,
} from '@/types/trip';
import { createDemoSeedData, DEMO_TRIP_ID } from './demoSeed';

interface LocalDbSchema {
  trips: Trip[];
  members: TripMember[];
  stops: TripStop[];
  expenses: Expense[];
  settlement_payments: SettlementPayment[];
}

const DB_FILE_PATH = path.join(process.cwd(), '.tripsplit-local-db.json');

// Global singleton for serverless/dev hot-reload safety
const globalForDb = globalThis as unknown as {
  __tripsplitLocalDb?: LocalDbSchema;
};

function createInitialLocalDb(): LocalDbSchema {
  const demo = createDemoSeedData();
  return {
    trips: [demo.trip],
    members: [...demo.members],
    stops: [...demo.stops],
    expenses: [...demo.expenses],
    settlement_payments: [...demo.settlement_payments],
  };
}

export function readLocalDb(): LocalDbSchema {
  if (!globalForDb.__tripsplitLocalDb) {
    try {
      if (fs.existsSync(DB_FILE_PATH)) {
        const raw = fs.readFileSync(DB_FILE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as LocalDbSchema;
        if (Array.isArray(parsed.trips)) {
          globalForDb.__tripsplitLocalDb = parsed;
        }
      }
    } catch {
      // Ignore read errors and fall back to fresh seed
    }
    if (!globalForDb.__tripsplitLocalDb) {
      globalForDb.__tripsplitLocalDb = createInitialLocalDb();
      persistLocalDb(globalForDb.__tripsplitLocalDb);
    }
  }
  return globalForDb.__tripsplitLocalDb;
}

export function persistLocalDb(db: LocalDbSchema): void {
  globalForDb.__tripsplitLocalDb = db;
  try {
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(db, null, 2), 'utf8');
  } catch {
    // Graceful no-op on read-only serverless filesystems
  }
}

export function resetDemoInLocalDb(): TripBundle {
  const db = readLocalDb();
  const demo = createDemoSeedData();

  db.trips = [demo.trip, ...db.trips.filter((t) => t.id !== DEMO_TRIP_ID && t.join_code !== demo.trip.join_code)];
  db.members = [...demo.members, ...db.members.filter((m) => m.trip_id !== DEMO_TRIP_ID)];
  db.stops = [...demo.stops, ...db.stops.filter((s) => s.trip_id !== DEMO_TRIP_ID)];
  db.expenses = [...demo.expenses, ...db.expenses.filter((e) => e.trip_id !== DEMO_TRIP_ID)];
  db.settlement_payments = [
    ...demo.settlement_payments,
    ...db.settlement_payments.filter((p) => p.trip_id !== DEMO_TRIP_ID),
  ];

  persistLocalDb(db);
  return {
    ...demo,
    storage_mode: 'local',
  };
}
