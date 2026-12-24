import { useEffect, useState } from 'react';

const CLOCK_TICK_MS = 30_000;

export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const update = () => {
      setNow(new Date());
    };
    const updateWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        update();
      }
    };
    const timer = window.setInterval(update, CLOCK_TICK_MS);
    document.addEventListener('visibilitychange', updateWhenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateWhenVisible);
    };
  }, []);

  return now;
}
