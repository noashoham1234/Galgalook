/**
 * Converts the Hebrew Heebo fonts (WOFF, from @fontsource/heebo) to TTF for
 * the PDF labels (jsPDF embeds TrueType only). Run once after a font update:
 *
 *   node apps/web/scripts/woff-to-ttf.ts
 *
 * Output: apps/web/src/assets/fonts/heebo-hebrew-<weight>.ttf (SIL Open Font
 * License, see OFL.txt next to them). WOFF 1.0 = the TrueType tables, each
 * optionally zlib-compressed; we only unpack them into a plain sfnt file.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export function woffToTtf(woff: Buffer): Buffer {
  if (woff.toString('ascii', 0, 4) !== 'wOFF') throw new Error('Not a WOFF 1.0 file');
  const flavor = woff.readUInt32BE(4);
  const numTables = woff.readUInt16BE(12);
  const tables: Array<{ tag: string; checksum: number; data: Buffer }> = [];
  for (let i = 0; i < numTables; i++) {
    const entry = 44 + i * 20;
    const tag = woff.toString('ascii', entry, entry + 4);
    const offset = woff.readUInt32BE(entry + 4);
    const compLength = woff.readUInt32BE(entry + 8);
    const origLength = woff.readUInt32BE(entry + 12);
    const checksum = woff.readUInt32BE(entry + 16);
    const raw = woff.subarray(offset, offset + compLength);
    const data = compLength < origLength ? inflateSync(raw) : Buffer.from(raw);
    if (data.length !== origLength) throw new Error(`Table ${tag}: wrong length`);
    tables.push({ tag, checksum, data });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));

  const pow = 2 ** Math.floor(Math.log2(numTables));
  const header = Buffer.alloc(12 + numTables * 16);
  header.writeUInt32BE(flavor, 0);
  header.writeUInt16BE(numTables, 4);
  header.writeUInt16BE(pow * 16, 6);
  header.writeUInt16BE(Math.log2(pow), 8);
  header.writeUInt16BE(numTables * 16 - pow * 16, 10);

  const chunks: Buffer[] = [header];
  let offset = header.length;
  tables.forEach((t, i) => {
    const entry = 12 + i * 16;
    header.write(t.tag, entry, 'ascii');
    header.writeUInt32BE(t.checksum, entry + 4);
    header.writeUInt32BE(offset, entry + 8);
    header.writeUInt32BE(t.data.length, entry + 12);
    const padded = Buffer.alloc((t.data.length + 3) & ~3);
    t.data.copy(padded);
    chunks.push(padded);
    offset += padded.length;
  });
  return Buffer.concat(chunks);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const require = createRequire(import.meta.url);
  const pkgDir = dirname(require.resolve('@fontsource/heebo/package.json'));
  const outDir = fileURLToPath(new URL('../src/assets/fonts/', import.meta.url));
  mkdirSync(outDir, { recursive: true });
  for (const weight of [400, 700]) {
    const woff = readFileSync(join(pkgDir, 'files', `heebo-hebrew-${weight}-normal.woff`));
    writeFileSync(join(outDir, `heebo-hebrew-${weight}.ttf`), woffToTtf(woff));
  }
  copyFileSync(join(pkgDir, 'LICENSE'), join(outDir, 'OFL.txt'));
  console.log(`Fonts written to ${outDir}`);
}
