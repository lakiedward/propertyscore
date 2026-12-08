import { cva } from 'class-variance-authority';
import { Trans, useTranslation } from 'react-i18next';
import { ArrowDownIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { PillLink } from '@/components/navigation/pill-link';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatNumber, formatPrice } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { useBrandNames } from '../hooks/use-brand-names';

const STEPS = ['address', 'pin', 'report'] as const;

const stepAlignVariants = cva('', {
  variants: {
    step: {
      address: '',
      pin: 'w760:items-center w760:text-center',
      report: 'w760:items-end w760:text-right',
    },
  },
});

export function SmartCheckSteps() {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const price = formatPrice(SERVICE_PRICES.smartCheck.amount, SERVICE_PRICES.smartCheck.currency);

  return (
    <div className="page-wrap flex flex-col gap-5 pt-16 pb-16 w820:pt-14">
      <div className="flex flex-col gap-6 rounded-2xl bg-info p-6 text-on-inverse w820:gap-8 w820:px-10 w820:pt-8 w820:pb-9">
        <div className="contents w820:flex w820:flex-row w820:flex-wrap w820:items-center w820:justify-between w820:gap-x-7 w820:gap-y-4">
          <div className="contents w820:flex w820:flex-col w820:gap-3">
            <Logo
              product="smartcheck"
              tone="inverse"
              size="lg"
              className="self-center text-logo-sm w820:self-auto w820:text-logo-lg"
            />
            <h3 className="-mt-2 text-center text-[clamp(18px,1.6vw,22px)] leading-tight font-extrabold tracking-snug-title w820:mt-0 w820:text-left">
              {t('smartCheck.steps.titleLead')}{' '}
              <span className="text-cta">{t('smartCheck.steps.titleAccent')}</span>
            </h3>
          </div>
          <PillLink
            to="/check"
            tone="inverseAccent"
            size="responsive"
            className="order-1 self-center w820:order-none w820:self-auto"
          >
            {t('smartCheck.steps.cta', { price })}
          </PillLink>
        </div>
        <ol className="relative grid grid-cols-1 gap-4.5 border-t border-on-inverse/16 pt-6 w760:grid-cols-3 w760:gap-6 w760:before:absolute w760:before:top-10.75 w760:before:right-5 w760:before:left-5 w760:before:h-0.5 w760:before:bg-on-inverse/30 w820:border-0 w820:pt-0 w820:before:top-4.75">
          {STEPS.map((key, index) => (
            <li
              key={key}
              className={cn(
                'relative flex flex-col gap-1.5 pl-14 w760:pl-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-11 [&:not(:last-child)]:before:-bottom-4.5 [&:not(:last-child)]:before:left-4.75 [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:bg-on-inverse/30 w760:[&:not(:last-child)]:before:hidden',
                stepAlignVariants({ step: key }),
              )}
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 z-1 mb-2.5 grid size-10 place-items-center rounded-full bg-cta text-lead-sm font-extrabold text-info-ink shadow-[0_0_0_6px_var(--info)] w760:relative"
              >
                {formatNumber(index + 1)}
              </span>
              <strong className="mt-2 text-lg font-extrabold w760:mt-0">
                {t(`smartCheck.steps.items.${key}.title`)}
              </strong>
              <p className="max-w-copy text-small text-on-info-muted">
                {t(`smartCheck.steps.items.${key}.text`)}
              </p>
            </li>
          ))}
        </ol>
      </div>
      <Link
        to="/"
        hash={HOME_SECTION.physical}
        className="flex items-center gap-3 rounded-xl bg-card py-3.5 pr-4 pl-4.5 text-label font-normal text-info-ink shadow-tile-sm transition-shadow duration-(--duration-fast) hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <BrandMark product="physical" size={28} />
        <span className="flex-1">
          <Trans
            t={t}
            i18nKey="smartCheck.crossSell"
            values={brands}
            components={{ strong: <strong className="font-bold text-brand" /> }}
          />
        </span>
        <span
          aria-hidden="true"
          className="grid size-8.5 shrink-0 place-items-center rounded-full bg-primary text-cta"
        >
          <ArrowDownIcon className="size-4" />
        </span>
      </Link>
    </div>
  );
}
