# ulanzi-d850-plugin

[![Available on Ulanzi Community Store](https://raw.githubusercontent.com/narlei/ulanzicommunitystore/main/docs/badges/ulanzi-community-store.svg)](https://ulanzicommunitystore.narlei.com)

> **Not a released project.** This is personal tooling I built for my own setup, shared as-is with no
> support, no roadmap, and no promise of maintenance. There are no releases or packaged builds — clone
> and build it yourself. If it helps you solve a similar problem, great; that's the only reason it's
> public.

A **UlanziDeck plugin** (Node flavor, runs inside **Ulanzi Studio**) that turns a **Ulanzi Stream
Controller D200X** into a **focus control surface** for a **Nikon D850**: an encoder racks focus and a
key triggers autofocus — all *while the camera's HDMI feed keeps running* (e.g. into OBS via a Cam Link).

It is the UlanziDeck port of [`mx-d850-plugin`](../mx-d850-plugin) (the Logi MX Creative Console version).

## How it fits together

It does **not** talk to the camera directly. It connects to the companion native macOS app
**[d850-control](../d850-control)** over a **local WebSocket control channel** (`ws://127.0.0.1:54127`);
that app owns the USB/PTP link to the camera. **Run the app first**, then the plugin drives it.

```
Ulanzi D200X ──(Ulanzi Studio + this plugin)──► ws://127.0.0.1:54127 ──► D850 Control app ──USB/PTP──► Nikon D850
```

## Scope: focus + AF only

Deliberately just two controls, because **focus and AF are the only things you can see change in the
D850's live/HDMI feed**:

- **Focus encoder** — racks the lens near/far (turn left = nearer, right = farther); press cycles the
  focus step size. The app's coalescing focus queue absorbs bursts.
- **Autofocus key** — triggers one-shot autofocus.

**Why no exposure/mode controls:** the D850's Live View feed shows a *constant-brightness preview* that
does not reflect aperture / shutter / ISO / exposure-comp changes, and the preview toggle
(`LiveViewExposurePreview`, PTP `0xD1A5`) is **read-only with no remote path on this body** — a D850
hardware limit. Exposure writes *do* reach the sensor (they'd show in a captured photo), but you can't
see them in the feed, so driving them blind from the deck isn't useful. See the `mx-d850-plugin` README
for the full analysis.

## Requirements

- **macOS 12+**, **Ulanzi Studio 2.1.4+**, a **D200X** (the encoder actions are scoped to it).
- The **d850-control** app running and connected to the camera.
- Build toolchain: **Node 20+**, plus **rsvg-convert** and **ImageMagick** (`magick`) for generating the
  196×196 key faces.
  - macOS: `brew install librsvg imagemagick`
  - Debian/Ubuntu: `apt install librsvg2-bin imagemagick`
  - RHEL/Fedora: `dnf install librsvg2-tools ImageMagick`
  - Windows: install ImageMagick (includes `magick`) and librsvg (e.g. via MSYS2 `pacman -S mingw-w64-x86_64-librsvg`)

## Build

```sh
cd com.ulanzi.ulanzistudio.ulanzid850.ulanziPlugin
npm install
npm run build          # gen:faces (196x196 PNGs) + webpack -> dist/app.js
```

`npm run gen:faces` alone regenerates the key faces from `scripts/key-faces.json` +
`plugin/render.js` PALETTE (the single color source of truth). The manifest points `CodePath` at the
built `dist/app.js`.

## Install (sideload)

> `[PLACEHOLDER — verify on hardware: exact macOS plugins directory + launch flags.]` The SDK documents
> only a Windows path. Once confirmed on the device, copy or symlink the built
> `com.ulanzi.ulanzistudio.ulanzid850.ulanziPlugin/` folder into Ulanzi Studio's plugins directory and
> restart Studio, then drag the **Focus** action onto an encoder and **Autofocus** onto a key.

## Configuration

Optional. Copy `config.example.json` to `~/.config/ulanzi-d850/config.json`:

```json
{ "host": "127.0.0.1", "port": 54127, "focusStep": 3 }
```

- `host` / `port` — where the d850-control app's WebSocket listens (defaults shown).
- `focusStep` — focus magnitude sent per encoder detent. **Re-tune on hardware** (see below).

No secrets: the app's WebSocket binds `127.0.0.1` only and needs no auth.

## Still to verify on the physical D200X

The plugin builds and connects to the app cleanly; these can only be confirmed/tuned on the device
(tracked in `PORTING.md`):

1. **Encoder detent granularity** — does one physical detent produce exactly one `dialrotate` event?
   Re-tune `focusStep`. The SDK exposes rotation as a **direction only** (no magnitude), so each event
   sends a fixed step.
2. **Encoder readout** — that `setStateIcon(ctx, 0, text)` updates the `$UA1` title with the step-size
   label.
3. **On-LCD faces** — verify the 196×196 faces and labels look right on the real panel (the lesson from
   the MX/sibling projects: **verify visuals on the physical LCD, never a software preview**).
