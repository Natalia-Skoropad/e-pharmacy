import { z } from 'zod';

import { emptyStringToUndefined } from './optional-text.schema';

//===================================================================

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const DATE_FORMAT_MESSAGE =
  'Date must be a valid calendar date in YYYY-MM-DD format';

export const DATE_RANGE_MESSAGE =
  'Start date must be earlier than or equal to end date';

//===================================================================

export function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;

  const [yearText, monthText, dayText] = value.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

//===================================================================

export const calendarDateSchema = z
  .string()
  .trim()
  .refine(isCalendarDate, DATE_FORMAT_MESSAGE);

export const dateQuerySchema = z.preprocess(
  emptyStringToUndefined,
  calendarDateSchema.optional()
);

//===================================================================

export function isDateRangeOrdered(from?: string, to?: string): boolean {
  return !from || !to || from <= to;
}

//===================================================================

// Count inclusive calendar days, not elapsed local hours (DST-independent).
export const MAX_SALES_PERIOD_DAYS = 366;

//===================================================================

export const SALES_PERIOD_RANGE_MESSAGE = `Sales period must contain at most ${MAX_SALES_PERIOD_DAYS} calendar days.`;

//===================================================================

type SalesDateRange = { dateFrom?: string; dateTo?: string };

//===================================================================

// Preserve the existing default: omitted bounds use the current UTC year.
export function resolveSalesDateRange(
  query: SalesDateRange,
  currentYear = new Date().getUTCFullYear()
) {
  return {
    dateFrom: query.dateFrom ?? `${currentYear}-01-01`,
    dateTo: query.dateTo ?? `${currentYear}-12-31`,
  };
}

//===================================================================

export function getSalesDateRangeError({
  dateFrom,
  dateTo,
}: Required<SalesDateRange>): string | undefined {
  if (!isCalendarDate(dateFrom) || !isCalendarDate(dateTo)) {
    return DATE_FORMAT_MESSAGE;
  }

  if (!isDateRangeOrdered(dateFrom, dateTo)) return DATE_RANGE_MESSAGE;

  const inclusiveDays =
    (Date.parse(dateTo) - Date.parse(dateFrom)) / 86400000 + 1;

  if (inclusiveDays > MAX_SALES_PERIOD_DAYS) return SALES_PERIOD_RANGE_MESSAGE;

  return undefined;
}

//===================================================================

export function validateOptionalSalesDateRange(
  query: SalesDateRange,
  ctx: z.RefinementCtx
) {
  const message = getSalesDateRangeError(resolveSalesDateRange(query));

  if (message) {
    ctx.addIssue({ code: 'custom', path: ['dateTo'], message });
  }
}
