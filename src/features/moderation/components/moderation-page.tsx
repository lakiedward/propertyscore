import { useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { ChevronDownIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineToast } from '@/components/feedback/inline-toast';
import { EmptyState } from '@/components/layout/empty-state';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { PanelPageHeader } from '@/components/layout/panel-page-header';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { BELOW_LG_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { preferredScrollBehavior } from '@/lib/scroll';
import { cn } from '@/lib/utils';
import { moderationQueries } from '../api/moderation.queries';
import { MODERATION_STATUSES, QUEUE_HIDDEN_STORAGE_KEY } from '../moderation-status';
import type { ListingDecision, ModerationStatus } from '../moderation.types';
import { selectQueueListing } from '../moderation.utils';
import { QueueRow } from './queue-row';
import { ReviewPanel } from './review-panel';
import { StatusTabs } from './status-tabs';

const route = getRouteApi('/_authenticated/admin/listings');

function isModerationStatus(value: string): value is ModerationStatus {
  return MODERATION_STATUSES.some((status) => status === value);
}

export function ModerationPage() {
  const { t } = useTranslation('moderation');
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const queuePanel = useStoredFlag(QUEUE_HIDDEN_STORAGE_KEY);
  const isNarrow = useMediaQuery(BELOW_LG_QUERY);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);
  const isQueueHidden = queuePanel.isOn && !isNarrow;
  const { data: counts } = useSuspenseQuery(moderationQueries.counts());
  const queue = useSuspenseInfiniteQuery(moderationQueries.queue(search.status));
  const queueItems = queue.data.pages.flatMap((page) => page.items);
  const queueTotal = queue.data.pages[0]?.total ?? queueItems.length;
  const selectedId = selectQueueListing(queueItems, search.listing);
  const selectedTitle = queueItems.find((item) => item.id === selectedId)?.title;
  const emptyKey = search.status === 'pending_approval' ? 'pending' : 'decided';

  const handleDecided = (decision: ListingDecision, title: string) => {
    setToastMessage(t(`toast.${decision}`, { title }));
    void navigate({ search: (previous) => ({ ...previous, listing: undefined }) });
  };

  return (
    <Tabs
      value={search.status}
      onValueChange={(value) => {
        if (isModerationStatus(value)) {
          setToastMessage(null);
          void navigate({ search: { status: value } });
        }
      }}
      className="gap-5"
    >
      <PanelPageHeader
        isCompactOnPhones
        isCompactOnTablets
        description={t('head.description')}
        actions={<StatusTabs counts={counts} />}
      />
      <TabsContent value={search.status} className="text-base">
        {selectedId ? (
          <div
            className={cn(
              'grid grid-cols-1 gap-5 lg:items-start',
              !isQueueHidden &&
                'lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)] 2xl:grid-cols-[440px_minmax(0,1fr)]',
            )}
          >
            {isQueueHidden ? null : (
              <Collapsible asChild open={!isNarrow || isQueueOpen} onOpenChange={setIsQueueOpen}>
                <nav
                  aria-label={t('queue.label')}
                  className="overflow-hidden rounded-lg border border-card bg-card shadow-card-soft lg:sticky lg:top-[calc(var(--header-height)+16px)]"
                >
                  {isNarrow ? (
                    <CollapsibleTrigger className="flex min-h-touch w-full items-center justify-between gap-3 px-3.5 py-2 text-left focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset data-[state=open]:border-b data-[state=open]:border-border-subtle">
                      <span className="flex min-w-0 flex-col">
                        <span className="text-body-sm font-bold text-foreground">
                          {t('queue.heading', { count: queueTotal })}
                        </span>
                        {isQueueOpen || !selectedTitle ? null : (
                          <span className="truncate text-small text-muted-foreground">
                            {selectedTitle}
                          </span>
                        )}
                      </span>
                      <ChevronDownIcon
                        aria-hidden
                        className={cn(
                          'size-5 shrink-0 text-brand transition-transform duration-(--duration-fast)',
                          isQueueOpen && 'rotate-180',
                        )}
                      />
                    </CollapsibleTrigger>
                  ) : (
                    <div className="flex items-center justify-between gap-2 border-b border-border-subtle py-2 pr-2 pl-4">
                      <p className="text-small font-bold text-foreground">
                        {t('queue.heading', { count: queueTotal })}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('queue.hide')}
                        title={t('queue.hide')}
                        onClick={queuePanel.toggle}
                      >
                        <PanelLeftCloseIcon aria-hidden />
                      </Button>
                    </div>
                  )}
                  <CollapsibleContent>
                    <ul className="max-h-[70svh] divide-y divide-border-subtle overflow-y-auto">
                      {queueItems.map((item) => (
                        <li key={item.id}>
                          <QueueRow
                            listing={item}
                            isSelected={item.id === selectedId}
                            onSelect={() => {
                              setToastMessage(null);
                              setIsQueueOpen(false);
                              if (isNarrow) {
                                setScrollTargetId(item.id);
                              }
                            }}
                          />
                        </li>
                      ))}
                      {queue.hasNextPage ? (
                        <li className="p-2">
                          <LoadMoreButton
                            label={t('queue.more')}
                            isLoading={queue.isFetchingNextPage}
                            onLoadMore={() => void queue.fetchNextPage()}
                            variant="ghost"
                            size="sm"
                            className="w-full"
                          />
                        </li>
                      ) : null}
                    </ul>
                  </CollapsibleContent>
                </nav>
              </Collapsible>
            )}
            <div className="flex min-w-0 flex-col gap-4">
              {isQueueHidden ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={queuePanel.toggle}
                >
                  <PanelLeftOpenIcon aria-hidden />
                  {t('queue.show', { count: queueTotal })}
                </Button>
              ) : null}
              <SelectedListing
                listingId={selectedId}
                toastMessage={toastMessage}
                isScrollRequested={scrollTargetId === selectedId}
                onScrolled={() => {
                  setScrollTargetId(null);
                }}
                onDecided={handleDecided}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {toastMessage ? <InlineToast tone="success" message={toastMessage} /> : null}
            <EmptyState
              title={t(`queue.empty.${emptyKey}.title`)}
              description={t(`queue.empty.${emptyKey}.description`)}
            />
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}

type SelectedListingProps = {
  listingId: string;
  toastMessage: string | null;
  isScrollRequested: boolean;
  onScrolled: () => void;
  onDecided: (decision: ListingDecision, title: string) => void;
};

function SelectedListing({
  listingId,
  toastMessage,
  isScrollRequested,
  onScrolled,
  onDecided,
}: SelectedListingProps) {
  const { data: listing } = useSuspenseQuery(moderationQueries.detail(listingId));
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isScrollRequested) {
      return;
    }
    panelRef.current?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' });
    onScrolled();
  }, [isScrollRequested, onScrolled]);

  return (
    <div ref={panelRef} className="scroll-mt-24">
      <ReviewPanel
        key={listing.id}
        listing={listing}
        toastMessage={toastMessage}
        onDecided={onDecided}
      />
    </div>
  );
}
