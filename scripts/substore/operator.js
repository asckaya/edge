// ---------------------------------------------------------------------------
// Sub-Store glue: one file, two steps.
//   1. Sub-Store subscription "处理操作 → 脚本操作" (node script) keeps proxies.
//   2. Sub-Store "文件" (plain file) with this same script renders a full config.
// Parameters come from the script arguments or the output link:
//   mode=solo|category|granular  kernel=mihomo|stash|sing-box
//   secret=<dashboard secret>    collection=<组合订阅名>  subscription=<订阅名>
//   gh_proxy=<mirror prefix>
// ---------------------------------------------------------------------------
function edgeParam(name) {
	var fromArgs = $arguments || "";
	var args = {};
	if (typeof fromArgs === "string") {
		fromArgs.split("&").forEach(function (pair) {
			var i = pair.indexOf("=");
			if (i > 0) args[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1));
		});
	} else if (fromArgs && typeof fromArgs === "object") {
		args = fromArgs;
	}
	var query = ($options && $options._req && $options._req.query) || {};
	if (query[name] != null) return String(query[name]);
	if (args[name] != null) return String(args[name]);
	return "";
}

function edgeKernel(params, targetPlatform) {
	var explicit = params("kernel") || params("type");
	if (explicit) return explicit === "singbox" ? "sing-box" : explicit;
	var platform = String(targetPlatform || "").toLowerCase();
	if (platform.indexOf("sing") >= 0) return "sing-box";
	if (platform.indexOf("stash") >= 0) return "stash";
	return "mihomo";
}

async function edgeCollectNodes(params, proxies) {
	if (typeof produceArtifact === "function") {
		var collection = params("collection");
		if (collection) {
			return await produceArtifact({
				type: "collection",
				name: collection,
				platform: "ClashMeta",
				produceType: "internal",
			});
		}
		var subscription = params("subscription");
		if (subscription) {
			return await produceArtifact({
				type: "subscription",
				name: subscription,
				platform: "ClashMeta",
				produceType: "internal",
			});
		}
	}
	return Array.isArray(proxies) ? proxies : [];
}

async function operator(proxies, targetPlatform, context) {
	var params = edgeParam;
	var nodes = await edgeCollectNodes(params, proxies);
	if (nodes.length === 0) {
		throw new Error(
			"Edge: no nodes. Set collection= or subscription=, or run this script as a 处理操作 on a subscription.",
		);
	}

	var output = await globalThis.__edgeRender(nodes, {
		kernel: edgeKernel(params, targetPlatform),
		mode: params("mode") || "category",
		secret: params("secret") || "edge-default",
		ghProxy: params("gh_proxy") || params("gh-proxy") || null,
	});

	if (typeof $content !== "undefined") $content = output;
	return output;
}
