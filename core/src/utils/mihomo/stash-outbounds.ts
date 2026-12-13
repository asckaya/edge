import { makeKernelOutbound } from "../kernel-field-tables";

/** Canonical node → Stash YAML (Stash shares mihomo's builder; only field shaping differs). */
export const toStashOutbound = makeKernelOutbound("stash");
