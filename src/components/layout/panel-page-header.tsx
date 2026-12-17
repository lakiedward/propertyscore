import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PanelPageHeaderProps = {
  description?: string;
  actions?: ReactNode;
  isCompactOnPhones?: boolean;
  isCompactOnTablets?: boolean;
};

export function PanelPageHeader({
  description,
  actions,
  isCompactOnPhones = false,
  isCompactOnTablets = false,
}: PanelPageHeaderProps) {
  if (!description && !actions) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {description ? (
        <p
          className={cn(
            'min-w-0 text-small text-muted-foreground',
            isCompactOnPhones && 'max-md:hidden',
            isCompactOnTablets && 'md:max-lg:hidden',
          )}
        >
          {description}
        </p>
      ) : null}
      {actions ? (
        <div
          className={cn(
            'ml-auto flex max-w-full min-w-0 items-center gap-2',
            isCompactOnPhones && 'max-md:ml-0 max-md:w-full',
            isCompactOnTablets && 'md:max-lg:ml-0 md:max-lg:w-full',
          )}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}
