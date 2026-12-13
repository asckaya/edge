import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import YAML from "yaml";
import { sanitizeExternalNodes } from "../../core/src/utils/proxy-node";
import { renderSubStoreConfig } from "../../core/src/utils/substore";

/** Nodes shaped the way Sub-Store hands them to a script. */
const NODES = [
	{
		name: "[SG] Oracle-VLESS-REALITY",
		type: "vless",
		server: "129.150.55.52",
		port: 443,
		uuid: "c475f25e-a087-41fe-a40b-bfc3d63e9b22",
		tls: true,
		network: "tcp",
		"client-fingerprint": "chrome",
		servername: "www.detik.com",
		"reality-opts": { "public-key": "x9mKaLqQigJJZheRO8t5qRYEmWa_YxgO6cbTHa3rOyM" },
		_subName: "Airport",
		_collectionName: "All",
		_resolved: true,
		"test-url": "https://cp.cloudflare.com",
	},
	{
		name: "[US] LAX-Hysteria2",
		type: "hysteria2",
		server: "lax.example.com",
		port: 443,
		password: "pw",
		sni: "lax.example.com",
		tls: true,
		udp: true,
		_subName: "Airport",
	},
	{
		name: "trojan-fallback",
		type: "trojan",
		server: "trojan.example.com",
		port: 443,
		password: "pw",
		tls: true,
		_blockQuic: "on",
	},
];

describe("sanitizeExternalNodes", () => {
	test("drops Sub-Store bookkeeping and platform-only fields", () => {
		const [node] = sanitizeExternalNodes(NODES);
		expect(node).toBeDefined();
		for (const key of Object.keys(node ?? {})) {
			expect(key.startsWith("_")).toBe(false);
		}
		expect(node?.["test-url"]).toBeUndefined();
		expect(node?.tls).toBe(true);
	});

	test("removes the implicit tls flag for TLS-only protocols", () => {
		const trojan = sanitizeExternalNodes([NODES[2]]).at(0);
		expect(trojan?.tls).toBeUndefined();
		const hysteria2 = sanitizeExternalNodes([NODES[1]]).at(0);
		expect(hysteria2?.tls).toBeUndefined();
	});
});

describe("renderSubStoreConfig", () => {
	test.each(["solo", "category", "granular"] as const)("mihomo %s renders", async (mode) => {
		const config = YAML.parse(
			await renderSubStoreConfig(NODES, { kernel: "mihomo", mode, secret: "s" }),
		);
		expect(config.proxies.map((node: { name: string }) => node.name)).toContain(
			"[SG] Oracle-VLESS-REALITY",
		);
		expect(config["proxy-groups"]).toBeDefined();
		expect(config.rules.at(-1)).toBe(mode === "solo" ? "MATCH,🚀 节点选择" : "MATCH,🐟 漏网之鱼");
		expect(config["proxy-providers"]).toBeFalsy();
	});

	test("stash renders without mihomo-only DNS switches", async () => {
		const config = YAML.parse(
			await renderSubStoreConfig(NODES, { kernel: "stash", mode: "category", secret: "s" }),
		);
		expect(config.dns.enable).toBeUndefined();
		expect(config.dns["proxy-server-nameserver"]).toBeDefined();
	});

	test("sing-box renders a full route", async () => {
		const config = JSON.parse(
			await renderSubStoreConfig(NODES, { kernel: "sing-box", mode: "category", secret: "s" }),
		);
		expect(config.route.final).toBe("🚀 节点选择");
		expect(config.route.rules.length).toBeGreaterThan(10);
		expect(config.outbounds.some((o: { tag: string }) => o.tag === "[US] LAX-Hysteria2")).toBe(
			true,
		);
	});
});

describe("substore/edge.js", () => {
	const artifact = path.join(process.cwd(), "substore/edge.js");

	test.skipIf(!fs.existsSync(artifact))("runs as a Sub-Store file script", async () => {
		const code = fs.readFileSync(artifact, "utf8");
		const scope = globalThis as unknown as Record<string, unknown>;
		scope.$arguments = "mode=solo&kernel=mihomo&secret=test-secret&collection=All";
		scope.$options = { _req: { query: {} } };
		scope.produceArtifact = async () => NODES;
		scope.$content = "";

		// The artifact is a plain script (no module syntax); evaluating it is the only
		// way to exercise the exact bytes Sub-Store will run.
		// oxlint-disable-next-line no-implied-eval
		new Function(`${code}\n;globalThis.__edgeOperator = operator;`)();
		const operator = scope.__edgeOperator as (
			proxies: unknown[],
			target?: string,
		) => Promise<string>;

		const output = await operator([], "ClashMeta");
		const config = YAML.parse(output);
		expect(config.secret).toBe("test-secret");
		expect(config.rules.at(-1)).toBe("MATCH,🚀 节点选择");
		expect(scope.$content).toBe(output);

		scope.$arguments = undefined;
		scope.produceArtifact = undefined;
		scope.$options = undefined;
		scope.$content = undefined;
		delete scope.__edgeOperator;
	});
});
