
/*
============================================================================
Countdown Hook
============================================================================

Purpose:
  Tracks the seconds remaining until a specified deadline using a
  server-adjusted clock to reduce browser/server clock discrepancies.

Responsibilities:
  - Calculates the clock offset using the server timestamp and browser time.
  - Computes the remaining time in seconds.
  - Updates the countdown at regular intervals.
  - Invokes the expiration callback once when the countdown reaches zero.
  - Cleans up the interval when the effect is re-executed or unmounted.

============================================================================
*/

import { useEffect, useRef, useState } from "react";

/*
 * Returns the number of seconds remaining until the specified deadline.
 *
 * The server timestamp is used to calculate a clock offset, which is
 * applied to subsequent browser timestamps when computing the countdown.
 * The optional expiration callback is invoked once when the countdown
 * reaches zero.
 */
export function useCountdown(deadlineMs: number, serverTimeMs: number, onExpire?: () => void) {
  // Stores the difference between the server clock and browser clock.
  const offset = useRef(serverTimeMs - Date.now());

  // Prevents the expiration callback from being invoked more than once.
  const fired = useRef(false);

  // Keeps the latest expiration callback available without restarting the interval.
  const cb = useRef(onExpire);
  cb.current = onExpire;

  // Calculates the remaining seconds, rounding up and preventing negative values.
  const compute = () => Math.max(0, Math.ceil((deadlineMs - (Date.now() + offset.current)) / 1000));

  // Initializes the countdown using the current deadline and clock offset.
  const [remaining, setRemaining] = useState(compute);

  useEffect(() => {
    // Refreshes the clock offset whenever the deadline or server timestamp changes.
    offset.current = serverTimeMs - Date.now();

    // Recalculates the remaining time and handles expiration.
    const tick = () => {
      const r = compute();
      setRemaining(r);

      if (r <= 0 && !fired.current) {
        fired.current = true;
        cb.current?.();
      }
    };

    // Performs an immediate update before starting the interval.
    tick();

    // Refreshes the countdown every 500 milliseconds.
    const id = setInterval(tick, 500);

    // Clears the interval when the effect is cleaned up.
    return () => clearInterval(id);

    // The countdown is recalculated when its deadline or server timestamp changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadlineMs, serverTimeMs]);

  return remaining;
}
