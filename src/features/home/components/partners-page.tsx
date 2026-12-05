import { useId } from 'react';
import { PartnersProgram } from './partners-program';

export function PartnersPage() {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="bg-card py-14 w960:py-24">
      <PartnersProgram titleAs="h1" titleId={titleId} hasProgramLink={false} />
    </section>
  );
}
