import {
  GraduationCapIcon,
  HeartPulseIcon,
  LandmarkIcon,
  PlaneIcon,
  SchoolIcon,
  ShoppingBagIcon,
  TrainFrontIcon,
  type LucideIcon,
} from 'lucide-react';

export const KIND_ICONS: Readonly<Record<string, LucideIcon>> = {
  station: TrainFrontIcon,
  hospital: HeartPulseIcon,
  mall: ShoppingBagIcon,
  airport: PlaneIcon,
  university: GraduationCapIcon,
  center: LandmarkIcon,
  high_school: SchoolIcon,
  faculty: GraduationCapIcon,
};
