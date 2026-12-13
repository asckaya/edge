import { buildMihomoConfig } from "./mihomo";
import { buildSingBoxConfig } from "./sing-box/index";
import { renderProxyYaml } from "./proxy-parser";
import { sanitizeExternalNodes } from "./proxy-node";

export type SubStoreKernel = "mihomo" | "stash" | "sing-box";

export interface SubStoreRenderOptions {
	kernel: SubStoreKernel;
	mode: "solo" | "category" | "granular";
	secret: string;
	ghProxy?: string | null;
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
	const clean = sanitizeExternalNodes(Array.isArray(nodes) ? nodes : []);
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
