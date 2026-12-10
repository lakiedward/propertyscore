import { useId } from 'react';
import { PartnersProgram } from './partners-program';

export function PartnersPage() {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="bg-card pt-10 pb-16 w820:py-14 w960:py-24">
      <PartnersProgram titleAs="h1" titleId={titleId} hasProgramLink={false} />
    </section>
  );
}
