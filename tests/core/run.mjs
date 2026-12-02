import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const tempRoot = resolve(tmpdir());
const output = mkdtempSync(join(tempRoot, "burgundy-core-tests-"));
const cases = ["room-storage", "internet-online", "player-improvements", "tile-help", "castle-order", "action-guidance", "turn-history", "vineyard-online", "vineyards", "custom-trade-online", "custom-trade", "trade-routes", "inn-online", "inns", "fortress-online", "fortress", "board-draft", "white-castles", "white-online", "core", "placement", "practice", "phases", "save", "ship", "effects", "scenarios", "market", "optional-rules", "computer", "rooms", "room-http", "additional-hexes", "solo-scoring", "solo-round", "solo-ship", "team", "supply", "shields", "shield-rules", "direct-actions", "atomic-write", "shield-computer", "shield-online", "shield-castles"];
cases.push("upstash-rooms");
cases.push("online-controls", "online-identity");
cases.push("ver2");
cases.push("ver3", "hotseat", "android-flow", "monastery-six");
cases.push("estate-bonuses", "discarded-tiles", "emergency-seven", "board-choices");
cases.push("custom-rules");
cases.push("phase-progression");
const requested=process.argv.slice(2);
if(requested.some(name=>!cases.includes(name)))throw new Error("Unknown core test suite");
const selected=requested.length?requested:cases;
try {
  const compile = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.core-tests.json", "--outDir", output], { cwd: root, stdio: "inherit" });
  if (compile.error) throw compile.error;
  if (compile.status !== 0) process.exitCode = compile.status ?? 1;
  else {
    const tests = spawnSync(process.execPath, ["--test", ...selected.map(name => join(output, `tests/core/${name}.test.js`))], { cwd: root, stdio: "inherit" });
    if (tests.error) throw tests.error;
    process.exitCode = tests.status ?? 1;
  }
} finally {
  // Remove only this runner's newly created and verified temporary directory.
  const local = relative(tempRoot, resolve(output));
  if (!local.startsWith("..") && dirname(resolve(output)) === tempRoot && basename(output).startsWith("burgundy-core-tests-")) rmSync(output, { recursive: true, force: true });
}
