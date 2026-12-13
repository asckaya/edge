import { renderSubStoreConfig } from "../../core/src/utils/substore";

// Exposed to the Sub-Store glue appended by scripts/build-substore.ts.
(globalThis as Record<string, unknown>).__edgeRender = renderSubStoreConfig;
