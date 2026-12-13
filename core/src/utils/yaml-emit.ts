/**
 * Minimal YAML emitter for proxy outbound objects.
 *
 * `YAML.stringify` builds a full document tree (~36 µs per node); rendering a
 * 200-node subscription with it dominated the request. These values are plain
 * JSON data, so a block-mapping emitter is both faster and sufficient.
 */

const BARE = /^[A-Za-z0-9_./:-]+$/;
const RESERVED = new Set(["true", "false", "null", "yes", "no", "on", "off", "~"]);

/** Scalar on one line: bare when unambiguous, JSON-quoted otherwise (valid YAML). */
export function emitScalar(value: unknown): string {
	if (value === null || value === undefined) return "null";
	if (typeof value === "number") {
		return Number.isFinite(value) ? String(value) : JSON.stringify(value);
	}
	if (typeof value === "boolean" || typeof value === "bigint") return String(value);
	const text = String(value);
	if (text === "") return '""';
	if (BARE.test(text) && !RESERVED.has(text.toLowerCase()) && !/^[-+]?\d+(\.\d+)?$/.test(text)) {
		return text;
	}
	return JSON.stringify(text);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function entriesOf(value: Record<string, unknown>): [string, unknown][] {
	return Object.entries(value).filter(([, v]) => v !== undefined);
}

/** `key: …` for one value, indented; nested collections continue on following lines. */
function emitEntry(key: string, value: unknown, indent: string): string {
	if (Array.isArray(value)) {
		if (value.length === 0) return `${indent}${key}: []`;
		if (value.every((item) => !isPlainObject(item) && !Array.isArray(item))) {
			return `${indent}${key}: [${value.map(emitScalar).join(", ")}]`;
		}
		const items = value.map((item) => emitListItem(item, `${indent}  `));
		return `${indent}${key}:\n${items.join("\n")}`;
	}
	if (isPlainObject(value)) {
		const entries = entriesOf(value);
		if (entries.length === 0) return `${indent}${key}: {}`;
		return `${indent}${key}:\n${emitEntries(entries, `${indent}  `)}`;
	}
	return `${indent}${key}: ${emitScalar(value)}`;
}

function emitEntries(entries: [string, unknown][], indent: string): string {
	return entries.map(([key, value]) => emitEntry(key, value, indent)).join("\n");
}

/** A `- ` sequence item whose mapping body is indented under the dash. */
function emitListItem(value: unknown, indent: string): string {
	if (!isPlainObject(value)) return `${indent}- ${emitScalar(value)}`;
	const entries = entriesOf(value);
	if (entries.length === 0) return `${indent}- {}`;
	const bodyIndent = `${indent}  `;
	const body = emitEntries(entries, bodyIndent);
	return `${indent}- ${body.slice(bodyIndent.length)}`;
}

/** `key:` block for a list of outbound objects. */
export function emitYamlList(key: string, items: Record<string, unknown>[]): string {
	if (items.length === 0) return `${key}: []\n`;
	const body = items.map((item) => emitListItem(item, "  ")).join("\n");
	return `${key}:\n${body}\n`;
}
