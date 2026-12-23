import { getRouteApi } from '@tanstack/react-router';
import { cva } from 'class-variance-authority';
import { CameraIcon, FileTextIcon, ShieldCheckIcon } from 'lucide-react';
import { useRef, type JSX } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { StickyTabBar } from '@/components/navigation/sticky-tab-bar';
import { BELOW_SM_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DEFAULT_DELIVERABLE, HOME_DELIVERABLES, type HomeDeliverable } from '@/config/home-search';
import { revealIfScrolledPast } from '@/lib/scroll';
import { cn, oneOf } from '@/lib/utils';
import { useBrandNames } from '../hooks/use-brand-names';
import { ListingBenefit } from './listing-benefit';
import { PackageBundle } from './package-bundle';
import { ReportPanel } from './report-panel';
import { SectionTitle } from './section-title';
import { VisualPanel } from './visual-panel';
import { ZonePanel } from './zone-panel';
import { productSwitchTabVariants } from './product-switch';

const routeApi = getRouteApi('/_site/');

const DELIVERABLE_ICON = {
  report: FileTextIcon,
  zone: ShieldCheckIcon,
  visual: CameraIcon,
} as const satisfies Record<HomeDeliverable, typeof FileTextIcon>;

const DELIVERABLE_PANEL = {
  report: ReportPanel,
  zone: ZonePanel,
  visual: VisualPanel,
} as const satisfies Record<HomeDeliverable, () => JSX.Element>;

const DELIVERABLE_TAB_PRODUCT = {
  report: 'physical',
  zone: 'smartcheck',
  visual: 'visual',
} as const satisfies Record<HomeDeliverable, 'physical' | 'smartcheck' | 'visual'>;

const DELIVERABLE_TAB_CLASS =
  'group/tab gap-3 px-1.5 text-center whitespace-normal text-ink-soft sm:flex-none sm:rounded-thumb sm:p-3.75 sm:text-left sm:text-brand';

const VISUAL_TAB_LAYOUT_CLASS =
  'grid min-w-0 flex-1 grid-cols-[auto_auto] items-center justify-center gap-x-1.5 gap-y-1 text-center w820:grid-cols-[auto_1fr] w820:justify-start w820:gap-x-3 w820:gap-y-0 w820:text-left';

const VISUAL_TAB_ICON_CLASS =
  'grid shrink-0 place-items-center text-category-health-strong w820:row-span-2 w820:size-11 w820:rounded-md w820:bg-category-health-surface w820:group-data-[state=active]/tab:bg-category-health w820:group-data-[state=active]/tab:text-on-inverse';

const tabTextVariants = cva('mt-1 text-nav-sm font-[450] text-muted-foreground', {
  variants: {
    deliverable: {
      report: 'group-data-[state=active]/tab:text-on-info-soft',
      zone: 'group-data-[state=active]/tab:text-on-info-soft',
      visual: 'group-data-[state=active]/tab:text-category-health-strong',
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
          className="page-gutter-bleed gap-0 overflow-clip bg-card sm:mx-0 sm:rounded-panel sm:border sm:border-border sm:shadow-shell"
        >
          <StickyTabBar
            isBleeding={false}
            className="border-b border-border-subtle sm:border-border sm:bg-card"
          >
            <TabsList
              variant="product"
              aria-label={t('deliverables.tabsLabel')}
              className="sm:grid sm:grid-cols-3 sm:gap-2 sm:rounded-none sm:bg-card sm:p-2"
            >
              {HOME_DELIVERABLES.map((option) => {
                return (
                  <TabsTrigger
                    key={option}
                    value={option}
                    className={cn(
                      productSwitchTabVariants({ product: DELIVERABLE_TAB_PRODUCT[option] }),
                      DELIVERABLE_TAB_CLASS,
                    )}
                  >
                    <DeliverableTabLabel
                      deliverable={option}
                      isActive={option === deliverable}
                      isCompact={isPhone}
                    />
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </StickyTabBar>
          <div className="bg-card page-gutter-x pt-6 pb-6 sm:px-7.5 sm:pt-6.5 sm:pb-7.5">
            {HOME_DELIVERABLES.map((option) => {
              const Panel = DELIVERABLE_PANEL[option];
              return (
                <TabsContent key={option} value={option} className="flex flex-col gap-6">
                  <Panel />
                </TabsContent>
              );
            })}
          </div>
        </Tabs>

        <ListingBenefit />
      </div>
    </section>
  );
}

type DeliverableTabLabelProps = {
  deliverable: HomeDeliverable;
  isActive: boolean;
  isCompact: boolean;
};

function DeliverableTabLabel({ deliverable, isActive, isCompact }: DeliverableTabLabelProps) {
  const { t } = useTranslation('home');
  const product = DELIVERABLE_TAB_PRODUCT[deliverable];
  const Icon = DELIVERABLE_ICON[deliverable];
  const tone = isActive ? 'inverse' : 'color';

  if (isCompact) {
    return (
      <span className="inline-flex items-center gap-1.5 text-small font-extrabold whitespace-nowrap">
        {product === 'visual' ? (
          <Icon aria-hidden className="size-4 shrink-0" />
        ) : (
          <BrandMark product={product} tone={tone} size={null} className="h-6 w-auto" />
        )}
        {t(`deliverables.tabs.${deliverable}.short`)}
      </span>
    );
  }

  if (product === 'visual') {
    return (
      <span className={VISUAL_TAB_LAYOUT_CLASS}>
        <span aria-hidden="true" className={VISUAL_TAB_ICON_CLASS}>
          <Icon className="size-4 w820:size-5" />
        </span>
        <span className="text-label font-black">{t('deliverables.tabs.visual.name')}</span>
        <span
          className={cn(
            tabTextVariants({ deliverable }),
            'col-span-2 w820:col-span-1 w820:col-start-2',
          )}
        >
          {t('deliverables.tabs.visual.text')}
        </span>
      </span>
    );
  }

  return (
    <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <Logo product={product} tone={tone} isCompactOnPhones />
      <span className={tabTextVariants({ deliverable })}>
        {t(`deliverables.tabs.${deliverable}.text`)}
      </span>
    </span>
  );
}
