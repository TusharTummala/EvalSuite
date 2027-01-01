import { useEffect, useRef, useState } from "react";

/**
 * Seconds remaining until `deadlineMs`, corrected for clock drift between browser and server
 * (`serverTimeMs` is the server clock at the moment the data was fetched).
 * Calls `onExpire` exactly once when the countdown reaches zero.
 */
export function useCountdown(deadlineMs: number, serverTimeMs: number, onExpire?: () => void) {
  const offset = useRef(serverTimeMs - Date.now());
  const fired = useRef(false);
  const cb = useRef(onExpire);
  cb.current = onExpire;
  const compute = () => Math.max(0, Math.ceil((deadlineMs - (Date.now() + offset.current)) / 1000));
  const [remaining, setRemaining] = useState(compute);

  useEffect(() => {
    offset.current = serverTimeMs - Date.now();
    const tick = () => {
      const r = compute();
      setRemaining(r);
      if (r <= 0 && !fired.current) {
        fired.current = true;
        cb.current?.();
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadlineMs, serverTimeMs]);

  return remaining;
}
