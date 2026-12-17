import { createSupabaseApi } from './supabaseApi';
import { demoApi } from './demoApi';
import type { Api } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Shared Supabase backend when configured at build time, otherwise device-only demo data. */
export const api: Api = url && key ? createSupabaseApi(url, key) : demoApi;
