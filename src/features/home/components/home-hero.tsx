import { PlusIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { ServiceCard } from '@/components/property/service-card';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatPrice } from '@/i18n/format';
import heroSmallImage from '@/assets/home/hero-living-800.webp';
import heroImage from '@/assets/home/hero-living.webp';

const HERO_SIZES = '(min-width: 821px) 52vw, 100vw';

export function HomeHero() {
  const { t } = useTranslation('home');
  const physicalPrice = formatPrice(
    SERVICE_PRICES.physical.amount,
    SERVICE_PRICES.physical.currency,
  );
  const smartCheckPrice = formatPrice(
    SERVICE_PRICES.smartCheck.amount,
    SERVICE_PRICES.smartCheck.currency,
  );

  return (
    <section
      aria-labelledby="home-title"
      className="overflow-hidden bg-background pt-6 pb-16 w820:pt-16 w820:pb-26"
    >
      <div className="page-wrap grid grid-cols-1 gap-7 w820:grid-cols-[1fr_1.04fr] w820:gap-7.5 w1080:gap-12.5">
        <div>
          <h1 id="home-title" className="mb-5 text-display text-brand w820:mt-4.75">
            <span className="block">{t('hero.titleLead')}</span>
            <span className="marker-under">{t('hero.titleAccent')}</span>
          </h1>
          <p className="max-w-130 text-lead-sm text-muted-foreground">{t('hero.lead')}</p>
          <div
            aria-label={t('hero.servicesLabel')}
            role="group"
            className="mt-8 flex flex-col gap-4.5"
          >
            <ServiceCard
              tone="online"
              destination={{ to: '/check' }}
              amount={SERVICE_PRICES.smartCheck.amount}
              currency={SERVICE_PRICES.smartCheck.currency}
              action={t('hero.smartCheck.action')}
              brand={<Logo product="smartcheck" tone="inverse" size="card" />}
            >
              <Trans t={t} i18nKey="hero.smartCheck.text" components={{ strong: <strong /> }} />
            </ServiceCard>
            <ServiceCard
              tone="forest"
              destination={{ to: '/', hash: HOME_SECTION.physical }}
              amount={SERVICE_PRICES.physical.amount}
              currency={SERVICE_PRICES.physical.currency}
              action={t('hero.physical.action')}
              brand={<Logo product="physical" tone="inverse" size="card" />}
              extra={
                <span className="mt-3 flex items-center gap-2 border-t border-on-inverse/16 pt-2.5">
                  <span
                    aria-hidden="true"
                    className="grid size-4.5 shrink-0 place-items-center rounded-full bg-info text-info-foreground"
                  >
                    <PlusIcon className="size-3" strokeWidth={3} />
                  </span>
                  <Logo product="smartcheck" tone="inverse" size="inline" typeface="body" />
                  <span className="text-meta font-medium text-on-inverse-faint">
                    {t('hero.physical.included', { price: smartCheckPrice })}
                  </span>
                </span>
              }
            >
              <Trans t={t} i18nKey="hero.physical.text" components={{ strong: <strong /> }} />
            </ServiceCard>
          </div>
          <p className="mt-3.5 max-w-copy text-meta text-muted-foreground">
            {t('hero.note', { smartCheckPrice, physicalPrice })}
          </p>
        </div>
        <div className="relative isolate min-h-97.5 w520:min-h-125 w820:min-h-162.5 w1080:min-h-152.5">
          <div
            aria-hidden="true"
            className="absolute -top-3 right-0 bottom-6 left-6 -z-10 rounded-2xl bg-category-transport-fill w820:-top-7 w820:-right-7 w820:bottom-9 w820:left-9"
          />
          <img
            src={heroImage}
            srcSet={`${heroSmallImage} 800w, ${heroImage} 1672w`}
            sizes={HERO_SIZES}
            alt={t('hero.imageAlt')}
            width={1672}
            height={941}
            fetchPriority="high"
            className="absolute inset-y-0 right-3 left-0 h-full w-auto rounded-photo bg-surface-alt object-cover shadow-photo w820:right-0"
          />
          <div className="absolute top-5 left-3.75 w-52.5 rounded-float bg-card p-3.25 shadow-float w520:w-62 w520:max-w-1/2 w520:px-4.5 w520:py-4 w1080:top-10.75 w1080:-left-10.5">
            <p className="text-label leading-tight font-bold text-brand w520:text-lead-sm w520:leading-tight">
              {t('hero.floatTitle')}
            </p>
            <p className="mt-2.25 border-t border-border pt-2 text-meta text-foreground">
              {t('hero.floatText')}
            </p>
          </div>
          <span className="absolute bottom-4.5 left-4.5 rounded-note bg-photo-note px-2.75 py-2 text-nav-sm text-foreground">
            {t('examples.illustrative')}
          </span>
        </div>
      </div>
    </section>
  );
}
