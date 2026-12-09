import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { BOOKING_TARGET } from '../home.constants';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { StickyTabBar } from '@/components/navigation/sticky-tab-bar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SERVICE_PRICES } from '@/config/pricing';
import { BELOW_W820_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { formatPrice } from '@/i18n/format';
import { cn, oneOf } from '@/lib/utils';
import { useBrandNames } from '../hooks/use-brand-names';
import { ConsultationCard } from './consultation-card';
import { PriceCard } from './price-card';
import { SmartCheckPriceLink } from './smart-check-price-link';
import { SectionTitle } from './section-title';
import { ServiceComparison } from './service-comparison';
import { PRODUCT_SWITCH_LIST_CLASS, productSwitchTabVariants } from './product-switch';

const PRICING_CARDS = ['physical', 'smartCheck'] as const;

type PricingCardKey = (typeof PRICING_CARDS)[number];

const CARD_PRODUCT = { physical: 'physical', smartCheck: 'smartcheck' } as const satisfies Record<
  PricingCardKey,
  'physical' | 'smartcheck'
>;

export function PricingSection() {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const isBelowDesktop = useMediaQuery(BELOW_W820_QUERY);
  const [shownCard, setShownCard] = useState<PricingCardKey>('physical');
  const smartCheckPrice = formatPrice(
    SERVICE_PRICES.smartCheck.amount,
    SERVICE_PRICES.smartCheck.currency,
  );

  const cards = {
    physical: (
      <PriceCard
        tone="physical"
        brand={
          <Logo
            product="physical"
            tone="inverse"
            size="xl"
            className="text-logo-sm w820:text-logo-xl"
          />
        }
        amount={SERVICE_PRICES.physical.amount}
        currency={SERVICE_PRICES.physical.currency}
        summary={t('pricing.physical.summary', brands)}
        badge={
          <span className="inline-flex h-10 w-fit items-center gap-2 self-center rounded-full bg-on-inverse/10 px-3.5 text-small font-bold text-on-inverse w820:flex-wrap w820:self-start w820:pl-2">
            <span className="inline-flex items-center gap-1.5">
              <Trans
                t={t}
                i18nKey="pricing.physical.includedLogo"
                components={{
                  logo: (
                    <Logo
                      product="smartcheck"
                      tone="inverse"
                      size="inline"
                      className="w820:text-logo-xs"
                    />
                  ),
                }}
              />
            </span>
            <s>{smartCheckPrice}</s>
          </span>
        }
        features={t('pricing.physical.features', { returnObjects: true })}
        cta={t('pricing.physical.cta')}
        ctaTarget={BOOKING_TARGET}
      />
    ),
    smartCheck: (
      <PriceCard
        tone="smartcheck"
        brand={
          <Logo
            product="smartcheck"
            tone="inverse"
            size="xl"
            className="text-logo-sm w820:text-logo-xl"
          />
        }
        amount={SERVICE_PRICES.smartCheck.amount}
        currency={SERVICE_PRICES.smartCheck.currency}
        summary={t('pricing.smartCheck.summary')}
        badge={
          <span className="inline-flex h-10 w-fit items-center self-center rounded-full bg-on-inverse/10 px-3.5 text-small font-bold text-on-inverse w820:self-start">
            {t('pricing.smartCheck.limit')}
          </span>
        }
        features={t('pricing.smartCheck.features', { returnObjects: true })}
        cta={t('pricing.smartCheck.cta')}
        actionLink={SmartCheckPriceLink}
      />
    ),
  } satisfies Record<PricingCardKey, ReactNode>;

  return (
    <section
      id={HOME_SECTION.pricing}
      aria-labelledby="pricing-title"
      className="bg-background pt-12.5 pb-16 w820:py-24"
    >
      <div className="page-wrap flex flex-col">
        <div className="mb-7.5 max-w-212.5 w1080:grid w1080:max-w-none w1080:grid-cols-[1.1fr_1fr] w1080:items-center w1080:gap-x-16">
          <SectionTitle
            id="pricing-title"
            className="mt-3.5 mb-10 text-center text-foreground w820:mb-3.5 w820:text-left w1080:my-0"
            accentClassName="text-muted-foreground"
            lead={t('pricing.titleLead')}
            accent={
              <Trans
                t={t}
                i18nKey="pricing.titleAccent"
                components={{
                  zone: <span className="marker-info text-info" />,
                  home: <span className="marker-cta text-brand" />,
                }}
              />
            }
          />
          <p className="max-w-170 text-body text-muted-foreground w520:text-lead w520:leading-relaxed-copy">
            <Trans
              t={t}
              i18nKey="pricing.lead"
              values={brands}
              components={{ strong: <strong className="font-bold text-foreground" /> }}
            />
          </p>
        </div>

        {isBelowDesktop ? (
          <Tabs
            value={shownCard}
            onValueChange={(value) => {
              setShownCard(oneOf(PRICING_CARDS, value) ?? 'physical');
            }}
            className="mt-2.5 gap-0"
          >
            <StickyTabBar until="w820">
              <TabsList aria-label={t('pricing.switchLabel')} className={PRODUCT_SWITCH_LIST_CLASS}>
                {PRICING_CARDS.map((card) => (
                  <TabsTrigger
                    key={card}
                    value={card}
                    className={cn(
                      productSwitchTabVariants({ product: CARD_PRODUCT[card] }),
                      'px-2',
                    )}
                  >
                    <Logo
                      product={CARD_PRODUCT[card]}
                      tone={card === shownCard ? 'inverse' : 'color'}
                      size="xs"
                    />
                  </TabsTrigger>
                ))}
              </TabsList>
            </StickyTabBar>
            {PRICING_CARDS.map((card) => (
              <TabsContent key={card} value={card} className="mt-4">
                {cards[card]}
              </TabsContent>
            ))}
          </Tabs>
        ) : (
          <div className="mt-2.5 grid grid-cols-1 gap-5 w960:grid-cols-[1.25fr_1fr]">
            {cards.physical}
            {cards.smartCheck}
          </div>
        )}

        <ServiceComparison />
        <ConsultationCard />
        <p className="mt-4 max-w-copy text-meta text-muted-foreground">{t('pricing.finePrint')}</p>
      </div>
    </section>
  );
}
