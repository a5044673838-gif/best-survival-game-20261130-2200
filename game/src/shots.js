// Staged screenshot scenes behind ?shot=day-gather|night-threat|build|dusk-fight.
// Each one sets the clock, the player's pack and the wolves deterministically, then plays
// the real rules forward a few seconds with a simple autopilot, so the frame is what a
// short stretch of real play looks like — never a mock-up.
import { PLAYER } from './config.js';
import { Wolf } from './entities.js';
import { SCREEN_PLAY } from './render.js';

const STEP = 1 / 60;

function placeNearResource(game, kind) {
  const list = kind === 'tree' ? game.world.trees : kind === 'rock' ? game.world.rocks : game.world.bushes;
  let best = null;
  let bestDistance = Infinity;
  for (const item of list) {
    if (item.amount <= 0) continue;
    const d = Math.hypot(item.x - game.world.clearing.x, item.y - game.world.clearing.y);
    if (d < bestDistance) { bestDistance = d; best = item; }
  }
  return best;
}

function autopilotStep(game) {
  const player = game.player;
  const world = game.world;
  // Walk toward the nearest resource that still holds something, and gather it.
  const resource = world.nearestResource(player.x, player.y, 1200);
  if (!resource) return;
  const dx = resource.item.x - player.x;
  const dy = resource.item.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d > 52) {
    player.move(dx / d, dy / d, STEP, world);
  } else if (!player.gatherTarget) {
    player.startGather(resource);
    game.tryGatherStart();
  }
}

function simulate(game, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    autopilotStep(game);
    game.step(STEP, true);
  }
}

/**
 * Stage `game` into the named scene and return the screen to draw.
 * Unknown names stage the daytime scene.
 */
export function stageShot(name, game) {
  game.reset();
  const player = game.player;
  const world = game.world;

  if (name === 'night-threat') {
    // Deep night: a lit campfire, the player inside its glow, wolves circling its edge.
    game.timeOfDay = 0.78;
    game.day = 2;
    player.inventory = { wood: 12, stone: 6, berries: 4, meat: 2 };
    player.health = 82;
    player.hunger = 58;
    player.x = world.clearing.x;
    player.y = world.clearing.y;
    world.buildCampfire(player.x + 40, player.y - 30);
    world.buildShelter(player.x - 150, player.y + 90);
    game.wolves.push(new Wolf(player.x + 320, player.y - 90));
    game.wolves.push(new Wolf(player.x + 300, player.y + 130));
    game.wolves.push(new Wolf(player.x - 290, player.y + 40));
    game.addMessage('Night falls — the wolves come out');
    game.addMessage('The campfire keeps them at bay');
    simulate(game, 2.5);
    return { screen: SCREEN_PLAY };
  }

  if (name === 'build') {
    // Late afternoon: a fresh campfire and shelter beside a laden pack.
    game.timeOfDay = 0.5;
    game.day = 1;
    player.inventory = { wood: 14, stone: 9, berries: 7, meat: 1 };
    player.health = 96;
    player.hunger = 74;
    player.x = world.clearing.x;
    player.y = world.clearing.y;
    world.buildCampfire(player.x + 30, player.y - 60);
    world.buildShelter(player.x - 130, player.y + 70);
    const tree = placeNearResource(game, 'tree');
    if (tree) { player.x = tree.x - 46; player.y = tree.y + 10; }
    game.addMessage('Campfire built — wolves will keep their distance');
    game.addMessage('Shelter built — rest here to heal');
    simulate(game, 1.2);
    return { screen: SCREEN_PLAY };
  }

  if (name === 'dusk-fight') {
    // Dusk: the player mid-swing at a wolf, axe out, fire behind them.
    game.timeOfDay = 0.62;
    game.day = 3;
    player.inventory = { wood: 8, stone: 4, berries: 2, meat: 3 };
    player.health = 64;
    player.hunger = 41;
    player.x = world.clearing.x;
    player.y = world.clearing.y;
    world.buildCampfire(player.x - 60, player.y - 110);
    const wolf = new Wolf(player.x + 96, player.y - 8);
    wolf.health = 2;
    wolf.biteTimer = 1.2; // it closes in during staging but does not land a bite
    game.wolves.push(wolf);
    game.wolves.push(new Wolf(player.x + 330, player.y + 120));
    player.facing = 0;
    player.attackTimer = 0.18;
    player.attackCooldown = 0.2;
    game.addMessage('A wolf lunges — swing!');
    simulate(game, 0.3);
    player.attackTimer = 0.18;
    return { screen: SCREEN_PLAY };
  }

  // day-gather (the cover): bright morning, the player chopping a pine, pack filling up.
  game.timeOfDay = 0.16;
  game.day = 1;
  player.inventory = { wood: 5, stone: 2, berries: 3, meat: 0 };
  player.health = 100;
  player.hunger = 88;
  const tree = placeNearResource(game, 'tree');
  if (tree) { player.x = tree.x - 48; player.y = tree.y + 12; }
  game.addMessage('Gathered +1 wood');
  simulate(game, 3.5);
  return { screen: SCREEN_PLAY };
}
