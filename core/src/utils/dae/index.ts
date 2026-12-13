import { buildProxyUri } from "../proxy-builder";
import type { LooseProxyNode } from "../proxy-node";
import { sanitizeExternalNodes } from "../proxy-node";
import { buildRegionIndex } from "../region-index";
import { resolveRouteRules } from "../rules-registry";
import { RULE_SET_DEFINITIONS } from "../rules/rule-sets";
import type { RouteRuleDefinition } from "../rules/types";
import { GROUP_TAGS, REGION_GROUPS } from "../shared-constants";
import { DAE_PROTOCOLS, HONK_PROTOCOLS } from "./protocols";

export type DaeFlavor = "dae" | "honk";

export interface DaeRenderOptions {
	flavor: DaeFlavor;
	mode: "solo" | "category";
	nodes: LooseProxyNode[];
	/** honk only: URL that serves the mihomo YAML this config subscribes to. */
	subscriptionUrl?: string;
}

const FLAVOR_PROTOCOLS: Record<DaeFlavor, ReadonlySet<string>> = {
	dae: DAE_PROTOCOLS,
	honk: HONK_PROTOCOLS,
};

/** ASCII identifiers: dae's DSL has no reliable quoting for tags or group names. */
const GROUP_SLUGS: Record<string, string> = {
	[GROUP_TAGS.PROXY]: "proxy",
	[GROUP_TAGS.FINAL]: "final",
	[GROUP_TAGS.AD_BLOCK]: "ads",
	[GROUP_TAGS.CN_SERVICES]: "cn",
	[GROUP_TAGS.PRIVATE_NET]: "private",
	[GROUP_TAGS.NTP_SERVICES]: "ntp",
	[GROUP_TAGS.BT_PT]: "bt",
	[GROUP_TAGS.AI_SERVICES]: "ai",
	[GROUP_TAGS.YOUTUBE]: "youtube",
	[GROUP_TAGS.GOOGLE]: "google",
	[GROUP_TAGS.TELEGRAM]: "telegram",
	[GROUP_TAGS.DEV_TOOLS]: "dev",
	[GROUP_TAGS.MICROSOFT]: "microsoft",
	[GROUP_TAGS.APPLE]: "apple",
	[GROUP_TAGS.APPLE_VIDEO]: "apple_video",
	[GROUP_TAGS.SOCIAL_MEDIA]: "social",
	[GROUP_TAGS.STREAMING]: "streaming",
	[GROUP_TAGS.EMBY]: "emby",
	[GROUP_TAGS.GAMING]: "games",
	[GROUP_TAGS.GAME_DOWNLOAD]: "game_download",
	[GROUP_TAGS.EDUCATION]: "education",
	[GROUP_TAGS.PRODUCTIVITY]: "productivity",
	[GROUP_TAGS.FINANCE]: "finance",
	[GROUP_TAGS.NEWS]: "news",
	[GROUP_TAGS.ADULT]: "adult",
	[GROUP_TAGS.CLOUD]: "cloud",
	[GROUP_TAGS.NON_CN]: "non_cn",
	[GROUP_TAGS.SHOPPING]: "shopping",
	[GROUP_TAGS.SPEEDTEST]: "speedtest",
	[GROUP_TAGS.JP_SERVICES]: "jp",
	[GROUP_TAGS.TW_SERVICES]: "tw",
	[GROUP_TAGS.HK_SERVICES]: "hk",
	[GROUP_TAGS.UK_SERVICES]: "uk",
};
const REGION_SLUGS: Record<string, string> = Object.fromEntries(
	REGION_GROUPS.map((region) => [region.tag, region.code.toLowerCase()]),
);

/**
 * Groups dae cannot express as selectors: its group members are always nodes, so
 * "direct-first" groups (CN/private/NTP/BT) would silently proxy domestic traffic
 * through node #0, and the ad group must reject rather than select.
 */
const FORCED_OUTBOUND: Record<string, string> = {
	[GROUP_TAGS.CN_SERVICES]: "direct",
	[GROUP_TAGS.PRIVATE_NET]: "direct",
	[GROUP_TAGS.NTP_SERVICES]: "direct",
	[GROUP_TAGS.BT_PT]: "direct",
	[GROUP_TAGS.AD_BLOCK]: "block",
};

const DEFINITIONS_BY_TAG = new Map(RULE_SET_DEFINITIONS.map((d) => [d.tag, d]));

/**
 * dae bundles its own geosite/geoip dat (v2fly, 2026-11 build), which is narrower
 * than the MetaCubeX sets the rule providers use: no attribute tags (`…@cn`) and
 * geoip holds country codes only. Emitting an unknown code aborts startup, so
 * unexpressible sets are dropped instead.
 */
const DAE_UNSUPPORTED_SITE = new Set(["apple-cn", "win-update"]);

function daeCode(definition: { tag: string; kind: string; remoteName?: string }): string | null {
	const code = (definition.remoteName ?? definition.tag).toLowerCase();
	if (definition.kind === "geoip")
		return /^[a-z]{2}$/.test(code) || code === "private" ? code : null;
	return code.includes("@") || DAE_UNSUPPORTED_SITE.has(code) ? null : code;
}

function quote(value: string): string {
	return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function groupSlug(name: string, fallbackIndex: number): string {
	return GROUP_SLUGS[name] ?? REGION_SLUGS[name] ?? `g${fallbackIndex}`;
}

/** `rule_set` tag → dae predicate, or null when dae has no equivalent. */
function ruleSetPredicate(tag: string): string | null {
	const definition = DEFINITIONS_BY_TAG.get(tag);
	// Custom-URL sets (emby, adblockfilters) are not in dae's geosite dat.
	if (!definition || definition.url) return null;
	const code = daeCode(definition);
	if (!code) return null;
	return definition.kind === "geoip" ? `dip(geoip:${code})` : `domain(geosite:${code})`;
}

function predicateFor(rule: RouteRuleDefinition): string | null {
	if (rule.rule_set) {
		const tags = Array.isArray(rule.rule_set) ? rule.rule_set : [rule.rule_set];
		const predicates = tags.map(ruleSetPredicate);
		if (predicates.some((p) => p === null)) return null;
		const joined = predicates.map((p) => p as string).join(" && ");
		return rule.invert ? `!(${joined})` : joined;
	}
	if (rule.domain_suffix?.length) {
		const value = `domain(suffix: ${rule.domain_suffix.map(quote).join(", ")})`;
		return rule.invert ? `!${value}` : value;
	}
	if (rule.ip_cidr?.length) {
		const value = `dip(${rule.ip_cidr.map(quote).join(", ")})`;
		return rule.invert ? `!${value}` : value;
	}
	return null;
}

interface Translation {
	lines: string[];
	groups: Set<string>;
	dropped: number;
}

function translateRules(mode: "solo" | "category", available: ReadonlySet<string>): Translation {
	const lines: string[] = [];
	const seen = new Set<string>();
	const groups = new Set<string>();
	let dropped = 0;

	for (const rule of resolveRouteRules(mode, available)) {
		// sniff / hijack-dns / logical combinations have no dae predicate.
		if (rule.action === "sniff" || rule.action === "hijack-dns" || rule.type === "logical") {
			dropped += 1;
			continue;
		}
		const predicate = predicateFor(rule);
		if (!predicate) {
			dropped += 1;
			continue;
		}
		const chosen = rule.outbound ?? "";
		const outbound =
			rule.action === "reject" || FORCED_OUTBOUND[chosen]
				? (FORCED_OUTBOUND[chosen] ?? "block")
				: chosen === GROUP_TAGS.DIRECT
					? "direct"
					: chosen;
		if (!outbound) {
			dropped += 1;
			continue;
		}
		if (outbound !== "direct" && outbound !== "block") groups.add(outbound);
		const line = `${predicate} -> ${outbound}`;
		if (seen.has(line)) {
			dropped += 1;
			continue;
		}
		seen.add(line);
		lines.push(line);
	}

	return { lines, groups, dropped };
}

export function renderDaeConfig({
	flavor,
	mode,
	nodes,
	subscriptionUrl,
}: DaeRenderOptions): string {
	const allowed = FLAVOR_PROTOCOLS[flavor];
	const clean = sanitizeExternalNodes(nodes);
	const usable = clean.filter((node) => allowed.has(node.type));

	const regionIndex = buildRegionIndex(usable.map((node) => node.name));
	const availableRegions = new Set(
		REGION_GROUPS.filter((region) => (regionIndex.get(region.tag)?.length ?? 0) > 0).map(
			(region) => region.tag,
		),
	);

	const { lines, groups, dropped } = translateRules(mode, availableRegions);
	const finalName = mode === "category" ? GROUP_TAGS.FINAL : GROUP_TAGS.PROXY;
	const groupNames = [...new Set([...groups, finalName])];

	// Stable ASCII slugs shared by the rule lines and the group blocks.
	const slugs = new Map<string, string>();
	groupNames.forEach((name, index) => {
		const base = groupSlug(name, index);
		let slug = base;
		let suffix = 2;
		while ([...slugs.values()].includes(slug)) slug = `${base}_${suffix++}`;
		slugs.set(name, slug);
	});

	// Node names → stable tags (provider names carry emoji, spaces and brackets).
	const tagByName = new Map(usable.map((node, index) => [node.name, `n${index}`]));
	const allTags = [...tagByName.values()];
	const tagsFor = (names: string[]): string[] =>
		names.flatMap((name) => (tagByName.has(name) ? [tagByName.get(name) as string] : []));

	const groupBlocks = groupNames.map((name) => {
		// honk pulls nodes from the subscription, so groups select by subscription tag;
		// dae inlines nodes and can list exact members per group.
		const filter =
			flavor === "honk"
				? "subtag(edge)"
				: `name(${(() => {
						const members = regionIndex.has(name) ? tagsFor(regionIndex.get(name) ?? []) : allTags;
						return (members.length > 0 ? members : allTags).join(", ");
					})()})`;
		return `  ${slugs.get(name)} {\n    filter: ${filter}\n    policy: select(0)\n  }`;
	});

	const ruleLines = lines.map((line) => {
		const [predicate, outbound] = line.split(" -> ");
		return `  ${predicate} -> ${slugs.get(outbound as string) ?? outbound}`;
	});

	const skippedTypes = [
		...new Set(clean.filter((node) => !allowed.has(node.type)).map((n) => n.type)),
	];
	const header = [
		`# Edge Engine → ${flavor} (mode: ${mode})`,
		skippedTypes.length > 0 ? `# skipped protocols: ${skippedTypes.join(" ")}` : "",
		dropped > 0 ? `# dropped rules (no ${flavor} equivalent): ${dropped}` : "",
	].filter(Boolean);

	const nodeBlock =
		flavor === "dae"
			? `node {\n${usable
					.map((node, index) => {
						const uri = buildProxyUri(node)[0];
						return uri ? `  n${index}: ${quote(uri)}  # ${node.name}` : "";
					})
					.filter(Boolean)
					.join("\n")}\n}\n`
			: `subscription {\n  edge: ${quote(subscriptionUrl ?? "")} {\n    ua: 'mihomo clash.meta'\n    # The download must not depend on the nodes it provides.\n    route: direct\n  }\n}\n`;

	return [
		header.join("\n"),
		"global {\n  wan_interface: auto\n  log_level: info\n  dial_mode: domain\n}\n",
		nodeBlock,
		`group {\n${groupBlocks.join("\n")}\n}\n`,
		`dns {
  upstream {
    alidns: 'udp://223.5.5.5:53'
    googledns: 'tcp+udp://8.8.8.8:53'
  }
  routing {
    request {
      qname(geosite:cn) -> alidns
      fallback: googledns
    }
    response {
      upstream(googledns) -> accept
      ip(geoip:private) && !qname(geosite:cn) -> googledns
      fallback: accept
    }
  }
}
`,
		`routing {\n  dip(geoip:private) -> direct\n${ruleLines.join("\n")}\n  fallback: ${slugs.get(finalName)}\n}\n`,
	].join("\n");
}
