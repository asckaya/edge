import { buildMihomoConfig } from "./mihomo";
import { buildSingBoxConfig } from "./sing-box/index";
import { renderProxyYaml } from "./proxy-parser";
import { coerceProxyNode, type LooseProxyNode } from "./proxy-node";

export type SubStoreKernel = "mihomo" | "stash" | "sing-box";

export interface SubStoreRenderOptions {
	kernel: SubStoreKernel;
	mode: "solo" | "category" | "granular";
	secret: string;
	ghProxy?: string | null;
}

/** Sub-Store private metadata and platform-only fields that must not leak into a config. */
const SUBSTORE_KEYS = new Set([
	"underlying-proxy",
	"dialer-proxy",
	"detour",
	"ip-version",
	"block-quic",
	"test-url",
	"test-timeout",
	"tls-fingerprint",
	"ports",
	"hop-interval",
	"interface-name",
	"name-cert-verify",
]);

/** Protocols where a `tls: true` flag is Sub-Store bookkeeping, not a config field. */
const IMPLICIT_TLS = new Set([
	"trojan",
	"hysteria2",
	"tuic",
	"anytls",
	"juicity",
	"naive",
	"shadowtls",
	"wireguard",
]);

/**
 * Sub-Store hands us mihomo-ish node objects decorated with its own `_`-prefixed
 * bookkeeping. Rebuild each node from scratch so nothing private reaches a kernel.
 */
export function sanitizeSubStoreNodes(nodes: unknown[]): LooseProxyNode[] {
	const cleaned: LooseProxyNode[] = [];

	for (const input of nodes) {
		if (!input || typeof input !== "object") continue;
		const source = input as Record<string, unknown>;
		const node: Record<string, unknown> = {};

		for (const [key, value] of Object.entries(source)) {
			if (key.startsWith("_") || SUBSTORE_KEYS.has(key)) continue;
			if (key === "tls" && IMPLICIT_TLS.has(String(source.type).toLowerCase())) continue;
			node[key] = value;
		}

		const coerced = coerceProxyNode(node);
		if (coerced) cleaned.push(coerced);
	}

	return cleaned;
}

/**
 * Render an Edge config from Sub-Store's merged node list. Nodes carry no
 * provider URL, so they enter as self-hosted nodes: region groups and the
 * mode's rule plan still apply, provider-specific groups do not.
 */
export async function renderSubStoreConfig(
	nodes: unknown[],
	options: SubStoreRenderOptions,
): Promise<string> {
	const clean = sanitizeSubStoreNodes(Array.isArray(nodes) ? nodes : []);
	const { kernel, mode, secret, ghProxy } = options;

	if (kernel === "sing-box") {
		return JSON.stringify(
			await buildSingBoxConfig({ secret, subscriptions: [], customNodes: clean, ghProxy, mode }),
			null,
			2,
		);
	}

	return buildMihomoConfig({
		secret,
		subscriptions: [],
		customProxies: renderProxyYaml({ nodes: clean, rawLines: [] }),
		customProxyNodes: clean,
		customProxyNames: clean.map((node) => node.name),
		ghProxy,
		isStash: kernel === "stash",
		mode,
	});
}
