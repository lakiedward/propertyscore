import { PlusIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { ServiceCard } from '@/components/property/service-card';
import { SERVICE_PRICES } from '@/config/pricing';
import heroSmallImage from '@/assets/home/hero-living-800.webp';
import heroImage from '@/assets/home/hero-living.webp';

const HERO_SIZES = '(min-width: 821px) 52vw, 100vw';

export function HomeHero() {
  const { t } = useTranslation('home');

  return (
    <section
      aria-labelledby="home-title"
      className="overflow-hidden bg-background pt-10 pb-16 w820:pt-16 w820:pb-26"
    >
      <div className="page-wrap grid grid-cols-1 gap-4.5 w820:grid-cols-[1fr_1.04fr] w820:gap-7.5 w1080:gap-12.5">
        <div>
          <h1
            id="home-title"
            className="mb-10 text-center text-section leading-[1.2] text-brand w820:mt-4.75 w820:mb-5 w820:text-left w820:text-display"
          >
            <span className="block">{t('hero.titleLead')}</span>
            <span className="marker-under">{t('hero.titleAccent')}</span>
          </h1>
          <p className="max-w-130 text-lead-sm text-muted-foreground">{t('hero.lead')}</p>
          <div
            aria-label={t('hero.servicesLabel')}
            role="group"
            className="mt-10 flex flex-col gap-4.5 w820:mt-8"
          >
            <ServiceCard
              tone="online"
              destination={{ to: '/check' }}
              amount={SERVICE_PRICES.smartCheck.amount}
              currency={SERVICE_PRICES.smartCheck.currency}
              action={t('hero.smartCheck.action')}
              brand={
                <Logo
                  product="smartcheck"
                  tone="inverse"
                  size="card"
                  className="gap-1 text-logo-sm w820:gap-2 w820:text-logo-card [&>svg]:size-7 w820:[&>svg]:size-8.5"
                />
              }
            >
              <Trans t={t} i18nKey="hero.smartCheck.text" components={{ strong: <strong /> }} />
            </ServiceCard>
            <ServiceCard
              tone="forest"
              destination={{ to: '/', hash: HOME_SECTION.physical }}
              amount={SERVICE_PRICES.physical.amount}
              currency={SERVICE_PRICES.physical.currency}
              action={t('hero.physical.action')}
              brand={
                <Logo
                  product="physical"
                  tone="inverse"
                  size="card"
                  className="gap-1 text-logo-sm w820:gap-2 w820:text-logo-card [&>svg]:size-7 w820:[&>svg]:size-8.5"
                />
              }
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
                    {t('hero.physical.included')}
                  </span>
                </span>
              }
            >
              <Trans t={t} i18nKey="hero.physical.text" components={{ strong: <strong /> }} />
            </ServiceCard>
          </div>
        </div>
        <div className="relative isolate min-h-97.5 w520:min-h-125 w820:min-h-162.5 w1080:min-h-152.5">
          <div
            aria-hidden="true"
            className="absolute -top-7 -right-7 bottom-9 left-9 -z-10 hidden rounded-2xl bg-category-transport-fill w820:block"
          />
          <img
            src={heroImage}
            srcSet={`${heroSmallImage} 800w, ${heroImage} 1672w`}
            sizes={HERO_SIZES}
            alt={t('hero.imageAlt')}
            width={1672}
            height={941}
            fetchPriority="high"
            className="absolute inset-0 size-full rounded-photo bg-surface-alt object-cover w820:shadow-photo"
          />
          <div className="absolute top-5 left-3.75 w-min rounded-float bg-card p-3.25 shadow-float w520:px-4.5 w520:py-4 w1080:top-10.75 w1080:-left-10.5">
            <p className="text-label leading-tight font-bold whitespace-nowrap text-brand w520:text-lead-sm w520:leading-tight">
              {t('hero.floatTitle')}
            </p>
            <p className="mt-2.25 border-t border-border pt-2 text-meta text-foreground">
              {t('hero.floatText')}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
