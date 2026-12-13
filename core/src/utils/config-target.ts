import type { ConfigMode, ConfigType } from "../types";

export function inferConfigTypeFromUserAgent(userAgent: string): ConfigType {
	if (/clash|mihomo/i.test(userAgent)) return "mihomo";
	if (/sing[-_ ]?box/i.test(userAgent)) return "sing-box";
	if (/stash/i.test(userAgent)) return "stash";
	return "mihomo";
}

/**
 * A self-hosted-only request has nothing to split: category routing over two or
 * three hand-written nodes only produces dead groups.
 */
export function resolveMode(
	explicitMode: ConfigMode | undefined,
	providerCount: number,
): ConfigMode {
	return explicitMode ?? (providerCount > 0 ? "category" : "solo");
}
