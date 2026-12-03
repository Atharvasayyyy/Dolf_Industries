// Optional same-origin proxy keeps local Auth and signed document URLs usable in shared previews.
// Production URLs are unchanged unless the local preview proxy is explicitly enabled.
export function publicSupabaseUrl(value: string): string {
  const proxy = import.meta.env.VITE_SUPABASE_PROXY_PATH as string | undefined;
  const configured = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (!proxy || !/^\/[a-z0-9/-]+$/i.test(proxy) || proxy.startsWith('//') || !configured) return value;
  try {
    const base = new URL(configured);
    const target = new URL(value);
    if (target.origin !== base.origin) return value;
    return `${window.location.origin}${proxy.replace(/\/$/, '')}${target.pathname}${target.search}${target.hash}`;
  } catch { return value; }
}
