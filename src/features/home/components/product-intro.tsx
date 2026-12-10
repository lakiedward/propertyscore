import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { cn } from '@/lib/utils';

const chipListVariants = cva(
  'grid w-full max-w-155 gap-2 w520:flex w520:w-auto w520:flex-wrap w520:justify-center w820:justify-start w820:gap-2.5',
  {
    variants: {
      columns: {
        two: 'grid-cols-2',
        six: 'grid-cols-6',
      },
    },
  },
);

export const productIntroChipClassName =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-2 text-caption font-bold w520:justify-start w520:pr-3 w520:pl-2 w520:text-small w820:h-10 w820:gap-2 w820:pr-3.5 w820:pl-2.5';

type ProductIntroProps = {
  product: 'physical' | 'smartcheck';
  title: ReactNode;
  chipsLabel: string;
  chipColumns: 'two' | 'six';
  chips: ReactNode;
  lead: ReactNode;
  priceBox: ReactNode;
  className?: string;
};

export function ProductIntro({
  product,
  title,
  chipsLabel,
  chipColumns,
  chips,
  lead,
  priceBox,
  className,
}: ProductIntroProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-7 w820:gap-4.75 w900:grid-cols-2 w900:gap-7.5 w1080:grid-cols-[1.08fr_1fr] w1080:gap-18',
        className,
      )}
    >
      <div className="flex flex-col items-center gap-7 text-center w820:items-start w820:text-left">
        <Logo product={product} size="lg" />
        {title}
        <ul aria-label={chipsLabel} className={chipListVariants({ columns: chipColumns })}>
          {chips}
        </ul>
      </div>
      <div className="flex flex-col items-start gap-7">
        {lead}
        <div className="hidden w-full w820:block">{priceBox}</div>
      </div>
    </div>
  );
}
