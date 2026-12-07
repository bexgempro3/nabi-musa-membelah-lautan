#!/usr/bin/env node
import * as fs from "node:fs";
import * as path from "node:path";
import { spawn } from "node:child_process";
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
  const startFrame = Number(flags.start ?? 0);
  const endFrame = Number(flags.end);
  const fps = Number(flags.fps || 24);
  const crf = String(flags.crf ?? 22);
  const preset = String(flags.preset || "fast");
  const { width, height } = parseSize(flags.size || "1280x720");
  const outPath = path.resolve(flags.out || path.join(filmDir, "out/chunk.mp4"));

  if (!Number.isInteger(startFrame) || !Number.isInteger(endFrame) || endFrame <= startFrame) {
    throw new Error(`Invalid frame range start=${startFrame} end=${endFrame}`);
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const playwright = loadPlaywright(filmDir);
  const srv = await startServer(filmDir);
  const ctx = await openFilmPage(playwright, srv.url, {
    width,
    height,
    angle: flags.angle,
    query: flags.q || "",
  });

  const ff = spawn(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-c:v",
      "mjpeg",
      "-i",
      "-",
      "-c:v",
      "libx264",
      "-preset",
      preset,
      "-crf",
      crf,
      "-pix_fmt",
      "yuv420p",
      "-g",
      String(fps),
      "-movflags",
      "+faststart",
      outPath,
    ],
    { stdio: ["pipe", "inherit", "inherit"] }
  );

  let ffErr = null;
  const closed = new Promise((resolve) => {
    ff.on("error", (e) => {
      ffErr = e;
      resolve(-1);
    });
    ff.on("close", (code) => resolve(code));
  });
  ff.stdin.on("error", () => {
    ffErr ??= new Error("ffmpeg stdin closed early");
  });

  const t0 = Date.now();
  const total = endFrame - startFrame;
  try {
    for (let f = startFrame; f < endFrame && !ffErr; f++) {
      await ctx.page.evaluate(async (sec) => {
        await window.render(sec);
      }, f / fps);
      if (ctx.getFatal()) throw ctx.getFatal();

      const buf = await ctx.page.screenshot({ type: "jpeg", quality: 95 });
      if (ffErr) break;
      if (!ff.stdin.write(buf)) {
        await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), closed]);
      }

      const done = f - startFrame + 1;
      if (done % 30 === 0 || f === endFrame - 1) {
        const lost = await ctx.glLost();
        if (lost) throw new Error(`WebGL context lost (${lost}) near frame ${f}`);
        console.log(`Chunk [${startFrame}..${endFrame}) ${done}/${total} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      }
    }
  } finally {
    ff.stdin.end();
    const code = await closed;
    await ctx.close();
    await srv.close();
    if (ffErr || code !== 0) {
      throw ffErr || new Error(`ffmpeg exited with code ${code}`);
    }
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
