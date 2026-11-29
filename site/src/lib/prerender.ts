/**
 * True while the app is rendered to static HTML at build time (`scripts/prerender.ts`).
 *
 * The prerender script sets `globalThis.__PRERENDER__` before importing the server
 * entry, so components that touch `document` / `localStorage` during render can be
 * skipped in Node instead of crashing the build. In the browser the flag is never
 * set, so this is always `false` there.
 */
export const IS_PRERENDER = (globalThis as { __PRERENDER__?: boolean }).__PRERENDER__ === true
