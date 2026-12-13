import { makeKernelOutbound } from "../kernel-field-tables";

/** Canonical node → mihomo YAML. Field rules: `KERNEL_PROTOCOL_RULES` in `kernel-field-tables.ts`; support matrix: `protocol-registry.ts`. */
export const toMihomoOutbound = makeKernelOutbound("mihomo");
