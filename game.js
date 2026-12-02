/* Badge Escape — dependency-free browser game. No network requests or runtime AI.
 * Optional touch controls: data-control="up|down|left|right|ability".
 * Optional HUD elements: #score-value and #best-value.
 * Test seam: append ?test=1, then BadgeEscape.debug.start(seed) and
 * BadgeEscape.debug.step(seconds, ["right", "ability"]). Simulation pauses
 * between explicit steps. BadgeEscape.snapshot() is available in normal play.
 */
(() => {
  "use strict";

  const canvas = document.getElementById("game");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const $ = (id) => document.getElementById(id);
  const ui = {
    screen: $("screen"), title: $("screen-title"), copy: $("screen-copy"),
    action: $("screen-action"), secondary: $("screen-secondary"),
    inbox: $("inbox-value"), time: $("time-value"), stickers: $("sticker-value"),
    ability: $("ability-value"), pause: $("pause-button"), sound: $("sound-button"),
    toast: $("toast"), score: $("score-value"), best: $("best-value"), inboxFill: $("inbox-fill"),
  };
  const W = 960, H = 600, ROUND = 90, STUN_RADIUS = 164, COOLDOWN = 7;
  const C = {
    navy: "#07151f", floor: "#0b202b", teal: "#65f5d1", amber: "#ffc769",
    violet: "#b4a1ff", ink: "#08151e", white: "#f1f7f4", muted: "#8da9b4",
    danger: "#ff7d89", line: "#22414d", booth: "#132e3a",
  };
  const font = '"IBM Plex Mono", "SFMono-Regular", Consolas, monospace';
  const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let reducedMotion = !!(motionQuery && motionQuery.matches);
  if (motionQuery && motionQuery.addEventListener) {
    motionQuery.addEventListener("change", (event) => { reducedMotion = event.matches; });
  }
  const booths = [
    { x: 76, y: 108, w: 172, h: 88, name: "PROMPT PLUMBING", sub: "NOW WITH AGENTS", color: C.teal, n: "01" },
    { x: 394, y: 108, w: 172, h: 88, name: "CLOUDCLOUD", sub: "MORE CLOUD PER CLOUD", color: C.amber, n: "02" },
    { x: 712, y: 108, w: 172, h: 88, name: "TOKEN BUFFET", sub: "UNLIMITED*", color: C.violet, n: "03" },
    { x: 76, y: 366, w: 172, h: 88, name: "SHIP HAPPENS", sub: "ONE QUICK DEMO?", color: C.amber, n: "04" },
    { x: 394, y: 366, w: 172, h: 88, name: "ZERO COLD STARTS", sub: "ALL HOT TAKES", color: C.violet, n: "05" },
    { x: 712, y: 366, w: 172, h: 88, name: "VISIONARY YAML", sub: "INDENT THE FUTURE", color: C.teal, n: "06" },
  ];
  const exit = { x: 816, y: 508, w: 108, h: 62 };
  const routes = [
    [{ x: 306, y: 250 }, { x: 650, y: 250 }, { x: 650, y: 310 }, { x: 306, y: 310 }],
    [{ x: 680, y: 506 }, { x: 914, y: 506 }, { x: 914, y: 276 }, { x: 650, y: 276 }, { x: 650, y: 506 }],
    [{ x: 276, y: 506 }, { x: 42, y: 506 }, { x: 42, y: 272 }, { x: 306, y: 272 }, { x: 306, y: 506 }],
    [{ x: 650, y: 58 }, { x: 306, y: 58 }, { x: 306, y: 308 }, { x: 650, y: 308 }],
  ];

  let state = "menu", timeLeft = ROUND, elapsed = 0, inbox = 0, score = 0;
  let cooldown = 0, boost = 0, abilityRing = 0, speech = 0, hitFlash = 0;
  let player, reps = [], stickers = [], coffees = [], particles = [], floaters = [];
  let audio = null, soundOn = false, best = 0, toastUntil = 0;
  let worldClock = 0, lastFrame = 0, manualStep = false, frameScale = 1, rulesVisible = false;
  let pixelRatio = 1, offsetX = 0, offsetY = 0, random = Math.random;
  const keys = new Set(), touchPointers = new Map();
  let padAbilityWasDown = false, padMenuWasDown = false;
  const movementCodes = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
  const setText = (el, value) => { if (el && el.textContent !== String(value)) el.textContent = String(value); };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const round = (n) => Math.round(n * 100) / 100;

  try { best = Math.max(0, Number(localStorage.getItem("badge-escape-best-v1")) || 0); } catch (_) { /* file:// and private-mode storage may be unavailable. */ }
  canvas.tabIndex = canvas.tabIndex < 0 ? 0 : canvas.tabIndex;
  canvas.setAttribute("aria-label", "Badge Escape game. Move with arrow keys or WASD. Space stuns nearby reps. Collect three stickers, then reach the exit. P pauses.");
  if (ui.toast) { ui.toast.setAttribute("role", "status"); ui.toast.setAttribute("aria-live", "polite"); ui.toast.hidden = true; }

  function seedRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let n = value;
      n = Math.imul(n ^ (n >>> 15), n | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function resetWorld(seed = 20261201) {
    random = seedRandom(seed);
    timeLeft = ROUND; elapsed = 0; inbox = 0; score = 0;
    cooldown = 0; boost = 0; abilityRing = 0; speech = 0; hitFlash = 0;
    particles = []; floaters = []; keys.clear(); touchPointers.clear();
    player = { x: 480, y: 535, r: 13, facing: -Math.PI / 2, invincible: 0, moving: false };
    stickers = [
      { x: 47, y: 248, id: "SHIP IT", color: C.amber, icon: 0, collected: false },
      { x: 480, y: 53, id: "LOCAL FIRST", color: C.teal, icon: 1, collected: false },
      { x: 907, y: 298, id: "NO DEMO", color: C.violet, icon: 2, collected: false },
    ];
    coffees = [{ x: 306, y: 67, respawn: 0 }, { x: 650, y: 510, respawn: 0 }];
    reps = routes.map((route, i) => ({
      x: route[0].x, y: route[0].y, r: 13, route, waypoint: 1,
      facing: i % 2 ? Math.PI : 0, notice: 0, memory: 0, stunned: 0,
      mode: "patrol", side: i % 2 ? 1 : -1, id: i + 1, moving: false,
      pace: 72 + i * 3,
    }));
    updateHud();
  }

  function notify(message, duration = 2500) {
    if (!ui.toast) return;
    setText(ui.toast, message);
    ui.toast.hidden = false;
    ui.toast.classList.add("is-visible");
    ui.toast.dataset.visible = "true";
    toastUntil = performance.now() + duration;
  }

  function sound(notes, duration = 0.08, type = "sine") {
    if (!soundOn) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      if (!audio) audio = new AudioContext();
      if (audio.state === "suspended") audio.resume().catch(() => {});
      (Array.isArray(notes) ? notes : [notes]).forEach((frequency, i) => {
        const oscillator = audio.createOscillator(), gain = audio.createGain();
        const start = audio.currentTime + i * duration * 0.8;
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.035, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        oscillator.connect(gain); gain.connect(audio.destination);
        oscillator.start(start); oscillator.stop(start + duration + 0.02);
      });
    } catch (_) { /* Sound is an optional enhancement. */ }
  }

  function toggleSound() {
    soundOn = !soundOn;
    updateHud();
    if (soundOn) sound([440, 660], 0.08);
  }

  function showScreen(nextState) {
    state = nextState;
    if (ui.screen) {
      ui.screen.hidden = nextState === "playing";
      ui.screen.setAttribute("aria-hidden", String(nextState === "playing"));
      ui.screen.dataset.state = nextState;
    }
    document.documentElement.dataset.gameState = nextState;
    if (ui.secondary) ui.secondary.hidden = false;
    if (nextState === "menu") {
      rulesVisible = false;
      setText(ui.title, "Badge Escape");
      setText(ui.copy, "Three rare stickers. Ninety seconds. An expo full of people who would love to scan your badge. Grab the stickers and get to the exit before your inbox fills up.");
      setText(ui.action, "Start escaping"); setText(ui.secondary, "Quick rules");
    } else if (nextState === "paused") {
      setText(ui.title, "Out of office.");
      setText(ui.copy, "Your inbox can wait. The timer and the reps are paused. Resume when you’re ready.");
      setText(ui.action, "Back to the expo"); setText(ui.secondary, "Restart run");
    } else if (nextState === "win") {
      setText(ui.title, "You made it out.");
      setText(ui.copy, `All three stickers. ${Math.ceil(timeLeft)} seconds to spare. ${inbox} follow-up emails. Score: ${score.toLocaleString()}. ${score >= best ? "Personal best. Beautifully unavailable." : "Your calendar remains mysteriously full."}`);
      setText(ui.action, "One more lap"); setText(ui.secondary, "Back to lobby");
    } else if (nextState === "lose") {
      setText(ui.title, inbox >= 100 ? "Let’s circle back." : "Your session has started.");
      setText(ui.copy, inbox >= 100
        ? `Your inbox hit 100. You collected ${collectedCount()} of 3 stickers. Use “I have a meeting!” before the reps get close, and grab a coffee for a speed boost.`
        : `Time’s up. You collected ${collectedCount()} of 3 stickers. Find the gold, mint and purple stickers, then head for the exit in the bottom-right corner.`);
      setText(ui.action, "Try another escape"); setText(ui.secondary, "Back to lobby");
    }
    updateHud();
    if (nextState !== "playing" && ui.action) {
      try { ui.action.focus({ preventScroll: true }); } catch (_) { ui.action.focus(); }
    }
  }

  function startGame(seed = (Date.now() & 0xffffffff)) {
    resetWorld(seed);
    showScreen("playing");
    try { canvas.focus({ preventScroll: true }); } catch (_) { canvas.focus(); }
    notify("Collect all 3 stickers → escape bottom-right. Space buys you breathing room.", 4300);
    sound([330, 440, 660], 0.07);
  }

  function pauseGame() {
    if (state === "playing") { keys.clear(); touchPointers.clear(); showScreen("paused"); }
    else if (state === "paused") {
      showScreen("playing");
      lastFrame = performance.now();
      try { canvas.focus({ preventScroll: true }); } catch (_) { canvas.focus(); }
    }
  }

  function finish(won) {
    if (state !== "playing") return;
    keys.clear(); touchPointers.clear();
    if (won) {
      score = 1200 + Math.ceil(timeLeft) * 10 + (100 - inbox) * 8;
      if (score > best) {
        best = score;
        try { localStorage.setItem("badge-escape-best-v1", String(best)); } catch (_) { /* A run still works without storage. */ }
      }
      burst(player.x, player.y, C.teal, 42);
      sound([523, 659, 784, 1047], 0.16);
      showScreen("win");
    } else {
      sound([240, 180, 120], 0.18, "triangle");
      showScreen("lose");
    }
  }

  function primaryAction() {
    if (state === "paused") pauseGame();
    else if (state !== "playing") startGame();
  }

  function collectedCount() { return stickers.filter((sticker) => sticker.collected).length; }

  function updateHud() {
    const seconds = Math.max(0, Math.ceil(timeLeft));
    setText(ui.inbox, inbox);
    setText(ui.time, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
    setText(ui.stickers, `${collectedCount()}/3`);
    setText(ui.ability, cooldown > 0 ? `${Math.ceil(cooldown)}s` : "READY");
    setText(ui.score, score.toLocaleString()); setText(ui.best, best.toLocaleString());
    if (ui.inbox) ui.inbox.dataset.danger = String(inbox >= 75);
    if (ui.inboxFill) ui.inboxFill.style.width = `${inbox}%`;
    if (ui.time) ui.time.dataset.danger = String(timeLeft <= 15);
    if (ui.ability) ui.ability.dataset.ready = String(cooldown <= 0);
    if (ui.pause) {
      ui.pause.disabled = state !== "playing" && state !== "paused";
      setText(ui.pause, state === "paused" ? "Resume" : "Pause");
      ui.pause.setAttribute("aria-label", state === "paused" ? "Resume game (P)" : "Pause game (P)");
    }
    if (ui.sound) {
      setText(ui.sound, soundOn ? "Sound on" : "Sound off");
      ui.sound.setAttribute("aria-pressed", String(soundOn));
      ui.sound.setAttribute("aria-label", soundOn ? "Mute sound (M)" : "Enable sound (M)");
    }
  }

  function circleHitsRect(x, y, radius, rect) {
    const nearestX = clamp(x, rect.x, rect.x + rect.w);
    const nearestY = clamp(y, rect.y, rect.y + rect.h);
    return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
  }

  function canStand(x, y, radius) {
    return x >= 18 + radius && x <= W - 18 - radius && y >= 18 + radius && y <= H - 18 - radius
      && !booths.some((booth) => circleHitsRect(x, y, radius, booth));
  }

  function move(entity, dx, dy) {
    const oldX = entity.x, oldY = entity.y;
    if (canStand(entity.x + dx, entity.y, entity.r)) entity.x += dx;
    if (canStand(entity.x, entity.y + dy, entity.r)) entity.y += dy;
    entity.moving = Math.hypot(entity.x - oldX, entity.y - oldY) > 0.01;
    return entity.moving;
  }

  function lineOfSight(a, b) {
    const steps = Math.ceil(distance(a, b) / 12);
    for (let i = 1; i < steps; i++) {
      const x = a.x + (b.x - a.x) * i / steps;
      const y = a.y + (b.y - a.y) * i / steps;
      if (booths.some((booth) => x > booth.x && x < booth.x + booth.w && y > booth.y && y < booth.y + booth.h)) return false;
    }
    return true;
  }

  function burst(x, y, color, count = 18) {
    if (reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2, speed = 28 + random() * 105;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.45 + random() * 0.4, max: 0.9, color, size: 2 + random() * 3 });
    }
  }

  function floater(text, x, y, color) {
    floaters.push({ text, x, y, color, life: 1.35 });
  }

  function useAbility() {
    if (state !== "playing" || cooldown > 0) return false;
    cooldown = COOLDOWN; abilityRing = 0.65; speech = 1.6;
    let count = 0;
    reps.forEach((rep) => {
      if (distance(player, rep) <= STUN_RADIUS) {
        rep.stunned = 2; rep.notice = 0; rep.memory = 0; rep.mode = "stunned";
        burst(rep.x, rep.y, C.teal, 8); count++;
      }
    });
    burst(player.x, player.y, C.teal, 20);
    sound([392, 587, 784], 0.06, "triangle");
    if (count) floater(`${count} REP${count === 1 ? "" : "S"} DISTRACTED`, player.x, player.y - 45, C.teal);
    return true;
  }

  function gamepadInput() {
    let x = 0, y = 0;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads || []).find((candidate) => candidate && candidate.connected && candidate.mapping === "standard");
      if (!pad) { padAbilityWasDown = false; padMenuWasDown = false; return { x, y }; }
      x = Math.abs(pad.axes[0] || 0) > 0.2 ? pad.axes[0] : 0;
      y = Math.abs(pad.axes[1] || 0) > 0.2 ? pad.axes[1] : 0;
      if (pad.buttons[14] && pad.buttons[14].pressed) x = -1;
      if (pad.buttons[15] && pad.buttons[15].pressed) x = 1;
      if (pad.buttons[12] && pad.buttons[12].pressed) y = -1;
      if (pad.buttons[13] && pad.buttons[13].pressed) y = 1;
      const abilityDown = !!(pad.buttons[0] && pad.buttons[0].pressed);
      const menuDown = !!(pad.buttons[9] && pad.buttons[9].pressed);
      if (abilityDown && !padAbilityWasDown) {
        if (state === "playing") useAbility(); else primaryAction();
      }
      if (menuDown && !padMenuWasDown) {
        if (state === "playing" || state === "paused") pauseGame(); else primaryAction();
      }
      padAbilityWasDown = abilityDown; padMenuWasDown = menuDown;
    } catch (_) { /* Keyboard remains usable if gamepad access is restricted. */ }
    return { x, y };
  }

  function update(dt, input) {
    if (state !== "playing") return;
    elapsed += dt; timeLeft = Math.max(0, ROUND - elapsed);
    cooldown = Math.max(0, cooldown - dt); boost = Math.max(0, boost - dt);
    player.invincible = Math.max(0, player.invincible - dt);
    abilityRing = Math.max(0, abilityRing - dt); speech = Math.max(0, speech - dt);
    hitFlash = Math.max(0, hitFlash - dt);
    let dx = input.x, dy = input.y, magnitude = Math.hypot(dx, dy);
    if (magnitude > 1) { dx /= magnitude; dy /= magnitude; }
    const speed = boost > 0 ? 252 : 182;
    if (magnitude > 0.05) player.facing = Math.atan2(dy, dx);
    move(player, dx * speed * dt, dy * speed * dt);

    stickers.forEach((sticker) => {
      if (!sticker.collected && distance(player, sticker) < player.r + 20) {
        sticker.collected = true; score += 400;
        burst(sticker.x, sticker.y, sticker.color, 28);
        floater("+400", sticker.x, sticker.y - 15, sticker.color);
        sound([523, 659, 880], 0.075);
        const count = collectedCount();
        notify(count === 3 ? "FULL COLLECTION. The exit is open — bottom-right!" : `${sticker.id} acquired. ${count}/3 stickers.`, 2600);
      }
    });
    coffees.forEach((coffee) => {
      coffee.respawn = Math.max(0, coffee.respawn - dt);
      if (coffee.respawn === 0 && distance(player, coffee) < 25) {
        coffee.respawn = 22; boost = 4;
        burst(coffee.x, coffee.y, C.amber, 16);
        floater("ESPRESSO MODE", player.x, player.y - 28, C.amber);
        sound([440, 880], 0.05);
      }
    });

    reps.forEach((rep) => {
      if (rep.stunned > 0) {
        rep.stunned = Math.max(0, rep.stunned - dt); rep.moving = false; rep.mode = "stunned";
        if (rep.stunned === 0) rep.mode = "patrol";
        return;
      }
      const seesPlayer = distance(rep, player) < 164 && lineOfSight(rep, player);
      rep.notice = seesPlayer ? Math.min(0.65, rep.notice + dt) : Math.max(0, rep.notice - dt * 2);
      if (rep.notice >= 0.65) rep.memory = 1.35;
      else rep.memory = Math.max(0, rep.memory - dt);
      const hunting = rep.memory > 0;
      rep.mode = hunting ? "chasing" : rep.notice > 0 ? "noticing" : "patrol";
      let target = hunting ? player : rep.route[rep.waypoint];
      if (!hunting && distance(rep, target) < 12) {
        rep.waypoint = (rep.waypoint + 1) % rep.route.length;
        target = rep.route[rep.waypoint];
      }
      const angle = Math.atan2(target.y - rep.y, target.x - rep.x);
      const pace = hunting ? 116 : rep.mode === "noticing" ? 46 : rep.pace;
      let moved = false;
      for (const deviation of [0, 0.65 * rep.side, -0.65 * rep.side, 1.3 * rep.side, -1.3 * rep.side]) {
        const a = angle + deviation, stepX = Math.cos(a) * pace * dt, stepY = Math.sin(a) * pace * dt;
        if (canStand(rep.x + stepX * 3, rep.y + stepY * 3, rep.r)) {
          moved = move(rep, stepX, stepY); if (moved) { rep.facing = a; break; }
        }
      }
      rep.moving = moved;
      if (distance(rep, player) < rep.r + player.r + 1 && player.invincible === 0) {
        inbox = Math.min(100, inbox + 25); player.invincible = 1.5; hitFlash = 0.28;
        rep.stunned = 0.85; rep.notice = 0; rep.memory = 0; rep.mode = "stunned";
        burst(player.x, player.y, C.danger, 18);
        floater("+25 FOLLOW-UPS", player.x, player.y - 27, C.danger);
        notify(["“Just following up on our conversation…”", "“Bumping this to the top of your inbox.”", "“Could we grab 15 minutes next week?”", "“Let’s circle back.”"][inbox / 25 - 1], 2400);
        sound([180, 110], 0.09, "triangle");
      }
    });

    if (inbox >= 100) finish(false);
    else if (collectedCount() === 3 && player.x > exit.x && player.x < exit.x + exit.w && player.y > exit.y && player.y < exit.y + exit.h) finish(true);
    else if (timeLeft <= 0) finish(false);
    updateHud();
  }

  function updateEffects(dt) {
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);
    floaters.forEach((f) => { if (!reducedMotion) f.y -= dt * 22; f.life -= dt; });
    floaters = floaters.filter((f) => f.life > 0);
  }

  function pathRect(x, y, w, h, radius = 8) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function rect(x, y, w, h, fill, radius = 8, stroke) {
    pathRect(x, y, w, h, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function text(value, x, y, size = 12, color = C.white, align = "left", weight = "500") {
    ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = color;
    ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillText(value, x, y);
  }

  function drawFloor() {
    ctx.fillStyle = C.navy; ctx.fillRect(0, 0, W, H);
    rect(17, 17, W - 34, H - 34, C.floor, 13, C.line);
    ctx.save(); ctx.strokeStyle = "#17323d"; ctx.lineWidth = 0.6;
    for (let x = 48; x < W - 20; x += 32) { ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, H - 20); ctx.stroke(); }
    for (let y = 48; y < H - 20; y += 32) { ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(W - 20, y); ctx.stroke(); }
    ctx.restore();
    rect(26, 22, 177, 25, C.navy, 4);
    text("EXPO HALL / FICTIONAL", 37, 35, 10, C.muted);
    text(`BEST ${String(best).padStart(4, "0")}`, 921, 35, 10, C.muted, "right");
    ctx.save(); ctx.globalAlpha = 0.32;
    text("INNOVATION ALLEY", 480, 286, 12, C.muted, "center");
    for (const x of [265, 675]) {
      ctx.strokeStyle = C.muted; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 6, 282); ctx.lineTo(x, 286); ctx.lineTo(x - 6, 290); ctx.stroke();
    }
    ctx.restore();
    text("COFFEE = 4s SPEED BOOST", 36, 563, 9, C.muted);
    if (state === "menu") text("YOU", 480, 569, 10, C.teal, "center");
    else if (state === "playing") text(`SCORE ${score}`, 480, 571, 10, C.muted, "center");
  }

  function drawBooths() {
    booths.forEach((booth) => {
      rect(booth.x + 3, booth.y + 6, booth.w, booth.h, "#05131bb3", 9);
      rect(booth.x, booth.y, booth.w, booth.h, C.booth, 8, "#31505d");
      rect(booth.x + 1, booth.y + 1, booth.w - 2, 5, booth.color, 2);
      ctx.save(); ctx.globalAlpha = 0.11;
      rect(booth.x + 1, booth.y + 8, booth.w - 2, 26, booth.color, 0);
      ctx.restore();
      text(booth.name, booth.x + 12, booth.y + 23, 10, C.white, "left", "700");
      text(booth.sub, booth.x + 12, booth.y + 47, 8, C.muted);
      rect(booth.x + 12, booth.y + 62, 24, 12, "#091b26", 2, "#31505d");
      rect(booth.x + 15, booth.y + 65, 18, 3, booth.color, 0);
      text(`B-${booth.n}`, booth.x + booth.w - 12, booth.y + 69, 9, booth.color, "right");
    });
  }

  function drawExit() {
    const open = collectedCount() === 3;
    const color = open ? C.teal : C.muted;
    ctx.save();
    if (open && !reducedMotion) { ctx.shadowColor = C.teal; ctx.shadowBlur = 8 + Math.sin(worldClock * 5) * 4; }
    rect(exit.x, exit.y, exit.w, exit.h, open ? "#153f39" : "#162c36", 8, color);
    ctx.restore();
    text(open ? "EXIT OPEN" : "EXIT LOCKED", exit.x + exit.w / 2, exit.y + 16, 11, color, "center", "700");
    if (open) {
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(exit.x + 32, exit.y + 41); ctx.lineTo(exit.x + 74, exit.y + 41);
      ctx.lineTo(exit.x + 65, exit.y + 33); ctx.moveTo(exit.x + 74, exit.y + 41); ctx.lineTo(exit.x + 65, exit.y + 49); ctx.stroke();
    } else text(`${collectedCount()} / 3 STICKERS`, exit.x + exit.w / 2, exit.y + 40, 10, C.muted, "center");
  }

  function drawSticker(sticker, index) {
    if (sticker.collected) return;
    const bob = reducedMotion ? 0 : Math.sin(worldClock * 3 + index * 2) * 3;
    const x = sticker.x, y = sticker.y + bob;
    ctx.save();
    ctx.strokeStyle = sticker.color; ctx.globalAlpha = 0.22; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1; ctx.translate(x, y); ctx.rotate(-0.1);
    rect(-14, -17, 28, 34, sticker.color, 5);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.3; ctx.lineCap = "round";
    if (sticker.icon === 0) {
      ctx.beginPath(); ctx.moveTo(3, -10); ctx.lineTo(-5, 1); ctx.lineTo(2, 0); ctx.lineTo(-3, 10); ctx.lineTo(7, -3); ctx.lineTo(0, -2); ctx.stroke();
    } else if (sticker.icon === 1) {
      ctx.beginPath(); ctx.moveTo(-8, -1); ctx.lineTo(0, -8); ctx.lineTo(8, -1); ctx.moveTo(-6, -1); ctx.lineTo(-6, 8); ctx.lineTo(6, 8); ctx.lineTo(6, -1); ctx.stroke();
      rect(-2, 2, 4, 6, C.ink, 0);
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.moveTo(-6, 6); ctx.lineTo(6, -6); ctx.stroke();
    }
    ctx.restore();
    const labelX = clamp(x, 63, W - 63);
    text(sticker.id, labelX, y + 34, 9, sticker.color, "center", "700");
  }

  function drawCoffee(coffee) {
    if (coffee.respawn > 0) return;
    ctx.save(); ctx.translate(coffee.x, coffee.y);
    ctx.fillStyle = "#05131b99"; ctx.beginPath(); ctx.ellipse(0, 12, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.amber; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(8, 1, 5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    rect(-8, -6, 16, 17, C.amber, 3);
    rect(-7, -7, 14, 3, C.white, 1);
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 2; i++) {
      const wiggle = reducedMotion ? 0 : Math.sin(worldClock * 3 + i) * 2;
      ctx.beginPath(); ctx.moveTo(-3 + i * 6, -12); ctx.quadraticCurveTo(-6 + i * 6 + wiggle, -17, -2 + i * 6, -20); ctx.stroke();
    }
    ctx.restore();
  }

  function drawScanner(rep) {
    if (rep.stunned > 0) return;
    const near = distance(rep, player) < 220;
    ctx.save(); ctx.translate(rep.x, rep.y); ctx.rotate(rep.facing);
    ctx.globalAlpha = rep.mode === "chasing" ? 0.13 : near ? 0.08 : 0.04;
    ctx.fillStyle = rep.mode === "chasing" ? C.danger : C.amber;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 164, -0.38, 0.38); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = near ? 0.2 : 0.08; ctx.strokeStyle = C.amber; ctx.lineWidth = 1;
    ctx.setLineDash([3, 8]); ctx.beginPath(); ctx.arc(0, 0, 164, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawPerson(person, isPlayer) {
    const color = isPlayer ? C.teal : person.stunned > 0 ? C.muted : person.mode === "chasing" ? C.danger : C.amber;
    ctx.save(); ctx.translate(person.x, person.y);
    if (isPlayer && player.invincible > 0) ctx.globalAlpha = reducedMotion ? 0.6 : 0.58 + Math.sin(worldClock * 22) * 0.25;
    ctx.fillStyle = "#020c14a0"; ctx.beginPath(); ctx.ellipse(1, 14, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
    const stride = !reducedMotion && person.moving ? Math.sin(worldClock * 16) * 3 : 0;
    rect(-9, 9 + stride, 6, 8, color, 3); rect(3, 9 - stride, 6, 8, color, 3);
    rect(-11, -6, 22, 23, isPlayer ? C.white : "#29424b", 7, color);
    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-4, -3); ctx.lineTo(0, 8); ctx.lineTo(4, -3); ctx.stroke();
    rect(-3, 6, 6, 7, color, 1);
    ctx.fillStyle = isPlayer ? "#f5d7b0" : "#e0b993";
    ctx.beginPath(); ctx.arc(0, -10, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.beginPath(); ctx.arc(-2 + Math.cos(person.facing) * 3, -11 + Math.sin(person.facing) * 2, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(2 + Math.cos(person.facing) * 3, -11 + Math.sin(person.facing) * 2, 1.1, 0, Math.PI * 2); ctx.fill();
    if (!isPlayer) {
      ctx.save(); ctx.rotate(person.facing); rect(12, -5, 8, 12, color, 2); rect(14, -3, 4, 4, C.ink, 1); ctx.restore();
      if (person.stunned > 0) {
        text("…", 0, -31, 20, C.teal, "center", "700");
        ctx.strokeStyle = C.teal; ctx.globalAlpha = 0.55;
        ctx.beginPath(); ctx.ellipse(0, -25, 14, 5, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (person.mode !== "patrol") {
        rect(-25, -42, 50, 17, color, 5);
        text(person.mode === "chasing" ? "BADGE!" : "BADGE?", 0, -33, 9, C.ink, "center", "700");
      }
    } else {
      ctx.strokeStyle = boost > 0 ? C.amber : C.teal; ctx.lineWidth = 2; ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.arc(0, 3, 21, 0, Math.PI * 2); ctx.stroke();
      if (boost > 0) text("CAFFEINATED", 0, 34, 8, C.amber, "center");
    }
    ctx.restore();
  }

  function drawAbility() {
    if (abilityRing > 0) {
      const progress = 1 - abilityRing / 0.65;
      ctx.save(); ctx.strokeStyle = C.teal; ctx.globalAlpha = (1 - progress) * 0.6;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(player.x, player.y, reducedMotion ? STUN_RADIUS : 20 + progress * (STUN_RADIUS - 20), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (speech > 0) {
      const x = clamp(player.x, 88, W - 88), y = Math.max(50, player.y - 62);
      rect(x - 78, y - 16, 156, 34, C.teal, 10);
      ctx.fillStyle = C.teal; ctx.beginPath(); ctx.moveTo(x - 4, y + 16); ctx.lineTo(x + 5, y + 27); ctx.lineTo(x + 10, y + 16); ctx.fill();
      text("I HAVE A MEETING!", x, y + 1, 11, C.ink, "center", "700");
    }
  }

  function drawEffects() {
    particles.forEach((p) => {
      ctx.save(); ctx.globalAlpha = clamp(p.life / 0.35, 0, 1); ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); ctx.restore();
    });
    floaters.forEach((f) => {
      ctx.save(); ctx.globalAlpha = clamp(f.life / 0.4, 0, 1);
      text(f.text, clamp(f.x, 90, W - 90), Math.max(30, f.y), 11, f.color, "center", "700"); ctx.restore();
    });
    if (hitFlash > 0 && !reducedMotion) {
      ctx.save(); ctx.globalAlpha = hitFlash * 0.8;
      ctx.strokeStyle = C.danger; ctx.lineWidth = 6; pathRect(20, 20, W - 40, H - 40, 12); ctx.stroke(); ctx.restore();
    }
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C.navy; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(pixelRatio * frameScale, 0, 0, pixelRatio * frameScale, offsetX * pixelRatio, offsetY * pixelRatio);
    ctx.lineWidth = 1; ctx.lineCap = "round"; ctx.lineJoin = "round";
    drawFloor(); drawExit();
    reps.forEach(drawScanner);
    drawBooths(); stickers.forEach(drawSticker); coffees.forEach(drawCoffee);
    [...reps.map((rep) => ({ person: rep, player: false })), { person: player, player: true }]
      .sort((a, b) => a.person.y - b.person.y)
      .forEach(({ person, player: isPlayer }) => drawPerson(person, isPlayer));
    drawAbility(); drawEffects();
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const width = Math.max(1, bounds.width || W), height = Math.max(1, bounds.height || H);
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(width * pixelRatio); canvas.height = Math.round(height * pixelRatio);
    frameScale = Math.min(width / W, height / H);
    offsetX = (width - W * frameScale) / 2; offsetY = (height - H * frameScale) / 2;
    draw();
  }

  function movementInput(pad = { x: 0, y: 0 }) {
    const touch = new Set(touchPointers.values());
    return {
      x: pad.x + (keys.has("KeyD") || keys.has("ArrowRight") || touch.has("right") ? 1 : 0)
        - (keys.has("KeyA") || keys.has("ArrowLeft") || touch.has("left") ? 1 : 0),
      y: pad.y + (keys.has("KeyS") || keys.has("ArrowDown") || touch.has("down") ? 1 : 0)
        - (keys.has("KeyW") || keys.has("ArrowUp") || touch.has("up") ? 1 : 0),
    };
  }

  function frame(now) {
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
    lastFrame = now;
    if (!manualStep) {
      const pad = gamepadInput();
      if (state !== "paused") {
        if (!reducedMotion) worldClock += dt;
        if (state === "playing") update(dt, movementInput(pad));
        updateEffects(dt);
      }
    }
    if (ui.toast && !ui.toast.hidden && now > toastUntil) {
      ui.toast.hidden = true; ui.toast.classList.remove("is-visible"); ui.toast.dataset.visible = "false";
    }
    draw(); requestAnimationFrame(frame);
  }

  document.addEventListener("keydown", (event) => {
    if (event.target && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    // Let focused buttons use their native keyboard click, exactly once.
    if (event.target && event.target.closest && event.target.closest("button, a")
      && (event.code === "Enter" || event.code === "Space")) return;
    if (movementCodes.has(event.code) || ["Space", "Enter", "KeyP", "Escape", "KeyM"].includes(event.code)) event.preventDefault();
    if (movementCodes.has(event.code)) keys.add(event.code);
    if (event.repeat) return;
    if (event.code === "Space") { if (state === "playing") useAbility(); }
    if (event.code === "Enter") primaryAction();
    if (event.code === "KeyP" || event.code === "Escape") pauseGame();
    if (event.code === "KeyM") toggleSound();
  });
  document.addEventListener("keyup", (event) => keys.delete(event.code));
  if (ui.action) ui.action.addEventListener("click", primaryAction);
  if (ui.secondary) ui.secondary.addEventListener("click", () => {
    if (state === "menu") {
      if (rulesVisible) { showScreen("menu"); return; }
      rulesVisible = true;
      setText(ui.copy, "Move: WASD or arrows. Space: “I have a meeting!” stuns nearby reps for 2 seconds; recharges in 7. Coffee boosts your speed. Each badge scan adds 25 emails; 100 ends your run. Collect all 3 stickers, then reach the bottom-right exit. P pauses. M toggles sound.");
      setText(ui.secondary, "Got it");
    } else if (state === "paused") startGame();
    else { resetWorld(); showScreen("menu"); }
  });
  if (ui.pause) ui.pause.addEventListener("click", pauseGame);
  if (ui.sound) ui.sound.addEventListener("click", toggleSound);
  canvas.addEventListener("pointerdown", () => { if (state === "playing") canvas.focus(); });

  const touchButtons = document.querySelectorAll('[data-control], #touch-up, #touch-down, #touch-left, #touch-right, #touch-ability');
  touchButtons.forEach((button) => {
    const action = button.dataset.control || button.id.replace("touch-", "");
    if (!["up", "down", "left", "right", "ability"].includes(action)) return;
    button.style.touchAction = "none";
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch (_) { /* Older embedded browsers. */ }
      if (action === "ability") useAbility();
      else touchPointers.set(event.pointerId, action);
    });
    const release = (event) => touchPointers.delete(event.pointerId);
    button.addEventListener("pointerup", release); button.addEventListener("pointercancel", release); button.addEventListener("lostpointercapture", release);
  });
  function automaticPause() {
    keys.clear(); touchPointers.clear();
    if (state === "playing") {
      pauseGame();
      notify("Paused while you were away. Your inbox is safe.");
    }
  }
  window.addEventListener("blur", automaticPause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) automaticPause(); });
  window.addEventListener("resize", resize);

  function snapshot() {
    return Object.freeze({
      state, timeLeft: round(timeLeft), elapsed: round(elapsed), inbox, score, best,
      collected: collectedCount(), cooldown: round(cooldown), boost: round(boost), soundOn, reducedMotion,
      player: Object.freeze({ x: round(player.x), y: round(player.y), invincible: round(player.invincible) }),
      stickers: Object.freeze(stickers.map((s) => Object.freeze({ id: s.id, x: s.x, y: s.y, collected: s.collected }))),
      reps: Object.freeze(reps.map((r) => Object.freeze({ id: r.id, x: round(r.x), y: round(r.y), mode: r.mode, stunned: round(r.stunned) }))),
      coffees: Object.freeze(coffees.map((c) => Object.freeze({ x: c.x, y: c.y, respawn: round(c.respawn) }))),
      exit: Object.freeze({ ...exit, open: collectedCount() === 3 }),
    });
  }
  const api = { snapshot };
  if (new URLSearchParams(window.location.search).get("test") === "1") {
    api.debug = Object.freeze({
      start(seed = 20261201) { manualStep = true; startGame(Number(seed)); draw(); return snapshot(); },
      step(seconds = 1 / 60, actions = []) {
        manualStep = true;
        const supplied = new Set(actions);
        if (supplied.has("ability")) useAbility();
        const input = { x: Number(supplied.has("right")) - Number(supplied.has("left")), y: Number(supplied.has("down")) - Number(supplied.has("up")) };
        let remaining = clamp(Number(seconds) || 0, 0, 120);
        while (remaining > 0) {
          const dt = Math.min(1 / 60, remaining); remaining -= dt;
          if (!reducedMotion && state !== "paused") worldClock += dt;
          update(dt, input); if (state !== "paused") updateEffects(dt);
        }
        draw(); return snapshot();
      },
      resumeRealtime() { manualStep = false; lastFrame = performance.now(); },
    });
  }
  Object.defineProperty(window, "BadgeEscape", { value: Object.freeze(api), writable: false, configurable: false });
  resetWorld(); showScreen("menu"); resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  requestAnimationFrame(frame);
})();
