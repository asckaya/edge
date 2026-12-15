import { describe, expect, test } from "vitest";
import { GROUP_TAGS, REGION_GROUPS } from "../../core/src/utils/shared-constants";
import {
	collectReferencedRuleSets,
	getReferencedRuleSetDefinitions,
	mapRouteRuleOutbounds,
	resolveFinalOutbound,
	resolveOutboundTag,
	resolveRouteRules,
	routeTailscaleTraffic,
} from "../../core/src/utils/rules-registry";
import { ROUTE_RULES_CATEGORY } from "../../core/src/utils/rules/route-rules";
import { RULE_SET_DEFINITIONS } from "../../core/src/utils/rules/rule-sets";

const ALL_REGIONS = new Set<string>(REGION_GROUPS.map((region) => region.tag));

describe("resolveOutboundTag", () => {
	test("mihomo passes canonical names through", () => {
		expect(resolveOutboundTag(GROUP_TAGS.DIRECT, "mihomo")).toBe(GROUP_TAGS.DIRECT);
		expect(resolveOutboundTag(GROUP_TAGS.REJECT, "mihomo")).toBe(GROUP_TAGS.REJECT);
	});

	test("sing-box maps DIRECT/REJECT only", () => {
		expect(resolveOutboundTag(GROUP_TAGS.DIRECT, "sing-box")).toBe("direct");
		expect(resolveOutboundTag(GROUP_TAGS.REJECT, "sing-box")).toBe("block");
		expect(resolveOutboundTag(GROUP_TAGS.AI_SERVICES, "sing-box")).toBe(GROUP_TAGS.AI_SERVICES);
	});
});

describe("resolveFinalOutbound", () => {
	test.each([
		["solo", "mihomo", GROUP_TAGS.PROXY],
		["solo", "sing-box", GROUP_TAGS.PROXY],
		["category", "mihomo", GROUP_TAGS.FINAL],
		["category", "sing-box", GROUP_TAGS.PROXY],
		["granular", "mihomo", GROUP_TAGS.FINAL],
		["granular", "sing-box", GROUP_TAGS.PROXY],
	] as const)("%s on %s → %s", (mode, kernel, expected) => {
		expect(resolveFinalOutbound(mode, kernel)).toBe(expected);
	});
});

describe("resolveRouteRules", () => {
	test("rule volume follows the mode", () => {
		const solo = resolveRouteRules("solo", ALL_REGIONS).length;
		const category = resolveRouteRules("category", ALL_REGIONS).length;
		const granular = resolveRouteRules("granular", ALL_REGIONS).length;
		expect(solo).toBeLessThan(category);
		expect(category).toBeLessThanOrEqual(ROUTE_RULES_CATEGORY.length);
		expect(granular).toBeGreaterThan(category);
	});

	test("drops rules whose region group was pruned", () => {
		const rules = resolveRouteRules("solo", new Set(["🇯🇵 日本节点"]));
		expect(rules.some((rule) => rule.rule_set === "dmm")).toBe(true);
		expect(rules.some((rule) => rule.rule_set === "bahamut")).toBe(false);
	});

	test("drops rules that only restate the final outbound unless a later rule overrides them", () => {
		for (const mode of ["solo", "category", "granular"] as const) {
			const fallback = resolveFinalOutbound(mode, "mihomo");
			const rules = resolveRouteRules(mode, ALL_REGIONS);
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
		}
	});

	test("collapses duplicate matcher+outbound pairs", () => {
		const keys = resolveRouteRules("granular", ALL_REGIONS).flatMap((rule) =>
			(rule.rule_set ? [rule.rule_set].flat() : []).map((set) => `${set}|${rule.outbound}`),
		);
		expect(new Set(keys).size).toBe(keys.length);
	});

	test("solo carries no scenario rules", () => {
		const outbounds = new Set(resolveRouteRules("solo", ALL_REGIONS).map((rule) => rule.outbound));
		expect(outbounds.has(GROUP_TAGS.AI_SERVICES)).toBe(false);
		expect(outbounds.has(GROUP_TAGS.STREAMING)).toBe(false);
	});
});

describe("mapRouteRuleOutbounds", () => {
	test("mihomo is a no-op", () => {
		const rules = resolveRouteRules("category", ALL_REGIONS);
		expect(mapRouteRuleOutbounds(rules, "mihomo")).toBe(rules);
	});

	test("sing-box maps nested rules too", () => {
		const rules = [
			{
				type: "logical" as const,
				mode: "and" as const,
				rules: [
					{ rule_set: "cn-ip", invert: true },
					{ action: "route" as const, outbound: GROUP_TAGS.DIRECT },
				],
			},
		];
		const mapped = mapRouteRuleOutbounds(rules, "sing-box");
		expect(mapped[0]?.rules?.[1]?.outbound).toBe("direct");
	});
});

describe("rule sets", () => {
	test("only referenced definitions are emitted", () => {
		const rules = resolveRouteRules("category", ALL_REGIONS);
		const referenced = collectReferencedRuleSets(rules);
		const definitions = getReferencedRuleSetDefinitions(rules);
		expect(definitions.length).toBe(referenced.size);
		expect(definitions.length).toBeLessThan(RULE_SET_DEFINITIONS.length);
	});

	test("solo references fewer sets than granular", () => {
		expect(
			getReferencedRuleSetDefinitions(resolveRouteRules("solo", ALL_REGIONS)).length,
		).toBeLessThan(
			getReferencedRuleSetDefinitions(resolveRouteRules("granular", ALL_REGIONS)).length,
		);
	});
});

describe("routeTailscaleTraffic", () => {
	test("prepends tailnet CIDRs and routes ts.net", () => {
		const rules = routeTailscaleTraffic(
			resolveRouteRules("category", ALL_REGIONS),
			"tailscale",
			true,
		);
		expect(rules[0]?.ip_cidr).toEqual(["100.64.0.0/10", "fd7a:115c:a1e0::/48"]);
		expect(rules[0]?.outbound).toBe("tailscale");
		expect(rules[0]?.no_resolve).toBe(true);
		expect(rules.some((rule) => rule.domain_suffix?.includes("ts.net"))).toBe(true);
	});
});
