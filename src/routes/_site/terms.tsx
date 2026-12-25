import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '@/features/legal';
import { i18n, loadFeatureNamespaces } from '@/i18n/i18n';
import { pageTitle } from '@/i18n/page-title';

export const Route = createFileRoute('/_site/terms')({
  beforeLoad: () => loadFeatureNamespaces(['legal']),
  head: () => ({ meta: [{ title: pageTitle(i18n.t('legal:terms.title')) }] }),
  component: TermsRoute,
});

function TermsRoute() {
  return <LegalPage document="terms" />;
}
