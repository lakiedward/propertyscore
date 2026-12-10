import { renderHook } from '@testing-library/react';
import { useFullScreen } from './use-full-screen';

describe('useFullScreen', () => {
  it('stops the page from scrolling while full screen and leaves it with an Escape no layer handled', () => {
    const onExit = vi.fn();
    const { rerender } = renderHook(({ isActive }) => useFullScreen(isActive, onExit), {
      initialProps: { isActive: true },
    });
    expect(document.body.style.overflow).toBe('hidden');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onExit).toHaveBeenCalledTimes(1);

    const handledEscape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handledEscape.preventDefault();
    window.dispatchEvent(handledEscape);
    expect(onExit).toHaveBeenCalledTimes(1);

    rerender({ isActive: false });
    expect(document.body.style.overflow).toBe('');
  });
});
