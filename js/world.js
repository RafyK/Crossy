/**
 * Procedural Crossy Road world generator & simulation.
 * Generates grass meadows, multi-lane roads, rivers (logs & lilypads),
 * railroads with warning lights & express trains, collectible coins, and crew cameos.
 */

(function (CC) {
const PLAY_MIN_X = -6;
const PLAY_MAX_X = 6;
const WORLD_MIN_X = -13;
const WORLD_MAX_X = 13;

const CAR_PALETTES = [
  { body: '#ff4f5e', roof: '#ff8a94', type: 'sedan', length: 1.55 },
  { body: '#ffca28', roof: '#ffe082', type: 'taxi', length: 1.55 },
  { body: '#3b82f6', roof: '#93c5fd', type: 'sedan', length: 1.55 },
  { body: '#a855f7', roof: '#d8b4fe', type: 'sport', length: 1.5 },
  { body: '#10b981', roof: '#6ee7b7', type: 'suv', length: 1.75 },
  { body: '#f97316', roof: '#fdba74', type: 'truck', length: 2.55 },
  { body: '#ef4444', roof: '#ffffff', type: 'bus', length: 2.95 },
  { body: '#06b6d4', roof: '#a5f3fc', type: 'van', length: 1.95 },
];

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function randInt(min, max) {
  return Math.floor(rand(min, max + 1));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

class World {
  constructor() {
    this.lanes = new Map();
    this.maxGeneratedRow = -10;
    this.lastBiome = 'grass';
    this.biomeStreak = 0;
    this.lastRiverDir = 1;
    this.particles = [];
    this.floatingTexts = [];
    this.blastEffects = [];
    this.barkEffects = [];
    this.droppedProps = [];
    this.lastPowerUpRow = 0;
    this.reset();
  }

  reset() {
    this.lanes.clear();
    this.particles = [];
    this.floatingTexts = [];
    this.blastEffects = [];
    this.barkEffects = [];
    this.droppedProps = [];
    this.lastPowerUpRow = 0;
    this.maxGeneratedRow = -8;
    this.lastBiome = 'grass';
    this.biomeStreak = 0;
    this.lastRiverDir = 1;

    // Starting safe meadow (rows -7 to +2)
    for (let y = -7; y <= 2; y++) {
      this.lanes.set(y, this.createGrassLane(y, y >= -1 && y <= 2));
      this.maxGeneratedRow = y;
    }

    // Generate initial horizon ahead
    this.ensureRowsUpTo(34);
  }

  ensureRowsUpTo(targetRow, crewIds = [], activeId = null) {
    while (this.maxGeneratedRow < targetRow) {
      const nextY = this.maxGeneratedRow + 1;
      const lane = this.generateNextLane(nextY, crewIds, activeId);
      this.lanes.set(nextY, lane);
      this.maxGeneratedRow = nextY;
    }

    // Prune far-behind lanes to keep memory flat
    const cutoff = targetRow - 52;
    for (const y of this.lanes.keys()) {
      if (y < cutoff) this.lanes.delete(y);
    }
  }

  generateNextLane(y, crewIds, activeId) {
    const difficulty = Math.min(1, Math.max(0, y / 120));

    // Decide biome transitions with natural Crossy Road clusters
    let biome = this.lastBiome;
    const maxStreak =
      biome === 'grass' ? randInt(1, 2)
      : biome === 'road' ? randInt(2, 4 + Math.floor(difficulty * 2))
      : biome === 'river' ? randInt(2, 4)
      : 1; // rail usually 1 or 2

    if (this.biomeStreak >= maxStreak) {
      const roll = Math.random();
      if (this.lastBiome !== 'grass' && roll < 0.34) {
        biome = 'grass';
      } else if (roll < 0.64) {
        biome = 'road';
      } else if (roll < 0.88) {
        biome = 'river';
      } else {
        biome = y > 6 ? 'rail' : 'road';
      }
      this.biomeStreak = 1;
    } else {
      this.biomeStreak++;
    }
    this.lastBiome = biome;

    if (biome === 'grass') return this.createGrassLane(y, false, crewIds, activeId);
    if (biome === 'road') return this.createRoadLane(y, difficulty, crewIds, activeId);
    if (biome === 'river') return this.createRiverLane(y, difficulty);
    return this.createRailLane(y, difficulty);
  }

  createGrassLane(y, isSpawnSafe = false, crewIds = [], activeId = null) {
    const obstacles = new Map();
    const flowers = [];
    const cameos = [];

    // Dense forest walls outside playable zone
    for (let x = WORLD_MIN_X; x <= WORLD_MAX_X; x++) {
      if (x < PLAY_MIN_X || x > PLAY_MAX_X) {
        if (Math.random() < 0.78) {
          obstacles.set(x, {
            kind: Math.random() < 0.82 ? 'tree' : 'rock',
            variant: randInt(0, 2),
            height: rand(1.1, 1.8),
          });
        }
      } else if (!isSpawnSafe) {
        // Keep guaranteed walkable path around center/random gaps
        if (Math.random() < 0.22) {
          obstacles.set(x, {
            kind: Math.random() < 0.7 ? 'tree' : Math.random() < 0.6 ? 'rock' : 'bush',
            variant: randInt(0, 2),
            height: rand(0.95, 1.55),
          });
        }
      } else if (y < 0 && Math.abs(x) > 2 && Math.random() < 0.4) {
        obstacles.set(x, {
          kind: 'tree',
          variant: randInt(0, 2),
          height: rand(1.1, 1.6),
        });
      }

      if (!obstacles.has(x) && Math.random() < 0.16) {
        flowers.push({
          x: x + rand(-0.28, 0.28),
          yOffset: rand(-0.24, 0.24),
          color: pick(['#fff176', '#ff80ab', '#ffffff', '#80d8ff']),
        });
      }
    }

    // Ensure at least 4 open tiles in the playable corridor so player is never walled off
    let openCount = 0;
    for (let x = PLAY_MIN_X; x <= PLAY_MAX_X; x++) {
      if (!obstacles.has(x)) openCount++;
    }
    if (openCount < 4) {
      for (let x = -2; x <= 2; x++) obstacles.delete(x);
    }

    // Spawn a coin or special-power upgrade pickup occasionally
    let coin = null;
    let powerUp = null;
    if (!isSpawnSafe && y > 2) {
      const openXs = [];
      for (let x = PLAY_MIN_X + 1; x <= PLAY_MAX_X - 1; x++) {
        if (!obstacles.has(x)) openXs.push(x);
      }
      if (openXs.length > 0) {
        if (y - this.lastPowerUpRow >= 4 && Math.random() < 0.26) {
          powerUp = {
            x: pick(openXs),
            kind: Math.random() < 0.55 ? 'radius' : 'cooldown',
            collected: false,
            bobPhase: Math.random() * Math.PI * 2,
          };
          this.lastPowerUpRow = y;
        } else if (Math.random() < 0.25) {
          coin = { x: pick(openXs), collected: false, bobPhase: Math.random() * Math.PI * 2 };
        }
      }
    }

    // Occasional waving crew cameo standing on a safe edge tile
    const otherCrew = crewIds.filter((id) => id !== activeId);
    if (!isSpawnSafe && y > 3 && otherCrew.length > 0 && Math.random() < 0.24) {
      const sideX = Math.random() < 0.5 ? PLAY_MIN_X : PLAY_MAX_X;
      if (!obstacles.has(sideX)) {
        cameos.push({
          x: sideX,
          charId: pick(otherCrew),
          wavePhase: Math.random() * Math.PI * 2,
        });
      }
    }

    return {
      y,
      type: 'grass',
      shade: y % 2 === 0 ? 0 : 1,
      obstacles,
      flowers,
      coin,
      powerUp,
      cameos,
    };
  }

  createRoadLane(y, difficulty, crewIds = [], activeId = null) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const isHeavy = Math.random() < 0.28;
    const speed = (isHeavy ? rand(2.1, 3.3) : rand(3.1, 5.2)) * (1 + difficulty * 0.45);
    const vehicles = [];
    const otherCrew = crewIds.filter((id) => id !== activeId);

    const spacing = isHeavy ? rand(6.2, 8.8) : rand(4.8, 7.6);
    const count = Math.max(2, Math.floor((WORLD_MAX_X - WORLD_MIN_X + 6) / spacing));
    let cursor = WORLD_MIN_X - 2 + rand(0, spacing * 0.6);

    for (let i = 0; i < count; i++) {
      const spec = isHeavy
        ? pick(CAR_PALETTES.filter((p) => p.length >= 2.2))
        : pick(CAR_PALETTES.filter((p) => p.length < 2.2));
      vehicles.push({
        x: cursor,
        length: spec.length,
        type: spec.type,
        body: spec.body,
        roof: spec.roof,
        driverId: otherCrew.length > 0 && Math.random() < 0.45 ? pick(otherCrew) : null,
      });
      cursor += spacing + rand(-0.6, 1.2);
    }

    let coin = null;
    let powerUp = null;
    if (y > 3 && y - this.lastPowerUpRow >= 5 && Math.random() < 0.16) {
      powerUp = {
        x: randInt(PLAY_MIN_X + 1, PLAY_MAX_X - 1),
        kind: Math.random() < 0.55 ? 'radius' : 'cooldown',
        collected: false,
        bobPhase: Math.random() * 6,
      };
      this.lastPowerUpRow = y;
    } else if (Math.random() < 0.16) {
      coin = { x: randInt(PLAY_MIN_X + 1, PLAY_MAX_X - 1), collected: false, bobPhase: Math.random() * 6 };
    }

    return {
      y,
      type: 'road',
      dir,
      speed,
      vehicles,
      coin,
      powerUp,
    };
  }

  createRiverLane(y, difficulty) {
    // 25% chance of calm lilypad stream (only if previous wasn't lilypad)
    const prev = this.lanes.get(y - 1);
    const isLilypad = (!prev || prev.type !== 'river' || !prev.isLilypad) && Math.random() < 0.28;

    if (isLilypad) {
      const pads = new Set();
      // Place 4 to 6 lily pads across the playable area, guaranteeing at least one near center
      const padCount = randInt(4, 6);
      pads.add(randInt(-2, 2));
      while (pads.size < padCount) {
        pads.add(randInt(PLAY_MIN_X, PLAY_MAX_X));
      }
      let coin = null;
      if (Math.random() < 0.35) {
        const arr = Array.from(pads);
        coin = { x: pick(arr), collected: false, bobPhase: Math.random() * 6 };
      }
      return {
        y,
        type: 'river',
        isLilypad: true,
        dir: 0,
        speed: 0,
        pads,
        logs: [],
        coin,
      };
    }

    // Alternate river log directions so hopping across feels rhythmic & fair
    this.lastRiverDir = -this.lastRiverDir;
    const dir = this.lastRiverDir;
    const speed = rand(1.6, 2.9) * (1 + difficulty * 0.32);
    const logLen = pick([2.4, 3.0, 3.4]);
    const gap = rand(2.6, 4.1);
    const logs = [];

    let cursor = WORLD_MIN_X - 2 + rand(0, 3);
    while (cursor < WORLD_MAX_X + 4) {
      logs.push({
        x: cursor,
        length: logLen,
      });
      cursor += logLen + gap + rand(-0.4, 0.8);
    }

    return {
      y,
      type: 'river',
      isLilypad: false,
      dir,
      speed,
      pads: null,
      logs,
      coin: null,
    };
  }

  createRailLane(y, difficulty) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    return {
      y,
      type: 'rail',
      dir,
      trainSpeed: 28 + difficulty * 10,
      trainLength: 10.5,
      state: 'idle', // 'idle' -> 'warning' -> 'passing'
      timer: rand(1.2, 4.2),
      warningDuration: 1.45,
      trainX: dir > 0 ? WORLD_MIN_X - 16 : WORLD_MAX_X + 16,
      bellPulse: 0,
      coin: Math.random() < 0.25
        ? { x: randInt(PLAY_MIN_X + 1, PLAY_MAX_X - 1), collected: false, bobPhase: Math.random() * 6 }
        : null,
    };
  }

  update(dt, playerY, sound, isFrozen = false) {
    const span = WORLD_MAX_X - WORLD_MIN_X + 10;
    const wrapMin = WORLD_MIN_X - 5;
    const wrapMax = WORLD_MAX_X + 5;

    if (!isFrozen) {
      for (const lane of this.lanes.values()) {
        if (lane.type === 'road') {
          const delta = lane.dir * lane.speed * dt;
          for (const v of lane.vehicles) {
            v.x += delta;
            if (lane.dir > 0 && v.x - v.length / 2 > wrapMax) {
              v.x -= span;
            } else if (lane.dir < 0 && v.x + v.length / 2 < wrapMin) {
              v.x += span;
            }
          }
        } else if (lane.type === 'river' && !lane.isLilypad) {
          const delta = lane.dir * lane.speed * dt;
          for (const log of lane.logs) {
            log.x += delta;
            if (lane.dir > 0 && log.x - log.length / 2 > wrapMax) {
              log.x -= span;
            } else if (lane.dir < 0 && log.x + log.length / 2 < wrapMin) {
              log.x += span;
            }
          }
        } else if (lane.type === 'rail') {
          if (lane.state === 'idle') {
            lane.timer -= dt;
            if (lane.timer <= 0) {
              lane.state = 'warning';
              lane.timer = lane.warningDuration;
              lane.bellPulse = 0;
            }
          } else if (lane.state === 'warning') {
            lane.timer -= dt;
            lane.bellPulse += dt;
            if (lane.bellPulse >= 0.34) {
              lane.bellPulse = 0;
              if (Math.abs(lane.y - playerY) <= 7 && sound) {
                sound.playTrainBell();
              }
            }
            if (lane.timer <= 0) {
              lane.state = 'passing';
              lane.trainX = lane.dir > 0
                ? WORLD_MIN_X - lane.trainLength / 2 - 2
                : WORLD_MAX_X + lane.trainLength / 2 + 2;
              if (Math.abs(lane.y - playerY) <= 8 && sound) {
                sound.playTrainWhoosh();
              }
            }
          } else if (lane.state === 'passing') {
            lane.trainX += lane.dir * lane.trainSpeed * dt;
            const pastEnd =
              (lane.dir > 0 && lane.trainX - lane.trainLength / 2 > WORLD_MAX_X + 6) ||
              (lane.dir < 0 && lane.trainX + lane.trainLength / 2 < WORLD_MIN_X - 6);
            if (pastEnd) {
              lane.state = 'idle';
              lane.timer = rand(2.6, 5.4);
            }
          }
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= p.gravity * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz *= -0.3;
      }
    }

    // Update floating score/coin popups
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.z += dt * 1.4;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    // Update blaster shockwave effects
    for (let i = this.blastEffects.length - 1; i >= 0; i--) {
      const b = this.blastEffects[i];
      b.life -= dt;
      if (b.life <= 0) this.blastEffects.splice(i, 1);
    }

    // Update Loafy's / Taylor's sonic freeze rings
    for (let i = this.barkEffects.length - 1; i >= 0; i--) {
      const bk = this.barkEffects[i];
      bk.life -= dt;
      if (bk.life <= 0) this.barkEffects.splice(i, 1);
    }

    // Update dropped props (Vini Jr.'s slowly rolling soccer ball, Taylor's dropped mic)
    for (let i = this.droppedProps.length - 1; i >= 0; i--) {
      const prop = this.droppedProps[i];
      prop.age += dt;
      prop.x += prop.vx * dt;
      prop.y += prop.vy * dt;
      prop.z += prop.vz * dt;
      prop.vz -= prop.gravity * dt;

      if (prop.z <= prop.groundZ) {
        prop.z = prop.groundZ;
        if (Math.abs(prop.vz) > 0.45) {
          prop.vz = -prop.vz * prop.bounce;
        } else {
          prop.vz = 0;
        }
        // Apply rolling / sliding friction once touching the ground
        const drag = Math.pow(prop.groundFriction, dt * 60);
        prop.vx *= drag;
        prop.vy *= drag;
        if (prop.kind === 'mic') {
          prop.rotVel *= Math.pow(0.84, dt * 60);
          if (Math.abs(prop.vx) < 0.04) {
            prop.vx = 0;
            prop.vy = 0;
            prop.rotVel = 0;
          }
        }
      }

      if (prop.kind === 'ball') {
        prop.rot += prop.vx * dt * 4.5;
      } else {
        prop.rot += prop.rotVel * dt;
      }
    }
  }

  /**
   * Dad's Car Blaster / Vini Jr.'s Super Ball Strike:
   * - Base: obliterates cars in 1st row ahead (playerRow + 1) within radius.
   * - Upgraded (radiusLevel >= 1): reaches 2nd row ahead (playerRow + 2), expands
   *   horizontal radius, and also obliterates obstacles (trees/rocks/bushes)!
   */
  fireBlaster(originX, originY, radiusLevel, variant = 'gun') {
    const baseRow = Math.round(originY);
    const maxRowsAhead = radiusLevel >= 1 ? 2 : 1;
    const radius = 1.65 + radiusLevel * 0.85;
    const hitsObstacles = radiusLevel >= 1;

    let destroyedCars = 0;
    let destroyedObstacles = 0;

    for (let r = 1; r <= maxRowsAhead; r++) {
      const rowY = baseRow + r;
      const lane = this.lanes.get(rowY);
      if (!lane) continue;

      if (lane.type === 'road') {
        for (let i = lane.vehicles.length - 1; i >= 0; i--) {
          const v = lane.vehicles[i];
          const carHalf = v.length * 0.5;
          if (Math.abs(v.x - originX) <= radius + carHalf) {
            lane.vehicles.splice(i, 1);
            destroyedCars++;
            this.spawnParticles(v.x, rowY, 0.45, v.body, 16, 4.4);
            this.spawnParticles(v.x, rowY, 0.55, '#ffde59', 12, 3.8);
            this.spawnParticles(v.x, rowY, 0.4, '#ff5e3a', 10, 3.2);
            this.spawnFloatingText(v.x, rowY, variant === 'ball' ? 'GOLAZO!' : 'BOOM!', '#ff8c24');
          }
        }
      } else if (hitsObstacles && lane.type === 'grass') {
        for (const [ox, obs] of Array.from(lane.obstacles.entries())) {
          if (ox >= PLAY_MIN_X && ox <= PLAY_MAX_X && Math.abs(ox - originX) <= radius) {
            lane.obstacles.delete(ox);
            destroyedObstacles++;
            const debrisColor = obs.kind === 'rock' ? '#94a3b8' : '#34c759';
            this.spawnParticles(ox, rowY, 0.45, debrisColor, 14, 3.6);
            this.spawnParticles(ox, rowY, 0.35, '#8b5a2b', 8, 2.8);
            this.spawnFloatingText(ox, rowY, 'SMASH!', '#ffde59');
          }
        }
      }
    }

    // Visual blast cone / super-ball trajectory
    this.blastEffects.push({
      originX,
      originY: baseRow,
      maxRowsAhead,
      radius,
      variant,
      life: 0.42,
      maxLife: 0.42,
    });

    return { destroyedCars, destroyedObstacles, totalDestroyed: destroyedCars + destroyedObstacles };
  }

  triggerBarkFreeze(originX, originY, variant = 'bark') {
    this.barkEffects.push({
      x: originX,
      y: originY,
      variant,
      life: 0.68,
      maxLife: 0.68,
    });
    if (variant === 'highnote') {
      this.spawnParticles(originX, originY, 0.55, '#7dd3fc', 16, 4.0);
      this.spawnParticles(originX, originY, 0.6, '#ffffff', 12, 3.4);
      this.spawnFloatingText(originX, originY, '♪ HIGH NOTE!! ❄️', '#bae6fd');
    } else {
      this.spawnParticles(originX, originY, 0.5, '#7dd3fc', 16, 4.2);
      this.spawnParticles(originX, originY, 0.55, '#ffffff', 12, 3.4);
      this.spawnFloatingText(originX, originY, 'WOOF!! ❄️', '#bae6fd');
    }
  }

  spawnDroppedProp(kind, x, y, dir = 1) {
    if (kind === 'ball') {
      // Vini Jr.'s soccer ball pops free and slowly rolls away across the road!
      this.droppedProps.push({
        kind: 'ball',
        x: x + dir * 0.25,
        y: y + 0.05,
        z: 0.32,
        vx: dir * 1.45,
        vy: 0.08,
        vz: 1.7,
        gravity: 9.5,
        bounce: 0.48,
        groundZ: 0.14,
        groundFriction: 0.986, // rolls slowly and smoothly away!
        rot: 0,
        rotVel: 0,
        age: 0,
      });
    } else if (kind === 'mic') {
      // Taylor Swift's microphone slips out of her hand and clatters onto the pavement!
      this.droppedProps.push({
        kind: 'mic',
        x: x + 0.3,
        y: y + 0.06,
        z: 0.65,
        vx: 0.85,
        vy: -0.14,
        vz: 2.3,
        gravity: 11.5,
        bounce: 0.34,
        groundZ: 0.08,
        groundFriction: 0.86,
        rot: -0.4,
        rotVel: 7.5,
        age: 0,
      });
    }
  }

  isBlocked(x, y) {
    if (x < PLAY_MIN_X || x > PLAY_MAX_X) return true;
    const lane = this.lanes.get(y);
    if (!lane) return false;
    if (lane.type === 'grass' && lane.obstacles.has(x)) return true;
    return false;
  }

  /**
   * Returns log object if player at (x, y) is safely supported on a moving log, or null.
   */
  getSupportingLog(x, y) {
    const lane = this.lanes.get(Math.round(y));
    if (!lane || lane.type !== 'river' || lane.isLilypad) return null;
    for (const log of lane.logs) {
      if (Math.abs(x - log.x) <= log.length * 0.5 + 0.16) {
        return { log, lane };
      }
    }
    return null;
  }

  isOnLilypad(x, y) {
    const lane = this.lanes.get(Math.round(y));
    if (!lane || lane.type !== 'river' || !lane.isLilypad) return false;
    return lane.pads.has(Math.round(x));
  }

  spawnParticles(x, y, z, color, count = 10, speed = 2.6) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = rand(0.4, speed);
      this.particles.push({
        x,
        y,
        z: z + rand(0.05, 0.25),
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag * 0.5,
        vz: rand(1.4, 4.2),
        gravity: 11,
        size: rand(4, 9),
        color,
        life: rand(0.32, 0.65),
        maxLife: 0.65,
      });
    }
  }

  spawnFloatingText(x, y, text, color = '#ffde59') {
    this.floatingTexts.push({
      x,
      y,
      z: 1.1,
      text,
      color,
      life: 0.8,
      maxLife: 0.8,
    });
  }
}

CC.world = { PLAY_MIN_X, PLAY_MAX_X, WORLD_MIN_X, WORLD_MAX_X, World };
})(window.CrossyCrew = window.CrossyCrew || {});
