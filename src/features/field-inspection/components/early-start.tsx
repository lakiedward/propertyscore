import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@/components/ui/checkbox';
import { TimeField } from './time-field';

export type EarlyAgreement = { startsAt: string; isAgreed: boolean; time: string };

type EarlyStartProps = {
  agreement: EarlyAgreement;
  isFuture: boolean;
  isDisabled: boolean;
  onChange: (agreement: EarlyAgreement) => void;
};

export function EarlyStart({ agreement, isFuture, isDisabled, onChange }: EarlyStartProps) {
  const { t } = useTranslation('fieldInspection');
  const checkId = useId();
  const hintId = useId();
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border-subtle p-3">
      <div className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={checkId}
          checked={agreement.isAgreed}
          disabled={isDisabled}
          aria-describedby={hintId}
          onCheckedChange={(checked) => {
            onChange({ ...agreement, isAgreed: checked === true });
          }}
        />
        <label htmlFor={checkId} className="text-small font-semibold">
          {t('early.agreed')}
        </label>
      </div>
      <p id={hintId} className="text-caption text-muted-foreground">
        {t('early.hint')}
      </p>
      {agreement.isAgreed ? (
        <TimeField
          label={t('early.time')}
          value={agreement.time}
          error={isFuture ? t('noAccess.future') : null}
          isDisabled={isDisabled}
          onChange={(time) => {
            onChange({ ...agreement, time });
          }}
        />
      ) : null}
    </div>
  );
}
