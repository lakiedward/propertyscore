import { CameraOffIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PhotoGallery } from '@/components/media/photo-gallery';
import type { ReviewMedia } from '../inspection-review.types';
import { thumbUrl } from '../inspection-review.utils';

type ReviewMediaListProps = {
  media: readonly ReviewMedia[];
  urls: Partial<Record<string, string>>;
  questionNumber: string;
  onPhotoFailed: (path: string) => void;
};

export function ReviewMediaList({
  media,
  urls,
  questionNumber,
  onPhotoFailed,
}: ReviewMediaListProps) {
  const { t } = useTranslation('inspectionReview');
  const [openId, setOpenId] = useState<string | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const photos = media.filter((item) => item.kind === 'photo');
  const videos = media.filter((item) => item.kind === 'video');
  const gallery = photos.map((photo, index) => ({
    id: photo.id,
    src: urls[photo.path] ?? '',
    smallSrc: thumbUrl(photo.path, urls) ?? '',
    alt: t('media.photo', { index: index + 1, number: questionNumber }),
  }));

  const readablePhotos = gallery.filter((photo) => photo.src !== '');
  const openIndex = readablePhotos.findIndex((photo) => photo.id === openId);

  return (
    <div className="flex flex-col gap-2.5">
      {gallery.length > 0 ? (
        <ul className="grid grid-cols-4 gap-2 @xl:grid-cols-6">
          {gallery.map((photo, index) => (
            <li key={photo.id}>
              <PhotoTile
                src={photo.src}
                smallSrc={photo.smallSrc}
                alt={photo.alt}
                onOpen={(opener) => {
                  openerRef.current = opener;
                  setOpenId(photo.id);
                }}
                onFailed={() => {
                  onPhotoFailed(photos[index]?.path ?? photo.id);
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {videos.map((video, index) => (
        <VideoItem
          key={video.id}
          src={urls[video.path]}
          label={t('media.video', { index: index + 1, number: questionNumber })}
        />
      ))}
      {openIndex === -1 ? null : (
        <PhotoGallery
          photos={readablePhotos}
          startIndex={openIndex}
          description={t('media.all', { number: questionNumber })}
          onClose={() => {
            setOpenId(null);
            window.setTimeout(() => {
              openerRef.current?.focus();
            });
          }}
        />
      )}
    </div>
  );
}

type PhotoTileProps = {
  src: string;
  smallSrc: string;
  alt: string;
  onOpen: (opener: HTMLButtonElement) => void;
  onFailed: () => void;
};

function PhotoTile({ src, smallSrc, alt, onOpen, onFailed }: PhotoTileProps) {
  const { t } = useTranslation('inspectionReview');
  const [failedSrcs, setFailedSrcs] = useState<readonly string[]>([]);
  const shownSrc = [smallSrc, src].find((item) => item !== '' && !failedSrcs.includes(item));

  if (!shownSrc) {
    return (
      <span
        role="img"
        aria-label={t('media.photoFailed', { photo: alt })}
        className="grid aspect-square w-full place-items-center rounded-md bg-surface-alt text-muted-foreground"
      >
        <CameraOffIcon aria-hidden className="size-5" />
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={alt}
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
      className="block w-full overflow-hidden rounded-md focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
    >
      <img
        src={shownSrc}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => {
          setFailedSrcs((current) => [...current, shownSrc]);
          if (shownSrc === src) {
            onFailed();
          }
        }}
        className="aspect-square w-full bg-surface-alt object-cover"
      />
    </button>
  );
}

type VideoItemProps = {
  src: string | undefined;
  label: string;
};

function VideoItem({ src, label }: VideoItemProps) {
  const { t } = useTranslation('inspectionReview');
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-caption font-bold">{label}</span>
      {src && src !== failedSrc ? (
        <video
          src={src}
          aria-label={label}
          controls
          playsInline
          preload="metadata"
          onError={() => {
            setFailedSrc(src);
          }}
          className="aspect-video w-full max-w-md rounded-md bg-surface-inverse"
        >
          <track kind="captions" />
        </video>
      ) : (
        <p role="status" className="text-small text-muted-foreground">
          {t('media.videoFailed')}{' '}
          {src ? (
            <a
              href={src}
              target="_blank"
              rel="noreferrer"
              className="touch-target font-bold text-brand underline underline-offset-3 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t('media.openVideo')}
            </a>
          ) : null}
        </p>
      )}
    </div>
  );
}
