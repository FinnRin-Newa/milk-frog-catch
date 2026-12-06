// 奶蛙接奶瓶 · Milk Frog Catch
// 纯前端小游戏：接奶瓶得分，躲过期牛奶和炸弹
(function () {
  'use strict';

  var W = 480, H = 720;
  var GROUND_H = 64;
  var BEST_KEY = 'milkFrogBest';

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var hud = document.getElementById('hud');
  var scoreEl = document.getElementById('score');
  var bestEl = document.getElementById('best');
  var livesEl = document.getElementById('lives');
  var comboEl = document.getElementById('combo');
  var startScreen = document.getElementById('startScreen');
  var pauseScreen = document.getElementById('pauseScreen');
  var overScreen = document.getElementById('overScreen');
  var startBestEl = document.getElementById('startBest');
  var finalScoreEl = document.getElementById('finalScore');
  var finalBestEl = document.getElementById('finalBest');
  var caughtCountEl = document.getElementById('caughtCount');
  var newRecordEl = document.getElementById('newRecord');
  var shareTip = document.getElementById('shareTip');

  // ---------- 状态 ----------
  var state = 'start'; // start | playing | paused | over
  var score = 0;
  var best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  var lives = 3;
  var combo = 0;
  var caught = 0;
  var elapsed = 0;
  var spawnTimer = 0;
  var shake = 0;
  var flash = 0;
  var isNewBest = false;

  var items = [];      // 掉落物
  var particles = [];  // 粒子（接住水花 / 彩带）
  var floaters = [];   // 飘字（+10）
  var clouds = [];
  for (var i = 0; i < 5; i++) {
    clouds.push({ x: Math.random() * W, y: 30 + Math.random() * 160, s: 0.6 + Math.random() * 0.9, v: 8 + Math.random() * 14 });
  }

  // ---------- 奶蛙 ----------
  var frogImg = new Image();
  var frogReady = false;
  frogImg.onload = function () { frogReady = true; };
  frogImg.src = 'assets/frog.png';

  var frog = {
    x: W / 2, y: H - GROUND_H - 78,
    w: 104, h: 176,
    targetX: W / 2,
    speed: 560,
    squash: 0, // 接住时的挤压动画 0..1
    tilt: 0
  };

  // ---------- 音效（WebAudio 合成，无音频文件） ----------
  var audioCtx = null;
  var muted = false;
  function ac() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function beep(freq, t0, dur, type, vol) {
    if (muted) return;
    var c = ac();
    if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, c.currentTime + t0);
    g.gain.setValueAtTime(0.0001, c.currentTime + t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.18, c.currentTime + t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(c.currentTime + t0);
    o.stop(c.currentTime + t0 + dur + 0.05);
  }
  var sfx = {
    catch: function () { beep(660, 0, 0.12, 'sine', 0.2); beep(880, 0.07, 0.16, 'sine', 0.2); },
    golden: function () { beep(523, 0, 0.1, 'triangle', 0.2); beep(659, 0.08, 0.1, 'triangle', 0.2); beep(784, 0.16, 0.14, 'triangle', 0.2); beep(1047, 0.24, 0.2, 'triangle', 0.22); },
    bad: function () { beep(160, 0, 0.25, 'sawtooth', 0.16); beep(110, 0.1, 0.3, 'sawtooth', 0.16); },
    over: function () { beep(392, 0, 0.18, 'triangle', 0.2); beep(330, 0.18, 0.18, 'triangle', 0.2); beep(262, 0.36, 0.3, 'triangle', 0.2); },
    fanfare: function () { var n = [523, 659, 784, 1047, 784, 1047]; for (var i = 0; i < n.length; i++) beep(n[i], i * 0.11, 0.16, 'triangle', 0.2); }
  };

  // ---------- 难度 ----------
  function difficulty() {
    var t = elapsed;
    return {
      fallSpeed: Math.min(150 + t * 7, 430),       // px/s
      spawnInterval: Math.max(880 - t * 22, 360),  // ms
      badChance: Math.min(0.16 + t * 0.004, 0.32)  // 坏东西概率
    };
  }

  function spawnItem() {
    var d = difficulty();
    var r = Math.random();
    var type;
    if (r < d.badChance * 0.55) type = 'bomb';
    else if (r < d.badChance) type = 'spoiled';
    else if (r < d.badChance + 0.07) type = 'golden';
    else type = 'milk';
    var size = type === 'bomb' ? 34 : 40;
    items.push({
      type: type,
      x: 30 + Math.random() * (W - 60),
      y: -50,
      vy: d.fallSpeed * (0.85 + Math.random() * 0.35),
      vx: (Math.random() - 0.5) * 40,
      size: size,
      rot: (Math.random() - 0.5) * 0.5,
      rotV: (Math.random() - 0.5) * 1.2,
      wobble: Math.random() * Math.PI * 2
    });
  }

  // ---------- 粒子 / 飘字 ----------
  function splash(x, y, color, n) {
    for (var i = 0; i < (n || 12); i++) {
      var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 180;
      particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + Math.random() * 0.3, max: 0.8, size: 3 + Math.random() * 5, color: color });
    }
  }
  function confetti() {
    var colors = ['#ff5252', '#ffb300', '#69f0ae', '#40c4ff', '#e040fb', '#ffee58'];
    for (var i = 0; i < 120; i++) {
      particles.push({ x: Math.random() * W, y: -20 - Math.random() * 120, vx: (Math.random() - 0.5) * 120, vy: 90 + Math.random() * 160, life: 2.5 + Math.random(), max: 3.5, size: 5 + Math.random() * 6, color: colors[i % colors.length], confetti: true, rot: Math.random() * Math.PI, rotV: (Math.random() - 0.5) * 10 });
    }
  }
  function floater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color, life: 0.9 });
  }

  // ---------- 游戏流程 ----------
  function reset() {
    score = 0; lives = 3; combo = 0; caught = 0;
    elapsed = 0; spawnTimer = 0; shake = 0; flash = 0;
    isNewBest = false;
    items = []; particles = []; floaters = [];
    frog.x = W / 2; frog.targetX = W / 2; frog.squash = 0;
    updateHUD();
  }
  function startGame() {
    ac(); // 用户手势内创建音频上下文
    reset();
    state = 'playing';
    startScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    overScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    shareTip.classList.add('hidden');
  }
  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    pauseScreen.classList.remove('hidden');
  }
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    pauseScreen.classList.add('hidden');
  }
  function gameOver() {
    state = 'over';
    sfx.over();
    if (score > best) {
      best = score;
      localStorage.setItem(BEST_KEY, String(best));
      isNewBest = true;
      sfx.fanfare();
      confetti();
    }
    finalScoreEl.textContent = score;
    finalBestEl.textContent = best;
    caughtCountEl.textContent = caught;
    newRecordEl.classList.toggle('hidden', !isNewBest);
    overScreen.classList.remove('hidden');
    updateHUD();
  }

  function updateHUD() {
    scoreEl.textContent = score;
    bestEl.textContent = best;
    livesEl.textContent = '❤️'.repeat(Math.max(lives, 0)) + '🤍'.repeat(Math.max(3 - lives, 0));
    var mult = multiplier();
    if (combo >= 2 && state === 'playing') {
      comboEl.classList.remove('hidden');
      comboEl.textContent = '连击 ' + combo + ' · x' + mult + ' 🔥';
    } else {
      comboEl.classList.add('hidden');
    }
  }
  function multiplier() {
    return Math.min(1 + Math.floor(combo / 5), 5);
  }

  // ---------- 碰撞与计分 ----------
  function frogZone() {
    return { x1: frog.x - frog.w * 0.42, x2: frog.x + frog.w * 0.42, y1: frog.y - 30, y2: frog.y + frog.h * 0.5 };
  }
  function onCatch(it) {
    var mult = multiplier();
    var base = it.type === 'golden' ? 30 : 10;
    var pts = base * mult;
    score += pts;
    caught++;
    combo++;
    frog.squash = 1;
    splash(it.x, it.y, it.type === 'golden' ? '#ffd54f' : '#ffffff', it.type === 'golden' ? 20 : 12);
    floater(it.x, it.y - 10, '+' + pts, it.type === 'golden' ? '#ff8f00' : '#2e7d32');
    if (it.type === 'golden') sfx.golden(); else sfx.catch();
    if (score > best) { best = score; localStorage.setItem(BEST_KEY, String(best)); }
    updateHUD();
  }
  function onBad(it) {
    lives--;
    combo = 0;
    shake = 14;
    flash = 0.35;
    splash(it.x, it.y, '#ef5350', 16);
    sfx.bad();
    updateHUD();
    if (lives <= 0) gameOver();
  }

  // ---------- 更新 ----------
  var keys = {};
  var lastTime = 0;

  function update(dt) {
    if (state === 'playing') {
      elapsed += dt;
      var d = difficulty();

      // 奶蛙移动：键盘
      var move = 0;
      if (keys['arrowleft'] || keys['a']) move -= 1;
      if (keys['arrowright'] || keys['d']) move += 1;
      if (move !== 0) {
        frog.x += move * frog.speed * dt;
        frog.targetX = frog.x;
        frog.tilt = move * 0.08;
      } else {
        // 平滑跟随目标点（鼠标 / 触摸）
        var dx = frog.targetX - frog.x;
        frog.x += dx * Math.min(1, dt * 14);
        frog.tilt = Math.max(-0.1, Math.min(0.1, dx * 0.001));
      }
      frog.x = Math.max(frog.w / 2 - 10, Math.min(W - frog.w / 2 + 10, frog.x));
      if (frog.squash > 0) frog.squash = Math.max(0, frog.squash - dt * 4);

      // 生成掉落物
      spawnTimer += dt * 1000;
      if (spawnTimer >= d.spawnInterval) {
        spawnTimer = 0;
        spawnItem();
        if (elapsed > 20 && Math.random() < 0.3) spawnItem(); // 后期偶尔双发
      }

      // 掉落物
      var zone = frogZone();
      for (var i = items.length - 1; i >= 0; i--) {
        var it = items[i];
        it.y += it.vy * dt;
        it.x += it.vx * dt + Math.sin(elapsed * 3 + it.wobble) * 12 * dt;
        it.rot += it.rotV * dt;
        // 接住判定
        if (it.y > zone.y1 && it.y < zone.y2 && it.x > zone.x1 && it.x < zone.x2) {
          if (it.type === 'milk' || it.type === 'golden') onCatch(it);
          else onBad(it);
          items.splice(i, 1);
          continue;
        }
        // 漏掉
        if (it.y > H - GROUND_H + 20) {
          if (it.type === 'milk' || it.type === 'golden') {
            combo = 0;
            updateHUD();
          }
          items.splice(i, 1);
        }
      }
    }

    // 粒子
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(p, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.confetti ? 30 * dt : 320 * dt;
      if (pt.confetti) pt.rot += pt.rotV * dt;
    }
    // 飘字
    for (var f = floaters.length - 1; f >= 0; f--) {
      floaters[f].life -= dt;
      floaters[f].y -= 55 * dt;
      if (floaters[f].life <= 0) floaters.splice(f, 1);
    }
    // 云
    for (var c = 0; c < clouds.length; c++) {
      clouds[c].x += clouds[c].v * dt;
      if (clouds[c].x > W + 90) clouds[c].x = -90;
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 40);
    if (flash > 0) flash = Math.max(0, flash - dt * 1.5);
  }

  // ---------- 绘制 ----------
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#aee6ff');
    g.addColorStop(0.55, '#cdeffd');
    g.addColorStop(1, '#fff3c4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 太阳
    ctx.fillStyle = '#fff176';
    ctx.beginPath(); ctx.arc(416, 66, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,241,118,.35)';
    ctx.beginPath(); ctx.arc(416, 66, 48, 0, Math.PI * 2); ctx.fill();
    // 云
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (var i = 0; i < clouds.length; i++) {
      var cl = clouds[i];
      ctx.beginPath();
      ctx.arc(cl.x, cl.y, 26 * cl.s, 0, Math.PI * 2);
      ctx.arc(cl.x + 24 * cl.s, cl.y + 4 * cl.s, 20 * cl.s, 0, Math.PI * 2);
      ctx.arc(cl.x - 24 * cl.s, cl.y + 6 * cl.s, 18 * cl.s, 0, Math.PI * 2);
      ctx.fill();
    }
    // 草地
    ctx.fillStyle = '#aed581';
    ctx.fillRect(0, H - GROUND_H, W, GROUND_H);
    ctx.fillStyle = '#9ccc65';
    for (var x = 0; x < W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, H - GROUND_H);
      ctx.lineTo(x + 8, H - GROUND_H - 12);
      ctx.lineTo(x + 16, H - GROUND_H);
      ctx.fill();
    }
    // 地面小花
    ctx.fillStyle = '#fff';
    var flowers = [[60, H - 26], [180, H - 40], [330, H - 22], [430, H - 44]];
    for (var f = 0; f < flowers.length; f++) {
      ctx.beginPath(); ctx.arc(flowers[f][0], flowers[f][1], 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffca28';
      ctx.beginPath(); ctx.arc(flowers[f][0], flowers[f][1], 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
    }
  }

  function drawFrog() {
    var sq = frog.squash;
    var w = frog.w * (1 + sq * 0.14);
    var h = frog.h * (1 - sq * 0.12);
    var x = frog.x - w / 2;
    var y = frog.y + (frog.h - h);
    ctx.save();
    ctx.translate(frog.x, frog.y + frog.h / 2);
    ctx.rotate(frog.tilt);
    ctx.translate(-frog.x, -(frog.y + frog.h / 2));
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,.14)';
    ctx.beginPath();
    ctx.ellipse(frog.x, H - GROUND_H + 10, 46, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    if (frogReady) {
      ctx.drawImage(frogImg, x, y, w, h);
    } else {
      // 图片未加载时的备用画法
      ctx.fillStyle = '#ffca28';
      ctx.beginPath(); ctx.ellipse(frog.x, frog.y + 60, 52, 78, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff8e1';
      ctx.beginPath(); ctx.ellipse(frog.x, frog.y + 78, 36, 48, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#66bb6a';
      ctx.beginPath(); ctx.arc(frog.x - 18, frog.y + 6, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(frog.x + 18, frog.y + 6, 9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawMilk(it, golden) {
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    var s = it.size;
    // 瓶身
    ctx.fillStyle = golden ? '#ffe082' : '#ffffff';
    roundRect(-s * 0.32, -s * 0.42, s * 0.64, s * 0.84, 8);
    ctx.fill();
    ctx.strokeStyle = golden ? '#ff8f00' : '#90caf9';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // 瓶盖
    ctx.fillStyle = golden ? '#ff8f00' : '#42a5f5';
    roundRect(-s * 0.2, -s * 0.58, s * 0.4, s * 0.2, 4);
    ctx.fill();
    // 瓶颈
    ctx.fillStyle = golden ? '#ffe082' : '#ffffff';
    ctx.fillRect(-s * 0.2, -s * 0.44, s * 0.4, s * 0.1);
    // 标签
    ctx.fillStyle = golden ? '#ffb300' : '#64b5f6';
    ctx.fillRect(-s * 0.32, -s * 0.05, s * 0.64, s * 0.3);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.round(s * 0.22) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(golden ? '金' : '奶', 0, s * 0.1);
    if (golden) {
      ctx.fillStyle = '#fff59d';
      ctx.beginPath(); ctx.arc(-s * 0.3, -s * 0.4, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.34, -s * 0.2, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawSpoiled(it) {
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    var s = it.size;
    // 纸盒
    ctx.fillStyle = '#aed581';
    ctx.beginPath();
    ctx.moveTo(-s * 0.32, s * 0.42);
    ctx.lineTo(-s * 0.36, -s * 0.2);
    ctx.lineTo(s * 0.36, -s * 0.2);
    ctx.lineTo(s * 0.32, s * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7cb342';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // 盒顶
    ctx.fillStyle = '#9ccc65';
    ctx.beginPath();
    ctx.moveTo(-s * 0.36, -s * 0.2);
    ctx.lineTo(0, -s * 0.52);
    ctx.lineTo(s * 0.36, -s * 0.2);
    ctx.closePath();
    ctx.fill();
    // 叉号
    ctx.strokeStyle = '#33691e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, -s * 0.02); ctx.lineTo(s * 0.16, s * 0.3);
    ctx.moveTo(s * 0.16, -s * 0.02); ctx.lineTo(-s * 0.16, s * 0.3);
    ctx.stroke();
    // 臭气
    ctx.strokeStyle = 'rgba(120,144,60,.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, -s * 0.6); ctx.quadraticCurveTo(-s * 0.42, -s * 0.72, -s * 0.3, -s * 0.84);
    ctx.moveTo(s * 0.3, -s * 0.6); ctx.quadraticCurveTo(s * 0.42, -s * 0.72, s * 0.3, -s * 0.84);
    ctx.stroke();
    ctx.restore();
  }

  function drawBomb(it) {
    ctx.save();
    ctx.translate(it.x, it.y);
    var s = it.size;
    // 引线
    ctx.strokeStyle = '#8d6e63';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.2, -s * 0.62, s * 0.08, -s * 0.72);
    ctx.stroke();
    // 火花
    ctx.fillStyle = '#ffea00';
    ctx.beginPath(); ctx.arc(s * 0.08, -s * 0.72, 4 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
    // 弹体
    ctx.fillStyle = '#37474f';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.arc(-s * 0.14, -s * 0.16, s * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawItems() {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.type === 'milk') drawMilk(it, false);
      else if (it.type === 'golden') drawMilk(it, true);
      else if (it.type === 'spoiled') drawSpoiled(it);
      else drawBomb(it);
    }
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      if (p.confetti) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFloaters() {
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < floaters.length; i++) {
      var f = floaters[i];
      ctx.globalAlpha = Math.max(0, f.life / 0.9);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#fff';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    drawBackground();
    if (state !== 'start') {
      drawItems();
      drawFrog();
      drawParticles();
      drawFloaters();
    } else {
      // 开始界面也画一只待机奶蛙
      drawFrog();
      drawParticles();
    }
    ctx.restore();
    if (flash > 0) {
      ctx.fillStyle = 'rgba(244,67,54,' + (flash * 0.55) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function loop(t) {
    var dt = Math.min((t - lastTime) / 1000 || 0, 0.05);
    lastTime = t;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // ---------- 输入 ----------
  function canvasX(clientX) {
    var r = canvas.getBoundingClientRect();
    return (clientX - r.left) * (W / r.width);
  }
  canvas.addEventListener('pointermove', function (e) {
    frog.targetX = canvasX(e.clientX);
  });
  canvas.addEventListener('pointerdown', function (e) {
    ac();
    frog.targetX = canvasX(e.clientX);
  });

  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
    keys[k] = true;
    if (k === 'p' || k === 'escape') {
      if (state === 'playing') pauseGame();
      else if (state === 'paused') resumeGame();
    }
    if (k === 'enter' && (state === 'start' || state === 'over')) startGame();
    if (k === 'm') toggleMute();
  });
  window.addEventListener('keyup', function (e) {
    keys[e.key.toLowerCase()] = false;
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') pauseGame();
  });

  // ---------- 按钮 ----------
  function toggleMute() {
    muted = !muted;
    document.getElementById('muteBtn').textContent = muted ? '🔇' : '🔊';
  }
  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('resumeBtn').addEventListener('click', resumeGame);
  document.getElementById('restartBtn').addEventListener('click', startGame);
  document.getElementById('restartBtnPause').addEventListener('click', startGame);
  document.getElementById('pauseBtn').addEventListener('click', function () {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  });
  document.getElementById('muteBtn').addEventListener('click', toggleMute);
  document.getElementById('shareBtn').addEventListener('click', function () {
    var text = '🐸 我在奶蛙接奶瓶里得了 ' + score + ' 分（最高 ' + best + ' 分），你也来试试！' + location.href;
    function done() {
      shareTip.classList.remove('hidden');
      setTimeout(function () { shareTip.classList.add('hidden'); }, 2200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, done);
    } else {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done();
    }
  });

  // ---------- 启动 ----------
  startBestEl.textContent = best;
  bestEl.textContent = best;
  updateHUD();
  requestAnimationFrame(loop);

  // 调试接口（不影响游戏，仅供自动化测试）
  window.__milkFrogTest = {
    get state() { return state; },
    get score() { return score; },
    get lives() { return lives; },
    get combo() { return combo; },
    get best() { return best; },
    get items() { return items; },
    get frog() { return frog; },
    start: startGame,
    spawn: spawnItem,
    pause: pauseGame,
    resume: resumeGame
  };
})();
