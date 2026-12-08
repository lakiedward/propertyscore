import { CheckIcon, PlusIcon } from 'lucide-react';
import { useRef, useState, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { PillLink } from '@/components/navigation/pill-link';
import { SplitPrice } from '@/components/property/split-price';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatPrice } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { useBrandNames } from '../hooks/use-brand-names';

const SLIDES = ['physical', 'smartCheck'] as const;

const SLIDE_CLASS =
  'flex w-[86%] shrink-0 snap-start flex-col gap-2.5 rounded-xl p-5 text-on-inverse sm:w-auto sm:p-6.5';

export function PackageBundle() {
  const { t } = useTranslation('home');
  const brands = useBrandNames();
  const physicalPrice = formatPrice(
    SERVICE_PRICES.physical.amount,
    SERVICE_PRICES.physical.currency,
  );
  const smartCheckPrice = formatPrice(
    SERVICE_PRICES.smartCheck.amount,
    SERVICE_PRICES.smartCheck.currency,
  );
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const physicalItems = t('deliverables.bundle.physicalItems', { returnObjects: true });
  const smartCheckItems = t('deliverables.bundle.smartCheckItems', { returnObjects: true });

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const track = event.currentTarget;
    const maxScroll = track.scrollWidth - track.clientWidth;
    setActiveSlide(maxScroll > 0 && track.scrollLeft > maxScroll / 2 ? 1 : 0);
  };

  const handleShowSlide = (index: number) => {
    const track = trackRef.current;
    const slide = track?.children[index];
    if (!track || !(slide instanceof HTMLElement)) return;
    track.scrollTo({ left: slide.offsetLeft - track.offsetLeft - 16, behavior: 'smooth' });
  };

  return (
    <div
      role="group"
      aria-label={t('deliverables.bundle.label', { price: physicalPrice, ...brands })}
      className="flex flex-col rounded-2xl bg-card p-4 shadow-bundle"
    >
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="-mx-4 scrollbar-none flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0"
      >
        <div aria-label={brands.physical} role="group" className={cn(SLIDE_CLASS, 'bg-primary')}>
          <span className="flex">
            <Logo
              product="physical"
              tone="inverse"
              size="bundle"
              className="text-logo-sm w820:text-logo-bundle"
              isDecorative
            />
          </span>
          <span className="text-label font-normal text-on-inverse-muted">
            {t('deliverables.bundle.physicalKind')}
          </span>
          <BundleList items={physicalItems} />
        </div>
        <div
          aria-label={brands.smartCheck}
          role="group"
          className={cn(SLIDE_CLASS, 'relative bg-info')}
        >
          <span
            aria-hidden
            className="absolute top-1/2 -left-2 z-10 hidden size-9 -translate-1/2 place-items-center rounded-full bg-card text-brand shadow-plus sm:grid"
          >
            <PlusIcon className="size-4" />
          </span>
          <span className="flex">
            <Logo
              product="smartcheck"
              tone="inverse"
              size="bundle"
              isDecorative
              className="text-logo-sm w820:text-logo-bundle"
            />
          </span>
          <span className="text-label font-normal text-on-info-muted">
            {t('deliverables.bundle.smartCheckKind')}
          </span>
          <BundleList items={smartCheckItems} />
          <s className="mt-auto hidden pt-2.5 text-small text-on-info-muted sm:block">
            {t('deliverables.bundle.separate', { price: smartCheckPrice })}
          </s>
        </div>
      </div>
      <div className="flex items-center justify-center gap-1 pt-2 sm:hidden">
        {SLIDES.map((slide, index) => (
          <button
            key={slide}
            type="button"
            aria-label={t('deliverables.bundle.showSlide', { name: brands[slide] })}
            aria-current={index === activeSlide}
            onClick={() => {
              handleShowSlide(index);
            }}
            className="group grid size-11 place-items-center rounded-full focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span
              className={cn(
                'h-2 rounded-full transition-all duration-(--duration-fast)',
                index === activeSlide ? 'w-6 bg-primary' : 'w-2 bg-primary/25',
              )}
            />
          </button>
        ))}
      </div>
      <div className="flex flex-col items-center gap-3 pt-5 pb-2 sm:flex-row sm:flex-wrap sm:justify-between sm:gap-x-5 sm:pr-2.5 sm:pl-3.5">
        <span className="flex flex-col items-center gap-0.5 sm:items-start">
          <span className="text-caption font-bold text-muted-foreground">
            {t('deliverables.bundle.totalLabel')}
          </span>
          <SplitPrice
            amount={SERVICE_PRICES.physical.amount}
            currency={SERVICE_PRICES.physical.currency}
            className="text-title-lg leading-none font-extrabold tracking-title text-brand"
            currencyClassName="text-label font-extrabold tracking-normal"
          />
        </span>
        <PillLink to="/inspection" size="sm">
          {t('deliverables.bundle.cta')}
        </PillLink>
      </div>
    </div>
  );
}

type BundleListProps = { items: readonly string[] };

function BundleList({ items }: BundleListProps) {
  return (
    <ul className="mt-2.5 flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-center gap-2 text-body leading-[1.35] font-semibold">
          <CheckIcon aria-hidden className="size-4 shrink-0 text-cta" />
          {item}
        </li>
      ))}
    </ul>
  );
}
