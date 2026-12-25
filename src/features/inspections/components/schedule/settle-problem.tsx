import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useErrorMessage } from '@/i18n/error-message';
import type { SettleProblem } from '../../api/visit-decisions.queries';

export function SettleProblemAlert({ problem }: { problem: SettleProblem }) {
  const { t } = useTranslation('inspections');
  const errorMessage = useErrorMessage();
  return (
    <Alert tone="error">
      <AlertDescription>
        {problem.kind === 'rejected'
          ? errorMessage(problem.error)
          : t(`schedule.settle.${problem.kind}`)}
      </AlertDescription>
    </Alert>
  );
}
