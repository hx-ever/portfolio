import { SHOWCASES } from "./sections";

// Only this finite set may become permanent page counters. The gallery and
// shared guestbook URLs are reported by the tracker as the home experience.
const paths = new Set([
  "/", "/experience", "/contact",
  ...SHOWCASES.map(({ id }) => `/designs/${id}`),
]);

export function isAnalyticsPath(path: unknown): path is string {
  return typeof path === "string" && paths.has(path);
}

// Matches crypto.randomUUID() in the browser, including the version and variant.
export function isSessionId(id: unknown): id is string {
  return typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
}
