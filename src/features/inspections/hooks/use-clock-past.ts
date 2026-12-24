import { useEffect, useEffectEvent, useState } from 'react';

const TIMER_MARGIN_MS = 50;

const LONGEST_TIMER_MS = 86_400_000;

export function useClockPast(moments: readonly string[], onPast: () => void): number {
  const [now, setNow] = useState(() => Date.now());
  const handlePast = useEffectEvent(onPast);
  const next = Math.min(
    ...moments.map((moment) => new Date(moment).getTime()).filter((time) => time >= now),
  );

  useEffect(() => {
    if (!Number.isFinite(next)) {
      return;
    }
    const timer = window.setTimeout(
      () => {
        const current = Date.now();
        setNow(current);
        if (current > next) {
          handlePast();
        }
      },
      Math.min(Math.max(next - Date.now(), 0) + TIMER_MARGIN_MS, LONGEST_TIMER_MS),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [next, now]);

  return now;
}
