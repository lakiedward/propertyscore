import { useTranslation } from 'react-i18next';
import { LEGAL_SECTIONS, type LegalDocument, type LegalSection } from '../legal.config';

export function useLegalDocument(document: LegalDocument) {
  const { t } = useTranslation('legal');
  const sections: LegalSection[] =
    document === 'terms'
      ? LEGAL_SECTIONS.terms.map((id) => ({
          id,
          ...t(`terms.sections.${id}`, { returnObjects: true }),
        }))
      : LEGAL_SECTIONS.privacy.map((id) => ({
          id,
          ...t(`privacy.sections.${id}`, { returnObjects: true }),
        }));

  return {
    title: t(`${document}.title`),
    version: t(`${document}.version`),
    intro: document === 'privacy' ? t('privacy.intro') : null,
    sections,
  };
}
