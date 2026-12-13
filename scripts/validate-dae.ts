import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import pc from "picocolors";
import { renderDaeConfig } from "../core/src/utils/dae";
import { coerceProxyNodes } from "../core/src/utils/proxy-node";

/**
 * Render proxy.yaml into dae configs and validate them with the real dae parser.
 *
 * dae is a Linux/eBPF binary, so validation runs in the official image. The
 * image is not cached here on a fresh machine — pull it once:
 *   docker pull daeuniverse/dae:latest
 */

const IMAGE = "daeuniverse/dae:latest";

function hasImage(): boolean {
	try {
		execFileSync("docker", ["image", "inspect", IMAGE], { stdio: "pipe" });
		return true;
	} catch {
		return false;
	}
}

if (!hasImage()) {
	console.error(pc.yellow(`! ${IMAGE} not present locally — run: docker pull ${IMAGE}`));
	process.exit(1);
}

const parsed = YAML.parse(fs.readFileSync("proxy.yaml", "utf-8"));
const nodes = coerceProxyNodes(parsed.proxy as unknown[]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-dae-"));

let failed = false;
for (const mode of ["solo", "category"] as const) {
	const file = path.join(dir, `${mode}.dae`);
	fs.writeFileSync(file, renderDaeConfig({ flavor: "dae", mode, nodes }), { mode: 0o600 });
	try {
		const out = execFileSync(
			"docker",
			["run", "--rm", "-v", `${dir}:/cfg`, IMAGE, "validate", "-c", `/cfg/${mode}.dae`],
			{
				stdio: "pipe",
			},
		);
		console.log(pc.green(`✔ ${mode}`), out.toString().trim().split("\n").at(-1) ?? "");
	} catch (error) {
		failed = true;
		const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? "";
		console.error(pc.red(`✘ ${mode}`), stderr.trim());
	}
}

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
