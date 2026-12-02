const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const playerNameInput = document.getElementById("playerName");

ctx.imageSmoothingEnabled = false;

// Replace with your Firebase Realtime Database URL + "/scores.json"
// Example: "https://eb-kazakos-run-default-rtdb.firebaseio.com/scores.json"
const LEADERBOARD_URL = "https://eb-kazakos-run-default-rtdb.europe-west1.firebasedatabase.app/scores.json";

const GROUND_HEIGHT = 40;
const GROUND_Y = canvas.height - GROUND_HEIGHT;

const ROACH_FRAMES = 5;
const ROACH_FRAME_W = 48;
const ROACH_FRAME_H = 48;
const ROACH_SCALE = 2;
const ENTITY_FRAME_SIZE = 48;
const ENTITY_SCALE = 2;

const START_SPEED = 3.5;
const MAX_BASE_SPEED = 11.5;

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
  gameOver: loadSprite("assets/game-over.png")
};

const bgm = new Audio("assets/bgm.mp3");
bgm.loop = true;
bgm.volume = 0.45;

function startMusic() {
  if (bgm.paused) {
    bgm.play().catch(() => {});
  }
}

// Game states: "menu" | "playing" | "gameover"
let gameState = "menu";
let showLeaderboard = false;
let leaderboardEntries = [];
let leaderboardStatus = "";

let baseSpeed = START_SPEED;
let gameSpeed = START_SPEED;
let score = 0;
let frameCount = 0;
let spawnCooldown = 85;
let bgScrollX = 0;

const keys = {
  duck: false
};

// Clickable UI rectangles on the canvas
const uiButtons = {
  start: { x: canvas.width / 2 - 155, y: 205, width: 140, height: 38 },
  leaderboard: { x: canvas.width / 2 + 15, y: 205, width: 165, height: 38 },
  closeLeaderboard: { x: canvas.width / 2 - 70, y: 244, width: 140, height: 32 }
};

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
    const list = data ? Object.values(data) : [];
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

    await fetch(LEADERBOARD_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry)
    });
    await fetchLeaderboard();
  } catch (err) {
    // Fail silently so offline play never breaks Game Over
  }
}

const roach = {
  x: 70,
  width: ROACH_FRAME_W * ROACH_SCALE,
  height: ROACH_FRAME_H * ROACH_SCALE,
  y: GROUND_Y - ROACH_FRAME_H * ROACH_SCALE,
  vy: 0,
  jumpForce: -12.5,
  gravity: 0.62,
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
    }
  },

  update() {
    if (!this.grounded) {
      this.y += this.vy;
      this.vy += this.gravity;

      if (this.y + this.height >= GROUND_Y) {
        this.y = GROUND_Y - this.height;
        this.vy = 0;
        this.grounded = true;
      }
    }
  },

  draw() {
    if (keys.duck && this.grounded) {
      if (sprites.roachDuck.loaded && sprites.roachDuck.naturalWidth > 0) {
        const duckFrames = Math.max(1, Math.floor(sprites.roachDuck.naturalWidth / ROACH_FRAME_W));
        const frameW = sprites.roachDuck.naturalWidth / duckFrames;
        const frameH = sprites.roachDuck.naturalHeight;
        const duckFrame =
          Math.floor(frameCount / Math.max(4, Math.round(45 / gameSpeed))) % duckFrames;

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
        ? Math.floor(frameCount / Math.max(4, Math.round(45 / gameSpeed))) % ROACH_FRAMES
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
    const x = canvas.width + 10;
    const y = GROUND_Y - 118;
    return {
      type: "griffin",
      x,
      y,
      width: size,
      height: size,
      hitbox: {
        x: x + 20,
        y: y + 26,
        width: size - 40,
        height: size - 52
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
        ? Math.max(4, Math.round(35 / gameSpeed))
        : 8;
    const animFrame = Math.floor(frameCount / ticksPerFrame) % totalFrames;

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
  entities = [];
  baseSpeed = START_SPEED;
  gameSpeed = START_SPEED;
  score = 0;
  frameCount = 0;
  spawnCooldown = 85;
  bgScrollX = 0;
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

canvas.addEventListener("click", (e) => {
  const bounds = canvas.getBoundingClientRect();
  const scaleX = canvas.width / bounds.width;
  const scaleY = canvas.height / bounds.height;
  const clickX = (e.clientX - bounds.left) * scaleX;
  const clickY = (e.clientY - bounds.top) * scaleY;

  if (showLeaderboard) {
    if (pointInRect(clickX, clickY, uiButtons.closeLeaderboard)) {
      showLeaderboard = false;
    }
    return;
  }

  if (gameState === "menu") {
    if (pointInRect(clickX, clickY, uiButtons.start)) {
      startGame();
    } else if (pointInRect(clickX, clickY, uiButtons.leaderboard)) {
      showLeaderboard = true;
      fetchLeaderboard();
    }
  } else if (gameState === "gameover") {
    if (pointInRect(clickX, clickY, uiButtons.leaderboard)) {
      showLeaderboard = true;
      fetchLeaderboard();
    } else if (pointInRect(clickX, clickY, uiButtons.start)) {
      startGame();
    }
  }
});

window.addEventListener("keydown", (e) => {
  // Don't hijack keys while typing in the player name box
  if (document.activeElement === playerNameInput) {
    if (e.code === "Enter") {
      playerNameInput.blur();
      if (gameState === "menu") startGame();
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

  if (gameState === "gameover") {
    if (e.code === "KeyR" || e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (!showLeaderboard) startGame();
    }
    return;
  }

  if (e.code === "Space" || e.code === "ArrowUp") {
    e.preventDefault();
    startMusic();
    roach.jump();
  } else if (e.code === "ArrowDown") {
    e.preventDefault();
    startMusic();
    keys.duck = true;
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowDown") {
    keys.duck = false;
  }
});

function drawBackground(shouldScroll) {
  if (sprites.bg.loaded && sprites.bg.naturalWidth > 0) {
    if (shouldScroll) {
      bgScrollX -= gameSpeed * 0.25;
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

function drawButton(rect, label, fill = "#fcee0a", textColor = "#141115") {
  ctx.fillStyle = fill;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

  ctx.fillStyle = textColor;
  ctx.font = "bold 15px Courier New";
  ctx.textAlign = "center";
  ctx.fillText(label, rect.x + rect.width / 2, rect.y + 24);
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

  drawButton(uiButtons.closeLeaderboard, "CLOSE", "#202521", "#ffffff");
  ctx.textAlign = "left";
}

function drawStartMenu() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (sprites.menuLogo.loaded && sprites.menuLogo.naturalWidth > 0) {
    const maxW = 460;
    const maxH = 145;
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
      28 + (maxH - drawH) / 2,
      drawW,
      drawH
    );
  } else {
    ctx.fillStyle = "#fcee0a";
    ctx.font = "bold 32px Courier New";
    ctx.textAlign = "center";
    ctx.fillText("EB KAZAKOS RUN", canvas.width / 2, 105);

    ctx.fillStyle = "#ffffff";
    ctx.font = "14px Courier New";
    ctx.fillText("SPACE / UP to Jump  |  DOWN to Duck", canvas.width / 2, 145);
  }

  drawButton(uiButtons.start, "START", "#fcee0a", "#141115");
  drawButton(uiButtons.leaderboard, "LEADERBOARD", "#202521", "#ffffff");

  ctx.fillStyle = "#d1d5db";
  ctx.font = "12px Courier New";
  ctx.textAlign = "center";
  ctx.fillText(`Playing as: ${getPlayerName()}  (Press SPACE or click START)`, canvas.width / 2, 268);
  ctx.textAlign = "left";
}

function drawGameOver() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (sprites.gameOver.loaded && sprites.gameOver.naturalWidth > 0) {
    const maxW = canvas.width * 0.58;
    const maxH = 135;
    const scale = Math.min(
      maxW / sprites.gameOver.naturalWidth,
      maxH / sprites.gameOver.naturalHeight,
      1
    );
    const drawW = sprites.gameOver.naturalWidth * scale;
    const drawH = sprites.gameOver.naturalHeight * scale;
    const drawX = (canvas.width - drawW) / 2;
    const drawY = 24 + (maxH - drawH) / 2;

    ctx.drawImage(sprites.gameOver, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = "#fcee0a";
    ctx.font = "bold 28px Courier New";
    ctx.textAlign = "center";
    ctx.fillText("GAME OVER", canvas.width / 2, 95);
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "15px Courier New";
  ctx.textAlign = "center";
  ctx.fillText(`${getPlayerName()} — Final Score: ${score}`, canvas.width / 2, 182);

  drawButton(uiButtons.start, "RESTART (R)", "#fcee0a", "#141115");
  drawButton(uiButtons.leaderboard, "LEADERBOARD", "#202521", "#ffffff");
  ctx.textAlign = "left";
}

function loop() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackground(gameState === "playing");
  drawGround();

  if (gameState === "menu") {
    frameCount++;
    roach.draw();
    drawStartMenu();
    if (showLeaderboard) drawLeaderboardModal();
    requestAnimationFrame(loop);
    return;
  }

  if (gameState === "gameover") {
    roach.draw();
    for (const ent of entities) {
      drawEntity(ent);
    }
    drawGameOver();
    if (showLeaderboard) drawLeaderboardModal();
    requestAnimationFrame(loop);
    return;
  }

  frameCount++;
  if (frameCount % 6 === 0) {
    score += 1;
  }

  baseSpeed = Math.min(MAX_BASE_SPEED, baseSpeed + 0.00035);
  const waveOffset = Math.sin(frameCount * 0.006) * 0.45 - 0.15;
  gameSpeed = Math.max(START_SPEED, baseSpeed + waveOffset);

  spawnCooldown--;
  if (spawnCooldown <= 0) {
    entities.push(createEntity());
    const minGap = Math.max(65, Math.floor(450 / gameSpeed));
    spawnCooldown = minGap + Math.floor(Math.random() * 40);
  }

  roach.update();
  roach.draw();

  const roachBox = roach.getHitbox();

  for (let i = entities.length - 1; i >= 0; i--) {
    const ent = entities[i];
    ent.x -= gameSpeed;
    ent.hitbox.x -= gameSpeed;

    drawEntity(ent);

    if (boxesOverlap(roachBox, ent.hitbox)) {
      if (ent.type === "apple") {
        score += 25;
        entities.splice(i, 1);
        continue;
      }
      gameState = "gameover";
      bgm.volume = 0.2;
      submitScore(score);
    }

    if (ent.x + ent.width < 0) {
      entities.splice(i, 1);
    }
  }

  scoreEl.textContent = String(score);
  requestAnimationFrame(loop);
}

fetchLeaderboard();
requestAnimationFrame(loop);