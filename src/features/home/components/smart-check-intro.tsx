import type { LucideIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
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
import { ProductIntro, productIntroChipClassName } from './product-intro';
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
      <ProductIntro
        product="smartcheck"
        className="page-wrap"
        title={
          <SectionTitle
            id={titleId}
            size="product"
            className="max-w-155 text-brand"
            accentClassName="text-info"
            lead={t('smartCheck.titleLead')}
            accent={t('smartCheck.titleAccent')}
          />
        }
        chipsLabel={t('smartCheck.chipsLabel')}
        chipColumns="two"
        chips={CHIPS.map((chip) => {
          const Icon = chip.icon;
          return (
            <li
              key={chip.key}
              className={cn(productIntroChipClassName, CATEGORY_STYLE[chip.hue].tile)}
            >
              <Icon aria-hidden className="size-4.5" />
              <span className="text-info-ink">{t(`categories.${chip.key}.short`)}</span>
            </li>
          );
        })}
        lead={
          <p className="text-lg leading-copy text-info-ink-muted w520:text-intro">
            <Trans
              t={t}
              i18nKey="smartCheck.lead"
              components={{ strong: <strong className="font-bold text-info-ink" /> }}
            />
          </p>
        }
        priceBox={
          <ProductPriceBox
            product="smartcheck"
            label={t('smartCheck.price.label', { price, ...brands })}
            amount={amount}
            currency={currency}
            footer={t('smartCheck.price.features')}
            ctaLabel={t('smartCheck.price.cta')}
            actionLink={SmartCheckPriceLink}
          />
        }
      />
    </div>
  );
}
