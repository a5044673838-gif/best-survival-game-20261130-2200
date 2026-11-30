// Everything the eye sees: terrain, trees and water, the player and the wolves, firelight
// and night, and the HUD in the same wood-and-ember art as the world.
import { VIEW, WORLD, PLAYER, WOLF, COST, COLOURS, DAY_FRACTION, DUSK_FRACTION } from './config.js';
import { KIND_TREE, KIND_ROCK, KIND_BUSH } from './world.js';
import { clamp } from './rng.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_OVER = 'over';

function lerp(a, b, t) { return a + (b - a) * t; }

function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',')})`;
}

/** 0 = high noon, 1 = deep night. `time` is the fraction through the day cycle. */
export function darknessAt(time) {
  if (time < DAY_FRACTION) return 0;
  if (time < DUSK_FRACTION) return (time - DAY_FRACTION) / (DUSK_FRACTION - DAY_FRACTION) * 0.45;
  if (time < 0.95) return 0.45 + (time - DUSK_FRACTION) / (0.95 - DUSK_FRACTION) * 0.55;
  return 1 - (time - 0.95) / 0.05 * 0.85;
}

export function phaseName(time) {
  if (time < DAY_FRACTION) return 'Day';
  if (time < DUSK_FRACTION) return 'Dusk';
  if (time < 0.95) return 'Night';
  return 'Dawn';
}

export function timeOfDayLabel(time) {
  const hours = 6 + time * 24;
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = VIEW.width;
    this.lightCanvas.height = VIEW.height;
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.camera = { x: 0, y: 0 };
    this.shake = 0;
  }

  focus(player) {
    const targetX = clamp(player.x - VIEW.width / 2, 0, WORLD.width - VIEW.width);
    const targetY = clamp(player.y - VIEW.height / 2, 0, WORLD.height - VIEW.height);
    this.camera.x = lerp(this.camera.x, targetX, 0.12);
    this.camera.y = lerp(this.camera.y, targetY, 0.12);
  }

  snapTo(player) {
    this.camera.x = clamp(player.x - VIEW.width / 2, 0, WORLD.width - VIEW.width);
    this.camera.y = clamp(player.y - VIEW.height / 2, 0, WORLD.height - VIEW.height);
  }

  draw(state) {
    const ctx = this.ctx;
    const { world, player, wolves, time, day, screen, messages, gatherProgress } = state;
    const dark = darknessAt(time);
    const night = dark > 0.5;
    ctx.save();
    if (this.shake > 0.2) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    const camX = Math.round(this.camera.x);
    const camY = Math.round(this.camera.y);

    this.drawGround(ctx, world, camX, camY, dark);
    this.drawPond(ctx, world, camX, camY, dark);
    this.drawShelters(ctx, world, camX, camY, dark);
    this.drawResources(ctx, world, camX, camY, dark, time);
    this.drawFires(ctx, world, camX, camY, time);
    for (const wolf of wolves) this.drawWolf(ctx, wolf, camX, camY, dark);
    this.drawPlayer(ctx, player, camX, camY, state);
    this.drawWeather(ctx, world, camX, camY);
    this.applyNight(ctx, world, player, time, dark);
    ctx.restore();

    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSE) {
      this.drawHud(ctx, state);
      if (gatherProgress > 0) this.drawGatherBar(ctx, gatherProgress);
    }
    this.drawMessages(ctx, messages);
    if (screen === SCREEN_TITLE) this.drawTitle(ctx, state);
    if (screen === SCREEN_PAUSE) this.drawPause(ctx);
    if (screen === SCREEN_OVER) this.drawGameOver(ctx, state);
    if (player.hurtFlash > 0) {
      ctx.fillStyle = `rgba(200, 30, 20, ${player.hurtFlash * 0.55})`;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
  }

  drawGround(ctx, world, camX, camY, dark) {
    ctx.fillStyle = mixHex(COLOURS.grassDay, COLOURS.grassNight, dark);
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    for (const patch of world.patches) {
      const x = patch.x - camX;
      const y = patch.y - camY;
      if (x < -patch.r || y < -patch.r || x > VIEW.width + patch.r || y > VIEW.height + patch.r) continue;
      ctx.fillStyle = patch.tone > 0.5 ? mixHex('#6b9a52', '#243d2a', dark) : mixHex('#527a3e', '#182a1e', dark);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(x, y, patch.r, patch.r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (const flower of world.flowers) {
      const x = flower.x - camX;
      const y = flower.y - camY;
      if (x < 0 || y < 0 || x > VIEW.width || y > VIEW.height) continue;
      ctx.fillStyle = flower.colour;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(x, y, 3, 3);
      ctx.globalAlpha = 1;
    }
    // The hollow: a worn dirt clearing where the player wakes.
    ctx.fillStyle = mixHex(COLOURS.dirt, '#4a3826', dark);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(world.clearing.x - camX, world.clearing.y - camY, world.clearing.r, world.clearing.r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawPond(ctx, world, camX, camY, dark) {
    const pond = world.pond;
    ctx.fillStyle = mixHex(COLOURS.water, '#16283e', dark);
    ctx.beginPath();
    ctx.ellipse(pond.x - camX, pond.y - camY, pond.rx, pond.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 244, 230, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(pond.x - camX, pond.y - camY, pond.rx - 14, pond.ry - 10, 0, 0.2, Math.PI * 0.9);
    ctx.stroke();
  }

  drawShelters(ctx, world, camX, camY, dark) {
    for (const shelter of world.shelters) {
      const x = shelter.x - camX;
      const y = shelter.y - camY;
      ctx.fillStyle = mixHex('#7a5230', '#3d2a18', dark);
      ctx.beginPath();
      ctx.moveTo(x - 46, y + 22);
      ctx.lineTo(x - 30, y - 30);
      ctx.lineTo(x + 30, y - 30);
      ctx.lineTo(x + 46, y + 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = mixHex('#a97a45', '#54371f', dark);
      ctx.beginPath();
      ctx.moveTo(x - 52, y - 24);
      ctx.lineTo(x, y - 62);
      ctx.lineTo(x + 52, y - 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2c1d10';
      ctx.fillRect(x - 10, y - 2, 20, 24);
      ctx.fillStyle = mixHex('#e8b34b', '#8a6a2a', dark);
      ctx.fillRect(x - 10, y - 2, 20, 4);
    }
  }

  drawResources(ctx, world, camX, camY, dark, time) {
    const sway = Math.sin(time * 2.2) * 0.02;
    for (const tree of world.trees) {
      const x = tree.x - camX;
      const y = tree.y - camY;
      if (x < -60 || y < -90 || x > VIEW.width + 60 || y > VIEW.height + 90) continue;
      const bare = tree.amount <= 0;
      ctx.fillStyle = mixHex(COLOURS.trunk, '#2c1e10', dark);
      ctx.fillRect(x - 5, y - 6, 10, 26);
      const pine = bare ? mixHex('#3a5a3a', '#1a2a1e', dark) : mixHex(COLOURS.pineLight, COLOURS.pineDark, dark);
      ctx.fillStyle = pine;
      ctx.save();
      ctx.translate(x, y - 8);
      ctx.rotate(sway);
      ctx.beginPath();
      ctx.moveTo(0, -62);
      ctx.lineTo(-30, -6);
      ctx.lineTo(30, -6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(-24, 2);
      ctx.lineTo(24, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (!bare) {
        ctx.fillStyle = mixHex('#7a4a22', '#3a2410', dark);
        ctx.beginPath();
        ctx.arc(x + 12, y - 30, 3.5, 0, Math.PI * 2);
        ctx.arc(x - 14, y - 18, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const rock of world.rocks) {
      const x = rock.x - camX;
      const y = rock.y - camY;
      if (x < -50 || y < -50 || x > VIEW.width + 50 || y > VIEW.height + 50) continue;
      ctx.fillStyle = mixHex(COLOURS.rock, COLOURS.rockDark, dark);
      ctx.beginPath();
      ctx.moveTo(x - 22, y + 10);
      ctx.lineTo(x - 14, y - 14);
      ctx.lineTo(x + 8, y - 18);
      ctx.lineTo(x + 22, y + 4);
      ctx.lineTo(x + 12, y + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(x - 14, y - 14);
      ctx.lineTo(x + 8, y - 18);
      ctx.lineTo(x + 2, y - 4);
      ctx.closePath();
      ctx.fill();
    }
    for (const bush of world.bushes) {
      const x = bush.x - camX;
      const y = bush.y - camY;
      if (x < -50 || y < -50 || x > VIEW.width + 50 || y > VIEW.height + 50) continue;
      ctx.fillStyle = mixHex('#2f6b3a', '#162e1c', dark);
      ctx.beginPath();
      ctx.arc(x, y, 20, 0, Math.PI * 2);
      ctx.arc(x - 12, y + 6, 13, 0, Math.PI * 2);
      ctx.arc(x + 13, y + 6, 13, 0, Math.PI * 2);
      ctx.fill();
      if (bush.amount > 0) {
        ctx.fillStyle = COLOURS.berry;
        for (let i = 0; i < 5; i += 1) {
          const a = (i / 5) * Math.PI * 2 + bush.sway;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * 12, y + Math.sin(a) * 8 - 2, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawFires(ctx, world, camX, camY, time) {
    for (const fire of world.fires) {
      const x = fire.x - camX;
      const y = fire.y - camY;
      const flicker = 1 + Math.sin(time * 11 + fire.x) * 0.12 + Math.sin(time * 23) * 0.08;
      ctx.fillStyle = '#6b6b72';
      ctx.beginPath();
      ctx.arc(x - 14, y + 8, 7, 0, Math.PI * 2);
      ctx.arc(x + 14, y + 8, 7, 0, Math.PI * 2);
      ctx.arc(x, y + 12, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLOURS.fireEdge;
      ctx.beginPath();
      ctx.moveTo(x - 13 * flicker, y + 6);
      ctx.quadraticCurveTo(x - 8 * flicker, y - 26 * flicker, x, y - 34 * flicker);
      ctx.quadraticCurveTo(x + 8 * flicker, y - 26 * flicker, x + 13 * flicker, y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COLOURS.fireMid;
      ctx.beginPath();
      ctx.moveTo(x - 8 * flicker, y + 6);
      ctx.quadraticCurveTo(x - 5, y - 18 * flicker, x, y - 24 * flicker);
      ctx.quadraticCurveTo(x + 5, y - 18 * flicker, x + 8 * flicker, y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COLOURS.fireCore;
      ctx.beginPath();
      ctx.arc(x, y - 2, 5.5 * flicker, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawWolf(ctx, wolf, camX, camY, dark) {
    const x = wolf.x - camX;
    const y = wolf.y - camY;
    if (x < -70 || y < -70 || x > VIEW.width + 70 || y > VIEW.height + 70) return;
    const bob = Math.sin(wolf.phase) * 2;
    const body = mixHex(COLOURS.wolfFur, COLOURS.wolfDark, dark);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(x, y + bob, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head, ears, tail and legs: a wolf reads as a wolf at a glance.
    ctx.beginPath();
    ctx.arc(x + 26, y - 4 + bob, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 20, y - 12 + bob);
    ctx.lineTo(x + 24, y - 22 + bob);
    ctx.lineTo(x + 28, y - 12 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 28, y - 12 + bob);
    ctx.lineTo(x + 32, y - 22 + bob);
    ctx.lineTo(x + 36, y - 12 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = mixHex('#2c2f38', '#14161c', dark);
    ctx.beginPath();
    ctx.moveTo(x - 24, y - 2 + bob);
    ctx.quadraticCurveTo(x - 40, y - 10 + bob, x - 38, y - 22 + bob);
    ctx.quadraticCurveTo(x - 28, y - 12 + bob, x - 22, y - 6 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = body;
    ctx.lineWidth = 4;
    const legSwing = Math.sin(wolf.phase) * 4;
    ctx.beginPath();
    ctx.moveTo(x - 14, y + 8); ctx.lineTo(x - 14 + legSwing, y + 18);
    ctx.moveTo(x + 14, y + 8); ctx.lineTo(x + 14 - legSwing, y + 18);
    ctx.stroke();
    // Glowing eyes: the threat you spot first at night.
    ctx.fillStyle = dark > 0.4 ? '#ffdf5e' : '#e83a1e';
    ctx.beginPath();
    ctx.arc(x + 29, y - 6 + bob, 2.2, 0, Math.PI * 2);
    ctx.arc(x + 33, y - 6 + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if (wolf.health < WOLF.health) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x - 18, y - 30 + bob, 36, 5);
      ctx.fillStyle = '#d94f3d';
      ctx.fillRect(x - 18, y - 30 + bob, 36 * (wolf.health / WOLF.health), 5);
    }
  }

  drawPlayer(ctx, player, camX, camY, state) {
    const x = player.x - camX;
    const y = player.y - camY;
    const dark = darknessAt(state.time);
    const bob = player.moving ? Math.sin(player.walkPhase) * 2 : Math.sin(state.time * 3) * 1;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 16, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak, hood, face and the lantern that swings at the hip.
    ctx.fillStyle = mixHex(COLOURS.playerCloak, '#5e2015', dark);
    ctx.beginPath();
    ctx.moveTo(x, y - 14 + bob);
    ctx.quadraticCurveTo(x - 15, y + 16, x - 12, y + 16);
    ctx.lineTo(x + 12, y + 16);
    ctx.quadraticCurveTo(x + 15, y + 16, x, y - 14 + bob);
    ctx.fill();
    ctx.fillStyle = mixHex(COLOURS.playerHood, '#7a5a1e', dark);
    ctx.beginPath();
    ctx.arc(x, y - 16 + bob, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2d8a8';
    ctx.beginPath();
    ctx.arc(x + Math.cos(player.facing) * 3, y - 16 + bob + Math.sin(player.facing) * 3, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c1d10';
    ctx.beginPath();
    ctx.arc(x + Math.cos(player.facing) * 5, y - 17 + bob + Math.sin(player.facing) * 3, 1.6, 0, Math.PI * 2);
    ctx.arc(x + Math.cos(player.facing) * 5, y - 14 + bob + Math.sin(player.facing) * 3, 1.6, 0, Math.PI * 2);
    ctx.fill();
    // Axe, held out while attacking.
    const swing = player.attackTimer > 0 ? Math.sin((player.attackTimer / 0.22) * Math.PI) * 1.1 : 0.25;
    const axeAngle = player.facing - 0.9 + swing * 1.6;
    const hx = x + Math.cos(axeAngle) * 20;
    const hy = y - 4 + bob + Math.sin(axeAngle) * 20;
    ctx.strokeStyle = '#8a6b48';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - 4 + bob);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = '#c9ccd4';
    ctx.beginPath();
    ctx.arc(hx + Math.cos(axeAngle) * 7, hy + Math.sin(axeAngle) * 7, 6, 0, Math.PI * 2);
    ctx.fill();
    // Lantern glow spot at the hip.
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(x - Math.cos(player.facing) * 12, y + 8 + bob, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Gather progress ring over the head.
    if (state.gatherProgress > 0) {
      ctx.strokeStyle = 'rgba(242, 234, 216, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y - 34 + bob, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(x, y - 34 + bob, 12, -Math.PI / 2, -Math.PI / 2 + state.gatherProgress * Math.PI * 2);
      ctx.stroke();
    }
  }

  drawWeather(ctx, world, camX, camY) {
    if (world.raining) {
      ctx.strokeStyle = 'rgba(200, 220, 240, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const drop of world.rain) {
        const x = drop.x - camX;
        const y = drop.y - camY;
        if (x < -20 || y < -20 || x > VIEW.width + 20 || y > VIEW.height + 20) continue;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 4, y + 14);
      }
      ctx.stroke();
    }
    for (const ember of world.embers) {
      const x = ember.x - camX;
      const y = ember.y - camY;
      ctx.fillStyle = `rgba(255, ${140 + Math.floor(ember.life * 60)}, 40, ${clamp(ember.life, 0, 1)})`;
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  applyNight(ctx, world, player, time, dark) {
    if (dark <= 0.02) return;
    const light = this.lightCtx;
    light.globalCompositeOperation = 'source-over';
    light.clearRect(0, 0, VIEW.width, VIEW.height);
    light.fillStyle = `rgba(6, 10, 34, ${dark})`;
    light.fillRect(0, 0, VIEW.width, VIEW.height);
    light.globalCompositeOperation = 'destination-out';
    const punch = (wx, wy, radius, strength) => {
      const x = wx - this.camera.x;
      const y = wy - this.camera.y;
      const gradient = light.createRadialGradient(x, y, 8, x, y, radius);
      gradient.addColorStop(0, `rgba(0,0,0,${strength})`);
      gradient.addColorStop(0.7, `rgba(0,0,0,${strength * 0.55})`);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      light.fillStyle = gradient;
      light.beginPath();
      light.arc(x, y, radius, 0, Math.PI * 2);
      light.fill();
    };
    punch(player.x, player.y, 190, 0.92);
    for (const fire of world.fires) punch(fire.x, fire.y, 265, 0.98);
    for (const shelter of world.shelters) punch(shelter.x, shelter.y, 120, 0.5);
    ctx.drawImage(this.lightCanvas, 0, 0);
  }

  drawHud(ctx, state) {
    const { player, day, time, wolves } = state;
    ctx.font = '600 15px system-ui, sans-serif';
    // Top-left panel: day, clock, health, hunger.
    ctx.fillStyle = COLOURS.hudPanel;
    this.roundRect(ctx, 12, 12, 268, 118, 10);
    ctx.fill();
    ctx.fillStyle = COLOURS.hudText;
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(`Day ${day}`, 26, 38);
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = COLOURS.hudMuted;
    ctx.fillText(`${phaseName(time)}  ${timeOfDayLabel(time)}`, 108, 37);
    // Day progress arc.
    ctx.strokeStyle = 'rgba(242, 234, 216, 0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(252, 32, 11, -Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = time < DAY_FRACTION ? '#ffd23e' : '#8fa8ff';
    ctx.beginPath();
    ctx.arc(252, 32, 11, -Math.PI / 2, -Math.PI / 2 + time * Math.PI * 2);
    ctx.stroke();
    this.bar(ctx, 26, 52, 230, 16, player.health / PLAYER.maxHealth, COLOURS.health, `Health  ${Math.ceil(player.health)}`);
    this.bar(ctx, 26, 78, 230, 16, player.hunger / PLAYER.maxHunger, COLOURS.hunger, `Hunger  ${Math.ceil(player.hunger)}`);
    ctx.fillStyle = COLOURS.hudMuted;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(player.hunger <= 25 ? 'Hungry! Eat berries (F)' : 'Gather by day. Build before dark.', 26, 118);

    // Top-right panel: score and the night's threat count.
    ctx.fillStyle = COLOURS.hudPanel;
    this.roundRect(ctx, VIEW.width - 220, 12, 208, 64, 10);
    ctx.fill();
    ctx.fillStyle = COLOURS.hudText;
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(`Score ${player.score}`, VIEW.width - 204, 38);
    ctx.fillStyle = wolves.length > 0 ? '#ff9a7a' : COLOURS.hudMuted;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(wolves.length > 0 ? `Wolves near: ${wolves.length}` : 'No wolves near', VIEW.width - 204, 60);

    // Bottom inventory bar.
    const slots = [
      { key: '1', name: 'Wood', count: player.inventory.wood, colour: '#a97a45', selected: player.selected === 'wood' },
      { key: '2', name: 'Stone', count: player.inventory.stone, colour: '#9a9aa2', selected: player.selected === 'stone' },
      { key: '3', name: 'Berries', count: player.inventory.berries, colour: '#c73e4e', selected: player.selected === 'berries' },
      { key: '4', name: 'Meat', count: player.inventory.meat, colour: '#b8452e', selected: player.selected === 'meat' },
    ];
    const barWidth = slots.length * 92 + 16;
    const barX = (VIEW.width - barWidth) / 2;
    const barY = VIEW.height - 66;
    ctx.fillStyle = COLOURS.hudPanel;
    this.roundRect(ctx, barX, barY, barWidth, 56, 10);
    ctx.fill();
    slots.forEach((slot, i) => {
      const x = barX + 8 + i * 92;
      if (slot.selected) {
        ctx.strokeStyle = '#ffd23e';
        ctx.lineWidth = 2.5;
        this.roundRect(ctx, x, barY + 6, 84, 44, 7);
        ctx.stroke();
      }
      ctx.fillStyle = slot.colour;
      ctx.beginPath();
      ctx.arc(x + 16, barY + 28, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLOURS.hudText;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(String(slot.count), x + 32, barY + 26);
      ctx.fillStyle = COLOURS.hudMuted;
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(`${slot.key} ${slot.name}`, x + 32, barY + 42);
    });
    // Build costs, always visible so choices are legible.
    ctx.fillStyle = COLOURS.hudPanel;
    this.roundRect(ctx, 12, VIEW.height - 66, 250, 56, 10);
    ctx.fill();
    ctx.fillStyle = COLOURS.hudText;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(`Q  Campfire  (${COST.campfireWood} wood)`, 24, VIEW.height - 44);
    ctx.fillText(`B  Shelter  (${COST.shelterWood} wood + ${COST.shelterStone} stone)`, 24, VIEW.height - 24);
    ctx.fillStyle = COLOURS.hudMuted;
    ctx.fillText('F eat  •  Space attack  •  P pause', VIEW.width - 252, VIEW.height - 24);
  }

  bar(ctx, x, y, width, height, fraction, colour, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    this.roundRect(ctx, x, y, width, height, height / 2);
    ctx.fill();
    ctx.fillStyle = colour;
    if (fraction > 0) {
      this.roundRect(ctx, x + 2, y + 2, Math.max(6, (width - 4) * clamp(fraction, 0, 1)), height - 4, (height - 4) / 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff8e8';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(label, x + 8, y + height - 4.5);
  }

  drawGatherBar(ctx, progress) {
    const width = 220;
    const x = (VIEW.width - width) / 2;
    const y = VIEW.height - 96;
    ctx.fillStyle = COLOURS.hudPanel;
    this.roundRect(ctx, x - 10, y - 8, width + 20, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(x, y, width * progress, 14);
    ctx.fillStyle = COLOURS.hudText;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('Gathering…', x + width / 2 - 34, y + 30);
  }

  drawMessages(ctx, messages) {
    ctx.font = '600 15px system-ui, sans-serif';
    let y = 150;
    for (const message of messages) {
      ctx.globalAlpha = clamp(message.life, 0, 1);
      const width = ctx.measureText(message.text).width + 24;
      ctx.fillStyle = COLOURS.hudPanel;
      this.roundRect(ctx, (VIEW.width - width) / 2, y, width, 28, 8);
      ctx.fill();
      ctx.fillStyle = COLOURS.hudText;
      ctx.fillText(message.text, (VIEW.width - width) / 2 + 12, y + 19);
      y += 36;
    }
    ctx.globalAlpha = 1;
  }

  drawTitle(ctx, state) {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = '800 58px Georgia, serif';
    ctx.fillText('EMBERFALL HOLLOW', VIEW.width / 2, 190);
    ctx.fillStyle = '#f2ead8';
    ctx.font = 'italic 22px Georgia, serif';
    ctx.fillText('A night in the pines. Gather by day — the wolves own the dark.', VIEW.width / 2, 232);
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillStyle = '#c9bd9f';
    const lines = [
      'WASD / arrows — move      E — gather wood, stone, berries      Space / click — swing axe',
      'Q — build campfire (5 wood, keeps wolves out)      B — build shelter (6 wood + 3 stone, heals you)',
      '1–4 — choose food or material      F — eat      P — pause',
      '',
      `Best so far: ${state.best} points — survive as many days as you can.`,
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, 300 + i * 30));
    ctx.fillStyle = '#ffd23e';
    ctx.font = '700 24px system-ui, sans-serif';
    const pulse = 0.65 + Math.sin(state.time * 4) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillText('Press Enter to begin', VIEW.width / 2, 510);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  drawPause(ctx) {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2ead8';
    ctx.font = '800 44px Georgia, serif';
    ctx.fillText('Paused', VIEW.width / 2, 330);
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText('Press P to carry on', VIEW.width / 2, 372);
    ctx.textAlign = 'left';
  }

  drawGameOver(ctx, state) {
    ctx.fillStyle = 'rgba(10, 6, 6, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8a13c';
    ctx.font = '800 52px Georgia, serif';
    ctx.fillText('The hollow keeps you', VIEW.width / 2, 260);
    ctx.fillStyle = '#f2ead8';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText(`You survived ${state.day} day${state.day === 1 ? '' : 's'} — score ${state.player.score}`, VIEW.width / 2, 310);
    ctx.fillText(`Gathered ${state.player.gathered} times  •  Wolves slain ${state.player.wolvesSlain}`, VIEW.width / 2, 342);
    ctx.fillStyle = '#ffd23e';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('Press R to try again', VIEW.width / 2, 410);
    ctx.textAlign = 'left';
  }

  roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }
}
