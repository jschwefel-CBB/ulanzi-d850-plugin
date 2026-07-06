// D850 Focus for Ulanzi D200X — main service entry point.
//
// Wires the Ulanzi Studio bridge ($UD) to per-action instances and routes key/encoder
// events. Two actions only — a Focus encoder and an Autofocus key — because focus + AF
// are the only D850 controls whose effect is visible in the live/HDMI feed (exposure
// can't be previewed in Live View on this body; see the mx-d850 README).
//
// It does NOT talk to the camera. It connects to the native macOS app D850Control over
// ws://127.0.0.1:54127; that app owns the USB/PTP link. Run the app first.
//
// Runtime: Node.js v20 (bundled in Ulanzi Studio), ES modules. The host launches this
// process with argv = [address, port, language]; the plugin connects back to Ulanzi
// Studio on ws://127.0.0.1:3906 (handled by ulanzi-api).

import { UlanziApi } from './actions/ulanzi-api/index.js';
import { loadConfig } from './config.js';
import { D850Client } from './d850/D850Client.js';

import FocusAction from './actions/Focus.js';
import AutofocusAction from './actions/Autofocus.js';

const PLUGIN_UUID = 'com.ulanzi.ulanzistudio.ulanzid850';

// Map an action UUID (from a placed key/encoder) to its implementation class.
const ACTION_CLASSES = {
  [`${PLUGIN_UUID}.focus`]: FocusAction,
  [`${PLUGIN_UUID}.autofocus`]: AutofocusAction,
};

// One shared client to the D850Control app for the whole plugin.
const config = loadConfig();
const d850 = new D850Client(config);

// context -> live action instance (one per placed key/encoder).
const INSTANCES = {};

const $UD = new UlanziApi();
$UD.connect(PLUGIN_UUID);

$UD.onConnected(() => {
  // Bridge to Ulanzi Studio is up. Start (or ensure) the connection to D850Control.
  d850.start();
});

// --- lifecycle: action placed on a key/encoder ---
$UD.onAdd((jsn) => {
  const ctx = jsn.context;
  if (!INSTANCES[ctx]) {
    const Cls = ACTION_CLASSES[jsn.uuid];
    if (!Cls) return; // unknown action uuid — ignore
    INSTANCES[ctx] = new Cls(ctx, $UD, d850, config);
  }
  applySettings(jsn);
  // Prime this placement's face immediately.
  INSTANCES[ctx]?.render?.();
});

// --- page containing the action became visible / hidden ---
$UD.onSetActive((jsn) => {
  INSTANCES[jsn.context]?.setActive?.(jsn.active);
});

// --- keypad press (Autofocus) ---
$UD.onRun((jsn) => {
  const inst = INSTANCES[jsn.context];
  if (!inst) { $UD.emit('add', jsn); return; } // replay add if the press beat the add
  inst.run?.(jsn);
});

// --- encoder rotate (Focus): jsn.rotateEvent is a DIRECTION ('left'/'right'/hold-*), no magnitude ---
$UD.onDialRotate((jsn) => {
  INSTANCES[jsn.context]?.rotate?.(jsn);
});

// --- encoder press (Focus step-size cycle) ---
$UD.onDialDown((jsn) => {
  INSTANCES[jsn.context]?.dialDown?.(jsn);
});
$UD.onDialUp((jsn) => {
  INSTANCES[jsn.context]?.dialUp?.(jsn);
});

// --- action removed from one or more keys (param is an ARRAY, each with .context) ---
$UD.onClear((jsn) => {
  if (!jsn.param) return;
  for (const item of jsn.param) {
    const ctx = item.context;
    INSTANCES[ctx]?.destroy?.();
    delete INSTANCES[ctx];
  }
});

// --- settings changed (host restore or echoed from a Property Inspector) ---
$UD.onParamFromApp((jsn) => applySettings(jsn));
$UD.onParamFromPlugin((jsn) => applySettings(jsn));

function applySettings(jsn) {
  const settings = jsn.param || {};
  const inst = INSTANCES[jsn.context];
  if (!inst || JSON.stringify(settings) === '{}') return;
  inst.updateSettings?.(settings);
}

// D850 state changes -> repaint every live key/encoder.
// (D850Client change-gates these so we never repaint-storm.)
d850.on('stateChanged', () => {
  for (const inst of Object.values(INSTANCES)) {
    inst.render?.();
  }
});
