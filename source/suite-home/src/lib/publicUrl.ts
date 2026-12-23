/** Resolve a public file relative to the current page so any subpath works. */
export function publicUrl(path: string): string {
  const clean = path.replace(/^\/+/, "").replace(/^\.\//, "");
  const base = import.meta.env.BASE_URL || "./";
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return `${prefix}${clean}`;
}
