/**
 * 2.5D Isometric Voxel Canvas Renderer for Crossy Crew.
 * Renders extruded lanes, 3D voxel cars/trucks/trains/trees/logs, dynamic shadows,
 * particles, and 3 custom Photo Character styles: Bobblehead, Standee, and Photo Cube.
 */

(function (CC) {
const { WORLD_MIN_X, WORLD_MAX_X } = CC.world;

// Isometric basis vectors (classic Crossy Road tilt)
// +x = right along lane, +y = forward up-screen, +z = straight up
const BASIS = {
  xx: 52,
  xy: 11,
  yx: 17,
  yy: -41,
  zz: -44,
};

function darken(hex, factor = 0.78) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.scale = 1;
    this.imageCache = new Map(); // charId -> { img, src }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Ensure full playable width (-6.5..+6.5 + visible left/right borders) ALWAYS fits on narrow phones!
    const fitWidthScale = rect.width / (14.4 * 52);
    const fitHeightScale = rect.height / 660;
    this.scale = Math.max(0.42, Math.min(1.18, Math.min(fitWidthScale, fitHeightScale)));
  }

  getCachedPhoto(charObj) {
    if (!charObj) return null;
    const src = charObj.croppedDataUrl || charObj.photoDataUrl;
    if (!src) return null;
    const hit = this.imageCache.get(charObj.id);
    if (hit && hit.src === src) {
      return hit.img.complete && hit.img.naturalWidth > 0 ? hit.img : null;
    }
    const img = new Image();
    img.src = src;
    this.imageCache.set(charObj.id, { img, src });
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  project(wx, wy, wz, camX, camY) {
    const dx = wx - camX;
    const dy = wy - camY;
    const s = this.scale;
    const cx = this.width * 0.5;
    const cy = this.height * 0.56;
    return {
      x: cx + (dx * BASIS.xx + dy * BASIS.yx) * s,
      y: cy + (dx * BASIS.xy + dy * BASIS.yy + wz * BASIS.zz) * s,
    };
  }

  /**
   * Draw an axis-aligned 3D isometric box from [x0..x1], [y0..y1], [z0..z1].
   */
  drawIsoBox(ctx, x0, y0, z0, x1, y1, z1, topColor, frontColor, sideColor, camX, camY) {
    // Top face corners (at z1)
    const tA = this.project(x0, y0, z1, camX, camY);
    const tB = this.project(x1, y0, z1, camX, camY);
    const tC = this.project(x1, y1, z1, camX, camY);
    const tD = this.project(x0, y1, z1, camX, camY);

    // Bottom visible corners (at z0)
    const bA = this.project(x0, y0, z0, camX, camY);
    const bB = this.project(x1, y0, z0, camX, camY);
    const bC = this.project(x1, y1, z0, camX, camY);

    // Front face (y = y0)
    ctx.fillStyle = frontColor;
    ctx.beginPath();
    ctx.moveTo(tA.x, tA.y);
    ctx.lineTo(tB.x, tB.y);
    ctx.lineTo(bB.x, bB.y);
    ctx.lineTo(bA.x, bA.y);
    ctx.closePath();
    ctx.fill();

    // Right side face (x = x1)
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    ctx.moveTo(tB.x, tB.y);
    ctx.lineTo(tC.x, tC.y);
    ctx.lineTo(bC.x, bC.y);
    ctx.lineTo(bB.x, bB.y);
    ctx.closePath();
    ctx.fill();

    // Top face (z = z1)
    ctx.fillStyle = topColor;
    ctx.beginPath();
    ctx.moveTo(tA.x, tA.y);
    ctx.lineTo(tB.x, tB.y);
    ctx.lineTo(tC.x, tC.y);
    ctx.lineTo(tD.x, tD.y);
    ctx.closePath();
    ctx.fill();
  }

  renderWorld(world, player, camX, camY, timeSec, crewMap, cameosEnabled, powerState = null) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Sky/horizon backdrop fill
    ctx.fillStyle = '#7ad462';
    ctx.fillRect(0, 0, this.width, this.height);

    // Optional screen shake on blaster firing
    const shakeAmt = powerState && powerState.shake > 0 ? powerState.shake * 7 * this.scale : 0;
    ctx.save();
    if (shakeAmt > 0.1) {
      ctx.translate((Math.random() * 2 - 1) * shakeAmt, (Math.random() * 2 - 1) * shakeAmt);
    }

    const minRow = Math.floor(camY) - 10;
    const maxRow = Math.floor(camY) + 20;

    // 1) Draw terrain strip bases back-to-front (high y -> low y)
    for (let y = maxRow; y >= minRow; y--) {
      const lane = world.lanes.get(y);
      if (!lane) continue;
      this.drawLaneBase(ctx, lane, camX, camY, timeSec);
    }

    // 1a) Draw visible lower danger boundary (camera catch border!)
    if (powerState && powerState.showLowerBorder) {
      this.drawLowerDangerBorder(ctx, camX, camY, timeSec);
    }

    // 1b) Draw subtle aiming zone indicator when Dad/Vini obliterate power is ready
    if (powerState && powerState.hasBlaster && powerState.ready && !player.hidden && !player.squished) {
      this.drawBlasterAimZone(ctx, player.x, Math.round(player.y), powerState.radiusLevel, timeSec, camX, camY);
    }

    // 2) Draw all 3D objects per row back-to-front, sorted by ascending x within each row
    const playerRow = Math.round(player.y);

    for (let y = maxRow; y >= minRow; y--) {
      const lane = world.lanes.get(y);
      const drawList = [];

      if (lane) {
        if (lane.type === 'grass') {
          for (const [ox, obs] of lane.obstacles.entries()) {
            drawList.push({ sortX: ox, fn: () => this.drawObstacle(ctx, ox, y, obs, camX, camY) });
          }
          if (cameosEnabled && lane.cameos) {
            for (const cameo of lane.cameos) {
              const charObj = crewMap.get(cameo.charId);
              if (charObj) {
                drawList.push({
                  sortX: cameo.x,
                  fn: () => this.drawBystanderCameo(ctx, cameo.x, y, charObj, timeSec + cameo.wavePhase, camX, camY),
                });
              }
            }
          }
        } else if (lane.type === 'road') {
          for (const v of lane.vehicles) {
            drawList.push({
              sortX: v.x,
              fn: () => this.drawVehicle(ctx, v, lane, camX, camY, crewMap, cameosEnabled),
            });
          }
        } else if (lane.type === 'river') {
          if (lane.isLilypad) {
            for (const px of lane.pads) {
              drawList.push({
                sortX: px - 0.5,
                fn: () => this.drawLilypad(ctx, px, y, timeSec, camX, camY),
              });
            }
          } else {
            for (const log of lane.logs) {
              drawList.push({
                sortX: log.x - 0.5,
                fn: () => this.drawLog(ctx, log, y, camX, camY),
              });
            }
          }
        } else if (lane.type === 'rail') {
          // Crossing signal poles on playable edges
          drawList.push({
            sortX: -6.7,
            fn: () => this.drawRailSignal(ctx, -6.7, y, lane, timeSec, camX, camY),
          });
          drawList.push({
            sortX: 6.7,
            fn: () => this.drawRailSignal(ctx, 6.7, y, lane, timeSec, camX, camY),
          });
          if (lane.state === 'passing') {
            drawList.push({
              sortX: lane.trainX,
              fn: () => this.drawTrain(ctx, lane, camX, camY),
            });
          }
        }

        // Coin on lane
        if (lane.coin && !lane.coin.collected) {
          drawList.push({
            sortX: lane.coin.x,
            fn: () => this.drawCoin(ctx, lane.coin.x, y, lane.coin.bobPhase + timeSec * 4, camX, camY),
          });
        }

        // Power-up orb on lane
        if (lane.powerUp && !lane.powerUp.collected) {
          drawList.push({
            sortX: lane.powerUp.x,
            fn: () => this.drawPowerUp(ctx, lane.powerUp, y, timeSec, camX, camY),
          });
        }
      }

      // Insert player into their exact row for accurate 3D occlusion
      if (y === playerRow && !player.hidden) {
        drawList.push({
          sortX: player.x + 0.05,
          fn: () => this.drawPlayer(ctx, player, timeSec, camX, camY, powerState),
        });
      }

      // Dropped death props (Vini's rolling ball, Taylor's fallen mic)
      if (world.droppedProps && world.droppedProps.length > 0) {
        for (const prop of world.droppedProps) {
          if (Math.round(prop.y) === y) {
            drawList.push({
              sortX: prop.x + 0.12,
              fn: () => this.drawDroppedProp(ctx, prop, camX, camY),
            });
          }
        }
      }

      drawList.sort((a, b) => a.sortX - b.sortX);
      for (const item of drawList) {
        item.fn();
      }
    }

    // 2b) Draw active blaster shockwave beams & Loaf's sonic bark rings
    if (world.blastEffects && world.blastEffects.length > 0) {
      for (const b of world.blastEffects) {
        this.drawBlastEffect(ctx, b, camX, camY);
      }
    }
    if (world.barkEffects && world.barkEffects.length > 0) {
      for (const bk of world.barkEffects) {
        this.drawBarkEffect(ctx, bk, camX, camY);
      }
    }

    // 2c) Subtle icy crystal shimmer tint while time is frozen by Loaf
    if (powerState && powerState.frozen) {
      ctx.save();
      ctx.fillStyle = 'rgba(125, 211, 252, 0.14)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // 3) Draw particles on top
    for (const p of world.particles) {
      const pt = this.project(p.x, p.y, p.z, camX, camY);
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const sz = p.size * this.scale;
      ctx.fillRect(pt.x - sz / 2, pt.y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;

    // 4) Draw floating popups
    for (const ft of world.floatingTexts) {
      const pt = this.project(ft.x, ft.y, ft.z, camX, camY);
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(18 * this.scale)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20, 30, 50, 0.55)';
      ctx.fillText(ft.text, pt.x + 1, pt.y + 2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.x, pt.y);
      ctx.restore();
    }

    ctx.restore();
  }

  drawLaneBase(ctx, lane, camX, camY, timeSec) {
    const x0 = WORLD_MIN_X - 1;
    const x1 = WORLD_MAX_X + 2;
    const y0 = lane.y - 0.5;
    const y1 = lane.y + 0.5;

    if (lane.type === 'grass') {
      const top = lane.shade === 0 ? '#7ed957' : '#73cf4e';
      const front = lane.shade === 0 ? '#5bb039' : '#52a332';
      const side = '#458a2a';
      this.drawIsoBox(ctx, x0, y0, -0.35, x1, y1, 0.08, top, front, side, camX, camY);

      // Subtle shaded outer borders outside playable zone
      this.drawIsoBox(ctx, x0, y0, 0.08, -6.55, y1, 0.13, '#53a636', '#408528', '#336b20', camX, camY);
      this.drawIsoBox(ctx, 6.55, y0, 0.08, x1, y1, 0.13, '#53a636', '#408528', '#336b20', camX, camY);

      // Visible left & right wooden boundary fence curbs
      this.drawIsoBox(ctx, -6.72, y0, 0.11, -6.52, y1, 0.34, '#e7c68c', '#c79e5e', '#a17c42', camX, camY);
      this.drawIsoBox(ctx, 6.52, y0, 0.11, 6.72, y1, 0.34, '#e7c68c', '#c79e5e', '#a17c42', camX, camY);

      // Tiny flowers
      for (const fl of lane.flowers) {
        const p = this.project(fl.x, lane.y + fl.yOffset, 0.09, camX, camY);
        const r = 2.6 * this.scale;
        ctx.fillStyle = fl.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (lane.type === 'road') {
      this.drawIsoBox(ctx, x0, y0, -0.35, x1, y1, 0.0, '#4b5565', '#353d4a', '#29303b', camX, camY);
      // Darker outer shoulder outside playable borders + yellow/white road edge markers
      this.drawIsoBox(ctx, x0, y0, 0.0, -6.55, y1, 0.03, '#39414f', '#2a303b', '#20252e', camX, camY);
      this.drawIsoBox(ctx, 6.55, y0, 0.0, x1, y1, 0.03, '#39414f', '#2a303b', '#20252e', camX, camY);
      const curbColor = lane.y % 2 === 0 ? '#facc15' : '#f8fafc';
      this.drawIsoBox(ctx, -6.68, y0, 0.01, -6.52, y1, 0.1, curbColor, darken(curbColor, 0.8), darken(curbColor, 0.65), camX, camY);
      this.drawIsoBox(ctx, 6.52, y0, 0.01, 6.68, y1, 0.1, curbColor, darken(curbColor, 0.8), darken(curbColor, 0.65), camX, camY);

      // Dashed white lane markings
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = Math.max(1.5, 2.2 * this.scale);
      for (let x = WORLD_MIN_X; x <= WORLD_MAX_X; x += 2) {
        const a = this.project(x - 0.35, lane.y, 0.01, camX, camY);
        const b = this.project(x + 0.35, lane.y, 0.01, camX, camY);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    } else if (lane.type === 'river') {
      this.drawIsoBox(ctx, x0, y0, -0.45, x1, y1, -0.14, '#36b5f5', '#1d8fd4', '#1675b3', camX, camY);
      // Visible floating red/white buoy border markers at playable river edges
      this.drawIsoBox(ctx, -6.68, lane.y - 0.14, -0.14, -6.48, lane.y + 0.14, 0.04, '#ff5468', '#d92d42', '#a81f30', camX, camY);
      this.drawIsoBox(ctx, 6.48, lane.y - 0.14, -0.14, 6.68, lane.y + 0.14, 0.04, '#ff5468', '#d92d42', '#a81f30', camX, camY);

      // Animated shimmer ripples
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = Math.max(1.2, 2 * this.scale);
      const drift = ((timeSec * (lane.dir || 1) * 0.8) % 3 + 3) % 3;
      for (let x = WORLD_MIN_X + drift; x <= WORLD_MAX_X; x += 3) {
        const a = this.project(x - 0.3, lane.y + 0.12, -0.13, camX, camY);
        const b = this.project(x + 0.35, lane.y + 0.12, -0.13, camX, camY);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    } else if (lane.type === 'rail') {
      // Gravel bed
      this.drawIsoBox(ctx, x0, y0, -0.35, x1, y1, 0.02, '#696460', '#4f4a46', '#3d3936', camX, camY);
      // Visible yellow rail edge bumpers
      this.drawIsoBox(ctx, -6.68, y0, 0.02, -6.52, y1, 0.12, '#facc15', '#d9a400', '#b38600', camX, camY);
      this.drawIsoBox(ctx, 6.52, y0, 0.02, 6.68, y1, 0.12, '#facc15', '#d9a400', '#b38600', camX, camY);

      // Wooden sleepers
      for (let x = WORLD_MIN_X; x <= WORLD_MAX_X; x += 0.7) {
        this.drawIsoBox(ctx, x - 0.1, lane.y - 0.36, 0.02, x + 0.1, lane.y + 0.36, 0.06, '#7c5132', '#5b3921', '#472c19', camX, camY);
      }

      // Twin steel rails
      this.drawIsoBox(ctx, x0, lane.y - 0.25, 0.06, x1, lane.y - 0.17, 0.11, '#d8e0ea', '#9aa6b5', '#7f8b99', camX, camY);
      this.drawIsoBox(ctx, x0, lane.y + 0.17, 0.06, x1, lane.y + 0.25, 0.11, '#d8e0ea', '#9aa6b5', '#7f8b99', camX, camY);
    }
  }

  drawObstacle(ctx, x, y, obs, camX, camY) {
    if (obs.kind === 'tree') {
      // Soft ground shadow
      this.drawShadowOval(ctx, x, y, 0.09, 0.44, 0.26, camX, camY);
      // Trunk
      this.drawIsoBox(ctx, x - 0.15, y - 0.15, 0.08, x + 0.15, y + 0.15, 0.62, '#8b5a2b', '#6d431e', '#553316', camX, camY);
      // Layered voxel foliage
      const greens = [
        ['#34b84a', '#269439', '#1e782d'],
        ['#2da854', '#218741', '#186b32'],
        ['#45c44b', '#339e38', '#267d2a'],
      ][obs.variant % 3];
      const h = obs.height || 1.3;
      this.drawIsoBox(ctx, x - 0.38, y - 0.38, 0.58, x + 0.38, y + 0.38, 0.58 + h * 0.52, greens[0], greens[1], greens[2], camX, camY);
      this.drawIsoBox(ctx, x - 0.28, y - 0.28, 0.58 + h * 0.46, x + 0.28, y + 0.28, 0.58 + h * 0.85, greens[0], greens[1], greens[2], camX, camY);
    } else if (obs.kind === 'rock') {
      this.drawShadowOval(ctx, x, y, 0.09, 0.4, 0.25, camX, camY);
      this.drawIsoBox(ctx, x - 0.34, y - 0.3, 0.08, x + 0.34, y + 0.3, 0.48, '#a4b0be', '#828f9e', '#697585', camX, camY);
      this.drawIsoBox(ctx, x - 0.2, y - 0.18, 0.45, x + 0.18, y + 0.2, 0.68, '#b8c3cf', '#8f9ba8', '#74808f', camX, camY);
    } else {
      // Bush
      this.drawShadowOval(ctx, x, y, 0.09, 0.4, 0.24, camX, camY);
      this.drawIsoBox(ctx, x - 0.36, y - 0.32, 0.08, x + 0.36, y + 0.32, 0.52, '#47c95c', '#33a346', '#268036', camX, camY);
    }
  }

  drawLilypad(ctx, x, y, timeSec, camX, camY) {
    const bob = Math.sin(timeSec * 2.5 + x * 1.7 + y) * 0.025;
    this.drawIsoBox(ctx, x - 0.39, y - 0.36, -0.14 + bob, x + 0.39, y + 0.36, -0.04 + bob, '#4dd65a', '#35a640', '#278230', camX, camY);
    // Cute pink lotus bud on some pads
    if ((Math.abs(x * 7 + y * 3) % 4) === 0) {
      this.drawIsoBox(ctx, x - 0.12, y - 0.12, -0.04 + bob, x + 0.12, y + 0.12, 0.08 + bob, '#ff85b3', '#e0588d', '#ba3f70', camX, camY);
    }
  }

  drawLog(ctx, log, y, camX, camY) {
    const half = log.length / 2;
    this.drawIsoBox(ctx, log.x - half, y - 0.34, -0.18, log.x + half, y + 0.34, 0.05, '#a86b3a', '#824d25', '#683b1a', camX, camY);
    // Lighter wood grain strips
    this.drawIsoBox(ctx, log.x - half + 0.22, y - 0.12, 0.05, log.x + half - 0.22, y + 0.12, 0.08, '#be7f4a', '#965d30', '#7a4821', camX, camY);
  }

  drawVehicle(ctx, v, lane, camX, camY, crewMap, cameosEnabled) {
    const half = v.length / 2;
    const x0 = v.x - half;
    const x1 = v.x + half;
    const y0 = lane.y - 0.35;
    const y1 = lane.y + 0.35;

    // Ground shadow
    this.drawShadowRect(ctx, x0 - 0.05, y0 - 0.06, x1 + 0.08, y1 + 0.04, 0.01, camX, camY);

    // Wheels
    const wheelOffsets = v.length > 2.2 ? [-half + 0.42, 0, half - 0.42] : [-half + 0.36, half - 0.36];
    for (const wx of wheelOffsets) {
      this.drawIsoBox(ctx, v.x + wx - 0.16, y0 - 0.04, 0.0, v.x + wx + 0.16, y0 + 0.08, 0.24, '#222831', '#151920', '#11151b', camX, camY);
    }

    const bodyFront = darken(v.body, 0.84);
    const bodySide = darken(v.body, 0.68);
    const roofFront = darken(v.roof, 0.88);
    const roofSide = darken(v.roof, 0.74);

    if (v.type === 'truck') {
      // Cab vs cargo box depending on travel direction
      const cabStart = lane.dir > 0 ? x1 - 0.85 : x0;
      const cabEnd = lane.dir > 0 ? x1 : x0 + 0.85;
      const cargoStart = lane.dir > 0 ? x0 : x0 + 0.92;
      const cargoEnd = lane.dir > 0 ? x1 - 0.92 : x1;

      this.drawIsoBox(ctx, cargoStart, y0, 0.18, cargoEnd, y1, 1.05, '#f4f7fb', '#dbe3ee', '#bec9d8', camX, camY);
      this.drawIsoBox(ctx, cabStart, y0 + 0.02, 0.16, cabEnd, y1 - 0.02, 0.88, v.body, bodyFront, bodySide, camX, camY);
      // Windshield
      this.drawIsoBox(ctx, cabStart + 0.1, y0 - 0.01, 0.5, cabEnd - 0.1, y1 + 0.01, 0.78, '#bfe6ff', '#7ec8f8', '#5faee3', camX, camY);
    } else if (v.type === 'bus') {
      this.drawIsoBox(ctx, x0, y0, 0.16, x1, y1, 1.02, v.roof, bodyFront, bodySide, camX, camY);
      // Side windows strip
      this.drawIsoBox(ctx, x0 + 0.15, y0 - 0.01, 0.55, x1 - 0.15, y1 + 0.01, 0.86, v.roof, '#8fd3ff', '#62b3eb', camX, camY);
    } else {
      // Lower chassis
      this.drawIsoBox(ctx, x0, y0, 0.14, x1, y1, 0.54, v.body, bodyFront, bodySide, camX, camY);
      // Upper cabin
      const cabInsetL = lane.dir > 0 ? 0.24 : 0.38;
      const cabInsetR = lane.dir > 0 ? 0.38 : 0.24;
      this.drawIsoBox(ctx, x0 + cabInsetL, y0 + 0.05, 0.52, x1 - cabInsetR, y1 - 0.05, 0.88, v.roof, roofFront, roofSide, camX, camY);
      // Cabin window band
      this.drawIsoBox(ctx, x0 + cabInsetL + 0.08, y0 + 0.04, 0.56, x1 - cabInsetR - 0.08, y1 - 0.04, 0.81, v.roof, '#9ad8ff', '#6cb6e8', camX, camY);

      // Taxi roof sign
      if (v.type === 'taxi') {
        this.drawIsoBox(ctx, v.x - 0.16, lane.y - 0.12, 0.88, v.x + 0.16, lane.y + 0.12, 1.0, '#fff7a8', '#facc15', '#d9a400', camX, camY);
      }
    }

    // Headlights on front edge
    const lightX = lane.dir > 0 ? x1 : x0;
    const p1 = this.project(lightX, lane.y - 0.2, 0.36, camX, camY);
    const p2 = this.project(lightX, lane.y + 0.2, 0.36, camX, camY);
    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 3.2 * this.scale, 0, Math.PI * 2);
    ctx.arc(p2.x, p2.y, 3.2 * this.scale, 0, Math.PI * 2);
    ctx.fill();

    // Cameo friend driver peeking inside the car window!
    if (cameosEnabled && v.driverId) {
      const driver = crewMap.get(v.driverId);
      const img = this.getCachedPhoto(driver);
      if (img) {
        const dp = this.project(v.x + (lane.dir > 0 ? 0.1 : -0.1), lane.y, 0.72, camX, camY);
        const r = 11.5 * this.scale;
        ctx.save();
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, r - 1.5 * this.scale, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, dp.x - r, dp.y - r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }

  drawRailSignal(ctx, x, y, lane, timeSec, camX, camY) {
    // Post
    this.drawIsoBox(ctx, x - 0.08, y - 0.08, 0.02, x + 0.08, y + 0.08, 1.2, '#475569', '#334155', '#1e293b', camX, camY);
    // Light housing
    const isWarn = lane.state === 'warning' || lane.state === 'passing';
    const flash = isWarn && Math.floor(timeSec * 9) % 2 === 0;
    const p = this.project(x, y, 1.22, camX, camY);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8 * this.scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isWarn ? (flash ? '#ff2a3c' : '#ff9900') : '#475569';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.2 * this.scale, 0, Math.PI * 2);
    ctx.fill();

    if (isWarn && flash) {
      ctx.fillStyle = 'rgba(255, 42, 60, 0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 16 * this.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawTrain(ctx, lane, camX, camY) {
    const half = lane.trainLength / 2;
    const x0 = lane.trainX - half;
    const x1 = lane.trainX + half;
    const y0 = lane.y - 0.38;
    const y1 = lane.y + 0.38;

    this.drawShadowRect(ctx, x0, y0 - 0.06, x1, y1 + 0.04, 0.06, camX, camY);
    // Main express body
    this.drawIsoBox(ctx, x0, y0, 0.18, x1, y1, 1.28, '#e2e8f0', '#ef4444', '#b91c1c', camX, camY);
    // Stripe
    this.drawIsoBox(ctx, x0, y0 - 0.01, 0.45, x1, y1 + 0.01, 0.62, '#fbbf24', '#f59e0b', '#d97706', camX, camY);
    // Windows along length
    for (let wx = x0 + 0.8; wx < x1 - 0.8; wx += 1.35) {
      this.drawIsoBox(ctx, wx, y0 - 0.02, 0.72, wx + 0.85, y1 + 0.02, 1.06, '#e2e8f0', '#bae6fd', '#7dd3fc', camX, camY);
    }
  }

  drawCoin(ctx, x, y, phase, camX, camY) {
    const z = 0.32 + Math.sin(phase) * 0.1;
    this.drawShadowOval(ctx, x, y, 0.09, 0.22, 0.13, camX, camY);
    const p = this.project(x, y, z, camX, camY);
    const r = 11 * this.scale;
    const squash = 0.55 + 0.45 * Math.abs(Math.cos(phase * 0.7));

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(squash, 1);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(-r * 0.16, -r * 0.42, r * 0.32, r * 0.84);
    ctx.restore();
  }

  drawPowerUp(ctx, pu, y, timeSec, camX, camY) {
    const phase = pu.bobPhase + timeSec * 4.2;
    const z = 0.42 + Math.sin(phase) * 0.12;
    const isRadius = pu.kind === 'radius';
    const glowColor = isRadius ? 'rgba(255, 102, 43, 0.32)' : 'rgba(34, 211, 238, 0.34)';
    const mainColor = isRadius ? '#ff5a26' : '#06b6d4';
    const rimColor = isRadius ? '#ffde59' : '#a5f3fc';

    // Pulsing ground aura
    const ground = this.project(pu.x, y, 0.1, camX, camY);
    const pulse = 1 + Math.sin(phase * 1.4) * 0.14;
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.ellipse(ground.x, ground.y, 20 * pulse * this.scale, 11 * pulse * this.scale, 0.16, 0, Math.PI * 2);
    ctx.fill();

    // Floating power badge
    const p = this.project(pu.x, y, z, camX, camY);
    const r = 15 * this.scale;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Outer glow halo
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
    ctx.fill();

    // Crisp rimmed orb
    ctx.fillStyle = rimColor;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = mainColor;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Crisp icon inside orb
    ctx.fillStyle = '#ffffff';
    if (isRadius) {
      // Crosshair / blast starburst
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.8, 2.2 * this.scale);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, 0); ctx.lineTo(r * 0.62, 0);
      ctx.moveTo(0, -r * 0.62); ctx.lineTo(0, r * 0.62);
      ctx.stroke();
    } else {
      // Lightning bolt
      ctx.fillStyle = '#fff9c4';
      ctx.beginPath();
      ctx.moveTo(r * 0.12, -r * 0.56);
      ctx.lineTo(-r * 0.34, r * 0.06);
      ctx.lineTo(0, r * 0.06);
      ctx.lineTo(-r * 0.12, r * 0.56);
      ctx.lineTo(r * 0.36, -r * 0.08);
      ctx.lineTo(0.02 * r, -r * 0.08);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawLowerDangerBorder(ctx, camX, camY, timeSec) {
    // Visible lower boundary strip right where falling behind catches the player
    const borderY = camY - 5.45;
    const x0 = -6.65;
    const x1 = 6.65;

    const pL = this.project(x0, borderY, 0.14, camX, camY);
    const pR = this.project(x1, borderY, 0.14, camX, camY);
    const pLB = this.project(x0, borderY - 2.2, 0.14, camX, camY);
    const pRB = this.project(x1, borderY - 2.2, 0.14, camX, camY);

    ctx.save();
    // Soft danger zone red tint behind the lower border
    const pulse = 0.24 + Math.sin(timeSec * 6) * 0.07;
    ctx.fillStyle = `rgba(239, 68, 68, ${pulse.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(pL.x, pL.y);
    ctx.lineTo(pR.x, pR.y);
    ctx.lineTo(pRB.x, pRB.y);
    ctx.lineTo(pLB.x, pLB.y);
    ctx.closePath();
    ctx.fill();

    // Crisp yellow/red hazard stripe line along the lower border
    ctx.strokeStyle = '#ff4e5b';
    ctx.lineWidth = Math.max(3, 5 * this.scale);
    ctx.beginPath();
    ctx.moveTo(pL.x, pL.y);
    ctx.lineTo(pR.x, pR.y);
    ctx.stroke();

    ctx.strokeStyle = '#ffde59';
    ctx.lineWidth = Math.max(2, 3.5 * this.scale);
    ctx.setLineDash([12 * this.scale, 10 * this.scale]);
    ctx.beginPath();
    ctx.moveTo(pL.x, pL.y);
    ctx.lineTo(pR.x, pR.y);
    ctx.stroke();
    ctx.restore();
  }

  drawBlasterAimZone(ctx, originX, baseRow, radiusLevel, timeSec, camX, camY) {
    const maxRows = radiusLevel >= 1 ? 2 : 1;
    const radius = 1.65 + radiusLevel * 0.85;
    const x0 = originX - radius;
    const x1 = originX + radius;
    const y0 = baseRow + 0.55;
    const y1 = baseRow + maxRows + 0.45;

    const a = this.project(x0, y0, 0.11, camX, camY);
    const b = this.project(x1, y0, 0.11, camX, camY);
    const c = this.project(x1, y1, 0.11, camX, camY);
    const d = this.project(x0, y1, 0.11, camX, camY);

    const pulse = 0.14 + Math.sin(timeSec * 5) * 0.05;
    ctx.save();
    ctx.fillStyle = `rgba(255, 110, 40, ${pulse.toFixed(3)})`;
    ctx.strokeStyle = 'rgba(255, 222, 89, 0.58)';
    ctx.lineWidth = Math.max(1.5, 2 * this.scale);
    ctx.setLineDash([6 * this.scale, 5 * this.scale]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawBlastEffect(ctx, b, camX, camY) {
    const progress = 1 - b.life / b.maxLife;
    const alpha = Math.max(0, 1 - progress);
    const grow = 0.35 + progress * 0.72;
    const rad = b.radius * grow;

    const x0 = b.originX - rad;
    const x1 = b.originX + rad;
    const y0 = b.originY + 0.5;
    const y1 = b.originY + b.maxRowsAhead + 0.5;

    const muzzle = this.project(b.originX + 0.3, b.originY + 0.15, 0.55, camX, camY);
    const a = this.project(x0, y0, 0.25, camX, camY);
    const bPt = this.project(x1, y0, 0.25, camX, camY);
    const c = this.project(x1, y1, 0.25, camX, camY);
    const d = this.project(x0, y1, 0.25, camX, camY);

    ctx.save();
    // Plasma cone from blaster muzzle into blast zone
    ctx.globalAlpha = alpha * 0.78;
    const grad = ctx.createLinearGradient(muzzle.x, muzzle.y, (c.x + d.x) / 2, (c.y + d.y) / 2);
    grad.addColorStop(0, '#fff7a8');
    grad.addColorStop(0.4, '#ff7b24');
    grad.addColorStop(1, 'rgba(255, 45, 75, 0.15)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(muzzle.x, muzzle.y);
    ctx.lineTo(d.x, d.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();

    // Expanding shockwave rim across targeted row(s)
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffde59';
    ctx.lineWidth = Math.max(2.5, (5.5 - progress * 3.5) * this.scale);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(bPt.x, bPt.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.stroke();

    // Muzzle flash star (gun) OR blazing super-charged soccer ball (Vini Jr.)
    if (b.variant === 'ball') {
      const ballY = b.originY + 0.2 + progress * (b.maxRowsAhead + 0.3);
      const ballZ = 0.28 + Math.sin(progress * Math.PI) * 0.55;
      const bp = this.project(b.originX, ballY, ballZ, camX, camY);
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, alpha);
      ctx.translate(bp.x, bp.y);
      // Fiery glow aura around kicked ball
      ctx.fillStyle = 'rgba(255, 130, 30, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, 17 * this.scale, 0, Math.PI * 2);
      ctx.fill();
      this.drawSoccerBallGraphic(ctx, 11.5 * this.scale, progress * 14);
      ctx.restore();
    } else if (progress < 0.35) {
      ctx.fillStyle = '#fff9c4';
      ctx.beginPath();
      ctx.arc(muzzle.x, muzzle.y, (18 - progress * 32) * this.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBarkEffect(ctx, bk, camX, camY) {
    const progress = 1 - bk.life / bk.maxLife;
    const alpha = Math.max(0, 1 - progress);
    const center = this.project(bk.x, bk.y, 0.55, camX, camY);
    const isHighNote = bk.variant === 'highnote';

    ctx.save();
    for (let ring = 0; ring < 3; ring++) {
      const rp = Math.max(0, progress - ring * 0.12);
      if (rp <= 0) continue;
      const rAlpha = Math.max(0, 1 - rp) * alpha;
      const radius = (22 + rp * 290) * this.scale;
      // Unified icy-blue freeze wave color for both Loafy and Taylor Swift!
      ctx.strokeStyle = ring % 2 === 0
        ? `rgba(186, 230, 253, ${rAlpha.toFixed(3)})`
        : `rgba(56, 189, 248, ${rAlpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2, (6 - rp * 4) * this.scale);
      ctx.beginPath();
      ctx.ellipse(center.x, center.y, radius, radius * 0.68, 0.14, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Floating musical notes for Taylor Swift's high note (same icy palette!)
    if (isHighNote) {
      ctx.font = `900 ${Math.round(20 * this.scale)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      const notes = ['♪', '♫', '♪', '❄️'];
      for (let i = 0; i < notes.length; i++) {
        const ang = (i / notes.length) * Math.PI * 2 + progress * 2.2;
        const dist = (26 + progress * 95) * this.scale;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = i % 2 === 0 ? '#7dd3fc' : '#ffffff';
        ctx.fillText(notes[i], center.x + Math.cos(ang) * dist, center.y + Math.sin(ang) * dist * 0.65 - progress * 26 * this.scale);
      }
    }
    ctx.restore();
  }

  drawDroppedProp(ctx, prop, camX, camY) {
    const s = this.scale;
    this.drawShadowOval(ctx, prop.x, prop.y, 0.08, 0.16, 0.1, camX, camY);
    const p = this.project(prop.x, prop.y, prop.z, camX, camY);

    ctx.save();
    ctx.translate(p.x, p.y);
    if (prop.kind === 'ball') {
      this.drawSoccerBallGraphic(ctx, 10.5 * s, prop.rot);
    } else if (prop.kind === 'mic') {
      ctx.rotate(prop.rot);
      this.drawMicrophoneGraphic(ctx, s, true);
    }
    ctx.restore();
  }

  drawSoccerBallGraphic(ctx, r, rot = 0) {
    ctx.save();
    ctx.rotate(rot);
    // White ball base
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle bottom sphere shading
    ctx.fillStyle = 'rgba(30, 41, 59, 0.16)';
    ctx.beginPath();
    ctx.arc(r * 0.14, r * 0.18, r * 0.88, 0, Math.PI * 2);
    ctx.fill();

    // Center & outer black pentagon patches
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r * 0.36;
      const py = Math.sin(a) * r * 0.36;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp dark outline
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawMicrophoneGraphic(ctx, s, ready = true) {
    // Sleek pop-star handle
    ctx.fillStyle = '#1e293b';
    this.roundRect(ctx, -2.6 * s, -2 * s, 5.2 * s, 16 * s, 2.2 * s);
    ctx.fill();
    // Rose-pink band
    ctx.fillStyle = ready ? '#f472b6' : '#94a3b8';
    ctx.fillRect(-2.6 * s, 2 * s, 5.2 * s, 4 * s);
    // Sparkly silver mesh head
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, -6 * s, 6.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.beginPath();
    ctx.moveTo(-5.8 * s, -6 * s);
    ctx.lineTo(5.8 * s, -6 * s);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -6 * s, 6.2 * s, 0, Math.PI * 2);
    ctx.stroke();
    // Sparkle highlight
    if (ready) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-2 * s, -8 * s, 1.8 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBystanderCameo(ctx, x, y, charObj, phase, camX, camY) {
    const bob = Math.abs(Math.sin(phase * 3.2)) * 0.12;
    this.drawCharacterSprite(ctx, {
      x,
      y,
      z: 0.08 + bob,
      scaleX: 0.82,
      scaleY: 0.82,
      tilt: Math.sin(phase * 3.2) * 0.08,
      facing: 0,
      squished: false,
      charObj,
      hopProgress: Math.abs(Math.sin(phase * 3.2)),
    }, camX, camY);
  }

  drawPlayer(ctx, player, timeSec, camX, camY, powerState = null) {
    this.drawCharacterSprite(ctx, {
      x: player.x,
      y: player.y,
      z: player.z,
      scaleX: player.scaleX,
      scaleY: player.scaleY,
      tilt: player.tilt,
      facing: player.facing,
      squished: player.squished,
      hideHeldProp: Boolean(player.hideHeldProp),
      charObj: player.charObj,
      hopProgress: player.hopProgress,
      showNameTag: false,
      timeSec,
      powerReady: powerState ? powerState.ready : true,
      blasterRecoil: player.blasterRecoil || 0,
    }, camX, camY);
  }

  /**
   * Core Photo Character Renderer (shared by live game & cameos).
   */
  drawCharacterSprite(ctx, state, camX, camY) {
    const {
      x, y, z, scaleX = 1, scaleY = 1, tilt = 0, squished = false,
      hideHeldProp = false, charObj, hopProgress = 0, powerReady = true,
      blasterRecoil = 0, timeSec = 0,
    } = state;
    if (!charObj) return;

    const img = this.getCachedPhoto(charObj);
    const accent = charObj.color || '#2f89ff';
    const style = charObj.style || 'bobblehead';
    const baseZ = Math.max(0.05, Math.min(z, 0.08));

    // Ground shadow scales down slightly as character jumps higher
    const jumpFactor = Math.max(0.45, 1 - (z - baseZ) * 0.45);
    this.drawShadowOval(ctx, x, y, 0.09, 0.36 * jumpFactor, 0.22 * jumpFactor, camX, camY);

    const anchor = this.project(x, y, z, camX, camY);
    const s = this.scale;

    ctx.save();
    ctx.translate(anchor.x, anchor.y);

    if (squished) {
      ctx.scale(1.45, 0.28);
    } else {
      ctx.rotate(tilt);
      ctx.scale(scaleX, scaleY);
    }

    let weapon = 'none';
    if (!hideHeldProp && !squished) {
      if (charObj.powerId === 'dad_blaster') weapon = 'gun';
      else if (charObj.powerId === 'vini_ball') weapon = 'ball';
      else if (charObj.powerId === 'taylor_highnote') weapon = 'mic';
    }

    if (style === 'bobblehead') {
      if (charObj.bodyType === 'dog') {
        this.drawVoxelDogBody(ctx, img, accent, charObj.collarColor || '#ef4444', s, hopProgress, state.facing || 1, timeSec);
      } else {
        this.drawStyleBobblehead(ctx, img, accent, s, hopProgress, Boolean(charObj.isCutoutHead), weapon, powerReady, blasterRecoil, timeSec, state.facing || 1);
      }
    } else if (style === 'standee') {
      this.drawStyleStandee(ctx, img, accent, s);
      if (weapon === 'gun') this.drawBlasterProp(ctx, s, powerReady, blasterRecoil);
    } else {
      this.drawStylePhotoCube(ctx, img, accent, s);
      if (weapon === 'gun') this.drawBlasterProp(ctx, s, powerReady, blasterRecoil);
    }

    ctx.restore();
  }

  drawBlasterProp(ctx, s, powerReady, recoil) {
    ctx.save();
    // Held on character's right side pointing up-right (+y forward direction!)
    ctx.translate(18 * s - recoil * 4 * s, -22 * s + recoil * 5 * s);
    ctx.rotate(-0.62);

    // Handle grip
    ctx.fillStyle = '#334155';
    this.roundRect(ctx, -4 * s, 1 * s, 7 * s, 11 * s, 2.5 * s);
    ctx.fill();

    // Chunky cartoon blaster body
    ctx.fillStyle = '#1e293b';
    this.roundRect(ctx, -6 * s, -8 * s, 25 * s, 11 * s, 4 * s);
    ctx.fill();

    // Vibrant orange/gold energy core
    ctx.fillStyle = powerReady ? '#ff7b24' : '#64748b';
    this.roundRect(ctx, -2 * s, -6 * s, 15 * s, 6 * s, 2.5 * s);
    ctx.fill();

    // Glowing muzzle tip
    ctx.fillStyle = powerReady ? '#ffde59' : '#94a3b8';
    this.roundRect(ctx, 17 * s, -9.5 * s, 6 * s, 14 * s, 3 * s);
    ctx.fill();
    ctx.restore();
  }

  drawStyleBobblehead(ctx, img, accent, s, hopProgress, isCutoutHead = false, weapon = 'none', powerReady = true, recoil = 0, timeSec = 0, facing = 1) {
    const legLift = Math.sin(hopProgress * Math.PI) * 5 * s;
    const faceDir = facing < 0 ? -1 : 1;

    // Blocky 3D Voxel Shoes (crisp faceted rectangles, Crossy Road style)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-13 * s, -8 * s - legLift * 0.5, 10 * s, 8 * s);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-13 * s, -10 * s - legLift * 0.5, 10 * s, 3 * s);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3 * s, -8 * s + legLift * 0.3, 10 * s, 8 * s);
    ctx.fillStyle = '#334155';
    ctx.fillRect(3 * s, -10 * s + legLift * 0.3, 10 * s, 3 * s);

    // Blocky 3D Voxel Torso Cube (front + dark side bevel + bright top bevel)
    const bodyFront = accent;
    const bodySide = darken(accent, 0.72);
    const bodyTop = darken(accent, 1.12);
    // Side 3D depth face
    ctx.fillStyle = bodySide;
    ctx.beginPath();
    ctx.moveTo(11 * s, -32 * s);
    ctx.lineTo(17 * s, -36 * s);
    ctx.lineTo(17 * s, -12 * s);
    ctx.lineTo(11 * s, -8 * s);
    ctx.closePath();
    ctx.fill();
    // Top 3D face
    ctx.fillStyle = bodyTop;
    ctx.beginPath();
    ctx.moveTo(-14 * s, -32 * s);
    ctx.lineTo(11 * s, -32 * s);
    ctx.lineTo(17 * s, -36 * s);
    ctx.lineTo(-8 * s, -36 * s);
    ctx.closePath();
    ctx.fill();
    // Front 3D face
    ctx.fillStyle = bodyFront;
    ctx.fillRect(-14 * s, -32 * s, 25 * s, 24 * s);

    // Blocky left arm
    const armAngle = 0.2 + Math.sin(hopProgress * Math.PI) * 0.7;
    ctx.save();
    ctx.translate(-14 * s, -26 * s);
    ctx.rotate(armAngle);
    ctx.fillStyle = bodyFront;
    ctx.fillRect(-6 * s, 0, 6 * s, 14 * s);
    ctx.fillStyle = bodySide;
    ctx.fillRect(-2 * s, 0, 2 * s, 14 * s);
    ctx.restore();

    // Blocky right arm
    const rightArmAngle = weapon === 'gun' ? -1.15 : weapon === 'mic' ? -1.95 : -armAngle;
    ctx.save();
    ctx.translate(14 * s, -26 * s);
    ctx.rotate(rightArmAngle);
    ctx.fillStyle = bodySide;
    ctx.fillRect(0, 0, 6 * s, 14 * s);
    ctx.restore();

    // Held weapon / character signature prop
    if (weapon === 'gun') {
      this.drawBlasterProp(ctx, s, powerReady, recoil);
    } else if (weapon === 'mic') {
      ctx.save();
      ctx.translate(21 * s, -35 * s - recoil * 4 * s);
      ctx.rotate(0.32 - recoil * 0.25);
      this.drawMicrophoneGraphic(ctx, s, powerReady);
      ctx.restore();
    } else if (weapon === 'ball') {
      ctx.save();
      const bounce = Math.abs(Math.sin(timeSec * 5 + hopProgress * Math.PI)) * 3.5 * s;
      ctx.translate(20 * s, -8 * s - bounce);
      if (powerReady) {
        ctx.fillStyle = 'rgba(255, 222, 89, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 12.5 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      this.drawSoccerBallGraphic(ctx, 9.5 * s, timeSec * 2.5 + hopProgress * 6);
      ctx.restore();
    }

    // Blocky 3/4 sideways Voxel Head (flips cleanly left/right with movement direction!)
    const headY = -56 * s;

    if (isCutoutHead && img) {
      const headSize = 64 * s;
      ctx.save();
      ctx.translate(0, headY);
      ctx.scale(faceDir, 1);
      ctx.shadowColor = 'rgba(15, 25, 45, 0.32)';
      ctx.shadowBlur = 5 * s;
      ctx.shadowOffsetY = 3 * s;
      ctx.drawImage(img, -headSize / 2, -headSize / 2, headSize, headSize);
      ctx.restore();
      return;
    }

    const r = 25 * s;

    // Soft rim shadow
    ctx.fillStyle = 'rgba(15, 25, 45, 0.22)';
    ctx.beginPath();
    ctx.arc(1.5 * s, headY + 3 * s, r + 3 * s, 0, Math.PI * 2);
    ctx.fill();

    // Crisp white sticker border
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, headY, r + 3.2 * s, 0, Math.PI * 2);
    ctx.fill();

    // Cropped photo inside circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, r, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, -r, headY - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = accent;
      ctx.fillRect(-r, headY - r, r * 2, r * 2);
    }
    // Subtle glossy dome shine
    const shine = ctx.createLinearGradient(-r, headY - r, r * 0.4, headY + r * 0.5);
    shine.addColorStop(0, 'rgba(255,255,255,0.28)');
    shine.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = shine;
    ctx.fillRect(-r, headY - r, r * 2, r * 2);
    ctx.restore();
  }

  /**
   * Chunky 4-legged 3D Voxel Dog Body for Loafy (and any future dog heroes!).
   * Flips cleanly left/right with movement, wags curled pug tail, and trots legs on hop.
   */
  drawVoxelDogBody(ctx, img, furColor, collarColor, s, hopProgress, facing = 1, timeSec = 0) {
    const faceDir = facing < 0 ? -1 : 1;
    const furFront = furColor;
    const furTop = darken(furColor, 1.1);
    const furSide = darken(furColor, 0.78);
    const furShadow = darken(furColor, 0.64);
    const pawColor = '#5c3b22';
    const stride = Math.sin(hopProgress * Math.PI) * 5 * s;
    const wag = Math.sin(timeSec * 12) * 0.24;

    ctx.save();
    ctx.scale(faceDir, 1);

    // Back-far legs (behind torso)
    ctx.fillStyle = furShadow;
    ctx.fillRect(-19 * s, -12 * s - stride * 0.6, 7 * s, 11 * s);
    ctx.fillRect(6 * s, -12 * s + stride * 0.5, 7 * s, 11 * s);

    // Curled chunky voxel pug tail wagging on back-left end
    ctx.save();
    ctx.translate(-22 * s, -26 * s);
    ctx.rotate(wag);
    ctx.fillStyle = furSide;
    ctx.fillRect(-7 * s, -8 * s, 8 * s, 8 * s);
    ctx.fillStyle = furTop;
    ctx.fillRect(-5 * s, -11 * s, 7 * s, 5 * s);
    ctx.fillStyle = pawColor;
    ctx.fillRect(-3 * s, -7 * s, 3 * s, 3 * s);
    ctx.restore();

    // Horizontal chunky 3D voxel pug torso (front + top + side depth)
    // Top back face
    ctx.fillStyle = furTop;
    ctx.beginPath();
    ctx.moveTo(-22 * s, -28 * s);
    ctx.lineTo(14 * s, -28 * s);
    ctx.lineTo(20 * s, -34 * s);
    ctx.lineTo(-16 * s, -34 * s);
    ctx.closePath();
    ctx.fill();

    // Right chest depth face
    ctx.fillStyle = furSide;
    ctx.beginPath();
    ctx.moveTo(14 * s, -28 * s);
    ctx.lineTo(20 * s, -34 * s);
    ctx.lineTo(20 * s, -16 * s);
    ctx.lineTo(14 * s, -10 * s);
    ctx.closePath();
    ctx.fill();

    // Main side torso face
    ctx.fillStyle = furFront;
    ctx.fillRect(-22 * s, -28 * s, 36 * s, 18 * s);

    // Lighter cream pug belly highlight
    ctx.fillStyle = '#f6dfb0';
    ctx.fillRect(-16 * s, -14 * s, 26 * s, 4 * s);

    // Front-near 2 stubby pug legs with dark brown paws
    // Rear near leg
    ctx.fillStyle = furFront;
    ctx.fillRect(-18 * s, -11 * s + stride * 0.5, 8 * s, 9 * s);
    ctx.fillStyle = pawColor;
    ctx.fillRect(-18 * s, -5 * s + stride * 0.5, 8 * s, 5 * s);

    // Front near leg
    ctx.fillStyle = furFront;
    ctx.fillRect(6 * s, -11 * s - stride * 0.6, 8 * s, 9 * s);
    ctx.fillStyle = pawColor;
    ctx.fillRect(6 * s, -5 * s - stride * 0.6, 8 * s, 5 * s);

    // Cute chunky voxel collar + golden name tag around Loafy's neck
    ctx.fillStyle = collarColor;
    ctx.fillRect(7 * s, -30 * s, 11 * s, 5 * s);
    ctx.fillStyle = '#ffde59';
    ctx.fillRect(14 * s, -26 * s, 4 * s, 5 * s);

    // Loafy's chunky 3/4 voxel pug head sitting forward on his dog body!
    if (img) {
      const headSize = 54 * s;
      ctx.save();
      ctx.translate(10 * s, -44 * s);
      ctx.shadowColor = 'rgba(15, 25, 45, 0.3)';
      ctx.shadowBlur = 5 * s;
      ctx.shadowOffsetY = 3 * s;
      ctx.drawImage(img, -headSize / 2, -headSize / 2, headSize, headSize);
      ctx.restore();
    }

    ctx.restore();
  }

  drawStyleStandee(ctx, img, accent, s) {
    // 3D acrylic tabletop pedestal base
    ctx.fillStyle = darken(accent, 0.72);
    ctx.beginPath();
    ctx.ellipse(0, -2 * s, 22 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(0, -6 * s, 22 * s, 9.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Thick extruded 3D sticker card backing
    const w = 52 * s;
    const h = 62 * s;
    const topY = -68 * s;

    // 3D depth rim (right/bottom edge)
    ctx.fillStyle = '#cbd5e1';
    this.roundRect(ctx, -w / 2 + 4 * s, topY + 2 * s, w, h, 14 * s);
    ctx.fill();

    // Crisp white die-cut sticker front
    ctx.fillStyle = '#ffffff';
    this.roundRect(ctx, -w / 2, topY, w, h, 14 * s);
    ctx.fill();

    // Photo frame inside standee
    const pad = 4 * s;
    const iw = w - pad * 2;
    const ih = h - pad * 2;
    ctx.save();
    this.roundRect(ctx, -iw / 2, topY + pad, iw, ih, 10 * s);
    ctx.clip();
    if (img) {
      // Draw cover-fit inside vertical portrait frame
      const drawSize = Math.max(iw, ih);
      ctx.drawImage(img, -drawSize / 2, topY + pad + (ih - drawSize) / 2, drawSize, drawSize);
    } else {
      ctx.fillStyle = accent;
      ctx.fillRect(-iw / 2, topY + pad, iw, ih);
    }
    // Gloss highlight diagonal
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(-iw / 2, topY + pad);
    ctx.lineTo(iw * 0.2, topY + pad);
    ctx.lineTo(-iw / 2, topY + ih * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawStylePhotoCube(ctx, img, accent, s) {
    // Cute little feet underneath the cube
    ctx.fillStyle = '#243044';
    this.roundRect(ctx, -14 * s, -7 * s, 10 * s, 7 * s, 3 * s);
    ctx.fill();
    this.roundRect(ctx, 4 * s, -7 * s, 10 * s, 7 * s, 3 * s);
    ctx.fill();

    // Isometric 3D cube centered above anchor
    const fw = 38 * s;   // front face horizontal span
    const fTilt = 8 * s; // front face vertical slope
    const sw = 15 * s;   // right side horizontal span
    const sTilt = -20 * s; // right side upward slope
    const ch = 44 * s;   // cube height

    // Bottom-front-left corner
    const ax = -26 * s;
    const ay = -12 * s;

    // Top corners
    const tA = { x: ax, y: ay - ch };
    const tB = { x: ax + fw, y: ay + fTilt - ch };
    const tC = { x: tB.x + sw, y: tB.y + sTilt };
    const tD = { x: tA.x + sw, y: tA.y + sTilt };

    // Bottom corners
    const bA = { x: ax, y: ay };
    const bB = { x: ax + fw, y: ay + fTilt };
    const bC = { x: bB.x + sw, y: bB.y + sTilt };

    // Top face
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(tA.x, tA.y);
    ctx.lineTo(tB.x, tB.y);
    ctx.lineTo(tC.x, tC.y);
    ctx.lineTo(tD.x, tD.y);
    ctx.closePath();
    ctx.fill();

    // Right side face
    ctx.fillStyle = darken(accent, 0.72);
    ctx.beginPath();
    ctx.moveTo(tB.x, tB.y);
    ctx.lineTo(tC.x, tC.y);
    ctx.lineTo(bC.x, bC.y);
    ctx.lineTo(bB.x, bB.y);
    ctx.closePath();
    ctx.fill();

    // Front face (skewed to match isometric plane + mapped with the person's photo!)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(tA.x, tA.y);
    ctx.lineTo(tB.x, tB.y);
    ctx.lineTo(bB.x, bB.y);
    ctx.lineTo(bA.x, bA.y);
    ctx.closePath();
    ctx.fill();

    if (img) {
      ctx.save();
      // Affine transform mapping unit square [0..1, 0..1] onto front face parallelogram
      const pad = 2.5 * s;
      const ux = fw - pad * 2;
      const uy = (fTilt / fw) * ux;
      const vx = 0;
      const vy = ch - pad * 2;
      ctx.transform(ux / img.width, uy / img.width, vx / img.height, vy / img.height, tA.x + pad, tA.y + pad + (fTilt / fw) * pad);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }
  }

  drawShadowOval(ctx, x, y, z, rx, ry, camX, camY) {
    const p = this.project(x, y, z, camX, camY);
    ctx.fillStyle = 'rgba(15, 28, 45, 0.22)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx * 48 * this.scale, ry * 42 * this.scale, 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  drawShadowRect(ctx, x0, y0, x1, y1, z, camX, camY) {
    const a = this.project(x0, y0, z, camX, camY);
    const b = this.project(x1, y0, z, camX, camY);
    const c = this.project(x1, y1, z, camX, camY);
    const d = this.project(x0, y1, z, camX, camY);
    ctx.fillStyle = 'rgba(12, 22, 36, 0.25)';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }

  roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}

CC.Renderer = Renderer;
})(window.CrossyCrew = window.CrossyCrew || {});
