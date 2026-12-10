import { Link } from '@tanstack/react-router';
import { ArrowRightIcon, CirclePlayIcon, KeyRoundIcon, LockIcon, LogInIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { formatPrice } from '@/i18n/format';
import { PUBLISH_SECTION } from '@/components/layout/site-navigation';
import { NEW_LISTING_PATH, PUBLISHING_COST } from '../publish.example';
import { ExampleListingCard } from './example-listing-card';

type PublishHeroProps = {
  isSignedIn: boolean;
};

export function PublishHero({ isSignedIn }: PublishHeroProps) {
  const { t } = useTranslation('publish');
  const stats = [
    {
      key: 'cost',
      value: formatPrice(PUBLISHING_COST.amount, PUBLISHING_COST.currency),
      label: t('hero.stats.cost.label'),
    },
    { key: 'time', value: t('hero.stats.time.value'), label: t('hero.stats.time.label') },
    { key: 'review', value: t('hero.stats.review.value'), label: t('hero.stats.review.label') },
  ];

  return (
    <section aria-labelledby="publish-title" className="bg-card pt-10 pb-16 w820:pt-8 w820:pb-18">
      <div className="page-wrap grid grid-cols-1 gap-9 w767:gap-14 w1059:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col items-start justify-center gap-5.5">
          <span className="inline-flex h-8 items-center gap-2 self-center rounded-full bg-step-coral-surface px-3.5 text-caption font-extrabold text-step-coral-ink w820:self-auto">
            <KeyRoundIcon aria-hidden className="size-4" />
            {t('hero.eyebrow')}
          </span>
          <h1
            id="publish-title"
            className="self-stretch text-center text-[38px] leading-[1.14] font-extrabold tracking-title text-foreground w767:text-[60px] w820:text-left"
          >
            <Trans
              t={t}
              i18nKey="hero.title"
              components={{
                accent: <span className="marker-pill" />,
              }}
            />
          </h1>
          <p className="max-w-130 self-center text-center text-lead-sm font-medium text-foreground w767:text-xl w767:leading-relaxed-copy w820:self-auto w820:text-left">
            {t('hero.lead')}
          </p>
          <div className="flex w-full flex-col gap-3 w560:w-auto w560:flex-row w560:flex-wrap w560:items-center">
            <Button
              asChild
              variant="outline"
              size="lg"
              className="gap-2.5 border-(length:--border-width-control) text-lead-sm leading-[1.2] font-bold"
            >
              <a href={`#${PUBLISH_SECTION.steps}`}>
                <CirclePlayIcon aria-hidden />
                {t('hero.seeSteps')}
              </a>
            </Button>
            <Button
              asChild
              variant="cta"
              size="lg"
              className="h-auto min-h-13 gap-2.5 border-(length:--border-width-control) py-2 text-lead-sm leading-tight font-bold whitespace-normal"
            >
              {isSignedIn ? (
                <Link to={NEW_LISTING_PATH}>
                  {t('hero.startSignedIn')}
                  <ArrowRightIcon aria-hidden />
                </Link>
              ) : (
                <Link to="/login" search={{ redirect: NEW_LISTING_PATH }}>
                  <LogInIcon aria-hidden />
                  {t('hero.startSignedOut')}
                  <ArrowRightIcon aria-hidden />
                </Link>
              )}
            </Button>
          </div>
          {isSignedIn ? null : (
            <p className="-mt-2 flex items-start gap-2 self-center text-small leading-copy text-muted-foreground w820:self-auto">
              <LockIcon aria-hidden className="mt-0.75 size-4 shrink-0" />
              {t('hero.accountHint')}
            </p>
          )}
          <dl className="flex w-full items-start justify-between gap-x-3 w820:w-auto w820:flex-wrap w820:justify-start w820:gap-x-8 w820:gap-y-3">
            {stats.map((stat) => (
              <div
                key={stat.key}
                className="flex flex-col-reverse gap-0.5 last:text-right w820:last:text-left"
              >
                <dt className="text-caption leading-copy text-muted-foreground">{stat.label}</dt>
                <dd className="text-card-title leading-copy font-extrabold tracking-figure whitespace-nowrap text-foreground tabular-nums w820:text-[26px]">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <ExampleListingCard />
      </div>
    </section>
  );
}
