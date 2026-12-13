import { describe, expect, test } from "vitest";
import YAML from "yaml";
import { emitScalar, emitYamlList } from "../../core/src/utils/yaml-emit";

describe("emitScalar", () => {
	test.each([
		["plain", "plain"],
		["with space", '"with space"'],
		["", '""'],
		["true", '"true"'],
		["1.5", '"1.5"'],
		["a:b", "a:b"],
		["#hash", '"#hash"'],
		["[x]", '"[x]"'],
		['quote"inside', '"quote\\"inside"'],
	])("emits %j", (input, expected) => {
		expect(emitScalar(input)).toBe(expected);
	});

	test("keeps numbers and booleans literal", () => {
		expect(emitScalar(443)).toBe("443");
		expect(emitScalar(true)).toBe("true");
		expect(emitScalar(null)).toBe("null");
	});
});

describe("emitYamlList", () => {
	const items = [
		{
			name: "🇯🇵 东京 [01] #1",
			type: "vless",
			server: "1.2.3.4",
			port: 443,
			uuid: "abc",
			udp: true,
			"skip-cert-verify": false,
			alpn: ["h2", "http/1.1"],
			"reality-opts": { "public-key": "key", "short-id": "aa" },
			"ws-opts": { path: "/ws", headers: { Host: "example.com", "User-Agent": "x y" } },
		},
		{
			name: "empty-lists",
			type: "ss",
			server: "h",
			port: 1,
			cipher: "aes-128-gcm",
			password: "p",
			"empty-arr": [],
			"empty-obj": {},
		},
	];

	test("round-trips through a real YAML parser", () => {
		const parsed = YAML.parse(emitYamlList("proxies", items)) as { proxies: unknown[] };
		expect(parsed.proxies).toEqual(items);
	});

	test("indents nested structures under the sequence dash", () => {
		const text = emitYamlList("proxies", items);
		expect(text.startsWith("proxies:\n  - name:")).toBe(true);
		expect(text).toContain("\n    reality-opts:\n      public-key: key");
		expect(text).toContain("\n      headers:\n        Host: example.com");
	});

	test("empty list renders as []", () => {
		expect(emitYamlList("proxies", [])).toBe("proxies: []\n");
		expect(YAML.parse(emitYamlList("proxies", []))).toEqual({ proxies: [] });
	});
});
