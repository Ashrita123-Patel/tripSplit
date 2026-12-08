-- TripSplit Demo Seed: "Rajasthan Trip (Day 1–6)"
-- Matches the illustrative scenario in Section 9 of the problem statement.
-- Safe to re-run: deletes existing demo trip with fixed UUID first.

DO $$
DECLARE
  v_trip_id uuid := '11111111-1111-4111-8111-111111111111';
  v_aman_id uuid := '22222222-2222-4222-8222-222222222201';
  v_riya_id uuid := '22222222-2222-4222-8222-222222222202';
  v_karan_id uuid := '22222222-2222-4222-8222-222222222203';
  v_neha_id uuid := '22222222-2222-4222-8222-222222222204';
  v_exp_hotel uuid := '33333333-3333-4333-8333-333333333301';
  v_exp_dinner uuid := '33333333-3333-4333-8333-333333333302';
  v_exp_train uuid := '33333333-3333-4333-8333-333333333303';
  v_exp_scooter uuid := '33333333-3333-4333-8333-333333333304';
  v_exp_lunch uuid := '33333333-3333-4333-8333-333333333305';
BEGIN
  DELETE FROM trips WHERE id = v_trip_id OR join_code = 'RAJ2026';

  INSERT INTO trips (id, name, origin, destination, start_date, end_date, base_currency, join_code, status, is_demo)
  VALUES (
    v_trip_id,
    'Rajasthan Trip (Day 1–6)',
    'Delhi',
    'Udaipur',
    '2026-12-01',
    '2026-12-06',
    'INR',
    'RAJ2026',
    'active',
    true
  );

  -- Members (Aman, Riya, Karan join Day 1; Neha joins Day 4)
  INSERT INTO trip_members (id, trip_id, display_name, role, status, joined_at, avatar_color) VALUES
    (v_aman_id,  v_trip_id, 'Aman',  'admin',  'active', '2026-12-01T08:00:00Z', '#4F46E5'),
    (v_riya_id,  v_trip_id, 'Riya',  'member', 'active', '2026-12-01T08:05:00Z', '#059669'),
    (v_karan_id, v_trip_id, 'Karan', 'member', 'active', '2026-12-01T08:10:00Z', '#D97706'),
    (v_neha_id,  v_trip_id, 'Neha',  'member', 'active', '2026-12-04T09:00:00Z', '#E11D48');

  -- Multi-stop route: Delhi -> Jaipur -> Ajmer (inserted mid-route) -> Pushkar -> Udaipur
  INSERT INTO trip_stops (trip_id, order_index, name, stop_type, travel_mode_from_prev, arrival_at, departure_at, duration_minutes, notes, lat, lng) VALUES
    (v_trip_id, 0, 'Delhi',   'origin',      NULL,    '2026-12-01T06:00:00Z', '2026-12-01T06:30:00Z', 30,   'Meet at New Delhi Railway Station (Ajmeri Gate side)', 28.6139, 77.2090),
    (v_trip_id, 1, 'Jaipur',  'stop',        'train', '2026-12-01T11:15:00Z', '2026-12-03T09:00:00Z', 2745, 'Hawa Mahal, Amber Fort & Dal Baati dinner at Chokhi Dhani', 26.9124, 75.7873),
    (v_trip_id, 2, 'Ajmer',   'stop',        'cab',   '2026-12-03T11:30:00Z', '2026-12-03T15:00:00Z', 210,  'Added mid-trip: Ana Sagar Lake & quick kachori stop', 26.4499, 74.6399),
    (v_trip_id, 3, 'Pushkar', 'stop',        'cab',   '2026-12-03T15:45:00Z', '2026-12-04T18:00:00Z', 1575, 'Neha joins here on Day 4 morning; evening ghat walk & sunset cafe', 26.4897, 74.5511),
    (v_trip_id, 4, 'Udaipur', 'destination', 'bus',   '2026-12-05T06:30:00Z', '2026-12-06T20:00:00Z', 2250, 'City Palace, Lake Pichola boat ride & farewell dinner', 24.5854, 73.7125);

  -- Note: schema uses 'car' for car/cab; fix travel_mode_from_prev to 'car'
  UPDATE trip_stops SET travel_mode_from_prev = 'car' WHERE trip_id = v_trip_id AND travel_mode_from_prev = 'cab';

  -- Expenses (stored in paise: INR * 100)
  -- 1. Jaipur Hotel Booking (fixed upfront ₹9,000, Day 1, Aman paid, Aman/Riya/Karan)
  INSERT INTO expenses (id, trip_id, title, amount_minor, category, expense_at, paid_by_member_id, split_type, is_fixed_upfront, notes, created_by_member_id)
  VALUES (v_exp_hotel, v_trip_id, 'Jaipur Heritage Hotel (Fixed Booking)', 900000, 'stay', '2026-12-01T12:00:00Z', v_aman_id, 'equal', true, 'Pre-booked 2-night stay before Neha joined', v_aman_id);

  INSERT INTO expense_splits (expense_id, member_id, share_minor) VALUES
    (v_exp_hotel, v_aman_id, 300000),
    (v_exp_hotel, v_riya_id, 300000),
    (v_exp_hotel, v_karan_id, 300000);

  -- 2. Delhi -> Jaipur Train Tickets (₹2,700, Day 1, Aman paid, Aman/Riya/Karan)
  INSERT INTO expenses (id, trip_id, title, amount_minor, category, expense_at, paid_by_member_id, split_type, is_fixed_upfront, notes, created_by_member_id)
  VALUES (v_exp_train, v_trip_id, 'Shatabdi Express Tickets (Delhi → Jaipur)', 270000, 'transport', '2026-12-01T06:30:00Z', v_aman_id, 'equal', true, '3 AC Chair Car seats', v_aman_id);

  INSERT INTO expense_splits (expense_id, member_id, share_minor) VALUES
    (v_exp_train, v_aman_id, 90000),
    (v_exp_train, v_riya_id, 90000),
    (v_exp_train, v_karan_id, 90000);

  -- 3. Jaipur Dinner on Day 2 (₹2,400, Riya paid, Aman/Riya/Karan)
  INSERT INTO expenses (id, trip_id, title, amount_minor, category, expense_at, paid_by_member_id, split_type, is_fixed_upfront, notes, created_by_member_id)
  VALUES (v_exp_dinner, v_trip_id, 'Jaipur Traditional Thali Dinner', 240000, 'food', '2026-12-02T20:30:00Z', v_riya_id, 'equal', false, 'Day 2 dinner — Neha not charged (joined Day 4)', v_riya_id);

  INSERT INTO expense_splits (expense_id, member_id, share_minor) VALUES
    (v_exp_dinner, v_aman_id, 80000),
    (v_exp_dinner, v_riya_id, 80000),
    (v_exp_dinner, v_karan_id, 80000);

  -- 4. Pushkar Scooter Rental on Day 4 (₹1,200, Karan paid, all 4 including Neha)
  INSERT INTO expenses (id, trip_id, title, amount_minor, category, expense_at, paid_by_member_id, split_type, is_fixed_upfront, notes, created_by_member_id)
  VALUES (v_exp_scooter, v_trip_id, 'Pushkar Scooter Rentals (2 Scooters)', 120000, 'transport', '2026-12-04T11:00:00Z', v_karan_id, 'equal', false, 'Neha joined Day 4 morning and is included', v_karan_id);

  INSERT INTO expense_splits (expense_id, member_id, share_minor) VALUES
    (v_exp_scooter, v_aman_id, 30000),
    (v_exp_scooter, v_riya_id, 30000),
    (v_exp_scooter, v_karan_id, 30000),
    (v_exp_scooter, v_neha_id, 30000);

  -- 5. Udaipur Lakeside Cafe on Day 5 (₹1,800, Neha paid, all 4)
  INSERT INTO expenses (id, trip_id, title, amount_minor, category, expense_at, paid_by_member_id, split_type, is_fixed_upfront, notes, created_by_member_id)
  VALUES (v_exp_lunch, v_trip_id, 'Udaipur Lakeside Sunset Lunch', 180000, 'food', '2026-12-05T13:30:00Z', v_neha_id, 'equal', false, 'Creates multi-way balances resolved cleanly in settlement', v_neha_id);

  INSERT INTO expense_splits (expense_id, member_id, share_minor) VALUES
    (v_exp_lunch, v_aman_id, 45000),
    (v_exp_lunch, v_riya_id, 45000),
    (v_exp_lunch, v_karan_id, 45000),
    (v_exp_lunch, v_neha_id, 45000);
END $$;
