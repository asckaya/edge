import type { ConfigMode } from "../../types";
import { GROUP_TAGS } from "../shared-constants";
import { getSingBoxGroupDefinitions } from "./definitions";
import {
	buildGroupChoices,
	buildGroupOutbounds,
	buildRegionGroups,
	buildSelector,
	buildUrlTest,
} from "./groups";
import { toSingBoxOutbound } from "./transforms";
import {
	AUTO_SELECT_TAG,
	DOWNLOAD_SELECTOR_TAG,
	type ProviderSelector,
	SELF_HOSTED_GROUP_TAG,
	SINGBOX_BLOCK_TAG,
	SINGBOX_DIRECT_TAG,
	TAILSCALE_GROUP_TAG,
	type TaggedNode,
} from "./types";

// Re-export so existing imports from './outbounds' keep working.
export { toSingBoxOutbound } from "./transforms";

export function buildOutbounds(
	taggedNodes: TaggedNode[],
	providerSelectors: ProviderSelector[],
	selfHostedNodeTags: string[],
	tailscaleNodeTags: string[],
	mode: ConfigMode,
): Record<string, unknown>[] {
	const isSolo = mode === "solo";
	const nodeOutbounds = taggedNodes
		.map((tn) => toSingBoxOutbound(tn.node, tn.tag))
		.filter((o): o is Record<string, unknown> => o !== null);
	const regionGroups = buildRegionGroups(taggedNodes);
	const regionTags = new Set(regionGroups.map((r) => r.tag));
	const allNodeTags = taggedNodes.map((tn) => tn.tag);

	// Same pruning rule as mihomo: a source-bucket group only exists when there
	// is more than one source, otherwise "Self-Hosted" is an empty hop.
	const hasProviders = providerSelectors.length > 0;
	const includeSelfHosted = hasProviders && selfHostedNodeTags.length > 0;

	const { mainChoices, proxyChoices, downloadChoices } = buildGroupChoices(
		providerSelectors,
		regionGroups,
		selfHostedNodeTags,
		tailscaleNodeTags,
		allNodeTags,
		{ includeSelfHosted, includeDownload: !isSolo },
	);
	const downloadDefault =
		downloadChoices.find((t) => t !== SINGBOX_DIRECT_TAG) || SINGBOX_DIRECT_TAG;

	const selectorOutbounds: Record<string, unknown>[] = [
		buildSelector(GROUP_TAGS.PROXY, mainChoices, AUTO_SELECT_TAG),
		buildUrlTest(AUTO_SELECT_TAG, allNodeTags),
	];

	// Match Mihomo's display order: top groups -> provider groups -> regions -> scenarios.
	for (const p of providerSelectors) {
		if (p.selectTag) selectorOutbounds.push(buildSelector(p.selectTag, p.nodeTags, p.nodeTags[0]));
		if (p.autoTag) selectorOutbounds.push(buildUrlTest(p.autoTag, p.nodeTags));
	}

	selectorOutbounds.push(...regionGroups.map((r) => buildUrlTest(r.tag, r.nodeTags)));

	for (const g of getSingBoxGroupDefinitions(mode)) {
		const outbounds = buildGroupOutbounds(g.layout, proxyChoices, regionTags);
		const def =
			g.layout === "block-first"
				? GROUP_TAGS.AD_BLOCK
				: g.layout.startsWith("direct")
					? SINGBOX_DIRECT_TAG
					: GROUP_TAGS.PROXY;
		selectorOutbounds.push(buildSelector(g.tag, outbounds, def));
	}

	if (!isSolo) {
		selectorOutbounds.push(buildSelector(DOWNLOAD_SELECTOR_TAG, downloadChoices, downloadDefault));
	}
	if (includeSelfHosted) {
		selectorOutbounds.push(
			buildSelector(SELF_HOSTED_GROUP_TAG, selfHostedNodeTags, selfHostedNodeTags[0]),
		);
	}
	if (tailscaleNodeTags.length > 0) {
		selectorOutbounds.push(
			buildSelector(TAILSCALE_GROUP_TAG, tailscaleNodeTags, tailscaleNodeTags[0]),
		);
	}

	return [
		{ type: "direct", tag: SINGBOX_DIRECT_TAG },
		{ type: "block", tag: SINGBOX_BLOCK_TAG },
		...selectorOutbounds,
		...nodeOutbounds,
	];
}
