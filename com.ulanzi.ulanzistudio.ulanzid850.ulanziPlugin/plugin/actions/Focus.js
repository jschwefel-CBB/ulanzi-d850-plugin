// Focus encoder — port of mx-d850 FocusAdjustment.cs, onto the UlanziDeck encoder.
//
// rotate (onDialRotate): the SDK message carries DIRECTION only —
//   jsn.rotateEvent = 'left' | 'right' | 'hold-left' | 'hold-right' (verified in SDK source;
//   there is NO numeric magnitude/delta). So each event racks focus a FIXED amount:
//     near = rotateEvent starts with 'left'   (turn left = focus nearer)
//     d850.focusStep(near, FOCUS_STEP)        -> {type:"focusStep", near, steps}
//   The app's coalescing focus queue merges bursts and rides out 0x2019 (device-busy), so
//   over-sending is safe (drains to zero) — it can only feel laggy, never corrupt.
//
//   direction->near mapping is a convention; flip it in config/on hardware if it feels reversed.
//   [PLACEHOLDER — verify on device: does 1 detent == 1 dialrotate event? any count field?]
//   If a detent produces multiple events (or fast turns coalesce), re-tune FOCUS_STEP.
//
// press (dialDown): cycle the focus step size (Fine/Med/Coarse). The MX build exposed a
//   step-size cycle; the app owns the actual size and echoes the new label back as a delta.
//   NOTE: the app's control protocol currently defines focusStep/autofocus/getState; a
//   cycleFocusStepSize intent existed in an earlier build and is dormant on the app side.
//   We send it best-effort; if the app ignores it, the label simply doesn't change. The
//   readout still reflects whatever focusStepSize.label the app reports.
//
// readout: the encoder title shows the current step-size label ("Fine"/"Med"/"Coarse"),
//   or "—" when the camera isn't connected. Pushed via setStateIcon(ctx, 0, text) /
//   the $UA1 layout title.
//   [PLACEHOLDER — verify on device: encoder text-update path (setStateIcon text vs feedback).]

const FOCUS_STEP = 3; // magnitude per detent; overridden by config.focusStep. Re-tune on hardware.

export default class FocusAction {
  constructor(context, ud, d850, config) {
    this.ctx = context;
    this.ud = ud;
    this.d850 = d850;
    this.config = config;
    this.step = config?.focusStep > 0 ? config.focusStep : FOCUS_STEP;
  }

  updateSettings(settings) {
    if (settings.focusStep > 0) this.step = settings.focusStep;
  }

  // Encoder turned. Direction only — fixed step per event.
  rotate(jsn) {
    const ev = (jsn.rotateEvent || '');
    const near = ev.startsWith('left'); // left = focus nearer; right = farther
    this.d850.focusStep(near, this.step);
    // No optimistic readout change — focus has no "value" to show; the label is step-size only.
  }

  // Knob pressed — cycle focus step size (best-effort; label comes back as a delta).
  dialDown() {
    // Reuse the client's raw send if the app supports it; harmless no-op if it doesn't.
    this.d850._send?.({ type: 'cycleFocusStepSize' });
  }

  dialUp() {}

  setActive(active) {
    if (active) {
      this.d850.requestState(); // prime the readout when the page becomes visible
      this.render();
    }
  }

  // Encoder readout: step-size label, or "—" when the camera is offline.
  render() {
    const text = this.d850.cameraConnected ? (this.d850.focusStepLabel || 'Med') : '—';
    try {
      this.ud.setStateIcon(this.ctx, 0, text);
    } catch {
      /* setStateIcon text-update path to be confirmed on hardware */
    }
  }

  destroy() {}
}
