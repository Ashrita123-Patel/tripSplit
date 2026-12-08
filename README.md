# TripSplit — Collaborative Multi-Stop Trip Planner & Smart Expense Settlement

Built for **GDG IIT Patna × Hack2Skill — TripSplit**.

TripSplit is a mobile-first, multi-user collaborative web app where friend groups plan realistic multi-stop routes with custom travel modes, onboard late joiners or early leavers mid-trip without unfair charges, track shared and fixed upfront expenses in real time, and settle up with interactive charts and a minimized debt-simplification plan.

---

## Core Features

1. **Cute Landing Page & Group Collaboration**
   - Illustrated **Let's go on a TRIP!** postcard landing page (`src/components/ui/CuteTripPoster.tsx`) with custom TripSplit branding (`public/tripsplit-logo.jpg`) and a **Lora Italic** + **JetBrains Mono** typography pairing.
   - Create trips with name, origin, destination, start/end dates, initial travel mode, and base currency (`INR`, `USD`, `EUR`, `GBP`, `SGD`, `AED`, `JPY`).
   - Shareable invite links (`/join/[code]`) and short join codes (`RAJ2026` for the demo trip).
   - Automatic `joined_at` timestamp tracking for late joiners and Admin `left_at` exit marking for early leavers.
   - Two roles: **Trip Admin** (manage members, roles, leave status, trip closure, and late-joiner overrides) and **Member** (collaborate on route stops & expenses).
   - Live multi-user sync via **Supabase Realtime** (`postgres_changes`), polling fallback in local mode, and optimistic concurrency (`version` checks) to prevent lost edits.

2. **Multi-Stop Route Planning**
   - Origin, destination, and unlimited intermediate stops.
   - Insert stops anywhere in the middle of an existing route, edit arrival/departure times, duration, and notes, reorder stops up/down, or remove stops atomically.
   - Per-leg travel mode selector between every two consecutive stops: **Car / Cab**, **Bus**, **Train**, **Flight**, **Bike / 2-Wheeler**, and **Walking**.

3. **Deterministic Expense Tracking & Automatic Splitting**
   - Categories: `stay`, `food`, `transport`, `activities`, `shopping`, `other`.
   - Supports **Equal Split** (among selected or auto-resolved eligible participants) and **Exact Amounts** per person, plus **Fixed / Upfront Costs** (hotel bookings, train tickets, rentals entered in advance).
   - Leaving participants unchecked in **Equal Split** automatically splits equally across all eligible members (`getAutoSplitMemberIds` in `src/lib/finance/eligibility.ts`) — Admins only need to intervene to include a late joiner (**Admin Override**) or exclude someone.
   - All calculations execute in **integer minor units** (paise/cents) in pure TypeScript — never LLM math.

4. **Synced Live Balances, Settlement Payments & Analytics**
   - **Live Running Balances** (`src/components/members/MembersPanel.tsx`), the workspace header badge, and the **Minimized Settlement Plan** (`src/components/analytics/SettlementDashboard.tsx`) stay synced with marked-paid `settlement_payments`.
   - Marking a transfer as **Paid ✓** deducts it from remaining owed balances, updates **Minimized Settlement Plan** to show only remaining transfers, moves settled payments into **Recorded Settlement Payments** (with one-click undo), and shows an **All Settled** badge in Expenses once everyone's net balance reaches zero.
   - Interactive Recharts visualizations: **Category-Wise Breakdown**, **Day-Wise Spending Trend**, and **Who Paid vs. Actually Consumed**.

---

## Extra Features

1. **Interactive Multi-Stop Route Map (`Leaflet` + OpenStreetMap)** — Plots origin, intermediate stops, and destination pins with travel-mode color-coded polylines and leg distance/duration estimates (`src/components/route/RouteMap.tsx`).
2. **Smart Stop Local Tips (`/api/suggestions`)** — Suggests 3 sightseeing spots and 3 local foods for each stop using curated city data (`src/lib/geo/stops.ts`), with optional `GEMINI_API_KEY` integration and automatic fallback (strictly non-financial).
3. **One-Click Settlement Exports** — Copy a formatted text summary or download a full CSV report of expenses and remaining settlement transfers.
4. **Pre-Filled Demo Trip + Perspective Switcher** — Pre-seeded **Rajasthan Trip (Day 1–6)** (`RAJ2026`) matching the hackathon scenario (Aman, Riya, Karan, and Day-4 late joiner Neha) with an **Acting As** switcher and **Reset Demo** button.
5. **Dual Storage Engine (Supabase Cloud + Zero-Config Local Fallback)** — Runs on Supabase PostgreSQL + Realtime in production, and falls back gracefully to `.tripsplit-local-db.json` locally when Supabase keys are omitted.

---

## How Late-Joiner, Rounding & Settlement Logic Works

- **Late-Joiner & Early-Leaver Rule (`src/lib/finance/eligibility.ts`)**:
  - Every member carries `joined_at` and optional `left_at` timestamps (`createTrip` initializes the trip creator at `00:00:00Z` on `start_date`).
  - When adding an expense at `expense_at`, members are eligible by default only if `joined_at <= expense_at` and (`left_at` is null or `expense_at <= left_at`). Date-only expenses compare calendar days cleanly.
  - When no participants are manually selected in **Equal Split**, `getAutoSplitMemberIds` resolves eligible members at `expense_at`, falling back to same-day joiners (still excluding later-day joiners) or the payer for pre-trip bookings.
  - Only a **Trip Admin** can enable an explicit override (`is_explicit_override` / `admin_override_eligibility`) to include a late joiner on an earlier expense or an early leaver on a later expense.
- **Exact Rounding (`src/lib/finance/splits.ts`)**:
  - Decimal inputs convert to integer minor units (`₹100.00 -> 10000`).
  - `computeEqualSplits` distributes `Math.floor(amountMinor / N)` and assigns `+1` minor unit deterministically (non-payers sorted first, then payer) so `SUM(splits) === amountMinor` always holds.
- **Self-Share, Debt Simplification & Paid Settlements (`src/lib/finance/settlement.ts`)**:
  - If the payer is included in `splits`, their net delta is `+(amountMinor - ownShareMinor)` — their own share is never owed to themselves.
  - `computeMemberBalances` factors in marked-paid `settlement_payments` (`net_balance_minor = total_paid_minor - total_consumed_minor + settled_paid_minor - settled_received_minor` when expenses exist).
  - `simplifyDebts` greedily matches largest debtors with largest creditors in integer minor units, collapsing circular debts (`A → B → C → A`) into `<= N - 1` minimum transfers.

---

## Project Structure

```text
├── public/
│   └── tripsplit-logo.jpg              # Custom TripSplit brand logo
├── supabase/
│   ├── schema.sql                      # Tables, RLS policies, atomic stop RPCs, Realtime
│   └── seed.sql                        # Rajasthan Trip (RAJ2026) demo seed
└── src/
    ├── app/
    │   ├── layout.tsx                  # Lora Italic & JetBrains Mono fonts, metadata, icon
    │   ├── globals.css                 # Theme font tokens & Leaflet z-index styling
    │   ├── page.tsx                    # Cute landing page, demo CTA, join-by-code, trip directory
    │   ├── join/[code]/page.tsx        # Invite link onboarding with join timestamp
    │   ├── trip/[id]/page.tsx          # Teal sidebar + white workspace shell (lazy-loaded tabs)
    │   └── api/
    │       ├── demo/reset/route.ts     # Reset RAJ2026 demo data
    │       ├── health/route.ts         # Health check endpoint
    │       ├── suggestions/route.ts    # Curated + optional Gemini stop tips
    │       └── trips/                  # Trips, members, stops, expenses & settlements REST APIs
    ├── components/
    │   ├── analytics/SettlementDashboard.tsx
    │   ├── expenses/ExpensesPanel.tsx & ExpenseModal.tsx
    │   ├── members/MembersPanel.tsx
    │   ├── route/RoutePlanner.tsx & RouteMap.tsx
    │   └── ui/CuteTripPoster.tsx & TravelModeBadge.tsx
    ├── lib/
    │   ├── db/                         # repository.ts, localStore.ts, demoSeed.ts, errors.ts
    │   ├── finance/                    # currency.ts, eligibility.ts, splits.ts, settlement.ts, __tests__/
    │   ├── geo/stops.ts                # Curated city coordinates & leg estimates
    │   └── supabase/                   # Browser & server Supabase clients
    └── types/trip.ts                   # Shared TypeScript interfaces
```

---

## Tech Stack

- **Framework**: Next.js 16.5.1 (App Router, Turbopack, TypeScript, React 19)
- **Styling & Icons**: Tailwind CSS v4, Lucide React, `next/font/google` (`Lora` Italic, `Plus Jakarta Sans`, `JetBrains Mono`)
- **Database & Realtime**: Supabase (PostgreSQL + Realtime + atomic PL/pgSQL RPCs) with local JSON fallback
- **Charts & Maps**: Recharts, Leaflet (OpenStreetMap)
- **Validation & Testing**: Zod, Vitest

---

## Local Setup & Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables (optional for local fallback):**
   ```bash
   cp .env.example .env.local
   ```
   Variables in `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase anon/public key (used only for Realtime Broadcast)
   - `SUPABASE_SERVICE_ROLE_KEY` — Server-only Supabase service-role key (never prefix with `NEXT_PUBLIC_`)
   - `SESSION_SECRET` — Server-only random secret (`>= 32` chars) for HMAC-SHA256 HttpOnly session cookies
   - `ALLOW_DEMO_RESET` *(Optional)* — Set to `"true"` to enable `POST /api/demo/reset` in production (`false` by default in production)
   - `GEMINI_API_KEY` *(Optional)* — Server-only Google Gemini API key for stop sightseeing/food tips (falls back to curated local tips if omitted)

   *(If Supabase env vars are omitted locally, TripSplit automatically stores data in `.tripsplit-local-db.json`. In production, Supabase env vars and `SESSION_SECRET` are required.)*

3. **Initialize Supabase Database (when using Supabase):**
   - Open your Supabase **SQL Editor**.
   - Run [`supabase/schema.sql`](supabase/schema.sql) (or [`supabase/migrations/20261208_security_hardening.sql`](supabase/migrations/20261208_security_hardening.sql) if upgrading an existing database).
   - Run [`supabase/seed.sql`](supabase/seed.sql) to seed the demo trip.

4. **Run tests, dev server, or production build:**
   ```bash
   npm test        # Run Vitest suite (finance & security tests)
   npm run dev     # Start Next.js dev server at http://localhost:3000
   npm run lint    # Run ESLint
   npm run build   # Build for production
   npm start       # Start production server
   ```

---

## Deploying to Vercel

1. Push the repository to GitHub (`.env.local` and `.tripsplit-local-db.json` are gitignored; never commit API keys).
2. Import the project in **Vercel**.
3. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, and optionally `ALLOW_DEMO_RESET` / `GEMINI_API_KEY` in **Project Settings → Environment Variables**.
4. Deploy — Vercel builds and serves the Next.js app automatically.
