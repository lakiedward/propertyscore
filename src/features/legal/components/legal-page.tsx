import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { LegalText } from '@/components/legal/legal-text';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { scrollAgainIfAlreadyThere } from '@/lib/scroll';
import { useLegalDocument } from '../hooks/use-legal-document';
import type { LegalDocument, LegalSection } from '../legal.config';
import { LegalBlocks } from './legal-blocks';

type LegalPageProps = {
  document: LegalDocument;
};

export function LegalPage({ document }: LegalPageProps) {
  const { t } = useTranslation('legal');
  const { title, version, intro, sections } = useLegalDocument(document);

  return (
    <div className="page-wrap grid grid-cols-1 gap-x-12 gap-y-5 py-8 lg:grid-cols-[17rem_minmax(0,46rem)] lg:py-14">
      <header className="flex flex-col gap-2 lg:col-start-2">
        <h1 className="text-h2 text-balance wrap-anywhere">{title}</h1>
        <p className="text-small text-muted-foreground">{version}</p>
        {intro ? (
          <p className="mt-2 text-body leading-relaxed-copy text-ink-soft">
            <LegalText text={intro} />
          </p>
        ) : null}
      </header>
      <CollapsibleSection
        isCollapsible
        className="overflow-hidden rounded-lg border border-card bg-card shadow-card-soft lg:hidden"
      >
        <CollapsibleSectionTrigger look="bar" className="text-body font-bold">
          {t('contents')}
        </CollapsibleSectionTrigger>
        <CollapsibleContent>
          <Contents
            document={document}
            label={t('contents')}
            sections={sections}
            className="px-3.5 py-1"
          />
        </CollapsibleContent>
      </CollapsibleSection>
      <aside className="max-lg:hidden lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <Contents
          document={document}
          label={t('contents')}
          sections={sections}
          className="sticky top-[calc(var(--header-height)+1.5rem)]"
        />
      </aside>
      <div className="flex flex-col gap-8 lg:col-start-2">
        {sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-title`}
            className="flex scroll-mt-4 flex-col gap-3"
          >
            <h2 id={`${section.id}-title`} className="text-h4 wrap-anywhere">
              {section.title}
            </h2>
            <LegalBlocks blocks={section.blocks} />
          </section>
        ))}
      </div>
    </div>
  );
}

type ContentsProps = {
  document: LegalDocument;
  label: string;
  sections: readonly LegalSection[];
  className: string;
};

function Contents({ document, label, sections, className }: ContentsProps) {
  return (
    <nav aria-label={label} className={className}>
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <Link
              to={`/${document}`}
              hash={section.id}
              onClick={(event) => {
                scrollAgainIfAlreadyThere(event, `/${document}`, section.id);
              }}
              className="flex min-h-touch items-center rounded-md text-body-sm font-semibold text-brand hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none lg:min-h-9"
            >
              {section.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
