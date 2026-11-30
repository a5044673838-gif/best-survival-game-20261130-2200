// Emberfall Hollow: every tuning number and colour in one place.
export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2600, height: 1800 };

export const DAY_LENGTH = 120; // seconds for one full day/night cycle
export const DAY_FRACTION = 0.55; // first 55% of the cycle is daylight
export const DUSK_FRACTION = 0.66; // dusk ends here; night runs to 0.95, then dawn

export const PLAYER = {
  radius: 16,
  speed: 195,
  maxHealth: 100,
  maxHunger: 100,
  hungerDrainPerSecond: 0.55,
  starveDamagePerSecond: 2.5,
  attackRange: 78,
  attackArc: 1.25, // radians either side of the facing direction
  attackCooldown: 0.45,
  gatherRange: 72,
  gatherSeconds: 0.7,
};

export const WOLF = {
  radius: 15,
  speed: 132,
  nightSpeed: 148,
  health: 3, // axe hits to kill
  biteDamage: 12,
  biteCooldown: 1.1,
  senseRadius: 520,
  fireKeepOut: 250, // wolves will not step inside a campfire's glow
  spawnPerNight: 3,
};

export const COST = {
  campfireWood: 5,
  shelterWood: 6,
  shelterStone: 3,
  torchWood: 2,
};

export const YIELD = {
  treeWood: 3,
  rockStone: 2,
  bushBerries: 3,
  wolfMeat: 2,
};

export const FOOD = { berryHunger: 26, berryHealth: 4, meatHunger: 40 };

export const COLOURS = {
  grassDay: '#5d8a46',
  grassNight: '#1d2f22',
  dirt: '#8a6b48',
  water: '#3f7d9e',
  pineDark: '#1e4d2b',
  pineLight: '#2f6b3a',
  trunk: '#5d4023',
  rock: '#8d8d94',
  rockDark: '#6b6b72',
  berry: '#c73e4e',
  playerCloak: '#b8452e',
  playerHood: '#e8b34b',
  wolfFur: '#5a5f6b',
  wolfDark: '#3a3e49',
  fireCore: '#ffd23e',
  fireMid: '#ff7b2e',
  fireEdge: '#e83a1e',
  hudPanel: 'rgba(12, 18, 12, 0.72)',
  hudText: '#f2ead8',
  hudMuted: '#c9bd9f',
  health: '#d94f3d',
  hunger: '#e8a13c',
  nightTint: 'rgba(6, 10, 34, 0.62)',
  duskTint: 'rgba(58, 26, 12, 0.28)',
};
