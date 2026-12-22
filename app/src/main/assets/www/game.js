(() => {
  'use strict';

  // ---- DOM References ----
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const hud = document.getElementById('hud');
  const xpBar = document.getElementById('xp-bar');
  const hpRow = document.getElementById('hp-row');
  const scoreVal = document.getElementById('score-val');
  const waveBadge = document.getElementById('wave-badge');
  const killsVal = document.getElementById('kills-val');
  const overchargePill = document.getElementById('overcharge-pill');
  const bossBarWrap = document.getElementById('boss-bar-wrap');
  const bossNameEl = document.getElementById('boss-name');
  const bossBarFill = document.getElementById('boss-bar-fill');
  const bannerEl = document.getElementById('banner');
  const novaBtn = document.getElementById('nova-btn');
  const novaArc = document.getElementById('nova-arc');
  const novaLabel = document.getElementById('nova-label');

  const overlayMenu = document.getElementById('overlay-menu');
  const overlayLevelUp = document.getElementById('overlay-levelup');
  const overlayPause = document.getElementById('overlay-pause');
  const overlayGameOver = document.getElementById('overlay-gameover');
  const upgradeList = document.getElementById('upgrade-list');
  const levelUpSub = document.getElementById('levelup-sub');

  const menuBest = document.getElementById('menu-best');
  const menuWave = document.getElementById('menu-wave');
  const menuKills = document.getElementById('menu-kills');
  const goScore = document.getElementById('go-score');
  const goWave = document.getElementById('go-wave');
  const goKills = document.getElementById('go-kills');
  const goNewBest = document.getElementById('gameover-newbest');

  const btnPlay = document.getElementById('btn-play');
  const btnMute = document.getElementById('btn-mute');
  const btnPause = document.getElementById('btn-pause');
  const btnMenuSfx = document.getElementById('btn-menu-sfx');
  const btnMenuBgm = document.getElementById('btn-menu-bgm');
  const btnResume = document.getElementById('btn-resume');
  const btnPauseRestart = document.getElementById('btn-pause-restart');
  const btnPauseMenu = document.getElementById('btn-pause-menu');
  const btnRetry = document.getElementById('btn-retry');
  const btnGoMenu = document.getElementById('btn-go-menu');

  // ---- Persistent Stats ----
  const STORE_KEY = 'neon_survivor_save_v1';
  const save = (() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return {
        bestScore: Number(parsed.bestScore) || 0,
        bestWave: Number(parsed.bestWave) || 1,
        totalKills: Number(parsed.totalKills) || 0,
        sfxMuted: Boolean(parsed.sfxMuted),
        bgmMuted: Boolean(parsed.bgmMuted),
      };
    } catch {
      return { bestScore: 0, bestWave: 1, totalKills: 0, sfxMuted: false, bgmMuted: false };
    }
  })();

  function persistSave() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(save)); } catch {}
  }

  function vibrate(ms) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.vibrate === 'function') {
        window.AndroidBridge.vibrate(ms | 0);
      } else if (navigator.vibrate) {
        navigator.vibrate(ms | 0);
      }
    } catch {}
  }

  // ---- Assets ----
  const imgPaths = {
    player: 'assets/img/player.png',
    drone: 'assets/img/enemy_drone.png',
    tank: 'assets/img/enemy_tank.png',
    charger: 'assets/img/enemy_charger.png',
    boss: 'assets/img/boss_core.png',
    bg: 'assets/img/arena_bg.jpg',
  };
  const images = {};
  Object.entries(imgPaths).forEach(([k, src]) => {
    const im = new Image();
    im.src = src;
    images[k] = im;
  });

  // ---- Hybrid CC0 + Procedural Audio Engine ----
  const AudioEngine = (() => {
    let ctxAudio = null;
    const buffers = {};
    let loading = false;
    let musicSource = null;
    let musicGain = null;
    const lastPlayed = {};

    const sfxFiles = {
      laser: 'assets/audio/laser.ogg',
      explosion: 'assets/audio/explosion.ogg',
      bossExplosion: 'assets/audio/boss_explosion.ogg',
      playerHit: 'assets/audio/player_hit.ogg',
      powerup: 'assets/audio/powerup.ogg',
      levelup: 'assets/audio/levelup.ogg',
      xp: 'assets/audio/xp_pickup.ogg',
      bossAlert: 'assets/audio/boss_alert.ogg',
      click: 'assets/audio/ui_click.ogg',
      gameover: 'assets/audio/gameover.ogg',
      bgm: 'assets/audio/synthwave_loop.wav',
    };

    function ensureContext() {
      if (!ctxAudio) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctxAudio = new AC();
        musicGain = ctxAudio.createGain();
        musicGain.gain.value = save.bgmMuted ? 0 : 0.24;
        musicGain.connect(ctxAudio.destination);
      }
      if (ctxAudio.state === 'suspended') {
        ctxAudio.resume().catch(() => {});
      }
      if (!loading) {
        loading = true;
        loadAll();
      }
      return ctxAudio;
    }

    function loadAll() {
      Object.entries(sfxFiles).forEach(([key, url]) => {
        fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((ab) => (ab && ctxAudio ? ctxAudio.decodeAudioData(ab) : null))
          .then((buf) => {
            if (buf) {
              buffers[key] = buf;
              if (key === 'bgm' && !musicSource && state !== 'menu') {
                startMusic();
              } else if (key === 'bgm' && !musicSource && !save.bgmMuted) {
                startMusic();
              }
            }
          })
          .catch(() => {});
      });
    }

    function startMusic() {
      const ac = ensureContext();
      if (!ac || !buffers.bgm || musicSource) return;
      try {
        const src = ac.createBufferSource();
        src.buffer = buffers.bgm;
        src.loop = true;
        src.connect(musicGain);
        src.start(0);
        musicSource = src;
      } catch {}
    }

    function setMusicMuted(m) {
      save.bgmMuted = m;
      if (musicGain && ctxAudio) {
        musicGain.gain.setTargetAtTime(m ? 0 : 0.24, ctxAudio.currentTime, 0.08);
      }
      if (!m) startMusic();
      persistSave();
      syncAudioButtons();
    }

    function setSfxMuted(m) {
      save.sfxMuted = m;
      persistSave();
      syncAudioButtons();
    }

    function playFallbackTone(name) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.connect(gain);
      gain.connect(ac.destination);

      if (name === 'laser') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(920 + Math.random() * 140, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.065);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.start(now); osc.stop(now + 0.075);
      } else if (name === 'xp') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660 + Math.random() * 180, now);
        osc.frequency.exponentialRampToValueAtTime(1180, now + 0.07);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now); osc.stop(now + 0.085);
      } else if (name === 'explosion' || name === 'bossExplosion') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(name === 'bossExplosion' ? 140 : 190, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + (name === 'bossExplosion' ? 0.45 : 0.16));
        gain.gain.setValueAtTime(name === 'bossExplosion' ? 0.22 : 0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (name === 'bossExplosion' ? 0.48 : 0.17));
        osc.start(now); osc.stop(now + (name === 'bossExplosion' ? 0.5 : 0.18));
      } else {
        osc.type = 'square';
        osc.frequency.setValueAtTime(name === 'levelup' ? 520 : 320, now);
        osc.frequency.exponentialRampToValueAtTime(name === 'gameover' ? 120 : 780, now + 0.18);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now); osc.stop(now + 0.21);
      }
    }

    function play(name, vol = 0.5, minInterval = 40, pitchVar = 0.08) {
      if (save.sfxMuted) return;
      const tNow = performance.now();
      if (lastPlayed[name] && tNow - lastPlayed[name] < minInterval) return;
      lastPlayed[name] = tNow;

      const ac = ensureContext();
      if (!ac) return;
      const buf = buffers[name];
      if (!buf) {
        playFallbackTone(name);
        return;
      }
      try {
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchVar;
        const g = ac.createGain();
        g.gain.value = vol;
        src.connect(g);
        g.connect(ac.destination);
        src.start(0);
      } catch {}
    }

    return { ensureContext, startMusic, play, setMusicMuted, setSfxMuted };
  })();

  function syncAudioButtons() {
    const anyMuted = save.sfxMuted && save.bgmMuted;
    btnMute.textContent = anyMuted ? '🔇' : '🔊';
    btnMute.classList.toggle('muted', anyMuted);
    btnMenuSfx.textContent = save.sfxMuted ? '🔇' : '🔊';
    btnMenuSfx.classList.toggle('muted', save.sfxMuted);
    btnMenuBgm.textContent = save.bgmMuted ? '🎶' : '🎵';
    btnMenuBgm.classList.toggle('muted', save.bgmMuted);
    btnMenuBgm.style.opacity = save.bgmMuted ? '0.55' : '1';
  }

  // ---- Viewport ----
  let W = 360;
  let H = 640;
  let dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- Game State ----
  let state = 'menu'; // 'menu' | 'playing' | 'levelup' | 'paused' | 'gameover'
  let time = 0;
  let score = 0;
  let wave = 1;
  let waveTimer = 0;
  let waveDuration = 22;
  let kills = 0;
  let bossKills = 0;
  let bossSpawnedForWave = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let bannerTimer = 0;
  let hitStop = 0;

  // Camera tracks player smoothly in infinite scrolling arena
  const cam = { x: 0, y: 0 };

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    radius: 17,
    hp: 5,
    maxHp: 5,
    invuln: 0,
    xp: 0,
    xpNeed: 30,
    level: 1,
    speed: 255,
    fireRate: 3.4, // shots/sec
    fireCd: 0,
    damage: 16,
    multiShot: 1,
    pierce: 0,
    critChance: 0.08,
    magnetRange: 118,
    orbitals: 0,
    orbitalAngle: 0,
    missileLv: 0,
    missileCd: 0,
    novaCd: 0,
    novaMaxCd: 11.0,
    novaRadius: 230,
    overcharge: 0,
  };

  let bullets = [];
  let enemyBullets = [];
  let enemies = [];
  let gems = [];
  let pickups = [];
  let particles = [];
  let rings = [];
  let floats = [];
  let stars = [];
  let pendingLevels = 0;

  let spawnTimer = 0;
  let pickupTimer = 11;

  for (let i = 0; i < 60; i++) {
    stars.push({
      x: (Math.random() - 0.5) * 1600,
      y: (Math.random() - 0.5) * 1600,
      r: 0.8 + Math.random() * 1.8,
      a: 0.15 + Math.random() * 0.45,
      p: 0.2 + Math.random() * 0.5,
      c: Math.random() < 0.7 ? '#7cefff' : '#ff7ad9',
    });
  }

  // ---- Upgrade Catalog ----
  const upgradeTiers = {};
  const UPGRADES = [
    {
      id: 'multi',
      icon: '🔱',
      name: 'Twin Volley',
      desc: '+1 plasma projectile per shot',
      max: 5,
      apply: () => { player.multiShot += 1; },
    },
    {
      id: 'firerate',
      icon: '⚡',
      name: 'Rapid Core',
      desc: '+22% weapon fire rate',
      max: 6,
      apply: () => { player.fireRate *= 1.22; },
    },
    {
      id: 'damage',
      icon: '💥',
      name: 'Hyper Plasma',
      desc: '+30% projectile & missile damage',
      max: 7,
      apply: () => { player.damage = Math.round(player.damage * 1.3); },
    },
    {
      id: 'pierce',
      icon: '🗡️',
      name: 'Rail Pierce',
      desc: 'Shots pierce +1 extra enemy',
      max: 4,
      apply: () => { player.pierce += 1; },
    },
    {
      id: 'orbitals',
      icon: '🛡️',
      name: 'Orbital Blades',
      desc: '+1 spinning neon guard drone',
      max: 5,
      apply: () => { player.orbitals += 1; },
    },
    {
      id: 'missiles',
      icon: '🚀',
      name: 'Seeker Swarm',
      desc: 'Auto-fire homing neon missiles',
      max: 4,
      apply: () => { player.missileLv += 1; },
    },
    {
      id: 'crit',
      icon: '🎯',
      name: 'Crit Capacitor',
      desc: '+12% chance for 2.2× crit hits',
      max: 5,
      apply: () => { player.critChance = Math.min(0.75, player.critChance + 0.12); },
    },
    {
      id: 'magnet',
      icon: '🧲',
      name: 'Gravity Field',
      desc: '+45% XP gem magnet radius',
      max: 4,
      apply: () => { player.magnetRange *= 1.45; },
    },
    {
      id: 'speed',
      icon: '💨',
      name: 'Thruster Boost',
      desc: '+14% flight speed',
      max: 4,
      apply: () => { player.speed *= 1.14; },
    },
    {
      id: 'nova',
      icon: '🌀',
      name: 'EMP Overdrive',
      desc: 'Faster NOVA charge & +25% blast',
      max: 4,
      apply: () => {
        player.novaMaxCd = Math.max(4.5, player.novaMaxCd * 0.8);
        player.novaRadius *= 1.25;
      },
    },
    {
      id: 'hull',
      icon: '💚',
      name: 'Nano Hull',
      desc: '+1 Max HP & full repair',
      max: 5,
      apply: () => {
        player.maxHp = Math.min(10, player.maxHp + 1);
        player.hp = player.maxHp;
      },
    },
  ];

  // ---- Input (Keyboard + Floating Virtual Joystick) ----
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (state === 'playing' && (k === ' ' || k === 'shift')) {
      e.preventDefault();
      triggerNova();
    } else if (state === 'levelup' && ['1', '2', '3'].includes(k)) {
      const idx = Number(k) - 1;
      const card = upgradeList.children[idx];
      if (card) card.click();
    } else if ((k === 'p' || k === 'escape') && (state === 'playing' || state === 'paused')) {
      togglePause();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  const joy = { active: false, id: null, startX: 0, startY: 0, curX: 0, curY: 0, dx: 0, dy: 0 };
  const JOY_RADIUS = 58;

  function onPointerDown(e) {
    if (state !== 'playing') return;
    if (e.target.closest('button')) return;
    AudioEngine.ensureContext();
    joy.active = true;
    joy.id = e.pointerId;
    joy.startX = e.clientX;
    joy.startY = e.clientY;
    joy.curX = e.clientX;
    joy.curY = e.clientY;
    joy.dx = 0;
    joy.dy = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }

  function onPointerMove(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    const vx = e.clientX - joy.startX;
    const vy = e.clientY - joy.startY;
    const dist = Math.hypot(vx, vy);
    const clamped = Math.min(JOY_RADIUS, dist);
    const nx = dist > 0.001 ? vx / dist : 0;
    const ny = dist > 0.001 ? vy / dist : 0;
    joy.curX = joy.startX + nx * clamped;
    joy.curY = joy.startY + ny * clamped;
    joy.dx = clamped > 6 ? nx * (clamped / JOY_RADIUS) : 0;
    joy.dy = clamped > 6 ? ny * (clamped / JOY_RADIUS) : 0;
  }

  function onPointerUp(e) {
    if (joy.active && (e.pointerId === joy.id || e.type === 'pointercancel')) {
      joy.active = false;
      joy.id = null;
      joy.dx = 0;
      joy.dy = 0;
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  // ---- Helpers ----
  function showBanner(text, danger = false, dur = 1.9) {
    bannerEl.textContent = text;
    bannerEl.classList.toggle('danger', danger);
    bannerEl.classList.add('show');
    bannerTimer = dur;
  }

  function addShake(mag, dur) {
    if (mag >= shakeMag || shakeTime <= 0) {
      shakeMag = mag;
      shakeTime = dur;
    }
  }

  function spawnParticles(x, y, color, count, spdMin = 60, spdMax = 240, size = 3.2) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = spdMin + Math.random() * (spdMax - spdMin);
      const maxLife = 0.22 + Math.random() * 0.36;
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: size * (0.6 + Math.random() * 0.9),
        life: maxLife,
        maxLife,
        color,
      });
    }
    if (particles.length > 320) particles.splice(0, particles.length - 320);
  }

  function addRing(x, y, r0, r1, color, dur = 0.35, width = 4) {
    rings.push({ x, y, r0, r1, color, life: dur, maxLife: dur, width });
  }

  function addFloat(text, x, y, color = '#fff', size = 14) {
    floats.push({ text, x, y, vy: -58, life: 0.72, maxLife: 0.72, color, size });
    if (floats.length > 48) floats.shift();
  }

  function updateHud() {
    scoreVal.textContent = score.toLocaleString();
    waveBadge.textContent = `WAVE ${wave} · LV ${player.level}`;
    killsVal.textContent = kills;
    xpBar.style.width = `${Math.min(100, (player.xp / player.xpNeed) * 100)}%`;

    hpRow.innerHTML = '';
    for (let i = 0; i < player.maxHp; i++) {
      const pip = document.createElement('div');
      pip.className = 'hp-pip' + (i >= player.hp ? ' empty' : '');
      hpRow.appendChild(pip);
    }

    overchargePill.classList.toggle('hidden', player.overcharge <= 0);

    const boss = enemies.find((e) => e.type === 'boss');
    if (boss) {
      bossBarWrap.classList.add('show');
      bossNameEl.textContent = `DREADNOUGHT MK-${Math.max(1, bossKills + 1)}`;
      bossBarFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      bossBarWrap.classList.remove('show');
    }

    const frac = player.novaCd <= 0 ? 1 : 1 - player.novaCd / player.novaMaxCd;
    const circ = 213.6;
    novaArc.setAttribute('stroke-dashoffset', String(circ * (1 - frac)));
    novaBtn.classList.toggle('ready', player.novaCd <= 0);
    novaLabel.textContent = player.novaCd <= 0 ? 'NOVA' : `${Math.ceil(player.novaCd)}s`;
  }

  function refreshMenuStats() {
    menuBest.textContent = save.bestScore.toLocaleString();
    menuWave.textContent = save.bestWave;
    menuKills.textContent = save.totalKills.toLocaleString();
  }

  // ---- Start / Reset / Flow ----
  function setOverlay(which) {
    overlayMenu.classList.toggle('show', which === 'menu');
    overlayLevelUp.classList.toggle('show', which === 'levelup');
    overlayPause.classList.toggle('show', which === 'pause');
    overlayGameOver.classList.toggle('show', which === 'gameover');
    hud.classList.toggle('hidden', which === 'menu');
  }

  function startRun() {
    AudioEngine.ensureContext();
    AudioEngine.startMusic();
    AudioEngine.play('click', 0.45, 50);

    Object.keys(upgradeTiers).forEach((k) => delete upgradeTiers[k]);

    score = 0;
    wave = 1;
    waveTimer = 0;
    kills = 0;
    bossKills = 0;
    bossSpawnedForWave = 0;
    pendingLevels = 0;
    shakeTime = 0;
    hitStop = 0;

    player.x = 0;
    player.y = 0;
    player.vx = 0;
    player.vy = 0;
    player.angle = -Math.PI / 2;
    player.hp = 5;
    player.maxHp = 5;
    player.invuln = 1.0;
    player.xp = 0;
    player.xpNeed = 26;
    player.level = 1;
    player.speed = 258;
    player.fireRate = 3.5;
    player.fireCd = 0.05;
    player.damage = 18;
    player.multiShot = 1;
    player.pierce = 0;
    player.critChance = 0.08;
    player.magnetRange = 122;
    player.orbitals = 0;
    player.missileLv = 0;
    player.missileCd = 0;
    player.novaCd = 0;
    player.novaMaxCd = 11.0;
    player.novaRadius = 235;
    player.overcharge = 0;

    cam.x = 0;
    cam.y = 0;
    bullets = [];
    enemyBullets = [];
    enemies = [];
    gems = [];
    pickups = [];
    particles = [];
    rings = [];
    floats = [];
    spawnTimer = 0.35;
    pickupTimer = 11;
    joy.active = false;
    joy.dx = 0;
    joy.dy = 0;

    state = 'playing';
    setOverlay(null);
    updateHud();
    showBanner('WAVE 1 — SURVIVE!', false, 1.8);
    vibrate(30);
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      setOverlay('pause');
      AudioEngine.play('click', 0.4, 50);
    } else if (state === 'paused') {
      state = 'playing';
      setOverlay(null);
      AudioEngine.play('click', 0.4, 50);
    }
  }

  function goToMenu() {
    state = 'menu';
    enemies = [];
    bullets = [];
    enemyBullets = [];
    gems = [];
    pickups = [];
    bossBarWrap.classList.remove('show');
    setOverlay('menu');
    refreshMenuStats();
  }

  function gameOver() {
    state = 'gameover';
    AudioEngine.play('gameover', 0.65, 100, 0);
    vibrate(180);

    let isNew = false;
    if (score > save.bestScore) {
      save.bestScore = score;
      isNew = true;
    }
    if (wave > save.bestWave) save.bestWave = wave;
    save.totalKills += kills;
    persistSave();

    goScore.textContent = score.toLocaleString();
    goWave.textContent = wave;
    goKills.textContent = kills;
    goNewBest.textContent = isNew ? '★ NEW HIGH SCORE! ★' : `Best: ${save.bestScore.toLocaleString()}`;
    setOverlay('gameover');
  }

  // ---- Level Up Draft ----
  function openLevelUp() {
    state = 'levelup';
    joy.active = false;
    joy.dx = 0;
    joy.dy = 0;
    AudioEngine.play('levelup', 0.62, 120, 0);
    vibrate(45);

    const pool = UPGRADES.filter((u) => (upgradeTiers[u.id] || 0) < u.max);
    // Shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const choices = pool.slice(0, 3);
    if (choices.length === 0) {
      player.hp = player.maxHp;
      player.score = (player.score || 0);
      score += 500;
      addFloat('+500 MAXED!', player.x, player.y - 36, '#ffbe0b', 18);
      state = 'playing';
      return;
    }

    levelUpSub.textContent = `Level ${player.level} · Pick 1 Upgrade`;
    upgradeList.innerHTML = '';
    choices.forEach((u) => {
      const nextTier = (upgradeTiers[u.id] || 0) + 1;
      const btn = document.createElement('button');
      btn.className = 'upgrade-card';
      btn.innerHTML = `
        <div class="up-icon">${u.icon}</div>
        <div class="up-body">
          <div class="up-name">${u.name}</div>
          <div class="up-desc">${u.desc}</div>
        </div>
        <div class="up-tier">LV ${nextTier}</div>
      `;
      btn.onclick = () => {
        upgradeTiers[u.id] = nextTier;
        u.apply();
        AudioEngine.play('powerup', 0.52, 60, 0.04);
        vibrate(25);
        addRing(player.x, player.y, 16, 130, '#22f3ff', 0.38, 4);
        pendingLevels = Math.max(0, pendingLevels - 1);
        updateHud();
        if (pendingLevels > 0) {
          openLevelUp();
        } else {
          state = 'playing';
          setOverlay(null);
        }
      };
      upgradeList.appendChild(btn);
    });
    setOverlay('levelup');
  }

  // ---- NOVA EMP Blast ----
  function triggerNova() {
    if (state !== 'playing' || player.novaCd > 0) return;
    player.novaCd = player.novaMaxCd;
    player.invuln = Math.max(player.invuln, 0.85);
    AudioEngine.play('bossExplosion', 0.65, 100, 0.12);
    vibrate(95);
    addShake(14, 0.32);
    addRing(player.x, player.y, 20, player.novaRadius * 1.15, '#22f3ff', 0.45, 7);
    addRing(player.x, player.y, 10, player.novaRadius * 0.85, '#ff2ea6', 0.38, 4);
    spawnParticles(player.x, player.y, '#5efcff', 36, 120, 420, 4.2);

    // Clear nearby enemy projectiles
    enemyBullets = enemyBullets.filter((b) => Math.hypot(b.x - player.x, b.y - player.y) > player.novaRadius * 1.15);

    const novaDmg = player.damage * 4.5 + wave * 18;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d <= player.novaRadius) {
        const push = e.type === 'boss' ? 90 : 280;
        if (d > 1) {
          e.x += (dx / d) * push * 0.25;
          e.y += (dy / d) * push * 0.25;
        }
        damageEnemy(e, novaDmg, true);
      }
    }
    updateHud();
  }

  // ---- Spawning ----
  function spawnEnemy(forcedType = null) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.hypot(W, H) * 0.54 + 55;
    const x = player.x + Math.cos(angle) * dist;
    const y = player.y + Math.sin(angle) * dist;

    let type = forcedType;
    if (!type) {
      const r = Math.random();
      if (wave >= 2 && r < Math.min(0.28, 0.1 + wave * 0.025)) type = 'charger';
      else if (wave >= 2 && r > 0.82 - Math.min(0.18, wave * 0.015)) type = 'tank';
      else type = 'drone';
    }

    const scaleHp = 1 + (wave - 1) * 0.28;
    if (type === 'boss') {
      const bossTier = bossKills + 1;
      enemies.push({
        type: 'boss',
        x, y,
        vx: 0, vy: 0,
        angle: 0,
        radius: 50,
        size: 132,
        hp: Math.round(920 * bossTier * (1 + wave * 0.15)),
        maxHp: Math.round(920 * bossTier * (1 + wave * 0.15)),
        speed: 68 + bossTier * 6,
        xpVal: 95 + bossTier * 30,
        scoreVal: 1200 * bossTier,
        flash: 0,
        shootCd: 1.5,
        phase: 0,
      });
      AudioEngine.play('bossAlert', 0.65, 200, 0);
      addShake(10, 0.45);
      showBanner('WARNING: DREADNOUGHT!', true, 2.5);
    } else if (type === 'tank') {
      enemies.push({
        type: 'tank',
        x, y, vx: 0, vy: 0, angle: 0,
        radius: 26, size: 64,
        hp: Math.round(86 * scaleHp), maxHp: Math.round(86 * scaleHp),
        speed: 58 + Math.min(28, wave * 2.5),
        xpVal: 14, scoreVal: 95,
        flash: 0, shootCd: 1.8 + Math.random() * 1.1,
      });
    } else if (type === 'charger') {
      enemies.push({
        type: 'charger',
        x, y, vx: 0, vy: 0, angle: 0,
        radius: 17, size: 48,
        hp: Math.round(32 * scaleHp), maxHp: Math.round(32 * scaleHp),
        speed: 128 + Math.min(48, wave * 4),
        xpVal: 9, scoreVal: 65,
        flash: 0, dashState: 'chase', dashTimer: 1.4 + Math.random(),
        dashVx: 0, dashVy: 0,
      });
    } else {
      enemies.push({
        type: 'drone',
        x, y, vx: 0, vy: 0, angle: 0,
        radius: 15, size: 44,
        hp: Math.round(24 * scaleHp), maxHp: Math.round(24 * scaleHp),
        speed: 108 + Math.min(58, wave * 5),
        xpVal: 6, scoreVal: 35,
        flash: 0,
      });
    }
  }

  function spawnPickup(x, y, forcedKind = null) {
    const kind = forcedKind || (Math.random() < 0.42 ? 'med' : Math.random() < 0.65 ? 'magnet' : 'overcharge');
    pickups.push({ x, y, kind, life: 16, phase: Math.random() * 6 });
  }

  function damageEnemy(e, dmg, isCrit = false) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.1;

    addFloat(
      isCrit ? `${Math.round(dmg)}!` : `${Math.round(dmg)}`,
      e.x + (Math.random() - 0.5) * 14,
      e.y - e.radius,
      isCrit ? '#ffbe0b' : '#dffaff',
      isCrit ? 16 : 12
    );

    if (e.hp <= 0) {
      e.dead = true;
      kills += 1;
      score += e.scoreVal;

      if (e.type === 'boss') {
        bossKills += 1;
        AudioEngine.play('bossExplosion', 0.85, 80, 0.05);
        vibrate(140);
        addShake(18, 0.55);
        hitStop = 0.06;
        addRing(e.x, e.y, 18, 220, '#ff2ea6', 0.6, 8);
        addRing(e.x, e.y, 10, 160, '#22f3ff', 0.48, 5);
        spawnParticles(e.x, e.y, '#ff2ea6', 36, 90, 380, 5);
        spawnParticles(e.x, e.y, '#5efcff', 28, 70, 300, 4);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          gems.push({ x: e.x + Math.cos(a) * 28, y: e.y + Math.sin(a) * 28, val: Math.ceil(e.xpVal / 6), color: '#ffbe0b' });
        }
        spawnPickup(e.x, e.y, 'med');
        addFloat(`+${e.scoreVal} BOSS!`, e.x, e.y - 20, '#ffbe0b', 20);
      } else {
        const col = e.type === 'tank' ? '#c77dff' : e.type === 'charger' ? '#aaff2a' : '#ff3b7f';
        AudioEngine.play('explosion', 0.28, 55, 0.14);
        spawnParticles(e.x, e.y, col, e.type === 'tank' ? 18 : 11, 50, 220, e.type === 'tank' ? 4 : 3);
        addRing(e.x, e.y, 8, e.radius * 1.9, col, 0.24, 2.5);
        gems.push({
          x: e.x, y: e.y, val: e.xpVal,
          color: e.type === 'tank' ? '#ffbe0b' : e.type === 'charger' ? '#aaff2a' : '#22f3ff',
        });
        if (Math.random() < (e.type === 'tank' ? 0.18 : 0.04)) {
          spawnPickup(e.x + 6, e.y);
        }
      }
    }
  }

  function damagePlayer() {
    if (player.invuln > 0 || state !== 'playing') return;
    player.hp -= 1;
    player.invuln = 1.25;
    AudioEngine.play('playerHit', 0.65, 100, 0.05);
    vibrate(95);
    addShake(11, 0.28);
    spawnParticles(player.x, player.y, '#ff3b5c', 18, 90, 260, 4);
    addRing(player.x, player.y, 12, 85, '#ff3b5c', 0.3, 4);
    updateHud();
    if (player.hp <= 0) {
      gameOver();
    }
  }

  function findNearestEnemy(fromX, fromY, maxDist = Infinity) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      const d = Math.hypot(e.x - fromX, e.y - fromY);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  // ---- Update Loop ----
  function update(dt) {
    time += dt;

    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) bannerEl.classList.remove('show');
    }

    if (state === 'menu') {
      // Lively attract-mode background animation
      cam.x = Math.cos(time * 0.22) * 140;
      cam.y = Math.sin(time * 0.17) * 110 - time * 26;
      player.x = cam.x;
      player.y = cam.y + 40;
      player.angle = -Math.PI / 2 + Math.sin(time * 1.1) * 0.22;
      if (Math.random() < 0.25) {
        particles.push({
          x: player.x - Math.cos(player.angle) * 20 + (Math.random() - 0.5) * 8,
          y: player.y - Math.sin(player.angle) * 20 + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 25,
          vy: 70 + Math.random() * 40,
          size: 3.2, life: 0.35, maxLife: 0.35, color: '#22f3ff',
        });
      }
      updateParticles(dt);
      return;
    }

    if (state !== 'playing') return;

    if (hitStop > 0) {
      hitStop -= dt;
      return;
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.novaCd > 0) player.novaCd = Math.max(0, player.novaCd - dt);
    if (player.overcharge > 0) player.overcharge = Math.max(0, player.overcharge - dt);

    // Wave progression
    waveTimer += dt;
    if (waveTimer >= waveDuration) {
      waveTimer = 0;
      wave += 1;
      showBanner(`WAVE ${wave}`, false, 1.8);
      AudioEngine.play('powerup', 0.4, 100, 0.02);
      // Slight heal reward every 2 waves
      if (wave % 2 === 0 && player.hp < player.maxHp) {
        player.hp += 1;
        addFloat('+1 HULL', player.x, player.y - 36, '#4dffb8', 15);
      }
    }
    if (wave % 3 === 0 && bossSpawnedForWave !== wave) {
      bossSpawnedForWave = wave;
      spawnEnemy('boss');
    }

    // Player movement
    let mx = joy.dx;
    let my = joy.dy;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }

    const spd = player.speed * (player.overcharge > 0 ? 1.18 : 1);
    player.vx += (mx * spd - player.vx) * Math.min(1, dt * 14);
    player.vy += (my * spd - player.vy) * Math.min(1, dt * 14);
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    cam.x += (player.x - cam.x) * Math.min(1, dt * 9);
    cam.y += (player.y - cam.y) * Math.min(1, dt * 9);

    // Auto-aim towards nearest enemy or movement direction
    const target = findNearestEnemy(player.x, player.y, Math.max(W, H) * 0.72);
    let desiredAngle = player.angle;
    if (target) {
      desiredAngle = Math.atan2(target.y - player.y, target.x - player.x);
    } else if (Math.hypot(player.vx, player.vy) > 25) {
      desiredAngle = Math.atan2(player.vy, player.vx);
    }
    let da = desiredAngle - player.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    player.angle += da * Math.min(1, dt * 16);

    // Thruster flame particles
    if (Math.random() < 0.72) {
      const bx = player.x - Math.cos(player.angle) * 20;
      const by = player.y - Math.sin(player.angle) * 20;
      particles.push({
        x: bx + (Math.random() - 0.5) * 6,
        y: by + (Math.random() - 0.5) * 6,
        vx: -Math.cos(player.angle) * (60 + Math.random() * 50) + (Math.random() - 0.5) * 30,
        vy: -Math.sin(player.angle) * (60 + Math.random() * 50) + (Math.random() - 0.5) * 30,
        size: player.overcharge > 0 ? 4.4 : 3.0,
        life: 0.18 + Math.random() * 0.14,
        maxLife: 0.32,
        color: player.overcharge > 0 ? '#ffbe0b' : '#22f3ff',
      });
    }

    // Auto-fire primary weapon
    player.fireCd -= dt;
    const effRate = player.fireRate * (player.overcharge > 0 ? 1.85 : 1);
    if (target && player.fireCd <= 0) {
      player.fireCd = 1 / effRate;
      const count = player.multiShot;
      const spread = 0.13;
      const aimA = Math.atan2(target.y - player.y, target.x - player.x);
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * spread;
        const a = aimA + offset;
        const speed = 640;
        const isCrit = Math.random() < player.critChance;
        bullets.push({
          kind: 'plasma',
          x: player.x + Math.cos(a) * 22,
          y: player.y + Math.sin(a) * 22,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          angle: a,
          dmg: player.damage * (isCrit ? 2.2 : 1),
          crit: isCrit,
          pierce: player.pierce,
          hits: new Set(),
          life: 1.35,
          radius: 5.5,
        });
      }
      AudioEngine.play('laser', 0.16, 75, 0.14);
    }

    // Auto-fire homing missiles
    if (player.missileLv > 0) {
      player.missileCd -= dt;
      if (enemies.length > 0 && player.missileCd <= 0) {
        player.missileCd = Math.max(1.05, 2.5 - player.missileLv * 0.32);
        const mc = 1 + Math.floor((player.missileLv - 1) / 2);
        for (let i = 0; i < mc; i++) {
          const a = player.angle + (i % 2 === 0 ? -0.9 : 0.9) + (Math.random() - 0.5) * 0.3;
          bullets.push({
            kind: 'missile',
            x: player.x,
            y: player.y,
            vx: Math.cos(a) * 260,
            vy: Math.sin(a) * 260,
            angle: a,
            dmg: player.damage * (1.8 + player.missileLv * 0.35),
            crit: false,
            pierce: 0,
            hits: new Set(),
            life: 2.8,
            radius: 7,
          });
        }
      }
    }

    // Orbital guard blades
    player.orbitalAngle += dt * 3.1;
    if (player.orbitals > 0) {
      const orbitR = 72;
      for (let i = 0; i < player.orbitals; i++) {
        const a = player.orbitalAngle + (i / player.orbitals) * Math.PI * 2;
        const ox = player.x + Math.cos(a) * orbitR;
        const oy = player.y + Math.sin(a) * orbitR;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead) continue;
          if (Math.hypot(e.x - ox, e.y - oy) < e.radius + 14) {
            if (!e.orbHitCd || e.orbHitCd <= 0) {
              e.orbHitCd = 0.28;
              damageEnemy(e, player.damage * 1.15, false);
              spawnParticles(ox, oy, '#5efcff', 5, 40, 140, 2.5);
            }
          }
        }
      }
    }

    // Spawn enemies
    spawnTimer -= dt;
    const maxEnemies = Math.min(82, 22 + wave * 6);
    if (spawnTimer <= 0 && enemies.length < maxEnemies) {
      const batch = Math.min(5, 1 + Math.floor((wave - 1) / 2));
      for (let i = 0; i < batch; i++) spawnEnemy();
      spawnTimer = Math.max(0.45, 1.48 - wave * 0.09);
    }

    // Periodic random map pickups
    pickupTimer -= dt;
    if (pickupTimer <= 0 && pickups.length < 4) {
      pickupTimer = 11 + Math.random() * 6;
      const a = Math.random() * Math.PI * 2;
      const d = 140 + Math.random() * 190;
      spawnPickup(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d);
    }

    // Update bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.life -= dt;
      if (b.kind === 'missile') {
        const tgt = findNearestEnemy(b.x, b.y, 520);
        if (tgt) {
          const want = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          let diff = want - b.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          b.angle += Math.max(-5.8 * dt, Math.min(5.8 * dt, diff));
        }
        const sp = 420;
        b.vx = Math.cos(b.angle) * sp;
        b.vy = Math.sin(b.angle) * sp;
        if (Math.random() < 0.7) {
          particles.push({
            x: b.x, y: b.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
            size: 2.6, life: 0.22, maxLife: 0.22, color: '#ff2ea6',
          });
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      let alive = b.life > 0;
      for (let j = 0; j < enemies.length && alive; j++) {
        const e = enemies[j];
        if (e.dead || b.hits.has(e)) continue;
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.radius + b.radius) {
          b.hits.add(e);
          damageEnemy(e, b.dmg, b.crit);
          spawnParticles(b.x, b.y, b.crit ? '#ffbe0b' : (b.kind === 'missile' ? '#ff2ea6' : '#5efcff'), 4, 40, 140, 2.2);
          if (b.pierce > 0) b.pierce -= 1;
          else alive = false;
        }
      }
      if (!alive) bullets.splice(i, 1);
    }

    // Update enemy bullets
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const eb = enemyBullets[i];
      eb.life -= dt;
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      if (Math.hypot(eb.x - player.x, eb.y - player.y) < player.radius + eb.radius - 3) {
        enemyBullets.splice(i, 1);
        damagePlayer();
        continue;
      }
      if (eb.life <= 0) enemyBullets.splice(i, 1);
    }

    // Update enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead) { enemies.splice(i, 1); continue; }
      if (e.flash > 0) e.flash -= dt;
      if (e.orbHitCd > 0) e.orbHitCd -= dt;

      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;

      if (e.type === 'charger') {
        e.dashTimer -= dt;
        if (e.dashState === 'chase') {
          e.vx = nx * e.speed;
          e.vy = ny * e.speed;
          e.angle = Math.atan2(ny, nx);
          if (d < 290 && e.dashTimer <= 0) {
            e.dashState = 'telegraph';
            e.dashTimer = 0.55;
            e.dashVx = nx;
            e.dashVy = ny;
            e.vx = 0; e.vy = 0;
          }
        } else if (e.dashState === 'telegraph') {
          e.angle = Math.atan2(e.dashVy, e.dashVx);
          if (e.dashTimer <= 0) {
            e.dashState = 'dash';
            e.dashTimer = 0.42;
            e.vx = e.dashVx * 430;
            e.vy = e.dashVy * 430;
          }
        } else {
          if (e.dashTimer <= 0) {
            e.dashState = 'chase';
            e.dashTimer = 2.0;
          }
        }
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else if (e.type === 'tank') {
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
        e.angle = Math.atan2(ny, nx);
        e.shootCd -= dt;
        if (e.shootCd <= 0 && d < 520) {
          e.shootCd = 2.5;
          const aim = Math.atan2(ny, nx);
          for (const off of [-0.14, 0.14]) {
            enemyBullets.push({
              x: e.x + Math.cos(aim + off) * 26,
              y: e.y + Math.sin(aim + off) * 26,
              vx: Math.cos(aim + off) * 215,
              vy: Math.sin(aim + off) * 215,
              radius: 6, color: '#ff9f1c', life: 3.4,
            });
          }
        }
      } else if (e.type === 'boss') {
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
        e.angle += dt * 0.45;
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          e.phase = (e.phase + 1) % 2;
          e.shootCd = e.phase === 0 ? 1.55 : 1.15;
          const shots = e.phase === 0 ? 12 : 6;
          const baseA = e.phase === 0 ? e.angle : Math.atan2(ny, nx) - 0.5;
          const step = e.phase === 0 ? (Math.PI * 2) / shots : 0.2;
          for (let s = 0; s < shots; s++) {
            const a = baseA + s * step;
            enemyBullets.push({
              x: e.x + Math.cos(a) * 44,
              y: e.y + Math.sin(a) * 44,
              vx: Math.cos(a) * (e.phase === 0 ? 195 : 260),
              vy: Math.sin(a) * (e.phase === 0 ? 195 : 260),
              radius: 7, color: '#ff2ea6', life: 4.0,
            });
          }
        }
      } else {
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
        e.angle = Math.atan2(ny, nx);
      }

      // Soft separation between overlapping non-boss enemies
      if (e.type !== 'boss') {
        for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
          const o = enemies[k];
          if (o.dead || o.type === 'boss') continue;
          const sx = e.x - o.x;
          const sy = e.y - o.y;
          const sd = Math.hypot(sx, sy);
          const minD = e.radius + o.radius;
          if (sd > 0.1 && sd < minD) {
            const push = (minD - sd) * 0.35;
            e.x += (sx / sd) * push;
            e.y += (sy / sd) * push;
            o.x -= (sx / sd) * push;
            o.y -= (sy / sd) * push;
          }
        }
      }

      // Collision with player
      if (Math.hypot(e.x - player.x, e.y - player.y) < e.radius + player.radius - 5) {
        damagePlayer();
      }
    }

    // Update XP gems
    for (let i = gems.length - 1; i >= 0; i--) {
      const g = gems[i];
      const dx = player.x - g.x;
      const dy = player.y - g.y;
      const d = Math.hypot(dx, dy) || 1;
      if (g.vacuum || d < player.magnetRange) {
        const pull = g.vacuum ? 560 : 340 + (player.magnetRange - d) * 1.4;
        g.x += (dx / d) * pull * dt;
        g.y += (dy / d) * pull * dt;
      }
      if (d < player.radius + 14) {
        gems.splice(i, 1);
        player.xp += g.val;
        score += 5;
        AudioEngine.play('xp', 0.2, 65, 0.15);
        while (player.xp >= player.xpNeed) {
          player.xp -= player.xpNeed;
          player.level += 1;
          player.xpNeed = Math.round(player.xpNeed * 1.32 + 12);
          pendingLevels += 1;
        }
      }
    }
    if (pendingLevels > 0 && state === 'playing') {
      openLevelUp();
    }

    // Update tactical pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      p.phase += dt * 4;
      if (p.life <= 0) { pickups.splice(i, 1); continue; }
      if (Math.hypot(p.x - player.x, p.y - player.y) < player.radius + 20) {
        pickups.splice(i, 1);
        AudioEngine.play('powerup', 0.56, 60, 0.05);
        vibrate(30);
        if (p.kind === 'med') {
          player.hp = Math.min(player.maxHp, player.hp + 2);
          addFloat('+2 HP REPAIR', p.x, p.y - 16, '#4dffb8', 15);
          addRing(p.x, p.y, 8, 65, '#4dffb8', 0.35, 3);
        } else if (p.kind === 'magnet') {
          gems.forEach((g) => { g.vacuum = true; });
          addFloat('MAGNET PULSE!', p.x, p.y - 16, '#22f3ff', 15);
          addRing(player.x, player.y, 12, 260, '#22f3ff', 0.45, 4);
        } else {
          player.overcharge = 6.5;
          addFloat('OVERCHARGE!', p.x, p.y - 16, '#ffbe0b', 16);
          addRing(player.x, player.y, 12, 110, '#ffbe0b', 0.4, 4);
        }
      }
    }

    updateParticles(dt);
    updateHud();
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      if (r.life <= 0) rings.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.92;
      if (f.life <= 0) floats.splice(i, 1);
    }
  }

  // ---- Rendering ----
  function drawBackground() {
    ctx.fillStyle = '#040712';
    ctx.fillRect(0, 0, W, H);

    // Tiled subtle cyberpunk arena texture
    const bg = images.bg;
    if (bg && bg.complete && bg.naturalWidth > 0) {
      const tileW = 540;
      const tileH = 960;
      const ox = -((cam.x * 0.5) % tileW + tileW) % tileW;
      const oy = -((cam.y * 0.5) % tileH + tileH) % tileH;
      ctx.globalAlpha = 0.85;
      for (let x = ox - tileW; x < W + tileW; x += tileW) {
        for (let y = oy - tileH; y < H + tileH; y += tileH) {
          ctx.drawImage(bg, x, y, tileW, tileH);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Subtle scrolling neon grid
    const grid = 64;
    const gx0 = -((cam.x % grid) + grid) % grid;
    const gy0 = -((cam.y % grid) + grid) % grid;
    ctx.strokeStyle = 'rgba(34, 243, 255, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = gx0; x < W; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = gy0; y < H; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    // Drifting parallax stardust
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const sx = (((s.x - cam.x * s.p) % W) + W) % W;
      const sy = (((s.y - cam.y * s.p) % H) + H) % H;
      ctx.globalAlpha = s.a;
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSprite(img, x, y, size, angleRad, flash = 0, fallbackColor = '#22f3ff') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angleRad + Math.PI / 2); // Sprites face straight UP (-PI/2)
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      if (flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,255,255,${Math.min(0.65, flash * 6)})`;
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = fallbackColor;
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.45);
      ctx.lineTo(size * 0.35, size * 0.38);
      ctx.lineTo(-size * 0.35, size * 0.38);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function render() {
    drawBackground();

    let sx = 0;
    let sy = 0;
    if (shakeTime > 0) {
      sx = (Math.random() - 0.5) * shakeMag * 2;
      sy = (Math.random() - 0.5) * shakeMag * 2;
    }

    ctx.save();
    ctx.translate(W / 2 - cam.x + sx, H / 2 - cam.y + sy);

    // XP Gems
    for (let i = 0; i < gems.length; i++) {
      const g = gems[i];
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(Math.PI / 4 + time * 1.8);
      ctx.fillStyle = g.color;
      ctx.shadowColor = g.color;
      ctx.shadowBlur = 10;
      const sz = g.val >= 12 ? 9 : 6.5;
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.shadowBlur = 0;

    // Pickups
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      const bob = Math.sin(p.phase) * 3.5;
      const col = p.kind === 'med' ? '#4dffb8' : p.kind === 'magnet' ? '#22f3ff' : '#ffbe0b';
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.strokeStyle = col;
      ctx.fillStyle = 'rgba(6, 14, 30, 0.86)';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = col;
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.kind === 'med' ? '+' : p.kind === 'magnet' ? 'Ω' : '⚡', 0, 1);
      ctx.restore();
    }

    // Shockwave rings
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const t = 1 - r.life / r.maxLife;
      const rad = r.r0 + (r.r1 - r.r0) * t;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Charger laser telegraphs
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.type === 'charger' && e.dashState === 'telegraph') {
        ctx.save();
        ctx.strokeStyle = 'rgba(170, 255, 42, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.dashVx * 210, e.y + e.dashVy * 210);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Enemies
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const img = images[e.type];
      const col = e.type === 'boss' ? '#ff2ea6' : e.type === 'tank' ? '#9d4edd' : e.type === 'charger' ? '#aaff2a' : '#ff3b7f';
      drawSprite(img, e.x, e.y, e.size, e.angle, e.flash, col);

      // Tiny HP bar for damaged tanks
      if (e.type === 'tank' && e.hp < e.maxHp) {
        const bw = 38;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(e.x - bw / 2, e.y - e.radius - 10, bw, 4);
        ctx.fillStyle = '#ffbe0b';
        ctx.fillRect(e.x - bw / 2, e.y - e.radius - 10, bw * Math.max(0, e.hp / e.maxHp), 4);
      }
    }

    // Orbital guard blades
    if (player.orbitals > 0) {
      const orbitR = 72;
      ctx.save();
      ctx.strokeStyle = 'rgba(34,243,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, orbitR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < player.orbitals; i++) {
        const a = player.orbitalAngle + (i / player.orbitals) * Math.PI * 2;
        const ox = player.x + Math.cos(a) * orbitR;
        const oy = player.y + Math.sin(a) * orbitR;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(time * 9);
        ctx.fillStyle = '#5efcff';
        ctx.shadowColor = '#22f3ff';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 11);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Player ship
    const blink = player.invuln > 0 && Math.floor(time * 16) % 2 === 0;
    if (!blink || state === 'menu') {
      if (player.overcharge > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 190, 11, 0.8)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 30 + Math.sin(time * 18) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      drawSprite(images.player, player.x, player.y, 52, player.angle, 0, '#22f3ff');
    }

    // Player bullets
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      if (b.kind === 'missile') {
        ctx.fillStyle = '#ff2ea6';
        ctx.shadowColor = '#ff2ea6';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -5);
        ctx.lineTo(-6, 5);
        ctx.closePath();
        ctx.fill();
      } else {
        const c = b.crit ? '#ffbe0b' : (player.overcharge > 0 ? '#aaff2a' : '#22f3ff');
        ctx.fillStyle = c;
        ctx.shadowColor = c;
        ctx.shadowBlur = 10;
        ctx.fillRect(-10, -2.5, 18, 5);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-4, -1.2, 10, 2.4);
      }
      ctx.restore();
    }
    ctx.restore();

    // Enemy bullets
    for (let i = 0; i < enemyBullets.length; i++) {
      const eb = enemyBullets[i];
      ctx.save();
      ctx.fillStyle = eb.color;
      ctx.shadowColor = eb.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Floating combat text
    ctx.textAlign = 'center';
    for (let i = 0; i < floats.length; i++) {
      const f = floats[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `900 ${f.size}px system-ui, sans-serif`;
      ctx.fillStyle = f.color;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();

    // Screen-space virtual joystick indicator
    if (joy.active && state === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 243, 255, 0.38)';
      ctx.fillStyle = 'rgba(34, 243, 255, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(joy.startX, joy.startY, JOY_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(34, 243, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(joy.curX, joy.curY, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- Main Loop ----
  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ---- UI Wireup ----
  btnPlay.addEventListener('click', startRun);
  btnRetry.addEventListener('click', startRun);
  btnPauseRestart.addEventListener('click', startRun);
  btnResume.addEventListener('click', togglePause);
  btnPause.addEventListener('click', togglePause);
  btnPauseMenu.addEventListener('click', goToMenu);
  btnGoMenu.addEventListener('click', goToMenu);
  novaBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerNova();
  });

  btnMute.addEventListener('click', () => {
    AudioEngine.ensureContext();
    const muteNow = !(save.sfxMuted && save.bgmMuted);
    AudioEngine.setSfxMuted(muteNow);
    AudioEngine.setMusicMuted(muteNow);
  });
  btnMenuSfx.addEventListener('click', () => {
    AudioEngine.ensureContext();
    AudioEngine.setSfxMuted(!save.sfxMuted);
  });
  btnMenuBgm.addEventListener('click', () => {
    AudioEngine.ensureContext();
    AudioEngine.setMusicMuted(!save.bgmMuted);
  });

  // Pause safely when Android app goes to background
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause();
  });

  syncAudioButtons();
  refreshMenuStats();
  requestAnimationFrame(loop);
})();
