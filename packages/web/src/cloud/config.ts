/**
 * The account server (Supabase). Its address and public key come from the build
 * (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY); without them the app runs without accounts.
 * The public key is meant to be public: what a signed-in user may do is decided by the database's
 * row level security, not by the key.
 */
export const cloudUrl: string = import.meta.env.VITE_SUPABASE_URL ?? "";
export const cloudKey: string = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";
export const cloudConfigured = Boolean(cloudUrl && cloudKey);
