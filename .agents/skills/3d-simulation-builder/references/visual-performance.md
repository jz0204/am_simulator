# Visual quality within a frame budget · 画质与帧率

Choose the finest image the target device can sustain while the player moves. Keep the building silhouettes, ground edges, entrances, color palette and lighting direction readable at every quality tier. Spend additional rendering time on material detail, foliage, shadows and reflections in the areas the player can actually see.

中文速读：近处保门廊、台阶边缘和材质，远处保地标轮廓、屋顶和树冠。若树叶和影子占满显卡时间，先调它们。若只有进入新街区时卡顿，先查下载、解码和上传。画质设置始终沿用同一套可走面、碰撞和多人规则。

## Make one street look good at every tier

| What the player sees | Author once | Spend runtime work where it shows |
|---|---|---|
| A landmark from across a plaza | Preserve the roofline, openings, proportions and primary colors in every representation. | Use a coarse mesh at small projected size. As its silhouette grows on screen, introduce facade recesses, entry geometry and then trim. |
| Pavement, curbs and stairs underfoot | Keep edge contrast, consistent real-world texture scale and clear contact with the ground. Share material maps with restrained local variation. | Use sharper near textures, mipmaps into the distance and anisotropic filtering where an oblique road visibly shimmers. Preserve collision at every detail level. |
| Repeated trees, windows or lamps | Make a few distinct silhouettes, share meshes and materials, and store transforms or facade parameters. | Instance repeated geometry per spatial group. Draw branching trees nearby, inexpensive canopies or impostors farther away. Thin layers of overlapping transparent leaves when fill rate is limiting. |
| Depth, shade, glass and water | Set one coherent daylight direction and palette. Bake direction-independent ambient occlusion for static creases where appropriate. Color maps and data maps must use the renderer's intended color spaces. | Use a nearby sun shadow or a cheap contact cue. Limit shadow casters, shadow range and map size. A static environment reflection often suffices for glass. Reserve costly live reflections for prominent surfaces on devices with headroom. Bake directional shade only when it matches the lighting cycle. |

Pick visual levels of detail (LOD) by projected size or silhouette error. Landmark towers can remain visible beyond the distance used for ordinary roofs. Give switches a hysteresis band so a player hovering near the cutoff sees a stable model. Batch by material **within a cullable street block**. One town-wide batch keeps off-camera geometry resident and can defeat useful culling. Three.js offers direct implementations of these techniques. [LOD](https://threejs.org/docs/pages/LOD.html) · [Instancing](https://threejs.org/docs/pages/InstancedMesh.html) · [Shadows](https://threejs.org/manual/pages/shadows.html) · [Color management](https://threejs.org/manual/pages/color-management.html)

## Choose quality and frame target independently

Set a frame-time budget first. 60 frames per second gives about 16.7 ms per frame, 30 gives about 33.3 ms. Use a project's target when one exists. Suggested starting modes are 60 for interactive play, and 30 for power saving or a device that sustains it better. Both are targets to verify in the built world. The portable presets supply starting settings, including an internal device-pixel-ratio (DPR) ceiling. [Editable presets](../assets/render-presets.json)

| Tier | Initial rendering choices |
|---|---|
| Economy | Small, prebuilt texture variants, contact shadows, simple tree crowns, static reflections. Keep near-ground edges and the landmark silhouette. |
| Balanced | Medium textures, nearby directional shadows and branch geometry for close trees. Start here when the device and project provide sufficient support. |
| High | Sharper variants, a more detailed near shadow, foreground foliage and selected reflections. Use one or more of these improvements when the scene has room for them. |

Keep UI text at display resolution. Independently cap the 3D drawing buffer and request the device-appropriate texture variant **before downloading it**. At the same CSS viewport, lowering internal DPR from 2 to 1.5 renders 43.75% fewer pixels in the main color buffer. This calculation says nothing about CPU work, shadow-map size or a particular device's FPS. If the toolchain already supports GPU-compressed textures such as KTX2/Basis, detect supported formats and retain a supported image fallback. Include mip levels when suitable. Track texture residency and release distant resources when their last user leaves. [Drawing-buffer size](https://threejs.org/manual/pages/responsive.html) · [Texture support detection](https://threejs.org/docs/pages/KTX2Loader.html)

## Follow the symptom before reducing the image

| Observed symptom | Check | First action |
|---|---|---|
| Warm frames are slow in dense streets, JS time and draw calls are high | Profile the main thread and count visible draw submissions across the complete displayed frame. | Cull whole off-screen blocks, instance repeated items and batch static geometry by material. Lower update frequency for distant decorative actors and interpolate their visible motion. |
| Warm frames slow near foliage, shadows or reflective water, and lower internal resolution helps | Check overdraw, shadow passes and fragment work. Use GPU timers where supported and discard invalid or disjoint results. | Reduce the expensive effect identified, cap its range or affected area, then adjust internal resolution if needed. Keep footpath markings, architecture and feedback readable. |
| A fast turn or the next block causes a hitch, then FPS is steady | Time network fetch, decode/transcode, geometry creation and GPU upload separately. Compare a cold entry to a warm one. | Prefetch neighbors, send smaller variants, prepare static geometry offline and distribute large uploads across frames. Keep the prior collision and a coarse visual until the new block is ready. |
| Performance deteriorates after several blocks | Track resident tiles, estimated texture bytes and live meshes. Check release of shared resources after their last reference. | Bound the streaming cache, release evicted GPU resources and reuse loaded prototypes across neighboring blocks. |
| Remote actors jump while local walking and rendering are smooth | Check snapshot arrival, interpolation and simulation ticks separately from render frame intervals. | Smooth remote motion and send nearby state. Preserve authoritative interactions and the player's local controls. |

For automatic quality, observe several seconds of **foreground movement**. Reduce one relevant setting after sustained overruns. Allow recovery after a longer stable period with measured rendering headroom. Spend that headroom on the most visible weakness first, for example a sign that blurs on approach or a canopy shadow that breaks up on the pavement. Use different up/down thresholds and a cooldown to prevent oscillation. Investigate an isolated crossing hitch in the streaming pipeline. Respect a player's manual choice and store it on that device. [WebGL practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) · [GPU timer queries](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/)

## Verify normal play

Use a busy intersection, a landmark view and a moving tile crossing. Capture cold time to first control and transferred bytes separately from steady foreground frame pacing. Record target device or browser, viewport, internal resolution, tier and target FPS. Check p95 frame interval, worst interval and obvious crossing hitches. Inspect the actual image at walking height for flicker, popping, unreadable stairs and missing surfaces. True phone results, emulated viewports and synthetic timing inputs are distinct observations.

When the project already records frame metrics, use them. Otherwise the optional Python 3 standard-library reporter consumes a CSV with a `timestamp_ms` column. In a development build, start an empty list after loading. Append `performance.now()` once after each **actually rendered foreground frame** in the normal render loop. End that capture when the tab is hidden. Export the header followed by one timestamp per line. Use a separate capture for loading or a tile crossing. The resulting intervals describe application frame pacing. Use CPU and GPU traces to diagnose their causes. Run the command from the unpacked skill directory, passing the game capture path. It prints a JSON summary to standard output. [Frame report utility](../scripts/frame_report.py)

```sh
python scripts/frame_report.py frames.csv --target-fps 60
```
