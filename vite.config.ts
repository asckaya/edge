import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite-plus";

const srcDir = fileURLToPath(new URL("./src", import.meta.url));

/**
 * Force `Content-Type: text/markdown; charset=utf-8` on .md responses.
 * Without this, Vite dev server returns `text/markdown` with no charset, and
 * browsers decode the UTF-8 bytes as latin-1 — garbling non-ASCII text.
 */
function markdownCharset(): Plugin {
	return {
		name: "markdown-charset",
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.url?.endsWith(".md")) {
					res.setHeader("Content-Type", "text/markdown; charset=utf-8");
				}
				next();
			});
		},
	};
}

export default defineConfig({
	fmt: {
		singleQuote: false,
		semi: true,
		tabWidth: 2,
		useTabs: true,
	},
	lint: {
		// Bundled Sub-Store artifact: generated, minified, not linted.
		ignorePatterns: ["public/substore/**"],
		options: {
			typeAware: true,
		},
		rules: {
			"@typescript-eslint/no-base-to-string": "off",
			"@typescript-eslint/restrict-template-expressions": "off",
		},
		overrides: [
			{
				// The Sub-Store glue is a top-level script: `operator` is its entry point,
				// not a dead local, and `context` is part of Sub-Store's signature.
				files: ["scripts/substore/operator.js"],
				rules: { "no-unused-vars": "off" },
			},
		],
	},
	optimizeDeps: {
		exclude: ["@tanstack/react-start"],
	},
	plugins: [
		tailwindcss(),
		markdownCharset(),
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		tanstackStart({
			// Every HTML route is rendered by TanStack on demand (Assets only serves
			// files), so there is nothing to prerender — and prerendering route paths
			// through Assets is what used to trigger the trailing-slash 307 loop.
			prerender: { enabled: false },
			router: { routesDirectory: "app" },
		}),
		react({
			babel: {
				plugins: [["babel-plugin-react-compiler", {}]],
			},
		}),
	],
	resolve: {
		alias: {
			"@": srcDir,
		},
	},
});
