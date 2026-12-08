export function revealIfScrolledPast(element: HTMLElement | null) {
  if (element && element.getBoundingClientRect().top < 0) {
    requestAnimationFrame(() => {
      element.scrollIntoView({ block: 'start' });
    });
  }
}
