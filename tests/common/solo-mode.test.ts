import { describe, expect, test } from "vitest";
import YAML from "yaml";
import { buildMihomoConfig } from "../../core/src/utils/mihomo/index";
import { buildRegionIndex, classifyRegion } from "../../core/src/utils/region-index";
import { renderProxyYaml } from "../../core/src/utils/proxy-parser";
import { GROUP_TAGS, SELF_HOSTED_GROUP_TAG } from "../../core/src/utils/shared-constants";
import { getMihomoGroupDefinitions } from "../../core/src/utils/mihomo/definitions";
import { resolveFinalOutbound, resolveRouteRules } from "../../core/src/utils/rules/operations";
import { getSingBoxGroupDefinitions } from "../../core/src/utils/sing-box/definitions";
import { buildSingBoxConfig } from "../../core/src/utils/sing-box/index";
import type { LooseProxyNode } from "../../core/src/utils/proxy-node";
import { callWorker } from "../_helpers/worker";

const SG: LooseProxyNode = {
	name: "[SG] Oracle Hysteria2",
	type: "hysteria2",
	server: "sg.example.com",
	port: 18443,
	password: "p",
} as LooseProxyNode;

const US: LooseProxyNode = {
	name: "[US] LA Hysteria2",
	type: "hysteria2",
	server: "la.example.com",
	port: 18443,
	password: "p",
} as LooseProxyNode;

const JP: LooseProxyNode = {
	name: "Tokyo-01",
	type: "vless",
	server: "jp.example.com",
	port: 443,
	uuid: "c475f25e-a087-41fe-a40b-bfc3d63e9b22",
} as LooseProxyNode;

function build(options: {
	nodes: LooseProxyNode[];
	mode?: "full" | "dual" | "white" | "black" | "solo";
	subscriptions?: Array<{ name: string; url: string }>;
}) {
	const { nodes, mode = "solo", subscriptions = [] } = options;
	return buildMihomoConfig({
		secret: "s",
		subscriptions,
		customProxies: renderProxyYaml({ nodes, rawLines: [] }),
		customProxyNodes: nodes,
		customProxyNames: nodes.map((node) => node.name),
		isStash: false,
		mode,
		rules: "category",
	});
}

function parseGroups(yaml: string): Record<string, Record<string, unknown>> {
	const parsed = YAML.parse(yaml) as { "proxy-groups"?: Array<Record<string, unknown>> };
	const groups: Record<string, Record<string, unknown>> = {};
	for (const group of parsed["proxy-groups"] ?? []) {
		groups[String(group.name)] = group;
	}
	return groups;
}

describe("region classification", () => {
	test("matches the many name shapes providers already use", () => {
		expect(classifyRegion("HKG-01")).toBe("HK");
		expect(classifyRegion("HongKong-02")).toBe("HK");
		expect(classifyRegion("Tokyo-01")).toBe("JP");
		expect(classifyRegion("台湾-01")).toBe("TW");
		expect(classifyRegion("Frankfurt")).toBe("DE");
		expect(classifyRegion("🇺🇸 LAX-Hy2")).toBe("US");
	});

	test("a decorative country tag in the name still matches", () => {
		// `[US]` is not parsed as a marker; it matches because `US` is a
		// standalone token, exactly like `US-` or `-US` would.
		expect(classifyRegion("[US] LAX-Hysteria2")).toBe("US");
		expect(classifyRegion("[SG] Oracle-Hysteria2")).toBe("SG");
		expect(classifyRegion("[JP] Tokyo")).toBe("JP");
	});

	test("names with no region information are left alone", () => {
		expect(classifyRegion("Hysteria2")).toBeNull();
		expect(classifyRegion("LA-VLESS")).toBeNull();
		expect(classifyRegion("[1.5x] Relay")).toBeNull();
	});

	test("LAX is the recognised US airport code, LA is not", () => {
		expect(classifyRegion("LA-VLESS")).toBeNull();
		expect(classifyRegion("LAX-VLESS")).toBe("US");
	});

	test("buildRegionIndex keeps nodes in REGION_GROUPS order", () => {
		const index = buildRegionIndex([US.name, SG.name, "tailscale"]);
		expect(index.get("🇸🇬 新加坡节点")).toEqual([SG.name]);
		expect(index.get("🇺🇸 美国节点")).toEqual([US.name]);
		expect(index.get("🇯🇵 日本节点")).toEqual([]);
	});
});

describe("mihomo group pruning", () => {
	test("self-hosted-only config never emits an empty use/proxies group", () => {
		const yaml = build({ nodes: [SG, US] });
		expect(yaml).not.toMatch(/use: \[\]/);
		expect(yaml).not.toMatch(/proxies: \[\]/);

		const groups = parseGroups(yaml);
		for (const group of Object.values(groups)) {
			expect(Boolean(group.proxies || group.use)).toBe(true);
		}
	});

	test("only regions with nodes are emitted", () => {
		const groups = parseGroups(build({ nodes: [SG] }));
		expect(groups["🇸🇬 新加坡节点"]).toBeDefined();
		expect(groups["🇯🇵 日本节点"]).toBeUndefined();
		expect(groups["🇩🇪 德国节点"]).toBeUndefined();
	});

	test("a single self-hosted node has no auto-select group", () => {
		const groups = parseGroups(build({ nodes: [SG] }));
		expect(groups["⚡ 自动选择"]).toBeUndefined();
		expect(groups[GROUP_TAGS.PROXY]?.proxies).toEqual([
			"DIRECT",
			"REJECT",
			"🇸🇬 新加坡节点",
			SG.name,
		]);
	});

	test("Self-Hosted is flattened away when it is the only source", () => {
		const groups = parseGroups(build({ nodes: [SG, US] }));
		expect(groups[SELF_HOSTED_GROUP_TAG]).toBeUndefined();
		expect(groups[GROUP_TAGS.PROXY]?.proxies).toContain(SG.name);
	});

	test("mixed sources keep Self-Hosted and add nodes to region groups", () => {
		const groups = parseGroups(
			build({
				nodes: [SG],
				mode: "category",
				subscriptions: [{ name: "Airport", url: "https://example.com/sub" }],
			}),
		);
		expect(groups[SELF_HOSTED_GROUP_TAG]).toBeDefined();
		// Provider nodes can be any region, so every region group exists...
		expect(groups["🇩🇪 德国节点"]).toBeDefined();
		// ...and the self-hosted node joins the region it declares.
		expect(groups["🇸🇬 新加坡节点"]?.proxies).toEqual([SG.name]);
		expect(groups["🇸🇬 新加坡节点"]?.use).toEqual(["Airport"]);
	});
});

describe("solo mode", () => {
	test("drops every scenario group and ends at the proxy selector", () => {
		const yaml = build({ nodes: [SG, US, JP] });
		const groups = parseGroups(yaml);
		expect(Object.keys(groups).sort()).toEqual(
			[GROUP_TAGS.PROXY, "⚡ 自动选择", "🇯🇵 日本节点", "🇸🇬 新加坡节点", "🇺🇸 美国节点"].sort(),
		);
		expect(yaml).toMatch(/MATCH,🚀 节点选择/);
		expect(yaml).not.toContain("🐟 漏网之鱼");
		expect(yaml).not.toContain("🔒 国内服务");
	});

	test("region-service rules only reference regions that have nodes", () => {
		const rules = resolveRouteRules("solo", new Set(["🇸🇬 新加坡节点"]));
		const dmm = rules.find((rule) => rule.rule_set === "dmm");
		expect(dmm).toBeUndefined();

		const withJapan = resolveRouteRules("solo", new Set(["🇸🇬 新加坡节点", "🇯🇵 日本节点"]));
		expect(withJapan.find((rule) => rule.rule_set === "dmm")?.outbound).toBe("🇯🇵 日本节点");
	});

	test("a self-hosted-only request defaults to solo", async () => {
		const params = new URLSearchParams({ type: "mihomo" });
		params.set("proxies", "hysteria2://p@sg.example.com:18443#%5BSG%5D%20SG-Hy2");
		const res = await callWorker(`http://localhost/?${params.toString()}`);
		const yaml = await res.text();
		expect(yaml).toMatch(/MATCH,🚀 节点选择/);
		expect(yaml).not.toContain("🐟 漏网之鱼");
	});

	test("system updates, Apple services and domestic sets stay direct", () => {
		const rules = resolveRouteRules("solo", new Set(["🇸🇬 新加坡节点"]));
		const directSets = [
			"apple-cn",
			"apple-update",
			"microsoft@cn",
			"win-update",
			"steam@cn",
			"category-ntp",
			"category-antivirus",
			"category-games@cn",
			"category-ecommerce@cn",
			"geolocation-cn",
			"apple",
			"icloud",
		];
		for (const tag of directSets) {
			const rule = rules.find((entry) => entry.rule_set === tag);
			expect(rule?.outbound, tag).toBe(GROUP_TAGS.DIRECT);
		}
		const tvplus = rules.find((entry) => entry.rule_set === "apple-tvplus");
		const apple = rules.find((entry) => entry.rule_set === "apple");
		expect(tvplus?.outbound).toBe(GROUP_TAGS.PROXY);
		expect(tvplus && apple && rules.indexOf(tvplus) < rules.indexOf(apple)).toBe(true);
	});

	test("an explicit mode is never overridden", async () => {
		const params = new URLSearchParams({ type: "mihomo", mode: "category" });
		params.set("proxies", "hysteria2://p@sg.example.com:18443#%5BSG%5D%20SG-Hy2");
		const res = await callWorker(`http://localhost/?${params.toString()}`);
		expect(await res.text()).toContain("🐟 漏网之鱼");
	});
});

describe("sing-box solo mode", () => {
	test("no scenario groups, no Self-Hosted hop, nodes directly selectable", async () => {
		const config = (await buildSingBoxConfig({
			secret: "s",
			subscriptions: [],
			customNodes: [SG, US],
			mode: "solo",
			rules: "category",
		})) as { outbounds: Array<Record<string, unknown>>; route: { final: string } };

		const tags = config.outbounds.map((outbound) => outbound.tag);
		expect(tags).toContain("🚀 节点选择");
		expect(tags).toContain("🇸🇬 新加坡节点");
		expect(tags).toContain("🇺🇸 美国节点");
		expect(tags).not.toContain(SELF_HOSTED_GROUP_TAG);
		expect(tags).not.toContain("🐟 漏网之鱼");
		expect(tags).not.toContain("📦 资源下载");
		expect(config.route.final).toBe("🚀 节点选择");
	});

	test("mixed sources keep the Self-Hosted selector", async () => {
		const config = (await buildSingBoxConfig({
			secret: "s",
			subscriptions: [
				{
					name: "Airport",
					url: "https://example.com/sub",
					nodes: [
						{ name: "HK-01", type: "trojan", server: "hk.example.com", port: 443, password: "p" },
					],
				},
			],
			customNodes: [SG],
			mode: "solo",
			rules: "category",
		})) as { outbounds: Array<Record<string, unknown>> };

		const tags = config.outbounds.map((outbound) => outbound.tag);
		expect(tags).toContain(SELF_HOSTED_GROUP_TAG);
	});
});

describe("generated configs never reference a missing outbound", () => {
	function missingMihomoRefs(yaml: string): string[] {
		const parsed = YAML.parse(yaml) as {
			proxies?: Array<{ name: string }>;
			"proxy-groups"?: Array<{ name: string; proxies?: string[]; use?: string[] }>;
			"proxy-providers"?: Record<string, unknown>;
		};
		const known = new Set<string>([
			"DIRECT",
			"REJECT",
			"GLOBAL",
			...(parsed.proxies ?? []).map((proxy) => proxy.name),
			...(parsed["proxy-groups"] ?? []).map((group) => group.name),
		]);
		const refs: string[] = [];
		for (const group of parsed["proxy-groups"] ?? []) {
			for (const proxy of group.proxies ?? []) {
				if (!known.has(proxy)) refs.push(`${group.name} → ${proxy}`);
			}
		}
		return refs;
	}

	test.each(["solo", "category", "granular"] as const)(
		"mihomo %s with self-hosted nodes only",
		(mode) => {
			expect(missingMihomoRefs(build({ nodes: [SG, US, JP], mode }))).toEqual([]);
		},
	);

	test("mihomo solo with a single node and no region match", () => {
		const orphan: LooseProxyNode = { ...SG, name: "Hysteria2-Only" } as LooseProxyNode;
		expect(missingMihomoRefs(build({ nodes: [orphan] }))).toEqual([]);
	});

	test("sing-box solo references only existing outbounds", async () => {
		const config = (await buildSingBoxConfig({
			secret: "s",
			subscriptions: [],
			customNodes: [SG, US],
			mode: "solo",
			rules: "category",
		})) as {
			outbounds: Array<{ tag: string; outbounds?: string[]; default?: string }>;
			route: { final: string; rules: Array<{ outbound?: string }> };
		};

		const tags = new Set(config.outbounds.map((outbound) => outbound.tag));
		const problems: string[] = [];
		for (const outbound of config.outbounds) {
			for (const ref of outbound.outbounds ?? []) {
				if (!tags.has(ref)) problems.push(`${outbound.tag} → ${ref}`);
			}
			if (outbound.default && !tags.has(outbound.default)) {
				problems.push(`${outbound.tag} default → ${outbound.default}`);
			}
		}
		if (!tags.has(config.route.final)) problems.push(`final → ${config.route.final}`);
		for (const rule of config.route.rules) {
			if (rule.outbound && !tags.has(rule.outbound)) problems.push(`rule → ${rule.outbound}`);
		}
		expect(problems).toEqual([]);
	});
});

describe("rule plan invariants", () => {
	test("no group definition is declared twice in either kernel", () => {
		for (const rulesMode of ["category", "granular"] as const) {
			const mihomoNames = getMihomoGroupDefinitions(rulesMode).map((entry) => entry.name);
			const singBoxTags = getSingBoxGroupDefinitions(rulesMode).map((entry) => entry.tag);
			expect(new Set(mihomoNames).size).toBe(mihomoNames.length);
			expect(new Set(singBoxTags).size).toBe(singBoxTags.length);
		}
	});

	test.each(["solo", "category", "granular"] as const)(
		"%s never routes a rule to its own fallback unless a later rule overrides it",
		(mode) => {
			const fallback = resolveFinalOutbound(mode, "mihomo");
			const rules = resolveRouteRules(mode);
			rules.forEach((rule, index) => {
				if (rule.action !== "route" || rule.outbound !== fallback) return;
				const overriddenLater = rules
					.slice(index + 1)
					.some(
						(later) =>
							later.action === "route" && Boolean(later.outbound) && later.outbound !== fallback,
					);
				expect(overriddenLater).toBe(true);
			});
		},
	);

	test("no duplicate (rule_set, outbound) pair survives resolution", () => {
		for (const rulesMode of ["solo", "category", "granular"] as const) {
			const rows = resolveRouteRules(rulesMode).flatMap((rule) => {
				const sets = rule.rule_set ? [rule.rule_set].flat() : [];
				return sets.map((set) => `${String(set)}|${rule.outbound ?? rule.action ?? ""}`);
			});
			expect(new Set(rows).size).toBe(rows.length);
		}
	});
});
