import { HOME_SECTION } from '@/components/layout/site-navigation';
import { PartnersProgram } from './partners-program';

const TITLE_ID = 'partners-title';

export function PartnersSection() {
  return (
    <section
      id={HOME_SECTION.partners}
      aria-labelledby={TITLE_ID}
      className="border-y border-border-subtle bg-card py-16 w820:py-18 w960:py-24"
    >
      <PartnersProgram titleAs="h2" titleId={TITLE_ID} hasProgramLink />
    </section>
  );
}
