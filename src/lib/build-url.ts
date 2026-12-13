import type { Subscription } from "@/lib/subscriptions";
import { normalizeNonEmptyLines } from "@/lib/subscriptions";
import type { ConfigMode, ConfigType } from "../../core/src/types";

export interface BuildConfigUrlOptions {
	/** Browser origin (typically `window.location.origin`). */
	origin: string;
	kernel: ConfigType;
	mode: ConfigMode;
	secret: string;
	subscriptions: Subscription[];
	proxiesText: string;
	ghProxy?: string;
}

/**
 * Build the config endpoint URL from the current selection. Pure function (no
 * DOM access) so it stays testable outside the browser.
 */
export function buildConfigUrl({
	origin,
	kernel,
	mode,
	secret,
	subscriptions,
	proxiesText,
	ghProxy,
}: BuildConfigUrlOptions): string {
	const url = new URL(origin);
	url.searchParams.set("type", kernel);
	url.searchParams.set("mode", mode);
	url.searchParams.set("secret", secret);

	for (const sub of subscriptions) {
		const name = sub.name.trim();
		const sUrl = sub.url.trim();
		if (name && sUrl) url.searchParams.set(name, sUrl);
	}

	const rawProxies = proxiesText.trim();
	if (rawProxies) url.searchParams.set("proxies", normalizeNonEmptyLines(rawProxies));

	if (ghProxy?.trim()) url.searchParams.set("gh_proxy", ghProxy.trim());

	return url.toString();
}
