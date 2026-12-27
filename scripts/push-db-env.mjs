// Sends the DB_ settings from .env.local to Vercel (Production). Values are not printed.
// Run: node --env-file=.env.local scripts/push-db-env.mjs
import { execSync } from "node:child_process";

let failed = 0;
for (const name of ["DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"]) {
  const value = process.env[name];
  try {
    if (!value) throw new Error("missing");
    execSync(`vercel env add ${name} production --force`, { input: value, stdio: ["pipe", "inherit", "inherit"] });
  } catch {
    failed++;
    console.error(`Failed: ${name}`);
  }
}
console.log(`Finished: ${5 - failed} saved, ${failed} failed.`);
