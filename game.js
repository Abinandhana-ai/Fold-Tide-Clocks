
"use strict";

/* ==========================================
   FOLD TIDE CLOCKS
   Main Game Engine
========================================== */

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const $ = id => document.getElementById(id);

const W = 900;
const H = 520;

const LEVEL_DURATION = 30;
const MAX_FOLD_ENERGY = 5;

let gameState = "menu";
let currentLevel = 1;

let score = 0;
let deliveries = 0;
let totalDeliveries = 1;

let timer = LEVEL_DURATION;
let lastTime = 0;
let elapsed = 0;

let foldEnergy = MAX_FOLD_ENERGY;
let folded = false;
let tideReversed = false;
let tideWarningShown = false;

let soundEnabled = true;
let audioContext = null;

let keys = {};
let particles = [];
let clouds = [];
let blockers = [];

let mouse = {
    x: 0,
    y: 0,
    down: false,
    folding: false,
    startX: 0,
    startY: 0
};

let player = {};
let parcel = {};
let destination = {};

let animationFrame = null;
let warningTimeout = null;
let messageTimeout = null;

const levels = {
    1: {
        title: "THE FIRST FOLD",
        deliveries: 1,
        timer: 30,
        energy: 5,
        speed: 175,
        blockers: 0
    },

    2: {
        title: "THE REVERSING PASSAGE",
        deliveries: 3,
        timer: 24,
        energy: 4,
        speed: 205,
        blockers: 2
    }
};

/* ==========================================
   SCREEN MANAGEMENT
========================================== */

function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach(screen => {
        screen.classList.remove("active");
    });

    document.querySelectorAll(".overlay-screen").forEach(screen => {
        screen.classList.remove("active");
    });

    if (screenId) {
        $(screenId).classList.add("active");
    }
}

function showOverlay(screenId) {
    $(screenId).classList.add("active");
}

function hideOverlay(screenId) {
    $(screenId).classList.remove("active");
}

/* ==========================================
   AUDIO SYSTEM
========================================== */

function playSound(frequency = 440, duration = 0.12, type = "sine") {
    if (!soundEnabled) return;

    try {
        audioContext ??= new (
            window.AudioContext || window.webkitAudioContext
        )();

        if (audioContext.state === "suspended") {
            audioContext.resume();
        }

        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();

        oscillator.type = type;
        oscillator.frequency.value = frequency;

        gain.gain.setValueAtTime(0.07, audioContext.currentTime);
        gain.gain.exponentialRampToValueAtTime(
            0.001,
            audioContext.currentTime + duration
        );

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start();
        oscillator.stop(audioContext.currentTime + duration);

    } catch (error) {
        console.warn("Audio unavailable:", error);
    }
}

function playSuccessSound() {
    playSound(523, 0.15);
    setTimeout(() => playSound(659, 0.15), 130);
    setTimeout(() => playSound(784, 0.25), 260);
}

function playTideSound() {
    playSound(220, 0.35, "triangle");
    setTimeout(() => playSound(165, 0.4, "triangle"), 180);
}

/* ==========================================
   GAME INITIALIZATION
========================================== */

function startGame(level = 1) {
    currentLevel = level;

    const config = levels[level];

    score = level === 1 ? 0 : score;
    deliveries = 0;
    totalDeliveries = config.deliveries;

    timer = config.timer;
    foldEnergy = config.energy;

    folded = false;
    tideReversed = false;
    tideWarningShown = false;

    elapsed = 0;
    particles = [];
    blockers = [];

    player = {
        x: 165,
        y: 300,
        width: 38,
        height: 38,
        speed: config.speed,
        direction: 1,
        moving: false,
        jumping: false,
        jumpHeight: 0,
        jumpVelocity: 0,
        flyEnergy: 100,
        carrying: false,
        animation: 0,
        invincible: 0
    };

    parcel = {
        x: 300,
        y: 300,
        collected: false
    };

    destination = {
        x: 730,
        y: 300
    };

    createClouds();

    for (let i = 0; i < config.blockers; i++) {
        blockers.push({
            x: 565 + i * 125,
            baseY: 250 + i * 90,
            y: 250 + i * 90,
            radius: 17,
            speed: 1.2 + i * 0.5,
            phase: i * 2
        });
    }

    $("levelTitle").textContent = config.title;
    $("levelNumber").textContent = String(level).padStart(2, "0");

    $("missionText").textContent =
        "Find the parcel and reach the delivery destination.";

    $("deliveryCount").textContent = `0 / ${totalDeliveries}`;
    $("foldEnergy").textContent = foldEnergy;
    $("score").textContent = String(score).padStart(4, "0");

    $("tideWarning").classList.remove("show");
    $("deliveryMessage").classList.remove("show");

    hideOverlay("pauseScreen");
    hideOverlay("winScreen");
    hideOverlay("loseScreen");

    showScreen("gameScreen");

    gameState = "playing";

    lastTime = performance.now();

    playSound(440, 0.2);

    cancelAnimationFrame(animationFrame);
    animationFrame = requestAnimationFrame(gameLoop);
}

function createClouds() {
    clouds = [];

    for (let i = 0; i < 7; i++) {
        clouds.push({
            x: Math.random() * W,
            y: 35 + Math.random() * 130,
            size: 18 + Math.random() * 25,
            speed: 8 + Math.random() * 12
        });
    }
}

/* ==========================================
   GAME LOOP
========================================== */

function gameLoop(timestamp) {
    if (gameState !== "playing") return;

    const delta = Math.min((timestamp - lastTime) / 1000, 0.04);

    lastTime = timestamp;

    update(delta);
    render();

    animationFrame = requestAnimationFrame(gameLoop);
}

/* ==========================================
   UPDATE GAME
========================================== */

function update(delta) {
    elapsed += delta;

    updateTimer(delta);
    updatePlayer(delta);
    updateBlockers();
    updateClouds(delta);
    updateParticles(delta);
    checkCollisions();
    updateHUD();
}

function updateTimer(delta) {
    timer -= delta;

    if (timer <= 0) {
        timer = LEVEL_DURATION;
        reverseTide();
    }

    if (timer <= 5 && !tideWarningShown) {
        tideWarningShown = true;
        showTideWarning();
    }

    if (timer > 5) {
        tideWarningShown = false;
    }
}

function showTideWarning() {
    $("tideWarning").classList.add("show");

    playSound(330, 0.2, "triangle");

    setTimeout(() => {
        if (gameState === "playing") {
            $("tideWarning").classList.remove("show");
        }
    }, 1300);
}

/* ==========================================
   TIDE REVERSAL
========================================== */

function reverseTide() {
    tideReversed = !tideReversed;

    folded = !folded;

    timer = LEVEL_DURATION;

    tideWarningShown = false;

    foldEnergy = Math.min(
        foldEnergy + 1,
        MAX_FOLD_ENERGY
    );

    createParticles(450, 260, "#d4a75d", 30);

    playTideSound();

    $("tideWarning").textContent = tideReversed
        ? "TIDE REVERSED!"
        : "TIDE RETURNED!";

    $("tideWarning").classList.add("show");

    setTimeout(() => {
        $("tideWarning").classList.remove("show");
        $("tideWarning").textContent = "TIDE REVERSING!";
    }, 1700);

    if (player.x > 385 && player.x < 515 && !player.flying) {
        player.x = tideReversed ? 365 : 535;
        player.y = 300;
    }
}

/* ==========================================
   PLAYER MOVEMENT
========================================== */

function updatePlayer(delta) {
    let dx = 0;
    let dy = 0;

    if (keys["arrowleft"] || keys["a"]) dx--;
    if (keys["arrowright"] || keys["d"]) dx++;
    if (keys["arrowup"] || keys["w"]) dy--;
    if (keys["arrowdown"] || keys["s"]) dy++;

    const length = Math.hypot(dx, dy);

    if (length > 0) {
        dx /= length;
        dy /= length;
    }

    player.moving = length > 0;

    const flying = player.flying && player.flyEnergy > 0;

    const speed = player.speed;
    let nextX = player.x + dx * speed * delta;
    let nextY = player.y + dy * speed * delta;

    nextX = Math.max(45, Math.min(W - 45, nextX));
    nextY = Math.max(65, Math.min(H - 45, nextY));

    // Jump physics
if (player.jumping) {
    player.jumpHeight += player.jumpVelocity * delta;
    player.jumpVelocity -= 620 * delta;

    if (player.jumpHeight <= 0) {
        player.jumpHeight = 0;
        player.jumpVelocity = 0;
        player.jumping = false;

        createParticles(
            player.x,
            player.y + 12,
            "#d6ad66",
            5
        );

        playSound(260, 0.08);
    }
}
    if (dx < 0) player.direction = -1;
    if (dx > 0) player.direction = 1;

    if (!player.flying && !isOnPaperBridge(nextX, nextY)) {
        if (nextX > 390 && nextX < 510) {
            nextX = player.x < 450 ? 385 : 515;
        }
    }

    player.x = nextX;
    player.y = nextY;
    if (player.moving && Math.random() < 0.15) {
    createParticles(
        player.x,
        player.y + 18,
        "#c9a77a",
        2
    );
}

    if (player.moving) {
        player.animation += delta * 9;

        if (Math.random() < 0.08 && !player.flying) {
            createParticles(
                player.x,
                player.y + 13,
                "#d5b88c",
                1
            );
        }
    } else {
        player.animation *= 0.9;
    }

    if (player.invincible > 0) {
        player.invincible -= delta;
    }
}

function isOnPaperBridge(x, y) {
    return folded &&
        x > 390 &&
        x < 510 &&
        y > 260 &&
        y < 345;
}

/* ==========================================
   PLAYER FLYING
========================================== */

function toggleFlight() {
    if (gameState !== "playing") return;

    if (player.jumping) return;

    player.jumping = true;
    player.jumpHeight = 1;
    player.jumpVelocity = 310;
    createParticles(
    player.x,
    player.y + 15,
    "#d6ad66",
    7
);

    playSound(660, 0.12, "triangle");
}
/* ==========================================   
   PARCEL AND DELIVERY
========================================== */

function checkCollisions() {
    if (!player.carrying && !parcel.collected) {
        const distance = Math.hypot(
            player.x - parcel.x,
            player.y - parcel.y
        );

        if (distance < 35) {
            collectParcel();
        }
    }

    if (player.carrying) {
        const distance = Math.hypot(
            player.x - destination.x,
            player.y - destination.y
        );

        if (distance < 42) {
            completeDelivery();
        }
    }

    checkBlockerCollisions();
}

function collectParcel() {
    parcel.collected = true;
    player.carrying = true;

    score += 100;

    $("missionText").textContent =
        "Parcel collected! Reach the golden destination.";

    createParticles(player.x, player.y, "#d6ad66", 30);
    createParticles(player.x, player.y, "#e8c878", 15);

    playSuccessSound();

    showMessage("PARCEL COLLECTED!");
    score += 0;
    createParticles(
    player.x,
    player.y - 25,
    "#e8c878",
    10
);
}

function completeDelivery() {
    deliveries++;

    player.carrying = false;

    score += Math.max(100, Math.floor(timer * 10));

    createParticles(
        destination.x,
        destination.y,
        "#d6ad66",
        30
    );

    playSuccessSound();

    $("deliveryCount").textContent =
        `${deliveries} / ${totalDeliveries}`;

    if (deliveries >= totalDeliveries) {
        finishLevel();
        return;
    }

    parcel = {
        x: 125 + Math.random() * 230,
        y: 210 + Math.random() * 170,
        collected: false
    };

    destination = {
        x: 620 + Math.random() * 150,
        y: 210 + Math.random() * 170
    };

    $("missionText").textContent =
        "Great delivery! Find the next parcel.";
    createParticles(
    player.x,
    player.y,
    "#e8c878",
    35
);
    showMessage("DELIVERY COMPLETE!");
    createParticles(
    destination.x,
    destination.y,
    "#e8c878",
    25
);

playSuccessSound();
    player.x = 165;
    player.y = 300;
}

function showMessage(message) {
    $("deliveryMessage").textContent = message;
    $("deliveryMessage").classList.add("show");

    clearTimeout(messageTimeout);

    messageTimeout = setTimeout(() => {
        $("deliveryMessage").classList.remove("show");
    }, 1600);
}

/* ==========================================
   BLOCKERS – LEVEL 2
========================================== */

function updateBlockers() {
    blockers.forEach(blocker => {
        blocker.y =
            blocker.baseY +
            Math.sin(elapsed * blocker.speed + blocker.phase) * 55;
    });
}

function checkBlockerCollisions() {
    if (currentLevel !== 2 || player.jumping) return;

    blockers.forEach(blocker => {
        const distance = Math.hypot(
            player.x - blocker.x,
            player.y - blocker.y
        );

        if (distance < blocker.radius + 15 && player.invincible <= 0) {
            player.invincible = 1;
            player.x = Math.max(55, player.x - 45);

            playSound(160, 0.15, "square");

            createParticles(player.x, player.y, "#bd684d", 12);
        }
    });
}

/* ==========================================
   FOLDING SYSTEM
========================================== */

// Central Fold Button Click
canvas.addEventListener("click", function (event) {
    if (gameState !== "playing") return;

    const pos = getCanvasPosition(event);

    const distance = Math.hypot(
        pos.x - 450,
        pos.y - 200
    );

    if (distance <= 30) {
        foldWorld();
    }
});

function foldWorld() {
    if (gameState !== "playing") return;

    if (foldEnergy <= 0) {
        showMessage("NO FOLD ENERGY!");
        playSound(150, 0.15);
        createParticles(
         W / 2,
         H / 2,
         "#d6ad66",
         12
    );
        return;
    }

    folded = !folded;

    foldEnergy--;

    createParticles(450, 300, "#d6ad66", 25);
    

    playSound(550, 0.2, "triangle");

    $("missionText").textContent = folded
        ? "Bridge created! Cross the folded paper."
        : "Bridge closed! Find another route.";

    updateHUD();
}

function getCanvasPosition(event) {
    const rect = canvas.getBoundingClientRect();

    return {
        x: (event.clientX - rect.left) * (W / rect.width),
        y: (event.clientY - rect.top) * (H / rect.height)
    };
}

canvas.addEventListener("pointerdown", event => {
    if (gameState !== "playing") return;

    const pos = getCanvasPosition(event);

    mouse.down = true;
    mouse.startX = pos.x;
    mouse.startY = pos.y;
    mouse.x = pos.x;
    mouse.y = pos.y;

    mouse.folding =
        pos.x > 385 &&
        pos.x < 515 &&
        pos.y > 150 &&
        pos.y < 255;

    canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", event => {
    const pos = getCanvasPosition(event);

    mouse.x = pos.x;
    mouse.y = pos.y;
});

canvas.addEventListener("pointerup", event => {
    if (!mouse.down) return;

    const pos = getCanvasPosition(event);

    const distance = Math.hypot(
        pos.x - mouse.startX,
        pos.y - mouse.startY
    );

    if (mouse.folding && distance > 25) {
        foldWorld();
    }

    mouse.down = false;
    mouse.folding = false;
});

canvas.addEventListener("pointercancel", () => {
    mouse.down = false;
    mouse.folding = false;
});

/* ==========================================
   CLOUDS
========================================== */

function updateClouds(delta) {
    clouds.forEach(cloud => {
        cloud.x += cloud.speed * delta;

        if (cloud.x > W + 60) {
            cloud.x = -70;
        }
    });
}

/* ==========================================
   PARTICLES
========================================== */

function createParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x,
            y,
            vx: (Math.random() - 0.5) * 160,
            vy: (Math.random() - 0.5) * 160,
            size: 2 + Math.random() * 5,
            life: 0.5 + Math.random() * 0.6,
            maxLife: 1.1,
            color
        });
    }
}

function updateParticles(delta) {
    particles.forEach(p => {
        p.x += p.vx * delta;
        p.y += p.vy * delta;

        p.life -= delta;
        p.vy += 30 * delta;
    });

    particles = particles.filter(p => p.life > 0);
}

/* ==========================================
   RENDER ENGINE
========================================== */

function render() {
    ctx.clearRect(0, 0, W, H);

    drawBackground();
    drawClouds();
    drawOcean();
    drawIslands();
    drawPaperFolds();
    drawDestination();
    drawParcel();
    drawBlockers();
    drawPlayer();
    drawParticles();
    drawFoldInstructions();
}

/* ==========================================
   BACKGROUND
========================================== */

function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);

    if (currentLevel === 1) {
        gradient.addColorStop(0, "#e9e1cc");
        gradient.addColorStop(1, "#d5dfc9");
    } else {
        gradient.addColorStop(0, "#e5d7c6");
        gradient.addColorStop(1, "#cbd7c1");
    }

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    ctx.save();

    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = "#9c8b70";
    ctx.lineWidth = 1;

    for (let x = 0; x < W; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
    }

    for (let y = 0; y < H; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
    }
    // Floating background particles
ctx.save();

for (let i = 0; i < 12; i++) {
    const x = (i * 83 + elapsed * 12) % W;
    const y = (i * 47 + Math.sin(elapsed + i) * 12) % H;

    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#d6ad66";

    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
}

ctx.restore();
}

function drawClouds() {
    clouds.forEach(cloud => {
        ctx.save();
        ctx.fillStyle = "#fffaf0";
        ctx.globalAlpha = 0.55;

        ctx.beginPath();
        ctx.arc(cloud.x, cloud.y, cloud.size, 0, Math.PI * 2);
        ctx.arc(cloud.x + cloud.size, cloud.y - 7, cloud.size * 0.8, 0, Math.PI * 2);
        ctx.arc(cloud.x + cloud.size * 1.7, cloud.y, cloud.size, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    });
}

/* ==========================================
   OCEAN
========================================== */

function drawOcean() {
    ctx.save();

    ctx.fillStyle = tideReversed
        ? "#9fb9ae"
        : "#a9c7b7";

    ctx.globalAlpha = 0.65;

    for (let i = 0; i < 12; i++) {
        const y = 170 + i * 25;
        const offset = Math.sin(elapsed * 1.5 + i) * 12;

        ctx.beginPath();
        ctx.moveTo(0, y + offset);

        for (let x = 0; x <= W; x += 40) {
            ctx.lineTo(
                x,
                y + Math.sin(x * 0.015 + elapsed + i) * 5 + offset
            );
        }

        ctx.strokeStyle = "#f7f2e5";
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    ctx.restore();
}

/* ==========================================
   PAPER ISLANDS
========================================== */

function drawIsland(x, y, width, height, color, rotation = 0) {
    ctx.save();

    ctx.translate(x, y);
    ctx.rotate(rotation);

    ctx.fillStyle = "#b8a58a";

    roundRect(
        -width / 2 + 7,
        -height / 2 + 10,
        width,
        height,
        22
    );

    ctx.fill();

    ctx.fillStyle = color;

    roundRect(
        -width / 2,
        -height / 2,
        width,
        height,
        22
    );

    ctx.fill();

    ctx.strokeStyle = "#ffffff88";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();
}

function drawIslands() {
    if (currentLevel === 1) {
        drawIsland(225, 300, 340, 260, "#8fa184", -0.035);
        drawIsland(675, 300, 340, 260, "#c58a6e", 0.035);
    } else {
        drawIsland(225, 300, 340, 260, "#879b7d", -0.035);
        drawIsland(675, 300, 340, 260, "#c17d64", 0.035);
    }

    drawIsland(225, 300, 320, 240, "#a4b395", -0.035);
    drawIsland(675, 300, 320, 240, "#d49b7c", 0.035);

    drawIslandDetails(225, 300, "#718a6e");
    drawIslandDetails(675, 300, "#b96f54");
}

function drawIslandDetails(x, y, color) {
    ctx.save();

    ctx.fillStyle = color;
    ctx.globalAlpha = 0.55;

    for (let i = 0; i < 9; i++) {
        const px = x - 125 + (i % 3) * 90;
        const py = y - 70 + Math.floor(i / 3) * 65;

        ctx.beginPath();
        ctx.arc(px, py, 3 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
}

/* ==========================================
   PAPER FOLD BRIDGE
========================================== */

function drawPaperFolds() {
    const bridgeColor = folded ? "#d6ad66" : "#e4d7bd";

    ctx.save();

    ctx.shadowColor = "#68523b44";
    ctx.shadowBlur = 12;

    ctx.fillStyle = bridgeColor;

    ctx.beginPath();
    ctx.moveTo(390, 260);
    ctx.lineTo(510, 260);
    ctx.lineTo(510, 345);
    ctx.lineTo(390, 345);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    ctx.save();

    ctx.strokeStyle = folded ? "#fff2c9" : "#a99a82";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);

    ctx.beginPath();
    ctx.moveTo(450, 265);
    ctx.lineTo(450, 340);
    ctx.stroke();

    ctx.setLineDash([]);

    if (folded) {
        ctx.fillStyle = "#fff5d9";
        ctx.font = "bold 13px Arial";
        ctx.textAlign = "center";
        ctx.fillText("FOLDED PATH", 450, 250);
    } else {
        ctx.fillStyle = "#81735f";
        ctx.font = "bold 11px Arial";
        ctx.textAlign = "center";
        ctx.fillText("CLICK TO FOLD", 450, 250);
    }

    ctx.restore();

    drawFoldHandle();
}

function drawFoldHandle() {
    ctx.save();

    const pulse = Math.sin(elapsed * 3) * 3;

    ctx.fillStyle = "#fff8e8";
    ctx.strokeStyle = "#bd805a";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.arc(450, 200, 18 + pulse * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#bd684d";
    ctx.font = "bold 18px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("↕", 450, 200);
    ctx.restore();
}

/* ==========================================
   DESTINATION
========================================== */

function drawDestination() {
    const pulse = 1 + Math.sin(Date.now() * 0.005) * 0.13;

    ctx.save();

    ctx.translate(destination.x, destination.y);
    ctx.scale(pulse, pulse);

    // Outer golden glow
    ctx.shadowColor = "#e8c878";
    ctx.shadowBlur = 25;

    ctx.fillStyle = "rgba(232, 200, 120, 0.18)";
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    // Destination ring
    ctx.shadowBlur = 12;
    ctx.strokeStyle = "#d6ad66";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.stroke();

    // Center
    ctx.fillStyle = "#e8c878";
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    // Destination sparkle effect
for (let i = 0; i < 6; i++) {
    const angle = Date.now() * 0.001 + i * Math.PI / 3;
    const radius = 34;

    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;

    ctx.fillStyle = "#e8c878";
    ctx.globalAlpha = 0.7;

    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
}

    ctx.globalAlpha = 1;
    ctx.restore();
}
/* ==========================================
   PARCEL
========================================== */

function drawParcel() {
    if (parcel.collected) return;

    const floatY = Math.sin(Date.now() * 0.004) * 5;
    const glowPulse = 12 + Math.sin(Date.now() * 0.006) * 6;
    ctx.save();
    ctx.translate(parcel.x, parcel.y + floatY);

    ctx.shadowColor = "#d6ad66";
    ctx.shadowBlur = glowPulse;

    ctx.fillStyle = "#b9824b";
    ctx.fillRect(-11, -10, 22, 20);

    ctx.strokeStyle = "#f2d49b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 10);
    ctx.moveTo(-11, 0);
    ctx.lineTo(11, 0);
    ctx.stroke();

    ctx.restore();
}
/* ==========================================
   MAGICAL PAPER BIRD
========================================== */

function drawPlayer() {
    ctx.save();

    ctx.translate(player.x, player.y);
    const walkBounce = player.moving
    ? Math.sin(Date.now() * 0.015) * 3
    : 0;
    if (player.invincible > 0 && Math.floor(elapsed * 12) % 2 === 0) {
        ctx.globalAlpha = 0.35;
    }

    if (player.direction < 0) {
        ctx.scale(-1, 1);
    }

    const bob = player.moving
        ? Math.sin(player.animation) * 3
        : Math.sin(elapsed * 2) * 2;

    ctx.translate(0, bob - player.jumpHeight + walkBounce);
    // Jump landing shadow effect
    if (player.jumpHeight > 0) {
    ctx.save();
    if (player.moving) {
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#d6ad66";

    ctx.beginPath();
    ctx.ellipse(-18, 8, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
}
    ctx.globalAlpha = Math.max(0.15, 0.4 - player.jumpHeight / 100);
    ctx.fillStyle = "#5b4636";
    ctx.beginPath();
    ctx.ellipse(
        0,
        player.height / 2 + player.jumpHeight,
        17 - player.jumpHeight / 25,
        5,
        0,
        0,
        Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
}

    if (player.flying) {
        ctx.shadowColor = "#d5ad65";
        ctx.shadowBlur = 15;
    }

    // Shadow
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = "#4d483d";
    ctx.beginPath();
    ctx.ellipse(0, 17, 19, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Body
    ctx.fillStyle = "#f9e8c8";
    ctx.strokeStyle = "#bd8061";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(-19, 2);
    ctx.lineTo(-3, -17);
    ctx.lineTo(17, -7);
    ctx.lineTo(19, 5);
    ctx.lineTo(0, 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wing
    const wingMotion = player.flying
        ? Math.sin(elapsed * 16) * 15
        : Math.sin(elapsed * 4) * 4;

    ctx.fillStyle = "#d58a69";

    ctx.beginPath();
    ctx.moveTo(-5, -3);
    ctx.lineTo(-24, -17 - wingMotion);
    ctx.lineTo(-12, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden feather
    ctx.strokeStyle = "#d5ad65";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(-11, -4);
    ctx.lineTo(-20, -12 - wingMotion * 0.5);
    ctx.stroke();

    // Head
    ctx.fillStyle = "#fff0d7";

    ctx.beginPath();
    ctx.arc(12, -13, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Beak
    ctx.fillStyle = "#d58a49";

    ctx.beginPath();
    ctx.moveTo(20, -13);
    ctx.lineTo(29, -9);
    ctx.lineTo(20, -6);
    ctx.closePath();
    ctx.fill();

    // Eye
    ctx.fillStyle = "#51483f";

    ctx.beginPath();
    ctx.arc(15, -15, 2, 0, Math.PI * 2);
    ctx.fill();

    // Tail
    ctx.fillStyle = "#d58a69";

    ctx.beginPath();
    ctx.moveTo(-15, 3);
    ctx.lineTo(-27, -5);
    ctx.lineTo(-22, 9);
    ctx.closePath();
    ctx.fill();

    // Backpack
    if (player.carrying) {
        ctx.fillStyle = "#bd684d";
        ctx.fillRect(-10, -8, 10, 12);

        ctx.strokeStyle = "#f4d6a6";
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.moveTo(-5, -8);
        ctx.lineTo(-5, 4);
        ctx.stroke();
    }

    // Flying sparkles
    if (player.flying) {
        ctx.fillStyle = "#e6bd71";

        for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc(-25 - i * 8, 10 + Math.sin(elapsed * 5 + i) * 5, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    ctx.restore();

    // Energy indicator
    if (player.flying || player.flyEnergy < 100) {
        ctx.fillStyle = "#ffffffaa";
        roundRect(player.x - 20, player.y - 39, 40, 5, 3);
        ctx.fill();

        ctx.fillStyle = "#d5a65d";
        roundRect(
            player.x - 20,
            player.y - 39,
            40 * player.flyEnergy / 100,
            5,
            3
        );
        ctx.fill();
    }
}

/* ==========================================
   MOVING BLOCKERS
========================================== */

function drawBlockers() {
    blockers.forEach(blocker => {
        ctx.save();

        ctx.translate(blocker.x, blocker.y);

        ctx.rotate(Math.sin(elapsed * 2) * 0.15);

        ctx.shadowColor = "#654e3c55";
        ctx.shadowBlur = 8;

        ctx.fillStyle = "#a66a4d";

        roundRect(
            -blocker.radius,
            -blocker.radius,
            blocker.radius * 2,
            blocker.radius * 2,
            5
        );

        ctx.fill();

        ctx.shadowBlur = 0;

        ctx.strokeStyle = "#f4d5a7";
        ctx.lineWidth = 2;

        ctx.beginPath();
        ctx.moveTo(-8, -8);
        ctx.lineTo(8, 8);
        ctx.moveTo(8, -8);
        ctx.lineTo(-8, 8);
        ctx.stroke();

        ctx.restore();
    });
}

/* ==========================================
   PARTICLE RENDERING
========================================== */

function drawParticles() {
    particles.forEach(p => {
        ctx.save();

        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    });
}

/* ==========================================
   FOLD INSTRUCTIONS
========================================== */

function drawFoldInstructions() {
    ctx.save();

    ctx.fillStyle = "#51483f";
    ctx.globalAlpha = 0.75;
    ctx.font = "11px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
        `FOLD ENERGY: ${foldEnergy}  |  CLICK THE CENTRAL HANDLE TO FOLD`,
        450,
        495
    );

    ctx.restore();
}

/* ==========================================
   CANVAS HELPERS
========================================== */

function roundRect(x, y, width, height, radius) {
    ctx.beginPath();

    ctx.roundRect(
        x,
        y,
        width,
        height,
        Math.min(radius, width / 2, height / 2)
    );

    ctx.fill();
}

/* ==========================================
   HUD
========================================== */

function updateHUD() {
    $("tideTimer").textContent = Math.ceil(timer);

    $("timerBar").style.width =
        `${Math.max(0, timer / LEVEL_DURATION * 100)}%`;

    $("deliveryCount").textContent =
        `${deliveries} / ${totalDeliveries}`;

    $("foldEnergy").textContent = foldEnergy;

    $("score").textContent = String(score).padStart(4, "0");
}

/* ==========================================
   WIN AND LOSE
========================================== */

function finishLevel() {
    gameState = "won";

    cancelAnimationFrame(animationFrame);

    createParticles(player.x, player.y, "#d6ad66", 40);

    playSuccessSound();

    $("finalScore").textContent = String(score).padStart(4, "0");

    if (currentLevel === 1) {
        $("winTitle").textContent = "Level 1 Completed!";
        $("winDescription").textContent =
            "You mastered your first fold. A new challenge awaits!";

        $("nextLevelBtn").style.display = "block";
    } else {
        $("winTitle").textContent = "Adventure Completed!";
        $("winDescription").textContent =
            "You conquered the reversing tides and completed every delivery!";

        $("nextLevelBtn").style.display = "none";
    }

    showOverlay("winScreen");
}

function gameOver() {
    if (gameState !== "playing") return;

    gameState = "lost";

    cancelAnimationFrame(animationFrame);

    playSound(130, 0.4, "triangle");

    $("loseDescription").textContent =
        "The tide changed before your delivery was complete. Try another route!";

    showOverlay("loseScreen");
}

/* ==========================================
   KEYBOARD CONTROLS
========================================== */

window.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();

    if (
        ["arrowup", "arrowdown", "arrowleft", "arrowright", " "]
        .includes(key)
    ) {
        event.preventDefault();
    }

    keys[key] = true;

    if (key === " " && !event.repeat) {
        if (gameState === "playing") {
            toggleFlight();
        }
    }

    if (key === "p" && !event.repeat) {
        togglePause();
    }

    if (key === "r" && !event.repeat) {
        if (gameState === "playing" || gameState === "lost") {
            startGame(currentLevel);
        }
    }
});

window.addEventListener("keyup", event => {
    keys[event.key.toLowerCase()] = false;
});

window.addEventListener("blur", () => {
    keys = {};
});

/* ==========================================
   PAUSE SYSTEM
========================================== */

function togglePause() {
    if (gameState === "playing") {
        gameState = "paused";

        cancelAnimationFrame(animationFrame);

        showOverlay("pauseScreen");

        playSound(350, 0.1);

    } else if (gameState === "paused") {
        resumeGame();
    }
}

function resumeGame() {
    hideOverlay("pauseScreen");

    gameState = "playing";

    lastTime = performance.now();

    playSound(500, 0.1);

    animationFrame = requestAnimationFrame(gameLoop);
}

/* ==========================================
   BUTTON EVENTS
========================================== */

$("startBtn").addEventListener("click", () => {
    startGame(1);
});

$("howToBtn").addEventListener("click", () => {
    showScreen("howToScreen");
});

$("backBtn").addEventListener("click", () => {
    showScreen("mainMenu");
});

$("pauseBtn").addEventListener("click", () => {
    togglePause();
});

$("restartBtn").addEventListener("click", () => {
    if (gameState === "playing" || gameState === "paused") {
        startGame(currentLevel);
    }
});

$("resumeBtn").addEventListener("click", resumeGame);

$("pauseRestartBtn").addEventListener("click", () => {
    startGame(currentLevel);
});

$("nextLevelBtn").addEventListener("click", () => {
    startGame(2);
});

$("tryAgainBtn").addEventListener("click", () => {
    startGame(currentLevel);
});

$("winMenuBtn").addEventListener("click", () => {
    gameState = "menu";
    showScreen("mainMenu");
});

$("loseMenuBtn").addEventListener("click", () => {
    gameState = "menu";
    hideOverlay("loseScreen");
    showScreen("mainMenu");
});

$("soundBtn").addEventListener("click", () => {
    soundEnabled = !soundEnabled;

    $("soundBtn").textContent = soundEnabled ? "♫" : "×";

    if (soundEnabled) {
        playSound(550, 0.15);
    }
});

/* ==========================================
   INITIAL MENU
========================================== */

showScreen("mainMenu");

$("soundBtn").textContent = "♫";

console.log("Fold Tide Clocks initialized successfully!");
