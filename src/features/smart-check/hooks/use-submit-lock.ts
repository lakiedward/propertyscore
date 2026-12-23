import { useRef } from 'react';

export function useSubmitLock() {
  const isLocked = useRef(false);

  return (submit: (unlock: () => void) => void) => {
    if (isLocked.current) {
      return;
    }
    isLocked.current = true;
    submit(() => {
      isLocked.current = false;
    });
  };
}
