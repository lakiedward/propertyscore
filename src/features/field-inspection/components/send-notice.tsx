import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { SendCheck } from '../field-inspection.types';
import { formatInspectionScore, isSameShownScore } from '../field-inspection.utils';

type SendNoticeProps = {
  held: SendCheck | null;
  score: number | null;
  unsavedMessage: string | null;
};

export function SendNotice({ held, score, unsavedMessage }: SendNoticeProps) {
  const { t } = useTranslation('fieldInspection');
  const gradeText = (grade: number | null) =>
    grade === null ? t('aside.noGrade') : formatInspectionScore(grade);

  if (unsavedMessage !== null) {
    return (
      <Alert tone="error">
        <AlertDescription>{unsavedMessage}</AlertDescription>
      </Alert>
    );
  }
  if (held?.status === 'unread') {
    return (
      <Alert tone="error">
        <AlertDescription>{t('aside.gradeUnread')}</AlertDescription>
      </Alert>
    );
  }
  if (held?.status === 'requestUnread') {
    return (
      <Alert tone="error">
        <AlertDescription>{t('changes.unread')}</AlertDescription>
      </Alert>
    );
  }
  if (held?.status === 'changed' && isSameShownScore(held.to, score)) {
    return (
      <Alert tone="warning">
        <AlertDescription className="text-foreground">
          {t('aside.gradeChanged', { from: gradeText(held.from), to: gradeText(held.to) })}
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}
