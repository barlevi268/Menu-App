import { apiUrlMatcher, browserConfigFromEnv, createApiTelemetry, createLogger, type LogContext } from "@orda/logger/browser";

// Error tracking for the public menu, ordering, reservations and forms (TELEMETRY.md). Off
// unless the build enables it. Guests are anonymous: no user, no session, and nothing they type
// is ever sent. Reports never block, delay or fail what the guest is doing.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "https://api.orda.co";

// The first segment after these is the company (an id or its public slug).
const COMPANY_PATH = /^\/(?:menu|order|reservations|table-reservation|reserve-table|pos)\/([^/]+)/;

/** The company the page belongs to, from the URL only. */
export const menuLogContext = (pathname: string): LogContext => {
  const match = COMPANY_PATH.exec(pathname);
  const company = match?.[1];
  if (!company || company === "status" || company === "confirmation") return {};
  try {
    return { companyId: decodeURIComponent(company) };
  } catch {
    return {};
  }
};

export const logger = createLogger({
  ...browserConfigFromEnv(import.meta.env, {
    application: "orda-menu",
    productionBuild: import.meta.env.PROD,
    buildId: typeof __ORDA_BUILD_ID__ === "string" ? __ORDA_BUILD_ID__ : undefined,
  }),
  getContext: () => (typeof window === "undefined" ? {} : menuLogContext(window.location.pathname)),
});

// Plain GETs (the menu itself) go out without the header, so tracing never adds a CORS preflight
// to a guest's first load; they are still reported with the app's own id.
const apiTelemetry = createApiTelemetry({
  logger,
  isApiUrl: apiUrlMatcher(API_BASE_URL),
  module: "api",
  onlyPreflightedRequests: true,
});

/**
 * `fetch` for ORDA API calls: adds an X-Request-ID and reports 5xx, timeouts and network
 * failures. Other URLs go through untouched. The global is read at each call.
 */
export const apiFetch: typeof fetch = apiTelemetry.wrapFetch((input, init) => fetch(input, init));
