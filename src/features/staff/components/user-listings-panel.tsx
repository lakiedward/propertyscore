import { useTranslation } from 'react-i18next';
import { OwnerListings } from '@/features/listings';

type UserListingsPanelProps = {
  id: string;
  ownerId: string;
  name: string;
};

export function UserListingsPanel({ id, ownerId, name }: UserListingsPanelProps) {
  const { t } = useTranslation('staff');

  return (
    <section id={id} aria-label={t('users.listings.title', { name })}>
      <OwnerListings ownerId={ownerId} />
    </section>
  );
}
