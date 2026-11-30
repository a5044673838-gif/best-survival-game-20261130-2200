// The valley itself: terrain patches, gatherable trees/rocks/bushes, and the things the
// player builds (campfires and shelters). Everything is placed from a seed so a staged
// screenshot scene is reproducible.
import { WORLD, YIELD } from './config.js';
import { mulberry32, range, clamp } from './rng.js';

export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BUSH = 'bush';

export class World {
  constructor(seed = 20261130) {
    this.seed = seed;
    this.random = mulberry32(seed);
    this.trees = [];
    this.rocks = [];
    this.bushes = [];
    this.fires = []; // {x, y, fuel}
    this.shelters = []; // {x, y}
    this.pond = { x: 1960, y: 420, rx: 230, ry: 150 };
    this.clearing = { x: 1300, y: 900, r: 330 }; // the hollow where the player starts
    this.patches = []; // grass tone patches
    this.flowers = [];
    this.rain = []; // {x, y, speed}
    this.embers = []; // {x, y, vx, vy, life}
    this.raining = false;
    this.generate();
  }

  generate() {
    const r = this.random;
    for (let i = 0; i < 46; i += 1) {
      this.patches.push({ x: range(r, 60, WORLD.width - 60), y: range(r, 60, WORLD.height - 60), r: range(r, 90, 260), tone: r() });
    }
    for (let i = 0; i < 130; i += 1) {
      this.flowers.push({ x: range(r, 40, WORLD.width - 40), y: range(r, 40, WORLD.height - 40), colour: ['#e8b34b', '#d96a8a', '#f2ead8', '#c98a4b'][Math.floor(r() * 4)] });
    }
    const place = (list, count, minGap, radius) => {
      let guard = 0;
      while (list.length < count && guard < 3000) {
        guard += 1;
        const x = range(r, 70, WORLD.width - 70);
        const y = range(r, 70, WORLD.height - 70);
        if (Math.hypot(x - this.clearing.x, y - this.clearing.y) < this.clearing.r * 0.55) continue;
        if (Math.hypot((x - this.pond.x) / this.pond.rx, (y - this.pond.y) / this.pond.ry) < 1.15) continue;
        let ok = true;
        for (const other of list) {
          if (Math.hypot(x - other.x, y - other.y) < minGap) { ok = false; break; }
        }
        if (ok) list.push({ x, y, radius, amount: radius, sway: r() * Math.PI * 2 });
      }
    };
    place(this.trees, 64, 110, 26);
    place(this.rocks, 26, 130, 22);
    place(this.bushes, 30, 120, 20);
    // A node holds a few gathers, then stands bare until it regrows.
    for (const tree of this.trees) { tree.maxAmount = YIELD.treeWood; tree.amount = tree.maxAmount; }
    for (const rock of this.rocks) { rock.maxAmount = YIELD.rockStone; rock.amount = rock.maxAmount; }
    for (const bush of this.bushes) { bush.maxAmount = YIELD.bushBerries; bush.amount = bush.maxAmount; }
  }

  nearestResource(x, y, maxDistance) {
    let best = null;
    let bestDistance = maxDistance;
    const scan = (list, kind) => {
      for (const item of list) {
        if (item.amount <= 0) continue;
        const d = Math.hypot(item.x - x, item.y - y);
        if (d < bestDistance) { bestDistance = d; best = { kind, item, distance: d }; }
      }
    };
    scan(this.trees, KIND_TREE);
    scan(this.rocks, KIND_ROCK);
    scan(this.bushes, KIND_BUSH);
    return best;
  }

  gather(resource) {
    const { kind, item } = resource;
    item.amount -= 1;
    if (kind === KIND_TREE) return { wood: 1 };
    if (kind === KIND_ROCK) return { stone: 1 };
    return { berries: 1 };
  }

  resourceYield(resource) {
    if (resource.kind === KIND_TREE) return YIELD.treeWood;
    if (resource.kind === KIND_ROCK) return YIELD.rockStone;
    return YIELD.bushBerries;
  }

  resourceLabel(resource) {
    if (resource.kind === KIND_TREE) return 'pine tree';
    if (resource.kind === KIND_ROCK) return 'stone';
    return 'berry bush';
  }

  buildCampfire(x, y) {
    this.fires.push({ x, y, fuel: 100 });
    return this.fires[this.fires.length - 1];
  }

  buildShelter(x, y) {
    this.shelters.push({ x, y });
    return this.shelters[this.shelters.length - 1];
  }

  nearestFire(x, y, maxDistance) {
    let best = null;
    let bestDistance = maxDistance;
    for (const fire of this.fires) {
      const d = Math.hypot(fire.x - x, fire.y - y);
      if (d < bestDistance) { bestDistance = d; best = fire; }
    }
    return best;
  }

  nearShelter(x, y, maxDistance) {
    for (const shelter of this.shelters) {
      if (Math.hypot(shelter.x - x, shelter.y - y) < maxDistance) return shelter;
    }
    return null;
  }

  blockedAt(x, y, radius) {
    // Trees and rocks are solid; bushes, fires and shelters are not.
    for (const tree of this.trees) {
      if (tree.amount > 0 && Math.hypot(tree.x - x, tree.y - y) < tree.radius * 0.55 + radius) return true;
    }
    for (const rock of this.rocks) {
      if (rock.amount > 0 && Math.hypot(rock.x - x, rock.y - y) < rock.radius * 0.6 + radius) return true;
    }
    if (x < radius + 8 || y < radius + 8 || x > WORLD.width - radius - 8 || y > WORLD.height - radius - 8) return true;
    return false;
  }

  update(dt, time, isNight) {
    // Slow regrowth so the valley never runs dry.
    if (time % 1 < dt) {
      for (const list of [this.trees, this.rocks, this.bushes]) {
        for (const item of list) {
          if (item.amount < item.maxAmount) item.amount = Math.min(item.maxAmount, item.amount + 0.02);
        }
      }
    }
    for (const fire of this.fires) fire.fuel = Math.max(0, fire.fuel - dt * 0.35);
    this.fires = this.fires.filter((fire) => fire.fuel > 0);

    // Weather: occasional daytime rain; embers drift up from every campfire at night.
    if (!this.raining && !isNight && Math.random() < dt * 0.02) {
      this.raining = true;
      this.rain = [];
      for (let i = 0; i < 90; i += 1) this.rain.push({ x: Math.random() * WORLD.width, y: Math.random() * WORLD.height, speed: 520 + Math.random() * 160 });
    }
    if (this.raining) {
      for (const drop of this.rain) {
        drop.y += drop.speed * dt;
        drop.x -= drop.speed * 0.22 * dt;
        if (drop.y > WORLD.height) { drop.y = -10; drop.x = Math.random() * WORLD.width; }
      }
      if (Math.random() < dt * 0.08) this.raining = false;
    }
    this.embers = this.embers.filter((e) => e.life > 0);
    if (isNight) {
      for (const fire of this.fires) {
        if (Math.random() < dt * 22) {
          this.embers.push({ x: fire.x + (Math.random() - 0.5) * 22, y: fire.y - 6, vx: (Math.random() - 0.5) * 14, vy: -26 - Math.random() * 30, life: 1.4 + Math.random() });
        }
      }
    }
    for (const ember of this.embers) {
      ember.x += ember.vx * dt;
      ember.y += ember.vy * dt;
      ember.life -= dt;
    }
  }

  inPond(x, y) {
    return Math.hypot((x - this.pond.x) / this.pond.rx, (y - this.pond.y) / this.pond.ry) < 1;
  }
}

export function clampToWorld(x, y, radius) {
  return {
    x: clamp(x, radius + 8, WORLD.width - radius - 8),
    y: clamp(y, radius + 8, WORLD.height - radius - 8),
  };
}
