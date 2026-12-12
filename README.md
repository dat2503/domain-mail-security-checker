# Valoire Tools

Four free public information tools in one Cloudflare Worker, with no package dependencies or paid upstream service. The original SPF, DMARC, and MX checker remains at `/` and `/api/check`.

Live site: https://tools.valoire.studio (fallback: https://domain-mail-security-checker.g63-perseus1.workers.dev)

## How it works

The Worker queries Cloudflare's public DNS over HTTPS endpoint for the domain's TXT and MX records and for TXT at `_dmarc.<domain>`. The lookup URL is fixed; submitted text is validated as an ASCII domain and used only as a DNS question. The API is `GET /api/check?domain=example.com` and returns each finding, the published records, and a suggested next step. DNS failures are shown separately from absent records. Results are not stored.

The check identifies duplicate SPF or DMARC records, common SPF `all` modes, DMARC policy level, and null MX conflicts. It does **not** fully parse SPF, count SPF DNS lookups, check DKIM, discover inherited organizational DMARC policy, test delivery, or prove actual spoofing. DNS changes should be verified with real message headers and DMARC reports.

## New utilities

| Page | Free API | Scope |
| --- | --- | --- |
| `/website-security-audit` | `/api/site-audit?url=...` | HTTP security header presence and one HTML page's title, description, canonical, robots, Open Graph and JSON-LD presence. No score or crawl. |
| `/url-to-markdown` | `/api/markdown?url=...` | Best-effort conversion of one HTML page's main content to Markdown. No JavaScript rendering. |
| `/github-repo-health` | `/api/github-health?repo=owner/repo` | One unauthenticated GitHub API response with repository status, timestamps, license and counts. Subject to GitHub's rate limits. |

The URL tools accept only public HTTP(S) domains on standard ports. They resolve A and AAAA records through public DNS and reject private addresses, revalidate each redirect (maximum three), require HTML, stop reads at 256 KiB, and use request timeouts. Markdown output is capped at 30,000 characters. GitHub input is restricted to `owner/repo` or a GitHub repository URL, and JSON reads stop at 128 KiB. The new APIs also have a best-effort per-isolate limit of 20 requests per minute per Cloudflare client IP. This is not a globally coordinated rate limiter; production abuse controls should include a zone-level Cloudflare rate rule if traffic requires it. DNS validation before fetch reduces SSRF risk, but does not fully eliminate a DNS rebinding race between validation and Cloudflare's fetch resolution.

Fetched text is placed into the UI with `textContent`; source HTML and GitHub descriptions are never injected as HTML. Results are not stored. Static pages list the matching paid x402 API and MCP configuration. The paid endpoints return HTTP 402 with a Base USDC payment challenge when called without payment; a plain `curl` request does not complete payment.

## Local development

Requires Node.js 22+ and an authenticated Wrangler installation.

```sh
npm test
wrangler dev
```

No `npm install` is required. If you add dependencies, use `npm install --ignore-scripts` and review the packages first.

## Deployment

```sh
wrangler deploy
```

`wrangler.jsonc` selects the authorized Cloudflare account, the `tools.valoire.studio` custom domain, and the Workers.dev fallback. No tokens or secrets belong in this repository.
