import { createFileRoute } from '@tanstack/react-router';
import { PartnersPage } from '@/features/home';
import { i18n, loadFeatureNamespaces } from '@/i18n/i18n';
import { pageTitle } from '@/i18n/page-title';

export const Route = createFileRoute('/_site/partners')({
  beforeLoad: () => loadFeatureNamespaces(['home']),
  head: () => ({ meta: [{ title: pageTitle(i18n.t('home:partners.pageTitle')) }] }),
  component: PartnersPage,
});
