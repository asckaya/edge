import type { ConfigMode, Subscription } from "../../types";
import type { LooseProxyNode } from "../proxy-node";

export interface BuildMihomoOptions {
	secret: string;
	subscriptions: Subscription[];
	customProxies: string;
	customProxyNodes: LooseProxyNode[];
	customProxyNames: string[];
	ghProxy?: string | null;
	isStash: boolean;
	mode: ConfigMode;
}

// Where a group places its first choices. `buildMihomoGroupOutbounds` owns the
// concrete lists; `*-first` layouts put a region node group at the head.
export type MihomoGroupLayout =
	| "default"
	| "block-first"
	| "direct-first"
	| "direct-proxy"
	| "direct-proxy-rej"
	| "proxy-direct"
	| "jp-first"
	| "tw-first"
	| "hk-first"
	| "gb-first"
	| "us-first";

export interface MihomoGroupDefinition {
	name: string;
	layout: MihomoGroupLayout;
}
