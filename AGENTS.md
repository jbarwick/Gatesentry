# GateSentry

Network filter: DNS + HTTPS MITM proxy + Svelte admin, one Go binary, Docker on the NAS. v2 is per-rule filtering plus shared Domain Lists.

Grok Build loads this file every session. Keep edits here. `docs/AGENTS.md` only points here.

## Work on this tree

- Branch **`v2`** (`myfork/v2`). Do not treat `origin/master` or v1.20.x as the working tree.
- Upstream `origin` = fifthsegment/Gatesentry. Fork `myfork` = jbarwick/Gatesentry. New upstream PRs branch from `origin/master`. Do not merge `v2` into `master` to match the author.
- Version is **`GATESENTRY_VERSION` in `main.go` only**. That string is the image tag. Do not invent another.
- Smallest change that does the job. Match surrounding code. Do not upgrade frameworks or rewrite adjacent areas.
- Version 2.0 keeps one IPv4 and one IPv6 per DNS name. `docs/DNS_FEATURE_PLAN.md` is frozen until 2.1. Other `docs/*PLAN.md` files say SHIPPED or HISTORICAL in the header. Do not implement a historical plan.

## Layout

| Path | What |
|------|------|
| `main.go` + `go.work` | `gatesentrybin`. Modules: `./application` (Go 1.24), `./gatesentryproxy` (**Go 1.17**) |
| `ui/` | Svelte 4, Vite 4, Carbon, Vitest. `./build.sh` copies `ui/dist` into `application/webserver/frontend/files/` and embeds it. Do not hand-edit the embed. |
| `../gatesentry-synology` | NAS compose overlay. `deploy.sh` syncs the image tag. |
| `/volume1/docker/Gatesentry/` on **monster-jj** | Live compose and data (`gatesentry/GSSettings`, `log.db`, `devices.json`, `filterfiles/`). |

Build and publish from **this** repo. Install with the NAS compose (host network, DNS **53**, admin **9876**, data on that volume). Do not deploy `docker-compose.yml` (bridged 8080/10053) or `docker-compose.host.yml` (admin 8080).

## Ship

Do not `scp` binaries, `docker build` on the NAS, or hand-edit the compose tag. Use `./build.sh`, then `./release.sh`, then `./deploy.sh`. Ask before `./deploy.sh` or `./release.sh` (they publish and recreate production).

| Script | Does |
|--------|------|
| `./build.sh` | UI (if `ui/node_modules` exists) + `bin/gatesentrybin`. No Docker, Nexus, or NAS. |
| `./release.sh` | Local `docker build`. Tags `gatesentry:<ver>` and pushes `<nexus>/gatesentry:<ver>` and `:latest`. Does not start the container. |
| `./deploy.sh` | SSH `root@monster-jj`, set compose tag, `docker-compose pull && up -d`, wait for admin, sync `../gatesentry-synology`. |

`./restart.sh` is local only. `./publish-docker.sh` pushes `eitssg/gatesentry` to Docker Hub (login user `jbarwick`). `docker-publish.sh` is the older Hub script and still targets `jbarwick/gatesentry`. Neither is the NAS path. Nexus: `NEXUS_SERVER` default `https://monster-jj.jvj28.com:9092`. Hostname login uses `NEXUS_USERNAME` + `NEXUS_PASSWORD`; IP login uses `NEXUS_TOKEN`. Do not print them. Image: `monster-jj.jvj28.com:9092/gatesentry:<GATESENTRY_VERSION>`. Synology compose binary is `docker-compose`, not the plugin. After deploy, admin is `http://monster-jj:9876/gatesentry/` (`/api/about` reports `version`).

Logs on the NAS: `ssh root@monster-jj`, then `export PATH=$PATH:/usr/local/bin:/usr/bin`, then `docker logs gatesentry`.

## Ports

Local (`docker-compose.yml`, `run.sh`): admin **8080** (`GS_ADMIN_PORT`), admin TLS **9877**, DNS **10053**, proxy **10413**, transparent **10414**. Metrics are `/metrics` on the admin listener.

Production (`network_mode: host`): admin **9876** at `http://monster-jj:9876/gatesentry/` (`GS_BASE_PATH=/gatesentry`). Root `http://monster-jj:9876/` redirects there. **Do not use `monster-jj.jvj28.com`** for admin (nginx on 80/443 never reaches GateSentry). Admin TLS **9877**. Metrics **on 9876** (`/metrics`, unauthenticated). DNS **53**. Proxy **10413**. Transparent **10414**. There is no separate metrics port.

## Addresses and DNS defaults

An IP is the address a device has right now, not its identity. Identity is hostname, MAC, or a user-assigned name. Do not merge two devices because mDNS put name A at address B. Do not bake a site unicast address, LAN prefix, or box hostname into code, defaults, or UI copy. Tests use **192.0.2.0/24** and **2001:db8::/32** only.

Product IPv4 resolver default is `8.8.8.8:53`. Stored `dns_resolver_ipv6` defaults to empty. `init()` still stores `[2001:db8::1]:53` until a non-empty setting replaces it. Site DNS is settings or `GATESENTRY_DNS_RESOLVER` at deploy time. On `Init()`, a non-empty `GATESENTRY_DNS_RESOLVER` **overwrites** stored `dns_resolver`. Never start production without a reachable resolver or that override.

AI env vars (`GS_AI_GROK_API_KEY`, `GS_AI_OPENAI_API_KEY`, `GS_AI_OLLAMA_URL`, `GS_AI_OLLAMA_MODEL`, `GS_AI_GROK_MODEL`, `GS_AI_OPENAI_MODEL`, `GS_AI_IMAGE_FILTERING_MODE`) seed only when the stored setting is empty. Placeholders like `CHANGE_ME` are ignored. A later start does not overwrite a saved value.

## Verify

- Go: `make lint` and `make tests`. Shell: `shellcheck` on touched scripts (pre-commit runs both).
- UI: `cd ui && npm test -- --run`. `npm test` alone starts Vitest watch mode. `npm run check` when types change.
- Every test asserts something. Lint and test failures get fixed. Do not call them pre-existing.
- This machine sets `http_proxy` to `http://monster-jj:10413`. **`curl --noproxy '*'`** always. Without it, localhost hits the proxy (400/508).
- UI behavior or layout changes: exercise the flow in the browser (click, type, submit), including other routes that share the state.
- When ports, paths, or URLs change, update this file, `docs/README.md`, Makefile, Dockerfile, both compose files, `run.sh`, `restart.sh`, and the Synology compose.

## Admin HTTP

- JWT: `POST /api/auth/token` with `{"username","pass"}` → `{"Validated":true,"Jwtoken":"..."}`. Send `Authorization: Bearer <token>`.
- Settings: GET `/api/settings/{key}` returns `{"Key","Value"}`. POST accepts `{"key","value"}`. Whitelist the key in `application/webserver/endpoints/handler_settings.go` for both.
- `blockedDomainMiddleware` serves a block page when `Host` is not a known GateSentry name (`localhost`, `127.0.0.1`, `::1`, hostname, `hostname.local`, local IPs). FQDNs such as `monster-jj.jvj28.com` are not allowlisted.
- `basePath` starts with `/` and does not end with `/`.
- JSON errors: set `Content-Type: application/json`, then `WriteHeader` + `json.NewEncoder`. `http.Error` forces `text/plain`.
- Do not interpolate request or config values into HTML or JS with `fmt.Sprintf`. Escape host; JSON-encode values inside `<script>`; validate PAC host and port. Prefer `html/template`.
- Strip hop-by-hop and proxy headers before upstream forwarding (`Proxy-Authorization`, `Proxy-Authenticate`, `Proxy-Connection`, `Connection` tokens, `TE`, `Transfer-Encoding`). **WebSocket exception (RFC 6455):** send `Connection: Upgrade` and `Upgrade: websocket` to origin. After SSL bump, dial TLS on the original CONNECT host:port (default 443), never plaintext port 80.
- Do not commit real keys. Test certs come from `tests/fixtures/gen_test_certs.sh`. Do not pass passwords as CLI flags. Admin JWTs use `GS_JWT_SECRET` (at least 32 characters). If it is unset, a key is written to `jwt.secret` in the data directory. Do not put that file or a real secret in git. The old in-source HMAC string is rejected.

## Data

Settings: encrypted `GSSettings` via `MapStore` (`Update` → `Set` → `Persist`). Local file is `bin/gatesentry/GSSettings`. Do not move `GSSettings` to SQLite. Logs search may use SQLite later; charts stay on minute rollups. `Update`, `Get`, `GetInt`, and `SetDefault` lock `m.mu` and unlock with `defer`. Never return between `Lock` and `Unlock` without `defer`. Logs: BuntDB `log.db`. On startup a file larger than `GS_LOG_MAX_MB` (default 32) is renamed to `log.db.bak-<time>` so admin is not blocked loading it. Charts then fill from new queries. Devices: `devices.json`.

## Availability

Admin must work when upstream DNS is down. Failed forwards are negatively cached or circuit-broken. Cap in-flight upstream queries. Timeout is already 3s. No `log.Println` and no buntdb `LogDNS` on every DNS query; verbose DNS logs stay behind `GS_DEBUG_LOGGING`. `noteQuery` already writes one log record per query — do not add a print there. Serve the admin host locally so the UI does not need upstream DNS. Admin HTTP needs timeouts. Stats and logs must not full-scan `log.db` on page load. Stats charts read minute rollups (SSE). Last-7-days is hourly buckets. Do not ship the full log to the browser. An Allow List match is an automatic DNS allow and overrides Block Lists, including Test Domain.

## Proxy rules

No global filter pipeline. Lower priority number wins. First full match applies. No match means allow.

MITM `mitm_action`: `enable`, `disable`, or `default` (global `enable_https_filtering`). HTTPS without MITM sees only the hostname. URL, content-type, and keywords need MITM. HTTP always sees them.

1. Skip if disabled or outside active hours.
2. Skip if the user list is non-empty and the user is absent. Empty list means everyone.
3. Domain patterns and domain lists. Both empty means catch-all. Otherwise the hostname must match. Trim trailing DNS dots before compare.
4. Resolve MITM. HTTPS with MITM off skips steps 5–7.
5. URL patterns, if set, must match.
6. Content-types, if set, must match.
7. Keyword filter can force Block when the score exceeds the watermark.
8. Action `allow` or `block`.

Steps 1–3: `application/rules.go` `MatchRule`. Step 4: `ShouldMITM` plus the global fallback in `proxy.go`. Steps 5–7: `gatesentryproxy/proxy.go` after the request is proxied. A domain-level block returns before the upstream request. Rule form order in `ui/src/routes/rules/rform.svelte` matches this pipeline.

`DomainListIndex` (`application/domainlist/index.go`) publishes an immutable snapshot per shard. Test Domain and live queries both call `decideDomainFilter`. There is no `dnslists.svelte` route; assignment is on `ui/src/routes/dns/dns.svelte`.

## Go

- In `gatesentryproxy` (Go 1.17), `for _, item := range` reuses the loop variable. Take addresses with `for i := range items` and `&items[i]`. No generics there.
- DNS cache keys: `dns.TypeToString` can be empty; fall back to `strconv.Itoa(int(qtype))`.
- No per-request logging on DNS, proxy, or `GetHistory` unless behind `GS_DEBUG_LOGGING`.
- Read ports and addresses from env or settings. Test scripts default to `localhost` / `127.0.0.1`.
