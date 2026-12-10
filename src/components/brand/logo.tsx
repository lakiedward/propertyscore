import { cva, type VariantProps } from 'class-variance-authority';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { BrandMark } from './brand-mark';
import type { BrandProduct, BrandTone } from './brand-marks';

const logoVariants = cva(
  'inline-flex items-center gap-logo-gap font-brand leading-none whitespace-nowrap',
  {
    variants: {
      size: {
        '2xs': 'text-logo-2xs',
        inline: 'text-logo-inline',
        xs: 'text-logo-xs',
        sm: 'text-logo-sm',
        md: 'text-logo-md',
        card: 'text-logo-card',
        bundle: 'text-logo-bundle',
        lg: 'text-logo-lg',
        xl: 'text-logo-xl',
      },
      isCompactOnPhones: {
        true: '',
        false: '',
      },
    },
    compoundVariants: [
      { isCompactOnPhones: true, size: 'md', className: 'text-logo-sm w820:text-logo-md' },
      { isCompactOnPhones: true, size: 'card', className: 'text-logo-sm w820:text-logo-card' },
      { isCompactOnPhones: true, size: 'bundle', className: 'text-logo-sm w820:text-logo-bundle' },
      { isCompactOnPhones: true, size: 'lg', className: 'text-logo-sm w820:text-logo-lg' },
      { isCompactOnPhones: true, size: 'xl', className: 'text-logo-sm w820:text-logo-xl' },
    ],
    defaultVariants: {
      size: 'md',
      isCompactOnPhones: false,
    },
  },
);

const leadVariants = cva('font-semibold tracking-brand', {
  variants: {
    product: {
      core: '',
      physical: '',
      smartcheck: '',
    },
    tone: {
      color: '',
      inverse: 'text-on-inverse',
    },
  },
  compoundVariants: [
    { product: 'core', tone: 'color', className: 'text-brand' },
    { product: 'physical', tone: 'color', className: 'text-brand' },
    { product: 'smartcheck', tone: 'color', className: 'text-info-ink' },
  ],
});

const markVariants = cva(
  'inline-block rounded-wordmark px-wordmark-x pt-wordmark-top pb-wordmark-bottom font-extrabold tracking-brand',
  {
    variants: {
      product: {
        core: '',
        physical: '',
        smartcheck: '',
      },
      tone: {
        color: '',
        inverse: '',
      },
      surface: {
        default: '',
        accent: '',
      },
    },
    compoundVariants: [
      { product: 'physical', surface: 'default', className: 'bg-cta text-cta-foreground' },
      { product: 'physical', surface: 'accent', className: 'bg-primary text-cta' },
      { product: 'core', tone: 'color', className: 'bg-cta text-cta-foreground' },
      { product: 'core', tone: 'inverse', className: 'bg-cta text-cta-foreground' },
      { product: 'smartcheck', tone: 'color', className: 'bg-info text-info-foreground' },
      { product: 'smartcheck', tone: 'inverse', className: 'bg-card text-info' },
    ],
  },
);

type LogoProps = VariantProps<typeof logoVariants> & {
  product?: BrandProduct;
  tone?: BrandTone;
  surface?: 'default' | 'accent';
  hasMark?: boolean;
  isDecorative?: boolean;
  className?: string;
};

export function Logo({
  product = 'core',
  tone = 'color',
  surface = 'default',
  size,
  isCompactOnPhones,
  hasMark = true,
  isDecorative = false,
  className,
}: LogoProps) {
  const { t } = useTranslation();

  return (
    <span
      className={cn(logoVariants({ size, isCompactOnPhones }), className)}
      role={isDecorative ? undefined : 'img'}
      aria-label={isDecorative ? undefined : t(`brand.${product}`)}
      aria-hidden={isDecorative ? true : undefined}
    >
      {hasMark ? (
        <BrandMark product={product} tone={tone} size={null} className="h-logo-mark w-auto" />
      ) : null}
      <span className="inline-flex items-baseline gap-wordmark-gap" aria-hidden="true">
        <span className={leadVariants({ product, tone })}>
          {t(`brand.wordmark.${product}.lead`)}
        </span>
        <span className={markVariants({ product, tone, surface })}>
          {t(`brand.wordmark.${product}.mark`)}
        </span>
      </span>
    </span>
  );
}
