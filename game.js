const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestScoreEl = document.getElementById("bestScore");
const playerNameInput = document.getElementById("playerName");
const pauseBtn = document.getElementById("pauseBtn");
const backBtn = document.getElementById("back") || document.getElementById("backBtn");

ctx.imageSmoothingEnabled = false;

const LEADERBOARD_URL = "https://eb-kazakos-run-default-rtdb.europe-west1.firebasedatabase.app/scores.json";

const GROUND_HEIGHT = 40;
const GROUND_Y = canvas.height - GROUND_HEIGHT;

const ROACH_FRAMES = 5;
const ROACH_FRAME_W = 48;
const ROACH_FRAME_H = 48;
const ROACH_SCALE = 2;
const ENTITY_FRAME_SIZE = 48;
const ENTITY_SCALE = 2;
const BTN_SIZE = 112;

const START_SPEED = 5.2;
const MAX_BASE_SPEED = 14.0;

function loadSprite(src) {
  const img = new Image();
  img.loaded = false;
  img.onload = () => {
    img.loaded = true;
  };
  img.src = src;
  return img;
}

const sprites = {
  menuLogo: loadSprite("assets/menu-logo.png"),
  bg: loadSprite("assets/bg.png"),
  roachRun: loadSprite("assets/roach-run.png"),
  roachDuck: loadSprite("assets/roach-duck.png"),
  fence: loadSprite("assets/fence.png"),
  griffin: loadSprite("assets/griffin.png"),
  apple: loadSprite("assets/apple.png"),
  gameOver: loadSprite("assets/game-over.png"),
  btnStart: loadSprite("assets/start.png"),
  btnRestart: loadSprite("assets/restart.png"),
  btnLeaderboard: loadSprite("assets/leaderboard.png"),
  btnBack: loadSprite("assets/back.png")
};
async function enterLandscapeFullscreen() {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      await el.requestFullscreen().catch(() => {});
    } else if (!document.webkitFullscreenElement && el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
    if (screen.orientation && typeof screen.orientation.lock === "function") {
      await screen.orientation.lock("landscape").catch(() => {});
    }
  } catch (err) {
    // Ignored when browser blocks automatic or non-gesture lock
  }
}

// Attempt on launch and guarantee on first user tap/key anywhere on the page
window.addEventListener("load", () => {
  enterLandscapeFullscreen();
});

window.addEventListener(
  "pointerdown",
  () => {
    enterLandscapeFullscreen();
  },
  { once: true, passive: true }
);

window.addEventListener(
  "keydown",
  () => {
    enterLandscapeFullscreen();
  },
  { once: true }
);

// Background music
const bgm = new Audio("assets/bgm.mp3");
bgm.loop = true;
bgm.preload = "auto";
bgm.volume = 0.45;

function startMusic() {
  if (bgm.paused) {
    bgm.play().catch(() => {});
  }
}

// Custom Sound FX files (place your audio files in assets/)
const sfx = {
  jump: new Audio("assets/sfx-jump.mp3"),
  apple: new Audio("assets/sfx-apple.mp3"),
  hit: new Audio("assets/sfx-hit.mp3")
};

Object.values(sfx).forEach((clip) => {
  clip.preload = "auto";
  clip.volume = 0.7;
});

function playSfx(type) {
  const clip = sfx[type];
  if (!clip) return;
  try {
    clip.currentTime = 0;
    clip.play().catch(() => {});
  } catch (err) {
    // Ignore if audio file isn't added yet or blocked
  }
}

async function enterLandscapeFullscreen() {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      await el.requestFullscreen().catch(() => {});
    } else if (!document.webkitFullscreenElement && el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
    if (screen.orientation && typeof screen.orientation.lock === "function") {
      await screen.orientation.lock("landscape").catch(() => {});
    }
  } catch (err) {
    // Ignore if browser blocks orientation lock
  }
}

// Game states: "menu" | "playing" | "paused" | "gameover"
let gameState = "menu";
let showLeaderboard = false;
let leaderboardEntries = [];
let leaderboardStatus = "";

let baseSpeed = START_SPEED;
let gameSpeed = START_SPEED;
let score = 0;
let bestScore = Number(localStorage.getItem("eb_kazakos_best") || "0") || 0;
let scoreAccumulator = 0;
let animTicks = 0;
let spawnCooldown = 70;
let bgScrollX = 0;
let lastTimestamp = 0;

if (bestScoreEl) {
  bestScoreEl.textContent = String(bestScore);
}

const keys = {
  duck: false
};

// Larger 64x64 canvas buttons; Back sits centered when paused
const uiButtons = {
  start: { x: canvas.width / 2 - 148, y: 174, width: BTN_SIZE, height: BTN_SIZE, label: "START" },
  leaderboard: { x: canvas.width / 2 + 36, y: 174, width: BTN_SIZE, height: BTN_SIZE, label: "TOP" },
  closeLeaderboard: { x: canvas.width / 2 - BTN_SIZE / 2, y: 184, width: BTN_SIZE, height: BTN_SIZE, label: "BACK" },
  resume: { x: canvas.width / 2 - BTN_SIZE / 2, y: canvas.height / 2 - BTN_SIZE / 2 + 16, width: BTN_SIZE, height: BTN_SIZE, label: "BACK" }
};

function syncPauseControls() {
  if (pauseBtn) {
    pauseBtn.classList.toggle("hidden", gameState !== "playing");
  }
  if (backBtn) {
    backBtn.classList.toggle("hidden", gameState !== "paused");
  }
}

function pauseGame() {
  if (gameState === "playing") {
    gameState = "paused";
    keys.duck = false;
    bgm.volume = 0.15;
    syncPauseControls();
  }
}

function resumeGame() {
  if (gameState === "paused") {
    lastTimestamp = performance.now();
    gameState = "playing";
    bgm.volume = 0.45;
    startMusic();
    syncPauseControls();
  }
}

if (pauseBtn) {
  pauseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    pauseGame();
  });
}

if (backBtn) {
  backBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    resumeGame();
  });
}

function updateBestScore(currentScore) {
  if (currentScore > bestScore) {
    bestScore = currentScore;
    localStorage.setItem("eb_kazakos_best", String(bestScore));
    if (bestScoreEl) {
      bestScoreEl.textContent = String(bestScore);
    }
  }
}

function getPlayerName() {
  const raw = playerNameInput ? playerNameInput.value.trim() : "";
  return (raw || "ROACH").slice(0, 14).toUpperCase();
}

async function fetchLeaderboard() {
  leaderboardStatus = "Loading scores...";
  try {
    if (!LEADERBOARD_URL) {
      const local = JSON.parse(localStorage.getItem("eb_kazakos_scores") || "[]");
      leaderboardEntries = local.sort((a, b) => b.score - a.score).slice(0, 8);
      leaderboardStatus = leaderboardEntries.length ? "" : "No scores yet (local mode)";
      return;
    }

    const res = await fetch(LEADERBOARD_URL);
    const data = await res.json();

    if (!res.ok) {
      leaderboardStatus = `Error ${res.status}: Check Rules`;
      return;
    }

    const list = data && typeof data === "object" ? Object.values(data) : [];
    leaderboardEntries = list
      .filter((item) => item && typeof item.score === "number")
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
    leaderboardStatus = leaderboardEntries.length ? "" : "No scores yet!";
  } catch (err) {
    leaderboardStatus = "Could not load leaderboard";
  }
}

async function submitScore(finalScore) {
  if (finalScore <= 0) return;
  const entry = {
    name: getPlayerName(),
    score: finalScore,
    createdAt: Date.now()
  };

  try {
    if (!LEADERBOARD_URL) {
      const local = JSON.parse(localStorage.getItem("eb_kazakos_scores") || "[]");
      local.push(entry);
      local.sort((a, b) => b.score - a.score);
      localStorage.setItem("eb_kazakos_scores", JSON.stringify(local.slice(0, 20)));
      await fetchLeaderboard();
      return;
    }

    const res = await fetch(LEADERBOARD_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry)
    });
    if (res.ok) {
      await fetchLeaderboard();
    }
  } catch (err) {
    // Keep offline play smooth if network drops
  }
}

const roach = {
  x: 70,
  width: ROACH_FRAME_W * ROACH_SCALE,
  height: ROACH_FRAME_H * ROACH_SCALE,
  y: GROUND_Y - ROACH_FRAME_H * ROACH_SCALE,
  vy: 0,
  jumpForce: -13.0,
  gravity: 0.68,
  grounded: true,

  getHitbox() {
    const isDucking = keys.duck && this.grounded;
    if (isDucking) {
      return {
        x: this.x + 18,
        y: this.y + 46,
        width: this.width - 36,
        height: this.height - 52
      };
    }
    return {
      x: this.x + 22,
      y: this.y + 18,
      width: this.width - 44,
      height: this.height - 24
    };
  },

  jump() {
    if (this.grounded && gameState === "playing") {
      keys.duck = false;
      this.vy = this.jumpForce;
      this.grounded = false;
      playSfx("jump");
    }
  },

  update(dt) {
    if (!this.grounded) {
      this.y += this.vy * dt;
      this.vy += this.gravity * dt;

      if (this.y + this.height >= GROUND_Y) {
        this.y = GROUND_Y - this.height;
        this.vy = 0;
        this.grounded = true;
      }
    }
  },

  draw() {
    const frameIndex = Math.floor(animTicks);

    if (keys.duck && this.grounded) {
      if (sprites.roachDuck.loaded && sprites.roachDuck.naturalWidth > 0) {
        const duckFrames = Math.max(1, Math.floor(sprites.roachDuck.naturalWidth / ROACH_FRAME_W));
        const frameW = sprites.roachDuck.naturalWidth / duckFrames;
        const frameH = sprites.roachDuck.naturalHeight;
        const duckFrame =
          Math.floor(frameIndex / Math.max(3, Math.round(35 / gameSpeed))) % duckFrames;

        ctx.drawImage(
          sprites.roachDuck,
          duckFrame * frameW,
          0,
          frameW,
          frameH,
          this.x,
          this.y,
          this.width,
          this.height
        );
        return;
      }

      ctx.fillStyle = "#b5651d";
      ctx.fillRect(this.x, this.y, this.width, this.height);
      return;
    }

    if (sprites.roachRun.loaded && sprites.roachRun.naturalWidth > 0) {
      const frameW = sprites.roachRun.naturalWidth / ROACH_FRAMES;
      const frameH = sprites.roachRun.naturalHeight;
      const runFrame = this.grounded
        ? Math.floor(frameIndex / Math.max(3, Math.round(35 / gameSpeed))) % ROACH_FRAMES
        : 0;

      ctx.drawImage(
        sprites.roachRun,
        runFrame * frameW,
        0,
        frameW,
        frameH,
        this.x,
        this.y,
        this.width,
        this.height
      );
      return;
    }

    ctx.fillStyle = "#8b4513";
    ctx.fillRect(this.x, this.y, this.width, this.height);
  }
};

let entities = [];
let popups = [];

function createEntity() {
  const size = ENTITY_FRAME_SIZE * ENTITY_SCALE;
  const roll = Math.random();

  if (roll < 0.45) {
    const x = canvas.width + 10;
    const y = GROUND_Y - size;
    return {
      type: "fence",
      x,
      y,
      width: size,
      height: size,
      hitbox: {
        x: x + 32,
        y: GROUND_Y - 38,
        width: size - 64,
        height: 38
      },
      frameW: ENTITY_FRAME_SIZE,
      color: "#ff3b5c"
    };
  }
  if (roll < 0.78) {
    // Higher flight path so sliding under or jumping over feels natural
    const x = canvas.width + 10;
    const baseY = GROUND_Y - 148;
    const bobAmp = 10;
    const bobSpeed = 0.055;
    const bobPhase = Math.random() * Math.PI * 2;
    const y = baseY + Math.sin(animTicks * bobSpeed + bobPhase) * bobAmp;
    return {
      type: "griffin",
      x,
      y,
      baseY,
      bobAmp,
      bobSpeed,
      bobPhase,
      width: size,
      height: size,
      hitbox: {
        x: x + 22,
        y: y + 28,
        width: size - 44,
        height: size - 54
      },
      frameW: ENTITY_FRAME_SIZE,
      color: "#a855f7"
    };
  }
  const x = canvas.width + 10;
  const y = GROUND_Y - (Math.random() < 0.5 ? 110 : 165);
  return {
    type: "apple",
    x,
    y,
    width: size,
    height: size,
    hitbox: {
      x: x + 20,
      y: y + 20,
      width: size - 40,
      height: size - 40
    },
    frameW: ENTITY_FRAME_SIZE,
    color: "#22c55e"
  };
}

function drawEntity(ent) {
  const img = sprites[ent.type];
  if (img && img.loaded && img.naturalWidth > 0) {
    const totalFrames = Math.max(1, Math.floor(img.naturalWidth / ent.frameW));
    const frameW = img.naturalWidth / totalFrames;
    const frameH = img.naturalHeight;
    const ticksPerFrame =
      ent.type === "griffin"
        ? Math.max(3, Math.round(28 / gameSpeed))
        : 7;
    const animFrame = Math.floor(animTicks / ticksPerFrame) % totalFrames;

    ctx.drawImage(
      img,
      animFrame * frameW,
      0,
      frameW,
      frameH,
      ent.x,
      ent.y,
      ent.width,
      ent.height
    );
    return;
  }

  ctx.fillStyle = ent.color;
  ctx.fillRect(ent.x, ent.y, ent.width, ent.height);
}

function boxesOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function startGame() {
  enterLandscapeFullscreen();
  entities = [];
  popups = [];
  baseSpeed = START_SPEED;
  gameSpeed = START_SPEED;
  score = 0;
  scoreAccumulator = 0;
  animTicks = 0;
  spawnCooldown = 70;
  bgScrollX = 0;
  lastTimestamp = performance.now();
  showLeaderboard = false;
  gameState = "playing";
  keys.duck = false;
  roach.width = ROACH_FRAME_W * ROACH_SCALE;
  roach.height = ROACH_FRAME_H * ROACH_SCALE;
  roach.y = GROUND_Y - roach.height;
  roach.vy = 0;
  roach.grounded = true;
  bgm.volume = 0.45;
  startMusic();
  syncPauseControls();
  scoreEl.textContent = "0";
}

function pointInRect(px, py, rect) {
  return (
    px >= rect.x &&
    px <= rect.x + rect.width &&
    py >= rect.y &&
    py <= rect.y + rect.height
  );
}

function getCanvasCoords(clientX, clientY) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (clientX - bounds.left) * (canvas.width / bounds.width),
    y: (clientY - bounds.top) * (canvas.height / bounds.height)
  };
}

function handleCanvasTap(cx, cy) {
  if (showLeaderboard) {
    if (pointInRect(cx, cy, uiButtons.closeLeaderboard)) {
      showLeaderboard = false;
    }
    return;
  }

  if (gameState === "paused") {
    if (pointInRect(cx, cy, uiButtons.resume)) {
      resumeGame();
    }
    return;
  }

  if (gameState === "menu" || gameState === "gameover") {
    if (pointInRect(cx, cy, uiButtons.start)) {
      startGame();
    } else if (pointInRect(cx, cy, uiButtons.leaderboard)) {
      showLeaderboard = true;
      fetchLeaderboard();
    }
  }
}

let ignoreNextClick = false;

canvas.addEventListener("click", (e) => {
  if (ignoreNextClick) {
    ignoreNextClick = false;
    return;
  }
  const { x, y } = getCanvasCoords(e.clientX, e.clientY);
  handleCanvasTap(x, y);
});

// Mobile touch: tap anywhere to jump; slide finger down to duck
let touchStartY = 0;
let touchMovedDown = false;

canvas.addEventListener(
  "touchstart",
  (e) => {
    if (!e.touches.length) return;
    const touch = e.touches[0];
    const { x, y } = getCanvasCoords(touch.clientX, touch.clientY);

    if (gameState !== "playing" || showLeaderboard) {
      e.preventDefault();
      ignoreNextClick = true;
      handleCanvasTap(x, y);
      return;
    }

    e.preventDefault();
    ignoreNextClick = true;
    enterLandscapeFullscreen();
    startMusic();
    touchStartY = touch.clientY;
    touchMovedDown = false;
  },
  { passive: false }
);

canvas.addEventListener(
  "touchmove",
  (e) => {
    if (gameState !== "playing" || !e.touches.length) return;
    e.preventDefault();
    const deltaY = e.touches[0].clientY - touchStartY;
    if (deltaY > 18) {
      touchMovedDown = true;
      keys.duck = true;
    }
  },
  { passive: false }
);

canvas.addEventListener(
  "touchend",
  (e) => {
    if (gameState !== "playing") return;
    e.preventDefault();
    if (!touchMovedDown) {
      roach.jump();
    }
    keys.duck = false;
    touchMovedDown = false;
  },
  { passive: false }
);

window.addEventListener("keydown", (e) => {
  if (document.activeElement === playerNameInput) {
    if (e.code === "Enter") {
      playerNameInput.blur();
      if (gameState === "menu") startGame();
    }
    return;
  }

  if (e.code === "Escape" || e.code === "KeyP") {
    if (gameState === "playing") {
      e.preventDefault();
      pauseGame();
    } else if (gameState === "paused") {
      e.preventDefault();
      resumeGame();
    }
    return;
  }

  if (e.code === "KeyL" && (gameState === "menu" || gameState === "gameover")) {
    e.preventDefault();
    showLeaderboard = !showLeaderboard;
    if (showLeaderboard) fetchLeaderboard();
    return;
  }

  if (gameState === "menu") {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (!showLeaderboard) startGame();
    }
    return;
  }

  if (gameState === "paused") {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      resumeGame();
    }
    return;
  }

  if (gameState === "gameover") {
    if (e.code === "KeyR" || e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (!showLeaderboard) startGame();
    }
    return;
  }

  if (e.code === "Space" || e.code === "ArrowUp") {
    e.preventDefault();
    enterLandscapeFullscreen();
    startMusic();
    roach.jump();
  } else if (e.code === "ArrowDown") {
    e.preventDefault();
    enterLandscapeFullscreen();
    startMusic();
    keys.duck = true;
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowDown") {
    keys.duck = false;
  }
});

function drawBackground(shouldScroll, dt) {
  if (sprites.bg.loaded && sprites.bg.naturalWidth > 0) {
    if (shouldScroll) {
      bgScrollX -= gameSpeed * 0.25 * dt;
      if (bgScrollX <= -canvas.width) {
        bgScrollX += canvas.width;
      }
    }
    ctx.drawImage(sprites.bg, bgScrollX, 0, canvas.width, canvas.height);
    ctx.drawImage(sprites.bg, bgScrollX + canvas.width, 0, canvas.width, canvas.height);
    return;
  }

  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, canvas.width, GROUND_Y);
}

function drawGround() {
  ctx.fillStyle = "#141115";
  ctx.fillRect(0, GROUND_Y, canvas.width, GROUND_HEIGHT);
  ctx.fillStyle = "#202521";
  ctx.fillRect(0, GROUND_Y, canvas.width, 3);
}

function drawPopups() {
  for (const p of popups) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = "#fcee0a";
    ctx.font = "bold 16px Courier New";
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }
}

function drawSpriteButton(rect, spriteImg, fallbackFill = "#fcee0a", fallbackTextColor = "#141115") {
  if (spriteImg && spriteImg.loaded && spriteImg.naturalWidth > 0) {
    ctx.drawImage(spriteImg, rect.x, rect.y, rect.width, rect.height);
    return;
  }

  ctx.fillStyle = fallbackFill;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

  ctx.fillStyle = fallbackTextColor;
  ctx.font = "bold 12px Courier New";
  ctx.textAlign = "center";
  ctx.fillText(rect.label, rect.x + rect.width / 2, rect.y + rect.height / 2 + 4);
  ctx.textAlign = "left";
}

function drawLeaderboardModal() {
  ctx.fillStyle = "rgba(10, 10, 14, 0.92)";
  ctx.fillRect(150, 20, 500, 265);
  ctx.strokeStyle = "#fcee0a";
  ctx.lineWidth = 2;
  ctx.strokeRect(150, 20, 500, 265);

  ctx.fillStyle = "#fcee0a";
  ctx.font = "bold 20px Courier New";
  ctx.textAlign = "center";
  ctx.fillText("TOP RUNNERS", canvas.width / 2, 48);

  if (leaderboardStatus) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "14px Courier New";
    ctx.fillText(leaderboardStatus, canvas.width / 2, 130);
  } else {
    ctx.font = "14px Courier New";
    leaderboardEntries.forEach((entry, index) => {
      const rowY = 78 + index * 20;
      ctx.fillStyle = index === 0 ? "#fcee0a" : "#ffffff";
      ctx.textAlign = "left";
      ctx.fillText(`#${index + 1}  ${entry.name}`, 210, rowY);
      ctx.textAlign = "right";
      ctx.fillText(String(entry.score), 590, rowY);
    });
  }

  drawSpriteButton(uiButtons.closeLeaderboard, sprites.btnBack, "#202521", "#ffffff");
  ctx.textAlign = "left";
}

function drawPauseOverlay() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.68)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#fcee0a";
  ctx.font = "bold 28px Courier New";
  ctx.textAlign = "center";
  ctx.fillText("PAUSED", canvas.width / 2, 86);

  drawSpriteButton(uiButtons.resume, sprites.btnBack, "#fcee0a", "#141115");
  ctx.textAlign = "left";
}

function drawStartMenu() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (sprites.menuLogo.loaded && sprites.menuLogo.naturalWidth > 0) {
    const maxW = 460;
    const maxH = 140;
    const scale = Math.min(
      maxW / sprites.menuLogo.naturalWidth,
      maxH / sprites.menuLogo.naturalHeight,
      1
    );
    const drawW = sprites.menuLogo.naturalWidth * scale;
    const drawH = sprites.menuLogo.naturalHeight * scale;
    ctx.drawImage(
      sprites.menuLogo,
      (canvas.width - drawW) / 2,
      24 + (maxH - drawH) / 2,
      drawW,
      drawH
    );
  } else {
    ctx.fillStyle = "#fcee0a";
    ctx.font = "bold 32px Courier New";
    ctx.textAlign = "center";
    ctx.fillText("EB KAZAKOS RUN", canvas.width / 2, 105);
  }

  drawSpriteButton(uiButtons.start, sprites.btnStart, "#fcee0a", "#141115");
  drawSpriteButton(uiButtons.leaderboard, sprites.btnLeaderboard, "#202521", "#ffffff");

  ctx.fillStyle = "#d1d5db";
  ctx.font = "12px Courier New";
  ctx.textAlign = "center";
  ctx.fillText("PC: SPACE Jump / DOWN Duck   |   Mobile: Tap Jump / Slide Down Duck", canvas.width / 2, 276);
  ctx.textAlign = "left";
}

function drawGameOver() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (sprites.gameOver.loaded && sprites.gameOver.naturalWidth > 0) {
    const maxW = canvas.width * 0.58;
    const maxH = 120;
    const scale = Math.min(
      maxW / sprites.gameOver.naturalWidth,
      maxH / sprites.gameOver.naturalHeight,
      1
    );
    const drawW = sprites.gameOver.naturalWidth * scale;
    const drawH = sprites.gameOver.naturalHeight * scale;
    const drawX = (canvas.width - drawW) / 2;
    const drawY = 18 + (maxH - drawH) / 2;

    ctx.drawImage(sprites.gameOver, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = "#fcee0a";
    ctx.font = "bold 28px Courier New";
    ctx.textAlign = "center";
    ctx.fillText("GAME OVER", canvas.width / 2, 85);
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "15px Courier New";
  ctx.textAlign = "center";
  ctx.fillText(`${getPlayerName()} — Score: ${score}  (Best: ${bestScore})`, canvas.width / 2, 166);

  drawSpriteButton(uiButtons.start, sprites.btnRestart, "#fcee0a", "#141115");
  drawSpriteButton(uiButtons.leaderboard, sprites.btnLeaderboard, "#202521", "#ffffff");
  ctx.textAlign = "left";
}

function loop(timestamp = performance.now()) {
  if (!lastTimestamp) {
    lastTimestamp = timestamp;
  }
  const rawDt = (timestamp - lastTimestamp) / (1000 / 60);
  const dt = Number.isFinite(rawDt) ? Math.min(2.0, Math.max(0.5, rawDt)) : 1.0;
  lastTimestamp = timestamp;

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackground(gameState === "playing", dt);
  drawGround();

  if (gameState === "menu") {
    animTicks += dt;
    roach.draw();
    drawStartMenu();
    if (showLeaderboard) drawLeaderboardModal();
    requestAnimationFrame(loop);
    return;
  }

  if (gameState === "paused") {
    roach.draw();
    for (const ent of entities) {
      drawEntity(ent);
    }
    drawPopups();
    drawPauseOverlay();
    requestAnimationFrame(loop);
    return;
  }

  if (gameState === "gameover") {
    roach.draw();
    for (const ent of entities) {
      drawEntity(ent);
    }
    drawPopups();
    drawGameOver();
    if (showLeaderboard) drawLeaderboardModal();
    requestAnimationFrame(loop);
    return;
  }

  animTicks += dt;
  scoreAccumulator += dt;
  while (scoreAccumulator >= 6) {
    score += 1;
    scoreAccumulator -= 6;
  }
  updateBestScore(score);

  baseSpeed = Math.min(MAX_BASE_SPEED, baseSpeed + 0.0014 * dt);
  const waveOffset = Math.sin(animTicks * 0.008) * 0.65;
  gameSpeed = Math.max(START_SPEED, baseSpeed + waveOffset);

  spawnCooldown -= dt;
  if (spawnCooldown <= 0) {
    entities.push(createEntity());
    const minGap = Math.max(48, Math.floor(380 / gameSpeed));
    spawnCooldown = minGap + Math.floor(Math.random() * 34);
  }

  roach.update(dt);
  roach.draw();

  const roachBox = roach.getHitbox();

  for (let i = entities.length - 1; i >= 0; i--) {
    const ent = entities[i];
    const moveX = gameSpeed * dt;
    ent.x -= moveX;
    ent.hitbox.x -= moveX;

    if (ent.type === "griffin") {
      ent.y = ent.baseY + Math.sin(animTicks * ent.bobSpeed + ent.bobPhase) * ent.bobAmp;
      ent.hitbox.y = ent.y + 28;
    }

    drawEntity(ent);

    if (boxesOverlap(roachBox, ent.hitbox)) {
      if (ent.type === "apple") {
        score += 25;
        updateBestScore(score);
        playSfx("apple");
        popups.push({
          text: "+25",
          x: ent.x + 24,
          y: ent.y + 16,
          alpha: 1.0
        });
        entities.splice(i, 1);
        continue;
      }
      playSfx("hit");
      gameState = "gameover";
      bgm.volume = 0.2;
      syncPauseControls();
      submitScore(score);
    }

    if (ent.x + ent.width < 0) {
      entities.splice(i, 1);
    }
  }

  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.y -= 0.9 * dt;
    p.alpha -= 0.025 * dt;
    if (p.alpha <= 0) {
      popups.splice(i, 1);
    }
  }
  drawPopups();

  scoreEl.textContent = String(score);
  requestAnimationFrame(loop);
}

syncPauseControls();
fetchLeaderboard();
requestAnimationFrame(loop);