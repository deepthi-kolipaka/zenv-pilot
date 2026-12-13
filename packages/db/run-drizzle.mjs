import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const drizzleEntry = require.resolve("drizzle-kit");
const drizzleCli = resolve(dirname(drizzleEntry), "bin.cjs");
const result = spawnSync(process.execPath, [drizzleCli, ...process.argv.slice(2)], {
  stdio: "inherit",
});

if (result.error) {
  console.error("Could not start Drizzle Kit:", result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
