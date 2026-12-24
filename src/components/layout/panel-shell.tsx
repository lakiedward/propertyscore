import { Link, useLocation } from '@tanstack/react-router';
import { cva } from 'class-variance-authority';
import { ArrowLeftIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, XIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import { Logo } from '@/components/brand/logo';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { MD_UP_QUERY, TABLET_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { formatNumber } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { MainContent } from './main-content';
import { MenuTriggerButton } from './menu-trigger-button';
import {
  ACCOUNT_NAVIGATION,
  ADMIN_NAVIGATION,
  FIELD_NAVIGATION,
  findCurrentNavItem,
  type ResolvedNavGroup,
  type ResolvedNavItem,
} from './panel-navigation';
import {
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  TABLET_SIDEBAR_EXPANDED_STORAGE_KEY,
  type PanelArea,
} from './panel-paths';
import { SkipLink } from './skip-link';

export type PanelNavCounts = Partial<Record<string, { value: number; label: string }>>;

type PanelShellProps = {
  area: PanelArea;
  userMenu: ReactNode;
  mainClassName: string;
  navCounts?: PanelNavCounts;
  children: ReactNode;
};

const SIDEBAR_CLASS =
  'sticky top-0 z-101 hidden h-svh shrink-0 flex-col gap-3.5 overflow-hidden border-r border-sidebar-border bg-sidebar px-3 py-4 text-sidebar-foreground shadow-sidebar md:flex';

const SIDEBAR_CONTROL_CLASS =
  'touch-target grid size-10 shrink-0 place-items-center rounded-thumb bg-sidebar-control text-sidebar-icon hover:bg-sidebar-control-hover focus-visible:ring-3 focus-visible:ring-sidebar-ring focus-visible:outline-none';

const CURRENT_LINK_PROPS = { 'data-status': 'active', 'aria-current': 'page' } as const;

const GROUP_TITLE_CLASS =
  'px-2.5 pb-1.5 text-meta leading-copy font-extrabold tracking-[0.1em] text-sidebar-group uppercase';

const sidebarLinkVariants = cva(
  'group relative flex min-h-12 items-center gap-3 rounded-icon px-2 text-body font-semibold text-sidebar-foreground not-data-[status=active]:hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring focus-visible:outline-none data-[status=active]:bg-sidebar-primary data-[status=active]:font-extrabold data-[status=active]:text-sidebar-primary-foreground',
  {
    variants: {
      isCollapsed: {
        true: 'justify-center',
        false: '',
      },
    },
  },
);

function usePanelGroups(area: PanelArea): ResolvedNavGroup[] {
  const { t } = useTranslation();
  if (area === 'account') {
    return ACCOUNT_NAVIGATION.map((group) => ({
      id: group.id,
      title: t(`panel.account.groups.${group.id}`),
      items: group.items.map((item) => ({ ...item, label: t(`panel.account.nav.${item.id}`) })),
    }));
  }
  if (area === 'field') {
    return FIELD_NAVIGATION.map((group) => ({
      id: group.id,
      title: t(`panel.field.groups.${group.id}`),
      items: group.items.map((item) => ({ ...item, label: t(`panel.field.nav.${item.id}`) })),
    }));
  }
  return ADMIN_NAVIGATION.map((group) => ({
    id: group.id,
    title: t(`panel.admin.groups.${group.id}`),
    items: group.items.map((item) => ({ ...item, label: t(`panel.admin.nav.${item.id}`) })),
  }));
}

export function PanelShell({
  area,
  userMenu,
  mainClassName,
  navCounts,
  children,
}: PanelShellProps) {
  const { t } = useTranslation();
  const storedCollapsed = useStoredFlag(SIDEBAR_COLLAPSED_STORAGE_KEY);
  const tabletExpanded = useStoredFlag(TABLET_SIDEBAR_EXPANDED_STORAGE_KEY);
  const isTablet = useMediaQuery(TABLET_QUERY);
  const isTabletAdmin = area === 'admin' && isTablet;
  const isCollapsed = isTabletAdmin ? !tabletExpanded.isOn : storedCollapsed.isOn;
  const toggle = isTabletAdmin ? tabletExpanded.toggle : storedCollapsed.toggle;
  const pathname = useLocation({ select: (location) => location.pathname });
  const isDesktop = useMediaQuery(MD_UP_QUERY);
  const [menuPath, setMenuPath] = useState<string | null>(null);
  if (isDesktop && menuPath !== null) {
    setMenuPath(null);
  }
  const isMenuOpen = menuPath === pathname && !isDesktop;
  const groups = usePanelGroups(area);
  const navLabel = t(`panel.${area}.navLabel`);
  const brandHomeLabel = t('panel.brandHome', { brand: t('brand.core') });
  const currentItem = findCurrentNavItem(groups, pathname);
  const closeMenu = () => {
    setMenuPath(null);
  };
  const handleMenuOpenChange = (isOpen: boolean) => {
    setMenuPath(isOpen ? pathname : null);
  };

  return (
    <div data-density="compact" data-panel-area={area} className="flex min-h-svh bg-card">
      <SkipLink />
      <div className={cn(SIDEBAR_CLASS, isCollapsed ? 'w-19' : 'w-68')}>
        <div
          className={cn(
            'flex min-h-11 shrink-0 items-center gap-2.5 px-1',
            isCollapsed ? 'justify-center' : 'justify-between',
          )}
        >
          {isCollapsed ? null : <SidebarBrand label={brandHomeLabel} />}
          <button
            type="button"
            onClick={toggle}
            aria-label={isCollapsed ? t('panel.expandMenu') : t('panel.collapseMenu')}
            aria-expanded={!isCollapsed}
            className={SIDEBAR_CONTROL_CLASS}
          >
            {isCollapsed ? (
              <PanelLeftOpenIcon aria-hidden className="size-4.5" />
            ) : (
              <PanelLeftCloseIcon aria-hidden className="size-4.5" />
            )}
          </button>
        </div>
        <SidebarBody
          groups={groups}
          navLabel={navLabel}
          navCounts={navCounts}
          isCollapsed={isCollapsed}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-100 border-b border-transparent bg-surface-inverse text-on-inverse md:border-border md:bg-card md:text-foreground md:shadow-panel-header">
          <div className="relative flex min-h-19 items-center gap-3 px-3.75 md:min-h-18.75 md:px-8">
            <Sheet open={isMenuOpen} onOpenChange={handleMenuOpenChange}>
              <SheetTrigger asChild>
                <MenuTriggerButton tone="inverse" className="md:hidden" />
              </SheetTrigger>
              <SheetContent
                side="left"
                showCloseButton={false}
                className="flex flex-col gap-3.5 border-none bg-sidebar px-3 py-4 text-sidebar-foreground data-[side=left]:max-w-none data-[side=left]:sm:w-full data-[side=left]:sm:max-w-none"
              >
                <SheetTitle className="sr-only">{navLabel}</SheetTitle>
                <SheetDescription className="sr-only">
                  {t('panel.menuDescription')}
                </SheetDescription>
                <div className="flex min-h-11 shrink-0 items-center justify-between gap-2.5 px-1">
                  <SidebarBrand label={brandHomeLabel} onNavigate={closeMenu} />
                  <SheetClose asChild>
                    <button
                      type="button"
                      aria-label={t('site.menu.close')}
                      className={SIDEBAR_CONTROL_CLASS}
                    >
                      <XIcon aria-hidden className="size-5" />
                    </button>
                  </SheetClose>
                </div>
                <SidebarBody
                  groups={groups}
                  navLabel={navLabel}
                  navCounts={navCounts}
                  isCollapsed={false}
                  onNavigate={closeMenu}
                />
              </SheetContent>
            </Sheet>
            <div className="absolute top-1/2 left-1/2 -translate-1/2 md:hidden">
              <Link
                to="/"
                aria-label={brandHomeLabel}
                className="touch-target flex rounded-md focus-visible:ring-3 focus-visible:ring-focus-inverse focus-visible:outline-none"
              >
                <Logo tone="inverse" size="sm" isDecorative />
              </Link>
            </div>
            {currentItem ? (
              <h1 className="min-w-0 truncate text-title-xs leading-tight font-extrabold tracking-title text-foreground max-md:sr-only">
                {currentItem.label}
              </h1>
            ) : null}
            <div className="ml-auto flex items-center gap-1">{userMenu}</div>
          </div>
        </header>
        <MainContent className={cn('flex w-full min-w-0 flex-1 flex-col gap-5', mainClassName)}>
          {children}
        </MainContent>
      </div>
    </div>
  );
}

type SidebarBrandProps = {
  label: string;
  onNavigate?: () => void;
};

function SidebarBrand({ label, onNavigate }: SidebarBrandProps) {
  return (
    <Link
      to="/"
      aria-label={label}
      onClick={onNavigate}
      className="inline-flex items-center rounded-md focus-visible:ring-3 focus-visible:ring-sidebar-ring focus-visible:outline-none"
    >
      <Logo tone="inverse" size="sm" isDecorative />
    </Link>
  );
}

type SidebarBodyProps = {
  groups: ResolvedNavGroup[];
  navLabel: string;
  navCounts: PanelNavCounts | undefined;
  isCollapsed: boolean;
  onNavigate?: () => void;
};

function SidebarBody({ groups, navLabel, navCounts, isCollapsed, onNavigate }: SidebarBodyProps) {
  const { t } = useTranslation();
  const pathname = useLocation({ select: (location) => location.pathname });
  const currentId = findCurrentNavItem(groups, pathname)?.id;

  return (
    <>
      <nav
        aria-label={navLabel}
        className="-mx-3 -my-1 scrollbar-none flex min-h-0 flex-1 flex-col gap-3.5 overflow-x-hidden overflow-y-auto px-3 py-1"
      >
        {groups.map((group) => (
          <div key={group.id} className="flex flex-col gap-1">
            {isCollapsed ? null : <p className={GROUP_TITLE_CLASS}>{group.title}</p>}
            {group.items.map((item) => (
              <SidebarLink
                key={item.id}
                item={item}
                count={navCounts?.[item.id]}
                isCurrent={item.id === currentId}
                isCollapsed={isCollapsed}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-sidebar-divider pt-3.5">
        <Link
          to="/"
          onClick={onNavigate}
          title={isCollapsed ? t('panel.backToSite') : undefined}
          className={cn(
            'flex min-h-12 items-center gap-3 rounded-icon px-2.5 text-body-sm font-semibold text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring focus-visible:outline-none',
            isCollapsed && 'justify-center',
          )}
        >
          <ArrowLeftIcon aria-hidden className="size-5 shrink-0" />
          <span className={cn(isCollapsed && 'sr-only')}>{t('panel.backToSite')}</span>
        </Link>
      </div>
    </>
  );
}

type SidebarLinkProps = {
  item: ResolvedNavItem;
  count: { value: number; label: string } | undefined;
  isCurrent: boolean;
  isCollapsed: boolean;
  onNavigate: (() => void) | undefined;
};

function SidebarLink({ item, count, isCurrent, isCollapsed, onNavigate }: SidebarLinkProps) {
  const Icon = item.icon;
  const hasCount = count !== undefined && count.value > 0;

  return (
    <Link
      to={item.to}
      activeOptions={{ exact: item.isExact ?? false }}
      onClick={onNavigate}
      title={isCollapsed ? item.label : undefined}
      {...(isCurrent ? CURRENT_LINK_PROPS : undefined)}
      className={sidebarLinkVariants({ isCollapsed })}
    >
      <span
        aria-hidden
        className="absolute inset-y-2 -left-3 hidden w-1 rounded-r-sm bg-sidebar-band group-data-[status=active]:block"
      />
      <span className="grid size-9 shrink-0 place-items-center rounded-thumb bg-sidebar-icon-tile text-sidebar-icon group-data-[status=active]:bg-sidebar-icon-tile-active group-data-[status=active]:text-sidebar-icon-active">
        {item.brand ? (
          <BrandMark product={item.brand} tone="inverse" size={24} />
        ) : (
          <Icon aria-hidden className="size-5" />
        )}
      </span>
      <span className={cn('min-w-0 flex-1', isCollapsed && 'sr-only')}>{item.label}</span>
      {hasCount ? (
        <>
          <span
            aria-hidden
            className={cn(
              'grid h-5.5 min-w-6 place-items-center rounded-full bg-sidebar-count px-2 text-meta font-extrabold text-sidebar-count-foreground tabular-nums',
              isCollapsed && 'hidden',
            )}
          >
            {formatNumber(count.value)}
          </span>
          <span className="sr-only">{count.label}</span>
        </>
      ) : null}
    </Link>
  );
}
