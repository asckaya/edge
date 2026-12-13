import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import YAML from "yaml";
import { createKernelMockFetch } from "../_helpers/mock-fetch";
import { callWorker } from "../_helpers/worker";

const mockFetch = createKernelMockFetch();

describe("Mihomo Kernel", () => {
	beforeEach(() => {
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	test("Category Edition", async () => {
		const res = await callWorker(
			"http://localhost/?type=mihomo&mode=category&Airport=http://sub.com",
		);
		const yaml = YAML.parse(await res.text());
		expect(yaml["proxy-providers"]?.Airport).toBeDefined();
		expect(yaml["proxy-providers"]?.Airport?.header?.["User-Agent"]).toEqual(["mihomo clash.meta"]);
		expect(yaml["proxy-groups"].some((g: { name: string }) => g.name === "📹 油管视频")).toBe(true);
		expect(yaml.rules).toContain("MATCH,🐟 漏网之鱼");
	});

	test("Granular Edition", async () => {
		const res = await callWorker(
			"http://localhost/?type=mihomo&mode=granular&Airport=http://sub.com",
		);
		const yaml = YAML.parse(await res.text());
		expect(yaml["proxy-groups"].some((g: { name: string }) => g.name === "OpenAI")).toBe(true);
	});

	test("Solo Edition", async () => {
		const res = await callWorker("http://localhost/?type=mihomo&mode=solo&Airport=http://sub.com");
		const yaml = YAML.parse(await res.text());
		expect(yaml["proxy-groups"].some((g: { name: string }) => g.name === "📹 油管视频")).toBe(
			false,
		);
		expect(yaml["proxy-groups"].some((g: { name: string }) => g.name === "🔒 国内服务")).toBe(
			false,
		);
		expect(yaml.rules).toContain("MATCH,🚀 节点选择");
	});
});
