#!/usr/bin/env python3
"""
Event-synced 3-stem hybrid audio mix for Nabi Musa Membelah Lautan.
Blends Gemini Indonesian narration, CC0 real-world recordings, and physical-modeling DSP.
"""

import json
import os
import sys
import numpy as np

sys.path.insert(0, os.path.abspath("scripts"))
from dsp import (
    SR,
    add,
    bp,
    brown,
    bus,
    compress,
    duck,
    env_ar,
    env_exp,
    fade,
    hp,
    limit,
    load_wav,
    lp,
    make_rng,
    modal,
    norm,
    noise,
    pink,
    room,
    samples,
    save_wav,
    stereo_wide,
    sweep,
    swept_bp,
    time_axis,
)

LEAD_IN = 0.35


def load_sfx_safe(rel_path: str, pitch: float = 1.0, hp_cut: float = 65.0) -> np.ndarray | None:
    if not os.path.exists(rel_path):
        return None
    try:
        sig = load_wav(rel_path, target_sr=SR, mono=False, pitch=pitch)
        if sig.ndim == 1:
            sig = np.stack([sig, sig], axis=1)
        sig = hp(sig, hp_cut)
        return fade(sig, 0.02, 0.04)
    except Exception as exc:
        print(f"[mix] warning loading {rel_path}: {exc}")
        return None


def tile_bed(sig: np.ndarray, total_dur: float, xf_sec: float = 0.8) -> np.ndarray:
    n_total = samples(total_dur)
    out = np.zeros((n_total, 2), dtype=np.float64)
    if len(sig) < SR:
        return out
    xf = min(int(xf_sec * SR), len(sig) // 4)
    step = max(1, len(sig) - xf)
    pos = 0
    while pos < n_total:
        chunk = sig.copy()
        chunk = fade(chunk, xf / SR, xf / SR)
        end = min(n_total, pos + len(chunk))
        out[pos:end] += chunk[: end - pos]
        pos += step
    return out


def build_event_sound(e: dict, rng: np.random.Generator) -> np.ndarray | None:
    etype = e.get("type", "")
    pitch = float(rng.uniform(0.93, 1.07))

    if etype == "scene_shore_open":
        dur = 3.2
        t = time_axis(dur)
        swell = swept_bp(brown(dur, rng), 90.0 + 140.0 * np.sin(np.pi * t / dur)) * env_ar(dur, 0.25, 1.4)
        base = load_sfx_safe("assets/sfx/wave_crash.wav", pitch=0.95)
        if base is not None:
            sig = norm(base[: samples(dur), 0]) * 0.6 + norm(swell) * 0.4
            return fade(sig, 0.05, 0.4)
        return fade(norm(swell) * 0.75, 0.05, 0.4)

    if etype == "surf_crash":
        dur = 2.6
        t = time_axis(dur)
        sub = sweep(88.0 * np.exp(-t * 1.1) + 26.0) * env_exp(dur, 0.42)
        spray = hp(pink(dur, rng), 1100.0) * env_ar(dur, 0.08, 1.1)
        dsp_crash = norm(sub * 0.55 + spray * 0.45)
        cc0 = load_sfx_safe("assets/sfx/wave_crash.wav", pitch=pitch)
        if cc0 is not None:
            n = min(len(cc0), samples(dur))
            mix_sig = dsp_crash.copy()
            mix_sig[:n] = 0.55 * norm(cc0[:n, 0]) + 0.45 * dsp_crash[:n]
            return fade(mix_sig, 0.02, 0.35)
        return fade(dsp_crash, 0.02, 0.35)

    if etype in ("chariot_charge", "chariot_rumble_peak", "chariot_seabed_enter"):
        dur = 4.2
        t = time_axis(dur)
        # Rhythmic wheel & hoof impacts + bronze rattle + dust rush
        impulses = np.zeros(samples(dur), dtype=np.float64)
        step_dt = 0.21 if etype != "chariot_rumble_peak" else 0.16
        cur = 0.04
        while cur < dur - 0.15:
            idx = int(cur * SR)
            impulses[idx] = rng.uniform(0.65, 1.0)
            cur += step_dt * rng.uniform(0.88, 1.12)
        wood_rattle = modal(impulses, [(88.0, 0.05, 1.0), (195.0, 0.035, 0.65), (410.0, 0.02, 0.35)], tail_sec=0.25)[: samples(dur)]
        bronze_jingle = modal(impulses, [(1280.0, 0.04, 0.3), (2440.0, 0.025, 0.2)], tail_sec=0.2)[: samples(dur)]
        dust = swept_bp(pink(dur, rng), 180.0 + 380.0 * np.sin(np.pi * t / dur)) * env_ar(dur, 0.3, 1.1)
        dsp_chariot = norm(wood_rattle * 0.55 + bronze_jingle * 0.25 + dust * 0.45)
        cc0 = load_sfx_safe("assets/sfx/horse_gallop.wav", pitch=pitch)
        if cc0 is not None:
            n = min(len(cc0), samples(dur))
            out = dsp_chariot * 0.5
            out[:n] += norm(cc0[:n, 0]) * 0.65
            return fade(norm(out), 0.12, 0.5)
        return fade(dsp_chariot, 0.12, 0.5)

    if etype == "lantern_panic":
        dur = 2.5
        t = time_axis(dur)
        wind_gust = swept_bp(pink(dur, rng), 280.0 + 480.0 * np.sin(np.pi * t / dur)) * env_ar(dur, 0.35, 0.9)
        return fade(norm(wind_gust) * 0.65, 0.08, 0.35)

    if etype == "musa_step_forward":
        dur = 2.6
        imp = np.zeros(samples(dur), dtype=np.float64)
        for st in (0.15, 0.95, 1.75):
            imp[int(st * SR)] = 1.0
        steps = modal(imp, [(92.0, 0.05, 1.0), (240.0, 0.03, 0.4)], tail_sec=0.2)[: samples(dur)]
        cloth = bp(pink(dur, rng), 350.0, 1400.0) * env_ar(dur, 0.2, 0.8) * 0.35
        cc0 = load_sfx_safe("assets/sfx/footsteps_gravel.wav", pitch=0.92)
        sig = norm(steps + cloth)
        if cc0 is not None:
            n = min(len(cc0), samples(dur))
            sig[:n] = 0.55 * norm(cc0[:n, 0]) + 0.45 * sig[:n]
        return fade(sig * 0.72, 0.04, 0.25)

    if etype in ("staff_raise", "staff_close_cue"):
        dur = 2.1
        t = time_axis(dur)
        air_swirl = swept_bp(pink(dur, rng), 210.0 + 780.0 * (t / dur) ** 1.4) * env_ar(dur, 0.35, 0.45)
        wood_hum = modal(air_swirl * 0.2, [(190.0, 0.25, 0.6), (380.0, 0.14, 0.35)], tail_sec=0.4)[: samples(dur)]
        return fade(norm(air_swirl * 0.7 + wood_hum * 0.5) * 0.78, 0.05, 0.25)

    if etype == "silence_drop":
        dur = 0.85
        t = time_axis(dur)
        drop_whoosh = swept_bp(brown(dur, rng), 460.0 * np.exp(-t * 2.5) + 55.0) * (1.0 - t / dur) ** 1.8
        return fade(norm(drop_whoosh) * 0.52, 0.03, 0.18)

    if etype == "staff_strike":
        dur = 2.8
        t = time_axis(dur)
        # 1) Crisp basalt & wood impact transient
        imp = np.zeros(samples(0.4), dtype=np.float64)
        imp[: samples(0.012)] = hp(noise(0.012, rng), 1300.0) * env_exp(0.012, 0.003)
        stone_ring = modal(imp, [(138.0, 0.32, 1.0), (365.0, 0.18, 0.75), (890.0, 0.09, 0.45)], tail_sec=1.5)
        # 2) Seismic shockwave sub-boom
        sub_boom = sweep(128.0 * np.exp(-t * 2.4) + 27.0) * env_exp(dur, 0.72)
        air_burst = swept_bp(pink(dur, rng), 140.0 + 1800.0 * np.exp(-t * 2.8)) * env_exp(dur, 0.45)
        dsp_hit = np.zeros(samples(dur), dtype=np.float64)
        n_ring = min(len(stone_ring), len(dsp_hit))
        dsp_hit[:n_ring] += norm(stone_ring[:n_ring]) * 0.65
        dsp_hit += sub_boom * 0.85 + norm(air_burst) * 0.45
        cc0 = load_sfx_safe("assets/sfx/thunder_clap.wav", pitch=0.95)
        if cc0 is not None:
            n = min(len(cc0), samples(dur))
            dsp_hit[:n] += norm(cc0[:n, 0]) * 0.42
        return fade(norm(dsp_hit), 0.002, 0.35)

    if etype in ("sea_split_roar", "walls_rise_peak"):
        dur = 5.4
        t = time_axis(dur)
        swell_f = 95.0 + 420.0 * np.sin(np.pi * np.clip(t / dur, 0, 1))
        roar_dsp = swept_bp(brown(dur, rng), swell_f) * env_ar(dur, 0.35, 1.5)
        sub_rumble = sweep(52.0 + 18.0 * np.sin(t * 1.4)) * env_ar(dur, 0.4, 1.6) * 0.45
        sig = norm(roar_dsp * 0.75 + sub_rumble)
        cc0 = load_sfx_safe("assets/sfx/waterfall_roar.wav", pitch=pitch)
        if cc0 is not None:
            tiled = tile_bed(cc0, dur, 0.5)[:, 0]
            sig = norm(sig * 0.45 + norm(tiled) * 0.65 * env_ar(dur, 0.3, 1.2))
        return stereo_wide(fade(sig, 0.15, 0.6), delay_ms=14.0)

    if etype in ("caravan_march", "water_wall_drone"):
        dur = 4.6
        imp = np.zeros(samples(dur), dtype=np.float64)
        cur = 0.08
        while cur < dur - 0.15:
            imp[int(cur * SR)] = rng.uniform(0.45, 0.95)
            cur += rng.uniform(0.18, 0.29)
        steps = modal(imp, [(115.0, 0.04, 0.8), (280.0, 0.025, 0.5)], tail_sec=0.15)[: samples(dur)]
        wall_hiss = bp(pink(dur, rng), 150.0, 1450.0) * env_ar(dur, 0.4, 0.9)
        sig = norm(steps * 0.45 + wall_hiss * 0.55)
        cc0_steps = load_sfx_safe("assets/sfx/footsteps_gravel.wav", pitch=pitch)
        if cc0_steps is not None:
            n = min(len(cc0_steps), samples(dur))
            sig[:n] += norm(cc0_steps[:n, 0]) * 0.45
        return stereo_wide(fade(norm(sig) * 0.72, 0.2, 0.5), delay_ms=11.0)

    if etype == "sea_collapse_boom":
        dur = 4.8
        t = time_axis(dur)
        sub_slam = sweep(138.0 * np.exp(-t * 1.8) + 24.0) * env_exp(dur, 0.95)
        deluge = lp(pink(dur, rng), 1850.0) * env_ar(dur, 0.12, 2.2)
        sig = norm(sub_slam * 0.72 + norm(deluge) * 0.65)
        cc0_th = load_sfx_safe("assets/sfx/thunder_clap.wav", pitch=0.88)
        cc0_wf = load_sfx_safe("assets/sfx/waterfall_roar.wav", pitch=0.90)
        if cc0_th is not None:
            n = min(len(cc0_th), samples(dur))
            sig[:n] += norm(cc0_th[:n, 0]) * 0.50
        if cc0_wf is not None:
            n = min(len(cc0_wf), samples(dur))
            sig[:n] += norm(cc0_wf[:n, 0]) * 0.55 * env_ar(n / SR, 0.08, 1.4)
        return stereo_wide(fade(norm(sig), 0.02, 0.7), delay_ms=16.0)

    if etype == "dawn_calm_transition":
        dur = 6.5
        breeze = bp(pink(dur, rng), 180.0, 620.0) * env_ar(dur, 0.8, 1.5) * 0.35
        cc0 = load_sfx_safe("assets/sfx/calm_waves.wav", pitch=0.98)
        if cc0 is not None:
            bed = tile_bed(cc0, dur, 0.6)[:, 0]
            return stereo_wide(fade(norm(bed * 0.75 + breeze) * 0.7, 0.5, 1.2), delay_ms=13.0)
        return stereo_wide(fade(norm(breeze) * 0.55, 0.5, 1.2), delay_ms=13.0)

    return None


def build_living_ambience(dur: float, rng: np.random.Generator) -> np.ndarray:
    n = samples(dur)
    t = time_axis(dur)

    # Storm bed: ocean storm + desert wind + sub brown swell
    storm_dsp = stereo_wide(
        norm(lp(brown(dur, rng), 260.0) * 0.55 + bp(pink(dur, rng), 180.0, 950.0) * 0.45),
        delay_ms=15.0,
    )
    cc0_ocean = load_sfx_safe("assets/sfx/ocean_waves.wav", pitch=0.96, hp_cut=55.0)
    cc0_wind = load_sfx_safe("assets/sfx/desert_wind.wav", pitch=1.02, hp_cut=75.0)

    storm_bed = storm_dsp * 0.45
    if cc0_ocean is not None:
        storm_bed += norm(tile_bed(cc0_ocean, dur, 1.0)) * 0.55
    if cc0_wind is not None:
        storm_bed += norm(tile_bed(cc0_wind, dur, 0.9)) * 0.40

    # Dawn calm bed
    calm_dsp = stereo_wide(norm(bp(pink(dur, rng), 140.0, 520.0)) * 0.35, delay_ms=12.0)
    cc0_calm = load_sfx_safe("assets/sfx/calm_waves.wav", pitch=1.0, hp_cut=50.0)
    calm_bed = norm(tile_bed(cc0_calm, dur, 0.9)) * 0.70 if cc0_calm is not None else calm_dsp

    # Crossfade storm -> dawn smoothly around t = 75..79s
    dawn_blend = np.clip((t - 75.0) / 4.2, 0.0, 1.0)[:, None]
    bed = norm(storm_bed) * (1.0 - dawn_blend) + norm(calm_bed) * dawn_blend * 0.72

    # Intentional dramatic 0.8s vacuum silence dip right before staff_strike (t=38.55..39.40s)
    silence_env = np.ones(n, dtype=np.float64)
    fade_dn = np.clip((t - 38.25) / 0.35, 0.0, 1.0)
    fade_up = np.clip((t - 39.45) / 0.18, 0.0, 1.0)
    in_dip = fade_dn * (1.0 - fade_up)
    silence_env -= 0.94 * in_dip
    bed *= silence_env[:, None]

    return fade(bed, 0.25, 1.2)


def main():
    ev_data = json.load(open("audio/events.json", encoding="utf-8"))
    dur = float(ev_data["dur"])
    ev_list = ev_data["ev"]
    rng = make_rng(2026)

    vo = bus(dur)
    fx = bus(dur)

    # 1. Narration stem
    narr = compress(load_wav("audio/narration.wav", target_sr=SR, mono=True), threshold=0.28, ratio=3.0)
    add(vo, narr, at_sec=LEAD_IN, gain=0.95, pan=0.0)

    # 2. Event-synced hybrid foley stem
    matched = 0
    for e in ev_list:
        sig = build_event_sound(e, rng)
        if sig is not None:
            matched += 1
            pan = float(e.get("pan", rng.uniform(-0.28, 0.28)))
            gain = float(e.get("v", 1.0)) * 0.62
            add(fx, sig, at_sec=float(e["t"]), gain=gain, pan=pan)
    fx = room(fx, size=0.50, mix=0.22, damp=0.52)

    # 3. Living stereo ambience bed ducked smoothly under voice
    amb_bed = build_living_ambience(dur, rng)
    amb = duck(amb_bed * 0.26, vo, amount=0.52, threshold=0.02, hold=0.22, smooth=0.18)

    mix = limit(vo + fx + amb, ceiling=0.94)
    save_wav("audio/mix.wav", mix, SR)

    db = lambda b: 20.0 * np.log10(np.sqrt(np.mean(b ** 2)) + 1e-9)
    print(f"events {matched}/{len(ev_list)} | vo {db(vo):.1f}dB | fx {db(fx):.1f}dB | amb {db(amb):.1f}dB")


if __name__ == "__main__":
    main()
