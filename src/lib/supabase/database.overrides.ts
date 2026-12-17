import type { Database, Tables } from './database.types';

type PublicSchema = Database['public'];
type ListingRow = Omit<Tables<'listings'>, 'smartcheck_score'>;
type ListingView = 'public_listings' | 'moderation_listings';

export type AppDatabase = Omit<Database, 'public'> & {
  public: Omit<PublicSchema, 'Views'> & {
    Views: {
      [View in keyof PublicSchema['Views']]: View extends ListingView
        ? Omit<PublicSchema['Views'][View], 'Row'> & {
            Row: (View extends 'public_listings' ? { has_smart_check: boolean } : unknown) &
              Pick<ListingRow, Extract<keyof PublicSchema['Views'][View]['Row'], keyof ListingRow>>;
          }
        : PublicSchema['Views'][View];
    };
  };
};
