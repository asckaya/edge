import { describe, expect, test } from "vitest";
import { inferConfigTypeFromUserAgent, resolveMode } from "../../core/src/utils/config-target";

describe("config target resolution", () => {
	test.each([
		["ClAsH-Verge/2.0", "mihomo"],
		["MIHOMO/1.19", "mihomo"],
		["sing-box/1.13", "sing-box"],
		["SingBox Android", "sing-box"],
		["StAsH/3.2.0", "stash"],
		["Unknown Client", "mihomo"],
	] as const)("infers %s as %s", (userAgent, expected) => {
		expect(inferConfigTypeFromUserAgent(userAgent)).toBe(expected);
	});

	test("an explicit mode always wins", () => {
		expect(resolveMode("granular", 0)).toBe("granular");
		expect(resolveMode("category", 0)).toBe("category");
		expect(resolveMode("solo", 3)).toBe("solo");
	});

	test("the default mode follows the source count", () => {
		expect(resolveMode(undefined, 0)).toBe("solo");
		expect(resolveMode(undefined, 1)).toBe("category");
		expect(resolveMode(undefined, 4)).toBe("category");
	});
});
