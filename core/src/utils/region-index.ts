import { REGION_GROUPS } from "./shared-constants";

/**
 * Name-based region classifier shared by every kernel. `REGION_GROUPS[].filter`
 * is the source of truth; it is compiled once with the `i` flag because the
 * strings carry Go's inline `(?i)`, which JS cannot compile as written.
 */

export type RegionCode = (typeof REGION_GROUPS)[number]["code"];

const REGION_TAGS_BY_CODE = new Map<string, string>(
	REGION_GROUPS.map((region) => [region.code, region.tag]),
);

const REGION_MATCHERS = REGION_GROUPS.map((region) => ({
	code: region.code as string,
	pattern: new RegExp(region.filter.replace("(?i)", ""), "i"),
}));

/**
 * `null` when the name says nothing about its location: such a node joins no
 * region group.
 */
export function classifyRegion(name: string): string | null {
	for (const matcher of REGION_MATCHERS) {
		if (matcher.pattern.test(name)) return matcher.code;
	}
	return null;
}

/** Region tag → node names, in `REGION_GROUPS` order. First match wins. */
export function buildRegionIndex(names: readonly string[]): Map<string, string[]> {
	const index = new Map<string, string[]>(REGION_GROUPS.map((region) => [region.tag, []]));
	for (const name of names) {
		const code = classifyRegion(name);
		const tag = code ? REGION_TAGS_BY_CODE.get(code) : undefined;
		if (tag) index.get(tag)?.push(name);
	}
	return index;
}

export function regionTagForCode(code: string): string | undefined {
	return REGION_TAGS_BY_CODE.get(code);
}
