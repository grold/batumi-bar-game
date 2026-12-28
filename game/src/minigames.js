import './minigames.css';
import { computeArmWrestleDuelScore } from './mp_social.js';
import {
  applyNardiMove,
  chooseNardiAiMove,
  createNardiGame,
  finishNardiTurn,
  NARDI_CHECKERS,
  nardiFilteredMoves,
  nardiPayout,
  rollNardiDice,
  startNardiTurn,
} from './nardi.js';

// Logical HiDPI canvas dimensions (crisp across Retina / scaled displays)
const CW = 560;
const CH = 380;

// Brand palette (matches Pinta Bar Batumi warm walnut/brass/twilight-teal aesthetic)
const PAL = {
  walnutDark: '#18110c',
  walnutMid: '#2c1c12',
  walnutLight: '#49301e',
  brass: '#f2be60',
  brassDeep: '#b87f24',
  cream: '#fff3dd',
  muted: '#cbb595',
  teal: '#4cc2c9',
  red: '#e05344',
  green: '#6dff8e',
  darkGreen: '#1e6e42',
  boardBlack: '#191614',
  boardCream: '#ecd9b5',
  boardRed: '#c6362c',
};

const DART_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

const POUR_ORDERS = [
  {
    name: 'Пинта Тёмное',
    subtitle: 'Signature Dark Stout',
    liquidTop: '#5d2b12',
    liquidBot: '#1c0b05',
    foamTop: '#f7ebd2',
    foamBot: '#d6be96',
    bubbleColor: 'rgba(255, 232, 190, 0.42)',
    fillSpeed: 0.47,
    foamRatio: 0.16,
  },
  {
    name: 'Amber Ale',
    subtitle: 'Batumi Craft Amber',
    liquidTop: '#eea33a',
    liquidBot: '#944312',
    foamTop: '#fff9ea',
    foamBot: '#e8d7b2',
    bubbleColor: 'rgba(255, 244, 210, 0.55)',
    fillSpeed: 0.53,
    foamRatio: 0.17,
  },
  {
    name: 'Hazy Wheat',
    subtitle: 'Unfiltered Citrus Pint',
    liquidTop: '#ffe382',
    liquidBot: '#cc9220',
    foamTop: '#ffffff',
    foamBot: '#ece4d0',
    bubbleColor: 'rgba(255, 255, 240, 0.6)',
    fillSpeed: 0.58,
    foamRatio: 0.19,
  },
];

const ARM_DIFFICULTY = {
  easy: {
    aiPush: 24,
    aiSurge: 7.5,
    playerBurst: 10.6,
    sleeve: '#2d5a7b',
    sleeveTrim: '#4cc2c9',
    respectWin: 10,
    respectLose: -2,
    tag: 'LIGHTWEIGHT',
    tauntWin: 'spilled his Khachapuri laughing!',
    tauntLose: 'pinned Valeko with one elbow on his phone!',
  },
  medium: {
    aiPush: 38,
    aiSurge: 11,
    playerBurst: 9.8,
    sleeve: '#495a32',
    sleeveTrim: '#f2be60',
    respectWin: 16,
    respectLose: -2,
    tag: 'BAR REGULAR',
    tauntWin: 'bought the bar a shocked round!',
    tauntLose: 'raised his mug: "Try again tomorrow, brother!"',
  },
  boss: {
    aiPush: 49,
    aiSurge: 13.5,
    playerBurst: 9.4,
    sleeve: '#2b2829',
    sleeveTrim: '#e05344',
    respectWin: 28,
    respectLose: 2,
    tag: 'BOUNCER BOSS',
    tauntWin: 'bowed in stunned silence. Legend of Batumi!',
    tauntLose: 'grunted softly: "Respect for trying, Valeko."',
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeBuzz(buzz) {
  const n = Number(buzz);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1 ? clamp(n / 100, 0, 1) : clamp(n, 0, 1);
}

function formatLariDelta(delta) {
  const n = Math.round(delta);
  if (n > 0) return `+${n}₾`;
  if (n < 0) return `${n}₾`;
  return '0₾';
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawWalnutBackdrop(ctx, t, spotlightX = CW * 0.5, spotlightY = 40) {
  const bg = ctx.createLinearGradient(0, 0, 0, CH);
  bg.addColorStop(0, '#2a1b12');
  bg.addColorStop(0.55, '#19110c');
  bg.addColorStop(1, '#120b07');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CW, CH);

  // Subtle vertical wood grain slats
  ctx.save();
  ctx.globalAlpha = 0.08;
  for (let x = 0; x < CW; x += 48) {
    ctx.fillStyle = x % 96 === 0 ? '#000' : '#f2be60';
    ctx.fillRect(x, 0, 2, CH);
  }
  ctx.restore();

  // Warm overhead pendant light cone
  const spot = ctx.createRadialGradient(spotlightX, spotlightY, 24, spotlightX, spotlightY + 140, 340);
  spot.addColorStop(0, 'rgba(242, 190, 96, 0.22)');
  spot.addColorStop(0.5, 'rgba(242, 190, 96, 0.07)');
  spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, CW, CH);

  // Gentle floating dust motes
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const px = ((i * 97 + Math.sin(t * 0.35 + i) * 26) % CW + CW) % CW;
    const py = ((i * 63 + t * (6 + (i % 4) * 2)) % CH + CH) % CH;
    const alpha = 0.07 + 0.06 * Math.sin(t * 1.4 + i * 2.1);
    ctx.fillStyle = i % 3 === 0 ? `rgba(76, 194, 201, ${alpha})` : `rgba(242, 190, 96, ${alpha})`;
    ctx.beginPath();
    ctx.arc(px, py, 1.3 + (i % 2) * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export class MinigameManager {
  constructor(rootEl, sound = null) {
    this.rootEl = rootEl || document.body;
    this.sound = sound;
    this._open = false;
    this._session = null;
    this._buildDom();
  }

  _buildDom() {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'mg-backdrop hidden';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.innerHTML = `
      <div class="mg-card">
        <div class="mg-header">
          <div class="mg-title-block">
            <div class="mg-kicker"></div>
            <h2 class="mg-title"></h2>
          </div>
          <div class="mg-header-right">
            <span class="mg-stake-pill"></span>
            <button type="button" class="mg-close-btn" aria-label="Cancel mini-game (Esc)">✕</button>
          </div>
        </div>
        <div class="mg-stats-row"></div>
        <div class="mg-stage">
          <canvas class="mg-canvas"></canvas>
          <div class="mg-result hidden">
            <div class="mg-result-card">
              <div class="mg-result-kicker"></div>
              <div class="mg-result-headline"></div>
              <p class="mg-result-summary"></p>
              <div class="mg-result-pills"></div>
              <button type="button" class="mg-continue-btn">
                <span class="mg-continue-label">Continue</span>
                <span class="mg-continue-progress"></span>
              </button>
            </div>
          </div>
        </div>
        <div class="mg-footer">
          <div class="mg-hint-group"></div>
          <span class="mg-buzz-tag"></span>
        </div>
      </div>
    `;

    this.rootEl.appendChild(this.backdrop);

    this.kickerEl = this.backdrop.querySelector('.mg-kicker');
    this.titleEl = this.backdrop.querySelector('.mg-title');
    this.stakeEl = this.backdrop.querySelector('.mg-stake-pill');
    this.closeBtn = this.backdrop.querySelector('.mg-close-btn');
    this.statsRow = this.backdrop.querySelector('.mg-stats-row');
    this.canvas = this.backdrop.querySelector('.mg-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resultEl = this.backdrop.querySelector('.mg-result');
    this.resultCard = this.backdrop.querySelector('.mg-result-card');
    this.resultKicker = this.backdrop.querySelector('.mg-result-kicker');
    this.resultHeadline = this.backdrop.querySelector('.mg-result-headline');
    this.resultSummary = this.backdrop.querySelector('.mg-result-summary');
    this.resultPills = this.backdrop.querySelector('.mg-result-pills');
    this.continueBtn = this.backdrop.querySelector('.mg-continue-btn');
    this.continueLabel = this.backdrop.querySelector('.mg-continue-label');
    this.continueProgress = this.backdrop.querySelector('.mg-continue-progress');
    this.hintGroup = this.backdrop.querySelector('.mg-hint-group');
    this.buzzTag = this.backdrop.querySelector('.mg-buzz-tag');

    this.closeBtn.addEventListener('click', () => this.close());
    this.continueBtn.addEventListener('click', () => this._confirmResult());
    this.backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === this.backdrop) {
        this.close();
      }
    });
  }

  _configureCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(CW * dpr);
    this.canvas.height = Math.round(CH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  isOpen() {
    return this._open;
  }

  close() {
    if (!this._session) {
      this._open = false;
      this.backdrop.classList.add('hidden');
      return;
    }
    const s = this._session;
    const cancelPayload = {
      won: false,
      payout: 0,
      respectDelta: 0,
      summary: 'Walked away from the table.',
      cancelled: true,
    };
    if (s.kind === 'pour') {
      cancelPayload.perfectCount = 0;
    }
    this._teardownAndResolve(cancelPayload);
  }

  _confirmResult() {
    const s = this._session;
    if (!s || !s.result) return;
    this._teardownAndResolve(s.result);
  }

  _teardownAndResolve(payload) {
    const s = this._session;
    if (!s) return;
    this._session = null;
    this._open = false;

    if (s.rafId != null) cancelAnimationFrame(s.rafId);
    if (s.autoResolveTimer != null) clearTimeout(s.autoResolveTimer);
    if (s.cleanups) {
      for (const fn of s.cleanups) fn();
    }

    this.backdrop.classList.add('hidden');
    this.resultEl.classList.add('hidden');
    this.canvas.classList.remove('grab-mode');
    s.resolve(payload);
  }

  _setHeader({ kicker, title, stakeText, isJob = false, buzzNorm = 0, hints = [] }) {
    this.kickerEl.textContent = kicker;
    this.titleEl.textContent = title;
    this.stakeEl.textContent = stakeText;
    this.stakeEl.classList.toggle('job', isJob);
    this.hintGroup.innerHTML = hints.map((h) => `<span>${h}</span>`).join('');

    const pct = Math.round(buzzNorm * 100);
    if (pct >= 6) {
      this.buzzTag.textContent = `Buzz ${pct}% • Wobble`;
      this.buzzTag.className = 'mg-buzz-tag';
    } else {
      this.buzzTag.textContent = 'Steady Hands';
      this.buzzTag.className = 'mg-buzz-tag sober';
    }
  }

  _setStats(items) {
    this.statsRow.innerHTML = items
      .map(
        (it) => `
        <div class="mg-stat-chip">
          <span class="mg-stat-label">${it.label}</span>
          <span class="mg-stat-value ${it.tone || ''}">${it.value}</span>
        </div>`
      )
      .join('');
  }

  _spawnParticles(s, x, y, count, opts = {}) {
    const {
      colors = [PAL.brass, PAL.cream],
      speedMin = 40,
      speedMax = 190,
      sizeMin = 2,
      sizeMax = 4.5,
      gravity = 240,
      lifeMin = 0.25,
      lifeMax = 0.65,
      angleMin = 0,
      angleMax = Math.PI * 2,
      kind = 'circle',
    } = opts;
    for (let i = 0; i < count; i++) {
      const a = angleMin + Math.random() * (angleMax - angleMin);
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: colors[i % colors.length],
        life: lifeMin + Math.random() * (lifeMax - lifeMin),
        age: 0,
        gravity,
        kind,
      });
    }
  }

  _spawnPopup(s, x, y, text, color = PAL.brass, size = 18) {
    s.popups.push({ x, y, text, color, size, age: 0, life: 1.05, vy: -42 });
  }

  _updateEffects(s, dt) {
    s.shake = Math.max(0, s.shake - dt * 28);
    for (let i = s.particles.length - 1; i >= 0; i--) {
      const p = s.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        s.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = s.popups.length - 1; i >= 0; i--) {
      const pop = s.popups[i];
      pop.age += dt;
      if (pop.age >= pop.life) {
        s.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.28, dt);
    }
  }

  _drawEffects(ctx, s) {
    for (const p of s.particles) {
      const alpha = clamp(1 - p.age / p.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + p.age * 36, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-p.size * 1.6, -p.size * 0.45, p.size * 3.2, p.size * 0.9);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const pop of s.popups) {
      const t = pop.age / pop.life;
      const alpha = t < 0.7 ? 1 : clamp(1 - (t - 0.7) / 0.3, 0, 1);
      const scale = t < 0.14 ? lerp(0.65, 1.15, t / 0.14) : lerp(1.15, 1.0, Math.min(1, (t - 0.14) / 0.2));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, pop.y);
      ctx.scale(scale, scale);
      ctx.font = `900 ${pop.size}px 'Impact', 'Arial Narrow', 'Noto Sans Georgian', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(18, 12, 8, 0.92)';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }
  }

  _showResult(s, result, { kicker, headline, pills = [], autoMs = 1900 }) {
    if (s.result) return;
    s.result = result;
    s.resultShownAt = performance.now();
    s.resultAutoMs = autoMs;

    this.resultCard.className = `mg-result-card ${result.won ? 'win' : 'loss'}`;
    this.resultKicker.textContent = kicker;
    this.resultHeadline.textContent = headline;
    this.resultSummary.textContent = result.summary;
    this.resultPills.innerHTML = pills
      .map((p) => `<span class="mg-delta-pill ${p.tone}">${p.text}</span>`)
      .join('');
    this.continueLabel.textContent = 'Continue (Space)';
    this.continueProgress.style.transform = 'scaleX(1)';
    this.resultEl.classList.remove('hidden');

    if (autoMs > 0) {
      s.autoResolveTimer = setTimeout(() => {
        if (this._session === s) this._confirmResult();
      }, autoMs);
    }
  }

  _updateResultBar(s) {
    if (!s.result || !s.resultAutoMs) return;
    const elapsed = performance.now() - s.resultShownAt;
    const rem = clamp(1 - elapsed / s.resultAutoMs, 0, 1);
    this.continueProgress.style.transform = `scaleX(${rem.toFixed(3)})`;
  }

  _startSession(kind, handlers) {
    if (this._session) {
      this.close();
    }

    this._configureCanvas();
    this.resultEl.classList.add('hidden');
    this.backdrop.classList.remove('hidden');
    this._open = true;

    return new Promise((resolve) => {
      const s = {
        kind,
        resolve,
        rafId: null,
        autoResolveTimer: null,
        lastTs: performance.now(),
        time: 0,
        particles: [],
        popups: [],
        shake: 0,
        result: null,
        resultShownAt: 0,
        resultAutoMs: 0,
        cleanups: [],
      };
      this._session = s;

      const onKeyDown = (e) => {
        if (this._session !== s) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) this.close();
          return;
        }
        const isAction = e.code === 'Space' || e.key === ' ' || e.key === 'Enter';
        if (isAction) {
          e.preventDefault();
          e.stopPropagation();
          if (s.result) {
            if (!e.repeat && performance.now() - s.resultShownAt >= 450) {
              this._confirmResult();
            }
            return;
          }
          handlers.onKeyDown?.(e, s);
        }
      };

      const onKeyUp = (e) => {
        if (this._session !== s) return;
        const isAction = e.code === 'Space' || e.key === ' ' || e.key === 'Enter';
        if (isAction) {
          e.preventDefault();
          e.stopPropagation();
          if (!s.result) handlers.onKeyUp?.(e, s);
        }
      };

      const onPointerDown = (e) => {
        if (this._session !== s || e.button !== 0) return;
        if (s.result) {
          if (performance.now() - s.resultShownAt >= 450) {
            this._confirmResult();
          }
          return;
        }
        handlers.onPointerDown?.(e, s);
      };

      const onPointerUp = (e) => {
        if (this._session !== s || s.result) return;
        handlers.onPointerUp?.(e, s);
      };

      const onPointerLeave = () => {
        if (this._session !== s || s.result) return;
        handlers.onPointerLeave?.(s);
      };

      const onPointerCancel = () => {
        if (this._session !== s || s.result) return;
        handlers.onPointerCancel?.(s);
      };

      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onKeyUp, true);
      this.canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      this.canvas.addEventListener('pointerleave', onPointerLeave);
      this.canvas.addEventListener('pointercancel', onPointerCancel);

      s.cleanups.push(() => {
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keyup', onKeyUp, true);
        this.canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        this.canvas.removeEventListener('pointerleave', onPointerLeave);
        this.canvas.removeEventListener('pointercancel', onPointerCancel);
      });

      const tick = (now) => {
        if (this._session !== s) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTs) / 1000));
        s.lastTs = now;
        s.time += dt;

        this._updateEffects(s, dt);
        handlers.update?.(dt, s);

        const ctx = this.ctx;
        ctx.save();
        if (s.shake > 0.2) {
          const ox = (Math.random() - 0.5) * s.shake;
          const oy = (Math.random() - 0.5) * s.shake;
          ctx.translate(ox, oy);
        }
        handlers.render(ctx, s);
        this._drawEffects(ctx, s);
        ctx.restore();

        this._updateResultBar(s);
        s.rafId = requestAnimationFrame(tick);
      };

      handlers.init?.(s);
      s.rafId = requestAnimationFrame(tick);
    });
  }

  // ===========================================================================
  // 1. DARTS
  // ===========================================================================
  openDarts({ cash = 120, bet = 20, buzz = 0, duel = null } = {}) {
    const stake = Math.max(1, Math.round(Number(duel?.bet ?? bet) || 20));
    const buzzNorm = normalizeBuzz(buzz);
    const target = stake <= 12 ? 60 : stake <= 25 ? 75 : 90;
    const isDuel = Boolean(duel);
    const oppName = isDuel ? String(duel.opponentName || 'Friend') : '';

    this._setHeader({
      kicker: isDuel ? `PVP DUEL • VS ${oppName.toUpperCase()}` : 'SOUTH WALL CABINET • ბათუმი',
      title: 'PINTA DARTS',
      stakeText: isDuel ? `DUEL ${stake}₾` : `STAKE ${stake}₾`,
      buzzNorm,
      hints: ['<kbd>Space</kbd> / Click Throw', isDuel ? '<kbd>Esc</kbd> Forfeit Duel' : '<kbd>Esc</kbd> Cancel'],
    });
    this.canvas.classList.remove('grab-mode');

    const cx = 216;
    const cy = 192;
    const outerR = 148;
    const playR = 114;

    const scoreDart = (dx, dy) => {
      const dist = Math.hypot(dx, dy);
      const norm = dist / playR;
      if (norm <= 0.072) return { pts: 50, label: 'BULLSEYE!', mult: 'BULL', color: PAL.green };
      if (norm <= 0.15) return { pts: 25, label: 'OUTER BULL', mult: '25', color: PAL.brass };
      if (norm > 1.0) return { pts: 0, label: 'WOOD!', mult: 'MISS', color: PAL.red };

      // Angle measured clockwise from straight up (-PI/2)
      let ang = Math.atan2(dy, dx) + Math.PI / 2 + Math.PI / 20;
      if (ang < 0) ang += Math.PI * 2;
      const idx = Math.floor(ang / ((Math.PI * 2) / 20)) % 20;
      const base = DART_ORDER[idx];

      if (norm >= 0.54 && norm <= 0.635) {
        return { pts: base * 3, label: `TRIPLE ${base}!`, mult: `T${base}`, color: PAL.brass };
      }
      if (norm >= 0.90 && norm <= 1.0) {
        return { pts: base * 2, label: `DOUBLE ${base}!`, mult: `D${base}`, color: PAL.teal };
      }
      return { pts: base, label: `${base}`, mult: `${base}`, color: PAL.cream };
    };

    const drawDartboard = (ctx) => {
      // Open walnut cabinet backing
      roundRectPath(ctx, 26, 20, 380, 342, 12);
      ctx.fillStyle = '#23160f';
      ctx.fill();
      ctx.strokeStyle = PAL.brassDeep;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Side door hinge hints
      ctx.fillStyle = 'rgba(242, 190, 96, 0.45)';
      ctx.fillRect(28, 72, 6, 18);
      ctx.fillRect(28, 286, 6, 18);
      ctx.fillRect(398, 72, 6, 18);
      ctx.fillRect(398, 286, 6, 18);

      // Soft board shadow
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy + 5, outerR + 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fill();
      ctx.restore();

      // Black numbered surround
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fillStyle = '#120f0d';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#5c4b34';
      ctx.stroke();

      // 20 dartboard wedges
      const step = (Math.PI * 2) / 20;
      const startOffset = -Math.PI / 2 - step / 2;

      for (let i = 0; i < 20; i++) {
        const a0 = startOffset + i * step;
        const a1 = a0 + step;
        const isEven = i % 2 === 0;

        // Outer single
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, playR * 0.9, a0, a1);
        ctx.closePath();
        ctx.fillStyle = isEven ? PAL.boardBlack : PAL.boardCream;
        ctx.fill();

        // Double ring
        ctx.beginPath();
        ctx.arc(cx, cy, playR, a0, a1);
        ctx.arc(cx, cy, playR * 0.9, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = isEven ? PAL.boardRed : PAL.darkGreen;
        ctx.fill();

        // Triple ring
        ctx.beginPath();
        ctx.arc(cx, cy, playR * 0.635, a0, a1);
        ctx.arc(cx, cy, playR * 0.54, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = isEven ? PAL.boardRed : PAL.darkGreen;
        ctx.fill();

        // Subtle metal radial wire
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a0) * playR, cy + Math.sin(a0) * playR);
        ctx.strokeStyle = 'rgba(220, 212, 194, 0.52)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Outer number ring
        const mid = a0 + step / 2;
        const nx = cx + Math.cos(mid) * (playR + 17);
        const ny = cy + Math.sin(mid) * (playR + 17);
        ctx.font = `700 13px 'Inter', 'DejaVu Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e8dcc8';
        ctx.fillText(String(DART_ORDER[i]), nx, ny);
      }

      // Wire rings
      for (const frac of [0.54, 0.635, 0.9, 1.0]) {
        ctx.beginPath();
        ctx.arc(cx, cy, playR * frac, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(226, 218, 200, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Outer & inner bull
      ctx.beginPath();
      ctx.arc(cx, cy, playR * 0.15, 0, Math.PI * 2);
      ctx.fillStyle = PAL.darkGreen;
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, playR * 0.072, 0, Math.PI * 2);
      ctx.fillStyle = PAL.boardRed;
      ctx.fill();
      ctx.stroke();

      // Subtle glossy brass overhead lamp sheen
      const sheen = ctx.createRadialGradient(cx, cy - 110, 10, cx, cy - 40, 160);
      sheen.addColorStop(0, 'rgba(255, 224, 152, 0.14)');
      sheen.addColorStop(1, 'rgba(255, 224, 152, 0)');
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawStuckDart = (ctx, x, y, color, scale = 1) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // Shadow
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(14, 19);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Steel tip
      ctx.fillStyle = '#d4d8dc';
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Barrel
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(22, -20);
      ctx.strokeStyle = PAL.brass;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Flights
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(15, -14);
      ctx.lineTo(28, -32);
      ctx.lineTo(25, -19);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(15, -14);
      ctx.lineTo(34, -22);
      ctx.lineTo(22, -21);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const state = {
      dartsLeft: 3,
      total: 0,
      throws: [], // { x, y, pts, mult, color }
      flying: null, // { sx, sy, tx, ty, age, dur, scored }
      aimX: cx,
      aimY: cy,
      bulls: 0,
      done: false,
      phaseOffset: Math.random() * Math.PI * 2,
      flightColors: [PAL.teal, PAL.brass, PAL.red],
    };

    const syncStats = () => {
      this._setStats([
        { label: 'Darts Left', value: `${state.dartsLeft} / 3`, tone: state.dartsLeft > 0 ? 'teal' : 'amber' },
        { label: 'Score', value: `${state.total}`, tone: !isDuel && state.total >= target ? 'green' : 'amber' },
        { label: isDuel ? 'Opponent' : 'Target', value: isDuel ? oppName : `${target}+`, tone: isDuel ? 'teal' : '' },
        { label: 'Wallet', value: `${Math.round(cash)}₾`, tone: 'amber' },
      ]);
    };

    const throwDart = (s) => {
      if (state.done || state.flying || state.dartsLeft <= 0) return;

      const jitter = buzzNorm * 8.5;
      const tx = state.aimX + (Math.random() - 0.5) * 2 * jitter;
      const ty = state.aimY + (Math.random() - 0.5) * 2 * jitter;
      const color = state.flightColors[3 - state.dartsLeft];

      state.dartsLeft -= 1;
      state.flying = {
        sx: cx + 105,
        sy: CH + 12,
        tx,
        ty,
        age: 0,
        dur: 0.16,
        color,
      };
      this.sound?.playPunchSwing?.();
      syncStats();
    };

    const finishGame = (s) => {
      state.done = true;
      if (isDuel) {
        this.sound?.playUiTick?.();
        const duelScore = state.total;
        this._showResult(
          s,
          {
            won: true,
            payout: 0,
            respectDelta: 0,
            duelScore,
            score: duelScore,
            summary: `Scored ${duelScore} pts. Waiting for ${oppName} to finish!`,
            cancelled: false,
          },
          {
            kicker: 'PVP DARTS SUBMITTED',
            headline: `${duelScore} PTS`,
            pills: [
              { text: `Duel ${stake}₾`, tone: 'gold' },
              { text: `vs ${oppName}`, tone: 'teal' },
            ],
            autoMs: 1400,
          }
        );
        return;
      }
      const won = state.total >= target;
      const payout = won ? stake : -stake;
      const respectDelta = won
        ? 8 + Math.round(stake / 5) + (state.bulls > 0 ? 5 : 0)
        : -2;

      if (won) {
        this.sound?.playCashDing?.();
        this.sound?.playCheers?.();
      } else {
        this.sound?.playNpcOof?.(0.95);
      }

      const summary = won
        ? state.total >= 120
          ? `Scored ${state.total} vs ${target}! Deadeye of Batumi — Mikhail poured a nod of respect.`
          : `Scored ${state.total} (needed ${target}+). Nice grouping, Valeko!`
        : `Scored ${state.total} (needed ${target}+). Blame the draft beer and try again.`;

      const pills = [
        { text: `${formatLariDelta(payout)}`, tone: won ? 'pos' : 'neg' },
        { text: `${respectDelta >= 0 ? '+' : ''}${respectDelta} Respect`, tone: respectDelta >= 0 ? 'gold' : 'neg' },
        { text: `${state.total} pts`, tone: 'teal' },
      ];

      this._showResult(s, { won, payout, respectDelta, summary, score: state.total, cancelled: false }, {
        kicker: won ? 'DARTS VICTORY' : 'OUTSCORED',
        headline: won ? 'WIN!' : 'MISS!',
        pills,
        autoMs: 1950,
      });
    };

    return this._startSession('darts', {
      init: () => syncStats(),
      onKeyDown: (e, s) => {
        if (!e.repeat) throwDart(s);
      },
      onPointerDown: (_e, s) => throwDart(s),
      update: (dt, s) => {
        const t = s.time + state.phaseOffset;
        const speed = 1.15 + buzzNorm * 0.55;
        const swayAmp = 68 + buzzNorm * 40;
        const wobbleX = buzzNorm * 22 * Math.sin(t * 4.7);
        const wobbleY = buzzNorm * 18 * Math.cos(t * 5.9);

        // Smooth figure-8 sweep centered slightly above middle so skilled players can hunt 20/T20/Bull
        state.aimX = cx + Math.sin(t * speed * 1.13) * swayAmp + wobbleX;
        state.aimY = cy - 16 + Math.sin(t * speed * 1.71 + 0.6) * (66 + buzzNorm * 34) + wobbleY;

        if (state.flying) {
          state.flying.age += dt;
          if (state.flying.age >= state.flying.dur) {
            const { tx, ty, color } = state.flying;
            state.flying = null;
            const scored = scoreDart(tx - cx, ty - cy);
            state.total += scored.pts;
            if (scored.pts === 50 || scored.pts === 25) state.bulls += 1;
            state.throws.push({ x: tx, y: ty, color, ...scored });

            if (scored.pts === 50) {
              this.sound?.playCashDing?.();
              s.shake = 7;
              this._spawnParticles(s, tx, ty, 20, {
                colors: [PAL.green, PAL.brass, PAL.cream],
                speedMin: 60,
                speedMax: 220,
                kind: 'spark',
              });
            } else if (scored.pts >= 25) {
              this.sound?.playUiTick?.();
              s.shake = 4.5;
              this._spawnParticles(s, tx, ty, 12, {
                colors: [PAL.brass, PAL.cream],
                speedMin: 40,
                speedMax: 150,
                kind: 'spark',
              });
            } else {
              this.sound?.playPunchHit?.();
              s.shake = 3.2;
              this._spawnParticles(s, tx, ty, 6, {
                colors: ['#cbb595', '#f2be60'],
                speedMin: 30,
                speedMax: 90,
                lifeMax: 0.35,
              });
            }
            this._spawnPopup(s, tx, ty - 18, scored.pts > 0 ? `${scored.label} +${scored.pts}` : 'MISS!', scored.color, scored.pts >= 40 ? 22 : 17);
            syncStats();

            if (state.dartsLeft === 0) {
              setTimeout(() => {
                if (this._session === s && !state.done) finishGame(s);
              }, 380);
            }
          }
        }
      },
      render: (ctx, s) => {
        drawWalnutBackdrop(ctx, s.time, cx, 12);
        drawDartboard(ctx);

        // Stuck darts
        for (const d of state.throws) {
          drawStuckDart(ctx, d.x, d.y, d.color, 1);
        }

        // Right-side chalk scoreboard on walnut cabinet door
        roundRectPath(ctx, 416, 26, 128, 326, 10);
        ctx.fillStyle = '#141a16';
        ctx.fill();
        ctx.strokeStyle = 'rgba(242, 190, 96, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = PAL.brass;
        ctx.font = `800 11px 'Inter', sans-serif`;
        ctx.fillText('CHALK BOARD', 480, 50);

        ctx.strokeStyle = 'rgba(236, 217, 181, 0.28)';
        ctx.beginPath();
        ctx.moveTo(432, 62);
        ctx.lineTo(528, 62);
        ctx.stroke();

        for (let i = 0; i < 3; i++) {
          const y = 92 + i * 38;
          const th = state.throws[i];
          ctx.textAlign = 'left';
          ctx.fillStyle = PAL.muted;
          ctx.font = `700 12px 'JetBrains Mono', monospace`;
          ctx.fillText(`D${i + 1}`, 432, y);

          ctx.textAlign = 'right';
          if (th) {
            ctx.fillStyle = th.color;
            ctx.font = `800 16px 'JetBrains Mono', monospace`;
            ctx.fillText(`${th.mult} (${th.pts})`, 528, y);
          } else {
            ctx.fillStyle = 'rgba(203, 181, 149, 0.35)';
            ctx.font = `700 14px 'JetBrains Mono', monospace`;
            ctx.fillText('--', 528, y);
          }
        }

        ctx.strokeStyle = 'rgba(236, 217, 181, 0.32)';
        ctx.beginPath();
        ctx.moveTo(432, 198);
        ctx.lineTo(528, 198);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = PAL.muted;
        ctx.font = `800 10px 'Inter', sans-serif`;
        ctx.fillText(isDuel ? 'PVP SCORE' : 'TOTAL / TARGET', 480, 220);

        ctx.font = `900 30px 'Impact', 'Arial Narrow', sans-serif`;
        ctx.fillStyle = !isDuel && state.total >= target ? PAL.green : PAL.cream;
        ctx.fillText(`${state.total}`, 480, 250);

        ctx.font = `700 13px 'JetBrains Mono', monospace`;
        ctx.fillStyle = PAL.brass;
        ctx.fillText(isDuel ? `STAKE ${stake}₾` : `NEED ${target}+`, 480, 274);

        ctx.fillStyle = 'rgba(203, 181, 149, 0.72)';
        ctx.font = `600 10px 'JetBrains Mono', monospace`;
        ctx.fillText('BULL 50 • 25', 480, 310);
        ctx.fillText('INNER ×3 • OUT ×2', 480, 326);

        // Moving crosshair (plus faint double-vision ghost when buzzed!)
        if (!state.done && !state.flying && state.dartsLeft > 0) {
          if (buzzNorm > 0.25) {
            ctx.save();
            ctx.globalAlpha = 0.26 * buzzNorm;
            const gx = state.aimX + Math.sin(s.time * 7) * 14 * buzzNorm;
            const gy = state.aimY + Math.cos(s.time * 6) * 12 * buzzNorm;
            ctx.strokeStyle = PAL.brass;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(gx, gy, 15, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          const ax = state.aimX;
          const ay = state.aimY;
          ctx.save();
          ctx.strokeStyle = PAL.cream;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(ax, ay, 13, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = PAL.teal;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ax - 22, ay);
          ctx.lineTo(ax - 7, ay);
          ctx.moveTo(ax + 7, ay);
          ctx.lineTo(ax + 22, ay);
          ctx.moveTo(ax, ay - 22);
          ctx.lineTo(ax, ay - 7);
          ctx.moveTo(ax, ay + 7);
          ctx.lineTo(ax, ay + 22);
          ctx.stroke();

          ctx.fillStyle = PAL.red;
          ctx.beginPath();
          ctx.arc(ax, ay, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Flying dart animation
        if (state.flying) {
          const p = clamp(state.flying.age / state.flying.dur, 0, 1);
          const ease = 1 - Math.pow(1 - p, 2);
          const x = lerp(state.flying.sx, state.flying.tx, ease);
          const y = lerp(state.flying.sy, state.flying.ty, ease) - Math.sin(p * Math.PI) * 32;
          const sc = lerp(2.2, 1.0, ease);
          drawStuckDart(ctx, x, y, state.flying.color, sc);
        }
      },
    });
  }

  // ===========================================================================
  // 2. BEER PONG
  // ===========================================================================
  openBeerPong({ cash = 120, bet = 20, buzz = 0, duel = null } = {}) {
    const stake = Math.max(1, Math.round(Number(duel?.bet ?? bet) || 20));
    const buzzNorm = normalizeBuzz(buzz);
    const isDuel = Boolean(duel);
    const oppName = isDuel ? String(duel.opponentName || 'Friend') : '';

    this._setHeader({
      kicker: isDuel ? `PVP DUEL • VS ${oppName.toUpperCase()}` : 'SE CORNER TABLE • ბათუმი',
      title: 'BEER PONG',
      stakeText: isDuel ? `DUEL ${stake}₾` : `STAKE ${stake}₾`,
      buzzNorm,
      hints: ['<kbd>Space</kbd> / Click Lock Aim → Toss', isDuel ? 'Most cups sunk wins!' : '3+ Cups = 1.5× Bonus'],
    });
    this.canvas.classList.remove('grab-mode');

    // 6 glossy red Solo cups in 3-2-1 triangle at the far end of the perspective table
    const cups = [
      // Back row (3)
      { id: 0, x: 224, y: 126, rx: 19, ry: 7.5, sunk: false, tip: 0, row: 'BACK' },
      { id: 1, x: 280, y: 126, rx: 19, ry: 7.5, sunk: false, tip: 0, row: 'BACK' },
      { id: 2, x: 336, y: 126, rx: 19, ry: 7.5, sunk: false, tip: 0, row: 'BACK' },
      // Middle row (2)
      { id: 3, x: 251, y: 152, rx: 20.5, ry: 8.2, sunk: false, tip: 0, row: 'MID' },
      { id: 4, x: 309, y: 152, rx: 20.5, ry: 8.2, sunk: false, tip: 0, row: 'MID' },
      // Front cup (1)
      { id: 5, x: 280, y: 180, rx: 22, ry: 9.0, sunk: false, tip: 0, row: 'FRONT' },
    ];

    const state = {
      ballsLeft: 4,
      sunk: 0,
      phase: 'aim', // 'aim' | 'power' | 'flight' | 'done'
      aimNorm: 0, // -1..1
      aimX: 280,
      power: 0.35, // 0..1
      powerPhase: 0,
      flight: null,
      done: false,
      lastTip: '',
    };

    const syncStats = () => {
      this._setStats([
        { label: 'Balls Left', value: `${state.ballsLeft} / 4`, tone: state.ballsLeft > 0 ? 'teal' : 'amber' },
        { label: 'Cups Sunk', value: `${state.sunk} / 6`, tone: state.sunk >= 3 ? 'green' : state.sunk >= 2 ? 'amber' : '' },
        { label: isDuel ? 'Opponent' : 'Goal', value: isDuel ? oppName : '2+ Win • 3+ 1.5×', tone: 'teal' },
        { label: 'Wallet', value: `${Math.round(cash)}₾`, tone: 'amber' },
      ]);
    };

    const mapPowerToY = (p) => lerp(226, 98, clamp(p, 0, 1));

    const finishGame = (s) => {
      state.done = true;
      state.phase = 'done';
      if (isDuel) {
        this.sound?.playUiTick?.();
        const duelScore = state.sunk;
        this._showResult(
          s,
          {
            won: true,
            payout: 0,
            respectDelta: 0,
            duelScore,
            score: duelScore,
            summary: `Sunk ${duelScore}/4 cups. Waiting for ${oppName} to finish!`,
            cancelled: false,
          },
          {
            kicker: 'PVP BEER PONG SUBMITTED',
            headline: `${duelScore} CUPS`,
            pills: [
              { text: `Duel ${stake}₾`, tone: 'gold' },
              { text: `vs ${oppName}`, tone: 'teal' },
            ],
            autoMs: 1400,
          }
        );
        return;
      }
      const won = state.sunk >= 2;
      const payout = state.sunk >= 3 ? Math.round(stake * 1.5) : state.sunk >= 2 ? stake : -stake;
      const respectDelta = state.sunk >= 3 ? 18 : state.sunk >= 2 ? 10 : -2;

      if (won) {
        this.sound?.playCashDing?.();
        this.sound?.playCheers?.();
      } else {
        this.sound?.playNpcOof?.(1.0);
      }

      const summary =
        state.sunk >= 3
          ? `Sunk ${state.sunk}/4 balls! Pinta Pong Legend — bonus 1.5× payout!`
          : state.sunk === 2
          ? `Sunk 2/4 cups cleanly. Free-throw champion of the SE corner!`
          : `Only ${state.sunk} cup${state.sunk === 1 ? '' : 's'} sunk. Aim smoother, toss lighter!`;

      this._showResult(
        s,
        { won, payout, respectDelta, summary, score: state.sunk, cancelled: false },
        {
          kicker: state.sunk >= 3 ? '1.5× BONUS WIN' : won ? 'BEER PONG WIN' : 'DRIED OUT',
          headline: state.sunk >= 3 ? 'SPLASH KING!' : won ? 'WIN!' : 'SHORT!',
          pills: [
            { text: formatLariDelta(payout), tone: won ? 'pos' : 'neg' },
            { text: `${respectDelta >= 0 ? '+' : ''}${respectDelta} Respect`, tone: respectDelta >= 0 ? 'gold' : 'neg' },
            { text: `${state.sunk}/4 Sunk`, tone: 'teal' },
          ],
          autoMs: 1950,
        }
      );
    };

    const handleAction = (s) => {
      if (state.done || state.phase === 'flight') return;
      if (state.phase === 'aim') {
        state.phase = 'power';
        state.powerPhase = 0;
        state.power = 0.08;
        this.sound?.playUiTick?.();
        return;
      }
      if (state.phase === 'power') {
        const startX = 280;
        const startY = 344;
        const wobbleX = (Math.random() - 0.5) * buzzNorm * 22;
        const wobbleY = (Math.random() - 0.5) * buzzNorm * 16;
        const targetX = state.aimX + wobbleX;
        const targetY = mapPowerToY(state.power) + wobbleY;

        state.ballsLeft -= 1;
        state.phase = 'flight';
        state.flight = {
          sx: startX,
          sy: startY,
          tx: targetX,
          ty: targetY,
          age: 0,
          dur: 0.72,
          bouncing: false,
          bounceAge: 0,
          bvx: 0,
          bvy: 0,
          bx: targetX,
          by: targetY,
        };
        this.sound?.playPunchSwing?.();
        syncStats();
      }
    };

    const resolveLanding = (s, lx, ly) => {
      let bestCup = null;
      let bestDist = Infinity;
      for (const c of cups) {
        if (c.sunk) continue;
        const dx = (lx - c.x) / (c.rx * 1.15);
        const dy = (ly - c.y) / (c.ry * 1.45);
        const d = Math.hypot(dx, dy);
        if (d < bestDist) {
          bestDist = d;
          bestCup = c;
        }
      }

      if (bestCup && bestDist <= 1.0) {
        bestCup.sunk = true;
        state.sunk += 1;
        s.shake = 5.5;
        this.sound?.playGlassClink?.();
        this.sound?.playBeerPour?.();
        this._spawnParticles(s, bestCup.x, bestCup.y, 18, {
          colors: ['#ffffff', '#ffe8a8', PAL.brass],
          speedMin: 45,
          speedMax: 165,
          angleMin: -Math.PI * 0.95,
          angleMax: -Math.PI * 0.05,
          gravity: 340,
        });
        this._spawnPopup(s, bestCup.x, bestCup.y - 24, state.sunk >= 3 ? 'BONUSSS!!' : 'SPLASH!', state.sunk >= 3 ? PAL.green : PAL.brass, 20);
        state.flight = null;
        syncStats();

        if (state.ballsLeft <= 0 || state.sunk >= 6) {
          setTimeout(() => {
            if (this._session === s && !state.done) finishGame(s);
          }, 420);
        } else {
          state.phase = 'aim';
        }
        return;
      }

      if (bestCup && bestDist <= 1.42) {
        // Rim graze!
        this.sound?.playGlassClink?.();
        s.shake = 2.6;
        this._spawnPopup(s, lx, ly - 18, 'RIM OUT!', PAL.red, 17);
        this._spawnParticles(s, lx, ly, 6, { colors: ['#ffffff', PAL.red], speedMin: 30, speedMax: 100 });
      } else {
        this.sound?.playUiTick?.();
        this._spawnPopup(s, lx, ly - 16, ly < 110 ? 'OVERSHOT!' : 'SHORT!', PAL.muted, 15);
      }

      state.flight.bouncing = true;
      state.flight.bounceAge = 0;
      state.flight.bx = lx;
      state.flight.by = ly;
      state.flight.bvx = (lx - 280) * 1.1 + (Math.random() - 0.5) * 60;
      state.flight.bvy = ly < 110 ? -60 : -95;
    };

    const drawCup = (ctx, cup) => {
      ctx.save();
      ctx.translate(cup.x, cup.y);

      if (cup.sunk) {
        // Tipped empty silhouette & beer ring
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = PAL.brass;
        ctx.beginPath();
        ctx.ellipse(0, 14, cup.rx * 1.18, cup.ry * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const h = 34 + (cup.ry - 7.5) * 4.5;
      const topR = cup.rx;
      const botR = cup.rx * 0.68;

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, h + 2, botR * 1.25, cup.ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glossy red body
      const bodyGrad = ctx.createLinearGradient(-topR, 0, topR, 0);
      bodyGrad.addColorStop(0, '#96221c');
      bodyGrad.addColorStop(0.28, '#ef5847');
      bodyGrad.addColorStop(0.6, '#c93228');
      bodyGrad.addColorStop(1, '#731814');

      ctx.beginPath();
      ctx.moveTo(-topR, 0);
      ctx.lineTo(-botR, h);
      ctx.ellipse(0, h, botR, cup.ry * 0.65, 0, Math.PI, 0, true);
      ctx.lineTo(topR, 0);
      ctx.closePath();
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // Specular vertical stripe
      ctx.fillStyle = 'rgba(255, 225, 215, 0.24)';
      ctx.beginPath();
      ctx.moveTo(-topR * 0.48, 3);
      ctx.lineTo(-botR * 0.45, h - 3);
      ctx.lineTo(-botR * 0.24, h - 3);
      ctx.lineTo(-topR * 0.25, 3);
      ctx.closePath();
      ctx.fill();

      // White inner lip & golden beer
      ctx.beginPath();
      ctx.ellipse(0, 0, topR, cup.ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff9f0';
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(0, 0.8, topR * 0.84, cup.ry * 0.74, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#b96c1b';
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(-topR * 0.14, 0.2, topR * 0.56, cup.ry * 0.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 232, 160, 0.45)';
      ctx.fill();

      ctx.restore();
    };

    return this._startSession('beer_pong', {
      init: () => syncStats(),
      onKeyDown: (e, s) => {
        if (!e.repeat) handleAction(s);
      },
      onPointerDown: (_e, s) => handleAction(s),
      update: (dt, s) => {
        if (state.phase === 'aim') {
          const speed = 1.65 + buzzNorm * 0.7;
          const sway = Math.sin(s.time * speed) + buzzNorm * 0.22 * Math.sin(s.time * 4.3);
          state.aimNorm = clamp(sway, -1.06, 1.06);
          state.aimX = 280 + state.aimNorm * 96;
        } else if (state.phase === 'power') {
          const pSpeed = 1.75 + buzzNorm * 0.6;
          state.powerPhase += dt * pSpeed;
          // Smooth triangle-sine bounce from bottom up through front/mid/back rows
          state.power = 0.06 + 0.88 * (0.5 - 0.5 * Math.cos(state.powerPhase * Math.PI));
        } else if (state.phase === 'flight' && state.flight) {
          if (!state.flight.bouncing) {
            state.flight.age += dt;
            if (state.flight.age >= state.flight.dur) {
              resolveLanding(s, state.flight.tx, state.flight.ty);
            }
          } else {
            state.flight.bounceAge += dt;
            state.flight.bvy += 420 * dt;
            state.flight.bx += state.flight.bvx * dt;
            state.flight.by += state.flight.bvy * dt;
            if (state.flight.bounceAge >= 0.45) {
              state.flight = null;
              if (state.ballsLeft <= 0) {
                finishGame(s);
              } else {
                state.phase = 'aim';
              }
            }
          }
        }
      },
      render: (ctx, s) => {
        drawWalnutBackdrop(ctx, s.time, 280, 30);

        // Soft distant pub bokeh lights above table
        for (let i = 0; i < 9; i++) {
          const bx = 55 + i * 56;
          const by = 42 + Math.sin(i * 1.9) * 14;
          const alpha = 0.14 + 0.08 * Math.sin(s.time * 1.6 + i);
          ctx.fillStyle = i % 3 === 0 ? `rgba(76,194,201,${alpha})` : `rgba(242,190,96,${alpha})`;
          ctx.beginPath();
          ctx.arc(bx, by, 12 + (i % 3) * 4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Perspective walnut tabletop
        const tableGrad = ctx.createLinearGradient(0, 88, 0, CH);
        tableGrad.addColorStop(0, '#3a2417');
        tableGrad.addColorStop(0.5, '#4f3220');
        tableGrad.addColorStop(1, '#29180f');

        ctx.beginPath();
        ctx.moveTo(138, 92);
        ctx.lineTo(422, 92);
        ctx.lineTo(522, CH + 2);
        ctx.lineTo(38, CH + 2);
        ctx.closePath();
        ctx.fillStyle = tableGrad;
        ctx.fill();

        // Brass side trim rails
        ctx.strokeStyle = PAL.brass;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(138, 92);
        ctx.lineTo(38, CH + 2);
        ctx.moveTo(422, 92);
        ctx.lineTo(522, CH + 2);
        ctx.moveTo(138, 92);
        ctx.lineTo(422, 92);
        ctx.stroke();

        // Subtle center PINTA PONG line
        ctx.save();
        ctx.strokeStyle = 'rgba(242, 190, 96, 0.25)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(106, 250);
        ctx.lineTo(454, 250);
        ctx.stroke();
        ctx.restore();

        // Aim guide line across table
        if (state.phase === 'aim' || state.phase === 'power') {
          const targetY = state.phase === 'power' ? mapPowerToY(state.power) : 152;
          ctx.save();
          ctx.strokeStyle = state.phase === 'power' ? PAL.green : 'rgba(76, 194, 201, 0.78)';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(280, 344);
          ctx.lineTo(state.aimX, targetY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Reticle on table
          ctx.strokeStyle = state.phase === 'power' ? PAL.green : PAL.teal;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(state.aimX, targetY, 14, 6.2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Draw cups back-to-front so overlapping looks crisp
        for (const c of cups) drawCup(ctx, c);

        // Spare balls tray (bottom-left)
        for (let i = 0; i < state.ballsLeft; i++) {
          const bx = 76 + i * 24;
          const by = 342;
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.ellipse(bx, by + 6, 8, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
          const bGrad = ctx.createRadialGradient(bx - 3, by - 3, 1, bx, by, 8.5);
          bGrad.addColorStop(0, '#ffffff');
          bGrad.addColorStop(1, '#d6cfbe');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Ready ball at player hand
        if (state.phase === 'aim' || state.phase === 'power') {
          const bx = 280;
          const by = 344;
          const bGrad = ctx.createRadialGradient(bx - 4, by - 4, 2, bx, by, 12);
          bGrad.addColorStop(0, '#ffffff');
          bGrad.addColorStop(1, '#cbc2ae');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.arc(bx, by, 12, 0, Math.PI * 2);
          ctx.fill();
        }

        // Flying ping-pong ball (parabolic arc + shadow!)
        if (state.flight) {
          if (!state.flight.bouncing) {
            const p = clamp(state.flight.age / state.flight.dur, 0, 1);
            const x = lerp(state.flight.sx, state.flight.tx, p);
            const tableY = lerp(state.flight.sy, state.flight.ty, p);
            const arcH = Math.sin(p * Math.PI) * 118;
            const y = tableY - arcH;
            const r = lerp(12, 7.2, p);

            // Shadow
            ctx.fillStyle = `rgba(0,0,0,${lerp(0.36, 0.22, p)})`;
            ctx.beginPath();
            ctx.ellipse(x, tableY + 4, r * 1.1, r * 0.48, 0, 0, Math.PI * 2);
            ctx.fill();

            // Ball
            const bGrad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
            bGrad.addColorStop(0, '#ffffff');
            bGrad.addColorStop(1, '#cec4b0');
            ctx.fillStyle = bGrad;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = '#eee8d8';
            ctx.beginPath();
            ctx.arc(state.flight.bx, state.flight.by, 7, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Side Power Arc / Vertical Gauge
        const gx = 498;
        const gy = 96;
        const gw = 22;
        const gh = 188;
        roundRectPath(ctx, gx, gy, gw, gh, 10);
        ctx.fillStyle = 'rgba(14, 9, 6, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(242, 190, 96, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Sweet-spot zones (Back 0.72..0.86, Mid 0.54..0.72, Front 0.34..0.54)
        const fillZone = (pLow, pHigh, col) => {
          const yTop = gy + gh * (1 - pHigh);
          const yBot = gy + gh * (1 - pLow);
          ctx.fillStyle = col;
          ctx.fillRect(gx + 3, yTop, gw - 6, yBot - yTop);
        };
        fillZone(0.32, 0.50, 'rgba(242, 190, 96, 0.28)');
        fillZone(0.50, 0.70, 'rgba(109, 255, 142, 0.32)');
        fillZone(0.70, 0.86, 'rgba(76, 194, 201, 0.30)');

        // Power cursor bar
        const py = gy + gh * (1 - state.power);
        ctx.fillStyle = state.phase === 'power' ? PAL.green : PAL.brass;
        roundRectPath(ctx, gx - 5, py - 4, gw + 10, 8, 4);
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.font = `800 10px 'Inter', sans-serif`;
        ctx.fillStyle = PAL.brass;
        ctx.fillText('POWER', gx + gw / 2, gy - 10);

        // Phase instruction pill on canvas bottom-center
        if (!state.done && state.phase !== 'flight') {
          const msg = state.phase === 'aim' ? 'LOCK AIM (SPACE / CLICK)' : 'RELEASE POWER TO TOSS!';
          roundRectPath(ctx, 178, 300, 204, 26, 999);
          ctx.fillStyle = 'rgba(18, 12, 8, 0.85)';
          ctx.fill();
          ctx.strokeStyle = state.phase === 'power' ? PAL.green : PAL.teal;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = state.phase === 'power' ? PAL.green : PAL.cream;
          ctx.font = `800 11px 'Inter', sans-serif`;
          ctx.fillText(msg, 280, 317);
        }
      },
    });
  }

  // ===========================================================================
  // 3. ARM-WRESTLING
  // ===========================================================================
  openArmWrestle({ opponentName = 'Igor', difficulty = 'medium', bet = 25, buzz = 0, duel = null } = {}) {
    const isDuel = Boolean(duel);
    const displayOpp = isDuel ? String(duel.opponentName || opponentName || 'Friend') : opponentName;
    const diffKey = isDuel ? 'medium' : ARM_DIFFICULTY[difficulty] ? difficulty : 'medium';
    const cfg = ARM_DIFFICULTY[diffKey];
    const stake = Math.max(1, Math.round(Number(duel?.bet ?? bet) || 25));
    const buzzNorm = normalizeBuzz(buzz);

    this._setHeader({
      kicker: isDuel ? `PVP DUEL • VS ${displayOpp.toUpperCase()}` : `${cfg.tag} SHOWDOWN • ბათუმი`,
      title: isDuel ? `RACE VS ${displayOpp.toUpperCase()}` : `VALEKO VS ${String(opponentName).toUpperCase()}`,
      stakeText: isDuel ? `DUEL ${stake}₾` : `STAKE ${stake}₾`,
      buzzNorm,
      hints: ['MASH <kbd>Space</kbd> / Click Rapidly!', isDuel ? '<kbd>Esc</kbd> Forfeit Duel' : '<kbd>Esc</kbd> Forfeit'],
    });
    this.canvas.classList.add('grab-mode');

    const state = {
      phase: 'countdown', // 'countdown' | 'play' | 'done'
      countdownTimer: 0,
      lastBeep: -1,
      tension: 0, // -100 opponent wins .. +100 Valeko wins
      vel: 0,
      mashCount: 0,
      lastMashTime: -1,
      hitFlash: 0,
      aiSurgeActive: false,
      done: false,
      elapsedPlay: 0,
      statsTimer: 0,
    };

    const syncStats = () => {
      const pct = Math.round(state.tension);
      this._setStats([
        { label: 'Match', value: state.phase === 'countdown' ? 'READY...' : 'LIVE!', tone: state.phase === 'play' ? 'green' : 'amber' },
        { label: 'Balance', value: `${pct > 0 ? '+' : ''}${pct}%`, tone: pct >= 0 ? 'green' : 'red' },
        { label: 'Opponent', value: `${opponentName} (${diffKey.toUpperCase()})`, tone: 'teal' },
        { label: 'Taps', value: `${state.mashCount}`, tone: 'amber' },
      ]);
    };

    const pushRight = (s) => {
      if (state.done || state.phase !== 'play') return;
      state.mashCount += 1;

      const buzzPenalty = 1 - buzzNorm * 0.22;
      let burst = cfg.playerBurst * buzzPenalty;
      if (buzzNorm > 0.35 && Math.random() < buzzNorm * 0.14) {
        burst *= 0.45;
        this._spawnPopup(s, 220, 148, 'ELBOW SLIP!', PAL.brass, 16);
      }

      state.vel += burst * 2.4;
      state.tension = clamp(state.tension + burst * 0.52, -100, 100);
      state.hitFlash = 0.22;
      s.shake = Math.min(9, s.shake + 2.8);
      state.lastMashTime = s.time;

      if (state.mashCount % 3 === 0) this.sound?.playUiTick?.();

      const handX = 280 + state.tension * 1.1;
      this._spawnParticles(s, handX, 175, 4, {
        colors: [PAL.brass, PAL.cream, '#ffcf6b'],
        speedMin: 40,
        speedMax: 145,
        kind: 'spark',
        lifeMax: 0.35,
      });
      if (Math.random() < 0.45) {
        this._spawnParticles(s, Math.random() < 0.5 ? 160 : 400, 130, 2, {
          colors: ['#b5ecff', '#ffffff'],
          speedMin: 45,
          speedMax: 110,
          gravity: 300,
          lifeMax: 0.45,
        });
      }
      syncStats();
    };

    const finishGame = (s, won) => {
      if (state.done) return;
      state.done = true;
      state.phase = 'done';
      const finalTension = state.tension;
      state.tension = won ? 100 : -100;
      s.shake = 12;

      if (isDuel) {
        const duelScore = computeArmWrestleDuelScore({
          won,
          mashCount: state.mashCount,
          tension: finalTension,
        });
        this.sound?.playPunchHit?.();
        this._showResult(
          s,
          {
            won: true,
            payout: 0,
            respectDelta: 0,
            duelScore,
            score: duelScore,
            summary: `${won ? 'Pinned!' : 'Held out!'} Submitted ${duelScore} pts (${state.mashCount} taps). Waiting for ${displayOpp}!`,
            cancelled: false,
          },
          {
            kicker: 'PVP ARM-WRESTLE SUBMITTED',
            headline: `${duelScore} PTS`,
            pills: [
              { text: `Duel ${stake}₾`, tone: 'gold' },
              { text: `${state.mashCount} Taps`, tone: 'teal' },
            ],
            autoMs: 1400,
          }
        );
        return;
      }

      const payout = won ? stake : -stake;
      const respectDelta = won ? cfg.respectWin : cfg.respectLose;

      this.sound?.playPunchHit?.();
      if (won) {
        this.sound?.playCheers?.();
        this.sound?.playCashDing?.();
      } else {
        this.sound?.playNpcOof?.(0.85);
      }

      this._spawnParticles(s, won ? 410 : 150, 240, 28, {
        colors: won ? [PAL.green, PAL.brass, PAL.cream] : [PAL.red, PAL.brass],
        speedMin: 70,
        speedMax: 240,
        kind: 'spark',
      });

      const summary = won
        ? `Valeko slammed ${opponentName}'s wrist onto the walnut! ${opponentName} ${cfg.tauntWin}`
        : `${opponentName} ${cfg.tauntLose}`;

      this._showResult(
        s,
        { won, payout, respectDelta, summary, score: state.mashCount, cancelled: false },
        {
          kicker: won ? 'WRIST SLAM!' : 'PINNED!',
          headline: won ? 'VICTORY!' : 'DEFEAT!',
          pills: [
            { text: formatLariDelta(payout), tone: won ? 'pos' : 'neg' },
            { text: `${respectDelta >= 0 ? '+' : ''}${respectDelta} Respect`, tone: respectDelta >= 0 ? 'gold' : 'neg' },
            { text: `${state.mashCount} Taps`, tone: 'teal' },
          ],
          autoMs: 2050,
        }
      );
    };

    const drawArm = (ctx, shoulderX, shoulderY, handX, handY, sleeveCol, trimCol, flip) => {
      // Forearm & sleeve polygon
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Elbow pad on table
      ctx.fillStyle = '#1b1411';
      roundRectPath(ctx, shoulderX - 24, shoulderY - 6, 48, 16, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(242, 190, 96, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Bicep / upper sleeve stub
      ctx.strokeStyle = sleeveCol;
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.moveTo(shoulderX + (flip ? 34 : -34), shoulderY - 12);
      ctx.lineTo(shoulderX, shoulderY - 4);
      ctx.stroke();

      // Cuff trim
      ctx.strokeStyle = trimCol;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(shoulderX + (flip ? 6 : -6), shoulderY - 22);
      ctx.lineTo(shoulderX + (flip ? -6 : 6), shoulderY + 12);
      ctx.stroke();

      // Forearm skin
      const skinGrad = ctx.createLinearGradient(shoulderX, shoulderY, handX, handY);
      skinGrad.addColorStop(0, '#dba985');
      skinGrad.addColorStop(1, '#f0c4a0');
      ctx.strokeStyle = '#6c3e26';
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY - 4);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      ctx.strokeStyle = skinGrad;
      ctx.lineWidth = 23;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY - 4);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      ctx.restore();
    };

    return this._startSession('arm_wrestle', {
      init: () => syncStats(),
      onKeyDown: (e, s) => {
        if (!e.repeat) pushRight(s);
      },
      onPointerDown: (_e, s) => pushRight(s),
      update: (dt, s) => {
        state.hitFlash = Math.max(0, state.hitFlash - dt);

        if (state.phase === 'countdown') {
          state.countdownTimer += dt;
          const beat = Math.floor(state.countdownTimer / 0.55);
          if (beat !== state.lastBeep && beat <= 3) {
            state.lastBeep = beat;
            this.sound?.playUiTick?.();
            if (beat === 3) {
              this.sound?.playPunchHit?.();
              state.phase = 'play';
              syncStats();
            }
          }
          return;
        }

        if (state.phase === 'play') {
          state.elapsedPlay += dt;
          const surge = Math.sin(state.elapsedPlay * 2.2) * cfg.aiSurge;
          const bossRoar = diffKey === 'boss' && Math.sin(state.elapsedPlay * 1.15) > 0.78;
          state.aiSurgeActive = bossRoar;
          const aiForce = cfg.aiPush + surge + (bossRoar ? 7.5 : 0);

          state.tension -= aiForce * dt;
          state.tension += state.vel * dt;
          state.vel *= Math.pow(0.06, dt);

          // Tiny shake when near edges
          if (Math.abs(state.tension) > 72) {
            s.shake = Math.max(s.shake, 1.5);
          }

          if (state.tension >= 100) {
            finishGame(s, true);
          } else if (state.tension <= -100) {
            finishGame(s, false);
          } else {
            state.statsTimer += dt;
            if (state.statsTimer >= 0.1) {
              state.statsTimer = 0;
              syncStats();
            }
          }
        }
      },
      render: (ctx, s) => {
        drawWalnutBackdrop(ctx, s.time, 280, 26);

        // Cheering silhouettes in background
        ctx.save();
        ctx.fillStyle = 'rgba(12, 8, 6, 0.55)';
        for (let i = 0; i < 6; i++) {
          const sx = 64 + i * 88;
          const bob = state.phase === 'play' ? Math.sin(s.time * 6 + i * 1.3) * 4 : 0;
          ctx.beginPath();
          ctx.arc(sx, 148 + bob, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(sx, 200 + bob, 30, 36, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Heavy walnut bar counter surface
        const barGrad = ctx.createLinearGradient(0, 250, 0, CH);
        barGrad.addColorStop(0, '#5c3921');
        barGrad.addColorStop(0.22, '#3d2414');
        barGrad.addColorStop(1, '#180f09');
        ctx.fillStyle = barGrad;
        ctx.fillRect(0, 252, CW, CH - 252);

        ctx.strokeStyle = PAL.brass;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 252);
        ctx.lineTo(CW, 252);
        ctx.stroke();

        // Pin cushions on left & right win zones
        roundRectPath(ctx, 56, 232, 64, 22, 8);
        ctx.fillStyle = state.tension <= -70 ? PAL.red : '#521d1a';
        ctx.fill();
        ctx.strokeStyle = PAL.red;
        ctx.lineWidth = 2;
        ctx.stroke();

        roundRectPath(ctx, 440, 232, 64, 22, 8);
        ctx.fillStyle = state.tension >= 70 ? PAL.green : '#184225';
        ctx.fill();
        ctx.strokeStyle = PAL.green;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Locked arms geometry pivoting from elbows
        const leftElbowX = 165;
        const rightElbowX = 395;
        const elbowY = 248;
        const norm = clamp(state.tension / 100, -1, 1);
        const angle = norm * 1.18; // radians; +1 leans right toward opponent's pad
        const tremor = state.phase === 'play' ? Math.sin(s.time * 42) * (1.8 + Math.abs(norm) * 2.5) : 0;

        const handX = 280 + Math.sin(angle) * 116 + tremor;
        const handY = 246 - Math.cos(angle) * 112;

        // Impact ring behind locked fists
        if (state.hitFlash > 0) {
          ctx.save();
          ctx.globalAlpha = state.hitFlash * 2.6;
          ctx.strokeStyle = PAL.brass;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(handX, handY, 26 + (0.22 - state.hitFlash) * 120, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Valeko (pale-yellow hoodie sleeve!) vs Opponent
        drawArm(ctx, leftElbowX, elbowY, handX, handY, '#e9dc92', '#26211d', false);
        drawArm(ctx, rightElbowX, elbowY, handX, handY, cfg.sleeve, cfg.sleeveTrim, true);

        // Locked fists
        ctx.save();
        ctx.translate(handX, handY);
        ctx.fillStyle = '#e7b993';
        ctx.strokeStyle = '#5c311b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Knuckle creases
        ctx.strokeStyle = 'rgba(92, 49, 27, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-8, -9);
        ctx.lineTo(-8, 6);
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 7);
        ctx.moveTo(8, -8);
        ctx.lineTo(8, 6);
        ctx.stroke();
        ctx.restore();

        // Fighter nameplates
        ctx.textAlign = 'center';
        ctx.font = `900 18px 'Impact', 'Arial Narrow', 'Noto Sans Georgian', sans-serif`;
        ctx.fillStyle = '#f6e79d';
        ctx.fillText('VALEKO', 112, 92);
        ctx.fillStyle = state.aiSurgeActive ? PAL.red : cfg.sleeveTrim;
        ctx.fillText(String(opponentName).toUpperCase(), 448, 92);

        if (state.aiSurgeActive) {
          ctx.font = `800 11px 'Inter', sans-serif`;
          ctx.fillStyle = PAL.red;
          ctx.fillText('SURGE!!', 448, 110);
        }

        // Tension meter bar at bottom
        const mx = 60;
        const my = 310;
        const mw = 440;
        const mh = 22;

        roundRectPath(ctx, mx, my, mw, mh, 11);
        ctx.fillStyle = '#120c08';
        ctx.fill();

        // Win/loss edge glow zones
        ctx.fillStyle = 'rgba(224, 83, 68, 0.35)';
        ctx.fillRect(mx + 2, my + 2, 44, mh - 4);
        ctx.fillStyle = 'rgba(109, 255, 142, 0.35)';
        ctx.fillRect(mx + mw - 46, my + 2, 44, mh - 4);

        // Filled bar from center
        const center = mx + mw / 2;
        const fillW = (norm * (mw - 8)) / 2;
        ctx.fillStyle = norm >= 0 ? PAL.green : PAL.red;
        ctx.fillRect(norm >= 0 ? center : center + fillW, my + 4, Math.abs(fillW), mh - 8);

        ctx.strokeStyle = PAL.brass;
        ctx.lineWidth = 2;
        roundRectPath(ctx, mx, my, mw, mh, 11);
        ctx.stroke();

        // Center notch
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(center - 1.5, my - 4, 3, mh + 8);

        ctx.font = `800 11px 'Inter', sans-serif`;
        ctx.fillStyle = PAL.red;
        ctx.textAlign = 'left';
        ctx.fillText('PINNED', mx, my + 39);
        ctx.fillStyle = PAL.green;
        ctx.textAlign = 'right';
        ctx.fillText('VALEKO WINS', mx + mw, my + 39);

        // Big countdown overlay
        if (state.phase === 'countdown') {
          const idx = Math.floor(state.countdownTimer / 0.55);
          const label = idx === 0 ? '3' : idx === 1 ? '2' : idx === 2 ? '1' : 'GO!';
          ctx.save();
          ctx.font = `900 72px 'Impact', 'Arial Narrow', sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 7;
          ctx.strokeStyle = '#18110c';
          ctx.strokeText(label, 280, 178);
          ctx.fillStyle = label === 'GO!' ? PAL.green : PAL.brass;
          ctx.fillText(label, 280, 178);
          ctx.restore();
        } else if (state.phase === 'play' && state.elapsedPlay < 0.7) {
          ctx.save();
          ctx.globalAlpha = 1 - state.elapsedPlay / 0.7;
          ctx.font = `900 44px 'Impact', 'Arial Narrow', sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = PAL.green;
          ctx.fillText('MASH!!', 280, 74);
          ctx.restore();
        }
      },
    });
  }

  // ===========================================================================
  // 4. POUR SHIFT (Help Mikhail 'grold' Pour 3 Pints — Anti-Softlock Job!)
  // ===========================================================================
  openPourShift({ buzz = 0 } = {}) {
    const buzzNorm = normalizeBuzz(buzz);

    this._setHeader({
      kicker: "HELP MIKHAIL 'GROLD' • ANTI-SOFTLOCK SHIFT",
      title: 'POUR SHIFT (3 PINTS)',
      stakeText: 'JOB • 0₾ STAKE',
      isJob: true,
      buzzNorm,
      hints: ['HOLD <kbd>Space</kbd> / Mouse to Pour', 'Release inside 82–90% Gold Zone'],
    });
    this.canvas.classList.add('grab-mode');

    const state = {
      orderIdx: 0,
      fill: 0, // 0..1.08 (liquid + foam height inside glass)
      pouring: false,
      tilt: 0, // 0..1 tilted while pouring
      tapPull: 0, // 0..1 brass tap handle pull
      earned: 0,
      respect: 0,
      perfectCount: 0,
      goodCount: 0,
      results: [], // { name, grade, pay, fillPct }
      betweenTimer: 0,
      betweenMsg: '',
      betweenTone: PAL.brass,
      pourSfxTimer: 0,
      done: false,
      bubbles: [],
      overflowFoam: 0,
    };

    const syncStats = () => {
      const ord = POUR_ORDERS[Math.min(state.orderIdx, POUR_ORDERS.length - 1)];
      this._setStats([
        { label: 'Order', value: `${Math.min(state.orderIdx + 1, 3)} / 3`, tone: 'teal' },
        { label: 'Pint', value: ord.name, tone: 'amber' },
        { label: 'Earned', value: `+${state.earned}₾`, tone: 'green' },
        { label: 'Perfect', value: `${state.perfectCount} / 3`, tone: 'amber' },
      ]);
    };

    const scoreCurrentPint = (s) => {
      const ord = POUR_ORDERS[state.orderIdx];
      const pct = Math.round(state.fill * 100);
      let pay = 3;
      let resp = 1;
      let grade = 'OK';
      let msg = '';
      let tone = PAL.red;

      if (pct >= 82 && pct <= 90) {
        pay = 15;
        resp = 10;
        grade = 'PERFECT';
        state.perfectCount += 1;
        msg = `PERFECT POUR! (${pct}%) +15₾`;
        tone = PAL.green;
        this.sound?.playCashDing?.();
        s.shake = 5;
        this._spawnParticles(s, 280, 198, 22, {
          colors: [PAL.green, PAL.brass, PAL.cream],
          speedMin: 55,
          speedMax: 195,
          kind: 'spark',
        });
      } else if (pct >= 72 && pct <= 96) {
        pay = 9;
        resp = 5;
        grade = 'GOOD';
        state.goodCount += 1;
        msg = `NICE PINT! (${pct}%) +9₾`;
        tone = PAL.brass;
        this.sound?.playGlassClink?.();
        this._spawnParticles(s, 280, 198, 10, {
          colors: [PAL.brass, '#fff8e0'],
          speedMin: 35,
          speedMax: 120,
        });
      } else if (pct > 96) {
        pay = 3;
        resp = 1;
        grade = 'OVERFLOW';
        state.overflowFoam = 1;
        msg = `FOAM VOLCANO! (${pct}%) +3₾ tip`;
        tone = PAL.red;
        this.sound?.playBurp?.();
        s.shake = 7;
        this._spawnParticles(s, 280, 174, 28, {
          colors: ['#ffffff', '#f5e8cc', PAL.cream],
          speedMin: 50,
          speedMax: 185,
          angleMin: -Math.PI,
          angleMax: 0,
          gravity: 340,
        });
      } else {
        pay = 3;
        resp = 1;
        grade = 'SHORT';
        msg = `SHORT POUR! (${pct}%) +3₾ tip`;
        tone = PAL.red;
        this.sound?.playNpcOof?.(1.1);
      }

      state.earned += pay;
      state.respect += resp;
      state.results.push({ name: ord.name, grade, pay, fillPct: pct });
      state.betweenMsg = msg;
      state.betweenTone = tone;
      state.betweenTimer = 1.05;
      state.pouring = false;

      this._spawnPopup(s, 280, 132, msg, tone, 19);
      syncStats();
    };

    const startPour = () => {
      if (state.done || state.betweenTimer > 0) return;
      state.pouring = true;
    };

    const stopPour = (s) => {
      if (!state.pouring || state.done || state.betweenTimer > 0) return;
      state.pouring = false;
      // Ignore tiny accidental tap before any meaningful beer hits the glass
      if (state.fill < 0.14) {
        this._spawnPopup(s, 280, 152, 'HOLD TO POUR!', PAL.teal, 16);
        return;
      }
      scoreCurrentPint(s);
    };

    const finishShift = (s) => {
      state.done = true;
      // Anti-softlock guarantee: minimum +6₾ payout if player finished all 3 pints
      const payout = Math.max(6, state.earned);
      const respectDelta = Math.max(3, state.respect);
      const perfectCount = state.perfectCount;

      this.sound?.playCashDing?.();
      if (perfectCount >= 2) this.sound?.playCheers?.();

      const summary =
        perfectCount === 3
          ? `3/3 PERFECT pours! Mikhail 'grold' hands you a crisp ${payout}₾ shift bonus and calls you Sous-Barkeep.`
          : perfectCount >= 1
          ? `Shift done! ${perfectCount} perfect pint${perfectCount > 1 ? 's' : ''}. Mikhail pays you ${payout}₾.`
          : `Bit foamy, brother, but work is work — Mikhail tips ${payout}₾ so you stay in the game.`;

      this._showResult(
        s,
        { won: true, payout, respectDelta, summary, perfectCount, cancelled: false },
        {
          kicker: "MIKHAIL 'GROLD' PAYS OUT",
          headline: perfectCount >= 2 ? 'MASTER POUR!' : 'SHIFT DONE!',
          pills: [
            { text: `+${payout}₾`, tone: 'pos' },
            { text: `+${respectDelta} Respect`, tone: 'gold' },
            { text: `${perfectCount}/3 Perfect`, tone: 'teal' },
          ],
          autoMs: 2100,
        }
      );
    };

    return this._startSession('pour', {
      init: () => syncStats(),
      onKeyDown: (e) => {
        if (!e.repeat) startPour();
      },
      onKeyUp: (_e, s) => stopPour(s),
      onPointerDown: () => startPour(),
      onPointerUp: (_e, s) => stopPour(s),
      onPointerCancel: (s) => stopPour(s),
      update: (dt, s) => {
        // Animate handle pull & glass tilt
        state.tapPull = lerp(state.tapPull, state.pouring ? 1 : 0, Math.min(1, dt * 14));
        state.tilt = lerp(state.tilt, state.pouring ? 1 : 0, Math.min(1, dt * 8));
        state.overflowFoam = Math.max(0, state.overflowFoam - dt * 0.45);

        if (state.betweenTimer > 0) {
          state.betweenTimer -= dt;
          if (state.betweenTimer <= 0 && !state.done) {
            state.orderIdx += 1;
            if (state.orderIdx >= POUR_ORDERS.length) {
              finishShift(s);
            } else {
              state.fill = 0;
              state.bubbles = [];
              state.betweenMsg = '';
              syncStats();
            }
          }
          return;
        }

        if (state.pouring && !state.done) {
          const ord = POUR_ORDERS[state.orderIdx];
          const buzzJitter = 1 + buzzNorm * 0.28 * Math.sin(s.time * 9.5);
          state.fill += ord.fillSpeed * buzzJitter * dt;

          state.pourSfxTimer -= dt;
          if (state.pourSfxTimer <= 0) {
            this.sound?.playBeerPour?.();
            state.pourSfxTimer = 0.56;
          }

          if (Math.random() < 0.72) {
            state.bubbles.push({
              x: (Math.random() - 0.5) * 62,
              y: Math.random() * 0.25,
              r: 1.5 + Math.random() * 2.8,
              sp: 0.22 + Math.random() * 0.35,
            });
          }

          // Auto overflow past 106%
          if (state.fill >= 1.06) {
            state.fill = 1.06;
            scoreCurrentPint(s);
          }
        }

        for (let i = state.bubbles.length - 1; i >= 0; i--) {
          const b = state.bubbles[i];
          b.y += b.sp * dt;
          if (b.y > 1) state.bubbles.splice(i, 1);
        }
      },
      render: (ctx, s) => {
        drawWalnutBackdrop(ctx, s.time, 280, 18);

        const ord = POUR_ORDERS[Math.min(state.orderIdx, POUR_ORDERS.length - 1)];

        // Back tiled bar splash
        ctx.save();
        ctx.fillStyle = 'rgba(20, 26, 26, 0.55)';
        ctx.fillRect(0, 0, CW, 316);
        ctx.strokeStyle = 'rgba(76, 194, 201, 0.08)';
        ctx.lineWidth = 1;
        for (let y = 26; y < 316; y += 30) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(CW, y);
          ctx.stroke();
        }
        for (let x = 0; x < CW; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 316);
          ctx.stroke();
        }
        ctx.restore();

        // Brass tap tower & handle
        const tapX = 280;
        const spoutY = 112;
        roundRectPath(ctx, tapX - 28, 0, 56, 76, 8);
        const towerGrad = ctx.createLinearGradient(tapX - 28, 0, tapX + 28, 0);
        towerGrad.addColorStop(0, '#8d6219');
        towerGrad.addColorStop(0.45, '#f4ca75');
        towerGrad.addColorStop(1, '#785012');
        ctx.fillStyle = towerGrad;
        ctx.fill();

        // Tap spout
        ctx.fillStyle = '#c5973b';
        roundRectPath(ctx, tapX - 9, 72, 18, 40, 5);
        ctx.fill();
        ctx.fillStyle = '#402c0a';
        ctx.beginPath();
        ctx.ellipse(tapX, spoutY, 8, 3, 0, 0, Math.PI * 2);
        ctx.fill();

        // Pivoting wooden handle reading ПИНТА
        ctx.save();
        ctx.translate(tapX + 24, 58);
        ctx.rotate(lerp(-0.22, 0.56, state.tapPull));
        ctx.fillStyle = '#49301e';
        roundRectPath(ctx, -9, -62, 18, 56, 6);
        ctx.fill();
        ctx.strokeStyle = PAL.brass;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.save();
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = PAL.cream;
        ctx.font = `800 8.5px 'Inter', 'Noto Sans Georgian', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ПИНТА', 34, 0.5);
        ctx.restore();
        ctx.fillStyle = PAL.brass;
        ctx.beginPath();
        ctx.arc(0, -64, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Bar drip tray
        roundRectPath(ctx, 110, 316, 340, 26, 6);
        ctx.fillStyle = '#25211e';
        ctx.fill();
        ctx.strokeStyle = 'rgba(242, 190, 96, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        for (let gx = 128; gx < 436; gx += 16) {
          ctx.beginPath();
          ctx.moveTo(gx, 320);
          ctx.lineTo(gx, 338);
          ctx.stroke();
        }

        // Order tickets along left side
        ctx.textAlign = 'left';
        ctx.font = `800 10px 'Inter', sans-serif`;
        ctx.fillStyle = PAL.teal;
        ctx.fillText('SHIFT TICKETS', 26, 46);
        for (let i = 0; i < POUR_ORDERS.length; i++) {
          const y = 62 + i * 52;
          const res = state.results[i];
          const active = i === state.orderIdx && !state.done;
          roundRectPath(ctx, 22, y, 132, 42, 8);
          ctx.fillStyle = active ? 'rgba(242, 190, 96, 0.16)' : 'rgba(14, 10, 8, 0.72)';
          ctx.fill();
          ctx.strokeStyle = res
            ? res.grade === 'PERFECT'
              ? PAL.green
              : res.grade === 'GOOD'
              ? PAL.brass
              : PAL.red
            : active
            ? PAL.brass
            : 'rgba(242, 190, 96, 0.2)';
          ctx.lineWidth = active ? 2 : 1;
          ctx.stroke();

          ctx.fillStyle = PAL.cream;
          ctx.font = `700 11px 'Inter', 'Noto Sans Georgian', sans-serif`;
          ctx.fillText(POUR_ORDERS[i].name, 30, y + 17);
          ctx.font = `700 10px 'JetBrains Mono', monospace`;
          ctx.fillStyle = res
            ? res.grade === 'PERFECT'
              ? PAL.green
              : res.grade === 'GOOD'
              ? PAL.brass
              : PAL.red
            : PAL.muted;
          ctx.fillText(res ? `${res.grade} +${res.pay}₾` : active ? 'POURING NOW' : 'QUEUED', 30, y + 33);
        }

        // Vertical beer pour stream (drawn behind glass rim when pouring)
        const glassBottomY = 314;
        const glassH = 148;
        const glassTopY = glassBottomY - glassH;
        const glassTopW = 104;
        const glassBotW = 72;

        if (state.pouring) {
          const streamW = 10 + Math.sin(s.time * 28) * 1.6;
          const streamGrad = ctx.createLinearGradient(tapX - streamW, 0, tapX + streamW, 0);
          streamGrad.addColorStop(0, ord.liquidBot);
          streamGrad.addColorStop(0.5, ord.liquidTop);
          streamGrad.addColorStop(1, ord.liquidBot);
          ctx.fillStyle = streamGrad;
          ctx.fillRect(tapX - streamW / 2, spoutY, streamW, glassBottomY - spoutY - Math.min(state.fill, 1) * glassH + 14);
        }

        // Faceted Pint Glass (tilts gently during pour!)
        ctx.save();
        ctx.translate(tapX, glassBottomY);
        ctx.rotate(lerp(0, -0.14, state.tilt));

        const buildGlassPath = () => {
          ctx.beginPath();
          ctx.moveTo(-glassTopW / 2, -glassH);
          ctx.lineTo(glassTopW / 2, -glassH);
          ctx.lineTo(glassBotW / 2, 0);
          ctx.lineTo(-glassBotW / 2, 0);
          ctx.closePath();
        };

        // Clipped liquid + foam inside glass
        ctx.save();
        buildGlassPath();
        ctx.clip();

        const totalH = clamp(state.fill, 0, 1.04) * glassH;
        const foamH = totalH > 4 ? Math.max(8, totalH * ord.foamRatio) : 0;
        const liqH = Math.max(0, totalH - foamH);

        if (liqH > 0) {
          const lg = ctx.createLinearGradient(0, -liqH, 0, 0);
          lg.addColorStop(0, ord.liquidTop);
          lg.addColorStop(1, ord.liquidBot);
          ctx.fillStyle = lg;
          ctx.fillRect(-glassTopW, -liqH, glassTopW * 2, liqH + 4);

          // Rising bubbles
          ctx.fillStyle = ord.bubbleColor;
          for (const b of state.bubbles) {
            ctx.beginPath();
            ctx.arc(b.x, -b.y * liqH, b.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        if (foamH > 0) {
          const fg = ctx.createLinearGradient(0, -totalH, 0, -liqH);
          fg.addColorStop(0, ord.foamTop);
          fg.addColorStop(1, ord.foamBot);
          ctx.fillStyle = fg;
          ctx.fillRect(-glassTopW, -totalH, glassTopW * 2, foamH + 2);
        }
        ctx.restore();

        // Faceted glass reflection outlines
        buildGlassPath();
        ctx.strokeStyle = 'rgba(255, 244, 224, 0.72)';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Subtle glass facet specular stripes
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.moveTo(-36, -glassH + 6);
        ctx.lineTo(-22, -glassH + 6);
        ctx.lineTo(-14, -4);
        ctx.lineTo(-26, -4);
        ctx.closePath();
        ctx.fill();

        // Heavy glass base
        ctx.fillStyle = 'rgba(255, 244, 224, 0.28)';
        ctx.fillRect(-glassBotW / 2 + 2, -10, glassBotW - 4, 9);

        // Overflowing foam crown if spilled!
        if (state.fill > 0.98 || state.overflowFoam > 0) {
          ctx.fillStyle = ord.foamTop;
          for (let i = -3; i <= 3; i++) {
            const drip = state.overflowFoam * 22 * (1 + (i % 2) * 0.45);
            ctx.beginPath();
            ctx.arc(i * 15, -glassH + drip * 0.3, 12 + (i % 2) * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // Precision Target Head Zone Guide Bracket (right of glass!)
        const bx = 374;
        const bw = 20;
        const yAt = (frac) => glassBottomY - frac * glassH;

        roundRectPath(ctx, bx, glassTopY - 8, bw, glassH + 8, 8);
        ctx.fillStyle = 'rgba(12, 8, 6, 0.75)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(242, 190, 96, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // GOOD zone 72%..96%
        ctx.fillStyle = 'rgba(242, 190, 96, 0.36)';
        ctx.fillRect(bx + 2, yAt(0.96), bw - 4, yAt(0.72) - yAt(0.96));

        // GOLDEN HEAD zone 78%..93%
        ctx.fillStyle = 'rgba(242, 190, 96, 0.65)';
        ctx.fillRect(bx + 2, yAt(0.93), bw - 4, yAt(0.78) - yAt(0.93));

        // PERFECT zone 82%..90%
        ctx.fillStyle = PAL.green;
        ctx.fillRect(bx + 2, yAt(0.90), bw - 4, yAt(0.82) - yAt(0.90));

        // Current level arrow marker
        const curFrac = clamp(state.fill, 0, 1.04);
        const cyMarker = yAt(curFrac);
        ctx.fillStyle = curFrac >= 0.82 && curFrac <= 0.90 ? PAL.green : PAL.cream;
        ctx.beginPath();
        ctx.moveTo(bx - 10, cyMarker);
        ctx.lineTo(bx - 2, cyMarker - 5);
        ctx.lineTo(bx - 2, cyMarker + 5);
        ctx.closePath();
        ctx.fill();

        // Dashed sightline across glass for 82%..90%
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(109, 255, 142, 0.48)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(222, yAt(0.90));
        ctx.lineTo(bx, yAt(0.90));
        ctx.moveTo(222, yAt(0.82));
        ctx.lineTo(bx, yAt(0.82));
        ctx.stroke();
        ctx.restore();

        // Legend labels right of gauge
        ctx.textAlign = 'left';
        ctx.font = `800 10px 'JetBrains Mono', monospace`;
        ctx.fillStyle = PAL.red;
        ctx.fillText('96%+ FOAM!', bx + 28, yAt(0.98) + 4);
        ctx.fillStyle = PAL.green;
        ctx.fillText('82–90% +15₾', bx + 28, yAt(0.86) + 4);
        ctx.fillStyle = PAL.brass;
        ctx.fillText('72–96% +9₾', bx + 28, yAt(0.75) + 4);
        ctx.fillStyle = PAL.muted;
        ctx.fillText('<72% +3₾', bx + 28, yAt(0.55) + 4);

        // Live percentage readout
        ctx.textAlign = 'center';
        ctx.font = `900 16px 'JetBrains Mono', monospace`;
        const fillPct = Math.round(state.fill * 100);
        ctx.fillStyle =
          fillPct >= 82 && fillPct <= 90 ? PAL.green : fillPct > 96 ? PAL.red : PAL.cream;
        ctx.fillText(`${fillPct}%`, bx + bw / 2, glassBottomY + 26);

        // Order banner at bottom
        if (!state.done && !state.betweenMsg) {
          ctx.fillStyle = PAL.cream;
          ctx.font = `800 13px 'Inter', 'Noto Sans Georgian', sans-serif`;
          ctx.fillText(
            state.pouring ? `Pouring ${ord.name}... RELEASE inside green band!` : `HOLD Space / Mouse to pour ${ord.name}`,
            280,
            360
          );
        } else if (state.betweenMsg) {
          ctx.fillStyle = state.betweenTone;
          ctx.font = `900 14px 'Inter', 'Noto Sans Georgian', sans-serif`;
          ctx.fillText(state.betweenMsg, 280, 360);
        }
      },
    });
  }

  // ===========================================================================
  // 5. PUB NARDI (Booth #1)
  // ===========================================================================
  openNardi({ bet = 15, buzz = 0, opponentName = 'Igor' } = {}) {
    const stake = Math.max(1, Math.round(Number(bet) || 15));
    const buzzNorm = normalizeBuzz(buzz);

    this._setHeader({
      kicker: 'BOOTH #1 • WEST WALL NARDI',
      title: `PUB NARDI VS ${String(opponentName).toUpperCase()}`,
      stakeText: `STAKE ${stake}₾`,
      buzzNorm,
      hints: ['Click a checker, then a point', '<kbd>Space</kbd> Roll / auto-move', '<kbd>Esc</kbd> Forfeit'],
    });

    const state = {
      game: createNardiGame(),
      phase: 'roll',
      selected: null,
      aiTimer: 0,
      message: 'Roll the dice. Circle the board, then bear off.',
    };

    const pointLayout = (index) => {
      if (index < 6) return { x: 78 + index * 68, y: 248, bottom: true };
      return { x: 78 + (11 - index) * 68, y: 118, bottom: false };
    };

    const hitPoint = (x, y) => {
      if (x >= 470 && x <= 536 && y >= 96 && y <= 292) return 'off';
      for (let i = 0; i < 12; i++) {
        const p = pointLayout(i);
        if (Math.hypot(x - p.x, y - p.y) <= 28) return i;
      }
      return null;
    };

    const canvasPoint = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * CW,
        y: ((e.clientY - rect.top) / rect.height) * CH,
      };
    };

    const syncStats = () => {
      this._setStats([
        { label: 'You', value: `${state.game.playerOff}/${NARDI_CHECKERS} off`, tone: 'green' },
        { label: opponentName, value: `${state.game.aiOff}/${NARDI_CHECKERS} off`, tone: 'red' },
        {
          label: 'Dice',
          value: state.game.dice.length ? state.game.dice.join(' · ') : state.phase === 'roll' ? 'ROLL' : '—',
          tone: 'amber',
        },
        { label: 'Turn', value: state.game.turn === 'p' ? 'VALEKO' : opponentName.toUpperCase(), tone: 'teal' },
      ]);
    };

    const finish = (s, won) => {
      if (state.phase === 'done') return;
      state.phase = 'done';
      const pay = nardiPayout(won, stake);
      this.sound?.playCheers?.();
      this._showResult(
        s,
        {
          won,
          payout: pay.payout,
          respectDelta: pay.respectDelta,
          summary: won
            ? `${opponentName} taps the board. Booth #1 nardi is yours.`
            : `${opponentName} bears off first and grins over the candle.`,
        },
        {
          kicker: won ? 'NARDI WIN' : 'NARDI LOSS',
          headline: won ? 'BOARD CLEARED!' : 'IGOR TAKES THE TABLE',
          pills: [
            { text: `${pay.payout > 0 ? '+' : ''}${pay.payout}₾`, tone: pay.payout >= 0 ? 'gold' : 'red' },
            { text: `${pay.respectDelta > 0 ? '+' : ''}${pay.respectDelta} REP`, tone: pay.respectDelta >= 0 ? 'green' : 'red' },
          ],
        }
      );
    };

    const beginTurn = (owner) => {
      const rolled = rollNardiDice();
      state.game = startNardiTurn(state.game, rolled, owner);
      state.selected = null;
      if (!state.game.dice.length) {
        state.message = owner === 'p' ? 'No legal move — Igor rolls.' : `${opponentName} cannot move.`;
        state.game = finishNardiTurn(state.game);
        state.phase = state.game.turn === 'p' ? 'roll' : 'ai';
        state.aiTimer = 0.55;
      } else if (owner === 'p') {
        state.phase = 'move';
        state.message = `Rolled ${rolled[0]} and ${rolled[1]}. Move your checkers.`;
      } else {
        state.phase = 'ai';
        state.aiTimer = 0.45;
        state.message = `${opponentName} rolled ${rolled[0]} and ${rolled[1]}.`;
      }
      syncStats();
    };

    const playPlayerMove = (move, s) => {
      const next = applyNardiMove(state.game, move, 'p');
      if (!next) return false;
      state.game = next;
      state.selected = null;
      this.sound?.playUiTick?.();
      if (state.game.winner === 'p') {
        finish(s, true);
        syncStats();
        return true;
      }
      if (!state.game.dice.length || !nardiFilteredMoves(state.game, 'p').length) {
        state.game = finishNardiTurn(state.game);
        beginTurn('a');
      } else {
        syncStats();
      }
      return true;
    };

    const autoMove = (s) => {
      const moves = nardiFilteredMoves(state.game, 'p');
      if (!moves.length) return;
      const preferred =
        (state.selected != null && moves.find((m) => m.from === state.selected)) ||
        moves.find((m) => m.bearOff) ||
        moves[0];
      playPlayerMove(preferred, s);
    };

    const handleAction = (s) => {
      if (state.phase === 'done') return;
      if (state.phase === 'roll' && state.game.turn === 'p') {
        beginTurn('p');
        return;
      }
      if (state.phase === 'move') autoMove(s);
    };

    return this._startSession('nardi', {
      init: () => syncStats(),
      onKeyDown: (_e, s) => handleAction(s),
      onPointerDown: (e, s) => {
        if (state.phase === 'done') return;
        if (state.phase === 'roll') {
          handleAction(s);
          return;
        }
        if (state.phase !== 'move') return;
        const pt = canvasPoint(e);
        const hit = hitPoint(pt.x, pt.y);
        const moves = nardiFilteredMoves(state.game, 'p');
        if (hit === 'off') {
          const bear = moves.find((m) => m.bearOff && (state.selected == null || m.from === state.selected));
          if (bear) playPlayerMove(bear, s);
          return;
        }
        if (typeof hit === 'number') {
          const stack = state.game.points[hit];
          if (state.selected == null) {
            if (stack.owner === 'p' && moves.some((m) => m.from === hit)) state.selected = hit;
            return;
          }
          const chosen = moves.find((m) => m.from === state.selected && (m.bearOff ? hit === 'off' : m.to === hit));
          if (chosen) {
            playPlayerMove(chosen, s);
            return;
          }
          if (stack.owner === 'p' && moves.some((m) => m.from === hit)) state.selected = hit;
          else state.selected = null;
        }
      },
      update: (dt, s) => {
        if (state.phase !== 'ai' || state.game.winner) return;
        state.aiTimer -= dt;
        if (state.aiTimer > 0) return;
        if (!state.game.dice.length) {
          beginTurn('a');
          return;
        }
        const move = chooseNardiAiMove(state.game);
        if (!move) {
          state.game = finishNardiTurn(state.game);
          state.phase = 'roll';
          state.message = 'Your roll.';
          syncStats();
          return;
        }
        const next = applyNardiMove(state.game, move, 'a');
        if (next) state.game = next;
        this.sound?.playUiTick?.();
        if (state.game.winner === 'a') {
          finish(s, false);
          syncStats();
          return;
        }
        if (!state.game.dice.length || !nardiFilteredMoves(state.game, 'a').length) {
          state.game = finishNardiTurn(state.game);
          state.phase = 'roll';
          state.message = 'Your roll.';
        } else {
          state.aiTimer = 0.42;
        }
        syncStats();
      },
      render: (ctx) => {
        ctx.fillStyle = '#1a120c';
        ctx.fillRect(0, 0, CW, CH);
        ctx.fillStyle = '#3a2416';
        ctx.fillRect(36, 78, 400, 230);
        ctx.strokeStyle = '#c9a15a';
        ctx.lineWidth = 3;
        ctx.strokeRect(36, 78, 400, 230);

        for (let i = 0; i < 12; i++) {
          const p = pointLayout(i);
          const stack = state.game.points[i];
          ctx.fillStyle = i % 2 === 0 ? '#d9c39a' : '#6b2a2a';
          ctx.beginPath();
          ctx.moveTo(p.x, p.bottom ? p.y - 34 : p.y + 34);
          ctx.lineTo(p.x - 22, p.bottom ? p.y + 28 : p.y - 28);
          ctx.lineTo(p.x + 22, p.bottom ? p.y + 28 : p.y - 28);
          ctx.closePath();
          ctx.fill();
          if (state.selected === i) {
            ctx.strokeStyle = '#ffe08a';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          for (let n = 0; n < stack.count; n++) {
            const cy = p.bottom ? p.y + 18 - n * 12 : p.y - 18 + n * 12;
            ctx.beginPath();
            ctx.fillStyle = stack.owner === 'p' ? '#f0d7a2' : '#2b2f38';
            ctx.strokeStyle = stack.owner === 'p' ? '#6a4a22' : '#d9c39a';
            ctx.lineWidth = 1.4;
            ctx.arc(p.x, cy, 8.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        ctx.fillStyle = '#2a1c12';
        ctx.fillRect(470, 96, 66, 196);
        ctx.strokeStyle = '#c9a15a';
        ctx.strokeRect(470, 96, 66, 196);
        ctx.fillStyle = '#f0d7a2';
        ctx.font = '800 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('OFF', 503, 118);
        ctx.fillText(String(state.game.playerOff), 503, 150);
        ctx.fillStyle = '#9aa3b2';
        ctx.fillText(String(state.game.aiOff), 503, 268);

        ctx.fillStyle = '#fff3dd';
        ctx.font = '700 14px sans-serif';
        ctx.fillText(state.message, 280, 348);
      },
    });
  }
}
