import type { CalendarDateString } from '@e-pharmacy/types/primitives';

//===================================================================

function isCalendarDate(value: unknown): value is CalendarDateString {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

//===================================================================

/** Exact, sorted, distinct days for an order scope, independent of pagination. */
export function readOrderCalendar(
  earliest: unknown,
  dates: unknown
): Readonly<{
  earliestCreatedAt: CalendarDateString | null;
  availableOrderDates: readonly CalendarDateString[];
}> | null {
  if (
    !Array.isArray(dates) ||
    !dates.every(isCalendarDate) ||
    dates.some((day, index) => index > 0 && day <= dates[index - 1]!) ||
    earliest !== (dates[0] ?? null)
  ) {
    return null;
  }

  return { earliestCreatedAt: dates[0] ?? null, availableOrderDates: dates };
}
