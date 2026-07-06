// D850 control-channel client — port of mx-d850-plugin/D850Client.cs.
//
// The native macOS app **D850Control** hosts a loopback WebSocket server on
// 127.0.0.1:54127; it owns the USB/PTP link to the Nikon D850. This plugin is a
// CLIENT of that server — it never touches the camera. It surfaces only FOCUS + AF,
// so it sends just two intents (focusStep / autofocus) and reads
// connection / live-view / focus-step-size state. The app's exposure `props` block is
// ignored (the D850 can't preview exposure in Live View — see the mx-d850 README).
//
// Protocol (custom JSON, NOT obs-websocket — so we use the plain `ws` package):
//   down (app -> plugin):
//     hello  {type:"hello", v}                              — logged once per connection
//     state  {type:"state", connection, cameraName, liveViewOn, focusStepSize:{raw,label}, props…}
//     delta  {type:"delta", …only-changed-fields…}          — props omitted unless it changed
//   up   (plugin -> app; fire-and-forget, next delta is the ack):
//     getState   {type:"getState"}                          — prime / resync
//     focusStep  {type:"focusStep", near:bool, steps:int}   — steps = magnitude, sign via near
//     autofocus  {type:"autofocus"}
//
// Reconnect-forever (3s). CHANGE-GATED on the receive side: StateChanged fires only when
// an observed value actually changes, so a redundant delta can't cause a repaint storm
// (the MX host once pegged at ~375% CPU on exactly this kind of loop).

import { EventEmitter } from 'events';
import WebSocket from 'ws';

const RECONNECT_MS = 3000;

export class D850Client extends EventEmitter {
  constructor(config) {
    super();
    this._host = config?.host || '127.0.0.1';
    this._port = config?.port > 0 ? config.port : 54127;

    // --- observed state (read by the actions) ---
    // Socket up (we can talk to the app) vs. the CAMERA being connected are distinct.
    this.isConnected = false;                 // websocket to the app is open
    this.cameraConnection = 'disconnected';   // app's ConnectionState string
    this.cameraName = '';
    this.liveViewOn = false;
    this.focusStepLabel = 'Med';              // focus step-size label (Fine/Med/Coarse)

    this._ws = null;
    this._reconnectTimer = null;
    this._stopped = false;
  }

  get cameraConnected() {
    return this.cameraConnection === 'connected';
  }

  // --- lifecycle ---
  start() {
    this._stopped = false;
    this._connect();
  }

  stop() {
    this._stopped = true;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    try { this._ws?.terminate(); } catch { /* ignore */ }
    this._ws = null;
  }

  _connect() {
    if (this._stopped) return;
    const url = `ws://${this._host}:${this._port}`;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this._log(`connect threw: ${err?.message || err}`);
      this._scheduleReconnect();
      return;
    }
    this._ws = ws;

    ws.on('open', () => {
      this._log(`socket open -> ${url}`);
      this._setSocketConnected(true);
      // Prime-once: request a full snapshot (the app also pushes `state` unprompted on connect).
      this.requestState();
    });

    ws.on('message', (data) => this._handleMessage(data.toString()));

    ws.on('close', () => {
      this._setSocketConnected(false);
      this._scheduleReconnect();
    });

    // 'error' is always followed by 'close'; log and let close drive the reconnect.
    ws.on('error', (err) => this._log(`socket error: ${err?.message || err}`));
  }

  _scheduleReconnect() {
    if (this._stopped || this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this._connect();
    }, RECONNECT_MS);
  }

  _handleMessage(json) {
    let root;
    try { root = JSON.parse(json); } catch { return; }
    switch (root.type) {
      case 'hello':
        this._log(`hello v${root.v ?? '?'}`);
        break;
      case 'state':
        this._applyState(root, true);
        break;
      case 'delta':
        this._applyState(root, false);
        break;
      default:
        break;
    }
  }

  // Apply a `state` (full) or `delta` (partial). Only raises stateChanged when an observed
  // value actually changed (receive-side change-gate — the app gates too, but gating here
  // stops a redundant delta from triggering a repaint storm). `full` is accepted for parity
  // with the C# port; a full snapshot simply carries every field.
  _applyState(root, _full) {
    let changed = false;

    if (typeof root.connection === 'string' && this.cameraConnection !== root.connection) {
      this.cameraConnection = root.connection;
      changed = true;
    }
    if (typeof root.cameraName === 'string' && this.cameraName !== root.cameraName) {
      this.cameraName = root.cameraName;
      changed = true;
    }
    if (typeof root.liveViewOn === 'boolean' && this.liveViewOn !== root.liveViewOn) {
      this.liveViewOn = root.liveViewOn;
      changed = true;
    }
    if (root.focusStepSize && typeof root.focusStepSize.label === 'string'
        && this.focusStepLabel !== root.focusStepSize.label) {
      this.focusStepLabel = root.focusStepSize.label;
      changed = true;
    }
    // NB: the app also sends a `props` block (aperture/shutter/iso/…) — ignored here.

    if (changed) this._raiseStateChanged();
  }

  // --- outbound commands (fire-and-forget; the next delta is the ack) ---

  // Rack focus. `steps` is the already-sensitivity-scaled magnitude; sign carried by `near`.
  focusStep(near, steps) {
    if (!(steps > 0)) return;
    this._send({ type: 'focusStep', near: !!near, steps });
  }

  // One-shot autofocus.
  autofocus() {
    this._send({ type: 'autofocus' });
  }

  // Force a full-state resync (on connect / action-add).
  requestState() {
    this._send({ type: 'getState' });
  }

  // --- plumbing ---

  _send(obj) {
    const ws = this._ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(obj));
    } catch (err) {
      this._log(`send failed: ${err?.message || err}`);
    }
  }

  _setSocketConnected(value) {
    if (this.isConnected === value) return;
    this.isConnected = value;
    if (!value) {
      // Socket dropped — cached camera state is no longer trustworthy.
      this.cameraConnection = 'disconnected';
      this.liveViewOn = false;
    }
    this._raiseStateChanged();
  }

  _raiseStateChanged() {
    this.emit('stateChanged');
  }

  _log(msg) {
    // stdout is captured by Ulanzi Studio's plugin log.
    console.log(`[D850Client] ${msg}`);
  }
}
