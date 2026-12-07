import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { FilterChip } from '@/components/property/filter-chip';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { formatDate } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { smartCheckAdminQueries } from '../api/smart-check-admin.queries';
import {
  ADMIN_REPORT_FILTERS,
  MAX_GENERATION_ATTEMPTS,
  type AdminReport,
  type AdminReportCounts,
  type AdminReportFilter,
} from '../smart-check-admin.types';
import { adminReportError } from '../smart-check-admin.utils';
import { AdminReportSheet } from './admin-report-sheet';
import { AdminReportStatus } from './admin-report-status';

const SEARCH_DEBOUNCE_MS = 250;

const DATE_FORMAT = { day: 'numeric', month: 'short', year: 'numeric' } as const;

const route = getRouteApi('/_authenticated/admin/smart-check');

function filterCount(
  filter: AdminReportFilter,
  counts: AdminReportCounts | undefined,
): number | undefined {
  if (!counts || filter === 'all' || filter === 'attention') {
    return undefined;
  }
  return counts[filter];
}

export function AdminReportsTab() {
  const { t } = useTranslation('staff');
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const searchId = useId();
  const [query, setQuery] = useState(search.q);
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const reports = useInfiniteQuery(
    smartCheckAdminQueries.reports({ status: search.filter, search: debouncedQuery }),
  );
  const counts = useQuery(smartCheckAdminQueries.counts());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [retriedNumber, setRetriedNumber] = useState<number | null>(null);
  const items: AdminReport[] = reports.data?.pages.flatMap((page) => page.items) ?? [];
  const selected = items.find((report) => report.id === selectedId);
  const isAttention = search.filter === 'attention';

  return (
    <section
      aria-labelledby={`${searchId}-title`}
      className="overflow-hidden rounded-lg border border-card bg-card shadow-card-soft"
    >
      <div className="flex flex-col gap-4 p-5">
        <div>
          <h2 id={`${searchId}-title`} className="text-title-3xs leading-snug font-bold">
            {t('smartCheck.reports.title')}
          </h2>
          <p className="text-meta text-muted-foreground">
            {isAttention ? t('smartCheck.reports.attentionHint') : t('smartCheck.reports.hint')}
          </p>
        </div>
        <div className="relative min-w-0">
          <label htmlFor={searchId} className="sr-only">
            {t('smartCheck.reports.search.label')}
          </label>
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={searchId}
            type="search"
            value={query}
            maxLength={100}
            placeholder={t('smartCheck.reports.search.placeholder')}
            onChange={(event) => {
              setQuery(event.target.value);
              void navigate({
                search: (previous) => ({ ...previous, q: event.target.value }),
                replace: true,
              });
            }}
            className="h-10 pl-9 text-body-sm"
          />
        </div>
        {retriedNumber === null ? null : (
          <p role="status" className="text-small font-semibold text-success">
            {t('smartCheck.reports.retry.done', { number: retriedNumber })}
          </p>
        )}
        <div
          role="group"
          aria-label={t('smartCheck.reports.filters.label')}
          className="flex flex-wrap gap-2"
        >
          {ADMIN_REPORT_FILTERS.map((status) => (
            <FilterChip
              key={status}
              label={t(`smartCheck.reports.filters.${status}`)}
              count={filterCount(status, counts.data)}
              isSelected={search.filter === status}
              onSelectedChange={() => {
                void navigate({ search: (previous) => ({ ...previous, filter: status }) });
              }}
            />
          ))}
        </div>
      </div>
      {reports.isPending ? (
        <div className="flex flex-col gap-2 p-5">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : reports.isError && !reports.data ? (
        <div className="p-5">
          <EmptyState kind="error" title={t('smartCheck.reports.error')} />
        </div>
      ) : items.length === 0 ? (
        <div className="p-5">
          <EmptyState
            title={
              isAttention
                ? t('smartCheck.reports.empty.attention')
                : t('smartCheck.reports.empty.title')
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table className="min-w-[64rem]">
            <TableHeader className="bg-background">
              <TableRow className="border-border">
                <ColumnHead className="px-5">{t('smartCheck.reports.columns.number')}</ColumnHead>
                <ColumnHead>{t('smartCheck.reports.columns.address')}</ColumnHead>
                <ColumnHead>{t('smartCheck.reports.columns.owner')}</ColumnHead>
                <ColumnHead>{t('smartCheck.reports.columns.created')}</ColumnHead>
                <ColumnHead>{t('smartCheck.reports.columns.status')}</ColumnHead>
                <ColumnHead>{t('smartCheck.reports.columns.attempts')}</ColumnHead>
                <ColumnHead>{t('smartCheck.reports.columns.error')}</ColumnHead>
                <ColumnHead className="px-5 text-right">
                  {t('smartCheck.reports.columns.score')}
                </ColumnHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((report) => (
                <AdminReportRow
                  key={report.id}
                  report={report}
                  onOpen={() => {
                    setSelectedId(report.id);
                  }}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {reports.hasNextPage ? (
        <div className="flex justify-center border-t border-border-subtle p-4">
          <LoadMoreButton
            label={t('smartCheck.reports.more')}
            isLoading={reports.isFetchingNextPage}
            onLoadMore={() => void reports.fetchNextPage()}
          />
        </div>
      ) : null}
      {selected ? (
        <AdminReportSheet
          report={selected}
          onClose={() => {
            setSelectedId(null);
          }}
          onRetried={(report) => {
            setSelectedId(null);
            setRetriedNumber(report.number);
          }}
        />
      ) : null}
    </section>
  );
}

type AdminReportRowProps = {
  report: AdminReport;
  onOpen: () => void;
};

function AdminReportRow({ report, onOpen }: AdminReportRowProps) {
  const { t } = useTranslation('staff');
  const errorCode = adminReportError(report);

  return (
    <TableRow className="border-border-subtle">
      <TableCell className="px-5">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={t('smartCheck.reports.open', { number: report.number })}
          onClick={onOpen}
          className="rounded-sm font-bold text-primary tabular-nums underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
        >
          #{report.number}
        </button>
      </TableCell>
      <TableCell className="max-w-72">
        <span className="block truncate font-semibold">{report.address_text}</span>
        {report.city_name ? (
          <span className="block text-meta text-muted-foreground">{report.city_name}</span>
        ) : null}
      </TableCell>
      <TableCell className="max-w-56 truncate">{report.owner_email ?? '—'}</TableCell>
      <TableCell className="whitespace-nowrap">
        {formatDate(report.created_at, DATE_FORMAT)}
      </TableCell>
      <TableCell>
        <AdminReportStatus report={report} />
      </TableCell>
      <TableCell className="tabular-nums">
        {t('smartCheck.reports.attempts', {
          attempts: report.generation_attempts,
          max: MAX_GENERATION_ATTEMPTS,
        })}
      </TableCell>
      <TableCell className="font-mono text-meta">{errorCode ?? '—'}</TableCell>
      <TableCell className="px-5 text-right tabular-nums">
        {report.status === 'ready' && report.overall_score !== null
          ? Math.round(report.overall_score)
          : '—'}
      </TableCell>
    </TableRow>
  );
}

type ColumnHeadProps = {
  className?: string;
  children: ReactNode;
};

function ColumnHead({ className, children }: ColumnHeadProps) {
  return (
    <TableHead
      className={cn(
        'text-meta font-bold tracking-eyebrow text-muted-foreground uppercase',
        className,
      )}
    >
      {children}
    </TableHead>
  );
}
