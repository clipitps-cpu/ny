/**
 * Atmospheric Starfield, Bokeh, Fireworks & Golden Confetti Engine
 * High-DPI Canvas 2D with warm champagne-gold & rose midnight palette.
 */
(function () {
  const ambientCanvas = document.getElementById("ambientCanvas");
  const fxCanvas = document.getElementById("fxCanvas");
  if (!ambientCanvas || !fxCanvas) return;

  const aCtx = ambientCanvas.getContext("2d");
  const fCtx = fxCanvas.getContext("2d");
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = 0;
  let height = 0;
  let dpr = 1;

  // Ambient stars & bokeh orbs
  const stars = [];
  const bokehOrbs = [];

  // FX particles
  const rockets = [];
  const sparks = [];
  const confetti = [];
  const hearts = [];
  let fxRunning = false;
  let fxRafId = 0;
  let ambientRafId = 0;

  const PALETTE = [
    "#f7e2b2", // bright champagne
    "#e8c682", // warm gold
    "#f0a35e", // candlelight amber
    "#d8969e", // soft rose gold
    "#fff4dc", // ivory starlight
    "#c9a45c", // burnished gold
  ];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    ambientCanvas.width = Math.floor(width * dpr);
    ambientCanvas.height = Math.floor(height * dpr);
    ambientCanvas.style.width = `${width}px`;
    ambientCanvas.style.height = `${height}px`;
    aCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    fxCanvas.width = Math.floor(width * dpr);
    fxCanvas.height = Math.floor(height * dpr);
    fxCanvas.style.width = `${width}px`;
    fxCanvas.style.height = `${height}px`;
    fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    seedAmbient();
  }

  function seedAmbient() {
    stars.length = 0;
    bokehOrbs.length = 0;

    const starCount = Math.min(Math.floor((width * height) / 9500), 130);
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.45 + 0.35,
        alpha: Math.random() * 0.65 + 0.15,
        twinkleSpeed: Math.random() * 0.018 + 0.004,
        phase: Math.random() * Math.PI * 2,
        warm: Math.random() < 0.35,
      });
    }

    const orbCount = width < 640 ? 9 : 14;
    for (let i = 0; i < orbCount; i++) {
      bokehOrbs.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 90 + 40,
        vx: (Math.random() - 0.5) * 0.12,
        vy: -Math.random() * 0.14 - 0.04,
        alpha: Math.random() * 0.055 + 0.02,
        color: i % 3 === 0 ? "216,150,158" : i % 2 === 0 ? "232,198,130" : "240,163,94",
      });
    }
  }

  function renderAmbient(time) {
    aCtx.clearRect(0, 0, width, height);

    // Subtle deep radial glow
    const bgGrad = aCtx.createRadialGradient(width * 0.5, height * 0.2, 0, width * 0.5, height * 0.35, Math.max(width, height) * 0.85);
    bgGrad.addColorStop(0, "rgba(28, 36, 66, 0.38)");
    bgGrad.addColorStop(0.5, "rgba(13, 18, 32, 0.18)");
    bgGrad.addColorStop(1, "rgba(7, 9, 15, 0)");
    aCtx.fillStyle = bgGrad;
    aCtx.fillRect(0, 0, width, height);

    // Warm floating bokeh orbs
    for (const orb of bokehOrbs) {
      if (!prefersReducedMotion) {
        orb.x += orb.vx;
        orb.y += orb.vy;
        if (orb.y + orb.r < -20) {
          orb.y = height + orb.r + 20;
          orb.x = Math.random() * width;
        }
        if (orb.x < -orb.r) orb.x = width + orb.r;
        if (orb.x > width + orb.r) orb.x = -orb.r;
      }
      const g = aCtx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
      g.addColorStop(0, `rgba(${orb.color}, ${orb.alpha})`);
      g.addColorStop(0.65, `rgba(${orb.color}, ${orb.alpha * 0.22})`);
      g.addColorStop(1, `rgba(${orb.color}, 0)`);
      aCtx.fillStyle = g;
      aCtx.beginPath();
      aCtx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
      aCtx.fill();
    }

    // Twinkling stars
    const t = time * 0.001;
    for (const s of stars) {
      const tw = prefersReducedMotion ? 1 : 0.65 + 0.35 * Math.sin(t * s.twinkleSpeed * 60 + s.phase);
      const a = s.alpha * tw;
      aCtx.fillStyle = s.warm ? `rgba(247, 226, 178, ${a})` : `rgba(235, 240, 255, ${a})`;
      aCtx.beginPath();
      aCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      aCtx.fill();
    }

    if (!document.hidden && !prefersReducedMotion) {
      ambientRafId = requestAnimationFrame(renderAmbient);
    }
  }

  function startAmbient() {
    cancelAnimationFrame(ambientRafId);
    renderAmbient(performance.now());
  }

  // ---- Fireworks & Confetti Engine ----
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function ensureFxLoop() {
    if (!fxRunning) {
      fxRunning = true;
      fxRafId = requestAnimationFrame(stepFx);
    }
  }

  function spawnRocket(targetX, targetY) {
    const startX = targetX !== undefined ? targetX + rand(-35, 35) : rand(width * 0.14, width * 0.86);
    const startY = height + 10;
    const tx = targetX !== undefined ? targetX : startX + rand(-50, 50);
    const ty = targetY !== undefined ? targetY : rand(height * 0.12, height * 0.44);
    const travel = rand(36, 52);

    rockets.push({
      x: startX,
      y: startY,
      vx: (tx - startX) / travel,
      vy: (ty - startY) / travel,
      targetY: ty,
      life: 0,
      maxLife: travel,
      color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      trail: [],
    });
    ensureFxLoop();
  }

  function explode(x, y, baseColor) {
    const count = width < 640 ? rand(48, 72) : rand(70, 105);
    const secondary = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    const ringMode = Math.random() < 0.28;

    for (let i = 0; i < count; i++) {
      const angle = ringMode ? (Math.PI * 2 * i) / count : Math.random() * Math.PI * 2;
      const speed = ringMode ? rand(3.2, 4.1) : Math.pow(Math.random(), 0.65) * 5.2 + 0.9;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: rand(0.011, 0.022),
        size: rand(1.4, 2.7),
        color: i % 3 === 0 ? secondary : baseColor,
        gravity: 0.045,
        drag: 0.968,
        twinkle: Math.random() < 0.4,
      });
    }

    // Subtle flash ring
    sparks.push({
      x,
      y,
      vx: 0,
      vy: 0,
      alpha: 0.55,
      decay: 0.06,
      size: 10,
      isFlash: true,
      color: baseColor,
    });
  }

  function spawnConfetti(amount = 65) {
    const count = width < 640 ? Math.floor(amount * 0.72) : amount;
    for (let i = 0; i < count; i++) {
      confetti.push({
        x: rand(width * 0.08, width * 0.92),
        y: rand(-40, height * 0.12),
        vx: rand(-2.2, 2.2),
        vy: rand(1.8, 4.4),
        w: rand(5, 10),
        h: rand(3, 5.5),
        rot: rand(0, Math.PI * 2),
        vrot: rand(-0.14, 0.14),
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        alpha: 1,
        life: 0,
        maxLife: rand(150, 260),
        sway: rand(0, Math.PI * 2),
      });
    }
    ensureFxLoop();
  }

  function spawnHearts(originX, originY, count = 8) {
    const x0 = originX !== undefined ? originX : width * 0.5;
    const y0 = originY !== undefined ? originY : height * 0.6;
    for (let i = 0; i < count; i++) {
      hearts.push({
        x: x0 + rand(-24, 24),
        y: y0 + rand(-10, 10),
        vx: rand(-1.3, 1.3),
        vy: rand(-3.6, -1.8),
        size: rand(7, 13),
        alpha: 1,
        decay: rand(0.012, 0.02),
        color: i % 2 === 0 ? "#e8c682" : "#d8969e",
      });
    }
    ensureFxLoop();
  }

  function drawHeart(ctx, x, y, size, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.3);
    ctx.bezierCurveTo(0, -size * 0.2, -size, -size * 0.2, -size, size * 0.35);
    ctx.bezierCurveTo(-size, size * 0.85, 0, size * 1.15, 0, size * 1.35);
    ctx.bezierCurveTo(0, size * 1.15, size, size * 0.85, size, size * 0.35);
    ctx.bezierCurveTo(size, -size * 0.2, 0, -size * 0.2, 0, size * 0.3);
    ctx.fill();
    ctx.restore();
  }

  function stepFx() {
    // Gentle clear (avoid dark trails obscuring the glass UI)
    fCtx.clearRect(0, 0, width, height);

    // Update rockets
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 9) r.trail.shift();

      r.x += r.vx;
      r.y += r.vy;
      r.life++;

      // Draw glowing tail
      for (let t = 0; t < r.trail.length; t++) {
        const pt = r.trail[t];
        const a = (t / r.trail.length) * 0.55;
        fCtx.fillStyle = `rgba(247, 226, 178, ${a})`;
        fCtx.beginPath();
        fCtx.arc(pt.x, pt.y, 1.5 * (t / r.trail.length) + 0.5, 0, Math.PI * 2);
        fCtx.fill();
      }

      if (r.life >= r.maxLife || r.y <= r.targetY) {
        explode(r.x, r.y, r.color);
        rockets.splice(i, 1);
      }
    }

    // Update sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.alpha -= s.decay;
      if (s.alpha <= 0) {
        sparks.splice(i, 1);
        continue;
      }

      if (s.isFlash) {
        s.size += 3.2;
        const g = fCtx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.size);
        g.addColorStop(0, `rgba(255, 244, 220, ${s.alpha * 0.65})`);
        g.addColorStop(1, "rgba(232, 198, 130, 0)");
        fCtx.fillStyle = g;
        fCtx.beginPath();
        fCtx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        fCtx.fill();
        continue;
      }

      s.vx *= s.drag;
      s.vy *= s.drag;
      s.vy += s.gravity;
      s.x += s.vx;
      s.y += s.vy;

      const flicker = s.twinkle ? (Math.random() > 0.3 ? 1 : 0.35) : 1;
      fCtx.save();
      fCtx.globalAlpha = Math.max(0, s.alpha * flicker);
      fCtx.fillStyle = s.color;
      fCtx.shadowBlur = 9;
      fCtx.shadowColor = s.color;
      fCtx.beginPath();
      fCtx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.restore();
    }

    // Update confetti
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.life++;
      c.sway += 0.06;
      c.x += c.vx + Math.sin(c.sway) * 0.6;
      c.y += c.vy;
      c.rot += c.vrot;
      c.vy = Math.min(c.vy + 0.015, 4.8);
      if (c.life > c.maxLife - 45) {
        c.alpha = Math.max(0, (c.maxLife - c.life) / 45);
      }

      if (c.y > height + 30 || c.alpha <= 0) {
        confetti.splice(i, 1);
        continue;
      }

      fCtx.save();
      fCtx.translate(c.x, c.y);
      fCtx.rotate(c.rot);
      fCtx.globalAlpha = c.alpha * 0.92;
      fCtx.fillStyle = c.color;
      fCtx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * Math.abs(Math.cos(c.rot * 1.4)) + 1.2);
      fCtx.restore();
    }

    // Update floating hearts
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.x += h.vx;
      h.y += h.vy;
      h.vy *= 0.985;
      h.alpha -= h.decay;
      if (h.alpha <= 0) {
        hearts.splice(i, 1);
        continue;
      }
      drawHeart(fCtx, h.x, h.y, h.size, h.color, h.alpha);
    }

    if (rockets.length || sparks.length || confetti.length || hearts.length) {
      fxRafId = requestAnimationFrame(stepFx);
    } else {
      fxRunning = false;
      fCtx.clearRect(0, 0, width, height);
    }
  }

  function launchBurst(count = 4, withConfetti = true) {
    for (let i = 0; i < count; i++) {
      setTimeout(() => spawnRocket(), i * 240);
    }
    if (withConfetti) {
      setTimeout(() => spawnConfetti(60), 180);
    }
  }

  function launchGrandFinale() {
    const waves = [0, 380, 760, 1280, 1850, 2400];
    waves.forEach((delay, idx) => {
      setTimeout(() => {
        spawnRocket(width * (0.2 + ((idx * 0.19) % 0.65)), rand(height * 0.14, height * 0.36));
        if (idx % 2 === 1) {
          spawnRocket(rand(width * 0.18, width * 0.82), rand(height * 0.16, height * 0.4));
        }
      }, delay);
    });
    spawnConfetti(90);
    setTimeout(() => spawnConfetti(55), 950);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !prefersReducedMotion) {
      startAmbient();
    }
  });

  window.addEventListener("resize", resize);
  resize();
  startAmbient();

  window.MidnightFX = {
    launchBurst,
    launchGrandFinale,
    spawnRocket,
    spawnConfetti,
    spawnHearts,
  };
})();
