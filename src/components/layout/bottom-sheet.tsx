import { XIcon } from 'lucide-react';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const DISMISS_DISTANCE = 96;

const DISMISS_RATIO = 0.25;

const DISMISS_SPEED = 0.5;

const FLICK_DISTANCE = 24;

type BottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
};

export function BottomSheet({
  isOpen,
  onOpenChange,
  title,
  description,
  children,
}: BottomSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="gap-0 border-0 bg-transparent p-0 shadow-none data-[side=bottom]:border-t-0"
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <BottomSheetPanel
          title={title}
          description={description}
          onDismiss={() => {
            onOpenChange(false);
          }}
        >
          {children}
        </BottomSheetPanel>
      </SheetContent>
    </Sheet>
  );
}

type Drag = { pointerId: number; startY: number; startTime: number };

type BottomSheetPanelProps = {
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
  onDismiss: () => void;
};

function BottomSheetPanel({ title, description, children, onDismiss }: BottomSheetPanelProps) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [offset, setOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('button'))) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTime: event.timeStamp,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) {
      return;
    }
    setOffset(Math.max(0, event.clientY - drag.startY));
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    setIsDragging(false);
    const distance = Math.max(0, event.clientY - drag.startY);
    const speed = distance / Math.max(event.timeStamp - drag.startTime, 1);
    const height = panelRef.current?.offsetHeight ?? 0;
    const isFarEnough = distance > Math.max(DISMISS_DISTANCE, height * DISMISS_RATIO);
    const isFlick = speed > DISMISS_SPEED && distance > FLICK_DISTANCE;
    if (isFarEnough || isFlick) {
      onDismiss();
      return;
    }
    setOffset(0);
  };

  const handlePointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    setIsDragging(false);
    setOffset(0);
  };

  return (
    <div
      ref={panelRef}
      data-testid="bottom-sheet-panel"
      className={cn(
        'flex max-h-[90svh] flex-col rounded-t-xl bg-popover shadow-lg',
        !isDragging && 'transition-transform duration-(--duration-base) ease-standard',
      )}
      style={{ transform: `translateY(${offset}px)` }}
    >
      <div
        data-testid="bottom-sheet-handle"
        className="relative shrink-0 cursor-grab touch-none border-b border-border-subtle select-none active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
      >
        <span aria-hidden className="mx-auto mt-2 block h-1 w-10 rounded-full bg-border-strong" />
        <SheetHeader className="px-4 pt-2 pr-14 pb-3.5">
          <SheetTitle className="text-h4">{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <SheetClose asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-3 right-2"
            aria-label={t('actions.close')}
          >
            <XIcon aria-hidden />
          </Button>
        </SheetClose>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  );
}
