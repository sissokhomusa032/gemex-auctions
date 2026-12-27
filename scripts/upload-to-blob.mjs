// Uploads the files in storage/ to the public Blob store, keeping the same names as in the database.
// Run from the project folder: node --env-file=.env.local scripts/upload-to-blob.mjs
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { put } from "@vercel/blob";

// The SDK finds the credentials itself: BLOB_STORE_ID with VERCEL_OIDC_TOKEN, or BLOB_READ_WRITE_TOKEN.

const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm" };
const root = path.join(process.cwd(), "storage");
let done = 0;
let failed = 0;

for (const item of await readdir(root, { recursive: true, withFileTypes: true })) {
  const file = path.join(item.parentPath, item.name);
  const name = path.relative(root, file).split(path.sep).join("/");
  const contentType = TYPES[path.extname(item.name).toLowerCase()];
  if (!item.isFile() || !contentType || name.startsWith("tmp/")) continue;
  try {
    // allowOverwrite makes it safe to run the script again.
    const blob = await put(name, await readFile(file), { access: "public", contentType, addRandomSuffix: false, allowOverwrite: true });
    console.log("Uploaded", name, blob.url);
    done++;
  } catch (error) {
    console.error("Failed", name, error.message);
    failed++;
  }
}
console.log(`Finished: ${done} uploaded, ${failed} failed.`);
