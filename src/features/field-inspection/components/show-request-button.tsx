import { ArrowUpIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

type ShowRequestButtonProps = {
  shouldFocus: boolean;
  onClick: () => void;
};

export function ShowRequestButton({ shouldFocus, onClick }: ShowRequestButtonProps) {
  const { t } = useTranslation('fieldInspection');
  const button = useRef<HTMLButtonElement>(null);
  const shouldFocusOnMount = useRef(shouldFocus);

  useEffect(() => {
    if (shouldFocusOnMount.current) {
      button.current?.focus();
    }
  }, []);

  return (
    <Button ref={button} type="button" className="w-full scroll-mb-40" onClick={onClick}>
      <ArrowUpIcon aria-hidden />
      {t('changes.show')}
    </Button>
  );
}
