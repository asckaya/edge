/** Protocols each dae-family flavor can express. Shared with the UI's support warnings. */
export const DAE_PROTOCOLS: ReadonlySet<string> = new Set([
	"socks",
	"http",
	"vmess",
	"vless",
	"ss",
	"trojan",
	"tuic",
	"juicity",
	"hysteria2",
	"anytls",
	"naive",
]);

export const HONK_PROTOCOLS: ReadonlySet<string> = new Set([
	"socks",
	"ss",
	"trojan",
	"vmess",
	"vless",
	"hysteria2",
	"tuic",
	"juicity",
	"anytls",
]);
