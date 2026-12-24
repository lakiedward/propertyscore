import { PhoneIcon } from 'lucide-react';
import { phoneHref } from '../../inspection.utils';

type VisitContactProps = {
  name: string | null;
  phone: string | null;
};

export function VisitContact({ name, phone }: VisitContactProps) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2">
      {name ? <span className="min-w-0 wrap-anywhere">{name}</span> : null}
      {phone ? (
        <a
          href={phoneHref(phone)}
          className="touch-target inline-flex items-center gap-1 rounded-sm font-bold text-brand tabular-nums underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
        >
          <PhoneIcon aria-hidden className="size-3.5" />
          {phone}
        </a>
      ) : null}
    </span>
  );
}
