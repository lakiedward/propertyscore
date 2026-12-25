import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GoogleMark } from '@/components/brand/google-mark';
import { LegalText } from '@/components/legal/legal-text';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SOCIAL_PROVIDERS, type SocialProvider } from '../auth.types';

const PROVIDER_LOOKS: Readonly<Record<SocialProvider, { mark: ReactNode; className: string }>> = {
  google: {
    mark: <GoogleMark />,
    className:
      'border-border bg-card text-foreground hover:border-border-control hover:bg-secondary',
  },
};

type SocialSignInProps = {
  pendingProvider?: SocialProvider | undefined;
  onSelect: (provider: SocialProvider) => void;
};

export function SocialSignIn({ pendingProvider, onSelect }: SocialSignInProps) {
  const { t } = useTranslation('auth');

  return (
    <>
      <div className="flex flex-col gap-2.5">
        {SOCIAL_PROVIDERS.map((provider) => (
          <Button
            key={provider}
            type="button"
            size="xl"
            aria-busy={pendingProvider === provider}
            disabled={pendingProvider !== undefined}
            onClick={() => {
              onSelect(provider);
            }}
            className={cn('w-full gap-3 border font-bold', PROVIDER_LOOKS[provider].className)}
          >
            {PROVIDER_LOOKS[provider].mark}
            {t(`social.${provider}`)}
          </Button>
        ))}
        <p className="text-small text-muted-foreground">
          <LegalText text={t('social.terms')} opensNewTab />
        </p>
      </div>
      <p className="flex items-center gap-3.5 text-small text-muted-foreground">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        {t('social.or')}
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </p>
    </>
  );
}
