import { afterEach, describe, expect, test, vi } from "vitest";
import { createKernelMockFetch } from "../_helpers/mock-fetch";
import { callWorker } from "../_helpers/worker";

describe("Sing-box Kernel - Versions", () => {
	const mockFetch = createKernelMockFetch({ dnsIp: "93.184.215.14" });

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	test("Full Edition", async () => {
		vi.stubGlobal("fetch", mockFetch);
		const res = await callWorker("http://localhost/?type=sing-box&Airport=http://sub.com");
		const json = (await res.json()) as {
			outbounds: unknown[];
			route: {
				rule_set: unknown[];
				rules: Array<{ outbound: string; rule_set?: string[] }>;
				final: string;
			};
		};
		expect(json.outbounds).toBeDefined();
		// 1.14 fans stock sets out over `{tag}` templates, so the count stays small
		expect(json.route.rule_set.length).toBeGreaterThan(5);
	});

	test("Solo Edition", async () => {
		vi.stubGlobal("fetch", mockFetch);
		const res = await callWorker(
			"http://localhost/?type=sing-box&mode=solo&Airport=http://sub.com",
		);
		const json = (await res.json()) as {
			outbounds: Array<{ tag: string }>;
			route: { rules: Array<{ outbound?: string; rule_set?: string }>; final: string };
		};
		expect(json.route.final).toBe("🚀 节点选择");
		expect(json.outbounds.some((o) => o.tag === "📹 油管视频")).toBe(false);
		const proxyRules = json.route.rules.filter((r) => r.outbound === "🚀 节点选择");
		expect(proxyRules).toHaveLength(1);
		expect(proxyRules[0]?.rule_set).toBe("apple-tvplus");
	});

	test("Category Edition", async () => {
		vi.stubGlobal("fetch", mockFetch);
		const res = await callWorker(
			"http://localhost/?type=sing-box&mode=category&Airport=http://sub.com",
		);
		const json = (await res.json()) as {
			outbounds: Array<{ tag: string }>;
			route: { rules: Array<{ outbound?: string; rule_set?: string[] }>; final: string };
		};
		expect(json.outbounds.some((o) => o.tag === "📹 油管视频")).toBe(true);
		expect(
			json.route.rules.some((r) => r.outbound === "📹 油管视频" && r.rule_set?.includes("youtube")),
		).toBe(true);
	});
});
