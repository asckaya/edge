import { describe, expect, test } from "vitest";
import { renderDaeConfig } from "../../core/src/utils/dae";
import { coerceProxyNodes } from "../../core/src/utils/proxy-node";
import { callWorker } from "../_helpers/worker";

const NODES = coerceProxyNodes([
	{
		name: "[SG] Oracle-VLESS-REALITY",
		type: "vless",
		server: "1.2.3.4",
		port: 443,
		uuid: "u",
		tls: true,
		servername: "a.com",
	},
	{
		name: "[US] LAX-Hysteria2",
		type: "hysteria2",
		server: "5.6.7.8",
		port: 443,
		password: "p",
		sni: "b.com",
	},
	{
		name: "wg",
		type: "wireguard",
		server: "9.9.9.9",
		port: 51820,
		ip: "10.0.0.2/32",
		"private-key": "k",
		"public-key": "p",
	},
	{ name: "ts", type: "tailscale", "auth-key": "t" },
]);

describe("dae renderer", () => {
	test("solo: one proxy group, region groups, direct rules", () => {
		const config = renderDaeConfig({ flavor: "dae", mode: "solo", nodes: NODES });
		expect(config).toContain("global {");
		expect(config).toContain("node {");
		expect(config).toContain("proxy {");
		expect(config).toContain("fallback: proxy");
		expect(config).toContain("domain(geosite:cn) -> direct");
		expect(config).toContain("dip(geoip:cn) -> direct");
		expect(config).toContain("dip(geoip:private) -> direct");
		// Unsupported protocols are dropped and disclosed.
		expect(config).toContain("# skipped protocols:");
		expect(config).toContain("wireguard");
		expect(config).not.toContain("type: wireguard");
	});

	test("category: final group and scenario groups", () => {
		const config = renderDaeConfig({ flavor: "dae", mode: "category", nodes: NODES });
		expect(config).toContain("final {");
		expect(config).toContain("fallback: final");
		expect(config).toContain("streaming {");
		expect(config).toContain("domain(geosite:netflix) -> streaming");
		expect(config).toContain("policy: select(0)");
	});

	test("honk: subscribes to the mihomo endpoint instead of inlining nodes", () => {
		const config = renderDaeConfig({
			flavor: "honk",
			mode: "category",
			nodes: NODES,
			subscriptionUrl: "https://edge.example/?type=mihomo",
		});
		expect(config).toContain("subscription {");
		expect(config).toContain("'https://edge.example/?type=mihomo'");
		expect(config).not.toContain("node {");
		expect(config).toContain("filter: subtag(edge)");
		// A subscription may not depend on the nodes it provides: honk refuses the fetch.
		expect(config).toContain("route: direct");
	});

	test("every rule line is a predicate pointing at a declared group or builtin", () => {
		const config = renderDaeConfig({ flavor: "dae", mode: "category", nodes: NODES });
		const declared = new Set<string>();
		for (const match of config.matchAll(/^ {2}(\w+) \{$/gm)) declared.add(match[1] as string);
		const ruleBlock = config.slice(config.lastIndexOf("\nrouting {"));
		for (const line of ruleBlock.split("\n")) {
			const arrow = line.split(" -> ");
			if (arrow.length !== 2) continue;
			const target = (arrow[1] as string).trim();
			expect(["direct", "block", ...declared]).toContain(target);
		}
	});
});

describe("worker type=dae|honk", () => {
	const proxy = encodeURIComponent("hysteria2://pw@h.example.com:443?sni=h.example.com#H");

	test("dae renders text", async () => {
		const res = await callWorker(`http://localhost/?type=dae&mode=solo&proxies=${proxy}`);
		expect(res.headers.get("content-type")).toContain("text/plain");
		expect(await res.text()).toContain("routing {");
	});

	test("honk points back at the mihomo rendering of the same request", async () => {
		const res = await callWorker(`http://localhost/?type=honk&mode=category&proxies=${proxy}`);
		const text = await res.text();
		expect(text).toContain("subscription {");
		expect(text).toContain("type=mihomo");
	});

	test("granular is rejected with a pointer to the other kernels", async () => {
		const res = await callWorker(`http://localhost/?type=dae&mode=granular&proxies=${proxy}`);
		expect(res.status).toBe(400);
		expect(await res.text()).toContain("solo|category");
	});
});
