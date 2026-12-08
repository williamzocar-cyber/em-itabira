/**
 * Same rule as the SQL function public.contains_link (supabase/migrations): links are
 * not allowed in user text (SPEC 6.6). The database enforces it; this copy only gives
 * instant feedback in forms. Both are tested with the same examples.
 */
const LINK_PATTERN =
  /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|info|biz|io|xyz|fr|de|tr|be|ch|eu|ru|co|me|app|site|online|shop)(\/|\s|$))/i;

export function containsLink(value: string | null | undefined): boolean {
  return value ? LINK_PATTERN.test(value) : false;
}
