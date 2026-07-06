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
// press (dialDown): trigger one-shot autofocus. One dial does everything — rotate racks
//   focus, push fires AF. (The standalone Autofocus keypad action is still available for
//   placing AF on a key too.) Focus step size is a config value, not a press toggle.
//
// readout: the encoder title shows the current step-size label ("Fine"/"Med"/"Coarse"),
//   or "—" when the camera isn't connected. Pushed via setStateIcon(ctx, 0, text) /
//   the $UA1 layout title.
//   [PLACEHOLDER — verify on device: encoder text-update path (setStateIcon text vs feedback).]

const FOCUS_STEP = 25; // magnitude per detent; overridden by config.focusStep. Re-tune on hardware.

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
    console.log(`[Focus] rotate: rotateEvent=${JSON.stringify(jsn.rotateEvent)} step=${this.step} camConnected=${this.d850.cameraConnected}`);
    const near = ev.startsWith('left'); // left = focus nearer; right = farther
    this.d850.focusStep(near, this.step);
    // No optimistic readout change — focus has no "value" to show; the label is step-size only.
  }

  // Knob pressed — trigger one-shot autofocus (one dial does it all: rotate=focus, push=AF).
  dialDown() {
    if (!this.d850.cameraConnected) return;
    this.d850.autofocus();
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
