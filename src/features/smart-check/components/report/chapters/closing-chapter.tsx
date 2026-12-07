import type { ReportChapterProps } from '../report-chapter-props';
import { ClosingBuilding } from './closing/closing-building';
import { ClosingDeclared } from './closing/closing-declared';
import { ClosingMethod } from './closing/closing-method';
import { ClosingNextStep } from './closing/closing-next-step';
import { ClosingQuestions } from './closing/closing-questions';

export function ClosingChapter({ report, onOpenChapter }: ReportChapterProps) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5.5">
      <ClosingQuestions report={report} onOpenChapter={onOpenChapter} />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5.5 w1059:grid-cols-2">
        <ClosingBuilding report={report} />
        <ClosingDeclared report={report} />
      </div>
      <ClosingNextStep report={report} />
      <ClosingMethod report={report} />
    </div>
  );
}
