import { ImageOffIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PhotoGallery, type GalleryPhoto } from '@/components/media/photo-gallery';
import { Skeleton } from '@/components/ui/skeleton';
import type { ReportPhoto } from '../inspection-report.types';

type ReportPhotosProps = {
  photos: readonly ReportPhoto[];
  questionNumber: number;
  links: Partial<Record<string, string>> | undefined;
  isLoading: boolean;
  onLinksNeeded: () => void;
};

export function ReportPhotos({
  photos,
  questionNumber,
  links,
  isLoading,
  onLinksNeeded,
}: ReportPhotosProps) {
  const { t } = useTranslation('inspectionReport');
  const [openId, setOpenId] = useState<string | null>(null);
  const items = photos.map((photo, index) => {
    const src = links?.[photo.path];
    return {
      id: photo.id,
      src,
      smallSrc: (photo.thumbnail_path ? links?.[photo.thumbnail_path] : undefined) ?? src,
      alt: t('photos.alt', { index: index + 1, number: questionNumber }),
    };
  });
  const gallery = items.filter(
    (item): item is GalleryPhoto => item.src !== undefined && item.smallSrc !== undefined,
  );

  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.id}>
            {item.src !== undefined && item.smallSrc !== undefined ? (
              <button
                type="button"
                aria-label={t('photos.open', { photo: item.alt })}
                onClick={() => {
                  setOpenId(item.id);
                  onLinksNeeded();
                }}
                className="block rounded-md focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
              >
                <PhotoTile
                  src={item.smallSrc}
                  fallbackSrc={item.src}
                  alt={item.alt}
                  onFailed={onLinksNeeded}
                />
              </button>
            ) : isLoading ? (
              <Skeleton className="size-20 rounded-md" />
            ) : (
              <MissingPhoto label={t('photos.missing', { photo: item.alt })} />
            )}
          </li>
        ))}
      </ul>
      {openId === null ? null : (
        <PhotoGallery
          photos={gallery}
          startIndex={Math.max(
            gallery.findIndex((photo) => photo.id === openId),
            0,
          )}
          onClose={() => {
            setOpenId(null);
          }}
        />
      )}
    </>
  );
}

type PhotoTileProps = {
  src: string;
  fallbackSrc: string;
  alt: string;
  onFailed: () => void;
};

function PhotoTile({ src, fallbackSrc, alt, onFailed }: PhotoTileProps) {
  const { t } = useTranslation('inspectionReport');
  const [failed, setFailed] = useState<readonly string[]>([]);
  const shown = [src, fallbackSrc].find((item) => !failed.includes(item));

  if (shown === undefined) {
    return <MissingPhoto label={t('photos.missing', { photo: alt })} />;
  }

  return (
    <img
      src={shown}
      alt=""
      width={80}
      height={80}
      loading="lazy"
      decoding="async"
      onError={() => {
        setFailed((items) => [...items, shown]);
        onFailed();
      }}
      className="size-20 rounded-md bg-surface-alt object-cover"
    />
  );
}

function MissingPhoto({ label }: { label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      className="grid size-20 place-items-center rounded-md bg-surface-alt text-muted-foreground"
    >
      <ImageOffIcon aria-hidden className="size-5" />
    </span>
  );
}
