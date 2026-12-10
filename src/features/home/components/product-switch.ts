import { cva } from 'class-variance-authority';

export const productSwitchTabVariants = cva(
  'h-auto min-h-touch min-w-0 flex-1 justify-center rounded-full border border-transparent py-1.5 shadow-none data-[state=active]:shadow-tab',
  {
    variants: {
      product: {
        physical:
          'data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground',
        smartcheck:
          'data-[state=active]:border-info data-[state=active]:bg-info data-[state=active]:text-info-foreground',
        visual:
          'data-[state=active]:border-category-health-fill data-[state=active]:bg-category-health-surface data-[state=active]:text-category-health-strong',
      },
    },
  },
);
