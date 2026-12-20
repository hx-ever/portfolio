# Portfolio security checks

Run commands in `web/`. No migration, new service or new production environment variable is required. Preserve the current signing secret and its fallback configuration. The owner lookup depends on the same key across releases.

## Checks before release

Use Node 24 and Redis 7 or later with `redis-server` and `redis-cli` on PATH. The tests use a private temporary Unix socket with TCP and persistence disabled. They ignore inherited Redis credentials and remove the disposable database on exit.

```sh
npm ci
npm test
npm run lint
npx tsc --noEmit
npm audit
npm run build
```

Next loads local env files automatically. Use a clean checkout without production credentials for browser tests. Opening a page can write analytics.

## Moderation

To delete a note, obtain its exact `id` from `GET /api/traces` and check the message first. The share slug is a different field. Supply the intended database's `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to the local process. This script does not load Next's env files.

```sh
npm run note:delete -- <note-id> --confirm
```

Replace `<note-id>` with the ID, omitting the angle brackets. Deletion is permanent. It removes the selected record and its order, signature, slug and owner references. There is no web admin endpoint.

## Scope and limits

- The public note ID and a signed cookie can locate a note. Only the original device key can add its single, permanent signature. Lost keys cannot be recovered using just a cookie. Published messages stay immutable.
- Challenges expire after ten minutes. The server signs the action and note ID, verifies the device proof and consumes the nonce once. Nonce records cover the allowed 30 seconds of clock skew. An open tab may need a fresh challenge after upgrading.
- Notes accept 180 Unicode code points, signatures 40 UTF-16 units (the input's native limit). JSON bodies are capped at 8 KiB for notes and 1 KiB for analytics.
- Rate counters use an HMAC of the client address and expire after 60 seconds. No new persistent hardware/IP mappings are created. Existing records and historical mappings are left alone unless their note is explicitly deleted.
- The current analytics client issues UUIDv4 session IDs. Only known pages can create counters. Sessions expire after 60 seconds of inactivity. An unavailable database disables analytics and note writes while the site remains navigable.

| Requests per shared IP in 60 seconds | Limit |
| --- | ---: |
| Read notes | 600 |
| Publish a note | 60 |
| Sign a note | 120 |
| Pageview | 180 |
| Heartbeat | 360 |
| Stats | 240 |

The heartbeat budget accommodates 120 steady tabs at a 20-second interval. A busy shared network can still hit a limit. Clients receiving HTTP 429 should respect `Retry-After`.

## Next.js 16.2.10 review

[16.5.2 security release](https://github.com/vercel/next.js/releases/tag/v16.5.2) covers the identified issues. [16.5.3](https://github.com/vercel/next.js/releases/tag/v16.5.3) documents maintenance changes.

| Advisory area | Assessment for this site |
| --- | --- |
| [Turbopack Google Fonts](https://github.com/vercel/next.js/security/advisories/GHSA-ccxq-p9j9-rxm5) | Applicable during development and production builds. The layout imports three Google fonts. Exploitation would require interception of build requests. |
| [Development server MCP](https://github.com/vercel/next.js/security/advisories/GHSA-39w2-rjm5-chcv) | Applicable while running `next dev`. Production does not serve the endpoint. |
| [SVG](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw) and [AVIF](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4) decoding | The old lock contained Sharp 0.34.5. The new one contains 0.35.6. No visitor-controlled image source was found. Vercel's managed optimizer cannot be assessed from the lockfile alone. |
| [ImageResponse](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j), [remote image fetching](https://github.com/vercel/next.js/security/advisories/GHSA-cjq9-62q9-8jv4) and [public build output](https://github.com/vercel/next.js/security/advisories/GHSA-rq6j-fh97-5944) | Static preview assets, no `next/og`, no `images.remotePatterns`, default `.next` directory. |
| [Server Action redirect](https://github.com/vercel/next.js/security/advisories/GHSA-4f2j-f7g9-g3gf) and [Server Action denial of service](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r) | No Server Actions in the source or generated server reference manifest. The APIs are Node route handlers. |
| [Link prefetch](https://github.com/vercel/next.js/security/advisories/GHSA-v7pf-f7p7-pj9g), [proxy query matching](https://github.com/vercel/next.js/security/advisories/GHSA-v3w4-h9c5-whmh) and [streaming HEAD](https://github.com/vercel/next.js/security/advisories/GHSA-88fg-wmqf-r2vf) | No visitor-controlled Link destination, query-based authorization proxy or streaming route handler found. The portfolio runs on Vercel. |
