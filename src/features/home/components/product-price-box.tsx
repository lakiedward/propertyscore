import { cva } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import { PillLink } from '@/components/navigation/pill-link';
import { ctaLinkOptions, type CtaTarget } from '../home.constants';
import type { PriceLinkProps } from './smart-check-price-link';
import { SplitPrice } from '@/components/property/split-price';
import type { Currency } from '@/i18n/format';

type Product = 'physical' | 'smartcheck';

const DefaultActionLink = PillLink;

const HOME_LINK = { to: '/' } as const;

const boxVariants = cva('w-full overflow-hidden rounded-xl text-on-inverse', {
  variants: { product: { physical: 'bg-primary', smartcheck: 'bg-info' } },
});

const kindVariants = cva('text-caption', {
  variants: { product: { physical: 'text-on-inverse-faint', smartcheck: 'text-on-info-muted' } },
});

const amountVariants = cva('text-price-box', {
  variants: { product: { physical: 'text-on-inverse', smartcheck: '' } },
});

const footerVariants = cva(
  'flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-on-inverse/10 py-3 pr-3.5 pl-5',
  { variants: { product: { physical: 'bg-primary-deep', smartcheck: 'bg-info-ink-muted' } } },
);

const footerTextVariants = cva('text-caption font-semibold', {
  variants: { product: { physical: 'text-on-inverse-soft', smartcheck: 'text-on-info-muted' } },
});

const CTA_TONE = { physical: 'cta', smartcheck: 'inverse' } as const satisfies Record<
  Product,
  'cta' | 'inverse'
>;

type SectionProductPriceBoxProps = {
  product: Product;
  label: string;
  kind?: string;
  amount: number;
  currency: Currency;
  footer: ReactNode;
  ctaLabel: string;
  ctaTarget: CtaTarget;
};

type ProductPriceBoxProps = PriceLinkProps<SectionProductPriceBoxProps>;

export function ProductPriceBox({
  product,
  label,
  kind,
  amount,
  currency,
  footer,
  ctaLabel,
  ctaTarget,
  actionLink: PillLink = DefaultActionLink,
}: ProductPriceBoxProps) {
  return (
    <div role="group" aria-label={label} className={boxVariants({ product })}>
      <div className="flex items-center gap-1 px-5 py-4.5 w820:gap-3">
        <BrandMark product={product} tone="inverse" size={40} className="size-7 w820:size-10" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <Logo
            product={product}
            tone="inverse"
            size="md"
            hasMark={false}
            isDecorative
            className="text-logo-sm w820:text-logo-md"
          />
          {kind ? <small className={kindVariants({ product })}>{kind}</small> : null}
        </span>
        <SplitPrice
          amount={amount}
          currency={currency}
          className={amountVariants({ product })}
          currencyClassName="text-small font-bold tracking-normal text-on-inverse"
        />
      </div>
      <div className={footerVariants({ product })}>
        <span className={footerTextVariants({ product })}>{footer}</span>
        <PillLink
          {...(ctaTarget === undefined ? HOME_LINK : ctaLinkOptions(ctaTarget))}
          tone={CTA_TONE[product]}
          size="sm"
        >
          {ctaLabel}
        </PillLink>
      </div>
    </div>
  );
}
