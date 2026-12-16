# Logging and error tracking

The public menu, ordering, reservation and form pages report unexpected failures to PostHog
through the shared `@orda/logger` package (`vendor/orda-logger-0.1.0.tgz`; source in the backend
repo under `packages/orda-logger`). It is off unless the build enables it, and it never blocks,
delays or fails what a guest is doing.

## What is reported

| Failure | Where | Sent as |
| --- | --- | --- |
| A page that fails to render | `TelemetryErrorBoundary` in `src/main.tsx` | `$exception`, then "Something went wrong" with Try again / Reload |
| Unhandled errors and promise rejections | posthog-js exception autocapture | `$exception` |
| API 5xx | `apiFetch` (`src/telemetry.ts`) | error `HTTP_<status>` |
| API timeout, unreachable server while online | `apiFetch` | warning `NETWORK_ERROR` / `API_TIMEOUT` |
| Menu not found (wrong link) | menu load in `MenuApp.tsx` | warning `MENU_NOT_FOUND` |
| Menu answer that is not JSON, or one the page cannot use | menu load | warning `MENU_INVALID_RESPONSE` / `$exception` `MENU_LOAD_FAILED` |

Every API call goes through `apiFetch` except the analytics beacon, whose failures don't matter.
Validation errors and other 4xx answers are not reported; neither are requests the page cancels.
Repeats of the same failure are sent once a minute with a count.

## Request ids

Calls that already need a CORS preflight (JSON posts such as placing an order) send their own
`X-Request-ID`. Plain GETs, the menu itself included, don't: an extra header would add a preflight
round trip to a guest's first load. The API gives those a request id of its own and sends it
back, and that is the id the report carries, so both kinds can be found in the API's logs.

## Privacy

Guests are anonymous. The only context is the company, read from the page URL. Nothing a guest
types (names, phone numbers, emails, notes, order contents, payment details) is sent, nor
request or response bodies, headers, query strings, page titles or referrers; URLs are reduced
to route templates (`/menu/:id`). Session replay, autocapture, analytics and person profiles are
off, and PostHog keeps its state in memory only (no cookie or localStorage).

Log messages are constant strings with ids in the context. Never put guest input or server
responses into a message.

## Configuration

Set at build time. Remote capture needs all of `VITE_TELEMETRY_ENABLED=true`,
`VITE_POSTHOG_PROJECT_TOKEN` and `VITE_POSTHOG_HOST`; a build that is not production also needs
`VITE_TELEMETRY_ALLOW_NON_PRODUCTION=true` (point it at a separate test project).

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_APP_ENV` | `production` for `vite build`, else `development` | Set `staging` for staging builds |
| `VITE_APP_VERSION` | the build id from `vite.config.ts` (commit + build time) | Release reported with every error |
| `VITE_LOG_LEVEL` | `warn` in production, `debug` elsewhere | Browser console level |
| `VITE_TELEMETRY_ENABLED` | `false` | Master switch |
| `VITE_TELEMETRY_ALLOW_NON_PRODUCTION` | `false` | Allow capture outside production |
| `VITE_POSTHOG_PROJECT_TOKEN` | — | Project token (`phc_…`), a write-only ingestion key that is safe in the bundle |
| `VITE_POSTHOG_HOST` | — | Ingestion host, e.g. `https://us.i.posthog.com` |

posthog-js is loaded as a separate chunk only when capture is enabled. At most 60 records a
minute leave a browser; up to 100 wait for up to 24 hours while it is offline.

PostHog ignores browsers that identify as automated (headless test browsers included), so an
end-to-end test that expects events must present a regular browser.

## Source maps (operator)

Not set up yet. A CI job holding a PostHog personal API key as a secret can build with
`build.sourcemap: 'hidden'`, run `@posthog/cli sourcemap inject` and `upload`, and delete the
`.map` files before deploying, so minified stack traces resolve.

## Turning it off

Rebuild without `VITE_TELEMETRY_ENABLED` (or with `false`) and deploy. Reverting the commit is also
safe.
