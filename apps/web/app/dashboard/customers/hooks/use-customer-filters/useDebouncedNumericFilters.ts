import { useEffect, useState } from 'react';

export interface DebouncedNumericFilterValues {
  daysSinceLastVisitMin: number | undefined;
  daysSinceLastVisitMax: number | undefined;
  totalSpentMin: number | undefined;
  totalSpentMax: number | undefined;
  totalVisitsMin: number | undefined;
  totalVisitsMax: number | undefined;
  serviceVisitCountMin: number | undefined;
  serviceVisitCountMax: number | undefined;
  comboRemainingMin: number | undefined;
  comboRemainingMax: number | undefined;
  promoCountMin: number | undefined;
  promoCountMax: number | undefined;
  referralCountMin: number | undefined;
  referralCountMax: number | undefined;
  assignedDaysMin: number | undefined;
  assignedDaysMax: number | undefined;
  ageMin: number | undefined;
  ageMax: number | undefined;
  lastCallDaysMin: number | undefined;
  lastCallDaysMax: number | undefined;
}

const DEFAULT_DEBOUNCE_MS = 350;

/**
 * Debounces numeric range filter inputs so typing multi-digit numbers (e.g. VND amounts)
 * does not trigger intermediate API queries, while flushing clears immediately.
 */
export function useDebouncedNumericFilters(
  values: DebouncedNumericFilterValues,
  delayMs: number = DEFAULT_DEBOUNCE_MS
): DebouncedNumericFilterValues {
  const [debounced, setDebounced] = useState<DebouncedNumericFilterValues>(values);

  const serializedKey = JSON.stringify(values);

  useEffect(() => {
    const allCleared = Object.values(values).every((v) => v === undefined);
    if (allCleared) {
      setDebounced(values);
      return;
    }

    const timer = setTimeout(() => {
      setDebounced(values);
    }, delayMs);

    return () => clearTimeout(timer);
     
  }, [serializedKey, delayMs]);

  return debounced;
}
