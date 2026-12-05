import { cva } from 'class-variance-authority';
import type { WizardTone } from '@/components/navigation/wizard-tone';

const labelVariants = cva(
  'mb-1 rounded-full px-2.25 py-0.75 text-meta font-extrabold whitespace-nowrap',
  {
    variants: {
      tone: {
        physical: 'bg-primary text-primary-foreground',
        smartcheck: 'bg-info text-info-foreground',
      },
    },
  },
);

const headVariants = cva(
  'grid size-6.5 rotate-45 place-items-center rounded-full rounded-br-none border-2 border-card',
  {
    variants: {
      tone: { physical: 'bg-primary', smartcheck: 'bg-info' },
    },
  },
);

type AddressPinProps = {
  label?: string;
  tone?: WizardTone;
};

export function AddressPin({ label, tone = 'physical' }: AddressPinProps) {
  return (
    <span aria-hidden="true" className="pointer-events-none grid justify-items-center">
      {label ? <span className={labelVariants({ tone })}>{label}</span> : null}
      <span className={headVariants({ tone })}>
        <span className="size-2.5 rounded-full bg-cta" />
      </span>
    </span>
  );
}
