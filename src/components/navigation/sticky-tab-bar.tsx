import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const stickyTabBarVariants = cva('sticky top-header z-20 bg-card/95 py-2.5 backdrop-blur-sm', {
  variants: {
    isBleeding: {
      true: 'page-bleed',
      false: 'px-3.75 w520:px-4.5',
    },
    until: {
      sm: 'sm:static sm:mx-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none',
      w820: 'w820:static w820:mx-0 w820:bg-transparent w820:p-0 w820:backdrop-blur-none',
    },
  },
  defaultVariants: { isBleeding: true, until: 'sm' },
});

type StickyTabBarProps = ComponentProps<'div'> & VariantProps<typeof stickyTabBarVariants>;

export function StickyTabBar({ isBleeding, until, className, ...props }: StickyTabBarProps) {
  return <div className={cn(stickyTabBarVariants({ isBleeding, until }), className)} {...props} />;
}
