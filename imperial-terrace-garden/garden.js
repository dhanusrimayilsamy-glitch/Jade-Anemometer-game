(() => {
  const canvas = document.getElementById("gardenCanvas");
  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;

  const state = {
    lanternsOn: true,
    mood: "night", // "night" | "dusk" | "dawn"
    time: 0,
    selectedNodeIndex: 0,
    windAngle: 0, // ambient breeze direction (radians, 0 = east)
    effectiveWindAngle: 0, // resultant wind direction steered by all rotors
    effectiveWindStrength: 0.6,
    targetWindSpeed: 65, // shared target zone for all 4 tower gauges
    tolerance: 7,
    balancedCount: 0,
    balanced: false,
    roundDuration: 45,
    timeLeft: 45,
    status: "playing", // "playing" | "won" | "lost"
    spotlightAngle: 0.4,
    spotlightSpeed: 0.65, // radians per second
    spotlightSpread: 0.24, // half-angle of the cone (radians)
    spotlightRange: 760,
  };

  // Visual feedback bursts spawned on every rotor rotation
  const rotationEffects = []; // { x, y, life, maxLife, color, deltaLabel, isCardinal }

  function spawnRotationFeedback(node, deltaRad) {
    const deg = Math.round(((node.angle * 180) / Math.PI + 360) % 360);
    const isCardinal = deg % 90 === 0;
    const stepDeg = Math.round((deltaRad * 180) / Math.PI);
    const sign = stepDeg >= 0 ? "+" : "";

    rotationEffects.push({
      x: node.x,
      y: node.y - 72,
      life: 0,
      maxLife: 0.65,
      color: isCardinal ? "#8cf0c8" : "#f7d778",
      deltaLabel: `${sign}${stepDeg}° · ${deg}°`,
      isCardinal,
    });
  }

  function updateAndDrawRotationEffects(dt) {
    for (let i = rotationEffects.length - 1; i >= 0; i--) {
      const fx = rotationEffects[i];
      fx.life += dt;
      if (fx.life >= fx.maxLife) {
        rotationEffects.splice(i, 1);
        continue;
      }
      const p = fx.life / fx.maxLife;
      const alpha = 1 - p;

      ctx.save();
      // Expanding shockwave ring around the rotated rotor hub
      ctx.strokeStyle = fx.color;
      ctx.globalAlpha = alpha * (fx.isCardinal ? 0.95 : 0.72);
      ctx.lineWidth = fx.isCardinal ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(fx.x, fx.y, 18 + p * 42, 8 + p * 18, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Floating angle delta popup
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fx.color;
      ctx.font = fx.isCardinal ? "bold 12px Georgia, serif" : "11px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fx.deltaLabel, fx.x, fx.y - 26 - p * 18);
      ctx.restore();
    }
  }

  // Large stone counterweight obstacles that gradually develop cracks during gameplay
  const counterweights = [
    { x: 520, y: 632, r: 28, crackLevel: 0, lastStage: 0, label: "WEST WEIGHT" },
    { x: 760, y: 632, r: 28, crackLevel: 0, lastStage: 0, label: "EAST WEIGHT" },
  ];

  // Animated stone dust / chip bursts emitted whenever a crack expands
  const crackParticles = [];

  function spawnCrackBurst(x, y, isCritical) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 28 + Math.random() * 52;
      crackParticles.push({
        x,
        y: y - 28,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.35,
        size: 2 + Math.random() * 2.5,
        color: isCritical ? "#ff9970" : "#c7ccc9",
      });
    }
  }

  function updateCounterweights(dt) {
    // Update active crack chip particles
    for (let i = crackParticles.length - 1; i >= 0; i--) {
      const pt = crackParticles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        crackParticles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
    }

    if (state.status !== "playing") return;
    const rate = state.balanced ? 0 : 0.024; // cracks build faster while wind is unbalanced
    for (const cw of counterweights) {
      cw.crackLevel = Math.min(1, cw.crackLevel + rate * dt);
      const stage = Math.min(5, Math.ceil(cw.crackLevel * 5));
      if (stage > cw.lastStage) {
        cw.lastStage = stage;
        spawnCrackBurst(cw.x, cw.y, stage >= 4);
      }
      if (cw.crackLevel >= 1 && state.status === "playing") {
        state.status = "lost";
      }
    }
  }

  function drawCrackParticles() {
    for (const pt of crackParticles) {
      const alpha = 1 - pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCounterweight(cw, t) {
    const tremor = cw.crackLevel > 0.65 ? Math.sin(t * 28 + cw.x) * (cw.crackLevel - 0.5) * 3 : 0;
    ctx.save();
    ctx.translate(cw.x + tremor, cw.y);

    // Ground shadow
    ctx.fillStyle = "rgba(8, 14, 12, 0.55)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 34, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy carved stone block
    const g = ctx.createLinearGradient(-26, -54, 26, 6);
    g.addColorStop(0, "#7b8480");
    g.addColorStop(0.55, "#505955");
    g.addColorStop(1, "#2f3633");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-26, -52, 52, 56, 8);
    ctx.fill();

    // Bronze hoist ring at top
    ctx.strokeStyle = "#b89046";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -56, 7, 0, Math.PI * 2);
    ctx.stroke();

    // Engraved stone border
    ctx.strokeStyle = "rgba(210, 224, 214, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-19, -43, 38, 38);

    // Gradually developing branching cracks
    if (cw.crackLevel > 0.05) {
      const stages = Math.min(5, Math.ceil(cw.crackLevel * 5));
      const crackPaths = [
        [[-8, -42], [-2, -28], [4, -18]],
        [[4, -18], [14, -8], [18, -2]],
        [[-2, -28], [-14, -20], [-20, -10]],
        [[10, -40], [6, -29], [14, -22]],
        [[-10, -12], [-3, -4], [6, 2]],
      ];

      ctx.lineCap = "round";
      ctx.strokeStyle = cw.crackLevel > 0.7 ? "#ff9970" : "#1b1f1e";
      ctx.lineWidth = 1.6 + cw.crackLevel * 1.4;
      for (let i = 0; i < stages; i++) {
        const pts = crackPaths[i];
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.stroke();
      }
    }

    // Condition warning indicator bar above each counterweight
    const integrity = Math.max(0, 1 - cw.crackLevel);
    const barW = 48;
    const barH = 5;
    const statusColor =
      cw.crackLevel >= 0.7 ? "#ff7b61" : cw.crackLevel >= 0.35 ? "#f2cf74" : "#6ee0b4";
    const statusLabel =
      cw.crackLevel >= 0.7 ? "CRITICAL !" : cw.crackLevel >= 0.35 ? "STRESSED" : "INTACT";

    ctx.fillStyle = "rgba(15, 14, 12, 0.78)";
    ctx.beginPath();
    ctx.roundRect(-barW / 2 - 2, -72, barW + 4, barH + 4, 4);
    ctx.fill();
    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.roundRect(-barW / 2, -70, Math.max(2, barW * integrity), barH, 3);
    ctx.fill();

    const pulse = cw.crackLevel >= 0.7 ? 0.6 + 0.4 * Math.sin(t * 9) : 1;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = statusColor;
    ctx.font = "bold 9px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(statusLabel, 0, -75);

    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // Ambient wind-stream ribbons so players can observe wind movement
  const streamRng = seeded(303);
  const windStreams = Array.from({ length: 14 }, () => ({
    x: streamRng() * W,
    y: 190 + streamRng() * 440,
    len: 75 + streamRng() * 110,
    speed: 95 + streamRng() * 75,
    amp: 4 + streamRng() * 7,
    phase: streamRng() * Math.PI * 2,
    alpha: 0.14 + streamRng() * 0.18,
  }));

  // ---------- FOUR-NODE JADE-TABLET ANEMOMETER ASSEMBLY ----------
  const anemometers = [
    {
      id: "WEST",
      label: "West Terrace",
      x: 395,
      y: 515,
      angle: Math.PI / 4, // 45 deg
      rotorPhase: 0,
      spinSpeed: 2.2,
      windSpeed: 85,
      hidden: false,
      discovered: true,
    },
    {
      id: "NW",
      label: "NW Tower",
      x: 160,
      y: 382,
      angle: (Math.PI * 2) / 3, // 120 deg
      rotorPhase: 0.9,
      spinSpeed: 2.2,
      windSpeed: 40,
      hidden: true,
      discovered: false,
    },
    {
      id: "NE",
      label: "NE Tower",
      x: 1120,
      y: 382,
      angle: Math.PI / 6, // 30 deg
      rotorPhase: 2.5,
      spinSpeed: 2.2,
      windSpeed: 90,
      hidden: true,
      discovered: false,
    },
    {
      id: "EAST",
      label: "East Terrace",
      x: 885,
      y: 515,
      angle: (Math.PI * 5) / 6, // 150 deg
      rotorPhase: 1.8,
      spinSpeed: 2.2,
      windSpeed: 25,
      hidden: false,
      discovered: true,
    },
  ];

  // Visible wind-path connections between garden towers & terrace nodes
  const windConnections = [
    [0, 1], // WEST -> NW Tower
    [1, 2], // NW Tower -> NE Tower
    [2, 3], // NE Tower -> EAST
    [3, 0], // EAST -> WEST
  ];

  function isNodeIlluminated(n) {
    if (state.mood !== "night") return true;
    const nearPlayer = Math.hypot(player.x - n.x, player.y - n.y) < 125;
    if (nearPlayer) return true;

    const dx = n.x - W / 2;
    const dy = n.y - 46 - 178;
    const dist = Math.hypot(dx, dy);
    const angleToNode = Math.atan2(dy, dx);
    let diff = Math.abs(angleToNode - state.spotlightAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    return dist <= state.spotlightRange && diff <= state.spotlightSpread;
  }

  function rotateSelectedNode(deltaRad) {
    if (state.status !== "playing") return;
    const node = anemometers[state.selectedNodeIndex];
    if (!node) return;

    if (!isNodeIlluminated(node)) {
      rotationEffects.push({
        x: node.x,
        y: node.y - 72,
        life: 0,
        maxLife: 0.75,
        color: "#f5a08c",
        deltaLabel: "NEEDS LIGHT",
        isCardinal: false,
      });
      return;
    }

    node.angle = (node.angle + deltaRad + Math.PI * 2) % (Math.PI * 2);
    spawnRotationFeedback(node, deltaRad);
  }

  document.getElementById("rotateLeft").addEventListener("click", () => {
    rotateSelectedNode(-Math.PI / 8); // -22.5 deg
  });

  document.getElementById("rotateRight").addEventListener("click", () => {
    rotateSelectedNode(Math.PI / 8); // +22.5 deg
  });

  document.getElementById("resetPuzzle").addEventListener("click", () => {
    // Shift ambient breeze and target zone slightly, reset timer, and scramble all 4 rotors
    state.windAngle = (state.windAngle + Math.PI / 3) % (Math.PI * 2);
    const targets = [55, 65, 75, 80];
    state.targetWindSpeed = targets[Math.floor(Math.random() * targets.length)];
    state.timeLeft = state.roundDuration;
    state.status = "playing";
    const scrambleOffsets = [0.6, 2.2, 3.6, 4.9];
    anemometers.forEach((n, i) => {
      n.angle = (state.windAngle + scrambleOffsets[i]) % (Math.PI * 2);
      if (n.hidden) n.discovered = false;
      spawnRotationFeedback(n, Math.PI / 8);
    });
    for (const cw of counterweights) {
      cw.crackLevel = 0;
      cw.lastStage = 0;
    }
    crackParticles.length = 0;
  });

  // Allow clicking directly on a jade-tablet anemometer node to select it
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const scaleY = H / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    for (let i = 0; i < anemometers.length; i++) {
      const n = anemometers[i];
      if (Math.hypot(cx - n.x, cy - (n.y - 34)) <= 46) {
        state.selectedNodeIndex = i;
        return;
      }
    }
  });

  // ---------- PLAYER CHARACTER STATE & INPUT ----------
  const player = {
    x: W / 2,
    y: 560,
    speed: 220, // pixels per second
    radius: 16,
    facing: "down", // "up" | "down" | "left" | "right"
    moving: false,
    walkPhase: 0,
  };

  const keys = new Set();
  const MOVE_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
  ]);

  window.addEventListener("keydown", (e) => {
    if (MOVE_KEYS.has(e.code) || e.code === "ShiftLeft" || e.code === "ShiftRight") {
      if (MOVE_KEYS.has(e.code)) e.preventDefault();
      keys.add(e.code);
      return;
    }
    if (e.code === "Tab") {
      e.preventDefault();
      state.selectedNodeIndex = (state.selectedNodeIndex + 1) % anemometers.length;
    } else if (e.code === "Digit1") {
      state.selectedNodeIndex = 0;
    } else if (e.code === "Digit2") {
      state.selectedNodeIndex = 1;
    } else if (e.code === "Digit3") {
      state.selectedNodeIndex = 2;
    } else if (e.code === "Digit4") {
      state.selectedNodeIndex = 3;
    } else if (e.code === "KeyQ") {
      rotateSelectedNode(-Math.PI / 8);
    } else if (e.code === "KeyE" || e.code === "KeyR") {
      rotateSelectedNode(Math.PI / 8);
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", () => {
    keys.clear();
  });

  function isPointInPond(x, y, cx, cy, rx, ry) {
    const dx = (x - cx) / (rx + player.radius * 0.65);
    const dy = (y - cy) / (ry + player.radius * 0.65);
    return dx * dx + dy * dy < 1;
  }

  function updatePlayer(dt) {
    let dx = 0;
    let dy = 0;

    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;

    player.moving = dx !== 0 || dy !== 0;

    if (player.moving) {
      // Normalize diagonal movement so speed is consistent in all directions
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;

      if (Math.abs(dx) > Math.abs(dy)) {
        player.facing = dx < 0 ? "left" : "right";
      } else {
        player.facing = dy < 0 ? "up" : "down";
      }

      const activeSpeed = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 340 : 265;
      const nextX = Math.max(48, Math.min(W - 48, player.x + dx * activeSpeed * dt));
      const nextY = Math.max(400, Math.min(H - 28, player.y + dy * activeSpeed * dt));

      // Keep player out of the left/right koi ponds and stone counterweights
      const hitObstacle = (px, py) =>
        isPointInPond(px, py, 245, 595, 195, 68) ||
        isPointInPond(px, py, 1035, 595, 195, 68) ||
        counterweights.some((cw) => Math.hypot(px - cw.x, py - cw.y) < cw.r + player.radius * 0.75);

      if (!hitObstacle(nextX, player.y)) player.x = nextX;
      if (!hitObstacle(player.x, nextY)) player.y = nextY;

      // Auto-select nearest anemometer station when repositioning close to it
      let closestIdx = -1;
      let closestDist = 115;
      anemometers.forEach((n, idx) => {
        const d = Math.hypot(player.x - n.x, player.y - n.y);
        if (d < closestDist) {
          closestDist = d;
          closestIdx = idx;
        }
      });
      if (closestIdx !== -1) state.selectedNodeIndex = closestIdx;

      player.walkPhase += dt * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 14 : 10.5);
    } else {
      player.walkPhase = 0;
    }
  }

  function drawPlayer() {
    const { x, y, facing, moving, walkPhase } = player;
    const bob = moving ? Math.abs(Math.sin(walkPhase)) * 4 : Math.sin(state.time * 2.2) * 1.2;
    const stride = moving ? Math.sin(walkPhase) * 6 : 0;

    ctx.save();
    ctx.translate(x, y);

    // Ground contact shadow
    ctx.fillStyle = "rgba(10, 20, 16, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -bob);

    // Boots / feet
    ctx.fillStyle = "#2b1d17";
    ctx.beginPath();
    ctx.ellipse(-6 + stride * 0.45, -1, 5, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(6 - stride * 0.45, -1, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing imperial jade & gold robe
    const robeGrad = ctx.createLinearGradient(-14, -40, 14, -2);
    robeGrad.addColorStop(0, "#b8362a");
    robeGrad.addColorStop(0.55, "#8e241c");
    robeGrad.addColorStop(1, "#5c1511");
    ctx.fillStyle = robeGrad;
    ctx.beginPath();
    ctx.moveTo(-10, -36);
    ctx.lineTo(10, -36);
    ctx.lineTo(15 + stride * 0.2, -3);
    ctx.lineTo(-15 - stride * 0.2, -3);
    ctx.closePath();
    ctx.fill();

    // Gold inner trim & sash
    ctx.fillStyle = "#e3ba5a";
    ctx.fillRect(-11, -21, 22, 4);
    ctx.beginPath();
    ctx.moveTo(-3, -36);
    ctx.lineTo(3, -36);
    ctx.lineTo(0, -21);
    ctx.closePath();
    ctx.fill();

    // Wide sleeves
    ctx.fillStyle = "#9e2b22";
    ctx.beginPath();
    ctx.ellipse(-12, -26 - stride * 0.15, 6, 10, 0.25, 0, Math.PI * 2);
    ctx.ellipse(12, -26 + stride * 0.15, 6, 10, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = "#f2cfb3";
    ctx.beginPath();
    ctx.arc(0, -47, 10.5, 0, Math.PI * 2);
    ctx.fill();

    // Hair / imperial topknot bun
    ctx.fillStyle = "#231a18";
    ctx.beginPath();
    ctx.arc(0, -50, 10.5, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -61, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Golden hairpin
    ctx.strokeStyle = "#e7be5e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-9, -61);
    ctx.lineTo(9, -61);
    ctx.stroke();

    // Subtle directional eyes (hidden when facing up)
    if (facing !== "up") {
      const eyeOffsetX = facing === "left" ? -3.5 : facing === "right" ? 3.5 : 0;
      ctx.fillStyle = "#231a18";
      ctx.beginPath();
      ctx.arc(-3.5 + eyeOffsetX, -46, 1.5, 0, Math.PI * 2);
      ctx.arc(3.5 + eyeOffsetX, -46, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  document.getElementById("toggleLanterns").addEventListener("click", () => {
    state.lanternsOn = !state.lanternsOn;
  });

  document.getElementById("toggleAtmosphere").addEventListener("click", () => {
    const order = ["night", "dusk", "dawn"];
    const nextIdx = (order.indexOf(state.mood) + 1) % order.length;
    state.mood = order[nextIdx];
  });

  // Deterministic pseudo-random helper so garden textures stay consistent every frame
  function seeded(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  // Ambient falling blossom petals
  const petalRng = seeded(42);
  const petals = Array.from({ length: 42 }, () => ({
    x: petalRng() * W,
    y: petalRng() * H,
    vx: 0.35 + petalRng() * 0.65,
    vy: 0.45 + petalRng() * 0.8,
    size: 2.5 + petalRng() * 3.5,
    rot: petalRng() * Math.PI * 2,
    vrot: (petalRng() - 0.5) * 0.04,
    sway: petalRng() * Math.PI * 2,
    color: petalRng() > 0.35 ? "#f7c2cf" : "#fde3ea",
  }));

  // Drifting golden fireflies / spirit motes
  const moteRng = seeded(108);
  const motes = Array.from({ length: 24 }, () => ({
    x: moteRng() * W,
    y: 240 + moteRng() * 440,
    r: 1.5 + moteRng() * 2.2,
    phase: moteRng() * Math.PI * 2,
    speed: 0.25 + moteRng() * 0.45,
  }));

  // Animated koi fish in the lower terrace pond
  const koiFish = [
    { x: 255, y: 560, angle: 0.25, speed: 0.42, size: 14, color: "#e85d3f", spot: "#fff5e6", tail: 0 },
    { x: 320, y: 605, angle: 2.7, speed: 0.35, size: 11, color: "#f6efe2", spot: "#d94f30", tail: 1.6 },
    { x: 965, y: 575, angle: 3.0, speed: 0.38, size: 13, color: "#f0a23b", spot: "#fff4d9", tail: 0.8 },
    { x: 1030, y: 618, angle: -0.4, speed: 0.31, size: 10, color: "#fff2df", spot: "#e65336", tail: 2.4 },
  ];

  // Precompute cloud puffs
  const clouds = [
    { x: 180, y: 120, s: 1.25, speed: 0.08 },
    { x: 520, y: 88, s: 1.0, speed: 0.05 },
    { x: 940, y: 130, s: 1.4, speed: 0.07 },
    { x: 1160, y: 92, s: 0.85, speed: 0.06 },
  ];

  // Precompute flagstone slabs along the winding pathways
  function generatePathSlabs() {
    const rng = seeded(777);
    const slabs = [];
    // Central grand pathway from bottom center up to the jade stairs
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const y = 700 - t * 235;
      const curve = Math.sin(t * Math.PI * 1.1) * 16;
      const w = 135 - t * 34;
      const h = 19 - t * 4;
      slabs.push({
        x: W / 2 + curve - w / 2 + (rng() - 0.5) * 6,
        y: y - h / 2,
        w,
        h,
        shade: (rng() - 0.5) * 14,
      });
    }
    // Left curving garden stone path
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const x = 150 + t * 310;
      const y = 472 + Math.sin(t * Math.PI) * 18;
      slabs.push({
        x: x - 22,
        y: y - 9,
        w: 44 + (rng() - 0.5) * 8,
        h: 17 + (rng() - 0.5) * 4,
        shade: (rng() - 0.5) * 16,
      });
    }
    // Right curving garden stone path
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const x = 1130 - t * 310;
      const y = 472 + Math.sin(t * Math.PI) * 18;
      slabs.push({
        x: x - 22,
        y: y - 9,
        w: 44 + (rng() - 0.5) * 8,
        h: 17 + (rng() - 0.5) * 4,
        shade: (rng() - 0.5) * 16,
      });
    }
    return slabs;
  }

  const pathSlabs = generatePathSlabs();

  // Precompute twinkling stars for the night garden sky
  const starRng = seeded(909);
  const stars = Array.from({ length: 58 }, () => ({
    x: starRng() * W,
    y: starRng() * 270,
    r: 0.8 + starRng() * 1.6,
    phase: starRng() * Math.PI * 2,
  }));

  // Offscreen canvas for night-time limited visibility darkness mask
  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = W;
  lightCanvas.height = H;
  const lightCtx = lightCanvas.getContext("2d");

  // Palette switcher for night / dusk / dawn mood
  function getPalette() {
    if (state.mood === "night") {
      return {
        skyTop: "#070c18",
        skyMid: "#101c30",
        skyLow: "#1e2e44",
        sun: "#e6eef8",
        sunGlow: "rgba(170, 200, 235, 0.28)",
        mountainFar: "#142030",
        mountainNear: "#0c1520",
        cloud: "rgba(120, 148, 178, 0.14)",
        mist: "rgba(130, 165, 200, 0.08)",
        groundTop: "#14231d",
        groundLow: "#0b1411",
        waterTop: "#0e2933",
        waterBot: "#07161d",
      };
    }
    if (state.mood === "dawn") {
      return {
        skyTop: "#365c7d",
        skyMid: "#a6b7c2",
        skyLow: "#f6d2a9",
        sun: "#fff4cf",
        sunGlow: "rgba(255, 232, 175, 0.55)",
        mountainFar: "#7f94a1",
        mountainNear: "#536e72",
        cloud: "rgba(255, 244, 224, 0.55)",
        mist: "rgba(255, 238, 214, 0.25)",
        groundTop: "#49694b",
        groundLow: "#2b4230",
        waterTop: "#2c6d75",
        waterBot: "#18424a",
      };
    }
    return {
      skyTop: "#223447",
      skyMid: "#695c68",
      skyLow: "#e89c6b",
      sun: "#ffd89b",
      sunGlow: "rgba(255, 176, 98, 0.48)",
      mountainFar: "#4d5669",
      mountainNear: "#2c3d47",
      cloud: "rgba(255, 214, 178, 0.35)",
      mist: "rgba(255, 206, 165, 0.16)",
      groundTop: "#3a5640",
      groundLow: "#1f3224",
      waterTop: "#1f4e5c",
      waterBot: "#112e39",
    };
  }

  // ---------- 1. SKY, SUN, CLOUDS & DISTANT MOUNTAINS ----------
  function drawSkyAndMountains(p, t) {
    const sky = ctx.createLinearGradient(0, 0, 0, 410);
    sky.addColorStop(0, p.skyTop);
    sky.addColorStop(0.56, p.skyMid);
    sky.addColorStop(1, p.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 420);

    // Sun disc + glow
    const sunX = state.mood === "dawn" ? 970 : 300;
    const sunY = state.mood === "dawn" ? 190 : 215;
    const glow = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, 175);
    glow.addColorStop(0, p.sunGlow);
    glow.addColorStop(1, "rgba(255, 200, 140, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 175, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling stars in night mode
    if (state.mood === "night") {
      for (const st of stars) {
        const a = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 + st.phase));
        ctx.fillStyle = `rgba(232, 242, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft scrolling ink-wash clouds
    ctx.fillStyle = p.cloud;
    for (const c of clouds) {
      const cx = (c.x + t * c.speed * 18) % (W + 260) - 130;
      ctx.save();
      ctx.translate(cx, c.y);
      ctx.scale(c.s, c.s);
      ctx.beginPath();
      ctx.roundRect(-72, -10, 144, 22, 11);
      ctx.roundRect(-42, -26, 84, 24, 12);
      ctx.fill();
      ctx.restore();
    }

    // Distant karst mountains
    ctx.fillStyle = p.mountainFar;
    ctx.beginPath();
    ctx.moveTo(0, 400);
    ctx.lineTo(0, 290);
    ctx.quadraticCurveTo(95, 195, 185, 268);
    ctx.quadraticCurveTo(285, 185, 395, 275);
    ctx.quadraticCurveTo(510, 225, 620, 278);
    ctx.quadraticCurveTo(750, 200, 880, 265);
    ctx.quadraticCurveTo(1010, 180, 1130, 255);
    ctx.quadraticCurveTo(1210, 215, 1280, 270);
    ctx.lineTo(1280, 400);
    ctx.closePath();
    ctx.fill();

    // Nearer misty mountain range
    ctx.fillStyle = p.mountainNear;
    ctx.beginPath();
    ctx.moveTo(0, 415);
    ctx.lineTo(0, 325);
    ctx.quadraticCurveTo(140, 265, 260, 330);
    ctx.quadraticCurveTo(420, 275, 560, 335);
    ctx.quadraticCurveTo(720, 285, 860, 338);
    ctx.quadraticCurveTo(1020, 260, 1180, 320);
    ctx.lineTo(1280, 340);
    ctx.lineTo(1280, 415);
    ctx.closePath();
    ctx.fill();

    // Soft valley mist band
    const mist = ctx.createLinearGradient(0, 280, 0, 405);
    mist.addColorStop(0, "rgba(255,255,255,0)");
    mist.addColorStop(0.55, p.mist);
    mist.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, 280, W, 125);
  }

  // ---------- 2. GROUND, COURTYARD WALLS & MOON GATE ----------
  function drawCourtyardBase(p) {
    const ground = ctx.createLinearGradient(0, 390, 0, H);
    ground.addColorStop(0, p.groundTop);
    ground.addColorStop(1, p.groundLow);
    ctx.fillStyle = ground;
    ctx.fillRect(0, 390, W, H - 390);

    // Subtle sunlit moss patches
    ctx.fillStyle = "rgba(128, 174, 112, 0.12)";
    ctx.beginPath();
    ctx.ellipse(240, 455, 190, 42, 0, 0, Math.PI * 2);
    ctx.ellipse(1040, 455, 190, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Low whitewashed imperial garden wall flanking the upper terrace
    drawGardenWall(0, 355, 365, 58, true);
    drawGardenWall(915, 355, 365, 58, false);
  }

  function drawGardenWall(x, y, w, h, hasMoonGate) {
    // Wall body
    const wallGrad = ctx.createLinearGradient(0, y, 0, y + h);
    wallGrad.addColorStop(0, "#e6ddc7");
    wallGrad.addColorStop(1, "#bfb399");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(x, y, w, h);

    // Grey-jade tiled coping roof on top of the wall
    ctx.fillStyle = "#2f4f4c";
    ctx.fillRect(x - 4, y - 10, w + 8, 12);
    ctx.fillStyle = "#4d7873";
    ctx.fillRect(x - 4, y - 10, w + 8, 4);

    // Tile ridge scallops
    ctx.fillStyle = "#1f3735";
    for (let tx = x; tx < x + w; tx += 14) {
      ctx.fillRect(tx, y - 2, 7, 3);
    }

    if (hasMoonGate) {
      // Circular Moon Gate opening on the left wall
      const gx = x + 150;
      const gy = y + h + 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(gx, gy - 26, 36, Math.PI * 0.92, Math.PI * 2.08);
      ctx.lineTo(gx + 34, gy);
      ctx.lineTo(gx - 34, gy);
      ctx.closePath();
      ctx.fillStyle = "#243b3d";
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#8a2f27";
      ctx.stroke();

      // Subtle garden glimpse through moon gate
      ctx.fillStyle = "rgba(74, 118, 92, 0.55)";
      ctx.beginPath();
      ctx.arc(gx - 8, gy - 12, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Octagonal lattice window on right wall
      const wx = x + 195;
      const wy = y + 29;
      ctx.fillStyle = "#31241f";
      ctx.beginPath();
      ctx.roundRect(wx - 28, wy - 16, 56, 32, 6);
      ctx.fill();
      ctx.strokeStyle = "#8a2f27";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.strokeStyle = "#b58b4e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(wx - 28, wy);
      ctx.lineTo(wx + 28, wy);
      ctx.moveTo(wx, wy - 16);
      ctx.lineTo(wx, wy + 16);
      ctx.stroke();
    }
  }

  // ---------- 3. ANCIENT CHINESE IMPERIAL PAVILION ----------
  function drawImperialPavilion(t) {
    const cx = W / 2;
    const baseY = 392;

    // Stone plinth under pavilion
    const plinth = ctx.createLinearGradient(0, baseY - 24, 0, baseY + 8);
    plinth.addColorStop(0, "#cfd8d3");
    plinth.addColorStop(1, "#85948c");
    ctx.fillStyle = plinth;
    ctx.beginPath();
    ctx.roundRect(cx - 210, baseY - 18, 420, 26, 3);
    ctx.fill();
    ctx.strokeStyle = "rgba(35, 58, 52, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner dark chamber behind pillars
    ctx.fillStyle = "#2b1915";
    ctx.fillRect(cx - 155, baseY - 122, 310, 104);

    // Warm golden lattice screen doors inside the pavilion
    for (let i = -2; i <= 2; i++) {
      const dx = cx + i * 52;
      const glow = state.lanternsOn ? "rgba(244, 189, 104, 0.52)" : "rgba(180, 140, 90, 0.25)";
      ctx.fillStyle = glow;
      ctx.fillRect(dx - 18, baseY - 102, 36, 74);
      ctx.strokeStyle = "#5c251c";
      ctx.lineWidth = 2;
      ctx.strokeRect(dx - 18, baseY - 102, 36, 74);
      // Lattice bars
      ctx.beginPath();
      ctx.moveTo(dx, baseY - 102);
      ctx.lineTo(dx, baseY - 28);
      ctx.moveTo(dx - 18, baseY - 66);
      ctx.lineTo(dx + 18, baseY - 66);
      ctx.stroke();
    }

    // Vermilion lacquer pillars
    const pillarXs = [cx - 178, cx - 108, cx + 108, cx + 178];
    for (const px of pillarXs) {
      const pGrad = ctx.createLinearGradient(px - 9, 0, px + 9, 0);
      pGrad.addColorStop(0, "#6d1b16");
      pGrad.addColorStop(0.45, "#b8362a");
      pGrad.addColorStop(1, "#5c1511");
      ctx.fillStyle = pGrad;
      ctx.fillRect(px - 9, baseY - 134, 18, 118);
      // Marble pillar base
      ctx.fillStyle = "#d5ddd9";
      ctx.fillRect(px - 12, baseY - 22, 24, 6);
    }

    // Crossbeam & gold-painted dougong frieze
    ctx.fillStyle = "#8e241c";
    ctx.fillRect(cx - 196, baseY - 144, 392, 18);
    ctx.fillStyle = "#d4a644";
    ctx.fillRect(cx - 196, baseY - 128, 392, 4);
    ctx.fillStyle = "#1f6157";
    for (let bx = cx - 182; bx <= cx + 182; bx += 26) {
      ctx.fillRect(bx - 6, baseY - 141, 12, 10);
    }

    // Lower curved imperial roof
    drawCurvedRoof(cx, baseY - 142, 490, 56, "#1f5a52", "#358074", "#d9af4e");

    // Upper tier balcony / clerestory
    ctx.fillStyle = "#7b2019";
    ctx.fillRect(cx - 115, baseY - 216, 230, 32);
    ctx.fillStyle = "#d4a644";
    ctx.fillRect(cx - 118, baseY - 216, 236, 5);
    ctx.fillStyle = "#2b4f4a";
    ctx.fillRect(cx - 115, baseY - 208, 230, 14);

    // Upper curved imperial roof
    drawCurvedRoof(cx, baseY - 212, 340, 58, "#1b4e47", "#3a8c7f", "#e3ba5a");

    // Golden rooftop finial
    ctx.fillStyle = "#e7be5e";
    ctx.beginPath();
    ctx.moveTo(cx, baseY - 294);
    ctx.lineTo(cx - 8, baseY - 270);
    ctx.lineTo(cx + 8, baseY - 270);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, baseY - 276, 6, 0, Math.PI * 2);
    ctx.fill();

    // Hanging red lanterns swaying gently
    const lanternPositions = [
      { x: cx - 160, y: baseY - 122 },
      { x: cx - 72, y: baseY - 122 },
      { x: cx + 72, y: baseY - 122 },
      { x: cx + 160, y: baseY - 122 },
    ];
    for (let i = 0; i < lanternPositions.length; i++) {
      const lp = lanternPositions[i];
      const sway = Math.sin(t * 1.4 + i * 1.1) * 3;
      drawLantern(lp.x, lp.y, sway);
    }
  }

  function drawCurvedRoof(cx, y, width, height, dark, light, gold) {
    const hw = width / 2;
    const tipLift = height * 0.42;

    const grad = ctx.createLinearGradient(cx, y - height, cx, y);
    grad.addColorStop(0, light);
    grad.addColorStop(0.65, dark);
    grad.addColorStop(1, "#12322e");

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    // Main roof silhouette with gracefully upturned eaves
    ctx.moveTo(cx - hw * 0.56, y - height);
    ctx.lineTo(cx + hw * 0.56, y - height);
    ctx.quadraticCurveTo(cx + hw * 0.72, y - height * 0.12, cx + hw, y - tipLift);
    ctx.quadraticCurveTo(cx + hw * 0.88, y + 6, cx + hw * 0.72, y + 4);
    ctx.lineTo(cx - hw * 0.72, y + 4);
    ctx.quadraticCurveTo(cx - hw * 0.88, y + 6, cx - hw, y - tipLift);
    ctx.quadraticCurveTo(cx - hw * 0.72, y - height * 0.12, cx - hw * 0.56, y - height);
    ctx.closePath();
    ctx.fill();

    // Vertical glazed tile ribs
    ctx.strokeStyle = "rgba(10, 30, 27, 0.35)";
    ctx.lineWidth = 1.5;
    const ribCount = Math.floor(width / 22);
    for (let i = -ribCount / 2; i <= ribCount / 2; i++) {
      const rxTop = cx + (i / (ribCount / 2)) * hw * 0.54;
      const rxBot = cx + (i / (ribCount / 2)) * hw * 0.8;
      ctx.beginPath();
      ctx.moveTo(rxTop, y - height + 4);
      ctx.quadraticCurveTo((rxTop + rxBot) / 2, y - height * 0.35, rxBot, y + 2);
      ctx.stroke();
    }

    // Golden main ridge beam & dragon-tail ornaments
    ctx.strokeStyle = gold;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.56, y - height);
    ctx.lineTo(cx + hw * 0.56, y - height);
    ctx.stroke();

    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(cx - hw * 0.56, y - height - 2, 4, 0, Math.PI * 2);
    ctx.arc(cx + hw * 0.56, y - height - 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawLantern(x, y, sway) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sway * 0.025);

    // Cord
    ctx.strokeStyle = "#2d1a14";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 14);
    ctx.stroke();

    if (state.lanternsOn) {
      const g = ctx.createRadialGradient(0, 28, 4, 0, 28, 52);
      g.addColorStop(0, "rgba(255, 190, 92, 0.55)");
      g.addColorStop(1, "rgba(255, 130, 50, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 28, 52, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lantern body
    ctx.fillStyle = state.lanternsOn ? "#e04832" : "#7c261c";
    ctx.beginPath();
    ctx.ellipse(0, 28, 11, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner bright core
    if (state.lanternsOn) {
      ctx.fillStyle = "rgba(255, 224, 132, 0.65)";
      ctx.beginPath();
      ctx.ellipse(0, 28, 5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top & bottom gold caps + tassel
    ctx.fillStyle = "#d9ae4e";
    ctx.fillRect(-6, 13, 12, 3);
    ctx.fillRect(-6, 40, 12, 3);
    ctx.strokeStyle = "#d9ae4e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 43);
    ctx.lineTo(0, 54);
    ctx.stroke();

    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ---------- 4. JADE TERRACE PLATFORMS & BALUSTRADES ----------
  function drawJadeTerrace() {
    const cx = W / 2;

    // Upper jade terrace deck
    const topDeck = ctx.createLinearGradient(0, 386, 0, 466);
    topDeck.addColorStop(0, "#76bfa4");
    topDeck.addColorStop(0.5, "#519b82");
    topDeck.addColorStop(1, "#357360");
    ctx.fillStyle = topDeck;
    ctx.beginPath();
    ctx.moveTo(cx - 320, 388);
    ctx.lineTo(cx + 320, 388);
    ctx.lineTo(cx + 370, 444);
    ctx.lineTo(cx - 370, 444);
    ctx.closePath();
    ctx.fill();

    // Subtle geometric jade tile grid on the upper terrace
    ctx.strokeStyle = "rgba(220, 255, 238, 0.22)";
    ctx.lineWidth = 1.2;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 56, 388);
      ctx.lineTo(cx + i * 65, 444);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 342, 415);
    ctx.lineTo(cx + 342, 415);
    ctx.stroke();

    // Vertical carved jade cliff face of the terrace
    const edgeGrad = ctx.createLinearGradient(0, 444, 0, 476);
    edgeGrad.addColorStop(0, "#2f6b5a");
    edgeGrad.addColorStop(1, "#1a4036");
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(cx - 370, 444, 740, 32);

    // Carved gold-tinted cloud-key border along the jade fascia
    ctx.strokeStyle = "rgba(222, 240, 200, 0.3)";
    ctx.lineWidth = 1.5;
    for (let bx = cx - 348; bx <= cx + 318; bx += 44) {
      ctx.strokeRect(bx, 452, 32, 16);
    }

    // Carved jade balustrades left & right of central staircase
    drawJadeBalustrade(cx - 365, 416, 275);
    drawJadeBalustrade(cx + 90, 416, 275);

    // Central stepped jade staircase
    for (let s = 0; s < 4; s++) {
      const sy = 438 + s * 10;
      const sw = 152 + s * 14;
      ctx.fillStyle = s % 2 === 0 ? "#85ccb1" : "#67b095";
      ctx.fillRect(cx - sw / 2, sy, sw, 10);
      ctx.fillStyle = "#2b5e4f";
      ctx.fillRect(cx - sw / 2, sy + 8, sw, 2);
    }

    // Staircase cheek rails
    ctx.fillStyle = "#9ad8bf";
    ctx.beginPath();
    ctx.moveTo(cx - 88, 434);
    ctx.lineTo(cx - 72, 434);
    ctx.lineTo(cx - 98, 478);
    ctx.lineTo(cx - 114, 478);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 88, 434);
    ctx.lineTo(cx + 72, 434);
    ctx.lineTo(cx + 98, 478);
    ctx.lineTo(cx + 114, 478);
    ctx.closePath();
    ctx.fill();

    // Pair of bronze imperial incense burners flanking the stairs
    drawIncenseBurner(cx - 118, 432, state.time);
    drawIncenseBurner(cx + 118, 432, state.time + 1.8);
  }

  function drawJadeBalustrade(x, y, width) {
    // Top rail
    ctx.fillStyle = "#a3e0c8";
    ctx.fillRect(x, y, width, 7);
    // Bottom curb
    ctx.fillStyle = "#488773";
    ctx.fillRect(x, y + 25, width, 6);

    // Posts & carved panels
    const postCount = 5;
    const step = width / (postCount - 1);
    for (let i = 0; i < postCount; i++) {
      const px = x + i * step;
      if (i < postCount - 1) {
        ctx.fillStyle = "rgba(116, 189, 162, 0.78)";
        ctx.fillRect(px + 6, y + 8, step - 12, 16);
        ctx.strokeStyle = "#d9f7ea";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 10, y + 11, step - 20, 10);
      }
      ctx.fillStyle = "#95d6bc";
      ctx.fillRect(px - 5, y - 5, 10, 36);
      // Lotus-bud finial on post
      ctx.fillStyle = "#c8f0df";
      ctx.beginPath();
      ctx.arc(px, y - 8, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawIncenseBurner(x, y, t) {
    // Soft shadow
    ctx.fillStyle = "rgba(14, 34, 28, 0.45)";
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bronze legs
    ctx.fillStyle = "#5c4a2e";
    ctx.fillRect(x - 10, y - 8, 3, 10);
    ctx.fillRect(x + 7, y - 8, 3, 10);

    // Body
    ctx.fillStyle = "#7a6139";
    ctx.beginPath();
    ctx.ellipse(x, y - 13, 13, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c89d54";
    ctx.fillRect(x - 14, y - 20, 28, 4);

    // Drifting incense smoke wisps
    ctx.save();
    ctx.strokeStyle = "rgba(245, 240, 228, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const sy = y - 22 - i * 8;
      const sx = x + Math.sin(t * 1.6 + i * 0.9) * (3 + i * 0.9);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ---------- 5. KOI PONDS & LOTUS PADS ----------
  function drawPonds(p, t) {
    drawSinglePond(245, 595, 195, 68, p, t, 0);
    drawSinglePond(1035, 595, 195, 68, p, t, 1.4);
  }

  function drawSinglePond(cx, cy, rx, ry, p, t, phase) {
    // Stone bank rim
    ctx.fillStyle = "#5e6a63";
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 10, ry + 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Water gradient
    const wg = ctx.createRadialGradient(cx - 30, cy - 18, 12, cx, cy, rx);
    wg.addColorStop(0, p.waterTop);
    wg.addColorStop(1, p.waterBot);
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft water ripples
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    ctx.strokeStyle = "rgba(180, 232, 230, 0.2)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const r = 18 + ((t * 14 + i * 32 + phase * 20) % 90);
      ctx.beginPath();
      ctx.ellipse(cx + (i - 1) * 46, cy + (i % 2 === 0 ? -8 : 12), r, r * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw koi inside this pond
    for (const k of koiFish) {
      const inThisPond = (cx < W / 2 && k.x < W / 2) || (cx > W / 2 && k.x > W / 2);
      if (inThisPond) drawKoi(k, t);
    }
    ctx.restore();

    // Lotus pads & blossoms
    const pads = [
      { dx: -rx * 0.55, dy: -ry * 0.22, r: 22, flower: true },
      { dx: -rx * 0.34, dy: ry * 0.28, r: 17, flower: false },
      { dx: rx * 0.42, dy: -ry * 0.14, r: 20, flower: true },
      { dx: rx * 0.58, dy: ry * 0.26, r: 15, flower: false },
    ];
    for (const pad of pads) {
      const px = cx + pad.dx;
      const py = cy + pad.dy + Math.sin(t * 1.2 + pad.dx) * 1.5;
      ctx.fillStyle = "#3f7c54";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.ellipse(px, py, pad.r, pad.r * 0.56, 0, 0.25, Math.PI * 2 - 0.1);
      ctx.closePath();
      ctx.fill();

      if (pad.flower) {
        drawLotusFlower(px + 2, py - 4);
      }
    }
  }

  function drawKoi(k, t) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.angle);

    // Subtle tail wag
    const wag = Math.sin(t * 6 + k.tail) * 3;
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, k.size, k.size * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-k.size * 0.85, 0);
    ctx.lineTo(-k.size * 1.45, -4 + wag);
    ctx.lineTo(-k.size * 1.45, 4 + wag);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = k.spot;
    ctx.beginPath();
    ctx.ellipse(k.size * 0.22, -1, k.size * 0.32, k.size * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawLotusFlower(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#f2a7bc";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(i * 3.5, Math.abs(i) * 1.2, 4, 8, i * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffd966";
    ctx.beginPath();
    ctx.arc(0, 2, 3, 0, Math.PI * 2);
    ctx.fill();
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ---------- 6. WINDING STONE PATHWAYS ----------
  function drawStonePathways() {
    // Soft compacted gravel bed underneath central path
    ctx.fillStyle = "rgba(38, 46, 40, 0.45)";
    ctx.beginPath();
    ctx.moveTo(W / 2 - 62, 468);
    ctx.lineTo(W / 2 + 62, 468);
    ctx.quadraticCurveTo(W / 2 + 108, 600, W / 2 + 92, H);
    ctx.lineTo(W / 2 - 92, H);
    ctx.quadraticCurveTo(W / 2 - 68, 600, W / 2 - 62, 468);
    ctx.closePath();
    ctx.fill();

    for (const s of pathSlabs) {
      const base = 165 + s.shade;
      const g = ctx.createLinearGradient(s.x, s.y, s.x, s.y + s.h);
      g.addColorStop(0, `rgb(${base + 14}, ${base + 18}, ${base + 14})`);
      g.addColorStop(1, `rgb(${base - 18}, ${base - 12}, ${base - 14})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(s.x, s.y, s.w, s.h, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(34, 48, 38, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // ---------- 7. DECORATIVE PLANTS: BAMBOO, PINES & BLOSSOM TREES ----------
  function drawBambooCluster(x, baseY, stalks, t, dir = 1) {
    for (let i = 0; i < stalks; i++) {
      const offset = (i - (stalks - 1) / 2) * 14;
      const height = 140 + (i % 3) * 32;
      const sway = Math.sin(t * 1.1 + i * 0.8 + x * 0.01) * 8;
      const sx = x + offset;

      ctx.strokeStyle = i % 2 === 0 ? "#3f6e44" : "#558a55";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, baseY);
      ctx.quadraticCurveTo(sx + sway * 0.4, baseY - height * 0.5, sx + sway + dir * 8, baseY - height);
      ctx.stroke();

      // Bamboo leaf sprays
      const tipX = sx + sway + dir * 8;
      const tipY = baseY - height;
      ctx.fillStyle = i % 2 === 0 ? "#5a9a58" : "#76b86b";
      for (let l = 0; l < 5; l++) {
        ctx.save();
        ctx.translate(tipX + (l - 2) * 8, tipY + (l % 2) * 18);
        ctx.rotate((l - 2) * 0.35 + sway * 0.015);
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawBlossomTree(x, y, flip = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip, 1);

    // Gnarled plum/cherry trunk & branches
    ctx.strokeStyle = "#463029";
    ctx.lineCap = "round";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-18, -80, 22, -148);
    ctx.stroke();

    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(8, -112);
    ctx.quadraticCurveTo(68, -140, 128, -124);
    ctx.moveTo(14, -138);
    ctx.quadraticCurveTo(-30, -178, -68, -172);
    ctx.stroke();

    // Layered blossom canopy puffs
    const puffs = [
      { cx: 24, cy: -168, r: 44, col: "#e99bb2" },
      { cx: 88, cy: -146, r: 40, col: "#f2b3c6" },
      { cx: 126, cy: -128, r: 30, col: "#f9d0dc" },
      { cx: -32, cy: -182, r: 36, col: "#f2b3c6" },
      { cx: -64, cy: -172, r: 28, col: "#fde0e8" },
      { cx: 48, cy: -194, r: 32, col: "#fde0e8" },
    ];
    for (const pf of puffs) {
      ctx.fillStyle = pf.col;
      ctx.beginPath();
      ctx.arc(pf.cx, pf.cy, pf.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawBonsaiPlanter(x, y) {
    // Ceramic imperial planter pot
    ctx.fillStyle = "#2b5e63";
    ctx.beginPath();
    ctx.moveTo(x - 22, y - 22);
    ctx.lineTo(x + 22, y - 22);
    ctx.lineTo(x + 15, y);
    ctx.lineTo(x - 15, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#d9ae4e";
    ctx.fillRect(x - 24, y - 25, 48, 4);

    // Sculpted mini pine trunk & cloud pads
    ctx.strokeStyle = "#4d3629";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x, y - 22);
    ctx.quadraticCurveTo(x - 10, y - 42, x + 8, y - 58);
    ctx.stroke();

    ctx.fillStyle = "#2f5f42";
    ctx.beginPath();
    ctx.ellipse(x - 10, y - 48, 18, 9, -0.1, 0, Math.PI * 2);
    ctx.ellipse(x + 12, y - 62, 22, 10, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawForegroundStoneLantern(x, y) {
    ctx.fillStyle = "#95a19a";
    // Base
    ctx.fillRect(x - 18, y - 8, 36, 8);
    // Pedestal
    ctx.fillRect(x - 7, y - 34, 14, 26);
    // Light chamber
    ctx.fillStyle = state.lanternsOn ? "#ffd884" : "#5e6a63";
    ctx.fillRect(x - 10, y - 52, 20, 18);
    if (state.lanternsOn) {
      const g = ctx.createRadialGradient(x, y - 43, 3, x, y - 43, 42);
      g.addColorStop(0, "rgba(255, 210, 110, 0.55)");
      g.addColorStop(1, "rgba(255, 190, 80, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y - 43, 42, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stone pagoda cap
    ctx.fillStyle = "#7b8882";
    ctx.beginPath();
    ctx.moveTo(x - 24, y - 52);
    ctx.quadraticCurveTo(x, y - 70, x + 24, y - 52);
    ctx.closePath();
    ctx.fill();
  }

  // ---------- 8. PARTICLES & ATMOSPHERIC VIGNETTE ----------
  function updateAndDrawParticles(t) {
    // Koi movement
    for (const k of koiFish) {
      const cx = k.x < W / 2 ? 245 : 1035;
      const cy = 595;
      k.angle += Math.sin(t * 0.7 + k.tail) * 0.012;
      k.x += Math.cos(k.angle) * k.speed;
      k.y += Math.sin(k.angle) * k.speed * 0.65;
      const dx = (k.x - cx) / 145;
      const dy = (k.y - cy) / 42;
      if (dx * dx + dy * dy > 1) {
        k.angle = Math.atan2(cy - k.y, cx - k.x);
      }
    }

    // Falling blossom petals
    for (const pt of petals) {
      pt.x += pt.vx + Math.sin(t + pt.sway) * 0.35;
      pt.y += pt.vy;
      pt.rot += pt.vrot;
      if (pt.x > W + 20) pt.x = -20;
      if (pt.y > H + 20) {
        pt.y = -20;
        pt.x = (pt.x + 210) % W;
      }
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.size, pt.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Drifting golden spirit motes
    for (const m of motes) {
      const mx = m.x + Math.sin(t * m.speed + m.phase) * 18;
      const my = m.y + Math.cos(t * m.speed * 0.8 + m.phase) * 12;
      const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2 + m.phase));
      ctx.fillStyle = `rgba(255, 224, 138, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle cinematic edge vignette
    const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.28, W / 2, H / 2, W * 0.65);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(10, 12, 12, 0.38)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  function drawGardenTower(x, baseY) {
    ctx.save();
    ctx.translate(x, baseY);

    // Stone tower base
    const baseGrad = ctx.createLinearGradient(-34, -90, 34, 0);
    baseGrad.addColorStop(0, "#cfd8d3");
    baseGrad.addColorStop(1, "#6f8079");
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.moveTo(-36, 0);
    ctx.lineTo(-28, -56);
    ctx.lineTo(28, -56);
    ctx.lineTo(36, 0);
    ctx.closePath();
    ctx.fill();

    // Recessed vermilion arch window
    ctx.fillStyle = "#5c2019";
    ctx.beginPath();
    ctx.roundRect(-10, -40, 20, 26, [10, 10, 2, 2]);
    ctx.fill();
    ctx.strokeStyle = "#d9ae4e";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Jade viewing deck at top of tower
    ctx.fillStyle = "#5ba88e";
    ctx.fillRect(-38, -62, 76, 8);
    ctx.fillStyle = "#2b5e4f";
    ctx.fillRect(-38, -56, 76, 3);

    // Small upturned side eaves flanking the deck
    ctx.fillStyle = "#1f5a52";
    ctx.beginPath();
    ctx.moveTo(-48, -56);
    ctx.quadraticCurveTo(-36, -68, -28, -62);
    ctx.lineTo(28, -62);
    ctx.quadraticCurveTo(36, -68, 48, -56);
    ctx.closePath();
    ctx.fill();

    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawWindConnections(t) {
    ctx.save();
    for (const [aIdx, bIdx] of windConnections) {
      const a = anemometers[aIdx];
      const b = anemometers[bIdx];
      const ax = a.x;
      const ay = a.y - 72;
      const bx = b.x;
      const by = b.y - 72;

      const midX = (ax + bx) / 2;
      const midY = (ay + by) / 2 - (aIdx === 1 ? 36 : 18);

      const pairDiff = Math.abs(a.windSpeed - b.windSpeed);
      const pairBalanced = pairDiff <= 8;

      // Base translucent wind path arc
      ctx.strokeStyle = pairBalanced
        ? "rgba(130, 240, 198, 0.55)"
        : "rgba(245, 224, 152, 0.28)";
      ctx.lineWidth = pairBalanced ? 3.2 : 2;
      ctx.setLineDash([10, 10]);
      ctx.lineDashOffset = -t * (pairBalanced ? 72 : 40);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(midX, midY, bx, by);
      ctx.stroke();

      // Traveling wind spark pulse along each path
      ctx.setLineDash([]);
      const p = (t * (pairBalanced ? 0.55 : 0.35) + aIdx * 0.25) % 1;
      const inv = 1 - p;
      const sx = inv * inv * ax + 2 * inv * p * midX + p * p * bx;
      const sy = inv * inv * ay + 2 * inv * p * midY + p * p * by;

      ctx.fillStyle = pairBalanced ? "#c8ffea" : "#ffe69e";
      ctx.beginPath();
      ctx.arc(sx, sy, pairBalanced ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function updateAnemometers(dt) {
    let sumCos = 0;
    let sumSin = 0;

    for (const n of anemometers) {
      // Wind speed (0..100) responds to alignment between rotor angle and ambient breeze
      const alignment = 0.5 + 0.5 * Math.cos(n.angle - state.windAngle);
      n.windSpeed = Math.round(15 + alignment * 85);
      n.spinSpeed = 1.2 + (n.windSpeed / 100) * 6.2;
      n.rotorPhase += n.spinSpeed * dt;

      // Discover hidden nodes when swept by the rotating spotlight or approached by the player
      if (!n.discovered) {
        const nearPlayer = Math.hypot(player.x - n.x, player.y - n.y) < 125;
        const dx = n.x - W / 2;
        const dy = n.y - 46 - 178;
        const dist = Math.hypot(dx, dy);
        const angleToNode = Math.atan2(dy, dx);
        let diff = Math.abs(angleToNode - state.spotlightAngle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        const inSpotlight =
          state.mood === "night" && dist <= state.spotlightRange && diff <= state.spotlightSpread;

        if (inSpotlight || nearPlayer || state.mood !== "night") {
          n.discovered = true;
          rotationEffects.push({
            x: n.x,
            y: n.y - 72,
            life: 0,
            maxLife: 1.0,
            color: "#8cf0c8",
            deltaLabel: "NODE DISCOVERED!",
            isCardinal: true,
          });
        }
      }

      // Accumulate rotor vector to steer the garden's effective wind direction
      sumCos += Math.cos(n.angle);
      sumSin += Math.sin(n.angle);
    }

    const mag = Math.hypot(sumCos, sumSin) / anemometers.length;
    state.effectiveWindStrength = Math.max(0.25, mag);
    if (mag > 0.05) {
      state.effectiveWindAngle = Math.atan2(sumSin, sumCos);
    }

    const balancedCount = anemometers.filter(
      (n) => Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance
    ).length;
    state.balancedCount = balancedCount;
    state.balanced = balancedCount === anemometers.length;

    if (state.status === "playing") {
      if (state.balanced) {
        state.status = "won";
      } else {
        state.timeLeft = Math.max(0, state.timeLeft - dt);
        if (state.timeLeft <= 0) {
          state.status = "lost";
        }
      }
    }
  }

  function updateAndDrawWindStreams(dt, t) {
    const avgRatio =
      anemometers.reduce((acc, n) => acc + n.windSpeed, 0) / (anemometers.length * 100);
    const speedFactor = 0.45 + avgRatio * 1.25;
    const vx = Math.cos(state.effectiveWindAngle);
    const vy = Math.sin(state.effectiveWindAngle) * 0.45; // subtle vertical perspective

    ctx.save();
    for (const s of windStreams) {
      s.x += s.speed * speedFactor * vx * dt;
      s.y += s.speed * speedFactor * vy * dt;

      if (s.x > W + 140) s.x = -140;
      if (s.x < -140) s.x = W + 140;
      if (s.y > H - 40) s.y = 190;
      if (s.y < 160) s.y = H - 60;

      ctx.strokeStyle = state.balanced
        ? `rgba(176, 246, 218, ${(s.alpha * 1.35).toFixed(3)})`
        : `rgba(248, 242, 224, ${s.alpha.toFixed(3)})`;
      ctx.lineWidth = state.balanced ? 2.1 : 1.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      const segs = 10;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const px = s.x - vx * s.len * (1 - u);
        const py =
          s.y -
          vy * s.len * (1 - u) +
          Math.sin(t * 2.4 + s.phase + u * Math.PI * 2) * s.amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawWindGaugesAndStatus() {
    const panelW = 198;
    const panelH = 44;
    const layout = [
      { x: 22, y: 18, idx: 0 }, // WEST
      { x: 22, y: 68, idx: 1 }, // NW
      { x: W - panelW - 22, y: 18, idx: 2 }, // NE
      { x: W - panelW - 22, y: 68, idx: 3 }, // EAST
    ];

    for (const item of layout) {
      const { x, y, idx } = item;
      const node = anemometers[idx];
      const selected = state.selectedNodeIndex === idx;
      const pct = node.windSpeed / 100;
      const inTarget = Math.abs(node.windSpeed - state.targetWindSpeed) <= state.tolerance;

      ctx.save();
      ctx.fillStyle = "rgba(18, 15, 12, 0.72)";
      ctx.beginPath();
      ctx.roundRect(x, y, panelW, panelH, 9);
      ctx.fill();

      ctx.strokeStyle = inTarget
        ? "rgba(116, 232, 186, 0.9)"
        : selected
          ? "rgba(245, 208, 102, 0.88)"
          : "rgba(212, 175, 55, 0.35)";
      ctx.lineWidth = selected || inTarget ? 2 : 1;
      ctx.stroke();

      // Label & numeric wind speed (conceal hidden nodes until revealed by spotlight)
      const lit = isNodeIlluminated(node);
      ctx.fillStyle = "#f4e7c5";
      ctx.font = "bold 11px Georgia, serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      if (!node.discovered) {
        ctx.fillStyle = "rgba(244, 231, 197, 0.5)";
        ctx.fillText(`${idx + 1} · HIDDEN`, x + 12, y + 14);
        ctx.textAlign = "right";
        ctx.fillText("? / ?", x + panelW - 12, y + 14);
      } else {
        const tag = lit ? "☀" : "☾";
        ctx.fillText(`${idx + 1} · ${node.id} ${tag}${inTarget ? " ✓" : ""}`, x + 12, y + 14);
        ctx.fillStyle = inTarget ? "#8cf0c8" : lit ? "#f7d778" : "rgba(244, 231, 197, 0.6)";
        ctx.font = "bold 11px Georgia, serif";
        ctx.textAlign = "right";
        ctx.fillText(`${node.windSpeed} / ${state.targetWindSpeed}`, x + panelW - 12, y + 14);
      }

      // Gauge track
      const bx = x + 12;
      const by = y + 26;
      const bw = panelW - 24;
      const bh = 8;
      ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();

      // Target harmony zone highlight on track
      const zoneStart = Math.max(0, (state.targetWindSpeed - state.tolerance) / 100);
      const zoneEnd = Math.min(1, (state.targetWindSpeed + state.tolerance) / 100);
      ctx.fillStyle = "rgba(140, 240, 200, 0.28)";
      ctx.fillRect(bx + bw * zoneStart, by - 2, bw * (zoneEnd - zoneStart), bh + 4);

      // Gauge fill
      const fillGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      if (inTarget) {
        fillGrad.addColorStop(0, "#3ea884");
        fillGrad.addColorStop(1, "#8cf0c8");
      } else {
        fillGrad.addColorStop(0, "#4fa186");
        fillGrad.addColorStop(1, "#f2cf74");
      }
      ctx.fillStyle = fillGrad;
      ctx.beginPath();
      ctx.roundRect(bx, by, Math.max(8, bw * pct), bh, 4);
      ctx.fill();

      ctx.restore();
    }

    // Top-center status banner: Victory / Time Up / Live Countdown Timer
    const secs = Math.ceil(state.timeLeft);
    const mm = String(Math.floor(secs / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");
    const urgent = state.status === "playing" && state.timeLeft <= 10;

    if (state.status === "won") {
      const bw = 440;
      const bh = 42;
      const bx = (W - bw) / 2;
      const by = 22;

      ctx.save();
      ctx.fillStyle = "rgba(18, 42, 34, 0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 21);
      ctx.fill();
      ctx.strokeStyle = "rgba(140, 240, 200, 0.92)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#e8fff5";
      ctx.font = "bold 14px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`All Towers Balanced!  ·  Time Left: ${mm}:${ss}`, W / 2, by + bh / 2);
      ctx.restore();
    } else if (state.status === "lost") {
      const bw = 430;
      const bh = 42;
      const bx = (W - bw) / 2;
      const by = 22;

      ctx.save();
      ctx.fillStyle = "rgba(62, 18, 18, 0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 21);
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 130, 110, 0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#ffe8e2";
      ctx.font = "bold 14px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Time's Up!  ·  Click 'New Wind' to Retry", W / 2, by + bh / 2);
      ctx.restore();
    } else {
      const cx = W / 2;
      const cy = 42;
      const pulse = urgent ? 0.65 + 0.35 * Math.sin(state.time * 8) : 1;

      ctx.save();
      ctx.fillStyle = urgent ? "rgba(56, 20, 18, 0.85)" : "rgba(18, 15, 12, 0.74)";
      ctx.beginPath();
      ctx.roundRect(cx - 122, cy - 20, 244, 40, 20);
      ctx.fill();
      ctx.strokeStyle = urgent
        ? `rgba(245, 120, 100, ${pulse.toFixed(2)})`
        : "rgba(212, 175, 55, 0.45)";
      ctx.lineWidth = urgent ? 2 : 1.2;
      ctx.stroke();

      // Mini directional arrow
      ctx.save();
      ctx.translate(cx - 92, cy);
      ctx.rotate(state.effectiveWindAngle);
      ctx.strokeStyle = "#f2cf74";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(9, 0);
      ctx.lineTo(3, -5);
      ctx.moveTo(9, 0);
      ctx.lineTo(3, 5);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = urgent ? "#ffb0a0" : "#f4e7c5";
      ctx.font = "bold 12px Georgia, serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`BALANCED ${state.balancedCount}/4  ·  ${mm}:${ss}`, cx - 72, cy);
      ctx.restore();
    }
  }

  function drawAnemometerNode(node, isSelected, t) {
    const { x, y, angle, rotorPhase } = node;
    const deg = Math.round(((angle * 180) / Math.PI + 360) % 360);

    ctx.save();
    ctx.translate(x, y);

    // Selection glow ring on the ground
    if (isSelected) {
      const pulse = 0.65 + 0.35 * Math.sin(t * 4);
      ctx.strokeStyle = `rgba(245, 208, 102, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, 34, 12, 0, 0, Math.PI * 2);
      ctx.stroke();

      const halo = ctx.createRadialGradient(0, -34, 10, 0, -34, 58);
      halo.addColorStop(0, "rgba(116, 224, 186, 0.25)");
      halo.addColorStop(1, "rgba(116, 224, 186, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -34, 58, 0, Math.PI * 2);
      ctx.fill();
    }

    // Contact shadow
    ctx.fillStyle = "rgba(12, 24, 20, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 2, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Carved jade tablet pedestal
    const jadeGrad = ctx.createLinearGradient(-22, -46, 22, 0);
    jadeGrad.addColorStop(0, "#8ed8bc");
    jadeGrad.addColorStop(0.5, "#4fa186");
    jadeGrad.addColorStop(1, "#2a6955");
    ctx.fillStyle = jadeGrad;
    ctx.beginPath();
    ctx.roundRect(-22, -16, 44, 16, 4);
    ctx.fill();

    // Gold base trim
    ctx.fillStyle = "#d9ae4e";
    ctx.fillRect(-20, -4, 40, 3);

    // Standing beveled jade tablet face
    ctx.fillStyle = jadeGrad;
    ctx.beginPath();
    ctx.roundRect(-16, -48, 32, 34, 5);
    ctx.fill();
    ctx.strokeStyle = isSelected ? "#f7d778" : "#c7f2e1";
    ctx.lineWidth = isSelected ? 2 : 1.2;
    ctx.stroke();

    // Etched gold wind/compass glyph on the tablet
    ctx.strokeStyle = "rgba(247, 215, 120, 0.85)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, -31, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -31);
    ctx.lineTo(Math.cos(angle) * 7, -31 + Math.sin(angle) * 7);
    ctx.stroke();

    // Bronze vertical rotor mast
    ctx.fillStyle = "#6e5633";
    ctx.fillRect(-3, -72, 6, 26);
    ctx.fillStyle = "#d9ae4e";
    ctx.fillRect(-5, -50, 10, 4);

    // Directional wind-vane needle showing the node's rotation
    ctx.save();
    ctx.translate(0, -72);
    ctx.strokeStyle = "#f2cf74";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle) * 26, Math.sin(angle) * 10);
    ctx.stroke();
    // Arrowhead
    ctx.fillStyle = "#f2cf74";
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * 26, Math.sin(angle) * 10, 3, 0, Math.PI * 2);
    ctx.fill();

    // 3-cup spinning anemometer rotor (perspective ellipse)
    const armLen = 22;
    for (let i = 0; i < 3; i++) {
      const a = rotorPhase + (i * Math.PI * 2) / 3;
      const cx = Math.cos(a) * armLen;
      const cy = Math.sin(a) * 8;

      ctx.strokeStyle = "#c89d54";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(cx, cy);
      ctx.stroke();

      // Cup bowl
      ctx.fillStyle = Math.sin(a) >= 0 ? "#85d4b6" : "#3a7d68";
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e7be5e";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Rotor cap hub
    ctx.fillStyle = "#e7be5e";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Compact angle readout label
    if (isSelected) {
      ctx.fillStyle = "rgba(20, 16, 13, 0.78)";
      ctx.beginPath();
      ctx.roundRect(-38, -104, 76, 18, 9);
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 208, 102, 0.65)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#f7df99";
      ctx.font = "11px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${node.id} · ${deg}°`, 0, -95);
    }

    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawNightVisibilityOverlay(t) {
    if (state.mood !== "night") return;

    // Sweep the rotating spotlight smoothly across the terrace garden
    const originX = W / 2;
    const originY = 178; // top lantern beacon of the central imperial pavilion
    state.spotlightAngle = Math.PI / 2 + Math.sin(t * state.spotlightSpeed) * 1.15;

    lightCtx.clearRect(0, 0, W, H);
    lightCtx.fillStyle = "rgba(4, 7, 15, 0.84)";
    lightCtx.fillRect(0, 0, W, H);

    // Cut soft radial visibility pools & rotating spotlight cone out of the darkness mask
    lightCtx.globalCompositeOperation = "destination-out";

    const cutLight = (lx, ly, r, strength = 1) => {
      const g = lightCtx.createRadialGradient(lx, ly, r * 0.12, lx, ly, r);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lightCtx.fillStyle = g;
      lightCtx.beginPath();
      lightCtx.arc(lx, ly, r, 0, Math.PI * 2);
      lightCtx.fill();
    };

    // Rotating spotlight cone carving open a narrow section of the night garden
    const a1 = state.spotlightAngle - state.spotlightSpread;
    const a2 = state.spotlightAngle + state.spotlightSpread;
    const coneGrad = lightCtx.createRadialGradient(
      originX,
      originY,
      18,
      originX,
      originY,
      state.spotlightRange
    );
    coneGrad.addColorStop(0, "rgba(0,0,0,1)");
    coneGrad.addColorStop(0.7, "rgba(0,0,0,0.92)");
    coneGrad.addColorStop(1, "rgba(0,0,0,0)");
    lightCtx.fillStyle = coneGrad;
    lightCtx.beginPath();
    lightCtx.moveTo(originX, originY);
    lightCtx.arc(originX, originY, state.spotlightRange, a1, a2);
    lightCtx.closePath();
    lightCtx.fill();

    // Small personal glow around the player
    cutLight(player.x, player.y - 28, 110, 0.85);

    // Soft glow around the selected anemometer node ONLY once discovered
    const sel = anemometers[state.selectedNodeIndex];
    if (sel && sel.discovered) cutLight(sel.x, sel.y - 46, 85, 0.7);

    // Subtle beacon halo at the spotlight origin
    cutLight(originX, originY, 72, 0.9);

    lightCtx.globalCompositeOperation = "source-over";
    ctx.drawImage(lightCanvas, 0, 0);

    // Additive warm volumetric beam tint for the rotating spotlight
    ctx.save();
    const beamTint = ctx.createRadialGradient(
      originX,
      originY,
      12,
      originX,
      originY,
      state.spotlightRange
    );
    beamTint.addColorStop(0, "rgba(255, 232, 168, 0.28)");
    beamTint.addColorStop(0.6, "rgba(255, 218, 138, 0.08)");
    beamTint.addColorStop(1, "rgba(255, 218, 138, 0)");
    ctx.fillStyle = beamTint;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.arc(originX, originY, state.spotlightRange, a1, a2);
    ctx.closePath();
    ctx.fill();
    // Subtle repositioning guide arrow toward the nearest unbalanced node
    if (state.status === "playing" && !state.balanced) {
      let targetNode = null;
      let bestDist = Infinity;
      for (const n of anemometers) {
        const isBal = Math.abs(n.windSpeed - state.targetWindSpeed) <= state.tolerance;
        if (!isBal) {
          const d = Math.hypot(player.x - n.x, player.y - n.y);
          if (d < bestDist) {
            bestDist = d;
            targetNode = n;
          }
        }
      }
      if (targetNode && bestDist > 90) {
        const a = Math.atan2(targetNode.y - player.y, targetNode.x - player.x);
        const stressed = counterweights.some((cw) => cw.crackLevel >= 0.35);
        ctx.save();
        ctx.translate(Math.cos(a) * 32, -22 + Math.sin(a) * 20);
        ctx.rotate(a);
        ctx.fillStyle = stressed ? "#ff9970" : "#f7d778";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ---------- MAIN RENDER LOOP ----------
  let lastTime = 0;

  function render(now) {
    const dt = lastTime ? Math.min(0.05, (now - lastTime) * 0.001) : 0;
    lastTime = now;
    state.time = now * 0.001;
    const t = state.time;
    const p = getPalette();

    updatePlayer(dt);
    updateAnemometers(dt);
    updateCounterweights(dt);

    drawSkyAndMountains(p, t);
    drawCourtyardBase(p);

    // Midground bamboo groves behind terrace edges
    drawBambooCluster(105, 420, 6, t, 1);
    drawBambooCluster(1175, 420, 6, t, -1);

    drawImperialPavilion(t);
    drawJadeTerrace();

    // Garden wind towers hosting the outer hidden NW and NE anemometer nodes
    drawGardenTower(160, 444);
    drawGardenTower(1120, 444);

    drawPonds(p, t);
    drawStonePathways();

    // Decorative bonsai planters flanking the pavilion terrace steps
    drawBonsaiPlanter(W / 2 - 148, 492);
    drawBonsaiPlanter(W / 2 + 148, 492);

    // Depth-sorted anemometer nodes, player, and foreground stone lanterns
    const drawables = [
      { y: anemometers[0].y, draw: () => drawAnemometerNode(anemometers[0], state.selectedNodeIndex === 0, t) },
      { y: anemometers[1].y, draw: () => drawAnemometerNode(anemometers[1], state.selectedNodeIndex === 1, t) },
      { y: anemometers[2].y, draw: () => drawAnemometerNode(anemometers[2], state.selectedNodeIndex === 2, t) },
      { y: anemometers[3].y, draw: () => drawAnemometerNode(anemometers[3], state.selectedNodeIndex === 3, t) },
      { y: 562, draw: () => drawForegroundStoneLantern(470, 562) },
      { y: 562, draw: () => drawForegroundStoneLantern(810, 562) },
      { y: counterweights[0].y, draw: () => drawCounterweight(counterweights[0], t) },
      { y: counterweights[1].y, draw: () => drawCounterweight(counterweights[1], t) },
      { y: player.y, draw: () => drawPlayer() },
    ];
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) item.draw();

    // Visible wind paths linking the four anemometer nodes
    drawWindConnections(t);

    // Foreground framing blossom trees
    drawBlossomTree(68, 565, 1);
    drawBlossomTree(W - 68, 565, -1);

    updateAndDrawWindStreams(dt, t);
    updateAndDrawRotationEffects(dt);
    drawCrackParticles();
    updateAndDrawParticles(t);
    drawNightVisibilityOverlay(t);
    drawWindGaugesAndStatus();

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
})();
