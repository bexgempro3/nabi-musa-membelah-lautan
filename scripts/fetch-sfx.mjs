#!/usr/bin/env node
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";

const TARGETS = [
  {
    out: "assets/sfx/ocean_waves.wav",
    queries: ["ocean storm waves", "ocean waves", "sea waves"],
    maxDur: 45,
    trim: "0:22",
  },
  {
    out: "assets/sfx/desert_wind.wav",
    queries: ["desert wind", "wind howl", "strong wind"],
    maxDur: 40,
    trim: "0:18",
  },
  {
    out: "assets/sfx/wave_crash.wav",
    queries: ["wave crash", "ocean crash", "surf wave"],
    maxDur: 18,
    trim: "0:6",
  },
  {
    out: "assets/sfx/waterfall_roar.wav",
    queries: ["waterfall roar", "waterfall", "rushing water"],
    maxDur: 30,
    trim: "0:12",
  },
  {
    out: "assets/sfx/horse_gallop.wav",
    queries: ["horse gallop", "horses running", "gallop"],
    maxDur: 20,
    trim: "0:8",
  },
  {
    out: "assets/sfx/thunder_clap.wav",
    queries: ["thunder clap", "thunder", "thunderstorm"],
    maxDur: 20,
    trim: "0:8",
  },
  {
    out: "assets/sfx/footsteps_gravel.wav",
    queries: ["footsteps gravel", "footsteps stone", "walking gravel"],
    maxDur: 20,
    trim: "0:8",
  },
  {
    out: "assets/sfx/calm_waves.wav",
    queries: ["calm waves", "beach waves", "gentle ocean"],
    maxDur: 35,
    trim: "0:14",
  },
];

for (const item of TARGETS) {
  if (fs.existsSync(item.out)) {
    console.log(`[fetch-sfx] cached: ${item.out}`);
    continue;
  }
  let ok = false;
  for (const q of item.queries) {
    try {
      execFileSync(
        "node",
        ["scripts/sfx.mjs", "get", q, "--max-dur", String(item.maxDur), "--trim", item.trim, "--out", item.out],
        { stdio: "inherit" }
      );
      ok = true;
      break;
    } catch {
      console.warn(`[fetch-sfx] query "${q}" yielded no match, trying fallback...`);
    }
  }
  if (!ok) {
    console.warn(`[fetch-sfx] skipping ${item.out}; DSP fallback in audio/mix.py will handle it.`);
  }
}
