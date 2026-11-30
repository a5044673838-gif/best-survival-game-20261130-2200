// Emberfall Hollow: the game loop, the rules, and the screens. One file owns the state
// machine; the world, the creatures, the drawing and the sound live in their own files.
import { DAY_LENGTH, DAY_FRACTION, PLAYER, WOLF, COST } from './config.js';
import { World } from './world.js';
import { Player, Wolf, spawnWolfAtEdge } from './entities.js';
import { Input } from './input.js';
import { Renderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSE, SCREEN_OVER, phaseName } from './render.js';
import { SoundFX } from './audio.js';
import { stageShot } from './shots.js';

const SAVE_KEY = 'emberfall-hollow-best';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.sound = new SoundFX();
    this.input.onFirstGesture = () => this.sound.ensure();
    this.best = 0;
    try { this.best = Number(localStorage.getItem(SAVE_KEY) || 0); } catch { /* storage may be off */ }
    this.reset();
    this.screen = SCREEN_TITLE;
    this.messages = [];
    this.time = 0; // wall-clock seconds since the page loaded, for animation
    this.lastTimestamp = 0;
    this.pausedByHidden = false;
    this.shotName = new URLSearchParams(window.location.search).get('shot');
    if (this.shotName) {
      const staged = stageShot(this.shotName, this);
      this.screen = staged.screen;
      this.renderer.snapTo(this.player);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === SCREEN_PLAY) {
        this.screen = SCREEN_PAUSE;
        this.pausedByHidden = true;
      }
    });
  }

  reset() {
    this.world = new World(20261130);
    this.player = new Player(this.world.clearing.x, this.world.clearing.y);
    this.wolves = [];
    this.timeOfDay = 0.12;
    this.day = 1;
    this.spawnedTonight = 0;
    this.wasNight = false;
    this.gatherProgress = 0;
    this.queuedAttack = false;
    this.messages = [];
  }

  get isNight() {
    return phaseName(this.timeOfDay) === 'Night' || phaseName(this.timeOfDay) === 'Dusk';
  }

  addMessage(text) {
    this.messages.unshift({ text, life: 4.5 });
    if (this.messages.length > 3) this.messages.pop();
  }

  saveBest() {
    const score = this.player.score;
    if (score > this.best) {
      this.best = score;
      try { localStorage.setItem(SAVE_KEY, String(score)); } catch { /* storage may be off */ }
    }
  }

  start() {
    const loop = (timestamp) => {
      const dt = Math.min(0.05, (timestamp - this.lastTimestamp) / 1000 || 0.016);
      this.lastTimestamp = timestamp;
      this.time += dt;
      // A staged screenshot scene (?shot=…) is frozen after staging: the frame the
      // browser captures is exactly the staged frame, not seconds of live play later.
      if (this.screen === SCREEN_PLAY && !this.shotName) this.step(dt, false);
      this.render();
      this.input.endFrame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  step(dt, auto) {
    const player = this.player;
    const world = this.world;

    // The clock: a full day in DAY_LENGTH seconds; a new day begins at dawn.
    this.timeOfDay += dt / DAY_LENGTH;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= 1;
      this.day += 1;
      player.daysSurvived += 1;
      this.spawnedTonight = 0;
      this.sound.dawn();
      this.addMessage(`Day ${this.day} — you made it through the night`);
    }
    // Dusk counts as night: the wolves are already out when the light goes.
    const night = this.timeOfDay >= DAY_FRACTION && this.timeOfDay < 0.95;
    if (night && !this.wasNight) {
      this.sound.wolfHowl();
      this.addMessage('Night falls — the wolves come out');
    }
    this.wasNight = night;

    // Wolves arrive through the night, up to a few per night.
    if (night && this.spawnedTonight < WOLF.spawnPerNight && Math.random() < dt * 0.22) {
      this.wolves.push(spawnWolfAtEdge(player, world));
      this.spawnedTonight += 1;
    }
    if (!night && this.wolves.length > 0 && Math.random() < dt * 0.15) {
      this.wolves.pop(); // the pack melts back into the trees at dawn
    }

    if (!auto) this.handleInput(dt);

    const move = this.input.moveVector();
    player.move(move.x, move.y, dt, world);
    if (move.x !== 0 || move.y !== 0) player.cancelGather();

    // Gathering: hold E beside a tree, rock or berry bush.
    const loot = player.updateGather(dt, world);
    if (loot) {
      for (const [kind, amount] of Object.entries(loot)) {
        player.inventory[kind] += amount;
        this.addMessage(`Gathered +${amount} ${kind === 'wood' ? 'wood' : kind === 'stone' ? 'stone' : 'berries'}`);
      }
      this.sound.chop();
    }
    this.gatherProgress = player.gatherTarget
      ? 1 - player.gatherTimer / PLAYER.gatherSeconds
      : 0;

    // Attack: Space or a click swings the axe toward the cursor.
    if (this.queuedAttack && player.attackCooldown <= 0) {
      this.queuedAttack = false;
      player.attackTimer = 0.22;
      player.attackCooldown = PLAYER.attackCooldown;
      this.sound.swing();
      this.swingAxe();
    }

    // Wolves hunt, bite, and die.
    for (let i = this.wolves.length - 1; i >= 0; i -= 1) {
      const wolf = this.wolves[i];
      const result = wolf.update(dt, player, world, night);
      if (result === 'bite') {
        player.takeHit(WOLF.biteDamage);
        this.renderer.shake = 7;
        this.sound.hurt();
        this.addMessage('A wolf bites you!');
      } else if (result === 'growl') {
        this.sound.wolfGrowl();
      }
      if (!player.alive) break;
    }
    // Remove slain wolves (their health hit zero in swingAxe).
    this.wolves = this.wolves.filter((wolf) => wolf.health > 0);
    if (this.renderer.shake > 0) this.renderer.shake = Math.max(0, this.renderer.shake - dt * 22);

    player.drain(dt, world.nearShelter(player.x, player.y, 120) !== null);
    world.update(dt, this.time, night);
    this.sound.setFireCrackle(world.nearestFire(player.x, player.y, 320) !== null && this.screen === SCREEN_PLAY);

    for (const message of this.messages) message.life -= dt;
    this.messages = this.messages.filter((m) => m.life > 0);

    if (!player.alive) {
      this.screen = SCREEN_OVER;
      this.saveBest();
      this.sound.gameOver();
      this.sound.setFireCrackle(false);
    }
    this.renderer.focus(player);
  }

  swingAxe() {
    const player = this.player;
    let hitAny = false;
    for (const wolf of this.wolves) {
      const d = Math.hypot(wolf.x - player.x, wolf.y - player.y);
      if (d > PLAYER.attackRange + wolf.radius) continue;
      const angle = Math.atan2(wolf.y - player.y, wolf.x - player.x);
      let diff = angle - player.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > PLAYER.attackArc) continue;
      hitAny = true;
      if (wolf.takeHit()) {
        player.wolvesSlain += 1;
        player.inventory.meat += 2;
        this.addMessage('Wolf slain — +2 meat');
      }
    }
    if (hitAny) this.sound.hit();
  }

  tryGatherStart() {
    const player = this.player;
    if (player.gatherTarget) return;
    const resource = this.world.nearestResource(player.x, player.y, PLAYER.gatherRange);
    if (!resource) return;
    player.startGather(resource);
    this.sound.chop();
  }

  tryBuildCampfire() {
    const player = this.player;
    if (player.inventory.wood < COST.campfireWood) {
      this.addMessage(`Need ${COST.campfireWood} wood for a campfire`);
      return;
    }
    player.inventory.wood -= COST.campfireWood;
    const angle = player.facing + Math.PI / 2;
    this.world.buildCampfire(player.x + Math.cos(angle) * 44, player.y + Math.sin(angle) * 44);
    this.sound.build();
    this.addMessage('Campfire built — its light keeps wolves away');
  }

  tryBuildShelter() {
    const player = this.player;
    if (player.inventory.wood < COST.shelterWood || player.inventory.stone < COST.shelterStone) {
      this.addMessage(`Shelter needs ${COST.shelterWood} wood + ${COST.shelterStone} stone`);
      return;
    }
    player.inventory.wood -= COST.shelterWood;
    player.inventory.stone -= COST.shelterStone;
    const angle = player.facing - Math.PI / 2;
    this.world.buildShelter(player.x + Math.cos(angle) * 70, player.y + Math.sin(angle) * 70);
    this.sound.build();
    this.addMessage('Shelter built — rest beside it to heal');
  }

  handleInput(dt) {
    const input = this.input;
    const player = this.player;

    if (input.wasPressed('p') || input.wasPressed('escape')) {
      this.screen = SCREEN_PAUSE;
      return;
    }
    if (input.wasPressed('e')) this.tryGatherStart();
    if (input.wasPressed('q')) this.tryBuildCampfire();
    if (input.wasPressed('b')) this.tryBuildShelter();
    if (input.wasPressed('f')) {
      const eaten = player.eatSelected();
      if (eaten) {
        this.sound.eat();
        this.addMessage(eaten === 'berries' ? 'Ate berries (+26 hunger)' : 'Ate cooked meat (+40 hunger)');
      } else {
        this.addMessage('Nothing to eat — select berries or meat first');
      }
    }
    if (input.wasPressed('1')) player.selected = 'wood';
    if (input.wasPressed('2')) player.selected = 'stone';
    if (input.wasPressed('3')) player.selected = 'berries';
    if (input.wasPressed('4')) player.selected = 'meat';
    if (input.wasPressed(' ') || input.mouse.clicked) {
      // Aim the axe at the cursor when the mouse is used.
      if (input.mouse.clicked) {
        const wx = input.mouse.x + this.renderer.camera.x;
        const wy = input.mouse.y + this.renderer.camera.y;
        player.facing = Math.atan2(wy - player.y, wx - player.x);
      }
      this.queuedAttack = true;
    }
  }

  render() {
    const state = {
      world: this.world,
      player: this.player,
      wolves: this.wolves,
      time: this.timeOfDay,
      day: this.day,
      screen: this.screen,
      messages: this.messages,
      gatherProgress: this.gatherProgress,
      best: this.best,
    };
    this.renderer.draw(state);
  }
}

function boot() {
  const canvas = document.getElementById('game');
  const game = new Game(canvas);
  window.__emberfall = game;
  game.start();
  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (game.screen === SCREEN_TITLE && (key === 'enter' || key === ' ')) {
      game.sound.ensure();
      game.screen = SCREEN_PLAY;
      game.addMessage('Gather wood, stone and berries before dark');
    } else if (game.screen === SCREEN_PAUSE && (key === 'p' || key === 'escape' || key === 'enter')) {
      game.screen = SCREEN_PLAY;
      game.pausedByHidden = false;
    } else if (game.screen === SCREEN_OVER && key === 'r') {
      game.reset();
      game.screen = SCREEN_PLAY;
      game.addMessage('A new dawn in the hollow');
    }
  });
}

boot();
