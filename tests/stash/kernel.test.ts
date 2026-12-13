import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import YAML from "yaml";
import { createKernelMockFetch } from "../_helpers/mock-fetch";
import { callWorker } from "../_helpers/worker";

/**
 * Stash has no CLI validator, so this asserts the emitted shape instead:
 * it must stay valid YAML, carry the Stash keys, and must not leak
 * mihomo-only keys that Stash ignores (and therefore lets rot silently).
 */
describe("Stash config shape", () => {
	const mockFetch = createKernelMockFetch();
	beforeEach(() => {
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const stub = async (mode: string) => {
		const res = await callWorker(
			`http://localhost/?type=stash&mode=${mode}&Airport=http://sub.com`,
		);
		return YAML.parse(await res.text());
	};

	test.each(["solo", "category", "granular"] as const)("%s mode parses", async (mode) => {
		const config = await stub(mode);
		expect(Array.isArray(config["proxy-groups"])).toBe(true);
		expect(Array.isArray(config.rules)).toBe(true);
		expect(config.dns).toBeDefined();
	});

	test("providers use the Stash header key", async () => {
		const config = await stub("category");
		const providers = Object.values(config["proxy-providers"] ?? {}) as Record<string, unknown>[];
		if (providers.length === 0) return;
		for (const provider of providers) {
			expect(provider.headers).toBeDefined();
			expect(provider.header).toBeUndefined();
			expect(provider.type).toBeUndefined();
		}
	});

	test("DNS carries no mihomo-only switches", async () => {
		const config = await stub("category");
		expect(config.dns.enable).toBeUndefined();
		expect(config.dns.listen).toBeUndefined();
		expect(config.dns["enhanced-mode"]).toBeUndefined();
		expect(config.dns["use-system-hosts"]).toBeUndefined();
		expect(config.profile).toBeUndefined();
		expect(config.dns["proxy-server-nameserver"]).toBeDefined();
	});
});
