import { createJiti } from "jiti";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const stub = path.join(os.tmpdir(), "gemex-server-only-stub.mjs");
fs.writeFileSync(stub, "export default {};\n");

const jiti = createJiti(import.meta.url, {
  alias: { "server-only": stub, "@": root },
  interopDefault: true,
});
const bids = await jiti.import(path.join(root, "lib/bids.ts"));
console.log("bids exports:", Object.keys(bids));
