import { useEffect, useEffectEvent } from 'react';

export function useFullScreen(isActive: boolean, onExit: () => void) {
  const handleExit = useEffectEvent(onExit);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        handleExit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isActive]);
}
