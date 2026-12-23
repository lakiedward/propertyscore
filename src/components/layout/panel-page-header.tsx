import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';

const descriptionVariants = cva('min-w-0 text-small text-muted-foreground', {
  variants: {
    compactBelow: { none: '', md: 'max-md:hidden', lg: 'max-lg:hidden' },
  },
  defaultVariants: { compactBelow: 'none' },
});

const actionsVariants = cva('ml-auto flex max-w-full min-w-0 items-center gap-2', {
  variants: {
    compactBelow: { none: '', md: 'max-md:ml-0 max-md:w-full', lg: 'max-lg:ml-0 max-lg:w-full' },
  },
  defaultVariants: { compactBelow: 'none' },
});

type PanelPageHeaderProps = {
  description?: string;
  actions?: ReactNode;
  compactBelow?: 'none' | 'md' | 'lg';
};

export function PanelPageHeader({
  description,
  actions,
  compactBelow = 'none',
}: PanelPageHeaderProps) {
  if (!description && !actions) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {description ? <p className={descriptionVariants({ compactBelow })}>{description}</p> : null}
      {actions ? <div className={actionsVariants({ compactBelow })}>{actions}</div> : null}
    </div>
  );
}
