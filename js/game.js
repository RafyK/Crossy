/**
 * Main game controller & 60 FPS loop for Crossy Heroes.
 * Supports required usernames, persistent all-user leaderboard (Cloudflare KV + localStorage),
 * curated scalable voxel heroes, Dad/Vini obliterate powers, Loafy/Taylor freeze powers,
 * and dropped prop death animations.
 */

(function (CC) {
const { World, PLAY_MIN_X, PLAY_MAX_X } = CC.world;
const Renderer = CC.Renderer;
const sound = CC.sound;
const {
  SPECIAL_POWERS,
  getRoster,
  saveCharBestScore,
  getGlobalStats,
  saveGlobalStats,
  loadLocalScores,
  fetchLeaderboard,
  submitScore,
} = CC.storage;

const HOP_DURATION = 0.115;

const CAUSE_LABELS = {
  car: 'BONKED!',
  train: 'TRAIN WRECKED!',
  water: 'SPLASHED!',
  edge: 'SWEPT AWAY!',
  camera: 'LEFT BEHIND!',
};

class CrossyHeroesGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new Renderer(this.canvas);
    this.world = new World();

    // Curated roster & stats
    this.crew = getRoster();
    this.crewMap = new Map();
    this.rebuildCrewMap();

    const stats = getGlobalStats();
    this.bestScore = stats.bestScore;
    this.totalCoins = stats.coins;
    this.activeCharId = this.crewMap.has(stats.selectedId)
      ? stats.selectedId
      : (this.crew[0]?.id || null);
    this.cameosEnabled = stats.cameosEnabled;
    this.username = stats.username || '';

    // Leaderboard state
    this.leaderboard = loadLocalScores();
    this.lbTab = 'all'; // 'all' | 'players'
    this.lbOpen = false;
    this.lastRunRecordId = null;

    // Game state
    this.state = 'MENU'; // MENU | PLAYING | DYING | GAMEOVER
    this.score = 0;
    this.runCoins = 0;
    this.isNewBest = false;
    this.deathCause = null;
    this.deathTimer = 0;
    this.timeSec = 0;
    this.lastFrame = performance.now();

    // Camera state
    this.camX = 0;
    this.camY = 2.4;

    // Player state
    this.player = this.makeFreshPlayer();
    this.inputQueue = [];
    this.touchStart = null;
    this.toastTimer = null;

    // Special Power runtime state
    this.powerCooldown = 0;
    this.powerMaxCooldown = 5.0;
    this.powerUpgradeLevel = 0;
    this.powerCooldownLevel = 0;
    this.freezeTimer = 0;
    this.screenShake = 0;

    // UI elements
    this.scoreEl = document.getElementById('score-display');
    this.bestEl = document.getElementById('best-display');
    this.coinsEl = document.getElementById('coins-display');
    this.menuOverlay = document.getElementById('menu-overlay');
    this.gameoverOverlay = document.getElementById('gameover-overlay');
    this.activeChip = document.getElementById('active-player-chip');
    this.activeAvatar = document.getElementById('active-player-avatar');
    this.activeUserEl = document.getElementById('active-player-user');
    this.activeName = document.getElementById('active-player-name');
    this.usernameInput = document.getElementById('input-player-name');
    this.recentNamesBar = document.getElementById('recent-names-bar');
    this.lbModal = document.getElementById('leaderboard-modal');
    this.lbList = document.getElementById('lb-list');
    this.lbTabAll = document.getElementById('tab-lb-all');
    this.lbTabPlayers = document.getElementById('tab-lb-players');
    this.freezeOverlay = document.getElementById('freeze-overlay');
    this.freezeTimerText = document.getElementById('freeze-timer-text');
    this.powerHud = document.getElementById('power-hud');
    this.powerFireBtn = document.getElementById('btn-fire-power');
    this.powerCdFill = document.getElementById('power-cd-fill');
    this.powerBtnIcon = document.getElementById('power-btn-icon');
    this.powerBtnLabel = document.getElementById('power-btn-label');
    this.powerPrimaryStat = document.getElementById('power-stat-primary');
    this.powerCdStat = document.getElementById('power-stat-cd');
    this.soundIcon = document.getElementById('sound-icon');
    this.cameosBtn = document.getElementById('btn-cameos');
    this.toastEl = document.getElementById('toast');

    this.bindUI();
    this.bindInputs();
    this.init();
  }

  makeFreshPlayer() {
    return {
      x: 0,
      y: 0,
      z: 0.08,
      fromX: 0,
      fromY: 0,
      toX: 0,
      toY: 0,
      hopping: false,
      hopTimer: 0,
      hopProgress: 0,
      scaleX: 1,
      scaleY: 1,
      tilt: 0,
      facing: 1,
      squished: false,
      hidden: false,
      hideHeldProp: false,
      blasterRecoil: 0,
      charObj: this.getActiveChar(),
    };
  }

  getActiveChar() {
    return this.crewMap.get(this.activeCharId) || this.crew[0] || null;
  }

  getActivePowerSpec() {
    const ch = this.getActiveChar();
    if (!ch || !ch.powerId) return null;
    return SPECIAL_POWERS[ch.powerId] || null;
  }

  getFreezeDuration() {
    const spec = this.getActivePowerSpec();
    const base = (spec && spec.baseFreezeDuration) || 2.0;
    const step = (spec && spec.freezeDurationStep) || 0.6;
    return base + this.powerUpgradeLevel * step;
  }

  getTopLeaderboardScore() {
    const topFromBoard = this.leaderboard.length > 0 ? this.leaderboard[0].score : 0;
    return Math.max(this.bestScore, topFromBoard);
  }

  resetPowerState() {
    const spec = this.getActivePowerSpec();
    this.powerCooldown = 0;
    this.powerUpgradeLevel = 0;
    this.powerCooldownLevel = 0;
    this.powerMaxCooldown = spec ? spec.baseCooldown : 5.0;
    this.freezeTimer = 0;
    this.screenShake = 0;
    this.freezeOverlay.classList.add('hidden');
    this.updatePowerHud();
  }

  async init() {
    this.renderer.resize();
    window.addEventListener('resize', () => this.renderer.resize());

    if (this.username) {
      this.usernameInput.value = this.username;
    }

    this.updateHud();
    this.syncToggleButtons();
    this.renderCrewStrips();
    this.renderRecentNameChips();
    this.updateMenuPowerBanner();
    this.resetToMenuWorld();

    requestAnimationFrame((t) => this.loop(t));

    // Fetch live shared high scores from Cloudflare KV
    this.leaderboard = await fetchLeaderboard();
    this.bestScore = this.getTopLeaderboardScore();
    this.updateHud();
    this.renderRecentNameChips();
    if (this.lbOpen) this.renderLeaderboardModal();
  }

  rebuildCrewMap() {
    this.crewMap.clear();
    for (const c of this.crew) this.crewMap.set(c.id, c);
  }

  selectCharacter(id) {
    if (!this.crewMap.has(id)) return;
    this.activeCharId = id;
    saveGlobalStats({ selectedId: id });
    this.player.charObj = this.getActiveChar();
    this.renderCrewStrips();
    this.updateMenuPowerBanner();
    this.updateActiveChip();
  }

  validateUsername() {
    const raw = (this.usernameInput.value || '').trim().slice(0, 18);
    if (!raw) {
      this.usernameInput.classList.remove('error');
      void this.usernameInput.offsetWidth;
      this.usernameInput.classList.add('error');
      this.usernameInput.focus();
      sound.playBlocked();
      this.showToast('Please enter your username before starting!');
      return false;
    }
    this.username = raw;
    this.usernameInput.value = raw;
    this.usernameInput.classList.remove('error');
    saveGlobalStats({ username: raw });
    return true;
  }

  updateMenuPowerBanner() {
    const ch = this.getActiveChar();
    const spec = this.getActivePowerSpec();
    const countEl = document.getElementById('menu-crew-count');
    const bestEl = document.getElementById('menu-char-best');
    const banner = document.getElementById('menu-power-info');
    if (countEl) countEl.textContent = String(this.crew.length);
    if (bestEl && ch) bestEl.textContent = `★ ${ch.name}'s Best: ${ch.bestScore || 0}`;

    if (!banner) return;
    if (!spec) {
      document.getElementById('menu-power-icon').textContent = '🏃';
      document.getElementById('menu-power-title').textContent = 'Classic Hero';
      document.getElementById('menu-power-desc').textContent = 'Pure Crossy skill — power-up orbs award bonus coins!';
    } else {
      document.getElementById('menu-power-icon').textContent = spec.icon;
      document.getElementById('menu-power-title').textContent = `${ch.name}'s Power: ${spec.name}`;
      document.getElementById('menu-power-desc').textContent = spec.description;
    }
  }

  renderRecentNameChips() {
    const seen = new Set();
    const names = [];
    for (const row of this.leaderboard) {
      const key = row.username.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        names.push(row.username);
        if (names.length >= 6) break;
      }
    }
    if (names.length === 0) {
      this.recentNamesBar.classList.add('hidden');
      return;
    }
    this.recentNamesBar.classList.remove('hidden');
    this.recentNamesBar.innerHTML = '';
    for (const nm of names) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'name-chip' + (nm.toLowerCase() === this.username.toLowerCase() ? ' active' : '');
      chip.textContent = nm;
      chip.title = `Play as ${nm}`;
      chip.addEventListener('click', () => {
        this.username = nm;
        this.usernameInput.value = nm;
        this.usernameInput.classList.remove('error');
        saveGlobalStats({ username: nm });
        this.renderRecentNameChips();
      });
      this.recentNamesBar.appendChild(chip);
    }
  }

  resetToMenuWorld() {
    this.state = 'MENU';
    this.score = 0;
    this.runCoins = 0;
    this.inputQueue = [];
    this.world.reset();
    this.world.ensureRowsUpTo(34, this.crew.map((c) => c.id), this.activeCharId);
    this.player = this.makeFreshPlayer();
    this.camX = 0;
    this.camY = 2.6;

    this.menuOverlay.classList.remove('hidden');
    this.gameoverOverlay.classList.add('hidden');
    this.activeChip.classList.add('hidden');
    this.powerHud.classList.add('hidden');
    this.resetPowerState();
    this.renderRecentNameChips();
    this.updateMenuPowerBanner();
    this.updateHud();
  }

  startNewRun() {
    if (!this.validateUsername()) return;
    if (this.lbOpen) this.closeLeaderboard();

    this.state = 'PLAYING';
    this.score = 0;
    this.runCoins = 0;
    this.isNewBest = false;
    this.deathCause = null;
    this.inputQueue = [];

    this.world.reset();
    this.world.ensureRowsUpTo(36, this.crew.map((c) => c.id), this.activeCharId);
    this.player = this.makeFreshPlayer();
    this.camX = 0;
    this.camY = 2.2;

    this.menuOverlay.classList.add('hidden');
    this.gameoverOverlay.classList.add('hidden');
    this.activeChip.classList.remove('hidden');
    this.resetPowerState();
    this.updateActiveChip();
    this.updateHud();
    sound.playHop(0);
  }

  async openLeaderboard() {
    this.lbOpen = true;
    this.lbModal.classList.remove('hidden');
    this.renderLeaderboardModal();
    // Refresh from server in background
    this.leaderboard = await fetchLeaderboard();
    this.bestScore = this.getTopLeaderboardScore();
    this.updateHud();
    if (this.lbOpen) this.renderLeaderboardModal();
  }

  closeLeaderboard() {
    this.lbOpen = false;
    this.lbModal.classList.add('hidden');
  }

  renderLeaderboardModal() {
    this.lbTabAll.classList.toggle('active', this.lbTab === 'all');
    this.lbTabPlayers.classList.toggle('active', this.lbTab === 'players');

    let rows = this.leaderboard;
    if (this.lbTab === 'players') {
      const byUser = new Map();
      for (const r of this.leaderboard) {
        const key = r.username.toLowerCase();
        const prev = byUser.get(key);
        if (!prev) {
          byUser.set(key, { ...r, runs: 1 });
        } else {
          prev.runs++;
          if (r.score > prev.score) {
            prev.score = r.score;
            prev.charId = r.charId;
            prev.charName = r.charName;
            prev.ts = r.ts;
          }
        }
      }
      rows = Array.from(byUser.values()).sort((a, b) => (b.score - a.score) || (b.ts - a.ts));
    }

    if (rows.length === 0) {
      this.lbList.innerHTML = `<div class="lb-empty">No scores yet — enter your name and be the first Crossy Hero on the board!</div>`;
      return;
    }

    const myLower = (this.username || '').toLowerCase();
    this.lbList.innerHTML = '';

    rows.forEach((item, idx) => {
      const row = document.createElement('div');
      const isMe = myLower && item.username.toLowerCase() === myLower;
      row.className = 'lb-row' + (isMe ? ' me' : '');

      const rank = document.createElement('span');
      rank.className = 'lb-rank';
      rank.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;

      const hero = this.crewMap.get(item.charId) || this.crew[0];
      const img = document.createElement('img');
      img.className = 'lb-avatar';
      img.src = hero ? hero.croppedDataUrl : 'photos/Dad.png';
      img.alt = item.charName;

      const info = document.createElement('div');
      info.className = 'lb-info';
      const userEl = document.createElement('div');
      userEl.className = 'lb-user';
      userEl.textContent = item.username;
      const metaEl = document.createElement('div');
      metaEl.className = 'lb-meta';
      metaEl.textContent = this.lbTab === 'players'
        ? `${item.charName} · ${item.runs} ${item.runs === 1 ? 'run' : 'runs'}`
        : `Hero: ${item.charName}`;
      info.appendChild(userEl);
      info.appendChild(metaEl);

      const scoreEl = document.createElement('span');
      scoreEl.className = 'lb-score';
      scoreEl.textContent = String(item.score);

      row.appendChild(rank);
      row.appendChild(img);
      row.appendChild(info);
      row.appendChild(scoreEl);
      this.lbList.appendChild(row);
    });
  }

  renderGameOverMiniBoard() {
    const el = document.getElementById('gameover-top-list');
    if (!el) return;
    const top = this.leaderboard.slice(0, 3);
    if (top.length === 0) {
      el.innerHTML = `<div class="mini-board-row">Play to set the first score!</div>`;
      return;
    }
    el.innerHTML = '';
    top.forEach((item, idx) => {
      const row = document.createElement('div');
      const isHighlight = item.id === this.lastRunRecordId || (this.username && item.username.toLowerCase() === this.username.toLowerCase());
      row.className = 'mini-board-row' + (isHighlight ? ' me' : '');

      const hero = this.crewMap.get(item.charId) || this.crew[0];
      row.innerHTML = `
        <span class="mini-board-rank">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}</span>
        <img src="${hero ? hero.croppedDataUrl : 'photos/Dad.png'}" alt="" />
        <span class="mini-board-name"></span>
        <span class="mini-board-score">${item.score}</span>
      `;
      row.querySelector('.mini-board-name').textContent = `${item.username} (${item.charName})`;
      el.appendChild(row);
    });
  }

  bindUI() {
    document.getElementById('btn-play').addEventListener('click', () => this.startNewRun());
    document.getElementById('btn-retry').addEventListener('click', () => this.startNewRun());
    document.getElementById('btn-menu').addEventListener('click', () => this.resetToMenuWorld());

    this.usernameInput.addEventListener('input', () => {
      this.usernameInput.classList.remove('error');
      this.username = this.usernameInput.value.trim().slice(0, 18);
      saveGlobalStats({ username: this.username });
      this.renderRecentNameChips();
    });

    this.usernameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.startNewRun();
      }
    });

    const openLb = () => this.openLeaderboard();
    document.getElementById('btn-leaderboard').addEventListener('click', openLb);
    document.getElementById('btn-open-scores-menu').addEventListener('click', openLb);
    document.getElementById('btn-open-scores-over').addEventListener('click', openLb);
    document.getElementById('btn-close-lb').addEventListener('click', () => this.closeLeaderboard());
    this.lbModal.addEventListener('click', (e) => {
      if (e.target === this.lbModal) this.closeLeaderboard();
    });

    this.lbTabAll.addEventListener('click', () => {
      this.lbTab = 'all';
      this.renderLeaderboardModal();
    });
    this.lbTabPlayers.addEventListener('click', () => {
      this.lbTab = 'players';
      this.renderLeaderboardModal();
    });

    this.powerFireBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerSpecialPower();
    });

    document.getElementById('btn-sound').addEventListener('click', () => {
      sound.toggleMute();
      this.syncToggleButtons();
    });

    this.cameosBtn.addEventListener('click', () => {
      this.cameosEnabled = !this.cameosEnabled;
      saveGlobalStats({ cameosEnabled: this.cameosEnabled });
      this.syncToggleButtons();
      this.showToast(this.cameosEnabled ? 'Hero Cameos ON — other heroes appear in the world!' : 'Hero Cameos OFF');
    });
  }

  syncToggleButtons() {
    this.soundIcon.textContent = sound.muted ? '🔇' : '🔊';
    document.getElementById('btn-sound').classList.toggle('off', sound.muted);
    this.cameosBtn.classList.toggle('off', !this.cameosEnabled);
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (this.lbOpen) {
        if (e.key === 'Escape') this.closeLeaderboard();
        return;
      }

      // Allow normal typing when focused in the username input
      if (document.activeElement === this.usernameInput) {
        return;
      }

      const key = e.key;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'w', 'W', 'a', 'A', 's', 'S', 'd', 'D'].includes(key)) {
        e.preventDefault();
      }

      if (this.state === 'MENU') {
        if (key === ' ' || key === 'Enter' || key === 'ArrowUp' || key === 'w' || key === 'W') {
          this.startNewRun();
        }
        return;
      }

      if (this.state === 'GAMEOVER') {
        if (key === ' ' || key === 'Enter') {
          this.startNewRun();
        }
        return;
      }

      if (this.state !== 'PLAYING') return;

      if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === ' ') {
        this.queueMove(0, 1);
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        this.queueMove(0, -1);
      } else if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        this.queueMove(-1, 0);
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        this.queueMove(1, 0);
      } else if (key === 'e' || key === 'E' || key === 'f' || key === 'F' || key === 'Shift') {
        e.preventDefault();
        this.triggerSpecialPower();
      }
    });

    // Pointer / touch tap & swipe on canvas
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.state !== 'PLAYING' || this.lbOpen) return;
      this.touchStart = { x: e.clientX, y: e.clientY };
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this.state !== 'PLAYING' || !this.touchStart) return;
      const dx = e.clientX - this.touchStart.x;
      const dy = e.clientY - this.touchStart.y;
      this.touchStart = null;
      const dist = Math.hypot(dx, dy);

      if (dist < 24) {
        this.queueMove(0, 1);
      } else if (Math.abs(dx) > Math.abs(dy)) {
        this.queueMove(dx > 0 ? 1 : -1, 0);
      } else {
        this.queueMove(0, dy < 0 ? 1 : -1);
      }
    });
  }

  queueMove(dx, dy) {
    if (this.inputQueue.length >= 2) this.inputQueue.shift();
    this.inputQueue.push({ dx, dy });
  }

  tryConsumeMove() {
    if (this.player.hopping || this.inputQueue.length === 0) return;
    const { dx, dy } = this.inputQueue.shift();

    const targetY = Math.round(this.player.y) + dy;
    const targetLane = this.world.lanes.get(targetY);
    const isMovingLogLane = targetLane && targetLane.type === 'river' && !targetLane.isLilypad;

    const targetX = isMovingLogLane
      ? Math.max(PLAY_MIN_X, Math.min(PLAY_MAX_X, this.player.x + dx))
      : Math.round(this.player.x) + dx;

    if (targetY < Math.floor(this.camY - 5.5)) {
      sound.playBlocked();
      return;
    }

    if (this.world.isBlocked(targetX, targetY)) {
      sound.playBlocked();
      this.player.scaleX = 1.14;
      this.player.scaleY = 0.88;
      return;
    }

    this.player.hopping = true;
    this.player.hopTimer = 0;
    this.player.hopProgress = 0;
    this.player.fromX = this.player.x;
    this.player.fromY = this.player.y;
    this.player.toX = targetX;
    this.player.toY = targetY;
    if (dx !== 0) {
      this.player.facing = dx;
    } else if (dy > 0) {
      this.player.facing = 1;
    }

    sound.playHop(dy > 0 ? 1 : 0);
    this.world.spawnParticles(this.player.x, this.player.y, 0.1, 'rgba(255,255,255,0.75)', 4, 1.4);
  }

  triggerDeath(cause, hitDir = 1) {
    if (this.state !== 'PLAYING') return;
    this.state = 'DYING';
    this.deathCause = cause;
    this.inputQueue = [];
    this.freezeTimer = 0;
    this.freezeOverlay.classList.add('hidden');

    const spec = this.getActivePowerSpec();
    const hasDroppedProp = (cause === 'car' || cause === 'train') && spec && (spec.weapon === 'ball' || spec.weapon === 'mic');
    this.deathTimer = hasDroppedProp ? 1.25 : 0.72;

    if (cause === 'car' || cause === 'train') {
      this.player.squished = true;
      this.player.z = 0.06;
      sound.playSquish();
      this.world.spawnParticles(this.player.x, this.player.y, 0.35, '#ffde59', 14, 3.6);
      this.world.spawnParticles(this.player.x, this.player.y, 0.35, '#ffffff', 8, 2.8);

      if (spec && spec.weapon === 'ball') {
        this.player.hideHeldProp = true;
        this.world.spawnDroppedProp('ball', this.player.x, this.player.y, hitDir || 1);
        sound.playBallRoll();
      } else if (spec && spec.weapon === 'mic') {
        this.player.hideHeldProp = true;
        this.world.spawnDroppedProp('mic', this.player.x, this.player.y, hitDir || 1);
        sound.playMicDrop();
      }
    } else if (cause === 'water' || cause === 'edge') {
      this.player.hidden = true;
      sound.playSplash();
      this.world.spawnParticles(this.player.x, this.player.y, 0.05, '#bae6fd', 18, 3.5);
      this.world.spawnParticles(this.player.x, this.player.y, 0.05, '#ffffff', 10, 2.6);
    } else {
      sound.playSquish();
    }

    const prevTop = this.getTopLeaderboardScore();
    if (this.score > prevTop) {
      this.bestScore = this.score;
      this.isNewBest = true;
      saveGlobalStats({ bestScore: this.bestScore });
    }

    const active = this.getActiveChar();
    if (active && this.score > (active.bestScore || 0)) {
      active.bestScore = this.score;
      saveCharBestScore(active.id, this.score);
    }
    saveGlobalStats({ coins: this.totalCoins });

    // Record this player's score immediately (local + Cloudflare KV)
    if (this.username) {
      submitScore({
        username: this.username,
        score: this.score,
        charId: active ? active.id : 'dad',
        charName: active ? active.name : 'Hero',
      }).then(({ record, scores }) => {
        this.lastRunRecordId = record.id;
        this.leaderboard = scores;
        this.bestScore = this.getTopLeaderboardScore();
        this.updateHud();
        this.renderRecentNameChips();
        if (this.state === 'GAMEOVER') {
          document.getElementById('gameover-best').textContent = String(this.bestScore);
          this.renderGameOverMiniBoard();
        }
        if (this.lbOpen) this.renderLeaderboardModal();
      });
    }
  }

  showGameOver() {
    this.state = 'GAMEOVER';
    const ch = this.getActiveChar();

    document.getElementById('gameover-avatar').src = ch ? ch.croppedDataUrl : '';
    document.getElementById('gameover-name').textContent = `${this.username} · ${ch ? ch.name : 'Hero'}`;
    document.getElementById('gameover-stamp').textContent = CAUSE_LABELS[this.deathCause] || 'GAME OVER';
    document.getElementById('gameover-score').textContent = String(this.score);
    document.getElementById('gameover-best').textContent = String(this.getTopLeaderboardScore());
    document.getElementById('gameover-coins').textContent = `+${this.runCoins}`;
    document.getElementById('gameover-newbest').classList.toggle('hidden', !this.isNewBest);

    if (this.isNewBest) {
      sound.playNewBest();
    }

    this.renderGameOverMiniBoard();
    this.renderCrewStrips();
    this.updateMenuPowerBanner();
    this.activeChip.classList.add('hidden');
    this.powerHud.classList.add('hidden');
    this.freezeOverlay.classList.add('hidden');
    this.gameoverOverlay.classList.remove('hidden');
  }

  triggerSpecialPower() {
    if (this.state !== 'PLAYING') return;
    const spec = this.getActivePowerSpec();
    if (!spec) return;
    if (this.powerCooldown > 0) {
      sound.playBlocked();
      return;
    }

    if (spec.kind === 'obliterate') {
      const variant = spec.weapon === 'ball' ? 'ball' : 'gun';
      const res = this.world.fireBlaster(this.player.x, this.player.y, this.powerUpgradeLevel, variant);
      this.powerCooldown = this.powerMaxCooldown;
      this.player.blasterRecoil = 1;
      this.screenShake = res.totalDestroyed > 0 ? 1.0 : 0.45;
      if (variant === 'ball') {
        sound.playSoccerKick();
      } else {
        sound.playBlaster();
      }
      if (res.totalDestroyed > 0) {
        sound.playExplosion();
      }
      this.updatePowerHud();
    } else if (spec.kind === 'freeze') {
      const dur = this.getFreezeDuration();
      const variant = spec.id === 'taylor_highnote' ? 'highnote' : 'bark';
      this.freezeTimer = dur;
      this.powerCooldown = this.powerMaxCooldown;
      this.player.blasterRecoil = 1;
      this.player.scaleX = 1.24;
      this.player.scaleY = 0.82;
      this.screenShake = 0.55;
      this.world.triggerBarkFreeze(this.player.x, this.player.y, variant);
      if (variant === 'highnote') {
        sound.playHighNoteFreeze();
      } else {
        sound.playBarkFreeze();
      }
      this.updateFreezeOverlay();
      this.updatePowerHud();
    }
  }

  applyPowerUp(kind, tileX, tileY) {
    const spec = this.getActivePowerSpec();
    sound.playPowerUp();

    if (!spec) {
      this.runCoins += 3;
      this.totalCoins += 3;
      this.world.spawnParticles(tileX, tileY, 0.45, '#ffde59', 14, 3.0);
      this.world.spawnFloatingText(tileX, tileY, '+3 COINS!', '#ffde59');
      this.updateHud();
      return;
    }

    if (kind === 'radius') {
      if (this.powerUpgradeLevel < spec.maxUpgradeLevel) {
        this.powerUpgradeLevel++;
        if (spec.kind === 'obliterate') {
          const msg = this.powerUpgradeLevel === 1
            ? '2ND ROW + OBSTACLES!'
            : `BLAST RADIUS LV.${this.powerUpgradeLevel + 1}!`;
          this.world.spawnParticles(tileX, tileY, 0.45, '#ff5a26', 16, 3.4);
          this.world.spawnFloatingText(tileX, tileY, msg, '#ff9f1a');
          this.showToast(
            this.powerUpgradeLevel === 1
              ? '💥 Blast Radius Up! Now clears 2 rows ahead & obstacles!'
              : `💥 Blast Radius Level ${this.powerUpgradeLevel + 1}!`
          );
        } else if (spec.kind === 'freeze') {
          const nextDur = this.getFreezeDuration().toFixed(1);
          this.world.spawnParticles(tileX, tileY, 0.45, '#38bdf8', 16, 3.4);
          this.world.spawnFloatingText(tileX, tileY, `FREEZE ${nextDur}s!`, '#7dd3fc');
          this.showToast(`❄️ Longer Freeze! Freezes time for ${nextDur}s!`);
        }
      } else {
        this.runCoins += 3;
        this.totalCoins += 3;
        this.world.spawnFloatingText(tileX, tileY, 'MAX POWER +3★', '#ffde59');
      }
    } else {
      const nextCd = Math.max(spec.minCooldown, Number((this.powerMaxCooldown - spec.cooldownStep).toFixed(1)));
      if (nextCd < this.powerMaxCooldown) {
        this.powerMaxCooldown = nextCd;
        this.powerCooldownLevel++;
        this.powerCooldown = Math.max(0, this.powerCooldown - spec.cooldownStep);
        this.world.spawnParticles(tileX, tileY, 0.45, '#06b6d4', 16, 3.4);
        this.world.spawnFloatingText(tileX, tileY, `COOLDOWN ${nextCd.toFixed(1)}s!`, '#67e8f9');
        this.showToast(`⚡ Faster Cooldown! Now ${nextCd.toFixed(1)}s`);
      } else {
        this.powerCooldown = 0;
        this.world.spawnFloatingText(tileX, tileY, 'INSTANT READY!', '#67e8f9');
      }
    }
    this.updatePowerHud();
    this.updateHud();
  }

  updateFreezeOverlay() {
    const active = this.state === 'PLAYING' && this.freezeTimer > 0.01;
    this.freezeOverlay.classList.toggle('hidden', !active);
    if (active) {
      this.freezeTimerText.textContent = `${this.freezeTimer.toFixed(1)}s`;
    }
  }

  updatePowerHud() {
    const spec = this.getActivePowerSpec();
    const visible = Boolean(spec) && this.state === 'PLAYING';
    this.powerHud.classList.toggle('hidden', !visible);
    if (!visible) return;

    const ready = this.powerCooldown <= 0.01;
    this.powerFireBtn.classList.toggle('ready', ready);
    this.powerFireBtn.classList.toggle('cooling', !ready);
    this.powerFireBtn.classList.toggle('ice-theme', spec.theme === 'ice');
    this.powerFireBtn.classList.toggle('pink-theme', spec.theme === 'pink');
    this.powerBtnIcon.textContent = spec.icon;

    if (ready) {
      this.powerBtnLabel.textContent = spec.buttonLabel;
      this.powerCdFill.style.width = '0%';
    } else {
      this.powerBtnLabel.textContent = `${this.powerCooldown.toFixed(1)}s`;
      const pct = Math.max(0, Math.min(100, (1 - this.powerCooldown / this.powerMaxCooldown) * 100));
      this.powerCdFill.style.width = `${pct.toFixed(1)}%`;
    }

    if (spec.kind === 'obliterate') {
      const rowsLabel = this.powerUpgradeLevel >= 1 ? '2 Rows + Obstacles' : '1 Row';
      const radiusVal = (1.65 + this.powerUpgradeLevel * 0.85).toFixed(1);
      this.powerPrimaryStat.textContent = `💥 ${rowsLabel} (${radiusVal})`;
    } else if (spec.kind === 'freeze') {
      this.powerPrimaryStat.textContent = `❄️ Freeze ${this.getFreezeDuration().toFixed(1)}s`;
    }
    this.powerPrimaryStat.classList.toggle('upgraded', this.powerUpgradeLevel > 0);

    this.powerCdStat.textContent = `⚡ ${this.powerMaxCooldown.toFixed(1)}s`;
    this.powerCdStat.classList.toggle('upgraded', this.powerCooldownLevel > 0);
  }

  update(dt) {
    this.timeSec += dt;

    const isFrozen = this.state === 'PLAYING' && this.freezeTimer > 0;
    this.world.update(dt, this.player.y, this.state === 'PLAYING' ? sound : null, isFrozen);

    if (this.state === 'MENU') {
      const idleBob = Math.abs(Math.sin(this.timeSec * 3.4)) * 0.14;
      this.player.z = 0.08 + idleBob;
      this.player.tilt = Math.sin(this.timeSec * 3.4) * 0.05;
      this.player.scaleX = 1 + (0.14 - idleBob) * 0.35;
      this.player.scaleY = 1 - (0.14 - idleBob) * 0.35;
      return;
    }

    if (this.state === 'DYING') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.showGameOver();
      }
      return;
    }

    if (this.state !== 'PLAYING' || this.lbOpen) return;

    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
      this.updateFreezeOverlay();
    }
    if (this.powerCooldown > 0) {
      this.powerCooldown = Math.max(0, this.powerCooldown - dt);
      this.updatePowerHud();
    }
    if (this.player.blasterRecoil > 0) {
      this.player.blasterRecoil = Math.max(0, this.player.blasterRecoil - dt * 5.5);
    }
    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 3.8);
    }

    this.tryConsumeMove();

    if (this.player.hopping) {
      this.player.hopTimer += dt;
      const t = Math.min(1, this.player.hopTimer / HOP_DURATION);
      this.player.hopProgress = t;

      const ease = 1 - (1 - t) * (1 - t);
      this.player.x = this.player.fromX + (this.player.toX - this.player.fromX) * ease;
      this.player.y = this.player.fromY + (this.player.toY - this.player.fromY) * ease;
      this.player.z = 0.08 + Math.sin(t * Math.PI) * 0.68;

      this.player.scaleX = 0.92 + Math.sin(t * Math.PI) * 0.12;
      this.player.scaleY = 1.12 - Math.sin(t * Math.PI) * 0.1;
      this.player.tilt = (this.player.toX - this.player.fromX) * Math.sin(t * Math.PI) * 0.14;

      if (t >= 1) {
        this.player.hopping = false;
        this.player.x = this.player.toX;
        this.player.y = this.player.toY;
        this.player.z = 0.08;
        this.player.hopProgress = 0;
        this.player.scaleX = 1.18;
        this.player.scaleY = 0.84;
        this.player.tilt = 0;

        if (this.player.y > this.score) {
          this.score = Math.round(this.player.y);
          this.updateHud(true);
          this.world.ensureRowsUpTo(
            this.score + 34,
            this.crew.map((c) => c.id),
            this.activeCharId
          );
        }
      }
    } else {
      this.player.scaleX += (1 - this.player.scaleX) * Math.min(1, dt * 18);
      this.player.scaleY += (1 - this.player.scaleY) * Math.min(1, dt * 18);
      this.player.tilt += (0 - this.player.tilt) * Math.min(1, dt * 16);
    }

    const curRow = Math.round(this.player.y);
    const lane = this.world.lanes.get(curRow);

    // Collect coins
    if (lane && lane.coin && !lane.coin.collected && Math.abs(this.player.x - lane.coin.x) < 0.62) {
      lane.coin.collected = true;
      this.runCoins += 1;
      this.totalCoins += 1;
      sound.playCoin();
      this.world.spawnParticles(lane.coin.x, curRow, 0.35, '#fde047', 10, 2.4);
      this.world.spawnFloatingText(lane.coin.x, curRow, '+1', '#ffde59');
      this.updateHud();
    }

    // Collect power-up orbs
    if (lane && lane.powerUp && !lane.powerUp.collected && Math.abs(this.player.x - lane.powerUp.x) < 0.68) {
      lane.powerUp.collected = true;
      this.applyPowerUp(lane.powerUp.kind, lane.powerUp.x, curRow);
    }

    // River physics
    if (!this.player.hopping && lane && lane.type === 'river') {
      if (lane.isLilypad) {
        if (!this.world.isOnLilypad(this.player.x, curRow)) {
          this.triggerDeath('water');
          return;
        }
        this.player.z = 0.02;
      } else {
        const support = this.world.getSupportingLog(this.player.x, curRow);
        if (!support) {
          this.triggerDeath('water');
          return;
        }
        if (!isFrozen) {
          this.player.x += lane.dir * lane.speed * dt;
        }
        this.player.z = 0.09;

        if (this.player.x < PLAY_MIN_X - 0.6 || this.player.x > PLAY_MAX_X + 0.6) {
          this.triggerDeath('edge');
          return;
        }
      }
    }

    // Road vehicle collisions
    if (lane && lane.type === 'road') {
      for (const v of lane.vehicles) {
        const hitHalf = v.length * 0.5 + 0.24;
        if (Math.abs(this.player.x - v.x) < hitHalf && this.player.z < 0.72) {
          this.triggerDeath('car', lane.dir || 1);
          return;
        }
      }
    }

    // Express train collisions
    if (lane && lane.type === 'rail' && lane.state === 'passing') {
      const hitHalf = lane.trainLength * 0.5 + 0.25;
      if (Math.abs(this.player.x - lane.trainX) < hitHalf) {
        this.triggerDeath('train', lane.dir || 1);
        return;
      }
    }

    // Keep camera centered so BOTH left and right borders remain clearly visible on phones
    const targetCamX = Math.max(-1.2, Math.min(1.2, this.player.x * 0.22));
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6);

    const desiredCamY = this.player.y + 2.0;
    if (desiredCamY > this.camY) {
      this.camY += (desiredCamY - this.camY) * Math.min(1, dt * 6.5);
    } else if (this.score >= 1 && !isFrozen) {
      const creepSpeed = 0.58 + Math.min(0.65, this.score * 0.008);
      this.camY += creepSpeed * dt;
    }

    if (this.player.y < this.camY - 5.85) {
      this.triggerDeath('camera');
    }
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    this.update(dt);

    const spec = this.getActivePowerSpec();
    const powerState = {
      hasBlaster: Boolean(spec && spec.kind === 'obliterate') && this.state === 'PLAYING',
      ready: this.powerCooldown <= 0.01,
      radiusLevel: this.powerUpgradeLevel,
      frozen: this.state === 'PLAYING' && this.freezeTimer > 0,
      showLowerBorder: this.state === 'PLAYING',
      shake: this.screenShake,
    };

    this.renderer.renderWorld(
      this.world,
      this.player,
      this.camX,
      this.camY,
      this.timeSec,
      this.crewMap,
      this.cameosEnabled,
      powerState
    );

    requestAnimationFrame((t) => this.loop(t));
  }

  updateHud(bumpScore = false) {
    this.scoreEl.textContent = String(this.score);
    this.bestEl.textContent = String(Math.max(this.getTopLeaderboardScore(), this.score));
    this.coinsEl.textContent = String(this.totalCoins);
    if (bumpScore) {
      this.scoreEl.classList.remove('bump');
      void this.scoreEl.offsetWidth;
      this.scoreEl.classList.add('bump');
      setTimeout(() => this.scoreEl.classList.remove('bump'), 120);
    }
  }

  updateActiveChip() {
    const ch = this.getActiveChar();
    if (!ch) return;
    this.activeAvatar.src = ch.croppedDataUrl;
    this.activeUserEl.textContent = this.username || 'Player';
    this.activeName.textContent = ch.name;
  }

  renderCrewStrips() {
    const containers = [
      document.getElementById('menu-crew-list'),
      document.getElementById('gameover-crew-list'),
    ];

    for (const el of containers) {
      el.innerHTML = '';
      for (const ch of this.crew) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'crew-card' + (ch.id === this.activeCharId ? ' selected' : '');
        card.setAttribute('role', 'option');
        card.setAttribute('aria-selected', String(ch.id === this.activeCharId));

        const img = document.createElement('img');
        img.src = ch.croppedDataUrl;
        img.alt = ch.name;

        const name = document.createElement('span');
        name.className = 'crew-card-name';
        name.textContent = ch.name;

        card.appendChild(img);
        card.appendChild(name);
        if (ch.powerId && SPECIAL_POWERS[ch.powerId]) {
          const spec = SPECIAL_POWERS[ch.powerId];
          const badge = document.createElement('span');
          badge.className = 'crew-card-power' + (spec.theme === 'ice' ? ' ice' : spec.theme === 'pink' ? ' pink' : '');
          badge.textContent = spec.shortLabel;
          card.appendChild(badge);
        }
        card.addEventListener('click', () => this.selectCharacter(ch.id));
        el.appendChild(card);
      }
    }
  }

  showToast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 2600);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new CrossyHeroesGame();
});
})(window.CrossyCrew = window.CrossyCrew || {});
