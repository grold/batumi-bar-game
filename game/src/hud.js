import * as THREE from 'three';
import './mp_social.css';
import { QUICK_EMOTES } from './mp_social.js';
import {
  COSMETIC_DEFS,
  buildLocalLeaderboardEntry,
  mergeLeaderboardEntries,
} from './progression.js';

const _proj = new THREE.Vector3();

export class HudController {
  constructor({
    onCloseMenu,
    onRestart,
    onWakeUp,
    onPlay,
    onResume,
    onToggleMute,
    onTogglePhotoMode,
    onSavePhoto,
    onPinPhoto,
    onEnterPhotoFromPause,
    onInteractClick,
    onEditName,
    onEmote,
    onOpenDuelMenu,
    onDuelAccept,
    onDuelDecline,
    onOpenVip,
    onCloseVip,
    onVipSaveName,
    onVipBuyCosmetic,
    onVipToggleCosmetic,
    getVipSnapshot,
  }) {
    this.root = document.getElementById('game-root');
    this.hud = document.getElementById('hud');
    this.titleScreen = document.getElementById('title-screen');
    this.pauseScreen = document.getElementById('pause-screen');
    this.endScreen = document.getElementById('end-screen');

    this.cashEl = document.getElementById('hud-cash');
    this.tabRow = document.getElementById('hud-tab-row');
    this.tabEl = document.getElementById('hud-tab');
    this.respectEl = document.getElementById('hud-respect');
    this.starsRow = document.getElementById('hud-stars');
    this.starEls = [...document.querySelectorAll('#hud-stars .star')];
    this.hpPctEl = document.getElementById('hud-hp-pct');
    this.hpFillEl = document.getElementById('hud-hp-fill');
    this.buzzPctEl = document.getElementById('hud-buzz-pct');
    this.buzzFillEl = document.getElementById('hud-buzz-fill');
    this.hangoverBlock = document.getElementById('hud-hangover-block');
    this.hangoverPctEl = document.getElementById('hud-hangover-pct');
    this.hangoverFillEl = document.getElementById('hud-hangover-fill');
    this.mpPill = document.getElementById('mp-pill');
    this.mpText = document.getElementById('mp-text');
    this.mpEmoteBtn = document.getElementById('mp-emote-btn');
    this.mpDuelBtn = document.getElementById('mp-duel-btn');
    this.emoteWheel = document.getElementById('emote-wheel');
    this.emoteGrid = document.getElementById('emote-grid');
    this.emoteCloseBtn = document.getElementById('emote-close-btn');
    this.duelBanner = document.getElementById('duel-banner');
    this.duelBannerKicker = document.getElementById('duel-banner-kicker');
    this.duelBannerText = document.getElementById('duel-banner-text');
    this.duelBannerActions = document.getElementById('duel-banner-actions');
    this.duelAcceptBtn = document.getElementById('duel-accept-btn');
    this.duelDeclineBtn = document.getElementById('duel-decline-btn');
    this.onEmote = onEmote;
    this.onDuelAccept = onDuelAccept;
    this.onDuelDecline = onDuelDecline;
    this._emoteWheelOpen = false;
    this.vipPill = document.getElementById('vip-pill');
    this.vipBackdrop = document.getElementById('vip-backdrop');
    this.vipCloseBtn = document.getElementById('vip-close');
    this.vipNameInput = document.getElementById('vip-name-input');
    this.vipNameSaveBtn = document.getElementById('vip-name-save');
    this.vipCashEl = document.getElementById('vip-cash');
    this.vipRespectEl = document.getElementById('vip-respect');
    this.vipScoreDartsEl = document.getElementById('vip-score-darts');
    this.vipScorePongEl = document.getElementById('vip-score-pong');
    this.vipScoreArmEl = document.getElementById('vip-score-arm');
    this.vipCosmeticsEl = document.getElementById('vip-cosmetics');
    this.vipLbStatusEl = document.getElementById('vip-lb-status');
    this.vipLbBodyEl = document.getElementById('vip-lb-body');
    this.drinkCard = document.getElementById('hud-drink-card');
    this.drinkLiquid = document.getElementById('hud-drink-liquid');
    this.drinkName = document.getElementById('hud-drink-name');
    this.drinkSips = document.getElementById('hud-drink-sips');
    this.locationText = document.getElementById('location-text');
    this.phaseBadge = document.getElementById('phase-badge');
    this.matchWatchBadge = document.getElementById('match-watch-badge');
    this.trackBadge = document.getElementById('track-badge');
    this.muteBtn = document.getElementById('mute-btn');

    this.drunkOverlay = document.getElementById('drunk-overlay');
    this.alertOverlay = document.getElementById('alert-overlay');
    this.bubblesLayer = document.getElementById('bubbles-layer');

    this.toastArea = document.getElementById('toast-area');
    this.interactPrompt = document.getElementById('interact-prompt');
    this.interactText = document.getElementById('interact-text');

    this.menuBackdrop = document.getElementById('menu-backdrop');
    this.menuKicker = document.getElementById('menu-kicker');
    this.menuTitle = document.getElementById('menu-title');
    this.menuQuote = document.getElementById('menu-quote');
    this.menuOptions = document.getElementById('menu-options');
    this.menuCash = document.getElementById('menu-cash');
    this.menuCloseBtn = document.getElementById('menu-close');

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas.getContext('2d');
    this.radarAlertTag = document.getElementById('radar-alert-tag');

    this.pauseCash = document.getElementById('pause-cash');
    this.pauseTabRow = document.getElementById('pause-tab-row');
    this.pauseTab = document.getElementById('pause-tab');
    this.pauseRespect = document.getElementById('pause-respect');
    this.pauseBuzz = document.getElementById('pause-buzz');
    this.pauseStars = document.getElementById('pause-stars');

    const version = typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
      ? __APP_VERSION__.trim()
      : 'dev';
    for (const id of ['title-version', 'pause-version']) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.textContent = version;
      el.setAttribute('aria-label', `Version ${version}`);
    }

    this.endHeadline = document.getElementById('end-headline');
    this.endSubline = document.getElementById('end-subline');
    this.endFlavor = document.getElementById('end-flavor');
    this.endRespect = document.getElementById('end-respect');
    this.endPints = document.getElementById('end-pints');
    this.endStars = document.getElementById('end-stars');
    this.endCash = document.getElementById('end-cash');
    this.wakeBtn = document.getElementById('wake-btn');
    this.restartBtn = document.getElementById('restart-btn');

    this.activeMenuHandlers = [];
    this.bubbleEls = new Map();
    this.toasts = [];
    this._vipOpen = false;
    this._vipRemoteEntries = [];
    this._vipRemoteOnline = false;
    this._getVipSnapshot = getVipSnapshot;
    this._onVipBuyCosmetic = onVipBuyCosmetic;
    this._onVipToggleCosmetic = onVipToggleCosmetic;
    this._onCloseVip = onCloseVip;

    document.getElementById('play-btn').addEventListener('click', () => onPlay?.());
    document.getElementById('resume-btn').addEventListener('click', () => onResume?.());
    document.getElementById('pause-photo-btn')?.addEventListener('click', () => onEnterPhotoFromPause?.());
    document.getElementById('pause-vip-btn')?.addEventListener('click', () => onOpenVip?.());
    document.getElementById('pause-restart-btn').addEventListener('click', () => onRestart?.());
    document.getElementById('photo-exit-chip')?.addEventListener('click', () => onTogglePhotoMode?.());
    this.photoPinChip = document.getElementById('photo-pin-chip');
    this.photoToast = document.getElementById('photo-toast');
    this._photoToastTimer = null;
    this._bindPhotoChip(document.getElementById('photo-save-chip'), onSavePhoto);
    this._bindPhotoChip(this.photoPinChip, onPinPhoto);
    this.wakeBtn?.addEventListener('click', () => onWakeUp?.());
    this.restartBtn.addEventListener('click', () => onRestart?.());
    this.menuCloseBtn.addEventListener('click', () => onCloseMenu?.());
    this.menuBackdrop.addEventListener('click', (e) => {
      if (e.target === this.menuBackdrop) onCloseMenu?.();
    });
    this.muteBtn.addEventListener('click', () => onToggleMute?.());
    this.interactPrompt.addEventListener('click', () => onInteractClick?.());
    this.mpPill?.addEventListener('click', () => onEditName?.());
    this.mpEmoteBtn?.addEventListener('click', () => this.toggleEmoteWheel());
    this.mpDuelBtn?.addEventListener('click', () => onOpenDuelMenu?.());
    this.emoteCloseBtn?.addEventListener('click', () => this.closeEmoteWheel());
    this.duelAcceptBtn?.addEventListener('click', () => this.onDuelAccept?.());
    this.duelDeclineBtn?.addEventListener('click', () => this.onDuelDecline?.());
    this._buildEmoteWheel();
    this.vipPill?.addEventListener('click', () => onOpenVip?.());
    this.vipCloseBtn?.addEventListener('click', () => this.closeVipPanel());
    this.vipBackdrop?.addEventListener('click', (e) => {
      if (e.target === this.vipBackdrop) this.closeVipPanel();
    });
    this.vipNameSaveBtn?.addEventListener('click', () => {
      const next = onVipSaveName?.(this.vipNameInput?.value || '');
      if (typeof next === 'string' && this.vipNameInput) this.vipNameInput.value = next;
      this.refreshVipIfOpen();
    });
    this.vipNameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.vipNameSaveBtn?.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeVipPanel();
      }
      e.stopPropagation();
    });
  }

  _buildEmoteWheel() {
    if (!this.emoteGrid) return;
    this.emoteGrid.innerHTML = '';
    QUICK_EMOTES.forEach((em, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emote-pill-btn';
      btn.dataset.emoteId = em.id;
      const icon = document.createElement('span');
      icon.className = 'emote-icon';
      icon.textContent = em.icon;
      const label = document.createElement('span');
      label.className = 'emote-label';
      label.textContent = em.label;
      const key = document.createElement('span');
      key.className = 'emote-key';
      key.textContent = String(idx + 1);
      btn.append(icon, label, key);
      btn.addEventListener('click', () => {
        this.closeEmoteWheel();
        this.onEmote?.(em.id);
      });
      this.emoteGrid.appendChild(btn);
    });
  }

  isEmoteWheelOpen() {
    return this._emoteWheelOpen;
  }

  toggleEmoteWheel() {
    if (this._emoteWheelOpen) this.closeEmoteWheel();
    else this.openEmoteWheel();
  }

  openEmoteWheel() {
    if (!this.emoteWheel) return;
    this._emoteWheelOpen = true;
    this.emoteWheel.classList.remove('hidden');
  }

  closeEmoteWheel() {
    if (!this.emoteWheel) return;
    this._emoteWheelOpen = false;
    this.emoteWheel.classList.add('hidden');
  }

  showDuelBanner({ kicker = 'PVP DUEL', text = '', showAccept = true, declineLabel = 'Decline' } = {}) {
    if (!this.duelBanner) return;
    this.duelBannerKicker.textContent = kicker;
    this.duelBannerText.textContent = text;
    this.duelAcceptBtn.classList.toggle('hidden', !showAccept);
    this.duelDeclineBtn.textContent = declineLabel;
    this.duelBanner.classList.remove('hidden');
  }

  hideDuelBanner() {
    this.duelBanner?.classList.add('hidden');
  }

  isVipOpen() {
    return this._vipOpen;
  }

  openVipPanel(snapshot, { remoteEntries = [], remoteOnline = false } = {}) {
    if (!this.vipBackdrop) return;
    this._vipOpen = true;
    this._vipRemoteEntries = Array.isArray(remoteEntries) ? remoteEntries : [];
    this._vipRemoteOnline = Boolean(remoteOnline);
    this.vipBackdrop.classList.remove('hidden');
    this.renderVipPanel(snapshot);
  }

  setVipLeaderboard(remoteEntries, remoteOnline) {
    this._vipRemoteEntries = Array.isArray(remoteEntries) ? remoteEntries : [];
    this._vipRemoteOnline = Boolean(remoteOnline);
    this.refreshVipIfOpen();
  }

  refreshVipIfOpen() {
    if (!this._vipOpen || !this._getVipSnapshot) return;
    const snap = this._getVipSnapshot();
    if (snap) this.renderVipPanel(snap);
  }

  closeVipPanel() {
    if (!this._vipOpen) return;
    this._vipOpen = false;
    this.vipBackdrop?.classList.add('hidden');
    this._onCloseVip?.();
  }

  renderVipPanel(prog) {
    if (!prog || !this.vipBackdrop) return;
    if (this.vipNameInput && document.activeElement !== this.vipNameInput) {
      this.vipNameInput.value = prog.name || 'Valeko';
    }
    if (this.vipCashEl) this.vipCashEl.textContent = `${prog.cash ?? 0}₾`;
    if (this.vipRespectEl) this.vipRespectEl.textContent = `${prog.respect ?? 0} REP`;
    if (this.vipScoreDartsEl) this.vipScoreDartsEl.textContent = `${prog.highScores?.darts ?? 0}`;
    if (this.vipScorePongEl) this.vipScorePongEl.textContent = `${prog.highScores?.beerPong ?? 0}/4`;
    if (this.vipScoreArmEl) this.vipScoreArmEl.textContent = `${prog.highScores?.armWrestling ?? 0}`;

    if (this.vipCosmeticsEl) {
      this.vipCosmeticsEl.innerHTML = '';
      const unlocked = new Set(prog.unlockedCosmetics || []);
      const equipped = new Set(prog.equippedCosmetics || []);
      for (const def of COSMETIC_DEFS) {
        const isUnlocked = unlocked.has(def.id);
        const isEquipped = equipped.has(def.id);
        const card = document.createElement('div');
        card.className = `vip-cosmetic-card${isEquipped ? ' equipped' : ''}`;

        const info = document.createElement('div');
        info.className = 'vip-cosmetic-info';
        const title = document.createElement('div');
        title.className = 'vip-cosmetic-title';
        title.textContent = def.name;
        const desc = document.createElement('div');
        desc.className = 'vip-cosmetic-desc';
        desc.textContent = isUnlocked
          ? def.description
          : `${def.description} (Unlock at ${def.respectRequired} Rep)`;
        info.append(title, desc);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vip-action-btn';
        btn.dataset.cosmeticId = def.id;
        if (isUnlocked) {
          btn.textContent = isEquipped ? 'EQUIPPED' : 'EQUIP';
          btn.classList.toggle('active', isEquipped);
          btn.addEventListener('click', () => {
            this._onVipToggleCosmetic?.(def.id);
            this.refreshVipIfOpen();
          });
        } else {
          btn.textContent = `BUY ${def.cost}₾`;
          btn.disabled = (prog.cash ?? 0) < def.cost;
          btn.addEventListener('click', () => {
            this._onVipBuyCosmetic?.(def.id);
            this.refreshVipIfOpen();
          });
        }

        card.append(info, btn);
        this.vipCosmeticsEl.appendChild(card);
      }
    }

    if (this.vipLbStatusEl) {
      this.vipLbStatusEl.textContent = this._vipRemoteOnline ? 'LIVE SERVER' : 'LOCAL ONLY';
      this.vipLbStatusEl.classList.toggle('online', this._vipRemoteOnline);
    }

    if (this.vipLbBodyEl) {
      this.vipLbBodyEl.innerHTML = '';
      const localEntry = buildLocalLeaderboardEntry(prog);
      const entries = mergeLeaderboardEntries(localEntry, this._vipRemoteEntries, 10);
      entries.forEach((entry, idx) => {
        const tr = document.createElement('tr');
        if (entry.isLocal) tr.className = 'vip-lb-self';
        const cells = [
          String(idx + 1),
          entry.isLocal ? `${entry.name} (YOU)` : entry.name,
          String(entry.respect),
          String(entry.highScores.darts),
          `${entry.highScores.beerPong}/4`,
          String(entry.highScores.armWrestling),
          `${entry.cash}₾`,
        ];
        cells.forEach((text) => {
          const td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        });
        this.vipLbBodyEl.appendChild(tr);
      });
    }
  }

  setMultiplayerStatus(status) {
    if (!this.mpPill || !this.mpText) return;
    const online = Boolean(status?.connected);
    const count = Number(status?.count || 0);
    const name = String(status?.name || 'Valeko');
    this.mpPill.classList.toggle('online', online);
    this.mpText.textContent = online ? `${count} ONLINE • ${name}` : `SOLO • ${name}`;
    this.mpDuelBtn?.classList.toggle('hidden', !(online && count > 1));
  }

  _bindPhotoChip(chip, action) {
    chip?.addEventListener('click', (e) => {
      // Drop pointer focus so the next Enter reaches the game instead of re-clicking the chip.
      if (e.detail > 0) chip.blur();
      action?.();
    });
  }

  setPhotoMode(active) {
    this.root.classList.toggle('photo-mode', Boolean(active));
    if (!active) this._hidePhotoToast();
  }

  setPhotoPinOffer(visible) {
    this.photoPinChip?.classList.toggle('hidden', !visible);
  }

  /** The regular toast stack is hidden with the HUD in Photo Mode, so photo results get their own. */
  showPhotoToast(text, kind = 'default', duration = 2.4) {
    if (!this.photoToast) return;
    this._hidePhotoToast();
    this.photoToast.className = `gta-toast ${kind}`;
    this.photoToast.textContent = text;
    this._photoToastTimer = setTimeout(() => this._hidePhotoToast(), duration * 1000);
  }

  _hidePhotoToast() {
    clearTimeout(this._photoToastTimer);
    this._photoToastTimer = null;
    this.photoToast?.classList.add('hidden');
  }

  setPhase(phase, stats = {}) {
    this.root.classList.remove('state-title', 'state-playing', 'state-menu', 'state-paused', 'state-wasting', 'state-wasted', 'state-busted');
    this.root.classList.add(`state-${phase}`);
    if (phase !== 'playing') {
      this.root.classList.remove('photo-mode');
    }

    this.titleScreen.classList.toggle('hidden', phase !== 'title');
    this.hud.classList.toggle('hidden', phase === 'title');
    this.pauseScreen.classList.toggle('hidden', phase !== 'paused');
    this.endScreen.classList.toggle('hidden', phase !== 'wasted' && phase !== 'busted');
    if (phase !== 'playing') {
      this.closeEmoteWheel();
    }
    if (phase === 'title' || phase === 'wasted' || phase === 'busted') {
      this.hideDuelBanner();
    }
    if (phase !== 'menu') {
      this.menuBackdrop.classList.add('hidden');
      this.activeMenuHandlers = [];
    }

    if (phase === 'paused') {
      this.pauseCash.textContent = `${stats.cash ?? 0}₾`;
      const tab = Math.max(0, Math.round(stats.tab ?? 0));
      if (this.pauseTabRow && this.pauseTab) {
        this.pauseTabRow.classList.toggle('hidden', tab <= 0);
        this.pauseTab.textContent = `${tab}₾`;
      }
      this.pauseRespect.textContent = `${stats.respect ?? 0}`;
      this.pauseBuzz.textContent = `${Math.round(stats.buzz ?? 0)}%`;
      this.pauseStars.textContent = `${stats.starsInt ?? 0}`;
    }

    if (phase === 'wasting') {
      this.clearToasts();
      this.root.style.setProperty('--wasting-gray', '0');
    }

    if (phase === 'wasted' || phase === 'busted') {
      this.clearToasts();
      const isBusted = phase === 'busted';
      const isKo = !isBusted && Boolean(stats.koBy);
      this.endHeadline.textContent = isBusted ? 'BUSTED' : isKo ? "KO'D" : 'WASTED';
      this.endHeadline.className = `end-headline ${isBusted ? 'busted' : 'wasted'}`;
      this.endSubline.textContent = isBusted
        ? 'KICKED OUT BY BORIS • BATUMI'
        : isKo
          ? `KNOCKED OUT BY ${String(stats.koBy).toUpperCase()}`
          : 'BLACKED OUT AT 100% BUZZ';
      this.endFlavor.textContent = isBusted
        ? "Boris politely folds Valeko's MIRROR hoodie onto Batumi Boulevard."
        : isKo
          ? "They dragged Valeko out onto Batumi Boulevard. Shake it off outside or start a fresh night."
          : "Valeko collapsed on the walnut floorboards. Wake up outside on Batumi Boulevard with a brutal hangover — or start a fresh night.";
      this.endRespect.textContent = `${stats.respect ?? 0}`;
      this.endPints.textContent = `${stats.pintsOrdered ?? 0}`;
      this.endStars.textContent = `${stats.peakStars ?? 0}`;
      this.endCash.textContent = `${stats.cash ?? 0}₾`;
      if (this.wakeBtn) this.wakeBtn.classList.toggle('hidden', isBusted);
      if (this.restartBtn) {
        this.restartBtn.className = isBusted ? 'btn-primary' : 'btn-secondary';
        this.restartBtn.textContent = isBusted ? 'ONE MORE ROUND (R)' : 'NEW NIGHT (R)';
      }
    }
  }

  setWastingProgress(k) {
    this.root.style.setProperty('--wasting-gray', Math.max(0, Math.min(1, k)).toFixed(3));
  }

  setMuteIcon(muted) {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  pushToast(text, kind = 'default', duration = 2.6) {
    const el = document.createElement('div');
    el.className = `gta-toast ${kind}`;
    el.textContent = text;
    this.toastArea.appendChild(el);
    this.toasts.push({ el, ttl: duration });
    while (this.toasts.length > 3) {
      const old = this.toasts.shift();
      old.el.remove();
    }
  }

  clearToasts() {
    this.toasts.forEach((t) => t.el.remove());
    this.toasts = [];
  }

  openMenu({ kicker, title, quote, options, cash, tab }) {
    this.menuKicker.textContent = kicker;
    this.menuTitle.textContent = title;
    this.menuQuote.textContent = quote;
    const tabAmt = Math.max(0, Math.round(tab ?? 0));
    this.menuCash.textContent = tabAmt > 0 ? `Cash: ${cash}₾ • Tab: ${tabAmt}₾` : `Cash: ${cash}₾`;
    this.menuOptions.innerHTML = '';
    this.menuOptions.classList.toggle('compact', options.length > 6);
    this.activeMenuHandlers = [];

    const esc = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-option-btn';
      btn.disabled = !!opt.disabled;
      const keyNum = idx + 1;
      btn.innerHTML = `
        <span class="opt-num">${keyNum}</span>
        ${opt.swatch ? `<span class="opt-swatch" style="background:${esc(opt.swatch)}"></span>` : ''}
        <span class="opt-body">
          <div class="opt-title">${esc(opt.title)}</div>
          <div class="opt-sub">${esc(opt.subtitle || '')}</div>
        </span>
        <span class="opt-price ${esc(opt.badgeClass || '')}">${esc(opt.badge || '')}</span>
      `;
      const run = () => {
        if (!opt.disabled) opt.onSelect?.();
      };
      btn.addEventListener('click', run);
      this.activeMenuHandlers.push(run);
      this.menuOptions.appendChild(btn);
    });

    this.menuBackdrop.classList.remove('hidden');
  }

  triggerMenuOption(index) {
    const fn = this.activeMenuHandlers[index];
    if (fn) fn();
  }

  updateStats(state, trackName, zoneLabel) {
    this.cashEl.textContent = `${state.cash}₾`;
    const tab = Math.max(0, Math.round(state.barTab ?? state.tab ?? 0));
    if (this.tabRow && this.tabEl) {
      this.tabRow.classList.toggle('hidden', tab <= 0);
      this.tabEl.textContent = `${tab}₾`;
    }
    this.respectEl.textContent = `${Math.round(state.respect)}`;
    const hp = Math.max(0, Math.min(100, Math.round(state.hp ?? 100)));
    if (this.hpPctEl && this.hpFillEl) {
      this.hpPctEl.textContent = `${hp}`;
      this.hpFillEl.style.width = `${hp}%`;
    }
    const buzzPct = Math.round(state.buzz);
    this.buzzPctEl.textContent = `${buzzPct}%`;
    this.buzzFillEl.style.width = `${Math.min(100, Math.max(0, state.buzz))}%`;
    const hangoverPct = Math.round(state.hangover || 0);
    if (this.hangoverBlock) {
      this.hangoverBlock.classList.toggle('hidden', hangoverPct <= 0);
      this.hangoverPctEl.textContent = `${hangoverPct}%`;
      this.hangoverFillEl.style.width = `${Math.min(100, Math.max(0, state.hangover || 0))}%`;
    }
    this.locationText.textContent =
      zoneLabel === 'BATUMI BOULEVARD'
        ? 'ბათუმი • BATUMI BOULEVARD'
        : `ПИНТА БАР • ბათუმი / ${zoneLabel}`;
    if (this.phaseBadge) {
      const atm = state.atmosphereState;
      if (atm) {
        const parts = [atm.phaseShortLabel || atm.phaseLabel.toUpperCase()];
        if (atm.happyHourActive) parts.push('-25%');
        if (atm.match?.live) {
          parts.push(`⚽ ${atm.match.homeScore}–${atm.match.awayScore} ${atm.match.minuteLabel}`);
        }
        if ((atm.rainIntensity || 0) >= 0.35) parts.push('RAIN');
        this.phaseBadge.textContent = parts.join(' • ');
        this.phaseBadge.classList.toggle('promo', Boolean(atm.happyHourActive && !atm.match?.live));
        this.phaseBadge.classList.toggle('match-live', Boolean(atm.match?.live));
      }
    }
    if (this.matchWatchBadge) {
      const mw = state.matchWatch?.getState?.() || {};
      const openBet = mw.bet && !mw.bet.settled ? mw.bet : null;
      const show = Boolean(mw.watching || mw.rootedSide || openBet);
      this.matchWatchBadge.classList.toggle('hidden', !show);
      if (show) {
        const parts = [];
        if (mw.watching) parts.push('WATCH');
        if (mw.rootedSide === 'home') parts.push('DIN');
        else if (mw.rootedSide === 'away') parts.push('AWY');
        if (openBet) parts.push(`${openBet.stake}₾`);
        this.matchWatchBadge.textContent = parts.join(' • ') || 'TV';
      }
    }
    this.trackBadge.textContent = `♪ ${trackName.toUpperCase()}`;

    const starsInt = Math.floor(state.heat);
    this.starEls.forEach((el, i) => {
      el.classList.toggle('active', i < starsInt);
    });
    const chased = state.bouncerChasing;
    this.starsRow.classList.toggle('chased', chased);
    this.alertOverlay.classList.toggle('active', chased && state.phase === 'playing');
    this.radarAlertTag.classList.toggle('hidden', !chased);

    // Drunk & Hangover overlay CSS variables scaling 0 -> 1
    const buzzNorm = Math.min(1, Math.max(0, state.buzz / 100));
    const hangoverNorm = Math.min(1, Math.max(0, (state.hangover || 0) / 100));
    this.drunkOverlay.style.setProperty('--buzz', buzzNorm.toFixed(3));
    this.drunkOverlay.style.setProperty('--hangover', hangoverNorm.toFixed(3));
    if (state.phase === 'playing' && buzzNorm > 0.25) {
      const wobbleX = Math.sin(state.time * 1.9) * (buzzNorm - 0.22) * 5.0;
      const wobbleY = Math.cos(state.time * 2.4) * (buzzNorm - 0.22) * 3.0;
      this.drunkOverlay.style.transform = `translate(${wobbleX.toFixed(1)}px, ${wobbleY.toFixed(1)}px)`;
    } else if (state.phase === 'playing' && hangoverNorm > 0.15) {
      const hx = Math.sin(state.time * 0.9) * hangoverNorm * 1.8;
      this.drunkOverlay.style.transform = `translate(${hx.toFixed(1)}px, 0)`;
    } else {
      this.drunkOverlay.style.transform = 'none';
    }

    // Held drink card
    if (state.heldDrink) {
      this.drinkCard.classList.remove('hidden');
      this.drinkName.textContent = state.heldDrink.name;
      this.drinkSips.textContent = `${state.heldDrink.sipsLeft}/${state.heldDrink.maxSips} sips • [F] Drink`;
      const ratio = state.heldDrink.sipsLeft / state.heldDrink.maxSips;
      this.drinkLiquid.style.height = `${Math.round(ratio * 88)}%`;
      this.drinkLiquid.style.background = state.heldDrink.liquidColor;
    } else {
      this.drinkCard.classList.add('hidden');
    }

    // Contextual interact prompt
    if (state.activePrompt && state.phase === 'playing') {
      this.interactPrompt.classList.remove('hidden');
      this.interactText.textContent = state.activePrompt.label;
    } else {
      this.interactPrompt.classList.add('hidden');
    }
  }

  updateToasts(dt) {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].ttl -= dt;
      if (this.toasts[i].ttl <= 0) {
        this.toasts[i].el.remove();
        this.toasts.splice(i, 1);
      }
    }
  }

  updateBubbles(bubbles, camera, viewportW, viewportH) {
    const aliveIds = new Set();
    for (const b of bubbles) {
      aliveIds.add(b.id);
      let el = this.bubbleEls.get(b.id);
      if (!el) {
        el = document.createElement('div');
        el.className = `speech-bubble ${b.kind || ''}`;
        const tag = document.createElement('span');
        tag.className = 'speaker-tag';
        const txt = document.createElement('span');
        txt.className = 'bubble-text';
        el.append(tag, txt);
        this.bubblesLayer.appendChild(el);
        this.bubbleEls.set(b.id, el);
      }
      el.querySelector('.speaker-tag').textContent = String(b.speaker ?? '');
      el.querySelector('.bubble-text').textContent = String(b.text ?? '');

      _proj.set(b.x, b.y, b.z);
      _proj.project(camera);
      if (_proj.z > 1 || _proj.z < -1) {
        el.style.display = 'none';
        continue;
      }
      const sx = (_proj.x * 0.5 + 0.5) * viewportW;
      const sy = (-_proj.y * 0.5 + 0.5) * viewportH;
      if (sx < -60 || sx > viewportW + 60 || sy < -60 || sy > viewportH + 60) {
        el.style.display = 'none';
        continue;
      }
      const clampedY = Math.max(76, Math.min(viewportH - 120, sy));
      // Keep floating speech bubbles strictly clear of the top-right stats card
      const inTopRight = clampedY < 320 && sx > viewportW - 410;
      const clampedX = Math.max(120, Math.min(inTopRight ? viewportW - 410 : viewportW - 120, sx));
      el.style.display = 'block';
      el.style.left = `${clampedX}px`;
      el.style.top = `${clampedY}px`;
      el.style.opacity = b.ttl < 0.45 ? String(Math.max(0, b.ttl / 0.45)) : '1';
    }

    for (const [id, el] of this.bubbleEls.entries()) {
      if (!aliveIds.has(id)) {
        el.remove();
        this.bubbleEls.delete(id);
      }
    }
  }

  drawRadar(layout, state, npcs, remotePlayers = []) {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w / 2 - 4;
    const scale = 12.6; // px per meter

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Circular clip
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Pub radar dark amber-slate base
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
    grad.addColorStop(0, '#2a2018');
    grad.addColorStop(1, '#120e0a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Transform into player-up camera space
    const px = state.playerPos.x;
    const pz = state.playerPos.z;
    const cosY = Math.cos(state.cameraYaw);
    const sinY = Math.sin(state.cameraYaw);

    const toRadar = (wx, wz) => {
      const dx = wx - px;
      const dz = wz - pz;
      const rx = dx * cosY - dz * sinY;
      const ry = dx * sinY + dz * cosY;
      return [cx + rx * scale, cy + ry * scale];
    };

    const drawPolyBox = (minX, maxX, minZ, maxZ, fill, stroke = null) => {
      const pts = [
        toRadar(minX, minZ),
        toRadar(maxX, minZ),
        toRadar(maxX, maxZ),
        toRadar(minX, maxZ),
      ];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    // Room floor
    drawPolyBox(layout.room.minX, layout.room.maxX, layout.room.minZ, layout.room.maxZ, '#352519', '#f2be60');

    // Expanded Batumi Boulevard seafront promenade & Black Sea hint south of the door
    drawPolyBox(-19.5, 19.5, 5.5, 17.5, '#2d323b', 'rgba(76,194,201,0.55)');
    drawPolyBox(-24, 24, 17.5, 29, '#14315c', null);
    // Boulevard benches
    [[-4.2, 14.0], [3.8, 14.0], [-12.8, 14.8], [10.6, 14.8]].forEach(([bx, bz]) => {
      drawPolyBox(bx - 0.8, bx + 0.8, bz - 0.3, bz + 0.3, '#58412b', '#4cc2c9');
    });
    // Khinkali & Shawarma stand (west)
    drawPolyBox(-13.25, -9.55, 6.15, 8.15, '#8f3a29', '#ffcb74');
    const [fsX, fsY] = toRadar(-11.4, 7.2);
    ctx.fillStyle = '#ffdf8c';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('K', fsX, fsY);
    // Alphabet Tower Viewpoint (east)
    const [vpX, vpY] = toRadar(14.8, 15.65);
    ctx.fillStyle = '#5ef2ee';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('✦', vpX, vpY);
    // Roaming Batumi stray dog blip
    if (state.dogPos) {
      const [dgX, dgY] = toRadar(state.dogPos.x, state.dogPos.z);
      ctx.beginPath();
      ctx.arc(dgX, dgY, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = state.dogPos.mood === 'happy' ? '#5ef2ee' : '#e0a25a';
      ctx.fill();
      ctx.strokeStyle = '#1c1208';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // East twilight windows highlight
    const w1 = toRadar(layout.room.maxX, layout.room.minZ + 0.5);
    const w2 = toRadar(layout.room.maxX, layout.room.maxZ - 0.5);
    ctx.strokeStyle = '#53a8ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w1[0], w1[1]);
    ctx.lineTo(w2[0], w2[1]);
    ctx.stroke();

    // Colliders (bar, booths, tables, pillar, jukebox)
    for (const c of layout.colliders) {
      if (c.type === 'box') {
        const isBar = c.id.includes('bar') && !c.id.includes('back');
        const isPillar = c.id.includes('pillar');
        const isJuke = c.id.includes('juke');
        const color = isBar ? '#7c4c26' : isPillar ? '#b05d40' : isJuke ? '#d88934' : '#4f2c22';
        drawPolyBox(c.minX, c.maxX, c.minZ, c.maxZ, color, isBar ? '#f2be60' : 'rgba(255,220,160,0.2)');
      } else if (c.type === 'circle') {
        const [tx, ty] = toRadar(c.x, c.z);
        ctx.beginPath();
        ctx.arc(tx, ty, c.r * scale, 0, Math.PI * 2);
        ctx.fillStyle = '#5c3820';
        ctx.fill();
        ctx.strokeStyle = 'rgba(242,190,96,0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Beer tap / flight / jukebox POI icons
    const [tapX, tapY] = toRadar(-0.5, -2.85);
    ctx.fillStyle = '#ffd35a';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🍺', tapX, tapY);

    const [flX, flY] = toRadar(-5.45, 1.8);
    ctx.fillStyle = '#ffdf8c';
    ctx.beginPath();
    ctx.arc(flX, flY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    const [jkX, jkY] = toRadar(5.8, -4.3);
    ctx.fillStyle = '#48d6e0';
    ctx.fillText('♪', jkX, jkY);

    const [atmX, atmY] = toRadar(-6.18, -5.18);
    ctx.fillStyle = '#3ec6ff';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('₾', atmX, atmY);

    // Dartboard station (south wall x=-3.4, z=5.42) & Beer Pong cups (x=5.15, z=4.55)
    const [dbX, dbY] = toRadar(-3.4, 5.15);
    ctx.beginPath();
    ctx.arc(dbX, dbY, 4.8, 0, Math.PI * 2);
    ctx.fillStyle = '#e05344';
    ctx.fill();
    ctx.strokeStyle = '#fff3dd';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const [bpX, bpY] = toRadar(5.15, 4.55);
    ctx.fillStyle = '#ff6f5e';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('●', bpX, bpY);

    // NPC Blips
    const blinkRed = Math.floor(state.time * 7) % 2 === 0;
    for (const npc of npcs) {
      const [nx, ny] = toRadar(npc.pos.x, npc.pos.z);
      const isBoris = npc.id === 'npc_bouncer';
      ctx.beginPath();
      ctx.arc(nx, ny, isBoris && state.bouncerChasing ? 7 : 5, 0, Math.PI * 2);
      if (isBoris) {
        ctx.fillStyle = state.bouncerChasing ? (blinkRed ? '#ff2f2f' : '#3d9bff') : '#ff5e5e';
      } else if (npc.id === 'npc_bartender') {
        ctx.fillStyle = '#ffd24d';
      } else if (npc.id === 'npc_jukebox') {
        ctx.fillStyle = '#4cc2c9';
      } else {
        ctx.fillStyle = '#8ce08e';
      }
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Remote multiplayer players (colored diamond blips)
    for (const rp of remotePlayers) {
      const [rx, ry] = toRadar(rp.x, rp.z);
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = rp.color || '#6dff8e';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }

    // Player Directional Arrow at center
    ctx.save();
    ctx.translate(cx, cy);
    const relYaw = state.cameraYaw - state.playerYaw;
    ctx.rotate(relYaw);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffe96e';
    ctx.fill();
    ctx.strokeStyle = '#1c1208';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // North Compass Badge on rim
    const northAngle = state.cameraYaw - Math.PI / 2;
    const nx = cx + Math.cos(northAngle) * (radius - 11);
    const ny = cy + Math.sin(northAngle) * (radius - 11);
    ctx.fillStyle = '#0e0b09';
    ctx.beginPath();
    ctx.arc(nx, ny, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2be60';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.restore();
  }
}
