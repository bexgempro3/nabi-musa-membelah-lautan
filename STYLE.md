# Style: Monumental Sacred Twilight CGI

## 1. Medium & Render Pipeline
- **Medium:** Three.js WebGL2 (`three`) with a layered transparent HTML5 Canvas 2D / DOM typography & subtitle overlay (`1280x720`, `24 fps`).
- **Render Passes:** Single WebGL2 HDR MSAA renderer (`SRGBColorSpace`, `ACESFilmicToneMapping`, `toneMappingExposure: 1.08`, `PCFSoftShadowMap` 2048px key directional shadow on tight shot frustums) -> `EffectComposer` (`HalfFloatType`, `samples: 4`) -> `RenderPass` -> restrained `UnrealBloomPass` (`threshold: 1.05`, `strength: 0.24`, `radius: 0.45`) -> `OutputPass`, composited beneath a crisp 2D title/caption layer.
- **Resolution & Frame Rate:** `1280x720` @ `24 fps`.
- **Visual Craft Standard:** Monumental sculpted realism built from beveled architectural and geological geometry, rich multi-channel procedural PBR textures (`map`, `roughnessMap`, `bumpMap`), dramatic warm-vs-cool chiaroscuro lighting, custom GLSL fluid/atmospheric shaders, and layered depth planes (silhouetted foreground framing, high-contrast midground hero, deep atmospheric horizon).

## 2. Color System
| Role | Hex | Usage & Coverage |
| :--- | :--- | :--- |
| Primary Background / Sky | `#0B1524` | Deep storm-indigo zenith grading through `#1B3B4B` coastal slate into `#E89B48` dawn horizon break |
| Shadow / Dark Anchor | `#070D14` | Abyssal sea troughs, basalt crevices, deep chariot/armor silhouettes |
| Midtone / Structure | `#3A352E` | Wet coastal basalt & seabed rock shelves; `#9C7A54` wind-rippled desert sand & canyon ridges |
| Hero Subject | `#C89B62` | Warm woven sandstone/ochre outer robes & `#784A26` carved wood against `#104E5B` turbulent teal water |
| Focal Accent / Light | `#FFD27D` | Breaking dawn sun shafts, lantern flames, warm rim highlights; `#B8F2E6` backlit jade water crests & foam |
| Typography / Caption | `#F7F1E3` | Warm ivory display titles & subtitles over `#070D14CC` soft scrim with `#E89B48` accent rule |

## 3. Surface, Material & Form Language
- **Geometry / Line Grammar:** Sculpted, Monumental silhouettes with clean chamfered/beveled edges (`ExtrudeGeometry` bevels, `LatheGeometry` profiles, multi-segment `TubeGeometry` limbs and flowing cloth ribbons). Avoid raw unsegmented cubes or smooth primitive spheres.
- **Surface Finish & Texture:** Deterministic seeded offscreen `<canvas>` PBR maps (`512x512`–`1024x1024`) generated once at init:
  - Wet stone/seabed: dark mineral noise + salt-vein speckles, high gloss `clearcoat: 0.82`, `clearcoatRoughness: 0.14` in wet zones vs matte `roughness: 0.88` on dry cliffs.
  - Desert sand: directional wind-ripple bump lines + warm granular color drift (`roughness: 0.92`).
  - Woven fabric: fine cross-hatch weave bump + `sheen: 0.55`, `sheenRoughness: 0.72` for warm rim scatter on robes and standards.
  - Cast bronze/metal: hammered micro-pitting + oxidized patina crevices (`metalness: 0.86`, `roughness: 0.34`).
  - Dynamic water: custom GLSL `ShaderMaterial` combining Gerstner/FBM wave displacement, Fresnel specular reflection, deep teal-to-emerald vertical absorption, scrolling caustic filaments, and frothy foam caps.
- **Scale & Detail Density:** Macro scale contrast between towering vertical environmental masses (`40–60m`) and human/vehicular scale (`1.7–2.2m`) anchored by medium architectural/geological ridges, articulated limbs, spoked wheels, and micro sea-spray/dust motes (`InstancedMesh`).

## 4. Lighting, Value & Atmosphere
- **Key / Fill / Rim Setup:** Strong warm-amber directional rim/key light (`#FFBE6B`, intensity `2.6–3.4`) slicing from low horizon angle (`12°–24°` elevation) against cool indigo-teal zenith sky fill (`#264C63`, intensity `0.75`) and custom `PMREMGenerator` twilight/dawn IBL dome (`emissiveIntensity > 2.2` horizon band) for wet specular highlights. Warm point lights (`#FF9E3D`) localized strictly to flame lanterns/torches.
- **Depth & Atmosphere:** Matching `FogExp2` (`#102331` in storm acts, warming to `#3A3839` / `#6E5641` at dawn break, density `0.0045–0.0085`), layered atmospheric mist sprites at high-energy water zones, and translucent additive light-shaft cones (`depthWrite: false`) on climax beats.
- **Post-FX Restraint:** Selective bloom strictly above `1.05` HDR threshold (highlights, foam glints, lantern cores, dawn break) so midtones and dark basalt stay razor-crisp without muddy haze or per-frame noise overlays.

## 5. Camera & Composition Grammar
- **Lens / Framing Set:** Epic wide establishing (`24mm`, `fov ~46°`) for scale contrast, natural narrative (`35–42mm`, `fov ~34°–38°`) for movement and ensemble blocking, and intimate heroic low-angle (`55–75mm`, `fov ~22°–28°`) for gesture anticipation and impact close-ups.
- **Motion Feel:** Heavy cinematic crane, dolly, and lateral tracking moves smoothed with cubic-bezier / damped quintic easing; subtle low-frequency handheld/wind tremor (`<= 0.03m`) reserved solely for seismic shockwaves and charging impact beats.

## 6. Typography & Subtitles
- **Fonts (Self-Hosted):** Display serif (`Cinzel-SemiBold`) + crisp humanist sans (`Inter-Medium`) loaded via `@font-face` from `assets/fonts/`.
- **Title & Caption Layout:** Opening title centered in upper negative sky space (`y: 14%–26%`, `letter-spacing: 0.14em`) with subtle fade-rise and thin `#E89B48` horizontal rule. Subtitles anchored bottom-center inside a `48px` safe margin, max 2 lines (`42` chars/line), warm `#F7F1E3` text on subtle blurred `#070D14BA` pill for effortless contrast over bright foam or dark rock.

## 7. Acoustic Aesthetic
- **Spatial Character:** Expansive coastal canyon and open-air storm reverb (`room(size=0.68, mix=0.28, damp=0.48)` on wide exteriors; tighter `size=0.45, mix=0.22` inside enclosed wet-wall corridor).
- **Sonic Palette:** Natural Indonesian dramatic narration (`Vindemiatrix` or `Gacrux`-class mature authority, warm grounded cadence) riding over a continuous stereo ocean-gale & surf ambience bed (CC0 real recordings), layered with physical-modeling sub-bass seismic impacts, resonant wood/stone strikes, cascading hydraulic water walls, and distant bronze wheel rumble (`dsp.py` + CC0 hybrids). Smooth look-ahead ducking (`amount=0.52`) beneath speech, punctuated by one deliberate 0.8s vacuum silence prior to the peak miracle impact.
