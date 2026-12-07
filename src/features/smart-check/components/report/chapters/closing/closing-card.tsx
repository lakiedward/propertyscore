import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type ClosingCardProps = {
  id: string;
  eyebrow: string;
  title: string;
  lead?: string;
  className?: string;
  children: ReactNode;
};

export function ClosingCard({ id, eyebrow, title, lead, className, children }: ClosingCardProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn(
        'min-w-0 scroll-mt-40 rounded-[28px] border border-border bg-card p-4.5 shadow-report-card w560:p-7',
        className,
      )}
    >
      <p className="text-meta font-extrabold tracking-label text-muted-foreground uppercase">
        {eyebrow}
      </p>
      <h2
        id={`${id}-title`}
        className="mt-1.5 text-[clamp(20px,2.4vw,26px)] leading-[1.15] font-extrabold tracking-[-0.025em] text-balance"
      >
        {title}
      </h2>
      {lead ? <p className="mt-2.5 text-[15px] text-muted-foreground">{lead}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}
