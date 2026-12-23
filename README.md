# Aggieland Campus Simulator

Explore Texas A&M University in College Station on foot, by scooter, or from the air. Walk from Academic Plaza to the Century Tree, fly up the Eller O&M tower, or try to reach your classroom through Scooter Madness traffic.

**[Watch the film](https://jz0204.github.io/am_simulator/)** · **[Play on GitHub Pages](https://jz0204.github.io/am_simulator/play.html)** · **[Play on Vercel](https://am-simulator.vercel.app/play.html)**

![The Academic Building and surrounding plaza in the simulator](public/share/academic-plaza.jpg)

## Play

Choose a landmark on the welcome screen, customize your Aggie, and select **Start exploring**. The campus map lets you travel to another outdoor location, find landmarks and follow AggieSpirit buses. Under **Simulation**, you can change the time of day, weather, traffic, sound and graphics quality.

- **Run to class.** Choose Normal, Busy or Scooter Madness. Exploring starts with quiet traffic and no scooter riders; **Traffic** or Simulation brings them in. Follow the minimap or take your own route to the green entrance ring. Reaching class completes the run at any score. The results show your time, points, violations and knockdowns. After a fall, return to your scooter to remount.
- **Change the weather.** Choose clear skies, partly cloudy, overcast, rain, a thunderstorm, fog or snow from the menu beside the time of day. Rain leaves puddles that reflect the campus, and snow settles on roofs, lawns and paths.
- **Play together.** Press **P** to see who is connected. Other players appear on the map. Within 24 meters and a clear line of sight, press **Q** to challenge another Aggie. They can accept or decline. Both riders start near Zachry and race to the same classroom.
- **Pick an edition.** GitHub Pages supports direct peer connections when the network allows them. Vercel also offers an HTTPS fallback for gameplay messages. If you and a friend cannot see one another on Pages, its **Campus online** panel links to the Vercel edition for networks that can reach it.

| Action | Keyboard |
| --- | --- |
| Move or steer | WASD |
| Sprint on foot / brake on a scooter | Shift / Space |
| Mount or dismount / ring the bell | E / J |
| Kick on foot | K |
| Switch between third person and orbit / toggle flight in exploration | V / U |
| Campus map / landmark guide / online roster | M / G / P |
| Weather / time of day | O / L |
| Simulation settings / all controls | T / ? |

Touch devices have on-screen movement and action controls. A WebGL 2 browser runs the 3D scene. An aerial map is available on devices without WebGL.

## Run locally

Use Node.js 22.12+ or a current Node.js 24 release. The repository includes the prepared terrain, buildings, imagery, routes, fonts and sound.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite, usually `http://localhost:3000`.

| Command | Result |
| --- | --- |
| `npm test` | Run the automated tests. |
| `npm run build` | Build the static site in `dist/` for a domain root or subdirectory. `index.html` introduces the project and `play.html` is the simulator. |
| `npm start` | Serve the built site and WebSocket relay on port 3000 (`PORT` overrides it). |
| `npm run build:offline` | Create the standalone `dist/aggieland.html` with embedded assets. |

## Hosting and multiplayer

The GitHub Pages workflow builds and publishes the project page and simulator from `main`. On static hosts, PeerJS handles discovery and WebRTC carries player updates. One player’s browser coordinates the public campus and races. Pedestrians, cars and buses run locally on each device. [Pages deployment workflow](.github/workflows/pages.yml)

When hosting the Node server behind HTTPS, forward WebSocket upgrades on `/campus-rooms`. A separately hosted client can set `VITE_ROOM_RELAY_URL` at build time to the relay’s `wss://…/campus-rooms` URL. Set `ROOM_ORIGINS` on the relay to the allowed website origins. On a custom Vercel domain, `VITE_CAMPUS_LINK=1` enables the HTTPS fallback.

## Map data and credits

This independent campus project uses OpenStreetMap contributors’ data, Texas A&M GIS, Texas StratMap, City of College Station imagery, USDA NAIP and USGS 3DEP. Building finishes and missing dimensions are reconstructed. The class challenges use historical course references and fictional schedules. [Campus data and asset preparation](docs/campus-data.md) · [Source and audio credits](public/data/sources.txt) · [Font licenses](public/fonts/)

The reusable workflow for building a simulator of another place lives in [3D Simulation Builder](https://github.com/jz0204/3D-simulation-builder).
