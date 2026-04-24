const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// UI Elements
const scoreElement = document.getElementById('score');
const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');
const finalScoreElement = document.getElementById('final-score');

// Game State
let gameState = 'START';
let score = 0;
let highScore = localStorage.getItem('neonRunnerHighScore') || 0;
let level = 1;
let frameCount = 0;
let gameSpeed = 7;
let targetGameSpeed = 7;
let animationId;
let shake = 0;
let flash = 0;
let pulse = 0;
let levelUpTextTimer = 0;
let timeWarp = 1; // 1 = normal, < 1 = slow mo

// Game Objects
let player = null;
let obstacles = [];
let particles = [];
let gridOffset = 0;
let cityscapeOffset = 0;

// Themes
const themes = [
    { name: "NEON CITY", cyan: '#00ffff', magenta: '#ff00ff', purple: '#aa00ff', speed: 7 }, 
    { name: "THE GRID", cyan: '#00ffaa', magenta: '#ff0055', purple: '#5500ff', speed: 9 }, 
    { name: "HYPER DRIVE", cyan: '#ffcc00', magenta: '#ff0055', purple: '#ff5500', speed: 11 }, 
    { name: "THE VOID", cyan: '#ffffff', magenta: '#00ffff', purple: '#222222', speed: 14 }  
];
let currentColors = themes[0];

// --- MUSIC MANAGER ---
class MusicManager {
    constructor() { this.ctx = null; this.nextNoteTime = 0; this.isPlaying = false; this.tempo = 120; this.beat = 0; }
    init() { if (this.ctx) return; this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    playNote(freq, time, duration, volume = 0.05) {
        const osc = this.ctx.createOscillator(); const gain = this.ctx.createGain();
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(freq, time);
        gain.gain.setValueAtTime(volume, time); gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
        osc.connect(gain); gain.connect(this.ctx.destination);
        osc.start(time); osc.stop(time + duration);
    }
    playPerc(time) {
        const osc = this.ctx.createOscillator(); const gain = this.ctx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);
        gain.gain.setValueAtTime(0.15, time); gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        osc.connect(gain); gain.connect(this.ctx.destination);
        osc.start(time); osc.stop(time + 0.1);
    }
    update() {
        if (!this.isPlaying || !this.ctx) return;
        const lookahead = 0.1;
        while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
            const duration = 60 / this.tempo / 2;
            const notes = [65.41, 77.78, 87.31, 98.00];
            const noteIdx = Math.floor(this.beat / 4) % notes.length;
            this.playNote(notes[noteIdx], this.nextNoteTime, duration, 0.03);
            if (this.beat % 4 === 0) this.playPerc(this.nextNoteTime);
            this.nextNoteTime += duration; this.beat++;
        }
    }
    start() { this.init(); if (this.ctx.state === 'suspended') this.ctx.resume(); this.isPlaying = true; this.nextNoteTime = this.ctx.currentTime; }
    stop() { this.isPlaying = false; }
}
const music = new MusicManager();

// --- RESIZE ---
function resize() {
    canvas.width = window.innerWidth; canvas.height = window.innerHeight;
    if (player) player.groundY = canvas.height - 150;
}
window.addEventListener('resize', resize);
resize();

// --- CLASSES ---

class Player {
    constructor() {
        this.width = 40; this.height = 40; this.x = 150;
        this.groundY = canvas.height - 150; this.y = this.groundY;
        this.vy = 0; this.gravity = 0.6; this.jumpPower = -14;
        this.jumpsLeft = 2; this.isGrounded = true;
        this.scaleX = 1; this.scaleY = 1; this.rotation = 0;
    }
    jump() {
        if (this.jumpsLeft > 0) {
            this.vy = this.jumpPower; this.jumpsLeft--; this.isGrounded = false;
            this.scaleX = 0.6; this.scaleY = 1.4;
            createParticles(this.x + this.width / 2, this.y + this.height, 20, currentColors.cyan);
            pulse = 10;
        }
    }
    update() {
        // Time warp affects physics
        this.y += this.vy * timeWarp;
        this.rotation = this.vy * 0.02;
        if (this.y < this.groundY) {
            this.vy += this.gravity * timeWarp;
            this.isGrounded = false;
        } else {
            if (!this.isGrounded) {
                this.isGrounded = true; shake = 5; pulse = 15;
                this.scaleX = 1.4; this.scaleY = 0.6;
                createParticles(this.x + this.width / 2, this.groundY + this.height, 15, currentColors.cyan);
            }
            this.y = this.groundY; this.vy = 0; this.jumpsLeft = 2;
        }
        this.scaleX += (1 - this.scaleX) * 0.2;
        this.scaleY += (1 - this.scaleY) * 0.2;
        if (frameCount % 2 === 0) particles.push(new Particle(this.x, this.y + this.height/2, currentColors.cyan, true));
    }
    draw() {
        ctx.save(); ctx.translate(this.x + this.width / 2, this.y + this.height / 2);
        ctx.rotate(this.rotation); ctx.scale(this.scaleX, this.scaleY);
        ctx.shadowBlur = 30; ctx.shadowColor = currentColors.cyan;
        ctx.fillStyle = currentColors.cyan; ctx.fillRect(-this.width / 2, -this.height / 2, this.width, this.height);
        ctx.fillStyle = '#fff'; ctx.shadowBlur = 0;
        ctx.fillRect(-this.width / 2 + 10, -this.height / 2 + 10, this.width - 20, this.height - 20);
        ctx.restore();
    }
}

class Obstacle {
    constructor(type = 'BLOCK') {
        this.type = type; this.width = type === 'BLOCK' ? Math.random() * 40 + 30 : 50;
        this.height = type === 'BLOCK' ? Math.random() * 60 + 40 : 30;
        this.x = canvas.width + 100;
        this.y = type === 'BLOCK' ? canvas.height - 150 - this.height + 40 : canvas.height - 150 - 100;
        this.color = currentColors.magenta; this.speed = targetGameSpeed + (Math.random() * 2);
        this.nearMissChecked = false;
    }
    update() {
        this.x -= this.speed * timeWarp;
        if (this.type === 'DRONE') this.y += Math.sin(frameCount * 0.1) * 2;

        // "Near Miss" Detection for Juice
        if (!this.nearMissChecked && this.x < player.x + player.width && this.x > player.x) {
            const dist = Math.abs(player.y + player.height - this.y);
            if (dist < 40 && !player.isGrounded) {
                triggerNearMiss();
                this.nearMissChecked = true;
            }
        }
    }
    draw() {
        ctx.save(); ctx.shadowBlur = 20; ctx.shadowColor = this.color;
        ctx.strokeStyle = this.color; ctx.lineWidth = 4;
        ctx.strokeRect(this.x, this.y, this.width, this.height);
        if (this.type === 'DRONE') {
            ctx.fillStyle = 'rgba(255, 0, 85, 0.2)'; ctx.fill();
            ctx.fillStyle = '#fff'; ctx.fillRect(this.x + 10, this.y + 10, 5, 5); ctx.fillRect(this.x + this.width - 15, this.y + 10, 5, 5);
        }
        ctx.restore();
    }
}

class Particle {
    constructor(x, y, color, isTrail = false) {
        this.x = x; this.y = y; this.color = color; this.size = Math.random() * 6 + 2; this.life = 1;
        if (isTrail) { this.vx = -targetGameSpeed * 0.8; this.vy = (Math.random() - 0.5) * 2; this.decay = 0.05; }
        else { this.vx = (Math.random() - 0.5) * 12; this.vy = (Math.random() - 0.5) * 12; this.decay = Math.random() * 0.02 + 0.01; }
    }
    update() { this.x += this.vx * timeWarp; this.y += this.vy * timeWarp; this.life -= this.decay; }
    draw() {
        if (this.life <= 0) return;
        ctx.save(); ctx.globalAlpha = this.life; ctx.shadowBlur = 10; ctx.shadowColor = this.color;
        ctx.fillStyle = this.color; ctx.fillRect(this.x, this.y, this.size, this.size); ctx.restore();
    }
}

// --- RENDERING HELPERS ---

function triggerNearMiss() {
    timeWarp = 0.2; // Dramatic slow-mo
    shake = 10;
    flash = 0.2;
    setTimeout(() => { timeWarp = 1.0; }, 200);
}

function createParticles(x, y, count, color) { for (let i = 0; i < count; i++) particles.push(new Particle(x, y, color)); }

function drawCityscape() {
    cityscapeOffset += targetGameSpeed * 0.1 * timeWarp;
    ctx.save(); ctx.strokeStyle = currentColors.purple; ctx.lineWidth = 1; ctx.globalAlpha = 0.15;
    const count = 10, spacing = 350, groundY = canvas.height - 110;
    for (let i = 0; i < count; i++) {
        let x = ((i * spacing - cityscapeOffset) % (count * spacing));
        if (x < -spacing) x += (count * spacing);
        const h = 200 + (i * 73) % 150;
        ctx.strokeRect(x, groundY - h, 120, h);
    }
    ctx.restore();
}

function drawBackground() {
    ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawCityscape();
    const groundY = canvas.height - 110;
    ctx.save(); ctx.shadowBlur = 40; ctx.shadowColor = currentColors.purple;
    ctx.strokeStyle = currentColors.purple; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(canvas.width, groundY); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.strokeStyle = currentColors.purple; ctx.globalAlpha = 0.2;
    const gridSize = 60; gridOffset = (gridOffset + targetGameSpeed * timeWarp) % gridSize;
    for (let i = -gridSize * 2; i < canvas.width + gridSize * 2; i += gridSize) {
        ctx.beginPath(); ctx.moveTo(canvas.width / 2, groundY); ctx.lineTo(i - gridOffset * 3, canvas.height); ctx.stroke();
    }
    let curY = groundY, gap = 5;
    for (let i = 0; i < 20; i++) {
        ctx.beginPath(); ctx.moveTo(0, curY); ctx.lineTo(canvas.width, curY); ctx.stroke();
        curY += gap; gap *= 1.2; if (curY > canvas.height) break;
    }
    ctx.restore();
}

function drawLevelUp() {
    if (levelUpTextTimer > 0) {
        ctx.save(); ctx.font = 'bold 70px Orbitron'; ctx.fillStyle = currentColors.cyan; ctx.textAlign = 'center';
        ctx.shadowBlur = 30; ctx.shadowColor = currentColors.cyan; ctx.globalAlpha = Math.min(1, levelUpTextTimer / 50);
        ctx.fillText(themes[level-1].name, canvas.width / 2, canvas.height / 2);
        ctx.font = '20px Orbitron'; ctx.fillText("INITIATING NEW SEQUENCE...", canvas.width / 2, canvas.height / 2 + 60);
        ctx.restore(); levelUpTextTimer--;
    }
}

function drawHighscore() {
    ctx.save(); ctx.font = '14px Orbitron'; ctx.fillStyle = 'rgba(0, 255, 255, 0.5)'; ctx.textAlign = 'left';
    ctx.fillText(`HI: ${Math.floor(highScore / 10)}`, 40, 50); ctx.restore();
}

function checkCollision(r1, r2) {
    const m = 8;
    return r1.x + m < r2.x + r2.width - m && r1.x + r1.width - m > r2.x + m && r1.y + m < r2.y + r2.height - m && r1.y + r1.height - m > r2.y + m;
}

function reset() {
    player = new Player(); obstacles = []; particles = []; score = 0; level = 1; frameCount = 0;
    targetGameSpeed = themes[0].speed; currentColors = themes[0]; scoreElement.innerText = '0';
    levelUpTextTimer = 100; timeWarp = 1;
}

function gameOver() {
    gameState = 'GAMEOVER';
    const finalScore = Math.floor(score / 10);
    if (finalScore > highScore / 10) {
        highScore = score;
        localStorage.setItem('neonRunnerHighScore', highScore);
    }
    finalScoreElement.innerText = finalScore;
    gameOverScreen.classList.remove('hidden');
    shake = 30; flash = 1; timeWarp = 1;
    if (player) { createParticles(player.x, player.y, 80, currentColors.cyan); createParticles(player.x, player.y, 80, currentColors.magenta); }
}

function update() {
    if (gameState !== 'PLAYING') return;
    music.update();
    frameCount++; score++;
    if (score % 10 === 0) scoreElement.innerText = Math.floor(score / 10);
    const nL = Math.floor(score / 2000) + 1;
    if (nL !== level && nL <= themes.length) {
        level = nL; currentColors = themes[level - 1]; flash = 0.8; targetGameSpeed = themes[level-1].speed;
        levelUpTextTimer = 120; shake = 15; music.tempo += 5;
    }
    if (player) player.update();
    const sR = Math.max(30, 100 - (level * 15));
    if (frameCount % sR === 0) {
        let t = (level >= 2 && Math.random() > 0.6) ? 'DRONE' : 'BLOCK';
        if (level >= 3 && Math.random() > 0.7) {
            obstacles.push(new Obstacle('BLOCK'));
            setTimeout(() => { if (gameState === 'PLAYING') obstacles.push(new Obstacle(t)); }, 300 / timeWarp);
        } else obstacles.push(new Obstacle(t));
    }
    for (let i = obstacles.length - 1; i >= 0; i--) {
        obstacles[i].update();
        if (player && checkCollision(player, obstacles[i])) gameOver();
        if (obstacles[i].x < -200) obstacles.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) { particles[i].update(); if (particles[i].life <= 0) particles.splice(i, 1); }
    if (shake > 0) shake *= 0.9; if (flash > 0) flash *= 0.95; if (pulse > 0) pulse *= 0.85;
}

function draw() {
    try {
        ctx.save();
        if (shake > 0.1) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        if (player && gameState === 'PLAYING') {
            const tilt = player.vy * 0.002;
            ctx.translate(canvas.width / 2, canvas.height / 2); ctx.rotate(tilt); ctx.translate(-canvas.width / 2, -canvas.height / 2);
        }
        drawBackground();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < particles.length; i++) particles[i].draw();
        for (let i = 0; i < obstacles.length; i++) obstacles[i].draw();
        if (player && (gameState === 'PLAYING' || gameState === 'START')) player.draw();
        ctx.globalCompositeOperation = 'source-over';
        drawLevelUp();
        drawHighscore();
        if (flash > 0.01) { ctx.fillStyle = `rgba(255, 255, 255, ${flash * 0.4})`; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        if (pulse > 0.1) {
            const grad = ctx.createRadialGradient(canvas.width/2, canvas.height/2, 0, canvas.width/2, canvas.height/2, canvas.width);
            grad.addColorStop(0, 'transparent'); grad.addColorStop(1, `rgba(0, 255, 255, ${pulse * 0.03})`);
            ctx.fillStyle = grad; ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.restore();
    } catch (e) { console.error(e); }
}

function loop() { update(); draw(); animationId = requestAnimationFrame(loop); }

function jumpAction(e) {
    if (e.type === 'keydown' && e.code !== 'Space') return;
    if (gameState === 'PLAYING' && player) player.jump();
    if (e.code === 'Space') e.preventDefault();
}

window.addEventListener('keydown', jumpAction); window.addEventListener('touchstart', jumpAction); window.addEventListener('mousedown', jumpAction);

startBtn.addEventListener('click', (e) => {
    e.stopPropagation(); gameState = 'PLAYING'; startScreen.classList.add('hidden');
    music.start(); reset();
});

restartBtn.addEventListener('click', (e) => {
    e.stopPropagation(); gameState = 'PLAYING'; gameOverScreen.classList.add('hidden');
    music.start(); reset();
});

reset(); loop();
