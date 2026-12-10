import { cva } from 'class-variance-authority';

export const stepAlignVariants = cva('', {
  variants: {
    align: {
      start: '',
      center: '',
      end: '',
    },
    from: {
      w760: '',
      w820: '',
    },
  },
  compoundVariants: [
    { from: 'w760', align: 'center', className: 'w760:items-center w760:text-center' },
    { from: 'w760', align: 'end', className: 'w760:items-end w760:text-right' },
    { from: 'w820', align: 'start', className: 'w820:items-start w820:text-left' },
    { from: 'w820', align: 'center', className: 'w820:items-center w820:text-center' },
    { from: 'w820', align: 'end', className: 'w820:items-end w820:text-right' },
  ],
});
