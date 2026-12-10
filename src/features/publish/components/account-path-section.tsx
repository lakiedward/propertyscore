import { Link } from '@tanstack/react-router';
import {
  ArrowRightIcon,
  ClipboardListIcon,
  GlobeIcon,
  LogInIcon,
  ShieldCheckIcon,
  UserCheckIcon,
  UserRoundIcon,
  type LucideIcon,
} from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { PUBLISH_SECTION } from '@/components/layout/site-navigation';
import { NEW_LISTING_PATH } from '../publish.example';

type PathStepKey = 'prepare' | 'account' | 'publish';

const PATH_STEPS: readonly { key: PathStepKey; icon: LucideIcon }[] = [
  { key: 'prepare', icon: ClipboardListIcon },
  { key: 'account', icon: UserRoundIcon },
  { key: 'publish', icon: GlobeIcon },
];

type AccountPathSectionProps = {
  isSignedIn: boolean;
};

export function AccountPathSection({ isSignedIn }: AccountPathSectionProps) {
  const { t } = useTranslation('publish');

  return (
    <section
      id={PUBLISH_SECTION.account}
      aria-labelledby="account-path-title"
      className="bg-background"
    >
      <div className="page-wrap flex flex-col gap-7 py-16 w767:py-20">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div className="flex w-full flex-col gap-1.5 text-center w767:w-auto w767:text-left">
            <p className="text-eyebrow leading-copy text-muted-foreground uppercase">
              {t('path.eyebrow')}
            </p>
            <h2 id="account-path-title" className="text-h2 leading-heading text-foreground">
              <Trans
                t={t}
                i18nKey="path.title"
                components={{
                  lead: <span className="block" />,
                  accent: <span className="block text-heading-accent" />,
                }}
              />
            </h2>
          </div>
          <p className="mx-auto max-w-105 text-center text-body text-muted-foreground w767:mx-0 w767:text-left">
            {t('path.intro')}
          </p>
        </div>
        <ol className="grid grid-cols-1 overflow-hidden rounded-2xl border border-border-hairline bg-card shadow-panel w767:grid-cols-3">
          {PATH_STEPS.map((step, index) => {
            const isAccount = step.key === 'account';
            const Icon = step.icon;
            return (
              <li
                key={step.key}
                className={cn(
                  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3.5 p-7 w767:flex w767:flex-col w767:items-stretch',
                  isAccount ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground',
                )}
              >
                <span className="contents w767:flex w767:items-center w767:justify-between w767:gap-3">
                  <span
                    className={cn(
                      'col-start-1 row-start-1 grid size-13 place-items-center rounded-[15px]',
                      isAccount ? 'bg-cta text-cta-foreground' : 'bg-secondary text-brand',
                    )}
                  >
                    <Icon aria-hidden className="size-6" />
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'col-start-3 row-start-1 text-[44px] leading-none font-extrabold tracking-title tabular-nums',
                      isAccount ? 'text-cta/35' : 'text-number-ghost',
                    )}
                  >
                    {index + 1}
                  </span>
                </span>
                <span
                  className={cn(
                    'col-start-2 row-start-1 justify-self-start rounded-full px-2.5 py-1 text-meta leading-copy font-extrabold tracking-label uppercase w767:self-start',
                    isAccount ? 'bg-cta/16 text-cta' : 'bg-background text-muted-foreground',
                  )}
                >
                  {t(`path.steps.${step.key}.tag`)}
                </span>
                <strong className="col-span-3 text-title-xs leading-tight font-bold tracking-snug-title">
                  {t(`path.steps.${step.key}.title`)}
                </strong>
                <span
                  className={cn(
                    'col-span-3 text-body-sm leading-copy',
                    isAccount ? 'text-on-inverse-soft' : 'text-muted-foreground',
                  )}
                >
                  {t(`path.steps.${step.key}.text`)}
                </span>
                {isAccount ? (
                  <div className="col-span-3">
                    <AccountActions isSignedIn={isSignedIn} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
        <p className="flex items-start gap-2 text-small leading-copy text-muted-foreground">
          <ShieldCheckIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
          {t('path.note')}
        </p>
      </div>
    </section>
  );
}

const ACTION_CLASS =
  'h-auto min-h-11 px-4 text-body-sm font-extrabold focus-visible:ring-focus-inverse focus-visible:ring-offset-primary [&_svg]:size-4.5';

type AccountActionsProps = {
  isSignedIn: boolean;
};

function AccountActions({ isSignedIn }: AccountActionsProps) {
  const { t } = useTranslation('publish');

  if (isSignedIn) {
    return (
      <div className="flex flex-wrap justify-center gap-2 pt-2 w767:justify-start">
        <Button asChild variant="cta" className={ACTION_CLASS}>
          <Link to={NEW_LISTING_PATH}>
            <UserCheckIcon aria-hidden />
            {t('path.continue')}
            <ArrowRightIcon aria-hidden />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap justify-center gap-2 pt-2 w767:justify-start">
      <Button asChild variant="cta" className={ACTION_CLASS}>
        <Link to="/login" search={{ redirect: NEW_LISTING_PATH }}>
          <LogInIcon aria-hidden />
          {t('path.signIn')}
        </Link>
      </Button>
      <Button asChild variant="outlineInverse" className={cn(ACTION_CLASS, 'font-bold')}>
        <Link to="/sign-up" search={{ redirect: NEW_LISTING_PATH }}>
          {t('path.signUp')}
        </Link>
      </Button>
    </div>
  );
}
