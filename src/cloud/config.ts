/**
 * The IKFS online database (Supabase project "ikfs-karaoke").
 * The publishable key is meant to ship inside apps: row level security on the
 * server decides what each caller can see.
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://qucyyzzxnfidvtrivdzo.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_wSw1jQz1DaD22cR05r1jlA_L1pR4Otv';

/** The phone page singers open to send requests (hosted on GitHub Pages). */
export const REQUEST_PAGE_URL = 'https://kilby8.github.io/ifks-Karaokee/';

export function requestPageLink(joinCode: string) {
  return `${REQUEST_PAGE_URL}?code=${encodeURIComponent(joinCode)}`;
}
