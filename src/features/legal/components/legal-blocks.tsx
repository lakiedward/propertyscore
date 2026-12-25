import { LegalText } from '@/components/legal/legal-text';
import type { LegalBlock } from '../legal.config';

type LegalBlocksProps = {
  blocks: readonly LegalBlock[];
};

export function LegalBlocks({ blocks }: LegalBlocksProps) {
  return (
    <div className="flex flex-col gap-3 text-body leading-relaxed-copy text-ink-soft">
      {blocks.map((block, index) => (
        <LegalBlockContent key={index} block={block} />
      ))}
    </div>
  );
}

function LegalBlockContent({ block }: { block: LegalBlock }) {
  if (block.heading) {
    return <h3 className="mt-2 text-body font-extrabold text-foreground">{block.heading}</h3>;
  }
  if (block.items) {
    return (
      <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-brand">
        {block.items.map((item) => (
          <li key={item}>
            <LegalText text={item} />
          </li>
        ))}
      </ul>
    );
  }
  if (block.table) {
    return <LegalTable {...block.table} />;
  }
  return <p>{block.text ? <LegalText text={block.text} /> : null}</p>;
}

function LegalTable({ head, rows }: NonNullable<LegalBlock['table']>) {
  return (
    <table className="w-full table-fixed overflow-hidden rounded-lg bg-card text-left text-small leading-normal wrap-anywhere hyphens-auto shadow-card-soft md:text-body-sm">
      <thead>
        <tr className="border-b border-border-subtle">
          {head.map((cell) => (
            <th key={cell} scope="col" className="px-2 py-2.5 font-bold text-foreground md:px-3">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-border-subtle">
        {rows.map((row) => (
          <tr key={row[0]}>
            {row.map((cell, index) => (
              <td key={index} className="px-2 py-2.5 align-top md:px-3">
                <LegalText text={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
