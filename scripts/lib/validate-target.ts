import pc from "picocolors";
import { CONFIG_MODES, CONFIG_TYPES, type ConfigMode } from "../../core/src/types";
import { inferConfigTypeFromUserAgent } from "../../core/src/utils/config-target";

/** Validate the --type / --mode CLI options, exiting on invalid values. */
export function validateTarget(
	type: string | undefined,
	mode: string | undefined,
): { configType: string; configMode: ConfigMode } {
	const configType = type ?? inferConfigTypeFromUserAgent("");
	if (!CONFIG_TYPES.some((t) => t === configType)) {
		console.error(
			pc.red(`\n✘ Unknown --type "${configType}". Valid values: ${CONFIG_TYPES.join(", ")}`),
		);
		process.exit(1);
	}
	if (mode && !CONFIG_MODES.some((m) => m === mode)) {
		console.error(pc.red(`\n✘ Unknown --mode "${mode}". Valid values: ${CONFIG_MODES.join(", ")}`));
		process.exit(1);
	}

	return { configType, configMode: (mode ?? "category") as ConfigMode };
}
