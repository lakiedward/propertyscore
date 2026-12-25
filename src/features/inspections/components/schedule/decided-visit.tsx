import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { VisitDecisions } from './visit-decisions';
import { VisitFacts, type ListedVisit } from './visit-facts';

type DecidedVisitProps = {
  visit: ListedVisit;
  isMoved: boolean;
  onMoved: (visit: ListedVisit) => void;
  onLeft: () => void;
};

export function DecidedVisit({ visit, isMoved, onMoved, onLeft }: DecidedVisitProps) {
  const { t } = useTranslation('inspections');

  return (
    <>
      <VisitFacts visit={visit} />
      {isMoved ? (
        <Alert tone="success">
          <AlertDescription>{t('schedule.awaiting.movedUnassigned')}</AlertDescription>
        </Alert>
      ) : null}
      <VisitDecisions
        inspectionId={visit.id}
        client={{ name: visit.client_name, phone: visit.client_phone }}
        onLeft={onLeft}
        onMoved={(startsAt) => {
          onMoved({
            ...visit,
            starts_at: startsAt,
            inspector_name: null,
            former_inspector_name: null,
          });
        }}
      />
    </>
  );
}
