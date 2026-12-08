'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CurrencyCode } from '@/types/trip';
import { formatMinorCurrency, toMinorUnits } from '@/lib/finance/currency';

export interface CategoryChartDatum {
  name: string;
  value: number;
  color: string;
  percentage: number;
}

export interface DayChartDatum {
  date: string;
  amount: number;
}

export interface PaidVsConsumedDatum {
  name: string;
  Paid: number;
  Consumed: number;
}

interface SettlementChartsProps {
  currency: CurrencyCode;
  categoryChartData: CategoryChartDatum[];
  dayChartData: DayChartDatum[];
  paidVsConsumedData: PaidVsConsumedDatum[];
}

export default function SettlementCharts({
  currency,
  categoryChartData,
  dayChartData,
  paidVsConsumedData,
}: SettlementChartsProps) {
  const peakDaySpend = dayChartData.reduce((max, d) => Math.max(max, d.amount), 0);
  const formatTooltipValue = (val: unknown) =>
    formatMinorCurrency(toMinorUnits(Number(val) || 0, currency), currency);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Category Breakdown */}
      <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
        <h3 className="text-base font-extrabold text-[#161E46]">Category-Wise Breakdown</h3>
        <div className="mt-3 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={categoryChartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={88}
                paddingAngle={3}
              >
                {categoryChartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip formatter={formatTooltipValue} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Day-wise Spending Trend */}
      <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)]">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#161E46]">Day-Wise Spending Trend</h3>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-[#6D7593]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FBE067]" /> Peak Day
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D2F0F7]" /> Other Days
            </span>
          </div>
        </div>
        <div className="mt-3 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dayChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF5F8" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={formatTooltipValue} />
              <Bar dataKey="amount" name="Spend" radius={[8, 8, 8, 8]} maxBarSize={36}>
                {dayChartData.map((entry, idx) => (
                  <Cell
                    key={`${entry.date}-${idx}`}
                    fill={entry.amount === peakDaySpend ? '#FBE067' : '#D2F0F7'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Paid vs Consumed per Person */}
      <div className="rounded-2xl border border-[#E6EFF3] bg-white p-5 shadow-[0_6px_20px_rgba(22,30,70,0.03)] lg:col-span-2">
        <h3 className="text-base font-extrabold text-[#161E46]">
          Who Paid vs. Actually Consumed
        </h3>
        <p className="text-xs text-[#6D7593]">
          Compares each member’s out-of-pocket payments against their actual share of expenses.
        </p>
        <div className="mt-3 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={paidVsConsumedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF5F8" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#6D7593' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={formatTooltipValue} />
              <Legend />
              <Bar dataKey="Paid" fill="#1B9C99" radius={[8, 8, 0, 0]} maxBarSize={42} />
              <Bar dataKey="Consumed" fill="#FBE067" radius={[8, 8, 0, 0]} maxBarSize={42} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
