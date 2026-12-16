<p align="center">
  <a href="https://altnautica.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/brand/altnautica-wordmark-dark.svg">
      <img src=".github/assets/brand/altnautica-wordmark-light.svg" alt="Altnautica" width="240">
    </picture>
  </a>
</p>
<h1 align="center">ADOS Mission Control</h1>
<p align="center"><em>Open-source ground control station for software-defined drones. ArduPilot, PX4, Betaflight and iNav, in the browser.</em></p>
<p align="center"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/License-GPL--3.0-green.svg"> <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-blue.svg"> <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-black.svg"> <img alt="PRs Welcome" src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg"> <a href="https://discord.gg/uxbvuD4d5q"><img alt="Discord" src="https://img.shields.io/badge/Discord-Join-5865F2.svg"></a></p>
<p align="center">
  <strong><a href="https://github.com/altnautica/ADOSMissionControlGCS">Mission Control</a></strong> |
  <strong><a href="https://github.com/altnautica/ADOSDroneAgent">Drone Agent</a></strong> |
  <strong><a href="https://github.com/altnautica/ADOSAndroidGCS">Android GCS</a></strong> |
  <strong><a href="https://github.com/altnautica/ADOSExtensions">Extensions</a></strong> |
  <strong><a href="https://github.com/altnautica/ADOS-MCP">MCP</a></strong> |
  <strong><a href="https://github.com/altnautica/ADOSDroneAgent/tree/main/crates#published-crates">Rust crates</a></strong> |
  <strong><a href="https://docs.altnautica.com">Docs</a></strong> |
  <strong><a href="https://altnautica.com">Website</a></strong> |
  <strong><a href="https://discord.gg/uxbvuD4d5q">Discord</a></strong>
</p>

<p align="center"><a href="https://command.altnautica.com">Live App</a> · <a href="https://altnautica.com/changelog">Changelog</a> · <a href="https://command.altnautica.com/community/contact">Contact</a> · <a href="https://github.com/altnautica/ADOSMissionControlGCS/issues">Issues</a></p>

https://github.com/user-attachments/assets/09f265f4-b692-468a-a170-2be2d8525ae7

ADOS Mission Control is the ground control station of ADOS, an open-source platform for software-defined drones. Open it in a browser, connect a flight controller, and you can set it up panel by panel, plan a mission with pattern generators, fly it with a gamepad at 50 Hz and tune PIDs with AI help. No install. No locked hardware.

On its own it talks to any MAVLink or MSP flight controller over USB or WebSocket. Pair it with an [ADOS Drone Agent](https://github.com/altnautica/ADOSDroneAgent) on the drone's companion computer and it becomes the one place you run the whole aircraft: the flight controller, the long-range radio and HD video link, onboard vision, swarm settings, 3D capture and reconstruction, and every extension you install.

## Quick Start

Try it right now at [command.altnautica.com](https://command.altnautica.com). No install needed. Demo mode loads simulated drones with live telemetry, mission planning, and full FC configuration.

Or run locally:

```bash
git clone https://github.com/altnautica/ADOSMissionControlGCS.git
cd ADOSMissionControlGCS
npm install
npm run demo
```

Open [http://localhost:4000](http://localhost:4000). Simulated drones, no hardware required.

## Features

<table>
  <tr>
    <td width="50%">
      <img src=".github/assets/loops/plan3d.gif" alt="3D mission planning" width="100%"><br>
      <sub>Plan missions in 3D over real terrain. <a href="https://docs.altnautica.com/mission-control/mission-planning">Docs</a></sub>
    </td>
    <td width="50%">
      <img src=".github/assets/loops/cockpit.gif" alt="Cockpit" width="100%"><br>
      <sub>Fly from the cockpit with live video and a gamepad. <a href="https://docs.altnautica.com/mission-control/cockpit">Docs</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src=".github/assets/loops/sim3d.gif" alt="3D simulation" width="100%"><br>
      <sub>Rehearse a mission on a Cesium globe before you fly it. <a href="https://docs.altnautica.com/mission-control/simulation">Docs</a></sub>
    </td>
    <td width="50%">
      <img src=".github/assets/loops/plan-generate.gif" alt="Pattern generation" width="100%"><br>
      <sub>Generate survey, orbit, corridor and search patterns. <a href="https://docs.altnautica.com/mission-control/pattern-generators">Docs</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/dashboard-dark.webp">
        <img src=".github/assets/screens/dashboard-light.webp" alt="Fleet dashboard" width="100%">
      </picture><br>
      <sub>See every drone and node on one dashboard. <a href="https://docs.altnautica.com/mission-control/dashboard">Docs</a></sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/plan-dark.webp">
        <img src=".github/assets/screens/plan-light.webp" alt="Mission planner" width="100%">
      </picture><br>
      <sub>Edit waypoints with a terrain profile and validation. <a href="https://docs.altnautica.com/mission-control/mission-planning">Docs</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/fleet-nodes-dark.webp">
        <img src=".github/assets/screens/fleet-nodes-light.webp" alt="Fleet nodes" width="100%">
      </picture><br>
      <sub>Manage paired drones and ground nodes. <a href="https://docs.altnautica.com/mission-control/nodes-fleet-view">Docs</a></sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/parameters-dark.webp">
        <img src=".github/assets/screens/parameters-light.webp" alt="Parameters" width="100%">
      </picture><br>
      <sub>Search, edit and write every FC parameter. <a href="https://docs.altnautica.com/mission-control/parameters">Docs</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/setup-dark.webp">
        <img src=".github/assets/screens/setup-light.webp" alt="FC setup" width="100%">
      </picture><br>
      <sub>Set up the flight controller panel by panel. <a href="https://docs.altnautica.com/mission-control/fc-configuration">Docs</a></sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/mcp-wizard-dark.webp">
        <img src=".github/assets/screens/mcp-wizard-light.webp" alt="MCP wizard" width="100%">
      </picture><br>
      <sub>Connect an AI client through the MCP wizard. <a href="https://docs.altnautica.com/mission-control/mcp">Docs</a></sub>
    </td>
  </tr>
</table>

## What it lets you do

- **Connect to any drone, no driver install.** Plug in over USB (WebSerial), point at a MAVLink WebSocket, or pair with an ADOS agent over your LAN.
- **Set up the whole flight controller.** More than 80 panels cover calibration, PID tuning, receivers, outputs, failsafe, power, ports, OSD, firmware flashing, and the iNav-specific surfaces.
- **Plan a mission by drawing it.** Drop waypoints on the map, generate survey, orbit, corridor, SAR, and structure-scan patterns, follow terrain, set geofences and rally points, then validate before upload.
- **Fly with a real controller.** Gamepad, HOTAS, RC transmitter, or keyboard at 50 Hz, with arm/disarm, mode switching, guided flight, and a kill switch.
- **Rehearse in 3D.** Replay a mission over real terrain on a Cesium globe before you fly it.
- **Tune PIDs with help.** FFT-driven noise and motor-health analysis suggests filter settings and PID values.
- **Reach your drones from anywhere.** Put a node on your Tailscale network with one click and connect to it over HTTPS from any device on that network.
- **Sign your commands.** HMAC-SHA256 on every outbound MAVLink v2 frame, with the key held only in your browser.
- **Keep your data yours.** No account and no backend. Nodes, flight history, logs, signing keys, and settings stay on your own devices, with file backup.

## One system with the Drone Agent

Open a drone that runs the ADOS Drone Agent and Mission Control shows the flight controller and the companion computer as one node:

- **Vehicle.** Flight controller setup and the full parameter editor, carried over MAVLink by the agent, including drones reached through a ground station's radio relay.
- **Agent.** Health with per-service restart and the connected peripherals, battery and profile, the radio link and its setup, networking (Wi-Fi, cellular, MAC pinning, discovery, MAVLink routing and signing), cameras and perception, swarm, remote access (Tailscale and Cloudflare tunnel), security and advanced settings.
- **Extensions.** Install and update plugins from the same panel. An extension can add its own pages there, the way Reconstruct adds its world model and perception offload pages.
- **Logs.** Flight logs and the agent's on-board recorder.

## Smart and autonomous features

- **Cockpit skills.** The Skill Bar puts flight skills one tap away: take off, land, return home, pause, resume, fly here, change mode and abort. Extensions add their own, such as Follow-Me, which follows a subject you click in the live video.
- **Swarm view.** A fleet board with a map, a video rail and bulk actions, including formation commands. Per-drone swarm settings drive the agent's onboard swarm layer, and each drone reports which layer is in control right now.
- **3D capture.** Start a capture with the Capture extension, watch Reconstruct build the world model on a compute node, then open it as a Gaussian splat, a point cloud or a Rerun recording, next to the compute node's job queue and the perception offload settings.
- **Vision and perception.** Camera and perception pages for the agent's onboard vision, and Vision Navigation for GPS-denied flight on optical flow, with its estimator state and pre-arm status.
- **AI that helps, and AI that operates.** AI PID tuning suggests filter and PID values from your flight data. The MCP wizard connects an AI client to your drones through [ADOS MCP](https://github.com/altnautica/ADOS-MCP), under scopes you grant and behind a safety gate.

Build on them through extensions and the SDK.

## What you can build on it

ADOS is a platform, not a single-purpose product. These are uses it supports today:

- **Smart agriculture.** Survey and terrain-following missions planned here, RTK corrections the agent injects into the flight controller, and payload devices such as sprayers or droppers that extensions can register.
- **Indoor operations.** GPS-denied flight on optical flow with Vision Navigation, and visual-inertial or LiDAR SLAM poses with indoor world models from Reconstruct.
- **Logistics in GPS-denied warehouses.** The same positioning sources, a warehouse reconstruction preset in Reconstruct, and perception offload so a drone without an NPU can run detection on a nearby compute node.

The parts are open, so you can take them where you need them.

## Build on it

ADOS is meant to be extended. An extension has a Mission Control half (React panels in a sandboxed frame) and a Drone Agent half (Python or Rust), packed into one signed archive. Start from [ADOS Extensions](https://github.com/altnautica/ADOSExtensions) and the [developer docs](https://docs.altnautica.com/developers/overview). Rust plugins build on the [`ados-sdk`](https://docs.rs/ados-sdk) crate. Pull requests to Mission Control itself are welcome; see [Contributing](#contributing).

## Where it fits

Mission Control is the browser and desktop ground station of the ADOS ecosystem. It reaches the [Drone Agent](https://github.com/altnautica/ADOSDroneAgent) over your LAN or your Tailscale network, and a ground node running the Ground Agent profile when the drone is out on the long-range radio link. [Android GCS](https://github.com/altnautica/ADOSAndroidGCS) flies the same drones from a phone or tablet, [Extensions](https://github.com/altnautica/ADOSExtensions) add panels here and code on the drone, [ADOS MCP](https://github.com/altnautica/ADOS-MCP) gives AI clients scoped access to the same agents, and the agent's reusable code ships as published Rust crates.

---

## How ADOS fits together

```mermaid
flowchart LR
  subgraph air["On the drone"]
    FC["Flight controller<br/>ArduPilot · PX4 · Betaflight · iNav"]
    DA["ADOS Drone Agent"]
  end
  subgraph ground["On the ground"]
    GA["ADOS Ground Agent"]
    MC["ADOS Mission Control<br/>browser · desktop"]
    AG["ADOS Android GCS"]
    MCP["ADOS MCP<br/>AI clients"]
  end
  EXT["ADOS Extensions"]
  FC <-- MAVLink --> DA
  DA <-- "long-range radio link" --> GA
  MC <-- "LAN or Tailscale" --> DA
  MC <-- LAN --> GA
  AG <-- "LAN or cloud" --> DA
  MCP <-- "LAN or cloud" --> DA
  EXT -. "agent plugins" .-> DA
  EXT -. "GCS panels" .-> MC
```

ADOS Ground Agent is the Drone Agent running its ground-station profile.

<!-- ados-family:repos -->
| Repo | Runs on | What it does | Link |
|---|---|---|---|
| ADOS Mission Control | Browser, desktop (Electron) | Ground control station: FC setup, mission planning, flight, 3D simulation, fleet | [ADOSMissionControlGCS](https://github.com/altnautica/ADOSMissionControlGCS) |
| ADOS Drone Agent | Companion computer on the drone, or a ground node | Onboard agent: MAVLink routing, HD video, long-range radio link, plugins, remote control | [ADOSDroneAgent](https://github.com/altnautica/ADOSDroneAgent) |
| ADOS Android GCS | Android phones and tablets | Native ground control app for agents on the LAN or your tailnet, and direct flight controllers | [ADOSAndroidGCS](https://github.com/altnautica/ADOSAndroidGCS) |
| ADOS Extensions | Drone Agent and Mission Control | First-party signed plugins, each with an agent half and a GCS half | [ADOSExtensions](https://github.com/altnautica/ADOSExtensions) |
| ADOS MCP | Your machine | Model Context Protocol server that lets AI clients operate ADOS drones under scopes and a safety gate | [ADOS-MCP](https://github.com/altnautica/ADOS-MCP) |
| Documentation | docs.altnautica.com | Public docs for every ADOS product | [Documentation](https://github.com/altnautica/Documentation) |
<!-- /ados-family:repos -->

### ADOS Rust crates

Reusable libraries from the ADOS Drone Agent, published on crates.io. Versioning and licences: [crates index](https://github.com/altnautica/ADOSDroneAgent/tree/main/crates#published-crates).

<!-- ados-family:crates -->
**Platform (versioned with the ADOS Drone Agent)**

| Crate | What it does | Docs |
|---|---|---|
| [`ados-protocol`](https://crates.io/crates/ados-protocol) | Wire contracts of the ADOS Drone Agent: IPC framing, plugin RPC envelope, capability tokens and the vision frame bus. | [docs.rs](https://docs.rs/ados-protocol) |
| [`ados-sdk`](https://crates.io/crates/ados-sdk) | Write Rust plugins for the ADOS Drone Agent: IPC client, plugin context, driver traits and lifecycle runner. | [docs.rs](https://docs.rs/ados-sdk) |
| [`ados-vision`](https://crates.io/crates/ados-vision) | Single-object visual tracker: Kalman motion model, appearance re-identification and YOLOv8 head decoding. | [docs.rs](https://docs.rs/ados-vision) |
| [`ados-gpio`](https://crates.io/crates/ados-gpio) | Drive status buzzers and LEDs on Linux GPIO lines, with bounded software-PWM beep patterns. | [docs.rs](https://docs.rs/ados-gpio) |
| [`ados-hal-probe`](https://crates.io/crates/ados-hal-probe) | Find out what a board's hardware can really do by probing it, plus bundled board profiles. | [docs.rs](https://docs.rs/ados-hal-probe) |

**Standalone**

| Crate | What it does | Docs |
|---|---|---|
| [`ados-sensorhub`](https://crates.io/crates/ados-sensorhub) | Sensor hub wire protocol: COBS framing, CRC-16 and fixed-layout IMU, baro, mag and GNSS packets. no_std. | [docs.rs](https://docs.rs/ados-sensorhub) |
| [`ados-offload`](https://crates.io/crates/ados-offload) | Choose where perception runs (onboard, offloaded or hybrid) and hold the vehicle when results go stale. | [docs.rs](https://docs.rs/ados-offload) |
| [`ados-macpin`](https://crates.io/crates/ados-macpin) | Stable MAC addresses for Linux network adapters that randomize theirs every boot. | [docs.rs](https://docs.rs/ados-macpin) |
| [`ados-lora`](https://crates.io/crates/ados-lora) | LoRa transmit governor with cited regional band plans, duty cycle, dwell time and airtime accounting. | [docs.rs](https://docs.rs/ados-lora) |
| [`ados-crsf-codec`](https://crates.io/crates/ados-crsf-codec) | no_std CRSF / ExpressLRS codec for RC channels, telemetry and parameter frames. | [docs.rs](https://docs.rs/ados-crsf-codec) |
| [`ados-positioning`](https://crates.io/crates/ados-positioning) | Split mixed UBX, NMEA and RTCM3 GNSS streams, configure u-blox receivers and run an RTK base survey-in. | [docs.rs](https://docs.rs/ados-positioning) |
| [`ados-rtcm`](https://crates.io/crates/ados-rtcm) | RTCM3 framing, CRC-24Q and MAVLink GPS_RTCM_DATA fragmentation for RTK corrections. | [docs.rs](https://docs.rs/ados-rtcm) |
| [`ados-clock`](https://crates.io/crates/ados-clock) | Map remote clocks onto the host clock: least-squares and envelope fits, TIMESYNC and a chrony sink. | [docs.rs](https://docs.rs/ados-clock) |
| [`ados-swarm`](https://crates.io/crates/ados-swarm) | Swarm control laws: separation, flocking, formations, CBBA task allocation and a point-mass simulator. | [docs.rs](https://docs.rs/ados-swarm) |
| [`ados-mavlink-tunnel`](https://crates.io/crates/ados-mavlink-tunnel) | Send large messages over MAVLink TUNNEL frames with chunking and bounded reassembly. | [docs.rs](https://docs.rs/ados-mavlink-tunnel) |
| [`ados-display-driver`](https://crates.io/crates/ados-display-driver) | Small-display output on Linux: SSD1306/SH1106 OLED over I2C, pixel packers and a framebuffer writer. | [docs.rs](https://docs.rs/ados-display-driver) |
| [`ados-hmi`](https://crates.io/crates/ados-hmi) | Front-panel input: touchscreen calibration and gestures, button presses and rotary encoders. | [docs.rs](https://docs.rs/ados-hmi) |
| [`ados-term`](https://crates.io/crates/ados-term) | Full-screen terminal toolkit for installers and deploy wizards: theme, frame compositor, tty backends, step-progress renderers and a streaming command runner. | [docs.rs](https://docs.rs/ados-term) |
<!-- /ados-family:crates -->

---

## What ADOS Mission Control Is

- **Platform:** Browser-based. Runs on any OS with a modern browser. Optional Electron desktop build for WebSerial and WebUSB access.
- **Firmware:** ArduPilot, PX4, Betaflight, and iNav as first-class targets.
- **Protocol:** MAVLink v2 and MSP v1/v2 in the same app, behind a unified `DroneProtocol` adapter interface.
- **Flight control:** Gamepad, HOTAS, RC transmitter, or keyboard input at 50 Hz.
- **AI tuning:** PID and filter analysis with FFT-driven noise and motor-health diagnosis.
- **3D simulation:** CesiumJS globe with real terrain and flight path replay.
- **Local-first:** no account, no backend. Data stays on your devices; remote reach is your own Tailscale network.
- **License:** GPL-3.0-only.

The browser side is TypeScript. The onboard agent it pairs with, [ADOS Drone Agent](https://github.com/altnautica/ADOSDroneAgent), is Rust-first, which is what carries the long-range link, HD video, and headless operation on small boards.

---

## What It Does

### Configure your flight controller

More than 80 panels covering calibration, PID tuning, receiver, outputs, failsafe, power, ports, OSD, firmware flashing, plus iNav-specific panels for safehomes, geozones, navigation config, profiles, output mapping, servos, temp sensors, MC braking, rate dynamics, and mission summary. Works with ArduPilot, PX4, Betaflight, and iNav. **AI PID tuning** analyzes FFT noise and motor health, then suggests filter settings and PID values. Board auto-detection for firmware flashing. WebUSB firmware flashing with no external tools.

### Plan missions

Drag waypoints on an interactive map. Pattern generators for survey (boustrophedon), orbit, corridor, SAR (expanding square, sector, parallel track), structure scan, plus automated landing approaches. Terrain following from the open Terrain Tiles dataset. Geofence editor, rally points, batch waypoint editing, and mission validation before upload. Import and export KML, KMZ, CSV, `.waypoints`, `.plan`.

### Fly and simulate

Gamepad, HOTAS, RC transmitter, or keyboard input at 50 Hz. Arm/disarm, mode switching, guided flight, mission execution, kill switch. 3D Cesium globe simulation with real terrain, flight path replay, and camera presets.

### Monitor telemetry

Real-time attitude, GPS, battery, EKF status, vibration, RSSI, and sensor health. Pre-arm check visualization. Alert feed from the flight controller. Ring-buffered stores keep memory bounded across long sessions.

### Sign MAVLink commands

HMAC-SHA256 on every outbound MAVLink v2 frame. The 32-byte key lives only in your browser as a non-extractable Web Crypto key, and is enrolled with the flight controller once via `SETUP_SIGNING`. Flip require mode from the Configure tab Security panel to make the flight controller reject any unsigned command. ArduPilot 4.0 and newer supported today. See [docs](https://docs.altnautica.com/mission-control/mavlink-signing).

### Connect on your network or over Tailscale

ADOS is local-first. The GCS talks directly to hardware over WebSerial or WebSocket, or to an ADOS agent by its `.local` name or IP. Nodes on the same network show up in **Add a node** automatically; pairing takes one click and needs no account or code.

For remote reach, open a node's **Remote access** page: install Tailscale on the node, log it in, and publish it over HTTPS on your tailnet. The node then answers at `https://<node>.<tailnet>.ts.net`, and Mission Control falls back to that address when the LAN path is gone. Telemetry, MAVLink, and video all ride that one HTTPS address.

### Your data stays on your devices

Paired nodes, flight history, flight logs, aircraft, batteries, signing keys, and settings are stored in your browser (or in the desktop app). Export a backup file from **Settings → Data** and import it on another machine; paired nodes are included only when you ask, since the backup then holds their access keys. To add one node to a second device, use **Share node**: it makes a link and QR code (`/pair#import=…`) that the other device opens to save the node.

### Manage a ground station

When the paired agent runs in the ground-station profile, the node panel shows role-gated surfaces instead of the flight tabs: Network (uplink priority across WiFi, ethernet, and cellular, plus access-point management), Distributed RX (single-node link stats, relay list, combined stream stats), Mesh (batman-adv health, neighbors, gateways, and the pairing accept window), Display and Physical UI (OLED screens and button mappings), and Peripherals (connected USB and GPIO hardware). A role badge in the top bar shows at a glance whether a node is running as `direct`, `relay`, or `receiver`, and mesh events surface as non-blocking toasts.

---

## Firmware Support

| Firmware | Protocol | Status |
|----------|----------|--------|
| ArduPilot (Copter / Plane / Rover / Sub) | MAVLink v2 | Full |
| PX4 | MAVLink v2 | Full |
| Betaflight | MSP v1/v2 | Full |
| iNav | MSP v1/v2 | Full |

---

## By the Numbers

98 top-level Zustand stores. 87 flight-controller panels. Full demo mode with zero setup.

---

## Platform Support

| Platform | Requirements | Notes |
|----------|-------------|-------|
| Web (recommended) | Chrome 89+ or Edge 89+ | WebSerial and WebUSB for FC connection and firmware flashing |
| Web (limited) | Firefox, Safari | No WebSerial or WebUSB. WebSocket connections work. |
| Desktop (macOS) | Intel or Apple Silicon | Electron app, not code-signed; build it locally, since releases include it only when the maintainers enable the macOS build |
| Desktop (Windows) | x64 | Electron app, `.exe` installer |
| Desktop (Linux) | x64 or arm64 | `.AppImage` |

3D features (simulation, terrain rendering) benefit from a dedicated GPU. Works without one, but frame rates will be lower.

---

## External Services

All optional. The GCS works fully offline for local FC configuration and field operations.

| Service | Purpose | Required? |
|---------|---------|-----------|
| [Tailscale](https://tailscale.com) | Remote reach to your nodes over your own tailnet | No (LAN works without) |
| [Extension registry](https://registry.altnautica.com/v1/plugins) | Browsing extensions and the read-only "What's new" feed | No |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS Open Data) | Ground heights for terrain checks, follow-terrain patterns and the terrain profile | No (terrain checks report "unchecked" without network) |
| [Cesium Ion](https://cesium.com/ion) | 3D terrain tiles and satellite imagery | No (uses ArcGIS terrain by default) |
| [Groq](https://console.groq.com) | AI PID tuning analysis | No (AI features disabled without key) |
| [GitHub API](https://github.com) | PX4 firmware release fetching | No (raises rate limit from 60 to 5000/hr) |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router, Turbopack) |
| UI | React 19, Tailwind v4 |
| State | Zustand 5 (ring-buffered telemetry) |
| Maps | Leaflet + react-leaflet |
| 3D simulation | CesiumJS |
| Protocol | Custom MAVLink v2 and MSP v1/v2 binary parsers |
| Transport | WebSocket, WebSerial, WebUSB |
| Storage | Browser storage (IndexedDB, localStorage); no backend |
| Desktop | Electron 44 |
| Language | TypeScript (strict) |

---

## Connecting to Hardware

**WebSocket:** Connect to any MAVLink-over-WebSocket endpoint. Launch ArduPilot SITL with the bridge tool from [`tools/sitl/`](tools/sitl/) (`cd tools/sitl && npm run setup && npm start`).

**WebSerial (USB):** Plug in your FC, open Mission Control in Chrome 89+, click connect, pick the port. No drivers needed.

**ADOS agent (LAN):** Add a node by hostname or IP. Nodes on the same network are discovered automatically; pairing is one click, with no account or code. Away from the network, add the node by its Tailscale HTTPS address (`https://<node>.<tailnet>.ts.net`).

---

## Desktop App

```bash
npm run desktop:build:mac   # macOS .dmg
npm run desktop:build:win   # Windows .exe installer
npm run desktop:build:linux # Linux .AppImage
```

macOS: the app is not code-signed yet, so right-click it, choose Open, then Open again. Releases attach a macOS build only when the macOS release build is enabled; otherwise build it with `npm run desktop:build:mac`.

---

## Hosted and self-run

[command.altnautica.com](https://command.altnautica.com) is the same app built with no backend. From an https page the browser can reach nodes published on your tailnet (`https://<node>.<tailnet>.ts.net`), an agent on this computer, demo drones, and USB devices. Plain-HTTP LAN agents need the desktop app or a copy you run yourself over HTTP.

To run your own copy (`npm run build && npm run start`, or the `Dockerfile`), and to serve it on your tailnet, see [SELFHOSTING.md](SELFHOSTING.md).

### Environment variables (`.env.local`)

All variables are optional. The file is gitignored and never committed.

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_DEMO_MODE` | Enable demo mode with simulated drones |
| `NEXT_PUBLIC_ADOS_REGISTRY_URL` | Extension registry and "What's new" feed (default `https://registry.altnautica.com`) |
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | Cesium Ion token for 3D terrain and imagery |
| `GITHUB_TOKEN` | Raises the PX4 releases API limit from 60 to 5000 req/hr. Server-side only: export it in the server shell rather than writing it into `.env` |
| `GROQ_API_KEY` | AI PID tuning suggestions. Free at [console.groq.com](https://console.groq.com) |
| `CESIUM_BASE_URL` | Cesium JS URL served by you (falls back to CDN if unset) |

### Tools

| Tool | Path | Description |
|------|------|-------------|
| SITL launcher | `tools/sitl/` | ArduPilot SITL plus TCP-to-WebSocket bridge |
| MAVLink bridge | `tools/mavlink-bridge/` | TCP/UDP MAVLink to WebSocket bridge |

---

## Community

- **[Discord](https://discord.gg/uxbvuD4d5q)** - Join the community, ask questions, share builds
- **[LinkedIn](https://www.linkedin.com/company/altnautica/)** - Follow company updates
- **[Email](mailto:team@altnautica.com)** - team@altnautica.com
- **[Changelog](https://command.altnautica.com/community/changelog)** - What shipped and when
- **[GitHub Issues](https://github.com/altnautica/ADOSMissionControlGCS/issues)** - Bug reports and technical discussions

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full guide. Good areas to start: real iNav 7.x hardware testing, map-based polygon geozone drawing, a dedicated iNav nav-PID panel, Betaflight hardware testing, new board profiles, UDP transport, unit tests, pattern generators.

```bash
npm run demo   # Test against simulated drones
npm run lint   # Must pass before PR
```

---

## License

[GPL-3.0-only](LICENSE). Copyright 2025-2026 Altnautica. Free to use, modify, and distribute; modified versions you distribute must also be GPL-3.0.
