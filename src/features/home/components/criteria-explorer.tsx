import {
  Building2Icon,
  DoorOpenIcon,
  PlugZapIcon,
  SunIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import { cva } from 'class-variance-authority';
import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { StickyTabBar } from '@/components/navigation/sticky-tab-bar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveTabInView } from '@/hooks/use-active-tab-in-view';
import { preferredScrollBehavior, revealIfScrolledPast } from '@/lib/scroll';
import { oneOf } from '@/lib/utils';
import buildingImage from '@/assets/home/inspection-building.webp';

const CHAPTERS = ['building', 'apartment', 'systems', 'comfort', 'risks'] as const;
type Chapter = (typeof CHAPTERS)[number];

type PinAnchor = 'center' | 'end';

const CHAPTER_META: Readonly<
  Record<Chapter, { icon: LucideIcon; pin: { x: number; y: number; anchor: PinAnchor } }>
> = {
  building: { icon: Building2Icon, pin: { x: 27, y: 38, anchor: 'center' } },
  apartment: { icon: DoorOpenIcon, pin: { x: 53, y: 41, anchor: 'center' } },
  systems: { icon: PlugZapIcon, pin: { x: 86, y: 39, anchor: 'end' } },
  comfort: { icon: SunIcon, pin: { x: 20, y: 68, anchor: 'center' } },
  risks: { icon: TriangleAlertIcon, pin: { x: 72, y: 57, anchor: 'center' } },
};

const pinVariants = cva(
  'absolute flex h-11.5 min-w-11.5 -translate-y-1/2 items-center justify-center gap-1.5 rounded-full border-2 border-card px-3 text-small font-bold text-brand shadow-pin transition-transform duration-(--duration-fast) hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface-scene focus-visible:outline-none',
  {
    variants: {
      isActive: { true: 'bg-cta', false: 'bg-card' },
      anchor: {
        center: '-translate-x-1/2',
        end: '-translate-x-[calc(100%-var(--spacing)*5.75)] w820:-translate-x-1/2',
      },
    },
  },
);

function pinStyle(chapter: Chapter): CSSProperties {
  const { x, y } = CHAPTER_META[chapter].pin;
  return { left: `${String(x)}%`, top: `${String(y)}%` };
}

export function CriteriaExplorer() {
  const { t } = useTranslation('home');
  const [chapter, setChapter] = useState<Chapter>('building');
  const tabListRef = useActiveTabInView<HTMLDivElement>(chapter, {
    activeSelector: '[data-state="active"]',
    behavior: preferredScrollBehavior(),
  });
  const tabsRef = useRef<HTMLDivElement>(null);

  const handleChange = (value: string) => {
    const next = oneOf(CHAPTERS, value);
    if (!next) {
      return;
    }
    setChapter(next);
    revealIfScrolledPast(tabsRef.current);
  };

  return (
    <div className="mb-5 w820:overflow-hidden w820:rounded-2xl w820:border w820:border-border w820:bg-card w820:shadow-explorer">
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 pb-1 text-center w820:justify-between w820:px-6.75 w820:pt-6 w820:pb-4 w820:text-left">
        <h3 className="text-card-title leading-[1.08] font-[710] tracking-section text-foreground w520:text-[23px]">
          {t('physical.explorer.title')}
        </h3>
        <p className="hidden max-w-copy text-meta text-muted-foreground w820:block">
          {t('physical.explorer.hint')}
        </p>
      </div>
      <Tabs ref={tabsRef} value={chapter} onValueChange={handleChange} className="gap-0">
        <StickyTabBar until="w820">
          <TabsList
            ref={tabListRef}
            aria-label={t('physical.explorer.navLabel')}
            className="relative scrollbar-none flex h-auto w-auto scroll-fade-x justify-start gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-full bg-surface-alt p-1 pr-6 w560:mx-auto w560:w-fit w560:max-w-full w560:mask-none w560:pr-1 w820:mx-5.75 w820:grid w820:w-auto w820:max-w-none w820:grid-cols-5 w820:gap-1.5 w820:overflow-visible w820:rounded-none w820:border-b w820:border-border-subtle w820:bg-transparent w820:mask-none w820:p-0 w820:pb-5"
          >
            {CHAPTERS.map((option) => {
              const Icon = CHAPTER_META[option].icon;
              return (
                <TabsTrigger
                  key={option}
                  value={option}
                  className="h-11 flex-none gap-1 rounded-[40px] border-0 px-4 py-0 text-small font-semibold text-ink-soft shadow-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none w820:h-12 w820:flex-1 w820:gap-2.25 w820:px-1.5 w820:py-0.25 w820:font-normal [&[data-state=active]_svg]:text-cta"
                >
                  <Icon aria-hidden className="hidden size-5 w820:block" />
                  {t(`chapters.${option}`)}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </StickyTabBar>
        <div className="mt-1.5 grid grid-cols-1 gap-3 w820:mt-0 w820:grid-cols-[1.17fr_1fr] w820:gap-0">
          <figure className="flex flex-col overflow-hidden rounded-xl bg-surface-scene w820:rounded-none">
            <p className="flex items-center justify-between gap-3 px-4.25 pt-4 text-nav-sm font-bold text-brand w820:px-6.75 w820:pt-6.5 w820:text-caption">
              <span>{t(`physical.explorer.chapters.${chapter}.scene`)}</span>
            </p>
            <div className="relative">
              <img
                src={buildingImage}
                alt={t('physical.explorer.imageAlt')}
                width={1448}
                height={1086}
                loading="lazy"
                decoding="async"
                className="aspect-4/3 w-full object-cover mix-blend-multiply"
              />
              <div role="group" aria-label={t('physical.explorer.pinsLabel')}>
                {CHAPTERS.map((option) => {
                  const Icon = CHAPTER_META[option].icon;
                  const label = t(`chapters.${option}`);
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-label={t('physical.explorer.pinLabel', { chapter: label })}
                      aria-pressed={chapter === option}
                      onClick={() => {
                        setChapter(option);
                      }}
                      style={pinStyle(option)}
                      className={pinVariants({
                        isActive: chapter === option,
                        anchor: CHAPTER_META[option].pin.anchor,
                      })}
                    >
                      <Icon aria-hidden className="size-5" />
                      {chapter === option ? <span aria-hidden="true">{label}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <figcaption className="px-6.75 pt-1.75 pb-6.25">
              <span className="block max-w-96 text-body font-[570] text-ink-strong">
                {t(`physical.explorer.chapters.${chapter}.caption`)}
              </span>
            </figcaption>
          </figure>
          {CHAPTERS.map((option) => {
            const questions = t(`physical.explorer.chapters.${option}.questions`, {
              returnObjects: true,
            });
            return (
              <TabsContent
                key={option}
                value={option}
                className="rounded-xl border border-border-subtle bg-card px-4.5 py-5.25 data-[state=active]:animate-in data-[state=active]:fade-in-0 w820:rounded-none w820:border-0 w820:px-7.5 w820:pt-6.75 w820:pb-6.25"
              >
                <p className="flex items-center justify-between gap-3 text-nav-sm text-ink-faint">
                  <span className="font-title text-brand">{t(`chapters.${option}`)}</span>
                </p>
                <h4 className="mt-3.25 mb-4.5 max-w-90 text-[25px] leading-[1.16] font-bold tracking-title text-brand w520:mt-3.75 w520:mb-5.25 w520:text-title-sm">
                  {t(`physical.explorer.chapters.${option}.title`)}
                </h4>
                <ul>
                  {questions.map((question) => (
                    <li
                      key={question}
                      className="relative border-t border-border-subtle py-2.75 pl-4.5 text-caption text-ink-strong before:absolute before:top-[19px] before:left-0 before:size-1.5 before:rounded-full before:bg-category-green w520:text-small"
                    >
                      {question}
                    </li>
                  ))}
                </ul>
                <p className="mt-4.25 max-w-95 border-t border-border-subtle pt-3.5 text-micro leading-relaxed-copy text-ink-faint">
                  {t('physical.explorer.limit')}
                </p>
              </TabsContent>
            );
          })}
        </div>
      </Tabs>
    </div>
  );
}
