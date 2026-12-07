#!/usr/bin/env node
import * as fs from "node:fs";
import { execFileSync, spawn } from "node:child_process";

function runFfmpegCapture(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    p.stderr.on("data", (d) => (stderr += d.toString("utf8")));
    p.on("error", reject);
    p.on("close", (code) => {
      if (code === 0) resolve(stderr);
      else reject(new Error(`ffmpeg exited ${code}:\n${stderr.slice(-800)}`));
    });
  });
}

async function main() {
  const [videoPath, audioPath, finalPath] = process.argv.slice(2);
  const lufs = -14;
  if (!videoPath || !audioPath || !finalPath) {
    throw new Error("Usage: node mux.mjs <video.mp4> <audio.wav> <out.mp4>");
  }
  if (!fs.existsSync(audioPath)) throw new Error(`Missing audio: ${audioPath}`);

  let af = "aformat=sample_rates=48000:channel_layouts=stereo,apad";
  const stderr = await runFfmpegCapture([
    "-hide_banner",
    "-i",
    audioPath,
    "-af",
    `loudnorm=I=${lufs}:TP=-1.0:LRA=11:print_format=json`,
    "-f",
    "null",
    "-",
  ]);
  const match = stderr.match(/\{\s*"input_i"[\s\S]*?\}/);
  if (match) {
    const m = JSON.parse(match[0]);
    if (Number.isFinite(Number(m.input_i)) && Number(m.input_i) > -70) {
      af =
        `loudnorm=I=${lufs}:TP=-1.0:LRA=11:linear=true` +
        `:measured_I=${m.input_i}:measured_TP=${m.input_tp}` +
        `:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}` +
        `:offset=${m.target_offset},aformat=sample_rates=48000:channel_layouts=stereo,apad`;
    }
  }

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-i",
      videoPath,
      "-i",
      audioPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "copy",
      "-af",
      af,
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-shortest",
      "-movflags",
      "+faststart",
      finalPath,
    ],
    { stdio: "inherit" }
  );
  console.log(`Muxed -> ${finalPath}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
