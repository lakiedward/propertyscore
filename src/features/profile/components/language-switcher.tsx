import { cva } from 'class-variance-authority';
import { LanguagesIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SUPPORTED_LOCALES } from '@/i18n/i18n';
import { useLocale } from '@/i18n/use-locale';
import { useChangeLocale } from '../hooks/use-change-locale';

const segmentedGroupVariants = cva('', {
  variants: {
    tone: {
      light: 'inline-flex gap-0.5 rounded-md border border-border bg-card p-0.75',
      dark: 'flex w-full gap-2',
    },
  },
});

const segmentedItemVariants = cva('', {
  variants: {
    tone: {
      light:
        'touch-target h-7.5 min-w-0 rounded-segment px-2.5 text-caption font-semibold text-muted-foreground hover:bg-secondary hover:text-brand data-[state=on]:bg-primary data-[state=on]:text-primary-foreground',
      dark: 'h-11 flex-1 rounded-full border border-on-inverse/30 bg-transparent text-label text-on-inverse hover:bg-on-inverse/10 hover:text-on-inverse focus-visible:ring-focus-inverse data-[state=on]:border-cta data-[state=on]:bg-cta data-[state=on]:text-cta-foreground',
    },
  },
});

type LanguageSwitcherProps = {
  userId?: string | undefined;
  variant?: 'menu' | 'segmented';
  tone?: 'dark' | 'light';
  label?: string;
};

export function LanguageSwitcher({
  userId,
  variant = 'menu',
  tone = 'dark',
  label,
}: LanguageSwitcherProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const handleChange = useChangeLocale(userId);

  if (variant === 'segmented') {
    const isCompact = tone === 'light';
    return (
      <ToggleGroup
        type="single"
        value={locale}
        onValueChange={handleChange}
        aria-label={label ?? t('language.label')}
        className={segmentedGroupVariants({ tone })}
      >
        {SUPPORTED_LOCALES.map((option) => (
          <ToggleGroupItem
            key={option}
            value={option}
            lang={option}
            aria-label={isCompact ? t(`language.${option}`) : undefined}
            className={segmentedItemVariants({ tone })}
          >
            {isCompact ? t(`language.short.${option}`) : t(`language.${option}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm">
          <LanguagesIcon aria-hidden />
          <span className="sr-only">{t('language.label')}</span>
          <span lang={locale} className="2xl:hidden">
            {t(`language.short.${locale}`)}
          </span>
          <span lang={locale} className="hidden 2xl:inline">
            {t(`language.${locale}`)}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={locale} onValueChange={handleChange}>
          {SUPPORTED_LOCALES.map((option) => (
            <DropdownMenuRadioItem key={option} value={option} lang={option}>
              {t(`language.${option}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
