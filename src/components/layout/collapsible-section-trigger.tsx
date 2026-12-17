import { cva } from 'class-variance-authority';
import { ChevronDownIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

const triggerVariants = cva(
  'group/disclosure flex min-h-touch items-center gap-3 text-left focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none',
  {
    variants: {
      look: {
        inline: 'rounded-md',
        bar: 'w-full justify-between px-3.5 py-2 focus-visible:ring-inset data-[state=open]:border-b data-[state=open]:border-border-subtle',
      },
    },
    defaultVariants: { look: 'inline' },
  },
);

type CollapsibleSectionTriggerProps = {
  look?: 'inline' | 'bar';
  className?: string;
  children: ReactNode;
};

export function CollapsibleSectionTrigger({
  look = 'inline',
  className,
  children,
}: CollapsibleSectionTriggerProps) {
  return (
    <CollapsibleTrigger className={cn(triggerVariants({ look }), className)}>
      {children}
      <ChevronDownIcon
        aria-hidden
        className="size-5 shrink-0 text-brand transition-transform duration-(--duration-fast) group-data-[state=open]/disclosure:rotate-180"
      />
    </CollapsibleTrigger>
  );
}
