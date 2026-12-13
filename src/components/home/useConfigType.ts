import { useState } from "react";
import type { ConfigMode, ConfigType } from "../../../core/src/types";

export function useConfigType() {
	const [kernel, setKernel] = useState<ConfigType>("mihomo");
	const [mode, setMode] = useState<ConfigMode>("category");

	return { kernel, mode, setKernel, setMode };
}
