export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'SGD' | 'AED' | 'JPY';

export type TravelMode = 'car' | 'bus' | 'train' | 'flight' | 'bike' | 'walking';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'exact';

export type MemberRole = 'admin' | 'member';

export type MemberStatus = 'active' | 'left';

export type TripStatus = 'active' | 'closed';

export type StopType = 'origin' | 'stop' | 'destination';

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  base_currency: CurrencyCode;
  join_code: string;
  status: TripStatus;
  is_demo: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface TripMember {
  id: string;
  trip_id: string;
  display_name: string;
  role: MemberRole;
  status: MemberStatus;
  joined_at: string;
  left_at: string | null;
  avatar_color: string;
  version: number;
  created_at: string;
}

export interface TripStop {
  id: string;
  trip_id: string;
  order_index: number;
  name: string;
  stop_type: StopType;
  travel_mode_from_prev: TravelMode | null;
  arrival_at: string | null;
  departure_at: string | null;
  duration_minutes: number | null;
  notes: string;
  lat: number | null;
  lng: number | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  member_id: string;
  share_minor: number;
  is_explicit_override: boolean;
}

export interface Expense {
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number;
  category: ExpenseCategory;
  expense_at: string;
  paid_by_member_id: string;
  split_type: SplitType;
  is_fixed_upfront: boolean;
  admin_override_eligibility: boolean;
  notes: string;
  created_by_member_id: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  splits: ExpenseSplit[];
}

export interface SettlementPayment {
  id: string;
  trip_id: string;
  from_member_id: string;
  to_member_id: string;
  amount_minor: number;
  is_marked_paid: boolean;
  paid_at: string | null;
}

export interface TripBundle {
  trip: Trip;
  members: TripMember[];
  stops: TripStop[];
  expenses: Expense[];
  settlement_payments: SettlementPayment[];
  storage_mode: 'supabase' | 'local';
  current_member_id?: string | null;
}

export interface InvitePreview {
  trip: Pick<
    Trip,
    | 'id'
    | 'name'
    | 'origin'
    | 'destination'
    | 'start_date'
    | 'end_date'
    | 'base_currency'
    | 'join_code'
    | 'status'
    | 'is_demo'
  >;
  stop_names: string[];
  member_count: number;
  current_member: TripMember | null;
  demo_members?: TripMember[];
}
