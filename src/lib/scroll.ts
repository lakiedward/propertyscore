const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function preferredScrollBehavior(): ScrollBehavior {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches ? 'auto' : 'smooth';
}

function stickyTopOffset(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
}

export function revealIfScrolledPast(element: HTMLElement | null) {
  if (element && element.getBoundingClientRect().top < stickyTopOffset()) {
    requestAnimationFrame(() => {
      element.scrollIntoView({ block: 'start' });
    });
  }
}

export function scrollToElementById(id: string) {
  document.getElementById(id)?.scrollIntoView({
    behavior: preferredScrollBehavior(),
    block: 'start',
  });
}

export function scrollAgainIfAlreadyThere(
  event: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'preventDefault'>,
  path: string,
  hash = '',
) {
  const isAlreadyThere =
    window.location.pathname === path && window.location.hash === (hash ? `#${hash}` : '');
  if (!isAlreadyThere || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }
  event.preventDefault();
  if (hash) {
    scrollToElementById(hash);
  } else {
    window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
  }
}
