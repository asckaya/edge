import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import pc from "picocolors";
import { renderDaeConfig } from "../core/src/utils/dae";
import { coerceProxyNodes } from "../core/src/utils/proxy-node";

/**
 * Render proxy.yaml into dae configs and validate them with the real dae parser.
 *
 * dae is a Linux/eBPF binary, so this runs the official image. `dae validate` is
 * not a pure syntax pass — it builds the eBPF control plane, which needs
 * CAP_SYS_RESOURCE for memlock and a bpffs mount. Docker Desktop does not expose
 * bpffs, so mount one inside a privileged container.
 *
 *   docker pull daeuniverse/dae:latest
 *   pnpm dae:validate
 */

const IMAGE = "daeuniverse/dae:latest";

function check(dir: string, name: string): string {
	const script = [
		"mkdir -p /sys/fs/bpf",
		"mount -t bpf bpffs /sys/fs/bpf 2>/dev/null || true",
		`dae validate -c /cfg/${name}`,
	].join("; ");
	return execFileSync(
		"docker",
		[
			"run",
			"--rm",
			"--privileged",
			"--ulimit",
			"memlock=-1:-1",
			"-v",
			`${dir}:/cfg`,
			"--entrypoint",
			"sh",
			IMAGE,
			"-c",
			script,
		],
		{ stdio: "pipe" },
	).toString();
}

if (!fs.existsSync("proxy.yaml")) {
	console.error(pc.red("proxy.yaml not found"));
	process.exit(1);
}

// Docker Desktop only shares /tmp, /Users and /Volumes; os.tmpdir() lives elsewhere.
const dir = fs.mkdtempSync(path.join("/tmp", "edge-dae-"));
fs.chmodSync(dir, 0o755);
const nodes = coerceProxyNodes(
	(YAML.parse(fs.readFileSync("proxy.yaml", "utf-8")).proxy as unknown[]) ?? [],
);

let failed = false;
for (const mode of ["solo", "category"] as const) {
	const file = path.join(dir, `${mode}.dae`);
	fs.writeFileSync(file, renderDaeConfig({ flavor: "dae", mode, nodes }), { mode: 0o600 });
	try {
		check(dir, `${mode}.dae`);
		console.log(pc.green(`✔ ${mode}`));
	} catch (error) {
		failed = true;
		if (process.env.DEBUG_DAE) console.error(error);
		const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? "";
		console.error(pc.red(`✘ ${mode}`), stderr.trim().split("\n").slice(-2).join(" "));
	}
}

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
