import { useEffect, useState } from "react";

// True only once `flag` has been continuously true for `delayMs`; false again
// immediately when it turns false. Lets a status that is normally brief (a
// write waiting for the server's acknowledgement) stay invisible unless it
// actually lingers.
export function useDelayedFlag(flag, delayMs) {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!flag) return undefined;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [flag, delayMs]);

  return flag && elapsed;
}
