import type { ConfigMode } from "../../types";
import { applyGithubProxy } from "../gh-proxy";
import type { RouteRuleDefinition, RuleSetDefinition } from "../rules/types";
import {
	getReferencedRuleSetDefinitions,
	mapRouteRuleOutbounds,
	resolveFinalOutbound,
	resolveRouteRules,
} from "../rules-registry";

/**
 * Resolve the remote URL for a sing-box rule-set definition, applying the
 * optional ghProxy rewrite to github URLs.
 */
function buildRuleSetUrl(definition: RuleSetDefinition, ghProxy?: string | null): string {
	if (definition.url) return applyGithubProxy(definition.url, ghProxy);
	const remoteName = definition.remoteName || definition.tag;
	return applyGithubProxy(
		`https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/sing/geo/${definition.kind}/${remoteName}.srs`,
		ghProxy,
	);
}

interface BuildRouteOptions {
	mode: ConfigMode;
	ghProxy?: string | null;
	availableGroups?: ReadonlySet<string>;
}

export interface SingBoxRoute {
	rules: RouteRuleDefinition[];
	rule_set: Record<string, unknown>[];
	final: string;
	auto_detect_interface: boolean;
	default_domain_resolver: {
		server: string;
		strategy: string;
	};
	default_http_client?: string;
}

export function buildRoute({ mode, ghProxy, availableGroups }: BuildRouteOptions): SingBoxRoute {
	const activeRules = resolveRouteRules(mode, availableGroups);
	const filteredDefinitions = getReferencedRuleSetDefinitions(activeRules);

	const httpClient = ghProxy ? "direct-client" : "proxy-client";
	// sing-box 1.14 fans a `tag` array out over a `{tag}` URL template, so the
	// ~80 stock rule-sets collapse into one object per kind instead of 80.
	const templated = new Map<string, string[]>();
	const remoteRuleSets: Record<string, unknown>[] = [];

	for (const definition of filteredDefinitions) {
		const remoteName = definition.remoteName ?? definition.tag;
		if (definition.url || remoteName !== definition.tag) {
			remoteRuleSets.push({
				type: "remote",
				tag: definition.tag,
				format: definition.format || "binary",
				url: buildRuleSetUrl(definition, ghProxy),
				http_client: httpClient,
			});
			continue;
		}
		const tags = templated.get(definition.kind) ?? [];
		tags.push(definition.tag);
		templated.set(definition.kind, tags);
	}

	for (const [kind, tags] of templated) {
		remoteRuleSets.unshift({
			type: "remote",
			tag: tags,
			format: "binary",
			url: applyGithubProxy(
				`https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/sing/geo/${kind}/{tag}.srs`,
				ghProxy,
			),
			http_client: httpClient,
		});
	}

	const activeRulesMapped = mapRouteRuleOutbounds(activeRules, "sing-box");

	const finalRoute = resolveFinalOutbound(mode, "sing-box");
	return {
		rules: activeRulesMapped,
		rule_set: remoteRuleSets,
		final: finalRoute,
		auto_detect_interface: true,
		default_domain_resolver: {
			server: "local-dns",
			strategy: "ipv4_only",
		},
		default_http_client: ghProxy ? "direct-client" : "proxy-client",
	};
}
