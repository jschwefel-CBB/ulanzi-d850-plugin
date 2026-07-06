// Autofocus keypad — port of mx-d850 AutofocusCommand.cs, onto a UlanziDeck key.
//
// press (onRun): fire one-shot autofocus -> d850.autofocus() -> {type:"autofocus"}.
// The app drives the lens AF; there's no completion ack, so we don't wait — the key
// just triggers. AF is key-only (never a dial press), matching the MX build.
//
// face (two States, driven by us — DisableAutomaticStates:true):
//   state 0 "Idle"   — house-style slate key, AF glyph in the function color
//   state 1 "Active" — function color floods the key, dark glyph (a brief press flash,
//                      and/or "camera connected" affordance)
// We flip to Active briefly on press for feedback, then back to Idle. When the camera is
// disconnected we keep Idle (optionally greyed via the offline glyph color in render).

const FLASH_MS = 180;

export default class AutofocusAction {
  constructor(context, ud, d850, _config) {
    this.ctx = context;
    this.ud = ud;
    this.d850 = d850;
    this._flashTimer = null;
  }

  updateSettings() {}

  // Keypad press — trigger autofocus.
  run() {
    if (!this.d850.cameraConnected) return; // nothing to focus if the camera is offline
    this.d850.autofocus();
    this._flash();
  }

  _flash() {
    try { this.ud.setStateIcon(this.ctx, 1); } catch { /* ignore */ }
    if (this._flashTimer) clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this._flashTimer = null;
      this.render();
    }, FLASH_MS);
  }

  setActive(active) {
    if (active) this.render();
  }

  // Idle face (state 0) unless mid-flash. Repainted on every d850 stateChanged so the key
  // reflects connect/disconnect.
  render() {
    if (this._flashTimer) return; // don't stomp the active flash
    try { this.ud.setStateIcon(this.ctx, 0); } catch { /* ignore */ }
  }

  destroy() {
    if (this._flashTimer) { clearTimeout(this._flashTimer); this._flashTimer = null; }
  }
}
