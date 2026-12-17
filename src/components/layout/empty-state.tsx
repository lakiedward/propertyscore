import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  kind?: 'empty' | 'error';
  title: string;
  description?: string;
  action?: ReactNode;
  isPlainOnPhones?: boolean;
  isPlainOnTablets?: boolean;
};

export function EmptyState({
  kind = 'empty',
  title,
  description,
  action,
  isPlainOnPhones = false,
  isPlainOnTablets = false,
}: EmptyStateProps) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col items-center gap-2.5 rounded-xl border border-card bg-card px-6 py-10 text-center shadow-card-soft',
        isPlainOnPhones &&
          'max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:py-4 max-md:shadow-none',
        isPlainOnTablets &&
          'md:max-lg:rounded-none md:max-lg:border-0 md:max-lg:bg-transparent md:max-lg:px-0 md:max-lg:py-4 md:max-lg:shadow-none',
      )}
    >
      <p className="text-title-2xs font-bold tracking-snug-title">{title}</p>
      {description ? (
        <p className="max-w-sm text-caption text-muted-foreground">{description}</p>
      ) : null}
      {action}
    </div>
  );
}
