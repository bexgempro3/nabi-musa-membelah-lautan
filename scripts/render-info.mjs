#!/usr/bin/env node
import * as path from "node:path";
import { loadPlaywright, openFilmPage, parseSize, startServer } from "./_page.mjs";

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      const isBool = !next || next.startsWith("--");
      flags[k] = isBool ? true : next;
      if (!isBool) i++;
    } else {
      pos.push(a);
    }
  }
  return { flags, pos };
}

async function main() {
  const { flags, pos } = parseArgs(process.argv.slice(2));
  const filmDir = path.resolve(pos[0] || ".");
  const fps = Number(flags.fps || 24);
  const maxChunks = Math.max(1, Math.min(16, Number(flags["max-chunks"] || 16)));
  const { width, height } = parseSize(flags.size || "1280x720");

  const playwright = loadPlaywright(filmDir);
  const srv = await startServer(filmDir);
  const ctx = await openFilmPage(playwright, srv.url, {
    width,
    height,
    angle: flags.angle,
    quiet: true,
  });

  try {
    const dur = await ctx.page.evaluate(() => Number(window.DUR));
    if (!Number.isFinite(dur) || dur <= 0) {
      throw new Error("window.DUR must be > 0");
    }
    const totalFrames = Math.max(1, Math.ceil(dur * fps));
    const nChunks = Math.min(maxChunks, totalFrames);
    const base = Math.floor(totalFrames / nChunks);
    const rem = totalFrames % nChunks;
    const chunks = [];
    let cursor = 0;
    for (let i = 0; i < nChunks; i++) {
      const count = base + (i < rem ? 1 : 0);
      chunks.push({
        id: String(i).padStart(2, "0"),
        start: cursor,
        end: cursor + count,
      });
      cursor += count;
    }
    console.log(JSON.stringify({ dur, fps, totalFrames, chunks }));
  } finally {
    await ctx.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
