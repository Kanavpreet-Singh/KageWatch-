/** Where to go after signing in. Only paths on this site, never another host. */
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !/^\/(?![/\\])[^\\\s]*$/.test(value)) return "/app";
  return value;
}
