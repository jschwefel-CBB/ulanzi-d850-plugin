# Porting notes — mx-d850-plugin (C#/Logi) → ulanzi-d850-plugin (Node/UlanziDeck)

How the MX D850 focus plugin maps onto UlanziDeck, and what still needs a physical D200X to confirm.
Companion to the general guide in [`../ulanzi-docs/AUTHORING.md`](../ulanzi-docs/AUTHORING.md).

## The two source references

- **Logic / protocol** ← `mx-d850-plugin` (`D850Client.cs`, `FocusAdjustment.cs`, `AutofocusCommand.cs`).
- **UlanziDeck structure** ← `ulanzi-obs-plugin` (`app.js`, `ObsClient.js`, `MicGain.js` encoder,
  `render.js`, `gen-key-faces.mjs`).

The camera-control **protocol is unchanged** — same `d850-control` app, same
`focusStep`/`autofocus`/`getState` messages. Only the *plugin host* changed (Logi Actions → UlanziDeck),
so the SDK surface and language are new.

## Mapping table

| Concern | mx-d850 (C# / Logi) | ulanzi-d850 (Node / UlanziDeck) |
|---|---|---|
| Language / runtime | C# / .NET 8 | JavaScript / Node 20 (bundled) |
| Host SDK | Loupedeck `PluginApi` | `$UD` (`UlanziApi`, vendored) |
| Focus control | `PluginDynamicAdjustment` (roller, signed magnitude) | Encoder action, `onDialRotate` (**direction only**) |
| AF control | `PluginDynamicCommand` | Keypad action, `onRun` |
| WS client | `ClientWebSocket` (`D850Client.cs`) | `ws` package (`D850Client.js`) |
| Key face | `BitmapBuilder` / SVG recolor | 196×196 PNG (static, `gen-key-faces.mjs`) + `setStateIcon` |
| Config | `~/.config/mx-d850-plugin/config.json` | `~/.config/ulanzi-d850/config.json` |

## The one behavioral difference that matters: the encoder

The MX roller **streamed a signed magnitude** — roll faster, bigger jump — so focus was speed-sensitive.
The **UlanziDeck encoder reports only a direction** (`jsn.rotateEvent = 'left' | 'right' | 'hold-left' |
'hold-right'`); there is **no magnitude field** (verified in SDK source). So focus moves a **fixed step
per event**, sign from direction. `Focus.js`:

```js
const near = (jsn.rotateEvent || '').startsWith('left'); // left = nearer
this.d850.focusStep(near, this.step);                     // this.step = config.focusStep, default 3
```

Over-sending is **safe** — the app's coalescing focus queue merges bursts and rides out `0x2019`
(device-busy). It can only feel laggy, never corrupt. Tune `focusStep` up/down for feel on hardware.

## CPU / feedback-loop discipline (carried over)

The MX plugin once pegged its host at ~375% CPU via a repaint feedback loop. Same guards here:

1. **`D850Client._applyState` change-gates** — `stateChanged` fires only when an observed value actually
   changes (the app gates too; gating here stops a redundant delta from repaint-storming).
2. **Faces are static PNGs** — no per-repaint rasterization. `setStateIcon` just flips a pre-made image.
3. On socket drop, cached camera state is reset so keys reflect "offline" immediately.

## What must be verified/tuned on the physical D200X

Everything below is coded defensively with a working default; only the device can confirm the exact
behavior. Also see the `[PLACEHOLDER — verify on device]` notes inline in `Focus.js` and the manifest.

- [ ] **Detent → event granularity.** Does one physical detent = one `dialrotate` event, or do fast
      turns coalesce / carry a count? Re-tune `focusStep`. (§5.3 of AUTHORING.md.)
- [ ] **Encoder readout path.** Confirm `setStateIcon(ctx, 0, text)` pushes the step-size label into the
      `$UA1` title. If not, switch to the layout's feedback-update call.
- [ ] **Step-size cycle.** `dialDown` sends `{type:"cycleFocusStepSize"}` — an intent that existed in an
      earlier d850-control build and may be dormant app-side. If the label never changes, either wire it
      back up in the app or drop the press action.
- [ ] **direction ↔ near mapping.** `left = nearer` is a guess; flip if it feels reversed on the lens.
- [ ] **On-LCD faces.** Sideload and eyeball the 196×196 faces + labels on the real panel. Never trust a
      software preview (the repeated MX/sibling-project lesson).
- [ ] **Sideload path + launch flags** on macOS (SDK documents only Windows).

## Build & validation state (software-only, no hardware yet)

- `npm run build` → clean (0 errors/warnings), single `dist/app.js` (~62 KB), no stray files.
- 3 key faces generated at 196×196 (`af_idle`, `af_active`, `focus_gain`), house-style slate + cyan.
- Boot smoke test connected to a running `d850-control` app and completed the `hello v1` handshake —
  the WS protocol port is verified against the real app.
