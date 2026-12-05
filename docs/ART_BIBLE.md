# 《战国烽火录 3D》 art bible

Stylized low-poly Warring States strategy. The player should read the keep, march routes, bridges and capture targets from an isometric map, then recognize armor, banners and roof construction in a closeup. Use tamped earth, ashlar masonry, lacquered timber, dark clay tiles, cloth and bronze. Build forms from visible structural parts such as eaves, posts, lintels, crenellations and barding. Keep ornamental highlights away from build and order cues.

## Scale and geometry budgets

The battlefield grid is 24 × 24 at 2 world units per tile. Block silhouettes at map zoom before adding trim. Foot units should read at roughly human proportions with enlarged helmets, shoulders and weapon silhouettes. Mounted generals should be visibly taller, with clear horse anatomy, saddle and rider silhouettes. Reserve the strongest scale and roof silhouette for the keep. Use gates, banners and wall profiles to distinguish camps.

| Asset | Proposed visible triangle budget | Practical limit |
| --- | ---: | --- |
| Crowd infantry | 250–850 per unit | Share geometry/materials where possible. |
| Mounted squad/chariot | 800–2,500 per unit | Spend on silhouette and wheels, then trim. |
| Mounted general | 3,000–10,000 per hero | Spend on face, armor plates, horse joints and standard. |
| Tower / keep / enemy gate | 500–2,000 per tower, 4,000–15,000 per landmark | Merge repeated static parts where materials allow. |
| Clutter | 30–300 per object | Instance foliage, footprints and repeat props. |

These are new authoring targets, pending triangle and draw-call captures for the existing scene. Record counts at normal zoom and closeup before approving exceptions.

## Materials and chapters

`textures3d.ts` supplies cached CanvasTextures. Use color variation, bump relief and material roughness before adding resolution. The terrain shader adds rotated, multi-scale grain and gravel/grass transitions. Use its world-space coordinates so adjacent ground meshes share the same material scale. The compact GLB pack supplies the Rogue fallback rig and selected animation clips. Keep procedural Warring States characters and architecture in `zhanguoProps3d.ts` and rendering in `scene3d.ts`.

| Chapter | Lighting and surfaces | Weather cue |
| --- | --- | --- |
| 1 · Daylight | Warm key `#fff1d8`, olive meadow `#9ba267`, pale stone `#e6cfa9` | Golden motes |
| 2 · Autumn | Cream key `#ffebd0`, ochre meadow `#a69666`, warm stone `#d9bc9f` | Orange leaves |
| 3 · Winter | Cool key `#e8f3ff`, blue-white grass `#d1e0eb`, frost stone `#e0eaf0` | Snow |
| 4 · Night | Moon key `#cbe0ff`, slate field `#5e7688`, blue-gray road `#72889a` | Rain streaks |
| 5 · Imperial | Warm key `#ffeed0`, muted meadow `#a89467`, gold stone `#e8c88e` | Embers |

Use a low, golden-hour key with cool hemisphere fill on day and imperial stages. Use contact AO decals at structure bases and under units to anchor actors on the surface. The renderer uses ACES filmic tone mapping and shadow maps. Orthographic mode leaves fog disabled. Perspective mode uses chapter-colored distance fog. Keep bridge deck edges legible in every weather palette.

## Faction, HUD and effects

- Use Qin/Bai Qi crimson `#d93829`, Qi/Sun Bin blue `#3c8ce7` and Zhao/Li Mu teal `#2fa4b8` for the player general accents. Enemies use campaign camp colors and faction glyphs. Repeat faction identity with glyphs and banner silhouettes so similar colors remain distinguishable.
- Use dark lacquer panels, restrained bronze borders, parchment text and gold for actionable emphasis. Keep orange-red for urgency and green for positive state. Preserve safe-area spacing and separate destruct/commit actions from everyday controls. Verify the pause panel and HUD at narrow portrait and in landscape.
- Keep support effects cool, beneficial buffs and rally cues gold, impact/fire warm, and control effects distinguishable by shape. Distinguish hit, target and area from each other. Keep idle fields and the player's visual focal point free of stacked combat effects. The gold rally flag and animated chevrons should trace the valid route across bridges.
- Name asset files in kebab-case, with role prefixes such as `general-`, `tower-` and `siege-`. Use stable snake_case gameplay IDs such as `siege_fire_oxen`. Preserve case-sensitive upstream GLB member names and animation clip IDs.

Review one representative battle in orthographic play view and at closeup before expanding a look across chapters. Check route visibility, prop and hero silhouettes, terrain contact, HUD contrast and transient combat clarity. Capture both graphics presets and record frame time plus triangle counts on target hardware.
