import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '@/features/legal';
import { i18n, loadFeatureNamespaces } from '@/i18n/i18n';
import { pageTitle } from '@/i18n/page-title';

export const Route = createFileRoute('/_site/privacy')({
  beforeLoad: () => loadFeatureNamespaces(['legal']),
  head: () => ({ meta: [{ title: pageTitle(i18n.t('legal:privacy.title')) }] }),
  component: PrivacyRoute,
});

function PrivacyRoute() {
  return <LegalPage document="privacy" />;
}
