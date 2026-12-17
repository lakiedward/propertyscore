import { getRouteApi } from '@tanstack/react-router';
import type { ScheduleView } from '../inspection.types';

const route = getRouteApi('/_authenticated/admin/appointments');

type ScheduleSearch = ReturnType<typeof route.useSearch>;

export function useScheduleSearch() {
  const search = route.useSearch();
  const navigate = route.useNavigate();

  const update = (changes: Partial<ScheduleSearch>, options: { replace?: boolean } = {}) => {
    void navigate({ search: (previous) => ({ ...previous, ...changes }), ...options });
  };

  return {
    search,
    update,
    changeView: (view: ScheduleView) => {
      update({ view, pick: undefined });
    },
    changeDate: (date: string | undefined) => {
      update({ date, pick: undefined });
    },
    openDay: (date: string) => {
      update({ view: 'day', date, pick: undefined });
    },
    changeCity: (city: string | undefined) => {
      update({ city, inspector: undefined, pick: undefined });
    },
    changeInspector: (inspector: string | undefined) => {
      update({ inspector, pick: undefined });
    },
    resetFilters: () => {
      update({ city: undefined, inspector: undefined, pick: undefined });
    },
    changeQueueCity: (queueCity: string | undefined) => {
      update({ queueCity, queueDate: undefined });
    },
    changeQueueDay: (queueDate: string | undefined) => {
      update({ queueDate });
    },
    openSheet: (sheet: string) => {
      update({ sheet, mode: undefined });
    },
  };
}
