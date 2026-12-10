import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import type { BrandProduct } from '@/components/brand/brand-marks';
import { cn } from '@/lib/utils';

const chipVariants = cva(
  'inline-flex h-8 items-center gap-1.5 rounded-full pr-2.5 pl-1 text-caption font-extrabold whitespace-nowrap text-on-inverse shadow-tier-chip',
  {
    variants: {
      product: {
        physical: 'bg-primary',
        smartcheck: 'bg-info',
      },
    },
  },
);

type ProductChipProps = {
  product: Exclude<BrandProduct, 'core'>;
  value: ReactNode;
  label?: string;
  className?: string;
  valueClassName?: string;
};

export function ProductChip({
  product,
  value,
  label,
  className,
  valueClassName,
}: ProductChipProps) {
  return (
    <span className={cn(chipVariants({ product }), className)}>
      <Logo
        product={product}
        tone="inverse"
        size="2xs"
        isDecorative
        className="text-caption leading-none"
      />
      <span aria-hidden={label ? true : undefined} className={cn('tabular-nums', valueClassName)}>
        {value}
      </span>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
