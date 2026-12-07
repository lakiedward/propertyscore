import type { LucideIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatPrice } from '@/i18n/format';
import { cn } from '@/lib/utils';
import {
  CATEGORY_ICON,
  CATEGORY_STYLE,
  HOME_CATEGORIES,
  PRICES_CATEGORY,
  PRICES_HUE,
  PRICES_ICON,
  type HomeCategory,
} from '../home.categories';
import { useBrandNames } from '../hooks/use-brand-names';
import { ProductPriceBox } from './product-price-box';
import { SectionTitle } from './section-title';
import { SmartCheckPriceLink } from './smart-check-price-link';

type Chip = {
  key: HomeCategory | typeof PRICES_CATEGORY;
  icon: LucideIcon;
  hue: HomeCategory;
};

const CHIPS: readonly Chip[] = [
  ...HOME_CATEGORIES.map((key) => ({ key, icon: CATEGORY_ICON[key], hue: key })),
  { key: PRICES_CATEGORY, icon: PRICES_ICON, hue: PRICES_HUE },
];

type SmartCheckIntroProps = { titleId: string };

export function SmartCheckIntro({ titleId }: SmartCheckIntroProps) {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const { amount, currency } = SERVICE_PRICES.smartCheck;
  const price = formatPrice(amount, currency);

  return (
    <div className="bg-card pt-16 pb-16 w820:pt-23 w820:pb-13.75">
      <div className="page-wrap grid grid-cols-1 gap-7 w820:gap-4.75 w900:grid-cols-2 w900:gap-7.5 w1080:grid-cols-[1.08fr_1fr] w1080:gap-18">
        <div className="flex flex-col items-center gap-7 text-center w820:items-start w820:text-left">
          <Logo product="smartcheck" size="lg" className="gap-2" />
          <SectionTitle
            id={titleId}
            size="product"
            className="max-w-155 text-brand"
            accentClassName="text-info"
            lead={t('smartCheck.titleLead')}
            accent={t('smartCheck.titleAccent')}
          />
          <ul
            aria-label={t('smartCheck.chipsLabel')}
            className="grid w-full max-w-155 grid-cols-2 gap-2 w520:flex w520:w-auto w520:flex-wrap w520:justify-center w820:justify-start w820:gap-2.5"
          >
            {CHIPS.map((chip) => {
              const Icon = chip.icon;
              return (
                <li
                  key={chip.key}
                  className={cn(
                    'inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-2 text-caption font-bold w520:justify-start w520:pr-3 w520:pl-2 w520:text-small w820:h-10 w820:gap-2 w820:pr-3.5 w820:pl-2.5',
                    CATEGORY_STYLE[chip.hue].tile,
                  )}
                >
                  <Icon aria-hidden className="size-4.5" />
                  <span className="text-info-ink">{t(`categories.${chip.key}.short`)}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex flex-col items-start gap-7">
          <p className="text-lg leading-copy text-info-ink-muted w520:text-intro">
            <Trans
              t={t}
              i18nKey="smartCheck.lead"
              components={{ strong: <strong className="font-bold text-info-ink" /> }}
            />
          </p>
          <div className="hidden w-full w820:block">
            <ProductPriceBox
              product="smartcheck"
              label={t('smartCheck.price.label', { price, ...brands })}
              amount={amount}
              currency={currency}
              footer={t('smartCheck.price.features')}
              ctaLabel={t('smartCheck.price.cta')}
              actionLink={SmartCheckPriceLink}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
