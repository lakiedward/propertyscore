import { createClient } from '@supabase/supabase-js';
import { env } from '@/config/env';
import type { AppDatabase } from './database.overrides';

export const supabase = createClient<AppDatabase>(
  env.VITE_SUPABASE_URL,
  env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { flowType: 'pkce' } },
);
