
/*
============================================================================
Debounce Hook
============================================================================

Purpose:
  Delays the propagation of a changing value until it remains unchanged
  for the configured duration.

Responsibilities:
  - Maintains the debounced value using React state.
  - Schedules an update after the specified delay.
  - Cancels pending updates when the value or delay changes or the component
    unmounts.

============================================================================
*/

import { useEffect, useState } from "react";

/*
 * Returns a debounced version of the supplied value.
 * Updates the returned value only after the input remains unchanged for
 * the specified delay.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);

  return debounced;
}
