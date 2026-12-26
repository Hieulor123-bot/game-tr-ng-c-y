# Bloom Garden

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

An open-source 3D farming and garden simulation game built with **Three.js** and **Node.js**. Plant, water, decorate garden beds, and harvest crops directly in your browser.

---

## Features

- **3D Interactive Garden:** Built with Three.js (`client/src/`), supporting orbit camera controls, dynamic lighting, sky, fog, seasons, wind, and ambient life.
- **Crop & Planting System:** Multiple crops, growth stages, watering/harvesting mechanics, and decorative bed borders (including Mint and seasonal styles).
- **Cross-Platform Controls:** Desktop keyboard/mouse support and mobile joystick UI.
- **Local & Backend Ready:** Runs locally with an offline test profile via the bundled launcher, alongside a Node.js backend (`server/`) and admin dashboard (`admin/`).
- **Testing & QA Suite:** Includes automated checks and verification scripts under `tests/`, `scripts/`, and `qa/`.

---

## Project Structure

```text
game-tr-ng-c-y/
├── admin/             # Admin panel UI
├── client/            # Three.js 3D game client (src, styles, public assets, vendor)
├── qa/                # QA checkpoints, metrics, and logs
├── scripts/           # Helper and verification scripts
├── server/            # Node.js backend (routes, systems, config)
├── tests/             # Automated tests
├── BloomGarden.cjs    # Bundled local launcher script
├── PLAY-V83.bat       # Windows local launcher (V8.3 Alpha 1)
├── DOC-TRUOC.txt      # Local quick-start notes (Vietnamese)
├── .env.example       # Environment variable template
├── package.json       # Project metadata and scripts
└── LICENSE            # MIT License
