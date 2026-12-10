import { cva } from 'class-variance-authority';
import { CheckIcon, MinusIcon, XIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ComparisonValue = 'yes' | 'no' | 'partial';

type ComparisonColumn = {
  key: string;
  label: string;
  header: ReactNode;
  shortHeader?: ReactNode;
  tone: 'physical' | 'online';
};

type PricingComparisonProps = {
  caption: string;
  featureHeader: string;
  columns: readonly [ComparisonColumn, ComparisonColumn];
  rows: readonly {
    key: string;
    label: string;
    note?: string;
    cells: readonly { value: ComparisonValue; text: string }[];
  }[];
  valueLabels: Readonly<Record<ComparisonValue, string>>;
};

const VALUE_ICON = { yes: CheckIcon, no: XIcon, partial: MinusIcon } as const;

const columnToneVariants = cva('', {
  variants: {
    tone: {
      physical: 'w820:bg-surface-physical-col',
      online: 'w820:bg-info-surface',
    },
  },
  defaultVariants: { tone: 'online' },
});

const valueVariants = cva('grid size-7.5 shrink-0 place-items-center rounded-full', {
  variants: {
    value: {
      yes: 'bg-primary text-cta',
      no: 'bg-surface-sunken text-muted-foreground',
      partial: 'bg-warning-surface text-warning',
    },
  },
});

const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_3rem_3rem] items-center gap-x-1 w820:table-row';

export function PricingComparison({
  caption,
  featureHeader,
  columns,
  rows,
  valueLabels,
}: PricingComparisonProps) {
  return (
    <div>
      <table className="w-full border-separate border-spacing-0 text-left w820:-mx-3 w820:w-[calc(100%+1.5rem)] w820:border-spacing-x-3">
        <caption className="sr-only">{caption}</caption>
        <thead className="block w820:table-header-group">
          <tr className={cn(ROW_GRID, 'pb-2')}>
            <th
              scope="col"
              className="align-bottom text-body font-extrabold tracking-eyebrow text-muted-foreground uppercase w820:table-cell w820:w-[27%] w820:py-3.5"
            >
              <span className="sr-only w820:not-sr-only">{featureHeader}</span>
            </th>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'grid place-items-center w820:table-cell w820:place-items-stretch w820:rounded-t-lg w820:p-4',
                  columnToneVariants({ tone: column.tone }),
                )}
              >
                {column.shortHeader ? (
                  <>
                    <span className="w820:hidden">{column.shortHeader}</span>
                    <span className="hidden w820:block">{column.header}</span>
                  </>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block w820:table-row-group">
          {rows.map((row) => (
            <tr
              key={row.key}
              className={cn(
                ROW_GRID,
                'border-t border-border-subtle py-3.5 w820:py-0 [&:last-child>td]:w820:rounded-b-lg',
              )}
            >
              <th
                scope="row"
                className="flex flex-col gap-0.5 border-border-subtle text-label font-extrabold text-brand w820:table-cell w820:border-t w820:py-4 w820:align-top"
              >
                {row.label}
                {row.note ? (
                  <span className="text-meta font-normal text-muted-foreground w820:hidden">
                    {row.note}
                  </span>
                ) : null}
              </th>
              {row.cells.map((cell, index) => {
                const Icon = VALUE_ICON[cell.value];
                const column = columns[index];
                return (
                  <td
                    key={column?.key ?? index}
                    className={cn(
                      'grid place-items-center text-label leading-[1.4] font-normal text-muted-foreground w820:table-cell w820:place-items-stretch w820:p-4 w820:align-top',
                      columnToneVariants({ tone: column?.tone }),
                    )}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={valueVariants({ value: cell.value })}>
                        <Icon aria-hidden className="size-4" strokeWidth={3} />
                      </span>
                      <span className="sr-only w820:not-sr-only">
                        {column ? (
                          <span className="sr-only w820:hidden">{column.label}, </span>
                        ) : null}
                        <span className="sr-only">{valueLabels[cell.value]}: </span>
                        {cell.text}
                      </span>
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
