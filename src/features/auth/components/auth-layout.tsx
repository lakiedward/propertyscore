import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { MainContent } from '@/components/layout/main-content';
import { SkipLink } from '@/components/layout/skip-link';
import { AuthPhotoPanel } from './auth-photo-panel';

type AuthLayoutProps = {
  languageSwitcher: ReactNode;
  children: ReactNode;
};

export function AuthLayout({ languageSwitcher, children }: AuthLayoutProps) {
  const { t } = useTranslation('auth');

  return (
    <div className="flex min-h-svh flex-wrap bg-card w920:h-svh w920:overflow-hidden">
      <SkipLink />
      <AuthPhotoPanel />
      <div className="flex grow basis-110 flex-col px-5 pt-4 pb-8 w920:h-svh w920:overflow-y-auto w920:px-[clamp(24px,4vw,48px)] w920:py-4 short:py-1">
        <Link
          to="/"
          className="touch-target inline-flex items-center gap-1.5 self-start rounded-full text-small font-nav text-brand hover:text-link-hover focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none w920:hidden"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('layout.backToSite')}
        </Link>
        <div className="order-last flex justify-center pt-6 w920:order-none w920:justify-end w920:pt-0">
          {languageSwitcher}
        </div>
        <MainContent className="flex flex-1 items-center justify-center pt-3">
          <div className="flex w-full max-w-105 flex-col gap-3.5 short:gap-2.5">
            <Link
              to="/"
              aria-label={t('layout.brandHome')}
              className="touch-target mb-4 self-center rounded-md focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none w920:hidden"
            >
              <Logo size="md" isDecorative />
            </Link>
            <h1 className="sr-only w920:hidden">{t('layout.title.full')}</h1>
            {children}
          </div>
        </MainContent>
      </div>
    </div>
  );
}
