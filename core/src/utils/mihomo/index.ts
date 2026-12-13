import YAML from "yaml";
import { configMihomoFooter } from "../../../templates/mihomo/footer";
import { configMihomoHeader } from "../../../templates/mihomo/header";
import { configStashFooter } from "../../../templates/stash/footer";
import { configStashHeader } from "../../../templates/stash/header";
import { buildRegionIndex } from "../region-index";
import {
	getReferencedRuleSetDefinitions,
	resolveFinalOutbound,
	resolveRouteRules,
	routeTailscaleTraffic,
} from "../rules-registry";
import { HEALTH_CHECK_URL, REGION_GROUPS } from "../shared-constants";
import { COMMON_PROXY_FILTER, formatYamlList, renderMihomoGroups } from "./group-builder";
import { renderMihomoRuleProviders, renderMihomoRules } from "./rules-builder";
import { toStashOutbound } from "./stash-outbounds";
import type { BuildMihomoOptions } from "./types";

export function buildMihomoConfig(options: BuildMihomoOptions): string {
	const {
		secret,
		subscriptions,
		customProxies,
		customProxyNodes,
		customProxyNames,
		ghProxy,
		isStash,
		mode,
	} = options;

	// Extract Tailscale proxy names early
	const tailscaleProxyNames = customProxyNodes
		.filter((proxy) => proxy.type === "tailscale")
		.map((proxy) => proxy.name);

	// Filter custom proxy names to exclude Tailscale nodes
	const tailscaleProxyNameSet = new Set(tailscaleProxyNames);
	const filteredCustomProxyNames = customProxyNames.filter(
		(name) => !tailscaleProxyNameSet.has(name),
	);

	// Build proxy-providers and subscription-specific groups
	const userAgent = "mihomo clash.meta";
	const isSingleSub = subscriptions.length === 1;

	const providerNames = subscriptions.map((sub) => sub.name);
	const autoGroupNames = isSingleSub ? [] : subscriptions.map((sub) => `⚡ ${sub.name} 自动选择`);

	// Only regions that can actually be filled are emitted, so every region
	// group (and every rule pointing at one) resolves to at least one node.
	const regionMembers = buildRegionIndex(filteredCustomProxyNames);
	const hasProviders = subscriptions.length > 0;
	const availableRegionTags = new Set<string>(
		REGION_GROUPS.filter(
			(region) => hasProviders || (regionMembers.get(region.tag)?.length ?? 0) > 0,
		).map((region) => region.tag),
	);

	const proxyProvidersSection =
		subscriptions.length === 0
			? "proxy-providers:\n"
			: "proxy-providers:\n" +
				subscriptions
					.map((sub) => {
						const safeName = sub.name.replace(/[^a-z0-9]/gi, "_").toLowerCase();
						const health = isStash
							? `    benchmark-url: "${HEALTH_CHECK_URL}"
    benchmark-timeout: 5000`
							: `    type: http
    interval: 3600
    health-check:
      enable: true
      url: "${HEALTH_CHECK_URL}"
      interval: 300
      lazy: true`;
						const header = isStash
							? `    headers:
      User-Agent: "${userAgent}"`
							: `    header:
      User-Agent:
        - "${userAgent}"`;
						return `  ${sub.name}:
    url: "${sub.url}"
    path: ./providers/${safeName}.yaml
${health}
${header}`;
					})
					.join("\n") +
				"\n";

	const subGroupsSection = isSingleSub
		? ""
		: `${subscriptions
				.map((sub) => {
					const autoGroupName = `⚡ ${sub.name} 自动选择`;
					return `  - name: ${sub.name}
    type: select
    use: ${formatYamlList([sub.name])}
    filter: "${COMMON_PROXY_FILTER}"
  - name: ${autoGroupName}
    type: url-test
    use: ${formatYamlList([sub.name])}
    url: ${HEALTH_CHECK_URL}
    interval: 300
    lazy: false
    filter: "${COMMON_PROXY_FILTER}"`;
				})
				.join("\n")}\n`;

	const selfHostedGroup = filteredCustomProxyNames.length > 0 && hasProviders;
	const tailscaleGroup = tailscaleProxyNames.length > 0;

	const tplHeader = (isStash ? configStashHeader : configMihomoHeader).replace(
		/{{SECRET}}/g,
		secret,
	);

	const activeRules = resolveRouteRules(mode, availableRegionTags);
	const activeDefinitions = getReferencedRuleSetDefinitions(activeRules);

	const tailscaleDnsPolicy =
		tailscaleProxyNames.length > 0 ? '    "+.ts.net": "100.100.100.100"\n' : "";
	const tplFooter = (isStash ? configStashFooter : configMihomoFooter).replace(
		/{{TAILSCALE_NAMESERVER_POLICY}}/g,
		tailscaleDnsPolicy,
	);
	const tplRuleProviders = renderMihomoRuleProviders(activeDefinitions, ghProxy, isStash);

	// 1. Prepare airport and self-hosted groups
	let airportAndSelfHostedYaml = "";

	// Add Self-Hosted group first in this sub-section. It only exists when the
	// nodes come from more than one source: with self-hosted nodes as the only
	// source the group is a pointless hop, so they sit directly in the selector.
	if (selfHostedGroup) {
		airportAndSelfHostedYaml += `  - name: Self-Hosted\n    type: select\n    proxies: ${formatYamlList(filteredCustomProxyNames)}\n`;
	}

	// Add Tailscale group next in this sub-section
	if (tailscaleProxyNames.length > 0) {
		airportAndSelfHostedYaml += `  - name: Tailscale\n    type: select\n    proxies: ${formatYamlList(tailscaleProxyNames)}\n`;
	}

	// Add subscription groups
	if (!isSingleSub) {
		airportAndSelfHostedYaml += subGroupsSection;
	}

	// 2. Generate all groups in the requested order
	const proxyGroupsSection = renderMihomoGroups(
		{
			mode,
			providerNames,
			autoGroupNames,
			selfHostedNames: filteredCustomProxyNames,
			regionMembers,
			tailscaleGroup: tailscaleGroup ? "Tailscale" : undefined,
			isStash,
			isSingleSub,
		},
		airportAndSelfHostedYaml,
	);

	const rules =
		tailscaleProxyNames.length > 0
			? routeTailscaleTraffic(activeRules, tailscaleProxyNames[0] as string, true)
			: activeRules;

	const finalMatch = resolveFinalOutbound(mode, "mihomo");
	const tplRules = renderMihomoRules(rules, activeDefinitions, finalMatch);

	let finalCustomProxies = customProxies;
	if (isStash && customProxyNodes.length > 0) {
		const filtered = customProxyNodes
			.map(toStashOutbound)
			.filter((p): p is Record<string, unknown> => p !== null);
		finalCustomProxies =
			filtered.length > 0
				? "proxies:\n" +
					YAML.stringify(filtered)
						.split("\n")
						.map((line) => (line ? `  ${line}` : line))
						.join("\n")
				: "";
	}

	const finalYaml = [
		tplHeader,
		subscriptions.length > 0 ? proxyProvidersSection : "",
		finalCustomProxies ? `${finalCustomProxies}\n` : "",
		proxyGroupsSection,
		tplFooter,
		tplRuleProviders,
		tplRules,
	].join("\n");

	return finalYaml;
}
