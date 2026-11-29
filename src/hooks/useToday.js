import { useEffect, useState } from "react";
import { toDateKey } from "../utils/dateKey";

// The current local date key, kept fresh while the app stays open: it ticks
// over at local midnight, and re-checks when the tab regains focus (a sleeping
// laptop or a backgrounded phone can miss the midnight timer).
export function useToday() {
  const [today, setToday] = useState(() => toDateKey());

  useEffect(() => {
    let timer;
    const refresh = () => setToday(toDateKey());
    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      // +1s so we are safely past midnight when it fires
      timer = setTimeout(
        () => {
          refresh();
          scheduleNextMidnight();
        },
        nextMidnight - now + 1000,
      );
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };

    scheduleNextMidnight();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return today;
}
