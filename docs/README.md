# GateSentry

An open-source DNS filter, HTTPS-inspecting proxy, and parental-control appliance with a web admin UI.

**This is the v2 line, release candidate `2.0.0-rc.1`** (`GATESENTRY_VERSION` in `main.go`), a fork of [fifthsegment/Gatesentry](https://github.com/fifthsegment/Gatesentry). Filtering is rule-based (Allow or Block, per user) with shared Domain Lists.

[Release notes](https://github.com/jbarwick/Gatesentry/releases/tag/v2.0.0-rc.1) · [Changelog](CHANGELOG.md) · [RFC to upstream](https://github.com/fifthsegment/Gatesentry/pull/141)

**2.0 keeps one IPv4 and one IPv6 per DNS name.** A second address for the same name replaces the first. Several addresses for one name is version 2.1 ([DNS_FEATURE_PLAN.md](DNS_FEATURE_PLAN.md)). Do not treat that plan as 2.0 work.

![gatesentry-repo](https://github.com/fifthsegment/Gatesentry/assets/5513549/5ab836ab-7362-4916-9f7c-655e67e4deab)

Typical uses: ad / tracker blocking, parental controls, bandwidth saving, phishing-domain blocking, work-hours access control, request logging, and local DNS redirects.

---

## Requirements

| What | Version | Notes |
|------|---------|--------|
| **Go** | 1.24+ | Matches `go.mod` |
| **Node.js** | 18+ | Builds the Svelte admin UI |
| **Docker Engine + Compose v2** | optional | Recommended way to run it |
| **Linux** | — | Primary target (transparent proxy and TPROXY are Linux-only) |

The Docker image is **runtime-only**: it copies a binary you already built with `./build.sh`. The appliance install publishes that image to the local Nexus registry and installs it with `./release.sh` then `./deploy.sh`. That is the production path. `./publish-docker.sh` pushes the same image to Docker Hub as `eitssg/gatesentry` (login user `jbarwick`). It does not install the NAS.

---

## Install from source (Docker)

This is the path for running GateSentry on your own server.

```bash
git clone https://github.com/jbarwick/Gatesentry.git
cd Gatesentry
git checkout v2

# First time only — UI toolchain, and a private admin JWT key
cd ui && npm install && cd ..
cp .env.example .env
# Edit .env: set GS_JWT_SECRET to at least 32 characters (openssl rand -hex 32).
# CHANGE_ME is rejected. If you leave it unset, the first start writes jwt.secret in the data directory.

# Build Svelte UI, embed it, compile a static Go binary → bin/gatesentrybin
./build.sh

# Start the container (bridged ports, no root DNS port)
docker compose up -d --build
# older engines / Synology: docker-compose up -d --build
```

Admin UI: **http://localhost:8080/**  
Default login: **`admin` / `admin`** — change this immediately.

DNS on this first-run compose is **UDP/TCP 10053** (so it does not fight systemd-resolved on 53). Point a test client at it with:

```bash
dig @127.0.0.1 -p 10053 example.com
```

Persistent data lives in `./data/` on the host (settings, `log.db`, `jwt.secret` if you did not set `GS_JWT_SECRET`, CA cert, device inventory). Back that directory up. A `log.db` larger than 32MB is renamed to `log.db.bak-<time>` on startup so the admin UI is not blocked loading it. Set `GS_LOG_MAX_MB` to change the cap. Charts then fill from new queries.

Stop:

```bash
docker compose down
```

---

## Production: Linux host network

For a LAN DNS/proxy appliance you want **host networking**: real client IPs, mDNS, and DNS on port 53. The public sample is [`docker-compose.host.yml`](../docker-compose.host.yml). The running appliance uses its own compose file on the NAS (admin **9876**, base path `/gatesentry`, DNS **53**), not this sample.

1. Free port 53 if `systemd-resolved` owns it (see below).
2. Copy `.env.example` to `.env` beside the compose file and set `GS_JWT_SECRET` (at least 32 characters). The samples pass that variable into the container.
3. Edit the compose file: set `TZ`, and optionally `GS_ADMIN_PORT` / `GS_BASE_PATH`.
4. **Do not** set `GATESENTRY_DNS_RESOLVER` unless you intend to overwrite the stored resolver on every start.

```bash
./build.sh
docker compose -f docker-compose.host.yml up -d --build
```

Then:

| URL / check | |
|-------------|-|
| Admin UI | http://\<server-ip\>:8080/ |
| DNS | `dig @<server-ip> -p 53 example.com` |
| Proxy | `\<server-ip\>:10413` |

Point the router’s DHCP **DNS server** at this host. Devices pick it up on the next lease renew (or after reconnecting Wi-Fi).

### Freeing port 53 (`systemd-resolved`)

```bash
sudo mkdir -p /etc/systemd/resolved.conf.d
echo -e '[Resolve]\nDNSStubListener=no' | sudo tee /etc/systemd/resolved.conf.d/gatesentry.conf
sudo systemctl restart systemd-resolved
```

Keep a recursive resolver on the LAN (router, Unbound, etc.) and set that as GateSentry’s upstream in **DNS settings** after login — not as `GATESENTRY_DNS_RESOLVER` in compose, unless you want the env var to win every boot.

---

## Run the binary without Docker

Same build as above, then start from `bin/` (working directory matters; data is `bin/gatesentry/`):

```bash
./build.sh
cd bin
../run.sh
```

Or:

```bash
cd bin
GS_ADMIN_PORT=8080 GATESENTRY_DNS_PORT=10053 ./gatesentrybin
```

Optional Linux service (from the `bin/` directory):

```bash
./gatesentrybin -service install
sudo service gatesentry start   # name depends on the OS service manager
```

`run.sh` does not set an upstream resolver. If `GATESENTRY_DNS_RESOLVER` is already set in the environment, a non-empty value **overwrites** the stored `dns_resolver` on startup. Leave it unset and set the upstream in the DNS settings (product default **`8.8.8.8:53`**). The stored IPv6 upstream (`dns_resolver_ipv6`) is empty until you set it. Until then the process keeps its startup fallback `[2001:db8::1]:53`, which is a documentation address, not a public resolver. Set a real IPv6 upstream in DNS settings if you want AAAA forwarded.

---

## Ports

Code defaults vs the samples in this repo:

| Service | Code default | Bridged sample (`docker-compose.yml`) | Host sample (`docker-compose.host.yml`) | Env |
|---------|--------------|----------------------------------------|------------------------------------------|-----|
| Admin UI | **80** | **8080** | **8080** | `GS_ADMIN_PORT` |
| Admin HTTPS | **9877** | **9877** | **9877** | `GS_ADMIN_PORT_SSL` |
| Admin URL prefix | `/gatesentry` | `/` (root) | `/` (root) | `GS_BASE_PATH` |
| DNS | **53** | **10053** | **53** | `GATESENTRY_DNS_PORT` |
| Explicit proxy | 10413 | 10413 | 10413 | (compiled default) |
| Transparent proxy | 10414 | 10414 | 10414 | `GS_TRANSPARENT_PROXY_PORT` |
| mDNS / Bonjour | 5353/udp | 5353/udp | host stack | — |

With `GS_BASE_PATH=/` the UI is `http://host:port/`. With the code default `/gatesentry` it is `http://host:port/gatesentry/`. Metrics stay on the admin listener at `/metrics`, not under the base path. There is no separate metrics port. Admin HTTPS, when enabled, is `GS_ADMIN_PORT_SSL` (default **9877**).

Open the firewall for DNS (53 or 10053), admin, and 10413.

---

## Environment variables

| Variable | Default | Meaning |
|----------|---------|---------|
| `GS_ADMIN_PORT` | `80` | Admin HTTP port. Samples use `8080` so you do not need a privileged port. |
| `GS_ADMIN_PORT_SSL` | `9877` | Admin HTTPS port, used when admin HTTPS is turned on. |
| `GS_BASE_PATH` | `/gatesentry` | URL prefix. Set `/` for `http://host:port/`. |
| `GS_JWT_SECRET` | unset | HMAC key for admin login tokens. At least 32 characters. `CHANGE_ME` and the old in-source key are rejected. If unset, the first start writes `jwt.secret` in the data directory and reuses it. See `.env.example`. |
| `GS_LOG_MAX_MB` | `32` | On startup, a larger `log.db` is renamed to `log.db.bak-<time>` before it is opened. |
| `GATESENTRY_DNS_PORT` | `53` | DNS UDP+TCP port. |
| `GATESENTRY_DNS_ADDR` | `0.0.0.0` | Bind address. Comma-separated for dual-stack, e.g. `0.0.0.0,::`. **Quote it in YAML** (`"GATESENTRY_DNS_ADDR=0.0.0.0,::"`) or `::` is parsed as a nested mapping. If you only bind IPv4, the server also starts an extra `::` listener. |
| `GATESENTRY_DNS_RESOLVER` | unset | If **set**, overwrites stored `dns_resolver` on every start. Leave unset and configure the IPv4 upstream in the UI (default **`8.8.8.8:53`**). |
| `GATESENTRY_DNS_RESOLVER_IPV6` | unset | Same overwrite behaviour for `dns_resolver_ipv6`. AAAA / HTTPS / ip6.arpa use this upstream. Set it in the UI to your recursive IPv6 DNS (for example `[2001:4860:4860::8888]:53`). |
| `TZ` | `UTC` | IANA timezone for time-based rules (e.g. `Asia/Singapore`, `America/New_York`). |
| `GS_MAX_SCAN_SIZE_MB` | `2` | Max response body scanned for keywords (MB). |
| `GS_TRANSPARENT_PROXY` | `true` on Linux | Set `false` to disable the transparent listener. |
| `GS_TRANSPARENT_PROXY_PORT` | `10414` | Transparent proxy port. |
| `GS_DEBUG_LOGGING` | unset | `true` enables verbose proxy logs. |

---

## Sample Compose files

- [`docker-compose.yml`](../docker-compose.yml) — first run, bridged ports (8080 / 10053 / 10413).
- [`docker-compose.host.yml`](../docker-compose.host.yml) — Linux host network, DNS on 53, admin on 8080.

Both expect `./build.sh` to have produced `bin/gatesentrybin` before `docker compose up --build`.

Copy either file to the server, change `TZ` and ports, and keep the `./data` (or a named volume) mount. The NAS-specific overlay used in this project’s lab is **not** what you should copy; these two files are the public samples.

---

## After it is running

1. Log in, change `admin` / `admin`.
2. **DNS → resolver** — IPv4 and IPv6 upstreams that actually exist on your network.
3. Point DHCP DNS at GateSentry (production) or test with `dig @…`.
4. Optional: create Domain Lists and rules (Allow/Block, per user). HTTPS URL/keyword/content-type matching needs MITM enabled on the rule (install the generated CA on clients).
5. Optional: set the router’s HTTP proxy / WPAD to port 10413.

---

## Transparent proxy (Linux only)

Enabled automatically on Linux (`SO_ORIGINAL_DST` / `IP_TRANSPARENT`). Disable with `GS_TRANSPARENT_PROXY=false`.

Local REDIRECT:

```bash
iptables -t nat -A PREROUTING -p tcp --dport 80 -j REDIRECT --to-port 10414
iptables -t nat -A PREROUTING -p tcp --dport 443 -j REDIRECT --to-port 10414
```

Forwarded TPROXY (router / Tailscale exit node):

```bash
iptables -t mangle -A PREROUTING -p tcp --dport 80 -j TPROXY --tproxy-mark 0x1/0x1 --on-port 10414
iptables -t mangle -A PREROUTING -p tcp --dport 443 -j TPROXY --tproxy-mark 0x1/0x1 --on-port 10414
ip rule add fwmark 1 lookup 100
ip route add local 0.0.0.0/0 dev lo table 100
```

Needs root or `CAP_NET_ADMIN`, and the GateSentry CA on clients for HTTPS inspection.

---

## Local development (no Docker)

```bash
cd ui && npm install && cd ..
./build.sh
./run.sh            # starts bin/gatesentrybin; logs → log.txt
./restart.sh        # restart without rebuilding
./run.sh --build    # rebuild then start
```

Admin: http://localhost:8080/ (via `run.sh`’s `GS_ADMIN_PORT=8080`). Tests: `make tests`. Lint: `make lint`.

---

## v2 in brief

- **Rules, not global lists** — each rule matches users / domains / URL / content-type / keywords, then Allow or Block. First match wins (lower priority number wins).
- **Domain Lists** — shared between DNS and proxy; URL-sourced lists (StevenBlack, Hagezi, …) plus local lists. An Allow List match is a DNS allow and overrides Block Lists.
- **One address per name** — one IPv4 and one IPv6. That is frozen for 2.0.
- **WebSocket over TLS** — after SSL inspection, a `wss://` upgrade dials TLS on the original CONNECT port and sends `Connection: Upgrade`. Ordinary HTTPS still prefers HTTP/2.
- **Admin session** — the login token lasts one hour. When it expires, or an admin API returns 401, the UI returns to the login page.
- **Device discovery** — passive DNS, mDNS/Bonjour, RFC 2136 DDNS.
- **WPAD / PAC**, dual-stack DNS, per-rule MITM.

Router DHCP and reverse-proxy notes are in [DOCKER_DEPLOYMENT.md](DOCKER_DEPLOYMENT.md). Where that guide still says admin port 80, use this README and the compose files: bridged admin is **8080**, the host-network sample is **8080**, and the binary’s own default when `GS_ADMIN_PORT` is unset is **80**.
