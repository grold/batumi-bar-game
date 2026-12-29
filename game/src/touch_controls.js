import './touch_controls.css';

const MOBILE_MAX_WIDTH = 820;
const JOYSTICK_DEADZONE = 0.12;
const JOYSTICK_SPRINT_THRESHOLD = 0.86;
const JOYSTICK_MAX_RADIUS = 44;
const JOYSTICK_BASE_SHIFT_MAX = 18;
const BLOCK_HOLD_DELAY_MS = 180;
const DODGE_PULSE_MS = 220;

const OVERLAY_BLOCK_SELECTOR = [
  '.tc-layer',
  '.menu-options',
  '#menu-panel',
  '#menu-backdrop',
  '.mg-backdrop',
  '.karaoke-backdrop',
  '#title-screen',
  '#pause-screen',
  '#end-screen',
  '#interact-prompt',
  '#mute-btn',
  'button',
  'input',
  'select',
  'textarea',
  'a',
].join(', ');

function createEl(tag, className, attrs = {}) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === null) continue;
    el.setAttribute(key, String(val));
  }
  return el;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function trimHintLabel(label) {
  if (label == null) return '';
  const text = String(label).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > 26 ? `${text.slice(0, 25)}…` : text;
}

function isInsideBlockedTarget(target) {
  if (!target) return false;
  if (typeof target.closest === 'function') {
    return Boolean(target.closest(OVERLAY_BLOCK_SELECTOR));
  }
  return false;
}

function detectTouchViewport() {
  if (typeof window === 'undefined') return false;
  let coarse = false;
  if (typeof window.matchMedia === 'function') {
    try {
      coarse = Boolean(window.matchMedia('(pointer: coarse)')?.matches);
    } catch {
      coarse = false;
    }
  }
  const maxTouchPoints =
    typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints
      : 0;
  const width = typeof window.innerWidth === 'number' ? window.innerWidth : Infinity;
  return coarse || maxTouchPoints > 0 || width <= MOBILE_MAX_WIDTH;
}

export class TouchControls {
  constructor(rootEl, handlers = {}) {
    this._rootEl = rootEl || null;
    this._handlers = handlers || {};
    this._disposed = false;

    this._forcedEnabled = null; // null = auto-detect, boolean = explicit override
    this._gameplayActive = false;
    this._muted = false;
    this._interactHint = '';

    // Joystick state
    this._joyPointerId = null;
    this._joyOriginX = 0;
    this._joyOriginY = 0;
    this._joyBaseShiftX = 0;
    this._joyBaseShiftY = 0;
    this._moveVec = { x: 0, y: 0, sprint: false };

    // Action button & block/dodge state
    this._btnPointers = new Map(); // pointerId -> { key, btn }
    this._blocking = false;
    this._blockHoldTimer = null;
    this._dodgePulseTimer = null;
    this._vPointerId = null;
    this._vPressActive = false;
    this._vEnteredBlock = false;

    // Camera drag state (multi-touch empty canvas)
    this._dragPointerId = null;
    this._dragLastX = 0;
    this._dragLastY = 0;

    // Event cleanup stack
    this._cleanups = [];
    this._coarseMq = null;

    this._buildDom();
    this._bindEvents();
    this._syncVisibility();
  }

  _buildDom() {
    this._layer = createEl('div', 'tc-layer', {
      'aria-label': 'Touch controls',
      'aria-hidden': 'true',
    });

    // Top-bar compact Pause (II) & Mute (M) pills
    this._topBar = createEl('div', 'tc-topbar');

    this._pauseBtn = createEl('button', 'tc-pill-btn tc-pill-pause', {
      type: 'button',
      'aria-label': 'Pause game',
      title: 'Pause (Esc)',
    });
    this._pauseBtn.appendChild(createEl('span', 'tc-pill-icon')).textContent = 'II';
    this._pauseBtn.appendChild(createEl('span')).textContent = 'PAUSE';

    this._emoteBtn = createEl('button', 'tc-pill-btn tc-pill-emote', {
      type: 'button',
      'aria-label': 'Open quick emotes (B)',
      title: 'Quick Emotes (B)',
    });
    this._emoteBtn.appendChild(createEl('span', 'tc-pill-icon')).textContent = '🥂';
    this._emoteBtn.appendChild(createEl('span')).textContent = 'EMOTE';

    this._muteBtn = createEl('button', 'tc-pill-btn tc-pill-mute', {
      type: 'button',
      'aria-label': 'Toggle audio mute',
      'aria-pressed': 'false',
      title: 'Mute (M)',
    });
    this._muteIcon = createEl('span', 'tc-pill-icon');
    this._muteIcon.textContent = 'M';
    this._muteText = createEl('span');
    this._muteText.textContent = 'AUDIO';
    this._muteBtn.appendChild(this._muteIcon);
    this._muteBtn.appendChild(this._muteText);

    this._topBar.appendChild(this._pauseBtn);
    this._topBar.appendChild(this._emoteBtn);
    this._topBar.appendChild(this._muteBtn);

    // Bottom-left Virtual Analog Joystick
    this._joyZone = createEl('div', 'tc-joystick-zone', {
      role: 'application',
      'aria-label': 'Movement joystick',
    });
    this._joyBase = createEl('div', 'tc-joystick-base');
    this._joySprintTag = createEl('span', 'tc-joystick-sprint-tag');
    this._joySprintTag.textContent = 'SPRINT';
    this._joyKnob = createEl('div', 'tc-joystick-knob');
    this._joyBase.appendChild(this._joySprintTag);
    this._joyBase.appendChild(this._joyKnob);
    this._joyZone.appendChild(this._joyBase);

    // Bottom-right Action Button Cluster
    this._actions = createEl('div', 'tc-actions', {
      role: 'group',
      'aria-label': 'Action buttons',
    });

    this._interactBadge = createEl('div', 'tc-interact-badge', {
      'aria-hidden': 'true',
    });

    this._btnE = this._makeActionButton('e', 'E', 'ACT', 'Interact, sit, or order (E)');
    this._btnF = this._makeActionButton('f', 'F', 'DRINK', 'Drink (F)');
    this._btnG = this._makeActionButton('g', 'G', 'PUNCH', 'Punch (G)');
    this._btnV = this._makeActionButton('v', 'V', 'DODGE', 'Tap to dodge, hold to block (V)');

    this._actions.appendChild(this._interactBadge);
    this._actions.appendChild(this._btnF);
    this._actions.appendChild(this._btnV);
    this._actions.appendChild(this._btnG);
    this._actions.appendChild(this._btnE);

    this._shutterBtn = createEl('button', 'tc-shutter', { type: 'button', 'aria-label': 'Save photo' });
    this._shutterBtn.appendChild(createEl('span', 'tc-shutter-ring'));
    this._shutterBtn.appendChild(createEl('span', 'tc-btn-label')).textContent = 'SAVE';

    this._layer.appendChild(this._topBar);
    this._layer.appendChild(this._joyZone);
    this._layer.appendChild(this._actions);

    if (this._rootEl && typeof this._rootEl.appendChild === 'function') {
      this._rootEl.appendChild(this._layer);
      // Sits outside the layer because Photo Mode hides the whole layer with the HUD.
      this._rootEl.appendChild(this._shutterBtn);
    }
  }

  _makeActionButton(id, keyText, subLabel, ariaLabel) {
    const btn = createEl('button', `tc-btn tc-btn-${id}`, {
      type: 'button',
      'data-tc-action': id,
      'aria-label': ariaLabel,
    });
    const keyEl = createEl('span', 'tc-btn-key');
    keyEl.textContent = keyText;
    const labelEl = createEl('span', 'tc-btn-label');
    labelEl.textContent = subLabel;
    btn.appendChild(keyEl);
    btn.appendChild(labelEl);
    return btn;
  }

  _on(target, eventName, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(eventName, handler, options);
    this._cleanups.push(() => {
      if (typeof target.removeEventListener === 'function') {
        target.removeEventListener(eventName, handler, options);
      }
    });
  }

  _bindEvents() {
    // Joystick pointer tracking
    this._on(this._joyZone, 'pointerdown', (e) => this._onJoystickDown(e));
    this._on(this._joyZone, 'pointermove', (e) => this._onJoystickMove(e));
    this._on(this._joyZone, 'pointerup', (e) => this._onJoystickUp(e));
    this._on(this._joyZone, 'pointercancel', (e) => this._onJoystickUp(e));
    this._on(this._joyZone, 'lostpointercapture', (e) => this._onJoystickUp(e));

    // Action buttons
    this._bindSimpleButton(this._btnE, 'e', () => this._handlers.onInteract?.());
    this._bindSimpleButton(this._btnF, 'f', () => this._handlers.onDrink?.());
    this._bindSimpleButton(this._btnG, 'g', () => this._handlers.onPunch?.());

    // V — Tap = Dodge, Hold = Block
    this._on(this._btnV, 'pointerdown', (e) => this._onVDown(e));
    this._on(this._btnV, 'pointerup', (e) => this._onVUp(e, false));
    this._on(this._btnV, 'pointercancel', (e) => this._onVUp(e, true));
    this._on(this._btnV, 'lostpointercapture', (e) => this._onVUp(e, true));

    // Top-bar pills
    this._bindSimpleButton(this._pauseBtn, 'pause', () => this._handlers.onPause?.());
    this._bindSimpleButton(this._emoteBtn, 'emote', () => this._handlers.onEmote?.());
    // Uses click, not pointerdown: only click counts as a user gesture for downloads on touch.
    this._on(this._shutterBtn, 'click', () => {
      this._shutterBtn.blur?.();
      this._handlers.onSavePhoto?.();
    });
    this._bindSimpleButton(this._muteBtn, 'mute', () => {
      const result = this._handlers.onMute?.();
      if (typeof result === 'boolean') {
        this._muted = result;
      } else {
        this._muted = !this._muted;
      }
      this._syncMuteVisual();
    });

    // Multi-touch empty canvas camera drag (touch/pen only so desktop mouse drag never double-fires)
    if (this._rootEl) {
      this._on(this._rootEl, 'pointerdown', (e) => this._onRootPointerDown(e));
    }

    if (typeof window !== 'undefined') {
      this._on(window, 'pointermove', (e) => this._onWindowPointerMove(e));
      this._on(window, 'pointerup', (e) => this._onWindowPointerUp(e));
      this._on(window, 'pointercancel', (e) => this._onWindowPointerUp(e));
      this._on(window, 'resize', () => this._syncVisibility());
      this._on(window, 'blur', () => this._releaseAllInputs());

      if (typeof window.matchMedia === 'function') {
        try {
          const mq = window.matchMedia('(pointer: coarse)');
          if (mq && typeof mq.addEventListener === 'function') {
            this._coarseMq = mq;
            const onChange = () => this._syncVisibility();
            mq.addEventListener('change', onChange);
            this._cleanups.push(() => mq.removeEventListener('change', onChange));
          }
        } catch {
          this._coarseMq = null;
        }
      }
    }
  }

  _bindSimpleButton(btn, key, onTrigger) {
    this._on(btn, 'pointerdown', (e) => {
      if (!this.isActive()) return;
      e.preventDefault?.();
      e.stopPropagation?.();
      if (e.pointerId !== undefined) {
        this._btnPointers.set(e.pointerId, { key, btn });
        try {
          btn.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore synthetic events without active pointer capture
        }
      }
      btn.classList?.add('is-pressed');
      onTrigger();
    });

    const release = (e) => {
      if (e.pointerId !== undefined && this._btnPointers.get(e.pointerId)?.key !== key) {
        return;
      }
      if (e.pointerId !== undefined) {
        this._btnPointers.delete(e.pointerId);
      }
      btn.classList?.remove('is-pressed');
    };

    this._on(btn, 'pointerup', release);
    this._on(btn, 'pointercancel', release);
    this._on(btn, 'lostpointercapture', release);
  }

  _onJoystickDown(e) {
    if (!this.isActive()) return;
    if (this._joyPointerId !== null) return;
    e.preventDefault?.();
    e.stopPropagation?.();

    const pid = e.pointerId ?? 0;
    this._joyPointerId = pid;

    const rect = this._joyZone.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) {
      const centerX = rect.left + rect.width * 0.5;
      const centerY = rect.top + rect.height * 0.5;
      const rawDx = (e.clientX ?? centerX) - centerX;
      const rawDy = (e.clientY ?? centerY) - centerY;
      // Gently float base toward initial thumb touch while staying anchored in corner
      const dist = Math.hypot(rawDx, rawDy);
      if (dist > 0) {
        const shift = Math.min(dist * 0.45, JOYSTICK_BASE_SHIFT_MAX);
        this._joyBaseShiftX = (rawDx / dist) * shift;
        this._joyBaseShiftY = (rawDy / dist) * shift;
      } else {
        this._joyBaseShiftX = 0;
        this._joyBaseShiftY = 0;
      }
      this._joyOriginX = centerX + this._joyBaseShiftX;
      this._joyOriginY = centerY + this._joyBaseShiftY;
    } else {
      this._joyBaseShiftX = 0;
      this._joyBaseShiftY = 0;
      this._joyOriginX = e.clientX ?? 0;
      this._joyOriginY = e.clientY ?? 0;
    }

    if (this._joyBase.style) {
      this._joyBase.style.transform = `translate3d(${this._joyBaseShiftX.toFixed(1)}px, ${this._joyBaseShiftY.toFixed(1)}px, 0)`;
    }
    this._joyZone.classList?.add('is-active');

    try {
      this._joyZone.setPointerCapture?.(pid);
    } catch {
      // Ignore synthetic events without active pointer capture
    }

    this._updateJoystickFromCoords(e.clientX ?? this._joyOriginX, e.clientY ?? this._joyOriginY);
  }

  _onJoystickMove(e) {
    if (this._joyPointerId === null) return;
    const pid = e.pointerId ?? 0;
    if (pid !== this._joyPointerId) return;
    e.preventDefault?.();
    e.stopPropagation?.();
    this._updateJoystickFromCoords(e.clientX ?? this._joyOriginX, e.clientY ?? this._joyOriginY);
  }

  _onJoystickUp(e) {
    if (this._joyPointerId === null) return;
    const pid = e.pointerId ?? 0;
    if (pid !== this._joyPointerId) return;
    this._resetJoystick();
  }

  _updateJoystickFromCoords(clientX, clientY) {
    const dx = clientX - this._joyOriginX;
    const dy = clientY - this._joyOriginY;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const nx = dist > 0 ? dx / dist : 0;
    const ny = dist > 0 ? dy / dist : 0;

    const knobX = nx * clampedDist;
    const knobY = ny * clampedDist;
    if (this._joyKnob.style) {
      this._joyKnob.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;
    }

    const rawMag = clampedDist / JOYSTICK_MAX_RADIUS;
    if (rawMag <= JOYSTICK_DEADZONE) {
      this._moveVec.x = 0;
      this._moveVec.y = 0;
      this._moveVec.sprint = false;
      this._joyZone.classList?.remove('is-sprinting');
      return;
    }

    // Smooth rescale past deadzone so movement ramps cleanly from 0 -> 1
    const rescaled = clamp((rawMag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE), 0, 1);
    this._moveVec.x = clamp(nx * rescaled, -1, 1);
    // Screen Y grows downward; output Y = +1 means forward (thumb pushed up)
    this._moveVec.y = clamp(-ny * rescaled, -1, 1);
    this._moveVec.sprint = rawMag > JOYSTICK_SPRINT_THRESHOLD;
    this._joyZone.classList?.toggle('is-sprinting', this._moveVec.sprint);
  }

  _resetJoystick() {
    this._joyPointerId = null;
    this._joyBaseShiftX = 0;
    this._joyBaseShiftY = 0;
    this._moveVec.x = 0;
    this._moveVec.y = 0;
    this._moveVec.sprint = false;
    this._joyZone.classList?.remove('is-active', 'is-sprinting');
    if (this._joyBase.style) {
      this._joyBase.style.transform = '';
    }
    if (this._joyKnob.style) {
      this._joyKnob.style.transform = '';
    }
  }

  _onVDown(e) {
    if (!this.isActive()) return;
    e.preventDefault?.();
    e.stopPropagation?.();
    if (this._vPressActive) return;

    const pid = e.pointerId ?? 0;
    this._vPointerId = pid;
    this._vPressActive = true;
    this._vEnteredBlock = false;
    this._btnPointers.set(pid, { key: 'v', btn: this._btnV });
    this._btnV.classList?.add('is-pressed');

    try {
      this._btnV.setPointerCapture?.(pid);
    } catch {
      // Ignore synthetic events without active pointer capture
    }

    this._clearBlockHoldTimer();
    this._blockHoldTimer = setTimeout(() => {
      this._blockHoldTimer = null;
      if (!this._vPressActive || this._disposed || !this.isActive()) return;
      this._vEnteredBlock = true;
      this._setBlocking(true);
    }, BLOCK_HOLD_DELAY_MS);
  }

  _onVUp(e, cancelled) {
    if (!this._vPressActive) return;
    const pid = e.pointerId ?? 0;
    if (pid !== this._vPointerId) return;

    this._btnPointers.delete(pid);
    this._vPointerId = null;
    this._vPressActive = false;
    this._btnV.classList?.remove('is-pressed');
    this._clearBlockHoldTimer();

    if (this._vEnteredBlock || this._blocking) {
      this._vEnteredBlock = false;
      this._setBlocking(false);
    } else if (!cancelled && this.isActive()) {
      this._triggerDodgePulse();
      this._handlers.onDodge?.();
    }
  }

  _setBlocking(next) {
    const active = Boolean(next);
    if (this._blocking === active) return;
    this._blocking = active;
    this._btnV.classList?.toggle('is-blocking', active);
    this._handlers.onBlockChange?.(active);
  }

  _triggerDodgePulse() {
    this._btnV.classList?.add('is-dodging');
    if (this._dodgePulseTimer !== null) {
      clearTimeout(this._dodgePulseTimer);
    }
    this._dodgePulseTimer = setTimeout(() => {
      this._dodgePulseTimer = null;
      this._btnV.classList?.remove('is-dodging');
    }, DODGE_PULSE_MS);
  }

  _clearBlockHoldTimer() {
    if (this._blockHoldTimer !== null) {
      clearTimeout(this._blockHoldTimer);
      this._blockHoldTimer = null;
    }
  }

  _onRootPointerDown(e) {
    if (!this.isActive()) return;
    // Let mouse camera orbiting stay exclusively in main.js
    if (e.pointerType === 'mouse') return;
    if (this._dragPointerId !== null) return;
    const pid = e.pointerId ?? 0;
    if (pid === this._joyPointerId || this._btnPointers.has(pid)) return;
    if (isInsideBlockedTarget(e.target)) return;

    this._dragPointerId = pid;
    this._dragLastX = e.clientX ?? 0;
    this._dragLastY = e.clientY ?? 0;
  }

  _onWindowPointerMove(e) {
    if (this._joyPointerId !== null && (e.pointerId ?? 0) === this._joyPointerId) {
      this._onJoystickMove(e);
      return;
    }
    if (this._dragPointerId === null) return;
    if ((e.pointerId ?? 0) !== this._dragPointerId) return;

    const x = e.clientX ?? this._dragLastX;
    const y = e.clientY ?? this._dragLastY;
    const dx = x - this._dragLastX;
    const dy = y - this._dragLastY;
    this._dragLastX = x;
    this._dragLastY = y;
    if (dx !== 0 || dy !== 0) {
      this._handlers.onCameraDrag?.(dx, dy);
    }
  }

  _onWindowPointerUp(e) {
    const pid = e.pointerId ?? 0;
    if (this._joyPointerId !== null && pid === this._joyPointerId) {
      this._resetJoystick();
    }
    if (this._dragPointerId !== null && pid === this._dragPointerId) {
      this._dragPointerId = null;
    }
    if (this._vPressActive && pid === this._vPointerId) {
      this._onVUp(e, e.type === 'pointercancel');
      return;
    }
    const heldBtn = this._btnPointers.get(pid);
    if (heldBtn) {
      this._btnPointers.delete(pid);
      heldBtn.btn?.classList?.remove('is-pressed');
    }
  }

  _releaseAllInputs() {
    this._resetJoystick();
    this._dragPointerId = null;
    this._clearBlockHoldTimer();
    this._vPressActive = false;
    this._vPointerId = null;
    this._vEnteredBlock = false;
    this._btnPointers.clear();

    for (const btn of [this._btnE, this._btnF, this._btnG, this._btnV, this._pauseBtn, this._emoteBtn, this._muteBtn]) {
      btn?.classList?.remove('is-pressed', 'is-dodging');
    }
    if (this._blocking) {
      this._setBlocking(false);
    }
  }

  _syncMuteVisual() {
    this._muteBtn.classList?.toggle('is-muted', this._muted);
    this._muteBtn.setAttribute?.('aria-pressed', this._muted ? 'true' : 'false');
    if (this._muteText) {
      this._muteText.textContent = this._muted ? 'MUTED' : 'AUDIO';
    }
  }

  _isTouchDeviceActive() {
    if (this._forcedEnabled !== null) return this._forcedEnabled;
    return detectTouchViewport();
  }

  _syncVisibility() {
    const visible = !this._disposed && this._gameplayActive && this._isTouchDeviceActive();
    this._layer.classList?.toggle('is-visible', visible);
    this._layer.setAttribute?.('aria-hidden', visible ? 'false' : 'true');
    this._rootEl?.classList?.toggle('tc-active', visible);
    if (!visible) {
      this._releaseAllInputs();
    }
  }

  getMoveVector() {
    return {
      x: this._moveVec.x,
      y: this._moveVec.y,
      sprint: this._moveVec.sprint,
    };
  }

  isBlocking() {
    return this._blocking;
  }

  isActive() {
    return !this._disposed && this._gameplayActive && this._isTouchDeviceActive();
  }

  setGameplayActive(active) {
    this._gameplayActive = Boolean(active);
    this._syncVisibility();
  }

  setInteractHint(label) {
    const next = trimHintLabel(label);
    if (next === this._interactHint) return;
    this._interactHint = next;
    const hasHint = Boolean(next);
    this._btnE.classList?.toggle('has-hint', hasHint);
    this._interactBadge.classList?.toggle('is-visible', hasHint);
    this._interactBadge.setAttribute?.('aria-hidden', hasHint ? 'false' : 'true');
    this._interactBadge.textContent = next;
    this._btnE.setAttribute?.(
      'aria-label',
      hasHint ? `Interact: ${next} (E)` : 'Interact, sit, or order (E)'
    );
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    this._syncMuteVisual();
  }

  setEnabled(enabled) {
    this._forcedEnabled = enabled == null ? null : Boolean(enabled);
    this._syncVisibility();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._releaseAllInputs();
    if (this._dodgePulseTimer !== null) {
      clearTimeout(this._dodgePulseTimer);
      this._dodgePulseTimer = null;
    }
    for (const cleanup of this._cleanups) {
      cleanup();
    }
    this._cleanups.length = 0;
    this._rootEl?.classList?.remove('tc-active');
    this._shutterBtn?.remove?.();
    if (this._layer?.parentNode && typeof this._layer.parentNode.removeChild === 'function') {
      this._layer.parentNode.removeChild(this._layer);
    } else {
      this._layer?.remove?.();
    }
  }
}
