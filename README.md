# Domain Mail Security Checker

A free, focused SPF, DMARC, and MX checker for public domains. It runs as a Cloudflare Worker with no package dependencies or paid DNS service.

Live site: https://tools.valoire.studio (fallback: https://domain-mail-security-checker.g63-perseus1.workers.dev)

## How it works

The Worker queries Cloudflare's public DNS over HTTPS endpoint for the domain's TXT and MX records and for TXT at `_dmarc.<domain>`. The lookup URL is fixed; submitted text is validated as an ASCII domain and used only as a DNS question. The API is `GET /api/check?domain=example.com` and returns each finding, the published records, and a suggested next step. DNS failures are shown separately from absent records. Results are not stored.

The check identifies duplicate SPF or DMARC records, common SPF `all` modes, DMARC policy level, and null MX conflicts. It does **not** fully parse SPF, count SPF DNS lookups, check DKIM, discover inherited organizational DMARC policy, test delivery, or prove actual spoofing. DNS changes should be verified with real message headers and DMARC reports.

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
