import type { CurrencyCode } from '@/types/trip';

export interface CurrencyInfo {
  code: CurrencyCode;
  symbol: string;
  label: string;
  minorDigits: number;
  locale: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  INR: { code: 'INR', symbol: '₹', label: 'Indian Rupee (₹)', minorDigits: 2, locale: 'en-IN' },
  USD: { code: 'USD', symbol: '$', label: 'US Dollar ($)', minorDigits: 2, locale: 'en-US' },
  EUR: { code: 'EUR', symbol: '€', label: 'Euro (€)', minorDigits: 2, locale: 'de-DE' },
  GBP: { code: 'GBP', symbol: '£', label: 'British Pound (£)', minorDigits: 2, locale: 'en-GB' },
  SGD: { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar (S$)', minorDigits: 2, locale: 'en-SG' },
  AED: { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham (AED)', minorDigits: 2, locale: 'en-AE' },
  JPY: { code: 'JPY', symbol: '¥', label: 'Japanese Yen (¥)', minorDigits: 0, locale: 'ja-JP' },
};

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCIES, value);
}

export function getCurrencyInfo(currency: string): CurrencyInfo {
  return isCurrencyCode(currency) ? CURRENCIES[currency] : CURRENCIES.INR;
}

/**
 * Converts a major-unit decimal amount (e.g. 123.45) to integer minor units (e.g. 12345).
 */
export function toMinorUnits(majorAmount: number | string, currency: string = 'INR'): number {
  const numeric = typeof majorAmount === 'string' ? Number(majorAmount) : majorAmount;
  if (!Number.isFinite(numeric)) {
    throw new Error('Invalid monetary amount');
  }
  const { minorDigits } = getCurrencyInfo(currency);
  const factor = Math.pow(10, minorDigits);
  return Math.round(numeric * factor);
}

/**
 * Converts integer minor units back to a major-unit number for display/charting.
 */
export function fromMinorUnits(minorAmount: number, currency: string = 'INR'): number {
  const { minorDigits } = getCurrencyInfo(currency);
  const factor = Math.pow(10, minorDigits);
  return minorAmount / factor;
}

/**
 * Formats integer minor units as a localized currency string (e.g. "₹9,000" or "₹1,234.50").
 */
export function formatMinorCurrency(
  minorAmount: number,
  currency: string = 'INR',
  options?: { showSign?: boolean; compactZeroDecimals?: boolean }
): string {
  const info = getCurrencyInfo(currency);
  const major = fromMinorUnits(minorAmount, currency);
  const absMajor = Math.abs(major);

  const hasFraction = info.minorDigits > 0 && Math.abs(minorAmount % Math.pow(10, info.minorDigits)) > 0;
  const maxFrac = info.minorDigits;
  const minFrac = options?.compactZeroDecimals && !hasFraction ? 0 : info.minorDigits;

  const formattedNumber = new Intl.NumberFormat(info.locale, {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(absMajor);

  const sign = minorAmount < 0 ? '-' : options?.showSign && minorAmount > 0 ? '+' : '';
  return `${sign}${info.symbol}${formattedNumber}`;
}
