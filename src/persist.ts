// Keeps the demo's approvals across reloads on Vercel.
// Each function instance has its own /tmp, so the shop database is also kept as one private file in
// Vercel Blob: every API call first checks it is up to date (a cheap ETag check), and every change saves it.
// Without a Blob token (local runs, tests) this does nothing.
import fs from "node:fs";
import { get, put } from "@vercel/blob";
import { dbPath, getDb, reloadDb } from "./db.js";

const KEY = "mai-shago/shop.db";
let etag: string | null = null;
let chain: Promise<unknown> = Promise.resolve();

export const persistOn = () => !!process.env.BLOB_READ_WRITE_TOKEN && dbPath() !== ":memory:";

// One Blob call at a time per instance, so a save never races a load.
function serial(f: () => Promise<void>): Promise<void> {
  const p = chain.then(f, f);
  chain = p.catch(() => {});
  return p;
}

async function saveNow() {
  const r = await put(KEY, getDb().serialize(), {
    access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/x-sqlite3",
  });
  etag = r.etag;
}

/** Load the newest saved shop if another instance changed it since we last looked. */
export function sync(): Promise<void> {
  if (!persistOn()) return Promise.resolve();
  return serial(async () => {
    try {
      const r = await get(KEY, { access: "private", useCache: false, ...(etag ? { ifNoneMatch: etag } : {}) });
      if (!r) { await saveNow(); return; }          // nothing saved yet: share this instance's fresh shop
      if (r.statusCode === 304) return;
      const buf = Buffer.from(await new Response(r.stream).arrayBuffer());
      reloadDb(() => {
        for (const s of ["", "-wal", "-shm"]) fs.rmSync(dbPath() + s, { force: true });
        fs.writeFileSync(dbPath(), buf);
      });
      etag = r.blob.etag;
    } catch (e) { console.error("blob sync failed, using this instance's copy", e); }
  });
}

/** Save the shop after a change. */
export function save(): Promise<void> {
  if (!persistOn()) return Promise.resolve();
  return serial(async () => {
    try { await saveNow(); } catch (e) { console.error("blob save failed", e); }
  });
}
