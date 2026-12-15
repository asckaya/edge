import type { ConfigMode } from "../../types";
import { GROUP_TAGS, REGION_GROUPS } from "../shared-constants";
import { ROUTE_RULES_CATEGORY, ROUTE_RULES_GRANULAR, ROUTE_RULES_SOLO } from "./route-rules";
import { RULE_SET_DEFINITIONS } from "./rule-sets";
import type { RouteRuleDefinition, RuleSetDefinition } from "./types";

/** Outbound tag naming: mihomo/stash use canonical names, sing-box uses its own. */
export type RouteKernel = "mihomo" | "sing-box";

const SINGBOX_TAG_MAP: Record<string, string> = {
	[GROUP_TAGS.DIRECT]: "direct",
	[GROUP_TAGS.REJECT]: "block",
};

const REGION_NODE_TAGS = new Set<string>(REGION_GROUPS.map((region) => region.tag));

const ROUTE_RULES_BY_MODE: Record<ConfigMode, RouteRuleDefinition[]> = {
	solo: ROUTE_RULES_SOLO,
	category: ROUTE_RULES_CATEGORY,
	granular: ROUTE_RULES_GRANULAR,
};

export function resolveOutboundTag(outbound: string, kernel: RouteKernel): string {
	return kernel === "sing-box" ? (SINGBOX_TAG_MAP[outbound] ?? outbound) : outbound;
}

/**
 * `solo` has no unmatched-traffic group, so its fallback is the proxy selector;
 * the other modes end at the catch-all group (mihomo) or the selector (sing-box).
 */
export function resolveFinalOutbound(mode: ConfigMode, kernel: RouteKernel): string {
	if (mode !== "solo" && kernel === "mihomo") return GROUP_TAGS.FINAL;
	return resolveOutboundTag(GROUP_TAGS.PROXY, kernel);
}

export function mapRouteRuleOutbounds(
	rules: RouteRuleDefinition[],
	kernel: RouteKernel,
): RouteRuleDefinition[] {
	if (kernel === "mihomo") return rules;
	const visit = (rule: RouteRuleDefinition): RouteRuleDefinition => {
		const mapped = { ...rule };
		if (mapped.action === "route" && mapped.outbound) {
			mapped.outbound = resolveOutboundTag(mapped.outbound, kernel);
		}
		if (mapped.rules) mapped.rules = mapped.rules.map((r) => visit(r as RouteRuleDefinition));
		return mapped;
	};
	return rules.map(visit);
}

function ruleKey(rule: RouteRuleDefinition): string {
	const sets = Array.isArray(rule.rule_set) ? rule.rule_set.join(",") : (rule.rule_set ?? "");
	return `${rule.outbound}|${sets}|${(rule.domain_suffix ?? []).join(",")}|${(
		rule.ip_cidr ?? []
	).join(",")}`;
}

/** The mode's rule plan minus dead region rules, `MATCH` restatements and duplicates. */
export function resolveRouteRules(
	mode: ConfigMode,
	availableGroups?: ReadonlySet<string>,
): RouteRuleDefinition[] {
	const fallback = resolveFinalOutbound(mode, "mihomo");
	const seen = new Set<string>();
	const rules = ROUTE_RULES_BY_MODE[mode];

	return rules.filter((rule, index) => {
		if (rule.action !== "route" || !rule.outbound) return true;
		if (availableGroups && REGION_NODE_TAGS.has(rule.outbound)) {
			if (!availableGroups.has(rule.outbound)) return false;
		}
		if (rule.outbound === fallback) {
			// A rule to the fallback is only redundant when no later rule can
			// carve traffic out of a broader match (e.g. apple-tvplus before apple).
			const overriddenLater = rules
				.slice(index + 1)
				.some(
					(later) =>
						later.action === "route" && Boolean(later.outbound) && later.outbound !== fallback,
				);
			if (!overriddenLater) return false;
		}
		const key = ruleKey(rule);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

export function collectReferencedRuleSets(rules: RouteRuleDefinition[]): Set<string> {
	const referenced = new Set<string>();
	const visit = (rule: RouteRuleDefinition): void => {
		if (typeof rule.rule_set === "string") referenced.add(rule.rule_set);
		else if (Array.isArray(rule.rule_set)) for (const tag of rule.rule_set) referenced.add(tag);
		if (rule.rules) for (const nested of rule.rules) visit(nested as RouteRuleDefinition);
	};
	for (const rule of rules) visit(rule);
	return referenced;
}

export function getReferencedRuleSetDefinitions(rules: RouteRuleDefinition[]): RuleSetDefinition[] {
	const cached = REFERENCED_RULE_SETS_BY_RULES.get(rules);
	if (cached) return cached;

	const referenced = collectReferencedRuleSets(rules);
	const result = RULE_SET_DEFINITIONS.filter((definition) => referenced.has(definition.tag));
	REFERENCED_RULE_SETS_BY_RULES.set(rules, result);
	return result;
}

const REFERENCED_RULE_SETS_BY_RULES = new WeakMap<RouteRuleDefinition[], RuleSetDefinition[]>();

export function routeTailscaleTraffic(
	rules: RouteRuleDefinition[],
	outbound: string,
	noResolve = false,
): RouteRuleDefinition[] {
	let hasTsNet = false;
	const rewritten = rules.flatMap((rule) => {
		if (!rule.domain_suffix?.includes("ts.net")) return [rule];

		hasTsNet = true;
		const otherSuffixes = rule.domain_suffix.filter((suffix) => suffix !== "ts.net");
		const result: RouteRuleDefinition[] = [];
		if (otherSuffixes.length > 0) result.push({ ...rule, domain_suffix: otherSuffixes });
		result.push({ ...rule, domain_suffix: ["ts.net"], action: "route", outbound });
		return result;
	});

	if (!hasTsNet) {
		rewritten.unshift({ domain_suffix: ["ts.net"], action: "route", outbound });
	}

	return [
		{
			ip_cidr: ["100.64.0.0/10", "fd7a:115c:a1e0::/48"],
			action: "route",
			outbound,
			...(noResolve ? { no_resolve: true } : {}),
		},
		...rewritten,
	];
}
