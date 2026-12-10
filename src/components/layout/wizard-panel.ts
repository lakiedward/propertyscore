import { cva } from 'class-variance-authority';

export const wizardPanelVariants = cva(
  'w820:border w820:border-card w820:bg-card w820:shadow-card-soft',
  {
    variants: {
      tone: { physical: 'w820:rounded-photo', smartcheck: 'w820:rounded-lg' },
      padding: { default: '', flush: 'w820:overflow-hidden' },
    },
    compoundVariants: [
      { tone: 'physical', padding: 'default', className: 'w820:p-6' },
      { tone: 'smartcheck', padding: 'default', className: 'w820:p-7' },
    ],
    defaultVariants: { padding: 'default' },
  },
);
