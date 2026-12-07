import { MessageCircleQuestionIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ReportTab } from '../../../../report-chapter-meta';
import type { ReadyReport } from '../../../../report.types';
import {
  CLOSING_BUILDING_ID,
  viewingQuestions,
  type ViewingQuestionTopic,
} from '../../../../viewing.utils';
import { ClosingCard } from './closing-card';

const TOPIC_TAB: Record<Exclude<ViewingQuestionTopic, 'building'>, ReportTab> = {
  noise: 'noise',
  seismic: 'seismic',
};

const TOPIC_CLASS =
  'inline-flex min-h-7 flex-none items-center rounded-full bg-card px-2.5 text-[12.5px] font-bold text-(--ps-slate-600) underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none';

type ClosingQuestionsProps = {
  report: ReadyReport;
  onOpenChapter: (tab: ReportTab) => void;
};

export function ClosingQuestions({ report, onOpenChapter }: ClosingQuestionsProps) {
  const { t } = useTranslation('smartCheck');
  const questions = viewingQuestions(report);

  return (
    <ClosingCard
      id="report-closing-questions"
      eyebrow={t('report.chapters.closing.questions.eyebrow')}
      title={t('report.chapters.closing.questions.title')}
      lead={questions.length > 0 ? t('report.chapters.closing.questions.lead') : undefined}
    >
      {questions.length === 0 ? (
        <p className="text-[15px] text-muted-foreground">
          {t('report.chapters.closing.questions.empty')}
        </p>
      ) : (
        <ol className="grid gap-3">
          {questions.map(({ code, topic }) => {
            const topicName = t(`report.chapters.closing.questions.topics.${topic}`);
            const label =
              topic === 'building'
                ? t('report.chapters.closing.questions.openBuilding')
                : t('report.chapters.closing.questions.openTopic', { topic: topicName });
            return (
              <li
                key={code}
                className="flex min-w-0 flex-col items-start gap-2 rounded-xl bg-muted/60 p-3.5 w560:flex-row w560:items-center w560:justify-between w560:gap-4"
              >
                <p className="flex min-w-0 items-start gap-2.5 text-[15px] leading-[1.5]">
                  <MessageCircleQuestionIcon
                    aria-hidden
                    className="mt-0.75 size-4.5 flex-none text-(--ps-slate-600)"
                  />
                  {t(`report.chapters.closing.questions.items.${code}`)}
                </p>
                {topic === 'building' ? (
                  <a href={`#${CLOSING_BUILDING_ID}`} aria-label={label} className={TOPIC_CLASS}>
                    {topicName}
                  </a>
                ) : (
                  <button
                    type="button"
                    aria-label={label}
                    onClick={() => {
                      onOpenChapter(TOPIC_TAB[topic]);
                    }}
                    className={TOPIC_CLASS}
                  >
                    {topicName}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </ClosingCard>
  );
}
