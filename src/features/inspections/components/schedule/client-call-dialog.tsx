import { PhoneCallIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Button } from '@/components/ui/button';
import { useRecordClientCall, type SettleProblem } from '../../api/visit-decisions.queries';
import { SettleProblemAlert } from './settle-problem';

type ClientCallDialogProps = {
  inspectionId: string;
  decisionId: string;
  isAwaiting: boolean;
  isCounted: boolean;
};

export function ClientCallDialog({
  inspectionId,
  decisionId,
  isAwaiting,
  isCounted,
}: ClientCallDialogProps) {
  const { t } = useTranslation('inspections');
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState<SettleProblem | null>(null);
  const record = useRecordClientCall();
  const isUnknown = problem?.kind === 'unknown';

  const handleConfirm = async () => {
    const result = await record.mutateAsync({
      inspectionId,
      decisionId,
      isCheck: isUnknown,
    });
    if (result.kind === 'saved') {
      setIsOpen(false);
      toast.success(t('schedule.call.done'));
      return;
    }
    setProblem(result);
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!isUnknown) {
          setProblem(null);
        }
      }}
      title={t('schedule.call.title')}
      description={t(
        !isAwaiting
          ? 'schedule.call.text'
          : isCounted
            ? 'schedule.call.textCounted'
            : 'schedule.call.textAwaiting',
      )}
      confirmLabel={t(isUnknown ? 'schedule.settle.checkAgain' : 'schedule.call.confirm')}
      footerNote={problem === null ? null : <SettleProblemAlert problem={problem} />}
      isPending={record.isPending}
      onConfirm={() => void handleConfirm()}
      trigger={
        <Button type="button" size="md" className="touch-target max-sm:h-control">
          <PhoneCallIcon aria-hidden />
          {t('schedule.call.open')}
        </Button>
      }
    />
  );
}
