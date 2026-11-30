// The two creatures of Emberfall Hollow: the player, a lone forager with a lantern and
// an axe, and the grey wolves that hunt the dark.
import { PLAYER, WOLF, WORLD } from './config.js';
import { clamp, distance, angleTo } from './rng.js';

export class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.facing = -Math.PI / 2;
    this.health = PLAYER.maxHealth;
    this.hunger = PLAYER.maxHunger;
    this.inventory = { wood: 0, stone: 0, berries: 0, meat: 0 };
    this.selected = 'berries';
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.gatherTimer = 0;
    this.gatherTarget = null;
    this.walkPhase = 0;
    this.moving = false;
    this.hurtFlash = 0;
    this.daysSurvived = 0;
    this.wolvesSlain = 0;
    this.gathered = 0;
  }

  move(dx, dy, dt, world) {
    if (dx === 0 && dy === 0) {
      this.moving = false;
      return;
    }
    this.moving = true;
    this.facing = Math.atan2(dy, dx);
    this.walkPhase += dt * 11;
    const speed = this.inPond(world) ? PLAYER.speed * 0.55 : PLAYER.speed;
    const nextX = this.x + dx * speed * dt;
    const nextY = this.y + dy * speed * dt;
    if (!world.blockedAt(nextX, this.y, PLAYER.radius)) this.x = nextX;
    if (!world.blockedAt(this.x, nextY, PLAYER.radius)) this.y = nextY;
    const clamped = { x: clamp(this.x, PLAYER.radius + 8, WORLD.width - PLAYER.radius - 8), y: clamp(this.y, PLAYER.radius + 8, WORLD.height - PLAYER.radius - 8) };
    this.x = clamped.x;
    this.y = clamped.y;
  }

  inPond(world) {
    return world.inPond(this.x, this.y);
  }

  startGather(resource) {
    this.gatherTarget = resource;
    this.gatherTimer = PLAYER.gatherSeconds;
  }

  cancelGather() {
    this.gatherTarget = null;
    this.gatherTimer = 0;
  }

  /** Returns the gathered loot when the chop finishes, else null. */
  updateGather(dt, world) {
    if (!this.gatherTarget) return null;
    if (this.gatherTarget.item.amount <= 0) {
      this.cancelGather();
      return null;
    }
    if (distance(this.x, this.y, this.gatherTarget.item.x, this.gatherTarget.item.y) > PLAYER.gatherRange + 26) {
      this.cancelGather();
      return null;
    }
    this.gatherTimer -= dt;
    if (this.gatherTimer > 0) return null;
    const loot = world.gather(this.gatherTarget);
    this.gathered += 1;
    this.cancelGather();
    return loot;
  }

  eatSelected() {
    if (this.selected === 'berries' && this.inventory.berries > 0) {
      this.inventory.berries -= 1;
      this.hunger = Math.min(PLAYER.maxHunger, this.hunger + 26);
      this.health = Math.min(PLAYER.maxHealth, this.health + 4);
      return 'berries';
    }
    if (this.selected === 'meat' && this.inventory.meat > 0) {
      this.inventory.meat -= 1;
      this.hunger = Math.min(PLAYER.maxHunger, this.hunger + 40);
      return 'meat';
    }
    return null;
  }

  drain(dt, sheltered) {
    this.hunger = Math.max(0, this.hunger - PLAYER.hungerDrainPerSecond * dt);
    if (this.hunger <= 0) this.health -= PLAYER.starveDamagePerSecond * dt;
    if (sheltered) this.health = Math.min(PLAYER.maxHealth, this.health + 2.2 * dt);
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.attackTimer > 0) this.attackTimer -= dt;
  }

  takeHit(damage) {
    this.health -= damage;
    this.hurtFlash = 0.35;
  }

  get alive() {
    return this.health > 0;
  }

  get score() {
    return this.daysSurvived * 100 + this.gathered * 5 + this.wolvesSlain * 25
      + this.inventory.wood + this.inventory.stone + this.inventory.berries * 2;
  }
}

export class Wolf {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.health = WOLF.health;
    this.radius = WOLF.radius;
    this.biteTimer = 0;
    this.phase = Math.random() * Math.PI * 2;
    this.growled = false;
    this.circling = 0;
  }

  update(dt, player, world, isNight) {
    const d = distance(this.x, this.y, player.x, player.y);
    const fire = world.nearestFire(player.x, player.y, WOLF.fireKeepOut);
    const speed = (isNight ? WOLF.nightSpeed : WOLF.speed);
    let targetX = player.x;
    let targetY = player.y;
    if (fire && d < WOLF.fireKeepOut + 60) {
      // Wolves will not step into a campfire's glow: they circle its edge, snarling.
      const angle = angleTo(fire.x, fire.y, this.x, this.y) + dt * 0.5;
      targetX = fire.x + Math.cos(angle) * (WOLF.fireKeepOut + 10);
      targetY = fire.y + Math.sin(angle) * (WOLF.fireKeepOut + 10);
      this.circling += dt;
      if (!this.growled) { this.growled = true; return 'growl'; }
    } else {
      this.circling = 0;
    }
    if (d > WOLF.senseRadius && !isNight) return null;
    if (d > 4) {
      const angle = angleTo(this.x, this.y, targetX, targetY);
      const step = speed * dt;
      const nextX = this.x + Math.cos(angle) * step;
      const nextY = this.y + Math.sin(angle) * step;
      if (!world.blockedAt(nextX, this.y, this.radius)) this.x = nextX;
      if (!world.blockedAt(this.x, nextY, this.radius)) this.y = nextY;
      this.phase += dt * 9;
    }
    if (this.biteTimer > 0) this.biteTimer -= dt;
    if (d < this.radius + PLAYER.radius + 8 && this.biteTimer <= 0) {
      this.biteTimer = WOLF.biteCooldown;
      return 'bite';
    }
    return null;
  }

  takeHit() {
    this.health -= 1;
    return this.health <= 0;
  }
}

export function spawnWolfAtEdge(player, world) {
  const angle = Math.random() * Math.PI * 2;
  const radius = 560 + Math.random() * 160;
  const x = clamp(player.x + Math.cos(angle) * radius, 60, WORLD.width - 60);
  const y = clamp(player.y + Math.sin(angle) * radius, 60, WORLD.height - 60);
  return new Wolf(x, y);
}
