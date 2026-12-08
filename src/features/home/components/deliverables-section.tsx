import { getRouteApi } from '@tanstack/react-router';
import { cva } from 'class-variance-authority';
import { ArrowUpRightIcon, CameraIcon, FileTextIcon, ShieldCheckIcon } from 'lucide-react';
import { useRef, type JSX } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import type { BrandProduct } from '@/components/brand/brand-marks';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { StickyTabBar } from '@/components/navigation/sticky-tab-bar';
import { BELOW_SM_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DEFAULT_DELIVERABLE, HOME_DELIVERABLES, type HomeDeliverable } from '@/config/home-search';
import { revealIfScrolledPast } from '@/lib/scroll';
import { oneOf } from '@/lib/utils';
import { useBrandNames } from '../hooks/use-brand-names';
import { ListingBenefit } from './listing-benefit';
import { PackageBundle } from './package-bundle';
import { ReportPanel } from './report-panel';
import { SectionTitle } from './section-title';
import { VisualPanel } from './visual-panel';
import { ZonePanel } from './zone-panel';

const routeApi = getRouteApi('/_site/');

const DELIVERABLE_ICON = {
  report: FileTextIcon,
  zone: ShieldCheckIcon,
  visual: CameraIcon,
} as const satisfies Record<HomeDeliverable, typeof FileTextIcon>;

const DELIVERABLE_BRAND = {
  report: 'physical',
  zone: 'smartcheck',
} as const satisfies Record<Exclude<HomeDeliverable, 'visual'>, BrandProduct>;

const DELIVERABLE_PANEL = {
  report: ReportPanel,
  zone: ZonePanel,
  visual: VisualPanel,
} as const satisfies Record<HomeDeliverable, () => JSX.Element>;

const tabVariants = cva(
  'group/tab h-auto min-h-touch min-w-0 flex-1 justify-center gap-3 rounded-full border border-transparent px-1.5 py-1.5 text-center whitespace-normal text-ink-soft shadow-none data-[state=active]:shadow-tab sm:flex-none sm:justify-start sm:rounded-thumb sm:p-3.75 sm:text-left sm:text-brand',
  {
    variants: {
      deliverable: {
        report:
          'data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground',
        zone: 'data-[state=active]:border-info data-[state=active]:bg-info data-[state=active]:text-info-foreground',
        visual:
          'data-[state=active]:border-category-health-fill data-[state=active]:bg-category-health-surface data-[state=active]:text-category-health-strong',
      },
    },
  },
);

const tabIconVariants = cva('hidden size-11 shrink-0 place-items-center rounded-md sm:grid', {
  variants: {
    deliverable: {
      report:
        'bg-surface-alt text-brand group-data-[state=active]/tab:bg-on-inverse/10 group-data-[state=active]/tab:text-cta',
      zone: 'bg-info-border text-info-ink-muted group-data-[state=active]/tab:bg-card group-data-[state=active]/tab:text-info',
      visual:
        'bg-category-health-surface text-category-health-strong group-data-[state=active]/tab:bg-category-health group-data-[state=active]/tab:text-on-inverse',
    },
  },
});

const tabNameVariants = cva('font-black', {
  variants: {
    deliverable: {
      report: 'text-card-title leading-[1.15]',
      zone: 'text-card-title leading-[1.15]',
      visual: 'text-label',
    },
  },
});

export function DeliverablesSection() {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const deliverable = search.deliverable ?? DEFAULT_DELIVERABLE;
  const tabsRef = useRef<HTMLDivElement>(null);
  const isPhone = useMediaQuery(BELOW_SM_QUERY);
  const tabNames = {
    report: brands.physical,
    zone: brands.smartCheck,
    visual: t('deliverables.tabs.visual.name'),
  } satisfies Record<HomeDeliverable, string>;

  const handleChange = (value: string) => {
    const next = oneOf(HOME_DELIVERABLES, value);
    if (next) {
      void navigate({
        search: (previous) => ({ ...previous, deliverable: next }),
        replace: true,
        resetScroll: false,
      });
      revealIfScrolledPast(tabsRef.current);
    }
  };

  return (
    <section
      id={HOME_SECTION.deliverables}
      aria-labelledby="deliverables-title"
      className="bg-surface-alt py-16 w820:py-26.25"
    >
      <div className="page-wrap flex flex-col">
        <div className="mb-7.5 grid grid-cols-1 items-center gap-x-18 gap-y-7 w1080:grid-cols-[1fr_1.12fr]">
          <div className="flex flex-col gap-7">
            <SectionTitle
              id="deliverables-title"
              size="deliverables"
              className="text-center text-foreground w820:text-left"
              accentClassName="text-muted-foreground"
              lead={t('deliverables.titleLead')}
              accent={
                <Trans
                  t={t}
                  i18nKey="deliverables.titleAccent"
                  components={{
                    home: <span className="marker-cta text-brand" />,
                    zone: <span className="marker-info text-info" />,
                  }}
                />
              }
            />
            <p className="max-w-130 text-lg leading-[1.65] text-ink-soft">
              <Trans
                t={t}
                i18nKey="deliverables.lead"
                values={brands}
                components={{ strong: <strong className="font-bold text-brand" /> }}
              />
            </p>
          </div>
          <PackageBundle />
        </div>

        <Tabs
          ref={tabsRef}
          value={deliverable}
          onValueChange={handleChange}
          className="-mx-3.75 gap-0 overflow-clip bg-card w520:-mx-4.5 sm:mx-0 sm:rounded-panel sm:border sm:border-border sm:shadow-shell"
        >
          <StickyTabBar
            isBleeding={false}
            className="border-b border-border-subtle sm:border-border sm:bg-card"
          >
            <TabsList
              aria-label={t('deliverables.tabsLabel')}
              className="flex h-auto w-full gap-1 rounded-full bg-surface-alt p-1 sm:grid sm:grid-cols-3 sm:gap-2 sm:rounded-none sm:bg-card sm:p-2"
            >
              {HOME_DELIVERABLES.map((option) => {
                const Icon = DELIVERABLE_ICON[option];
                return (
                  <TabsTrigger
                    key={option}
                    value={option}
                    className={tabVariants({ deliverable: option })}
                  >
                    <span aria-hidden="true" className={tabIconVariants({ deliverable: option })}>
                      <Icon className="size-5" />
                    </span>
                    {isPhone ? (
                      <span className="inline-flex items-center gap-1.5 text-small font-extrabold whitespace-nowrap">
                        {option === 'visual' ? (
                          <Icon aria-hidden className="size-4 shrink-0" />
                        ) : (
                          <BrandMark
                            product={DELIVERABLE_BRAND[option]}
                            tone={option === deliverable ? 'inverse' : 'color'}
                            size={null}
                            className="size-auto h-6"
                          />
                        )}
                        {t(`deliverables.tabs.${option}.short`)}
                      </span>
                    ) : (
                      <span className="flex min-w-0 flex-col">
                        <span className={tabNameVariants({ deliverable: option })}>
                          {tabNames[option]}
                        </span>
                        <span className="mt-1 text-nav-sm font-[450] text-muted-foreground group-data-[state=active]/tab:text-on-info-soft">
                          {t(`deliverables.tabs.${option}.text`)}
                        </span>
                      </span>
                    )}
                    <ArrowUpRightIcon
                      aria-hidden
                      className="ms-auto hidden size-5 shrink-0 lg:block"
                    />
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </StickyTabBar>
          <div className="bg-card px-3.75 pt-6 pb-4.5 w520:px-4.5 sm:px-7.5 sm:pt-6.5">
            {HOME_DELIVERABLES.map((option) => {
              const Panel = DELIVERABLE_PANEL[option];
              return (
                <TabsContent key={option} value={option} className="flex flex-col gap-6">
                  <Panel />
                </TabsContent>
              );
            })}
            <p className="mt-6 border-t border-border-subtle pt-4 text-caption text-muted-foreground">
              {t('deliverables.shellNote')}
            </p>
          </div>
        </Tabs>

        <ListingBenefit />
      </div>
    </section>
  );
}
