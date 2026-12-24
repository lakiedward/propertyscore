import { Trans, useTranslation } from 'react-i18next';
import { TextLink } from '@/components/navigation/text-link';

type InactiveInspectorNoticeProps = {
  kind: 'withdraw' | 'reactivateToComplete' | 'reactivateToSendBack';
};

export function InactiveInspectorNotice({ kind }: InactiveInspectorNoticeProps) {
  const { t } = useTranslation('inspectionReview');

  return (
    <p role="status" className="text-small text-warning">
      <Trans
        t={t}
        i18nKey={`inactiveInspector.${kind}`}
        components={{
          users: <TextLink to="/admin/users" size="inherit" className="underline" />,
        }}
      />
    </p>
  );
}
