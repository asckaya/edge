# Edge Engine — AI Assistant Reference (AGENTS.md)

This document provides a highly consolidated, zero-fluff context reference for AI code assistants working on the Edge project.

---

## 1. Core Architecture (Worker-First, Registry-Driven)

Single CF Worker entrypoint (`src/server.ts`) routes:

- `/api/*`, `/s/*`, or any request **with query params** → Hono app (`core/[[path]].ts`)
- Everything else (no query: `/`, static assets) → TanStack Start handler (prerendered SSR)

All routing, rules, and layout configurations are governed by central registry components:

- **Rules Registry (`rules-registry.ts`)** is the stable public facade for modules in `utils/rules/`:
  - `categories.ts`: `GEOX_CATEGORIES` and mode-specific allowed tags.
  - `rule-sets.ts`: Derived rule-set definitions shared by every kernel.
  - `route-rules.ts`: `ROUTE_RULES`, connecting traffic classes to outbound groups.
  - `operations.ts`: Mode mapping, referenced-set collection, and Tailscale rewrites.
- **Group Builders & Constants (`group-builder.ts` / `shared-constants.ts`)**:
  - `SCENARIO_GROUPS`: Defines scenario outbounds (e.g. Regional JP/TW/HK/UK, AI, Media, Dev) dynamically rendered across all target kernels.
  - `CORE_GROUPS`: Core routing targets (Proxy, Direct, Reject).
  - Region-first layouts (`jp-first`, `tw-first`, `hk-first`, `gb-first`, `us-first`): Automatically places the corresponding regional node group at the first position in selector outbounds/proxies.
- **Protocol Registry (`protocol-registry.ts`)**:
  - `KERNEL_PROTOCOL_SUPPORT`: 19-entry table mapping protocol → `{mihomo, stash, singbox}` support. Deep-frozen at runtime; covered by a drift-detection test (`tests/common/protocol-registry.test.ts`).
  - Helpers: `isMihomoSupported`, `isStashSupported`, `isSingBoxOutbound`, `isSingBoxEndpoint`, `isSingBoxSupported`, `asProtocolType`, `hasKnownProtocol`.
  - Also imported by the frontend (`src/lib/protocol-support.ts`) to warn users when a protocol is unsupported by the selected kernel — pure data, no CF Workers dependency.
- **Kernel Field Tables (`kernel-field-tables.ts`)**:
  - `makeKernelOutbound(kernel)`: Factory eliminating mihomo/stash duplication via `KERNEL_PROTOCOL_RULES` table (type renames, field renames, nested renames, defaults, strip lists).
  - `applyKernelRules(node, kernel)`: Fast-path returns node as-is if no rule applies; otherwise shallow-copy + apply transforms in order.

---

## 2. Kernels & Modes

Three kernels (`mihomo`, `stash`, `sing-box`) and one shape parameter: `mode`.

| Mode       | Shape                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `solo`     | No scenario groups. Domestic / private / BT / NTP → `DIRECT`, ads → reject, locked-site services → their region node group, everything else → `🚀 节点选择`. |
| `category` | 27 aggregated scenario groups + core groups; unmatched traffic → `🐟 漏网之鱼` (mihomo) / `🚀 节点选择` (sing-box).                                          |
| `granular` | Per-service groups on top of category; same fallback.                                                                                                        |

`mode` defaults to `category` when the request carries at least one provider and to `solo` otherwise (`resolveMode` in `core/src/utils/config-target.ts`); an explicit `mode` always wins. `type` comes from an explicit param or from the User-Agent (`inferConfigTypeFromUserAgent`, case-insensitive, unknown → `mihomo`). There is no combined `type=mihomo-dual` form.

### Where the mode is applied:

- `ROUTE_RULES_BY_MODE` (`core/src/utils/rules/route-rules.ts`) -> `ROUTE_RULES_SOLO` / `_CATEGORY` / `_GRANULAR`.
- `resolveRouteRules(mode, availableGroups)` drops region rules with no matching node group, drops rules that restate `MATCH`, and collapses duplicate matcher+outbound pairs.
- `getMihomoGroupDefinitions(mode)` / `getSingBoxGroupDefinitions(mode)` return `[]` for `solo`; otherwise they render scenario groups from `SCENARIO_GROUPS` or `GRANULAR_SCENARIO_GROUPS`.
- `resolveFinalOutbound(mode, kernel)`: `solo` always ends at `🚀 节点选择`; `category`/`granular` end at `🐟 漏网之鱼` on mihomo and `🚀 节点选择` on sing-box.

### Single Subscription Optimization:

- **Multiple Subscriptions**: Renders independent `[Airport]` and auto-select groups per provider. sing-box displays groups in Mihomo order: top selectors -> provider selectors -> regions -> scenarios.
- **Single Subscription**: Bypasses airport-named groups entirely. Provider nodes are injected directly into `🚀 节点选择` and auto-select groups.

### Builder Option Shape:

- Both `BuildMihomoOptions` and `BuildSingBoxOptions` carry `mode: ConfigMode` (`'solo' | 'category' | 'granular'`). Group builders branch on `mode === "solo"`; nothing else needs a flag bundle.

---

## 3. Core Principles & Platform Specifics

### Config syntax baseline (latest stable)

Generated configs use only current syntax; no legacy compatibility paths.

- **mihomo** (v1.19.x): rule-set providers only (`format: mrs`, `behavior: domain|ipcidr`) — no `geodata-mode`/`geox-url`, no `GEOSITE`/`GEOIP` rules. DNS uses `nameserver-policy` with `rule-set:` keys, `proxy-server-nameserver` (required by `respect-rules`), `direct-nameserver` + `direct-nameserver-follow-policy`. TUN uses `stack: mips` and `route-exclude-address` (the old `inet4-route-address-exclude` spelling was a silent no-op). Snell keeps `userkey` (v6, v1.19.35+).
- **stash**: same rule-set plan, no geo url block, no mihomo-only DNS switches (`enable`/`listen`/`enhanced-mode`) and no `profile:`; provider auth header is `headers:` (plural); providers use `benchmark-url`/`benchmark-timeout`. Stash has no CLI validator, so `tests/stash/kernel.test.ts` asserts shape instead of running a binary.
- **sing-box** (v1.14+): new-format DNS servers (`type`/`server`), `dns.timeout`, every route rule carries an explicit `action`, `route.default_domain_resolver` with `strategy`, `http_client` on remote rule-sets, and the 1.14 `tag`-array + `{tag}` URL template that collapses the stock rule-sets into one object per kind. Wireguard is endpoint-only.

Known protocol gaps (deliberately not implemented): `ssh`, `sudoku`, `shadowquic`, `zerotier`, `gost-relay`, `openvpn` (mihomo); `ssh`, `openvpn-client`, `openconnect` (sing-box); `ssr`, `hysteria` v1 (mihomo + stash).

### Engineering Principles:

- **No Backward Compatibility Burden**: Do not preserve backward compatibility. Remove obsolete paths instead of adding compatibility layers, fallbacks, or migrations.
- **Simplicity First**: Choose the simplest implementation that fully meets current requirements. Avoid speculative abstractions, configuration, and indirection.
- **Layered Growth**: Grow the system in layers. Start from the smallest version that works end to end, and add each new capability on top of a product that already works. Never trade a working product for unfinished complexity.
- **Modular Architecture**: Keep components modular and concerns clearly separated.
- **Prefer Established Libraries**: Prefer established, well-maintained libraries when they reduce overall complexity or improve reliability. Do not reimplement common functionality without a clear reason.
- **Leverage Existing Dependencies**: Lean on the dependencies already in the project before writing your own implementation or adding packages. Do not assume a library lacks a capability without checking its documentation and types.
- **Long-Term Architecture**: Make architectural decisions for the long term. Do not accept a stopgap that only works for now and is meant to be replaced later.

### Tech Stack & Platform Specifics:

- **Frontend**: TanStack Start (Vite + Nitro + TanStack Router) on CF Workers. `src/app/__root.tsx` (root route), `src/app/index.tsx` (`/` route), `src/app/links.tsx` (`/links` short-link console), `src/router.tsx` (createRouter + `getRouter` export for type registration), `src/server.ts` (custom Worker entrypoint). React Compiler enabled via Vite babel plugin. `@/` alias resolves to `src/` (configured in both `tsconfig.json` paths and `vite.config.ts` resolve.alias — Vite does not read tsconfig paths).
- **Design system**: single source of truth is `src/app/globals.css` — Vercel/Geist tokens (canvas `#fafafa`, ink `#171717`, hairline `#ebebeb`, link `#0070f3`, 6/12/16/64/100px radius scale), light-first with an equivalent `.dark` set, primitives `.eyebrow` / `.card` / `.btn-pill` / `.btn-square(-ghost)` / `.tab-pill` / `.input` / `.code-block` / `.chip` / `.mesh`. Type is **Maple Mono CN for every role** (latin + CJK + code), loaded from jsDelivr (`@chinese-fonts/maple-mono-cn`, unicode-range split, no self-hosting) with Regular + SemiBold only. Theme resolves from `localStorage.theme` else `prefers-color-scheme`, applied pre-paint by the inline bootstrap script in `__root.tsx`. Standalone tool pages share `public/tools.css` (same tokens/classes, `html.dark` variant).
- **Backend**: Hono Worker. `core/[[path]].ts` (main app, ~150 lines), `core/src/routes/shortlink.ts` (5 routes, `@hono/standard-validator` + valibot), `core/src/utils/` (14 files).
- **Stash / Mihomo**: Templates reside in `core/templates/` (YAML based).
- **sing-box**: Configurations are generated programmatically (TS object) in `core/src/utils/sing-box/`. Targets **sing-box v1.14+** (enables `snell`/`naive`/`shadowtls` outbounds; `juicity` is NOT supported by sing-box — stash-only). `wireguard` is NOT emitted as a sing-box outbound — sing-box 1.11+ deprecated the WireGuard outbound (removed in 1.13+), migrating it to the Endpoint system; use `toSingBoxEndpoint` for wireguard instead. Supports `isMinimal` (removes extra group tabs to fit 50MB extension limits) and automatic `.srs` rule-set mapping. gRPC transport no longer emits `multi_mode` (dropped in sing-box v1.14+, auto-detected). h2 network folds to `{type:"http"}` transport (one-way forward, no strict round-trip). Decoder is strict, so field names/values must be exact: ws uses `early_data_header_name`; hy2 `server_ports` entries use `start:end`; tuic emits either `udp_relay_mode` or `udp_over_stream` (never both); the socks outbound has no `tls`; snell accepts only `version` 4 or 6; naive accepts only `server_name`/`certificate`/`ech` inside `tls`.
- **GeoX Rules**: Native `GEOSITE` / `GEOIP` preferred. Explicitly keep `cn-ip` and `private-ip` with `no-resolve` on to prevent DNS leaks.
- **Supported Proxy Protocols** (kernel matrix, 19 total):
  - mihomo+stash+sing-box (outbound): `vmess`/`vless`/`ss`/`trojan`/`hysteria2`/`tuic`/`socks`/`http`/`anytls`/`snell`.
  - mihomo+stash only (not sing-box outbound): `wireguard` (sing-box v1.14+ migrated to Endpoint), `tailscale`, `trusttunnel`, `masque`, `mieru`.
  - mihomo only: `easytier` (mesh VPN, v1.19.31+; `easytier://easytier?network-name=…&peers=…`).
  - sing-box-only: `naive`, `shadowtls`.
  - stash-only: `juicity`.
  - URI schemes invented for protocols lacking official specs: `snell://`, `masque://`, `mieru://`, `trusttunnel://`, `shadowtls://`, `juicity://`, `naive+https://`/`naive+quic://`.
- **REALITY** is not uniform across kernels: `vless`/`vmess`/`trojan` accept `reality-opts` everywhere; **`anytls` + REALITY is sing-box-only** (mihomo states it will never support the combination and silently ignores the field; Stash does not document it). `KERNEL_PROTOCOL_RULES.anytls.strip` therefore drops `reality-opts` for both `mihomo` and `stash`.
- **Kernel field rules are per-kernel data, not guesses**: `KERNEL_PROTOCOL_RULES[kernel]` carries `typeRename`/`fieldRenames`/`nestedRenames`/`defaults`/`strip`/`normalize`. `normalize` exists for strict scalar decoders — mihomo hard-errors on an array `ip` (wireguard/tuic) and on `mieru` setting both `port` and `port-range` or a lowercase `transport`.
- **UTF-8 / Unicode**: Emoji flag extraction uses native regex `/\p{Regional_Indicator}{2}/u`. Node parsing/building uses standard `Buffer.from(..., 'base64')` (do NOT use `atob`/`btoa` as they crash on UTF-8 characters).
- **Linting/Formatting**: Biome 2.5 (`biome.json`), strict config — `noExplicitAny` is a global error (no overrides), `noNonNullAssertion` is warn. Pre-commit hook (husky + lint-staged) runs `biome check --write` on staged files.
- **TypeScript**: TS 6, `strict: true` + 9 strict options including `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride`.

---

## 4. Scripts, Commands & Testing

- **`package.json` Commands**:
  - `vpr dev` / `pnpm dev`: Vite dev server (SSR + HMR; `vpr` is Vite-Plus's script runner interface).
  - `vpr build` / `vp build`: Vite production build (prerenders `/` and `/GUIDE.md` to `.output/public`).
  - `vpr preview` / `vp preview`: Preview the production build.
  - `vpr deploy` / `pnpm deploy`: `vp run build && wrangler deploy` to CF Workers.
  - `vpr local` / `vp local [--type <type>] [--mode <mode>] [--rules <rules>] [--output <file>]`: Local config generator (`scripts/yaml-to-config.ts`, in-process `onRequest` call; needs `proxy.yaml`).
  - `vpr gen` / `vp gen [--type <type>] [--mode <mode>] [--rules <rules>] [--gh-proxy <url>]`: URL parameter preview (`scripts/gen-url.ts`).
  - `vpr short` / `vp short`: Short-link CRUD CLI (`scripts/gen-short.ts`, calls `/api/shorten`).
  - `vpr test` / `vp test`: Runs entire Vitest suite (26 files / 360 tests).
  - `vpr check` / `vp check`: Unified static analysis (format, lint, and type check).
  - `vpr lint` / `vp lint`: Oxlint code linter.
  - `vpr fmt` / `vp fmt`: Oxfmt code formatter.
  - `vp cf-typegen`: Generate CF Workers types via `wrangler types`.
  - `vpr test tests/mihomo/kernel.test.ts`: Runs a specific test file.

- **Test Layout**:
  - `tests/_helpers/`: Shared test helpers — `callWorker(url, ua?, env?)` (Hono `app.request` wrapper), `runBareKernelTest(options, type)` (binary validation harness), `createKernelMockFetch({dnsIp?})` (shared fetch mock), `makeNode(partial)` (node fixture factory).
  - `tests/common/`: Unit tests — parser, builder, coerce-mappings, URI round-trip, config-target, base64, subscriptions, subscription-cache, operations (rules-registry drift detection), protocol-registry (drift detection), protocol-support (frontend kernel-support warnings), shortlink (auth/CRUD/TTL).
  - `tests/mihomo/`, `tests/stash/`, `tests/sing-box/`: Kernel configuration validation tests (outbounds, groups, bare-kernel `check`, round-trip).
  - Fetch mocking standardized on `vi.stubGlobal('fetch', ...)` + `afterEach(vi.unstubAllGlobals)`; `unstubGlobals: true` in `vitest.config.ts`.
  - `vitest.config.ts`: environment `node`, v8 coverage, `unstubGlobals: true`.

- **Short-link API (`core/src/routes/shortlink.ts`)**:
  - 5 routes: `POST /api/shorten` (nanoid slug, custom slug requires `x-admin-key`, validated via `sValidator('json', ShortenRequestSchema)`), `GET /s/:slug` (302 redirect, access-key fail returns 404 to hide existence, query params merge into stored target), `GET /api/expand/:slug` (returns `{slug, target}`; a key-protected link requires the same `?key=` as the redirect, `x-admin-key` bypasses — knowing the slug alone must never reveal a target), `PUT /api/shorten/:slug` (admin, `sValidator`), `DELETE /api/shorten/:slug` (admin).
  - Read paths share one rule: **the access key gates the target, not the slug**. `/s/:slug` and `/api/expand/:slug` both 404 on a missing/wrong key so existence is never confirmed.
  - KV key prefix `sl:`. Kernel-agnostic target storage — one short link serves all kernels via UA/query override at access time.
  - Lifecycle: ordinary (random-slug) links default to a **90-day sliding TTL** (`ORDINARY_TTL_SECONDS`), renewed at most once per day on access (`RENEW_INTERVAL_MS`) so unused links are GC'd by KV itself. Admin custom slugs stay permanent unless an explicit `ttlSeconds` is passed.
  - Abuse control: `POST /api/shorten` is throttled per client IP (`createWindows`, 20/hour fixed window, `429` + `Retry-After`), per isolate. `resetCreateQuota()` is the test hook.
  - Three independent secrets — never conflate them: **`secret`** (controller password baked into generated configs, visible to every subscriber), **`accessKey`** (`?key=` gate on a short link, shared by the group), **admin key** (`x-admin-key`, custom slug / update / delete only). No key is hard-coded in the frontend; `src/lib/links.ts` keeps the access key in `localStorage` and the admin key in `sessionStorage`.
  - Frontend: `/links` is public (create + lookup); `/links?admin=1` reveals the admin panel (custom slug, update, delete).

---

## 5. Key File Locations

- **Backend entry**: `core/[[path]].ts` (Hono app + Pages Function `onRequest`).
- **Request routing** (`src/server.ts`): `/api/*` and `/s/*` → Hono; `/` **with** query params → Hono (config renderer); **file-like paths** (has an extension, or `/assets/*`) → Cloudflare Assets; everything else → TanStack SSR. Assets must never be consulted for route paths: `[assets].html_handling = "none"` in `wrangler.toml` keeps `/ip.html` canonical, and every nav link points at the `.html` form. Forwarding Assets' trailing-slash 3xx for routes used to ping-pong with the router and hang prerendering.
- **Router** (`src/router.tsx`): `getRouter()` **creates a new router per request** — a module-level singleton leaked match/redirect state across SSR requests (one canonicalising redirect made later not-found requests redirect instead of 404). `defaultNotFoundComponent` renders `src/components/layout/NotFound.tsx`.
- **Worker entry**: `src/server.ts` (routes to Hono app or TanStack Start handler).
- **Types/Schemas**: `core/src/types.ts` (valibot schemas for 19 protocols + `RequestParamsSchema`), `core/src/env.ts` (`EdgeEnv` bindings).
- **Protocol support matrix**: `core/src/utils/protocol-registry.ts`.
- **Field rewrite rules**: `core/src/utils/kernel-field-tables.ts`.
- **Frontend protocol warnings**: `src/lib/protocol-support.ts`.
- **dae / honk**: `core/src/utils/dae/index.ts` renders the dae DSL (`type=dae|honk`, solo/category only). dae cannot read Clash YAML (subscription parsing is SIP008/base64 only), so `dae` inlines share links via `buildProxyUri`; `honk` subscribes back to the same URL with `type=mihomo`. Rules map through `rule_set` → `domain(geosite:…)`/`dip(geoip:…)`; custom-URL sets and `sniff`/`hijack-dns` are dropped and counted in the file header. `pnpm dae:validate` runs the real parser in Docker.
- **Sub-Store script**: `scripts/build-substore.ts` bundles `core/src/utils/substore.ts` + the same rule/group sources into `substore/edge.js` (repo root, outside `public/` so no Worker request is spent serving it; Sub-Store loads it from GitHub raw); the glue lives in `scripts/substore/operator.js` and reads `mode`/`kernel`/`secret`/`collection`/`gh_proxy` from `$arguments` or the output link. Rebuild with `pnpm build:substore` after changing rules.
- **Short-link console**: `src/app/links.tsx` (page) + `src/lib/links.ts` (storage/API contract).
- **Shared layout**: `src/components/layout/SiteNav.tsx`, `SiteFooter.tsx`, `SectionHead.tsx`.
- **Standalone tool pages**: `public/{ip,dns,webrtc,claude,tools}.html` + `public/tools.css`.
- **Design tokens**: `src/app/globals.css`.
- **Config**: `vite.config.ts`, `wrangler.toml` (main=`src/server.ts`, `[assets]` directory=`.output/public` binding=`ASSETS`, KV `EDGE_KV`, `nodejs_compat`), `tsconfig.json`, `biome.json`.
