import { describe, expect, test } from "vitest";
import { canRunBareKernelTest, runBareKernelTest } from "../_helpers/bare-kernel";

/**
 * Mihomo Bare Kernel Test
 *
 * Generates a real configuration based on proxy.yaml and passes it to the
 * 'mihomo' binary with the '-t' flag to ensure validity.
 */

describe.skipIf(!canRunBareKernelTest("mihomo"))("Mihomo Bare Kernel Validation", () => {
	const options = {
		name: "Mihomo",
		fileExtension: "yaml",
		checkCommand: "mihomo -t -f",
		env: { SKIP_GEO_DOWNLOAD: "1" },
	};

	test("Mihomo Solo Mode", async () => {
		expect(await runBareKernelTest(options, "mihomo", "solo")).toBe(true);
	}, 30000);

	test("Mihomo Category Mode", async () => {
		expect(await runBareKernelTest(options, "mihomo", "category")).toBe(true);
	}, 30000);

	test("Mihomo Granular Mode", async () => {
		expect(await runBareKernelTest(options, "mihomo", "granular")).toBe(true);
	}, 30000);
});
