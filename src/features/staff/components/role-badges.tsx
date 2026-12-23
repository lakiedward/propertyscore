import { cva } from 'class-variance-authority';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import type { StaffUser } from '../staff.types';

const roleBadgeVariants = cva('h-6 rounded-full border-0 px-2 text-meta font-bold', {
  variants: {
    role: {
      user: 'bg-surface-sunken text-foreground',
      admin: 'bg-primary text-primary-foreground',
      inspector: 'bg-cta text-cta-foreground',
    },
  },
});

type RoleBadgesProps = {
  user: StaffUser;
};

export function RoleBadges({ user }: RoleBadgesProps) {
  const { t } = useTranslation('staff');

  return user.roles.map((role) => (
    <Badge key={role} className={roleBadgeVariants({ role })}>
      {role === 'inspector' && user.inspector_city_name
        ? t('users.inspectorCity', { city: user.inspector_city_name })
        : t(`users.role.${role}`)}
    </Badge>
  ));
}
