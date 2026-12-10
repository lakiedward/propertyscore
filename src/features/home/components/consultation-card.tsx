import {
  ArrowRightIcon,
  BookOpenIcon,
  CircleDollarSignIcon,
  MapIcon,
  MessageSquareIcon,
  SquareCheckIcon,
} from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { SectionTitle } from './section-title';

const TOPICS = [
  { id: 'report', icon: BookOpenIcon },
  { id: 'viewing', icon: SquareCheckIcon },
  { id: 'negotiation', icon: CircleDollarSignIcon },
  { id: 'zones', icon: MapIcon },
] as const;

export function ConsultationCard() {
  const { t } = useTranslation('home');
  const topicsTitleId = useId();

  return (
    <div className="mt-7 grid grid-cols-1 items-center gap-6 rounded-xl bg-surface-aqua p-6 w820:gap-10 w860:p-10 w1080:grid-cols-[0.9fr_1.1fr]">
      <div className="flex flex-col items-center gap-2.5 text-center w820:items-start w820:text-left">
        <p className="flex items-center gap-1.5 text-meta font-extrabold tracking-label text-aqua-ink uppercase">
          <MessageSquareIcon aria-hidden className="size-4" />
          {t('pricing.consultation.eyebrow')}
        </p>
        <SectionTitle
          as="h3"
          size="card"
          className="text-brand"
          accentClassName="text-aqua-strong"
          lead={t('pricing.consultation.titleLead')}
          accent={t('pricing.consultation.titleAccent')}
        />
        <p className="mb-2 text-body text-muted-foreground">{t('pricing.consultation.text')}</p>
        <Link
          to="/"
          hash={HOME_SECTION.questions}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-md bg-primary px-5 text-label font-extrabold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface-aqua focus-visible:outline-none w820:w-auto"
        >
          {t('pricing.consultation.cta')}
          <ArrowRightIcon aria-hidden className="size-4" />
        </Link>
      </div>
      <div>
        <p id={topicsTitleId} className="sr-only">
          {t('pricing.consultation.topicsTitle')}
        </p>
        <ul aria-labelledby={topicsTitleId} className="grid grid-cols-2 gap-2.5 w820:gap-3">
          {TOPICS.map((topic) => {
            const Icon = topic.icon;
            return (
              <li
                key={topic.id}
                className="flex flex-col items-center gap-2 rounded-lg border border-card bg-card p-3.5 text-center shadow-card-soft w820:flex-row w820:items-start w820:gap-3.5 w820:p-4 w820:text-left"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-icon bg-surface-aqua text-aqua-ink w820:size-11">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-small font-extrabold text-brand w820:text-label">
                    {t(`pricing.consultation.topics.${topic.id}.title`)}
                  </span>
                  <span className="hidden text-small text-muted-foreground w820:block">
                    {t(`pricing.consultation.topics.${topic.id}.text`)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
