#!/usr/bin/env bun
/**
 * Production build for npm/bunx distribution.
 *
 * Bundles src/index.ts into a single dist/index.js targeting Node.js,
 * then rewrites the shebang from `#!/usr/bin/env bun` (used in source
 * for local dev via `bun run start`) to `#!/usr/bin/env node` so that
 * `npx <pkg>` works on systems without Bun installed.
 *
 * Output is ESM (matches package.json "type": "module"). Dependencies
 * declared in package.json are inlined by bun build, so the consumer
 * does NOT need to install transitive deps separately.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile, chmod } from "node:fs/promises";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const DIST = join(ROOT, "dist");
const ENTRY = join(ROOT, "src", "index.ts");
const OUT = join(DIST, "index.js");

if (existsSync(DIST)) {
  await rm(DIST, { recursive: true, force: true });
}
await mkdir(DIST, { recursive: true });

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: DIST,
  target: "node",
  format: "esm",
  // Don't minify — easier debugging at the cost of a few hundred KB.
  minify: false,
});

if (!result.success) {
  console.error("[build] bun build failed:");
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

// Rewrite shebang: bun → node.
const original = await readFile(OUT, "utf8");
const NODE_SHEBANG = "#!/usr/bin/env node";
let patched: string;
if (original.startsWith("#!/usr/bin/env bun")) {
  patched = NODE_SHEBANG + original.slice("#!/usr/bin/env bun".length);
} else if (original.startsWith("#!")) {
  // Some other shebang — replace whole first line.
  const nl = original.indexOf("\n");
  patched = NODE_SHEBANG + original.slice(nl);
} else {
  // No shebang in output — prepend.
  patched = NODE_SHEBANG + "\n" + original;
}
await writeFile(OUT, patched, "utf8");
await chmod(OUT, 0o755);

const sizeBytes = patched.length;
const sizeKb = (sizeBytes / 1024).toFixed(1);
console.log(`[build] ✓ wrote ${OUT} (${sizeKb} KB)`);
console.log(`[build] ✓ shebang: ${patched.split("\n", 1)[0]}`);
console.log(`[build] ✓ executable bit set`);
