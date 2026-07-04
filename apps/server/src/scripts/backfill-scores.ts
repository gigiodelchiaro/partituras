/**
 * One-off backfill: re-optimise existing score PDFs to black/white in place.
 * Re-runs the upload optimiser (grayscale for engraved, 1-bit CCITT G4 for
 * raster) over every stored PDF asset and replaces the file only when the
 * result is smaller — so it can never make a file worse.
 *
 * Dry-run by default (reports what it *would* do). Pass --apply to write.
 * Back up first; this rewrites stored assets.
 *
 *   bun run apps/server/src/scripts/backfill-scores.ts            # dry-run
 *   bun run apps/server/src/scripts/backfill-scores.ts --apply    # commit
 */
import { stat, rename, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { eq } from "drizzle-orm";
import { db } from "../db/client.ts";
import { assets } from "../db/schema.ts";
import { absolutePath } from "../lib/storage.ts";
import { optimizeScorePdf } from "../lib/media.ts";

const apply = process.argv.includes("--apply");
const fmt = (n: number) => `${(n / 1024).toFixed(0)} KB`;

const rows = await db.select().from(assets).where(eq(assets.kind, "pdf"));
console.log(`${rows.length} score PDF(s) found. Mode: ${apply ? "APPLY" : "dry-run"}\n`);

let before = 0;
let after = 0;
let shrunk = 0;

for (const a of rows) {
  const src = absolutePath(a.storagePath);
  if (!existsSync(src)) {
    console.log(`skip  ${a.filename} (file missing)`);
    continue;
  }
  const tmp = join(tmpdir(), `backfill-${a.id}.pdf`);
  const srcBytes = (await stat(src)).size;
  before += srcBytes;
  try {
    await optimizeScorePdf(src, tmp);
    const outBytes = (await stat(tmp)).size;
    if (outBytes < srcBytes) {
      const pct = (((srcBytes - outBytes) / srcBytes) * 100).toFixed(0);
      console.log(`${apply ? "save " : "would"} ${a.filename}: ${fmt(srcBytes)} → ${fmt(outBytes)} (-${pct}%)`);
      shrunk++;
      after += outBytes;
      if (apply) {
        await rename(tmp, src).catch(async () => {
          await Bun.write(src, Bun.file(tmp));
          await unlink(tmp);
        });
        await db.update(assets).set({ sizeBytes: outBytes }).where(eq(assets.id, a.id));
      } else {
        await unlink(tmp).catch(() => {});
      }
    } else {
      console.log(`keep  ${a.filename}: optimised (${fmt(outBytes)}) not smaller than current (${fmt(srcBytes)})`);
      after += srcBytes;
      await unlink(tmp).catch(() => {});
    }
  } catch (e) {
    console.log(`error ${a.filename}: ${(e as Error).message.split("\n")[0]}`);
    after += srcBytes;
    await unlink(tmp).catch(() => {});
  }
}

console.log(
  `\n${shrunk}/${rows.length} would shrink. Total ${fmt(before)} → ${fmt(after)} ` +
    `(-${before ? (((before - after) / before) * 100).toFixed(0) : 0}%).` +
    (apply ? " Applied." : " Dry-run — re-run with --apply to commit."),
);
