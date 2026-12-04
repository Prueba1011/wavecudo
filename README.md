# Wavecudo

Early-warning web app for dengue in Piura, Peru. Heavy rain floods the streets (the first wave). The standing water breeds *Aedes aegypti* mosquitoes, and about a month later dengue cases rise (the second wave). Wavecudo computes the water street by street from rain and terrain, turns it into mosquitoes with a temperature-driven model, and summarizes it per zone of about 520 m.

The full specification is `BRIEF.md`. The build is split into six specs in `.kiro/specs/`. This README grows with each one.

## Status

Spec 1 (model and calculation) is built: the shared model in `src/model/`, the `calc` command and the behavior tests. There are no pages yet.

## Requirements

- Node.js 22 or later (developed on 24).
- On a network that inspects HTTPS, Node needs the system certificates. The npm scripts set `NODE_OPTIONS=--use-system-ca` for you. For a command you type yourself, set it in the shell first.

## Run locally

```
npm install
npm run calc      # one calculation now: writes the daily summary and, the first time, the 2023 replay
npm test          # the fast behavior tests
```

`npm run calc` takes about 30 to 40 s. Its output goes to the data folder (`DATA_DIR`, default `data/runtime/`), never to `assets/`.

Options: `npm run calc -- --2023` redoes the 2023 replay. `npm run calc -- --area <id>` runs another block (spec 6).

## What `calc` writes

In the data folder: `summary-b0_0.json` (the daily summary every page will read, about 245 KB), `replay-2023.json` (the stored 2023 replay, computed once), `weather-now.json` (the last live forecast) and `reports.jsonl` (created from the 35 news reports the first time). The summary holds the measured hits next to every forecast.

Tests pin the clock and the network: `WAVECUDO_TODAY=2026-12-03` and `WAVECUDO_OFFLINE=1` use the stored weather of 3 December 2026.

## Terrain mosaic

The terrain of the main block is in `assets/data/relieve-fabdem.json`. The 1 × 1 degree tile (`assets/dem/S06W081_FABDEM.tif`, 19.6 MB) is not in git. The app reads it from `assets/dem/` when present, otherwise from `DATA_DIR`, and otherwise downloads it into `DATA_DIR` (see BRIEF.md section 3).

## Settings

Copy `.env.example` to `.env.local` and fill it in. `.env.local` stays out of git. Every variable the code reads is listed in `.env.example`.

## Licenses

Code: MIT (`LICENSE`). Data: see `DATA-LICENSES.md`. The FABDEM terrain is CC BY-NC-SA 4.0, so uses of the app that rely on it are non-commercial.
