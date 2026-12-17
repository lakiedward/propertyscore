import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';

const emptyStateVariants = cva(
  'flex flex-col items-center gap-2.5 rounded-xl border border-card bg-card px-6 py-10 text-center shadow-card-soft',
  {
    variants: {
      plainBelow: {
        none: '',
        md: 'max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:py-4 max-md:shadow-none',
        lg: 'max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-0 max-lg:py-4 max-lg:shadow-none',
      },
    },
    defaultVariants: { plainBelow: 'none' },
  },
);

type EmptyStateProps = {
  kind?: 'empty' | 'error';
  title: string;
  description?: string;
  action?: ReactNode;
  plainBelow?: 'none' | 'md' | 'lg';
};

export function EmptyState({
  kind = 'empty',
  title,
  description,
  action,
  plainBelow = 'none',
}: EmptyStateProps) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={emptyStateVariants({ plainBelow })}
    >
      <p className="text-title-2xs font-bold tracking-snug-title">{title}</p>
      {description ? (
        <p className="max-w-sm text-caption text-muted-foreground">{description}</p>
      ) : null}
      {action}
    </div>
  );
}
