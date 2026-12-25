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
};

export function ClientCallDialog({ inspectionId, decisionId, isAwaiting }: ClientCallDialogProps) {
  const { t } = useTranslation('inspections');
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState<SettleProblem | null>(null);
  const record = useRecordClientCall();

  const handleConfirm = async () => {
    const result = await record.mutateAsync({ inspectionId, decisionId });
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
        setProblem(null);
      }}
      title={t('schedule.call.title')}
      description={t(isAwaiting ? 'schedule.call.textAwaiting' : 'schedule.call.text')}
      confirmLabel={t('schedule.call.confirm')}
      isPending={record.isPending}
      onConfirm={() => void handleConfirm()}
      trigger={
        <Button type="button" size="md" className="touch-target max-sm:h-control">
          <PhoneCallIcon aria-hidden />
          {t('schedule.call.open')}
        </Button>
      }
    >
      {problem === null ? null : <SettleProblemAlert problem={problem} />}
    </ConfirmDialog>
  );
}
