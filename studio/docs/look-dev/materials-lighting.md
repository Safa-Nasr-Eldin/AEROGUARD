# Phase 1A materials and lighting

Sources: [materials.py](../../assets/blender/ag_engine/materials.py), [textures.py](../../assets/blender/ag_engine/textures.py), [lighting.py](../../assets/blender/ag_engine/lighting.py). Every map is generated: seeded, FFT-filtered noise and analytic patterns at 1024², with no downloaded texture or HDRI. All shading uses glTF-compatible Principled BSDF nodes (base colour, ORM with G = roughness and B = metalness, and a tangent-space OpenGL normal map), so the same material reaches Cycles and three.js.

## Six material families, tested on real parts

| # | Family (glTF material) | Base colour | Metal | Roughness (mean ± authored variation) | Normal strength | Detail | Tested on |
|---|---|---|---|---|---|---|---|
| 1 | Brushed titanium `AG_Titanium_Brushed` | #C9C2B8 | 1 | 0.26 + 0.018·streak + 0.02·patch | 0.25 | anisotropic-looking brushing via streaked normal and roughness | fan blades, disk, spinner fairing (`mat_titanium`) |
| 2 | Compressor steel `AG_Steel_Compressor` | #BDBDB8 | 1 | 0.30 + 0.02·fine + 0.012·patch | 0.25 | fine grind | HPC stage 3 blades and vanes, OGVs (`mat_steel`) |
| 3 | Nickel superalloy `AG_Nickel_Superalloy` (+ liner variant `AG_Nickel_Liner`) | #B9B3AA (liner: illustrative heat ramp on HeatUV) | 1 | 0.38 + 0.010·mottle + 0.015·grain (liner 0.42 + effusion holes) | 0.25 (liner 0.6) | cast mottle; liner effusion-hole field | combustor cases and flanges, liners (`mat_nickel`) |
| 4 | Ceramic TBC `AG_Ceramic_TBC` | #CFC8B8 + colour map | 0 | 0.74 ± 0.05 | 0.5 | sprayed-coat grain | dome heat shields (`mat_tbc`) |
| 5 | Composite case `AG_Composite_Case` | #16191A + twill colour map | 0 | 0.42 ± 0.05 per tow | 0.45 | 2×2 twill weave | fan case and ribs (`mat_composite`) |
| 6 | Satin paint `AG_Paint_Satin_Graphite` / `_Light` | #3B3E3F / #B9B9B3 | 0 | 0.38 ± 0.02 | 0.07 | orange-peel | spinner and annulus fillers; STUDY nacelle (`mat_paint`) |

Supporting finishes: `AG_Aluminium_Perforated` (acoustic liners), `AG_Abradable_Coating` (rub strip), `AG_Steel_Fastener` (constant metal 1 / roughness 0.34). Render-only: `LOOKDEV_Floor`, `LOOKDEV_Void`, `LOOKDEV_SectionRed` (#9E291E, the museum sectioning convention). The export strips them and fails if one leaks.

**Brand rule (rubric J):** no part is painted in a palette colour. Ocean and Teal reach the image through the world and bounce light, and red appears only on cutaway section faces and the illustrative heat ramp.

**Greyscale distinction (rubric F):** the families separate by value and roughness. Composite (≈0.01 linear base albedo plus a twill colour map, dielectric) and graphite paint are dark. TBC is a bright, very rough dielectric. Titanium, steel and nickel are metals at three roughness tiers (0.26, 0.30, 0.38). See the materials sheet.

## Corrections made during Phase 1A (from the Blender pipeline review)

- Normal maps had an inverted green channel (DirectX sign on an array flipped at save). They are now OpenGL +Y.
- Dilution collars were floating 2.5–4.5 mm off the stepped liner. They are now seated on the liner's actual cold face.
- Exact-boolean results kept the cutters' flat shading. They are now re-smoothed with crisp rims at 50°.
- Blade end caps used the wrong planar projection (UV stretch); corrected.
- The heat ramp sampler now clamps instead of wrapping.
- Export uses lossless WebP (VP8L), because lossy VP8 subsamples chroma and corrupted the packed ORM channels. MikkTSpace tangents are exported.

## Lighting rigs

All three rigs are area lights under one `RIG_ROOT`. For each shot the rig is placed at the shot target, turned to the camera azimuth (atan2(dx, −dy)) and scaled, with power × scale² so irradiance on the subject is constant across subject sizes. The world uses a Light Path mix: camera rays see the backdrop at strength 1, and lighting uses the rig's own world strength.

| Rig | Intent | Lights (rig-local position, W) | World |
|---|---|---|---|
| **Hangar Nocturne** (recommended) | raking cool-white key from upper camera-left; overhead reflection strips; low Petrol Teal bounce; soft rim | `N_Key` (−3.2, −1.2, 2.6) 740 W, 1.6×3.2 m · `N_StripA` 200 W · `N_StripB` 120 W · `N_Bounce` #7F9899 55 W · `N_Rim` 420 W | #182B30 at 0.18 |
| Low-key, rim-dominant | silhouette from two back rims, faint key | `R_RimL` 1100 W · `R_RimR` 900 W · `R_Top` 140 W · `R_Key` 90 W | #0F1D21 at 0.08 |
| Neutral technical (control) | even three-point light for judging form and material without mood | `T_Key` 650 W · `T_Fill` 320 W · `T_Back` 300 W | #6E7272 at 0.55 |

Renders use Cycles CPU, 128 spp, OIDN, clamp indirect 6, and the Khronos PBR Neutral view transform.

### Browser equivalent

- **Environment:** `env_nocturne.hdr` is the Nocturne rig baked **without** `N_Key` (1024×512 equirect from the fan centre, centre = +X). It rotates per preset by (rig azimuth − bake azimuth) and is scaled by the rig gain.
- **Key light:** `N_Key` becomes a shadowing `DirectionalLight` at the rig's key position. Its intensity is measured in Cycles with `calibrate_key.py`: RGB (8.90, 9.08, 9.08), the irradiance from a white Lambert card. The shadow frustum is fitted to the visible bounds.
- **Tone mapping:** `NeutralToneMapping` matches Khronos PBR Neutral.
- **Missing occlusion:** image-based light has no occlusion, while Cycles hides the overhead strips behind the fan case. The environment therefore runs at **0.1**, swept against the Cycles fan_34 frame: fan-region mean luminance 28.6 in the browser against 30.2 in Cycles. This is an empirical stand-in until Phase 1C bakes AO and specular occlusion.

## Known material and lighting limitations (not re-rendered; awaiting reviewer direction)

1. **Nickel-superalloy mottling.** The cast mottle in `ni_orm`/`nieff_orm` reads as blotchy, almost camouflage-like, patches at hero distance (`comb_detail`) and strongly in the `comb_macro` close-up. Proposed fix: halve the mottle amplitude and raise its spatial frequency about 3×, then re-render the four combustor frames (about 45 CPU-min).
2. **HPC upper-case highlight.** In `hpc_stage` (and similarly in `flange_macro`), the upper case band runs near-white under the Nocturne key and strips. It stays under the 2% clipping hard-fail: measured 0.000% of pixels clipped in hpc_stage. But the band loses form there. Proposed fix: scale the rig's strip power down for that shot (rig_gain about 0.75) or move the key 10° lower, then re-render 2 frames.
3. **Backdrop colour.** Cycles shows the #182B30 world through the PBR Neutral curve as about rgb(1, 33, 39). The browser clears to the exact brand hex #182B30, which is not tone-mapped. Proposed fix: inverse-tonemap the `AG_Cam` backdrop colour so the renders show the brand value (Phase 1B decision).
