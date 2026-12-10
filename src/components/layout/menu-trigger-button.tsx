import { cva, type VariantProps } from 'class-variance-authority';
import { MenuIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const menuTriggerVariants = cva('size-11 shrink-0 rounded-md border', {
  variants: {
    tone: {
      default: 'border-border-control text-brand hover:bg-surface-alt hover:text-brand',
      inverse:
        'border-on-inverse/45 text-on-inverse hover:bg-on-inverse/10 hover:text-on-inverse focus-visible:ring-focus-inverse',
    },
  },
  defaultVariants: { tone: 'default' },
});

type MenuTriggerButtonProps = Omit<ComponentProps<typeof Button>, 'children'> &
  VariantProps<typeof menuTriggerVariants>;

export function MenuTriggerButton({ tone, className, ...props }: MenuTriggerButtonProps) {
  const { t } = useTranslation();

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t('site.header.openMenu')}
      className={cn(menuTriggerVariants({ tone }), className)}
      {...props}
    >
      <MenuIcon aria-hidden />
    </Button>
  );
}
