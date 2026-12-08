import { useEffect, useRef } from 'react';

type ActiveTabInViewOptions = {
  activeSelector: string;
  behavior?: ScrollBehavior;
};

export function useActiveTabInView<T extends HTMLElement>(
  key: unknown,
  { activeSelector, behavior = 'auto' }: ActiveTabInViewOptions,
) {
  const listRef = useRef<T>(null);

  useEffect(() => {
    const list = listRef.current;
    const activeTab = list?.querySelector<HTMLElement>(activeSelector);
    if (!list || !activeTab) {
      return;
    }
    const tabStart = activeTab.offsetLeft;
    const tabEnd = tabStart + activeTab.offsetWidth;
    const isHidden = tabStart < list.scrollLeft || tabEnd > list.scrollLeft + list.clientWidth;
    if (isHidden) {
      list.scrollTo({ left: tabStart - (list.clientWidth - activeTab.offsetWidth) / 2, behavior });
    }
  }, [key, activeSelector, behavior]);

  return listRef;
}
