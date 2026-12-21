# Valoire Tools

Six free tools are live on one Cloudflare Worker with no package dependencies or paid upstream service. They include four tools with public APIs and two [calculators](#live-calculators).

## Live tools

| Page | Free API | Scope |
| --- | --- | --- |
| [Domain mail security checker](https://tools.valoire.studio/) | `/api/check?domain=example.com` | Check SPF, DMARC and MX records for a domain. |
| [Website security audit](https://tools.valoire.studio/website-security-audit) | `/api/site-audit?url=...` | HTTP security header presence and one HTML page's title, description, canonical, robots, Open Graph and JSON-LD presence. No score or crawl. |
| [URL to Markdown](https://tools.valoire.studio/url-to-markdown) | `/api/markdown?url=...` | Best-effort conversion of one HTML page's main content to Markdown. No JavaScript rendering. |
| [GitHub repository health](https://tools.valoire.studio/github-repo-health) | `/api/github-health?repo=owner/repo` | One unauthenticated GitHub API response with repository status, timestamps, license and counts. Subject to GitHub's rate limits. |

[Workers.dev fallback](https://domain-mail-security-checker.g63-perseus1.workers.dev/)

## Domain mail security checker

The Worker queries Cloudflare's public DNS over HTTPS endpoint for the domain's TXT and MX records and for TXT at `_dmarc.<domain>`. The lookup URL is fixed; submitted text is validated as an ASCII domain and used only as a DNS question. The API is `GET /api/check?domain=example.com` and returns each finding, the published records, and a suggested next step. DNS failures are shown separately from absent records. Results are not stored.

The check identifies duplicate SPF or DMARC records, common SPF `all` modes, DMARC policy level, and null MX conflicts. It does **not** fully parse SPF, count SPF DNS lookups, check DKIM, discover inherited organizational DMARC policy, test delivery, or prove actual spoofing. DNS changes should be verified with real message headers and DMARC reports.

## Related mail tools

After checking your DMARC record, open an XML or gzip report in the [DMARC aggregate report reader](https://dat2503.github.io/dmarc-report-reader/) to review sending IPs and authentication results in your browser. [View the DMARC reader source on GitHub](https://github.com/dat2503/dmarc-report-reader).

Use the [MTA-STS and TLS-RPT policy generator](https://dat2503.github.io/mta-sts-policy-generator/) to create an MTA-STS policy and a TLS reporting DNS record. [View the source on GitHub](https://github.com/dat2503/mta-sts-policy-generator).

Open JSON or gzip-compressed reports in the free [TLS-RPT report reader](https://dat2503.github.io/tls-rpt-report-reader/) to review TLS failures in your browser without uploading the reports. [View the reader’s source on GitHub](https://github.com/dat2503/tls-rpt-report-reader).

## Website, Markdown and GitHub tools

The GitHub page makes its interactive request directly from the visitor's browser to `https://api.github.com/repos/{owner}/{repo}`. GitHub currently allows this public cross-origin read (`Access-Control-Allow-Origin: *`), so visitors use their own network's unauthenticated quota instead of the Worker's shared egress quota. If the browser request fails at the network/CORS layer, the page tries the same-origin Worker API; if that backup is also rate-limited, it shows the error. A GitHub 403/429 rate-limit response is shown directly and is not retried through the shared server. The browser sends no site token and all returned fields render as text. CORS support, unauthenticated quota and access policy are controlled by GitHub and may change.

The URL tools accept only public HTTP(S) domains on standard ports and reject IP literals, local/internal names, and the Worker's own `valoire.studio` zone. They resolve both A and AAAA records through public DNS and fail closed if either query fails, has an invalid response, or returns any private/reserved address. Every redirect target is revalidated (maximum three redirects); fetch uses manual redirect handling, an eight-second timeout per hop, an HTML content-type requirement, and a 256 KiB streaming cap. Markdown output is capped at 30,000 characters. GitHub input is restricted to `owner/repo` or a GitHub repository URL, and JSON reads stop at 128 KiB. The new APIs also have a best-effort per-isolate limit of 20 requests per minute per Cloudflare client IP. This is not a globally coordinated rate limiter; production abuse controls should include a zone-level Cloudflare rate rule if traffic requires it.

The Worker enables Cloudflare's [`global_fetch_strictly_public` flag](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#global-fetch-strictly-public), which routes global fetches through the public front door instead of bypassing Cloudflare security for same-zone origin requests. The own-zone block adds a fail-closed application check for those destinations. Cloudflare's [`resolveOverride`](https://developers.cloudflare.com/workers/runtime-apis/request/#the-cf-property-requestinitcfproperties) only works when both hostnames are in the same zone, so it cannot pin arbitrary external URLs to a DNS address we checked. The separate DNS check and fetch therefore still have a theoretical rebinding window; the platform's public-internet routing is the remaining egress boundary. This code does not claim to provide network-level IP pinning or complete SSRF immunity. Do not add private-network bindings to this Worker without revisiting the threat model.

Fetched text is placed into the UI with `textContent`; source HTML and GitHub descriptions are never injected as HTML. Results are not stored. Static pages list the matching paid x402 API and MCP configuration. The paid endpoints return HTTP 402 with a Base USDC payment challenge when called without payment; a plain `curl` request does not complete payment.

## Live calculators

The [synthetic Sheets MCP CRM demo](https://tools.valoire.studio/sheets-mcp-crm-demo) uses fictional contacts and browser memory only. It has no Sheets connection, network calls, or storage of entries. The proposed $29 kit is an interest test; expansion waits for two independent, genuine public install requests, not clicks.

- The [MCP token calculator](https://tools.valoire.studio/mcp-token-calculator) analyzes pasted tools locally. It estimates tokens as compact UTF-8 array bytes divided by four, rounded up. Measured counts override the cost basis. The optional same-origin JSON POST to `/api/mcp-tools` sends only a public endpoint URL. The Worker checks public DNS and accepts HTTPS paths ending in /mcp with no query or fragment. It initializes, sends the initialized notification and requests the first tools page. Only JSON responses for MCP 2025-06-18 and 2025-03-26 are supported. No credentials, redirects, streaming or tool calls. The DNS and rate-limit caveats above apply.
- The [Make vs n8n calculator](https://tools.valoire.studio/make-vs-n8n-calculator) compares annual-billing Make plans with monthly self-hosting costs. Prices, source links and assumptions are in `src/calculators.js`. Refresh the verification date and math fixtures together when pricing changes.

## Local development

Use Node.js 22+ for tests. Wrangler authentication is required for deployment.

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
