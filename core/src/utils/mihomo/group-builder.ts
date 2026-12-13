import type { ConfigMode } from "../../types";
import { getGroupIcon } from "../group-icons";
import {
	GROUP_TAGS,
	HEALTH_CHECK_URL,
	REGION_GROUPS,
	SELF_HOSTED_GROUP_TAG,
} from "../shared-constants";
import { getMihomoGroupDefinitions } from "./definitions";
import type { MihomoGroupLayout } from "./types";

export interface GroupOptions {
	mode: ConfigMode;
	providerNames: string[];
	autoGroupNames: string[];
	/** Self-hosted node names (Tailscale nodes are excluded and get their own group). */
	selfHostedNames: string[];
	/** Region node-group tag → self-hosted node names in that region. */
	regionMembers: ReadonlyMap<string, string[]>;
	tailscaleGroup?: string;
	isStash?: boolean;
	isSingleSub?: boolean;
}

// Applied at runtime to provider nodes: a superset of sing-box's INFORMATIONAL_NAME_REGEX,
// because a false positive here only hides one node of a large provider.
export const COMMON_PROXY_FILTER =
	"^(?!.*(DIRECT|直接连接|群|邀请|返利|循环|官网|客服|网站|网址|获取|订阅|流量|到期|机场|下次|版本|官址|备用|过期|已用|联系|邮箱|工单|贩卖|通知|倒卖|防止|国内|地址|频道|无法|说明|使用|提示|特别|访问|支持|教程|关注|更新|作者|加入|USE|USED|TOTAL|EXPIRE|EMAIL|Panel|Channel|Author|Traffic|GB|Expire)).*$";

// Flow sequences must be quoted: node names may contain `[`, `,` or `:`, which
// start a YAML flow collection and break the whole config when left bare.
export function formatYamlList(items: Array<string | undefined>): string {
	return `[${items
		.filter((item): item is string => Boolean(item))
		.map((item) => JSON.stringify(item))
		.join(", ")}]`;
}

/** Region-first layouts and the node group they place at the head of the list. */
const REGION_FIRST_TAGS = {
	"jp-first": "🇯🇵 日本节点",
	"tw-first": "🇹🇼 台湾节点",
	"hk-first": "🇭🇰 香港节点",
	"gb-first": "🇬🇧 英国节点",
	"us-first": "🇺🇸 美国节点",
} as const;

interface MihomoGroup {
	name: string;
	type: string;
	icon?: string;
	proxies?: string;
	use?: string;
	url?: string;
	interval?: number;
	tolerance?: number;
	filter?: string;
	"include-all-proxies"?: boolean;
}

function convertGroupsToYaml(groups: MihomoGroup[]): string {
	return `${groups
		.map((g) => {
			const icon = g.icon ?? getGroupIcon(g.name);
			const parts = [
				`  - name: ${g.name}`,
				`    type: ${g.type}`,
				icon ? `    icon: "${icon}"` : "",
				g.proxies ? `    proxies: ${g.proxies}` : "",
				g.use ? `    use: ${g.use}` : "",
				g.url ? `    url: ${g.url}` : "",
				g.interval ? `    interval: ${g.interval}` : "",
				g.tolerance ? `    tolerance: ${g.tolerance}` : "",
				g.filter ? `    filter: "${g.filter}"` : "",
				g["include-all-proxies"] ? "    include-all: true" : "",
			];
			return parts.filter(Boolean).join("\n");
		})
		.join("\n")}\n`;
}

// Build the `proxies` YAML-list string + flags for a scenario group based on
// its `MihomoGroupLayout`. Returns { proxies, use, filter } where `use`/`filter`
// are empty strings when the layout suppresses provider filtering.
function buildMihomoGroupOutbounds(
	layout: MihomoGroupLayout,
	scenarioProxies: string,
	options: GroupOptions,
	providerUse: string,
	commonProxyChoices: Array<string | undefined>,
	regionTags: ReadonlySet<string>,
): { proxies: string; use: string; filter: string } {
	const hasProviders = providerUse !== "";
	const { autoGroupNames } = options;
	const providerSpec = hasProviders
		? { use: providerUse, filter: COMMON_PROXY_FILTER }
		: { use: "", filter: "" };

	switch (layout) {
		case "block-first":
			return {
				proxies: formatYamlList([
					GROUP_TAGS.REJECT,
					GROUP_TAGS.DIRECT,
					GROUP_TAGS.PROXY,
					...autoGroupNames,
				]),
				use: "",
				filter: "",
			};
		case "direct-first":
			return {
				proxies: formatYamlList([
					GROUP_TAGS.DIRECT,
					GROUP_TAGS.REJECT,
					GROUP_TAGS.PROXY,
					...autoGroupNames,
				]),
				...providerSpec,
			};
		case "direct-proxy":
			return {
				proxies: formatYamlList([GROUP_TAGS.DIRECT, GROUP_TAGS.PROXY]),
				use: "",
				filter: "",
			};
		case "direct-proxy-rej":
			return {
				proxies: formatYamlList([
					GROUP_TAGS.DIRECT,
					GROUP_TAGS.PROXY,
					GROUP_TAGS.REJECT,
					...autoGroupNames,
				]),
				...providerSpec,
			};
		case "proxy-direct":
			return {
				proxies: formatYamlList([GROUP_TAGS.PROXY, GROUP_TAGS.DIRECT, ...autoGroupNames]),
				...providerSpec,
			};
		case "jp-first":
		case "tw-first":
		case "hk-first":
		case "gb-first":
		case "us-first": {
			const regionTag = REGION_FIRST_TAGS[layout];
			// A pruned region group must not be referenced: the service group then
			// simply starts at the proxy selector like any other scenario group.
			const leading: string[] = regionTags.has(regionTag)
				? [regionTag, GROUP_TAGS.PROXY]
				: [GROUP_TAGS.PROXY];
			const remaining = commonProxyChoices.filter(
				(c): c is string => typeof c === "string" && !leading.includes(c),
			);
			return {
				proxies: formatYamlList([...leading, ...remaining]),
				...providerSpec,
			};
		}
		default:
			return {
				proxies: scenarioProxies,
				...providerSpec,
			};
	}
}

export function renderMihomoGroups(options: GroupOptions, airportGroupsYaml = ""): string {
	const {
		mode,
		providerNames,
		autoGroupNames,
		selfHostedNames,
		regionMembers,
		tailscaleGroup,
		isStash,
		isSingleSub: single,
	} = options;
	const hasProviders = providerNames.length > 0;
	const providerUse = hasProviders ? formatYamlList(providerNames) : "";
	const autoTag = isStash ? "♻️ 自动选择" : "⚡ 自动选择";

	// Every group below is emitted only if it can resolve to at least one
	// outbound: a `use:`/`proxies:` pair that is both empty is a hard error in
	// mihomo ("`use` or `proxies` missing") and a dead entry in the UI.
	const showAuto = hasProviders || selfHostedNames.length >= 2;
	const showSelfHosted = hasProviders && selfHostedNames.length > 0;
	const availableRegions = REGION_GROUPS.filter(
		(region) => hasProviders || (regionMembers.get(region.tag)?.length ?? 0) > 0,
	);
	const regionTags = new Set<string>(availableRegions.map((region) => region.tag));

	const commonProxyChoices = [
		showAuto ? autoTag : undefined,
		GROUP_TAGS.DIRECT,
		GROUP_TAGS.REJECT,
		...availableRegions.map((region) => region.tag),
		...autoGroupNames,
		...(!single ? providerNames : []),
		// Mixed sources get one bucket; a single source exposes its nodes directly
		// so they can be picked without an extra hop.
		...(showSelfHosted ? [SELF_HOSTED_GROUP_TAG] : selfHostedNames),
		tailscaleGroup,
	];
	const scenarioProxies = formatYamlList([GROUP_TAGS.PROXY, ...commonProxyChoices]);

	// 1. Core Top Groups
	const topGroups: MihomoGroup[] = [
		{
			name: GROUP_TAGS.PROXY,
			type: "select",
			proxies: formatYamlList(commonProxyChoices),
			use: single && hasProviders ? providerUse : undefined,
		},
	];
	if (showAuto) {
		topGroups.push({
			name: autoTag,
			type: "url-test",
			url: HEALTH_CHECK_URL,
			interval: 300,
			tolerance: 50,
			proxies: selfHostedNames.length > 0 ? formatYamlList(selfHostedNames) : undefined,
			use: hasProviders ? providerUse : undefined,
			filter: hasProviders ? COMMON_PROXY_FILTER : undefined,
			"include-all-proxies": isStash && hasProviders ? true : undefined,
		});
	}

	// 2. Region groups (provider nodes via `use`, self-hosted nodes via `proxies`)
	const regionGroups: MihomoGroup[] = availableRegions.map((region) => {
		const members = regionMembers.get(region.tag) ?? [];
		return {
			name: region.tag,
			type: "url-test",
			url: HEALTH_CHECK_URL,
			interval: 300,
			tolerance: 50,
			proxies: members.length > 0 ? formatYamlList(members) : undefined,
			use: hasProviders ? providerUse : undefined,
			filter: hasProviders ? region.filter : undefined,
			"include-all-proxies": isStash && hasProviders ? true : undefined,
		};
	});

	// 3. Scenario groups
	const scenarioGroups: MihomoGroup[] = getMihomoGroupDefinitions(mode).map(({ name, layout }) => {
		const { proxies, use, filter } = buildMihomoGroupOutbounds(
			layout,
			scenarioProxies,
			options,
			providerUse,
			commonProxyChoices,
			regionTags,
		);
		return {
			name,
			type: "select",
			proxies,
			use: use || undefined,
			filter: filter || undefined,
			"include-all-proxies": isStash && use ? true : undefined,
		};
	});

	// Combine in requested order: Top -> Airport -> Regions -> Scenarios
	let finalYaml = "proxy-groups:\n";
	finalYaml += convertGroupsToYaml(topGroups);
	if (airportGroupsYaml) {
		finalYaml += airportGroupsYaml;
	}
	finalYaml += convertGroupsToYaml(regionGroups);
	if (scenarioGroups.length > 0) {
		finalYaml += convertGroupsToYaml(scenarioGroups);
	}

	return finalYaml;
}
