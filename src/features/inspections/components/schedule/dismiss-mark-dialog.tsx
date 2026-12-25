import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useDismissMark, type SettleProblem } from '../../api/visit-decisions.queries';
import { CANCEL_REASON_MAX } from '../../booking.schemas';
import type { MissedInspection } from '../../inspection.types';
import { SettleProblemAlert } from './settle-problem';

type DismissMarkDialogProps = {
  visit: MissedInspection;
  isEnded: boolean;
  isDisabled: boolean;
  onHoldChange: (isHeld: boolean) => void;
  onDone: () => void;
};

export function DismissMarkDialog({
  visit,
  isEnded,
  isDisabled,
  onHoldChange,
  onDone,
}: DismissMarkDialogProps) {
  const { t } = useTranslation('inspections');
  const reasonId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<SettleProblem | null>(null);
  const [target, setTarget] = useState(visit);
  const dismiss = useDismissMark();
  const isUnknown = problem?.kind === 'unknown';

  const handleConfirm = async () => {
    onHoldChange(true);
    const result = await dismiss.mutateAsync({
      visit: target,
      reason: reason.trim(),
      isCheck: isUnknown,
    });
    onHoldChange(result.kind === 'unknown');
    if (result.kind === 'saved') {
      setIsOpen(false);
      setProblem(null);
      toast.success(t(isEnded ? 'schedule.dismiss.doneEnded' : 'schedule.dismiss.doneRunning'));
      onDone();
    } else if (result.kind === 'changed') {
      setIsOpen(false);
      setProblem(null);
      toast.error(t('schedule.settle.changed'));
    } else {
      setProblem(result);
    }
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!isUnknown) {
          setTarget(visit);
          setProblem(null);
        }
      }}
      title={t('schedule.dismiss.title')}
      description={t(isEnded ? 'schedule.dismiss.textEnded' : 'schedule.dismiss.textRunning')}
      confirmLabel={t(isUnknown ? 'schedule.settle.checkAgain' : 'schedule.dismiss.confirm')}
      footerNote={problem === null ? null : <SettleProblemAlert problem={problem} />}
      isPending={dismiss.isPending}
      onConfirm={() => void handleConfirm()}
      trigger={
        <Button
          type="button"
          variant="outline"
          size="md"
          className="touch-target"
          disabled={isDisabled}
        >
          {t('schedule.dismiss.open')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field>
          <FieldLabel htmlFor={reasonId}>{t('schedule.decision.reason')}</FieldLabel>
          <Textarea
            id={reasonId}
            value={reason}
            maxLength={CANCEL_REASON_MAX}
            readOnly={dismiss.isPending || isUnknown}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
          <FieldDescription className="text-caption">{t('schedule.healthHint')}</FieldDescription>
        </Field>
      </div>
    </ConfirmDialog>
  );
}
