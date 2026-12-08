'use client';

import {
  Bike,
  BedDouble,
  Bus,
  Car,
  Compass,
  Footprints,
  MoreHorizontal,
  Plane,
  ShoppingBag,
  TrainFront,
  Utensils,
} from 'lucide-react';
import type { ExpenseCategory, TravelMode } from '@/types/trip';

export const TRAVEL_MODE_META: Record<
  TravelMode,
  { label: string; colorClass: string; hex: string }
> = {
  car: { label: 'Car / Cab', colorClass: 'bg-[#FEF5CC] text-[#8E6A06] border-[#F6DF78]', hex: '#E0AE14' },
  bus: { label: 'Bus', colorClass: 'bg-[#DDF3F8] text-[#146B84] border-[#B6E4F0]', hex: '#0284C7' },
  train: { label: 'Train', colorClass: 'bg-[#DFF4F2] text-[#15827F] border-[#B4E5E2]', hex: '#1B9C99' },
  flight: { label: 'Flight', colorClass: 'bg-[#FCE8EE] text-[#A83857] border-[#F6BBC6]', hex: '#DB5B7E' },
  bike: { label: 'Bike / 2-Wheeler', colorClass: 'bg-[#E5F7EF] text-[#177A56] border-[#B7EAD3]', hex: '#1B9C99' },
  walking: { label: 'Walking', colorClass: 'bg-[#EEF2FA] text-[#161E46] border-[#D4DFEE]', hex: '#4B5A8E' },
};

export function TravelModeIcon({ mode, className = 'w-4 h-4' }: { mode: TravelMode; className?: string }) {
  switch (mode) {
    case 'car':
      return <Car className={className} />;
    case 'bus':
      return <Bus className={className} />;
    case 'train':
      return <TrainFront className={className} />;
    case 'flight':
      return <Plane className={className} />;
    case 'bike':
      return <Bike className={className} />;
    case 'walking':
      return <Footprints className={className} />;
  }
}

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; colorClass: string; chartColor: string }
> = {
  stay: { label: 'Stay', colorClass: 'bg-[#DFF4F2] text-[#15827F] border-[#B4E5E2]', chartColor: '#1B9C99' },
  food: { label: 'Food', colorClass: 'bg-[#FCE8EE] text-[#A83857] border-[#F6BBC6]', chartColor: '#F29BB0' },
  transport: { label: 'Transport', colorClass: 'bg-[#DDF3F8] text-[#146B84] border-[#B6E4F0]', chartColor: '#7ACCE0' },
  activities: { label: 'Activities', colorClass: 'bg-[#FEF5CC] text-[#8E6A06] border-[#F6DF78]', chartColor: '#FBE067' },
  shopping: { label: 'Shopping', colorClass: 'bg-[#EEF1FB] text-[#161E46] border-[#CFD8EE]', chartColor: '#4E5D94' },
  other: { label: 'Other', colorClass: 'bg-slate-100 text-[#6D7593] border-slate-200', chartColor: '#94A3B8' },
};

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: ExpenseCategory;
  className?: string;
}) {
  switch (category) {
    case 'stay':
      return <BedDouble className={className} />;
    case 'food':
      return <Utensils className={className} />;
    case 'transport':
      return <Car className={className} />;
    case 'activities':
      return <Compass className={className} />;
    case 'shopping':
      return <ShoppingBag className={className} />;
    case 'other':
      return <MoreHorizontal className={className} />;
  }
}
