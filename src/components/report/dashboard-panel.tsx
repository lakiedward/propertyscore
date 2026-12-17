import { cva } from 'class-variance-authority';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const headVariants = cva(
  'flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-(--card-padding) py-4',
  {
    variants: {
      headLayout: { default: '', centeredOnPhones: '', inlineOnPhones: 'max-md:flex-nowrap' },
      hasToolbar: { true: 'min-h-19', false: '' },
    },
    defaultVariants: { headLayout: 'default', hasToolbar: false },
  },
);

const headTextVariants = cva('flex flex-col gap-0.5', {
  variants: {
    headLayout: {
      default: '',
      centeredOnPhones: 'max-md:flex-1 max-md:text-center',
      inlineOnPhones: 'max-md:min-w-0 max-md:flex-1',
    },
  },
  defaultVariants: { headLayout: 'default' },
});

const headActionsVariants = cva('flex items-center gap-2', {
  variants: {
    headLayout: { default: '', centeredOnPhones: '', inlineOnPhones: 'max-md:shrink-0' },
  },
  defaultVariants: { headLayout: 'default' },
});

type DashboardPanelProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  isFlush?: boolean;
  isScrollable?: boolean;
  headLayout?: 'default' | 'centeredOnPhones' | 'inlineOnPhones';
  className?: string;
  children: ReactNode;
};

export function DashboardPanel({
  title,
  subtitle,
  actions,
  toolbar,
  isFlush = false,
  isScrollable = false,
  headLayout = 'default',
  className,
  children,
}: DashboardPanelProps) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        'flex min-w-0 flex-col rounded-lg border border-card bg-card shadow-card-soft',
        className,
      )}
    >
      <div className={headVariants({ headLayout, hasToolbar: Boolean(toolbar) })}>
        <div className={headTextVariants({ headLayout })}>
          <h2 id={titleId} className="text-title-3xs leading-snug font-bold">
            {title}
          </h2>
          {subtitle ? <span className="text-meta text-muted-foreground">{subtitle}</span> : null}
        </div>
        {actions ? <div className={headActionsVariants({ headLayout })}>{actions}</div> : null}
      </div>
      {toolbar ? (
        <div className="border-b border-border-subtle px-(--card-padding) py-3.5">{toolbar}</div>
      ) : null}
      <div
        className={cn(
          !isFlush && 'p-(--card-padding)',
          isScrollable && 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
        )}
      >
        {children}
      </div>
    </section>
  );
}
