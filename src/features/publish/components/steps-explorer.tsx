import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  LightbulbIcon,
  SaveIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { PUBLISH_SECTION } from '@/components/layout/site-navigation';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveTabInView } from '@/hooks/use-active-tab-in-view';
import { preferredScrollBehavior } from '@/lib/scroll';
import { cn, oneOf } from '@/lib/utils';
import { PUBLISH_STEP_KEYS, PUBLISH_STEPS, type PublishStepKey } from '../publish.steps';
import { StepPreview } from './step-preview';

type StepsExplorerProps = {
  activeKey: PublishStepKey;
  onStepChange: (step: PublishStepKey) => void;
};

const STEP_NAV_BUTTON_CLASS =
  'gap-1.5 border-(length:--border-width-control) px-3.5 font-bold w480:gap-2 w480:px-4 w767:h-9 w767:gap-1.5 w767:px-3.5 w767:text-small';

export function StepsExplorer({ activeKey, onStepChange }: StepsExplorerProps) {
  const { t } = useTranslation('publish');
  const activeIndex = PUBLISH_STEPS.findIndex((step) => step.key === activeKey);
  const stepListRef = useActiveTabInView<HTMLDivElement>(activeKey, {
    activeSelector: '[data-state="active"]',
    behavior: preferredScrollBehavior(),
    shouldAlwaysCenter: true,
  });
  const lastIndex = PUBLISH_STEPS.length - 1;

  const handleValueChange = (value: string) => {
    const step = oneOf(PUBLISH_STEP_KEYS, value);
    if (step) {
      onStepChange(step);
    }
  };

  const goTo = (index: number) => {
    const step = PUBLISH_STEPS[index];
    if (step) {
      onStepChange(step.key);
    }
  };

  return (
    <section
      id={PUBLISH_SECTION.steps}
      aria-labelledby="publish-steps-title"
      className="bg-card py-16 w767:py-20"
    >
      <div className="page-wrap flex flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <div className="flex w-full flex-col gap-3 text-center w820:w-auto w820:text-left">
            <h2 id="publish-steps-title" className="text-h2 leading-heading text-foreground">
              <Trans
                t={t}
                i18nKey="steps.title"
                components={{
                  accent: <span className="marker-underline" />,
                }}
              />
            </h2>
            <p className="text-lead-sm leading-copy text-muted-foreground">{t('steps.intro')}</p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2.5 w820:flex w820:w-auto w820:flex-wrap">
            <InfoChip
              icon={<ClockIcon />}
              title={t('steps.duration.title')}
              text={t('steps.duration.text')}
            />
            <InfoChip
              icon={<SaveIcon />}
              title={t('steps.autosave.title')}
              text={t('steps.autosave.text')}
            />
          </div>
        </div>
        <Tabs value={activeKey} onValueChange={handleValueChange} className="gap-5">
          <div
            ref={stepListRef}
            className="scrollbar-none scroll-fade-x overflow-x-auto p-0.5 pr-6 pb-2 w1059:overflow-visible w1059:mask-none w1059:pr-0.5 w1059:pb-0.5"
          >
            <TabsList
              variant="line"
              aria-label={t('steps.listLabel')}
              className="relative grid h-auto w-full min-w-195 grid-cols-6 gap-2 p-0 w767:min-w-0"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-[8.333%] top-6.5 h-1 rounded-full bg-border-hairline"
              />
              <span
                aria-hidden="true"
                className="absolute top-6.5 left-[8.333%] h-1 rounded-full bg-primary transition-[width] duration-(--duration-slow) ease-standard"
                style={{ width: `${(activeIndex / PUBLISH_STEPS.length) * 100}%` }}
              />
              {PUBLISH_STEPS.map((step, index) => {
                const isActive = index === activeIndex;
                const isDone = index < activeIndex;
                const Icon = step.icon;
                return (
                  <TabsTrigger
                    key={step.key}
                    value={step.key}
                    className="h-auto flex-col justify-start gap-2.5 rounded-md border-0 px-1 pt-0 pb-3 whitespace-normal text-foreground after:hidden hover:text-foreground focus-visible:border-0 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none data-active:bg-transparent data-active:text-foreground"
                  >
                    <span
                      className={cn(
                        'relative grid size-14 place-items-center rounded-full shadow-step transition-colors duration-(--duration-fast)',
                        isActive && cn(step.hue.activeTile, 'shadow-step-active'),
                        isDone && 'bg-primary text-primary-foreground',
                        !isActive && !isDone && step.hue.tile,
                      )}
                    >
                      <Icon aria-hidden className="size-5.5" />
                    </span>
                    <span className="flex flex-col items-center gap-0.5 text-center">
                      <span
                        className={cn(
                          'text-meta leading-copy font-extrabold tracking-[0.04em] uppercase tabular-nums',
                          isActive ? step.hue.ink : 'text-muted-foreground',
                        )}
                      >
                        {t('steps.stepNumber', { number: index + 1 })}
                      </span>{' '}
                      <strong
                        className={cn(
                          'text-body-sm leading-tight',
                          isActive ? 'font-extrabold' : 'font-[650]',
                        )}
                      >
                        {t(`steps.items.${step.key}.title`)}
                      </strong>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute inset-x-[20%] bottom-0 h-0.75 rounded-full',
                        isActive ? step.hue.underline : 'bg-transparent',
                      )}
                    />
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>
          {PUBLISH_STEPS.map((step, index) => (
            <TabsContent
              key={step.key}
              value={step.key}
              className={cn(
                'grid grid-cols-1 gap-3.5 rounded-[28px] p-5 text-base w767:grid-cols-2 w767:gap-6 w767:p-8',
                step.hue.panel,
              )}
            >
              <div className="contents w767:flex w767:flex-col w767:justify-center w767:gap-3.5">
                <p
                  className={cn(
                    'text-caption leading-copy font-extrabold tracking-eyebrow tabular-nums',
                    step.hue.ink,
                  )}
                >
                  {t('steps.stepOf', { number: index + 1, total: PUBLISH_STEPS.length })}
                </p>
                <h3 className="text-title-sm leading-[1.15] font-extrabold tracking-figure text-foreground">
                  {t(`steps.items.${step.key}.title`)}
                </h3>
                <p className="text-body text-muted-foreground">
                  {t(`steps.items.${step.key}.text`)}
                </p>
                <ul className="flex flex-col gap-2">
                  {t(`steps.items.${step.key}.points`, { returnObjects: true }).map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-2.5 text-body-sm leading-compact text-foreground"
                    >
                      <CheckIcon
                        aria-hidden
                        className={cn('mt-0.5 size-4.5 shrink-0', step.hue.ink)}
                      />
                      {point}
                    </li>
                  ))}
                </ul>
                <p className="flex items-start gap-2.5 rounded-lg bg-card px-3.5 py-3 text-small leading-compact text-foreground">
                  <LightbulbIcon aria-hidden className={cn('size-4.5 shrink-0', step.hue.ink)} />
                  {t(`steps.items.${step.key}.tip`)}
                </p>
                <div className="order-last flex justify-center gap-2 pt-2.5 w767:order-none w767:flex-wrap w767:justify-start w767:gap-2 w767:pt-0">
                  <Button
                    variant="ghost"
                    disabled={index === 0}
                    onClick={() => {
                      goTo(index - 1);
                    }}
                    className={STEP_NAV_BUTTON_CLASS}
                  >
                    <ArrowLeftIcon aria-hidden />
                    {t('steps.previous')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={index === lastIndex}
                    onClick={() => {
                      goTo(index + 1);
                    }}
                    className={STEP_NAV_BUTTON_CLASS}
                  >
                    {t('steps.next')}
                    <ArrowRightIcon aria-hidden />
                  </Button>
                </div>
              </div>
              <div className="mt-2.5 min-w-0 w767:mt-0 w767:grid">
                <StepPreview stepKey={step.key} stepIndex={index} />
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}

type InfoChipProps = {
  icon: ReactNode;
  title: string;
  text: string;
};

function InfoChip({ icon, title, text }: InfoChipProps) {
  return (
    <span className="flex flex-col items-center gap-2.5 rounded-tile border border-border-hairline bg-card px-3 py-4 text-center w820:flex-row w820:gap-3 w820:px-4 w820:py-3 w820:text-left">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-step-coral-surface text-step-coral-ink [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="flex flex-col gap-px">
        <strong className="text-body-sm leading-copy font-bold text-brand">{title}</strong>
        <span className="text-caption leading-copy text-muted-foreground">{text}</span>
      </span>
    </span>
  );
}
