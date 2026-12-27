// ============================================================
// WILDBORNE — A Bug's Journey
// ============================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const TILE = 32;
const PI2 = Math.PI * 2;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ============================================================
// INPUT
// ============================================================
const keys = {};
const justPressed = {};
window.addEventListener('keydown', e => {
  if (e.key === ' ') e.preventDefault();
  if (!keys[e.key]) justPressed[e.key] = true;
  keys[e.key] = true;
});
window.addEventListener('keyup', e => { keys[e.key] = false; });
function consumePress(k) { if (justPressed[k]) { justPressed[k] = false; return true; } return false; }
function clearPresses() { for (const k in justPressed) justPressed[k] = false; }

// ============================================================
// UTILS
// ============================================================
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

// ============================================================
// TILE THEMES
// ============================================================
const THEMES = {
  forest:     { ground: '#2a4a1e', ground2: '#264417', wall: '#1a3310', wallTop: '#143a0c', path: '#5a4a2a', accent: '#3a5a2a' },
  underground:{ ground: '#2a2520', ground2: '#252018', wall: '#1a1510', wallTop: '#120e08', path: '#3a3028', accent: '#4a3a20' },
  treetop:    { ground: '#5a4a30', ground2: '#4e4028', wall: '#3a2a18', wallTop: '#2a1a0a', path: '#6a5a3a', accent: '#7a6a40' },
  hill:       { ground: '#4a6a35', ground2: '#3e5e2a', wall: '#6a6a5a', wallTop: '#5a5a4a', path: '#7a7060', accent: '#5a7a3a' },
  underwater: { ground: '#1a3a5a', ground2: '#153050', wall: '#0a2040', wallTop: '#081830', path: '#2a4a6a', accent: '#1a5a7a' },
  mushroom:   { ground: '#3a2a4a', ground2: '#302040', wall: '#5a2a3a', wallTop: '#4a1a2a', path: '#4a3a5a', accent: '#6a3a6a' },
  crystal:    { ground: '#1a2a3a', ground2: '#152535', wall: '#2a4a6a', wallTop: '#1a3a5a', path: '#2a3a4a', accent: '#3a6a8a' },
  shadow:     { ground: '#1a1a24', ground2: '#15151e', wall: '#2a2a3a', wallTop: '#1e1e2e', path: '#2a2a30', accent: '#3a2a4a' },
  greattree:  { ground: '#3a2a1a', ground2: '#342418', wall: '#2a1a0a', wallTop: '#1e1208', path: '#4a3a2a', accent: '#5a4020' },
};

// Tile types: 0=ground, 1=wall, 2=water, 3=path, 4=door, 5=tall_grass
function tileColor(type, theme, x, y) {
  const t = THEMES[theme] || THEMES.forest;
  const checker = (x + y) % 2 === 0;
  switch (type) {
    case 0: return checker ? t.ground : t.ground2;
    case 1: return t.wall;
    case 2: return '#1a3050';
    case 3: return t.path;
    case 4: return '#6a5a30';
    case 5: return checker ? t.accent : t.ground;
    default: return t.ground;
  }
}

// ============================================================
// AREA DATA
// ============================================================
const AREAS = {};

function defArea(id, name, w, h, theme, gen) {
  AREAS[id] = { id, name, w, h, theme, tiles: null, npcs: [], enemies: [], transitions: [], puzzleSwitches: [], bossDoor: null, orbPedestal: null, bossSpawn: null, gen };
}

function generateTiles(area) {
  const { w, h, theme, gen } = area;
  const tiles = [];
  for (let y = 0; y < h; y++) {
    tiles[y] = [];
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) tiles[y][x] = 1;
      else tiles[y][x] = 0;
    }
  }
  area.tiles = tiles;
  if (gen) gen(area);
  return tiles;
}

function carvePath(tiles, x1, y1, x2, y2, w = 2) {
  let x = x1, y = y1;
  while (x !== x2 || y !== y2) {
    for (let dy = -w + 1; dy < w; dy++)
      for (let dx = -w + 1; dx < w; dx++)
        if (tiles[y + dy] && tiles[y + dy][x + dx] !== undefined) tiles[y + dy][x + dx] = 3;
    if (Math.abs(x2 - x) > Math.abs(y2 - y)) x += x2 > x ? 1 : -1;
    else y += y2 > y ? 1 : -1;
  }
}

function scatterWalls(tiles, density, margin = 2) {
  const h = tiles.length, w = tiles[0].length;
  for (let y = margin; y < h - margin; y++)
    for (let x = margin; x < w - margin; x++)
      if (tiles[y][x] === 0 && Math.random() < density) tiles[y][x] = 1;
}

function clearRect(tiles, x1, y1, x2, y2, type = 0) {
  for (let y = y1; y <= y2; y++)
    for (let x = x1; x <= x2; x++)
      if (tiles[y] && tiles[y][x] !== undefined) tiles[y][x] = type;
}

function addBuilding(tiles, cx, cy, bw, bh) {
  for (let y = cy; y < cy + bh; y++)
    for (let x = cx; x < cx + bw; x++)
      if (tiles[y] && tiles[y][x] !== undefined) {
        if (y === cy || y === cy + bh - 1 || x === cx || x === cx + bw - 1) tiles[y][x] = 1;
        else tiles[y][x] = 3;
      }
  if (tiles[cy + bh - 1]) tiles[cy + bh - 1][cx + Math.floor(bw / 2)] = 3;
}

// --- Define all areas ---

defArea('starting_glade', 'Starting Glade', 30, 25, 'forest', a => {
  scatterWalls(a.tiles, 0.08);
  clearRect(a.tiles, 10, 8, 20, 16, 0);
  carvePath(a.tiles, 15, 12, 29, 12);
  carvePath(a.tiles, 15, 12, 15, 24);
  a.tiles[12][29] = 3; // east exit
  a.tiles[24][15] = 3; // south exit
  a.transitions.push({ x: 29, y: 12, target: 'whispering_woods', tx: 1, ty: 15 });
  a.transitions.push({ x: 15, y: 24, target: 'forest_crossroads', tx: 25, ty: 1 });
  a.npcs.push(
    { id: 'elder_beetle', x: 14, y: 10, name: 'Elder Beetle', sprite: 'beetle_elder',
      dialogue: [
        ['Welcome, young one. This is the Starting Glade.', 'Strange things stir in the forest lately...', 'Head east to the Whispering Woods. The old ones there may know more.'],
        ['The Whispering Woods hold many secrets. Seek the path underground.']
      ]},
    { id: 'scout_ant', x: 18, y: 14, name: 'Scout Ant', sprite: 'ant',
      dialogue: [
        ['I heard rumors of an ancient spider deep underground.', 'They say she knows things forgotten by all others.', 'The path south leads to the crossroads, but go east first.'],
      ]},
  );
});

defArea('whispering_woods', 'Whispering Woods', 45, 35, 'forest', a => {
  scatterWalls(a.tiles, 0.12);
  carvePath(a.tiles, 1, 15, 22, 15);
  carvePath(a.tiles, 22, 15, 22, 34);
  carvePath(a.tiles, 22, 15, 44, 15);
  carvePath(a.tiles, 22, 15, 22, 1);
  a.transitions.push({ x: 0, y: 15, target: 'starting_glade', tx: 28, ty: 12 });
  a.transitions.push({ x: 22, y: 34, target: 'deep_forest', tx: 20, ty: 1 });
  a.transitions.push({ x: 44, y: 15, target: 'forest_crossroads', tx: 1, ty: 20 });
  a.npcs.push(
    { id: 'moth_seer', x: 10, y: 13, name: 'Moth Seer', sprite: 'moth',
      dialogue: [['The trees whisper of an ancient one below...', 'Follow the southern path deep into the forest.', 'There you will find the way underground.']]},
    { id: 'firefly', x: 30, y: 16, name: 'Firefly', sprite: 'firefly',
      dialogue: [['I light the way for travelers.', 'The crossroads to the east connect many paths.', 'But first, seek Eishka underground. She knows all.']]},
    { id: 'caterpillar', x: 18, y: 20, name: 'Wise Caterpillar', sprite: 'caterpillar',
      dialogue: [['Munch munch... oh hello.', 'Underground, through the deep forest, there is a hidden grove.', 'An ancient spider named Eishka dwells there. Seek her wisdom.']]},
  );
  a.enemies.push(
    { type: 'wasp', x: 35, y: 10 }, { type: 'hornet', x: 38, y: 20 }, { type: 'greenfly', x: 8, y: 25 },
    { type: 'bark_beetle', x: 12, y: 28 }, { type: 'sawfly', x: 40, y: 8 }, { type: 'common_mite', x: 25, y: 22 },
  );
});

defArea('deep_forest', 'Deep Forest', 40, 35, 'forest', a => {
  scatterWalls(a.tiles, 0.18);
  carvePath(a.tiles, 20, 1, 20, 17);
  carvePath(a.tiles, 20, 17, 20, 34);
  clearRect(a.tiles, 16, 14, 24, 20, 0);
  a.transitions.push({ x: 20, y: 0, target: 'whispering_woods', tx: 22, ty: 33 });
  a.transitions.push({ x: 20, y: 34, target: 'underground_grove', tx: 15, ty: 1 });
  a.enemies.push(
    { type: 'stag_beetle', x: 10, y: 10 }, { type: 'earwig', x: 30, y: 10 },
    { type: 'centipede', x: 15, y: 25 }, { type: 'longhorn_beetle', x: 25, y: 28 },
    { type: 'thorn_bug', x: 8, y: 18 }, { type: 'velvet_ant', x: 32, y: 18 },
    { type: 'click_beetle', x: 20, y: 30 }, { type: 'wandering_beetle', x: 28, y: 5 },
  );
  a.npcs.push(
    { id: 'lost_ladybug', x: 22, y: 17, name: 'Lost Ladybug', sprite: 'ladybug',
      dialogue: [['I got lost looking for the underground entrance...', 'It should be further south. Be careful of centipedes!']]},
  );
});

defArea('underground_grove', 'Underground Grove', 30, 25, 'underground', a => {
  scatterWalls(a.tiles, 0.06);
  clearRect(a.tiles, 10, 10, 20, 18, 0);
  carvePath(a.tiles, 15, 1, 15, 12);
  a.transitions.push({ x: 15, y: 0, target: 'deep_forest', tx: 20, ty: 33 });
  a.npcs.push(
    { id: 'eishka', x: 15, y: 14, name: 'Eishka', sprite: 'eishka',
      dialogue: [
        ['...You have found me, little one. I am Eishka.', 'I have waited long for one brave enough to come.', 'A great darkness threatens our world.', 'You must collect the six Orbs of Power from the villages.', 'Go to the Forest Crossroads and seek: Treetop Village, Hill Village,', 'Underwater Village, Mushroom Hollow, Crystal Caverns, and Shadow Thicket.', 'Each village hides an Orb guarded by a powerful creature.', 'Return to me when you have all six. Now go!'],
        ['You have collected {orbs}/6 Orbs. Keep searching!', 'The crossroads connect to all six villages.'],
      ],
      questGive: 'collect_orbs',
    },
  );
});

defArea('forest_crossroads', 'Forest Crossroads', 55, 45, 'forest', a => {
  scatterWalls(a.tiles, 0.07);
  carvePath(a.tiles, 1, 20, 27, 20, 2);
  carvePath(a.tiles, 27, 20, 54, 20, 2);
  carvePath(a.tiles, 27, 1, 27, 44, 2);
  carvePath(a.tiles, 27, 20, 10, 5, 1);
  carvePath(a.tiles, 27, 20, 45, 5, 1);
  carvePath(a.tiles, 27, 20, 10, 38, 1);
  carvePath(a.tiles, 27, 20, 45, 38, 1);
  clearRect(a.tiles, 24, 17, 30, 23, 3);

  // 8 exits: N, S, E, W + diagonals to villages
  a.transitions.push({ x: 25, y: 0, target: 'starting_glade', tx: 15, ty: 23 });
  a.transitions.push({ x: 0, y: 20, target: 'whispering_woods', tx: 43, ty: 15 });

  // Village exits
  a.transitions.push({ x: 10, y: 4, target: 'treetop_village', tx: 20, ty: 28 });
  a.transitions.push({ x: 45, y: 4, target: 'hill_village', tx: 20, ty: 28 });
  a.transitions.push({ x: 54, y: 20, target: 'underwater_village', tx: 1, ty: 15 });
  a.transitions.push({ x: 10, y: 38, target: 'mushroom_village', tx: 20, ty: 1 });
  a.transitions.push({ x: 45, y: 38, target: 'crystal_village', tx: 20, ty: 1 });
  a.transitions.push({ x: 27, y: 44, target: 'shadow_village', tx: 20, ty: 1 });

  // After all orbs collected
  a.transitions.push({ x: 27, y: 2, target: 'great_tree_entrance', tx: 10, ty: 18 });

  a.npcs.push(
    { id: 'signpost_bug', x: 27, y: 19, name: 'Signpost Keeper', sprite: 'beetle',
      dialogue: [['Welcome to the Forest Crossroads!', 'NW: Treetop Village | NE: Hill Village', 'E: Underwater Village | SW: Mushroom Hollow', 'SE: Crystal Caverns | S: Shadow Thicket', 'N: The Great Tree (locked until all orbs found)']]},
    { id: 'wanderer1', x: 20, y: 15, name: 'Wandering Beetle', sprite: 'beetle',
      dialogue: [['Each village has its own dangers and puzzles.', 'Talk to the villagers — they know the secret sequences.']]},
    { id: 'wanderer2', x: 35, y: 25, name: 'Traveling Ant', sprite: 'ant',
      dialogue: [['I tried to fight the Treetop boss alone... bad idea.', 'Make sure you are well prepared before challenging them!']]},
  );
  a.enemies.push(
    { type: 'wasp', x: 5, y: 10 }, { type: 'robber_fly', x: 50, y: 10 },
    { type: 'dragonhunter', x: 5, y: 35 }, { type: 'shield_bug', x: 50, y: 35 },
    { type: 'pine_borer', x: 15, y: 25 }, { type: 'dung_beetle', x: 40, y: 15 },
    { type: 'nomad_fly', x: 20, y: 32 }, { type: 'rover_spider', x: 38, y: 30 },
  );
});

// --- VILLAGE TEMPLATE (30 buildings, 100x75) ---
// --- VILLAGE TEMPLATE (30 buildings, 100x75) ---
function defVillage(id, name, theme, bossType, bossName, orbColor, npcData, exitTarget) {
  defArea(id, name, 100, 75, theme, a => {
    scatterWalls(a.tiles, 0.025);

    // === LARGE TOWN SQUARE ===
    clearRect(a.tiles, 35, 28, 65, 42, 0);
    // Decorative path around square
    for (let x = 34; x <= 66; x++) { a.tiles[27][x] = 3; a.tiles[43][x] = 3; }
    for (let y = 27; y <= 43; y++) { a.tiles[y][34] = 3; a.tiles[y][66] = 3; }
    // Central fountain
    clearRect(a.tiles, 46, 32, 54, 38, 2);
    a.tiles[35][50] = 0; a.tiles[37][50] = 0;

    // === 30 BUILDINGS ===

    // --- Row 1 (North, y=4): Town Hall, Library, Watchtower, Observatory, Museum ---
    addBuilding(a.tiles, 38, 4, 14, 8);   // Town Hall (large, centered)
    a.tiles[11][45] = 4;
    addBuilding(a.tiles, 10, 4, 10, 7);   // Library
    a.tiles[10][15] = 4;
    addBuilding(a.tiles, 24, 4, 8, 7);    // Watchtower
    a.tiles[10][28] = 4;
    addBuilding(a.tiles, 58, 4, 8, 7);    // Observatory
    a.tiles[10][62] = 4;
    addBuilding(a.tiles, 72, 4, 10, 7);   // Museum
    a.tiles[10][77] = 4;

    // --- Row 2 (Upper, y=15): Tavern, Smithy, Armory, Jeweler, Apothecary ---
    addBuilding(a.tiles, 5, 15, 12, 8);   // Tavern (large)
    a.tiles[22][11] = 4;
    addBuilding(a.tiles, 22, 15, 10, 7);  // Smithy
    a.tiles[21][27] = 4;
    addBuilding(a.tiles, 60, 15, 9, 6);   // Armory
    a.tiles[20][64] = 4;
    addBuilding(a.tiles, 74, 15, 8, 6);   // Jeweler
    a.tiles[20][78] = 4;
    addBuilding(a.tiles, 86, 15, 9, 7);   // Apothecary
    a.tiles[21][90] = 4;

    // --- Row 3 (Middle, y=28): Shop, Healer, Training Ground, Guild Hall, Workshop ---
    addBuilding(a.tiles, 5, 28, 9, 6);    // Shop
    a.tiles[33][9] = 4;
    addBuilding(a.tiles, 18, 28, 9, 6);   // Healer's Hut
    a.tiles[33][22] = 4;
    addBuilding(a.tiles, 68, 28, 11, 9);  // Training Ground
    a.tiles[36][73] = 4;
    addBuilding(a.tiles, 82, 28, 10, 7);  // Guild Hall
    a.tiles[34][87] = 4;
    addBuilding(a.tiles, 82, 38, 9, 6);   // Workshop
    a.tiles[43][86] = 4;

    // --- Row 4 (Lower, y=46): Bakery, Inn, Garden House, Stables, Brewery ---
    addBuilding(a.tiles, 5, 46, 8, 6);    // Bakery
    a.tiles[51][9] = 4;
    addBuilding(a.tiles, 18, 46, 9, 6);   // Inn
    a.tiles[51][22] = 4;
    addBuilding(a.tiles, 32, 46, 7, 5);   // Garden House
    a.tiles[50][35] = 4;
    addBuilding(a.tiles, 58, 46, 10, 6);  // Stables
    a.tiles[51][63] = 4;
    addBuilding(a.tiles, 74, 46, 8, 6);   // Brewery
    a.tiles[51][78] = 4;

    // --- Row 5 (South-mid, y=55): Scout Post, Bathhouse, Schoolhouse, Warehouse, Theater ---
    addBuilding(a.tiles, 5, 55, 7, 5);    // Scout Post
    a.tiles[59][8] = 4;
    addBuilding(a.tiles, 18, 55, 8, 6);   // Bathhouse
    a.tiles[60][22] = 4;
    addBuilding(a.tiles, 38, 55, 8, 6);   // Schoolhouse
    a.tiles[60][42] = 4;
    addBuilding(a.tiles, 58, 55, 9, 6);   // Warehouse
    a.tiles[60][62] = 4;
    addBuilding(a.tiles, 74, 55, 10, 7);  // Theater
    a.tiles[61][79] = 4;

    // --- Row 6 (South, y=65): Home 1-5 ---
    addBuilding(a.tiles, 8, 65, 6, 5);    // Home 1
    a.tiles[69][11] = 4;
    addBuilding(a.tiles, 22, 65, 6, 5);   // Home 2
    a.tiles[69][25] = 4;
    addBuilding(a.tiles, 40, 65, 6, 5);   // Home 3
    a.tiles[69][43] = 4;
    addBuilding(a.tiles, 60, 65, 6, 5);   // Home 4
    a.tiles[69][63] = 4;
    addBuilding(a.tiles, 78, 65, 6, 5);   // Home 5
    a.tiles[69][81] = 4;

    // === ROADS ===
    // Main cross roads
    carvePath(a.tiles, 50, 1, 50, 74, 2);
    carvePath(a.tiles, 1, 35, 99, 35, 2);
    // North-south secondary roads
    carvePath(a.tiles, 15, 11, 15, 69);
    carvePath(a.tiles, 27, 11, 27, 55);
    carvePath(a.tiles, 63, 11, 63, 69);
    carvePath(a.tiles, 78, 11, 78, 69);
    carvePath(a.tiles, 90, 22, 90, 55);
    // East-west secondary roads
    carvePath(a.tiles, 5, 13, 95, 13);
    carvePath(a.tiles, 5, 24, 95, 24);
    carvePath(a.tiles, 5, 44, 95, 44);
    carvePath(a.tiles, 5, 53, 95, 53);
    carvePath(a.tiles, 5, 63, 95, 63);
    // Paths from roads to building doors
    carvePath(a.tiles, 45, 13, 45, 11);
    carvePath(a.tiles, 11, 13, 11, 22);
    carvePath(a.tiles, 9, 33, 9, 35);
    carvePath(a.tiles, 22, 33, 22, 35);
    carvePath(a.tiles, 73, 36, 73, 35);
    carvePath(a.tiles, 87, 34, 87, 35);
    carvePath(a.tiles, 86, 43, 86, 44);
    carvePath(a.tiles, 9, 51, 9, 53);
    carvePath(a.tiles, 22, 51, 22, 53);
    carvePath(a.tiles, 35, 50, 35, 53);
    carvePath(a.tiles, 63, 51, 63, 53);
    carvePath(a.tiles, 78, 51, 78, 53);
    carvePath(a.tiles, 8, 59, 8, 63);
    carvePath(a.tiles, 22, 60, 22, 63);
    carvePath(a.tiles, 42, 60, 42, 63);
    carvePath(a.tiles, 62, 60, 62, 63);
    carvePath(a.tiles, 79, 61, 79, 63);
    carvePath(a.tiles, 11, 69, 11, 63);
    carvePath(a.tiles, 25, 69, 25, 63);
    carvePath(a.tiles, 43, 69, 43, 63);
    carvePath(a.tiles, 63, 69, 63, 63);
    carvePath(a.tiles, 81, 69, 81, 63);

    // === GARDENS & DECORATION ===
    clearRect(a.tiles, 30, 20, 34, 24, 5);
    clearRect(a.tiles, 66, 20, 70, 24, 5);
    clearRect(a.tiles, 30, 44, 34, 48, 5);
    clearRect(a.tiles, 66, 44, 70, 48, 5);
    clearRect(a.tiles, 46, 48, 54, 52, 5);
    // Water features
    clearRect(a.tiles, 70, 10, 72, 12, 2);
    clearRect(a.tiles, 30, 58, 33, 60, 2);

    // === ENTRANCE ===
    a.transitions.push({ x: 50, y: 74, target: exitTarget || 'forest_crossroads', tx: 27, ty: 20 });

    // === INTERIOR TRANSITIONS (30 buildings) ===
    // Row 1
    a.transitions.push({ x: 45, y: 11, target: id + '_hall', tx: 7, ty: 9 });
    a.transitions.push({ x: 15, y: 10, target: id + '_library', tx: 5, ty: 8 });
    a.transitions.push({ x: 28, y: 10, target: id + '_watchtower', tx: 4, ty: 8 });
    a.transitions.push({ x: 62, y: 10, target: id + '_observatory', tx: 4, ty: 8 });
    a.transitions.push({ x: 77, y: 10, target: id + '_museum', tx: 5, ty: 8 });
    // Row 2
    a.transitions.push({ x: 11, y: 22, target: id + '_tavern', tx: 7, ty: 9 });
    a.transitions.push({ x: 27, y: 21, target: id + '_smithy', tx: 5, ty: 8 });
    a.transitions.push({ x: 64, y: 20, target: id + '_armory', tx: 5, ty: 7 });
    a.transitions.push({ x: 78, y: 20, target: id + '_jeweler', tx: 4, ty: 7 });
    a.transitions.push({ x: 90, y: 21, target: id + '_apothecary', tx: 5, ty: 8 });
    // Row 3
    a.transitions.push({ x: 9, y: 33, target: id + '_shop', tx: 5, ty: 7 });
    a.transitions.push({ x: 22, y: 33, target: id + '_healer', tx: 5, ty: 7 });
    a.transitions.push({ x: 73, y: 36, target: id + '_training', tx: 6, ty: 10 });
    a.transitions.push({ x: 87, y: 34, target: id + '_guild', tx: 5, ty: 8 });
    a.transitions.push({ x: 86, y: 43, target: id + '_workshop', tx: 5, ty: 7 });
    // Row 4
    a.transitions.push({ x: 9, y: 51, target: id + '_bakery', tx: 4, ty: 7 });
    a.transitions.push({ x: 22, y: 51, target: id + '_inn', tx: 5, ty: 7 });
    a.transitions.push({ x: 35, y: 50, target: id + '_garden', tx: 4, ty: 6 });
    a.transitions.push({ x: 63, y: 51, target: id + '_stables', tx: 5, ty: 7 });
    a.transitions.push({ x: 78, y: 51, target: id + '_brewery', tx: 4, ty: 7 });
    // Row 5
    a.transitions.push({ x: 8, y: 59, target: id + '_scout', tx: 4, ty: 6 });
    a.transitions.push({ x: 22, y: 60, target: id + '_bathhouse', tx: 4, ty: 7 });
    a.transitions.push({ x: 42, y: 60, target: id + '_schoolhouse', tx: 4, ty: 7 });
    a.transitions.push({ x: 62, y: 60, target: id + '_warehouse', tx: 5, ty: 7 });
    a.transitions.push({ x: 79, y: 61, target: id + '_theater', tx: 5, ty: 8 });
    // Row 6
    a.transitions.push({ x: 11, y: 69, target: id + '_home1', tx: 3, ty: 6 });
    a.transitions.push({ x: 25, y: 69, target: id + '_home2', tx: 3, ty: 6 });
    a.transitions.push({ x: 43, y: 69, target: id + '_home3', tx: 3, ty: 6 });
    a.transitions.push({ x: 63, y: 69, target: id + '_home4', tx: 3, ty: 6 });
    a.transitions.push({ x: 81, y: 69, target: id + '_home5', tx: 3, ty: 6 });

    // === PUZZLE SWITCHES (3 corners) ===
    a.puzzleSwitches = [
      { x: 8, y: 8, order: 1, active: false },
      { x: 90, y: 8, order: 2, active: false },
      { x: 50, y: 70, order: 3, active: false },
    ];

    // === BOSS DOOR (north center) ===
    a.bossDoor = { x: 50, y: 1, open: false };
    a.tiles[1][50] = 1;
    a.transitions.push({ x: 50, y: 0, target: id + '_arena', tx: 10, ty: 18, requireBossDoor: true });

    // === OUTDOOR NPCs ===
    a.npcs = npcData.map((n, i) => ({
      id: `${id}_npc${i}`, x: n.x, y: n.y, name: n.name, sprite: n.sprite || 'beetle',
      dialogue: n.dialogue, isShop: n.isShop, shopId: n.isShop ? id : undefined,
    }));

    // === ENEMIES IN OUTSKIRTS ===
    const habitatEnemies = Object.entries(ENEMY_TYPES).filter(([,v]) => v.habitat === theme || v.habitat === 'any');
    for (let i = 0; i < 12; i++) {
      const [etype] = habitatEnemies[Math.floor(Math.random() * habitatEnemies.length)];
      let ex, ey;
      do { ex = 3 + Math.floor(Math.random() * (a.w - 6)); ey = 3 + Math.floor(Math.random() * (a.h - 6)); }
      while (a.tiles[ey][ex] === 1 || (ex > 33 && ex < 67 && ey > 26 && ey < 44));
      a.enemies.push({ type: etype, x: ex, y: ey });
    }
  });

  // ===================================================================
  // INTERIOR SUB-AREAS (30 buildings + arena + orb room = 32 areas)
  // ===================================================================

  // --- TAVERN ---
  defArea(id + '_tavern', name + ' — Tavern', 15, 11, theme, a => {
    clearRect(a.tiles, 1, 1, 13, 9, 3);
    for (let x = 3; x <= 11; x++) a.tiles[3][x] = 1;
    a.tiles[3][7] = 3;
    a.tiles[6][4] = 1; a.tiles[6][10] = 1;
    a.tiles[8][4] = 1; a.tiles[8][10] = 1;
    a.transitions.push({ x: 7, y: 10, target: id, tx: 11, ty: 23 });
    a.npcs.push(
      { id: id+'_barkeep', x:7, y:2, name:'Barkeeper', sprite:'beetle_elder',
        dialogue:[['Welcome to the tavern! Rest your legs.','We serve the finest nectar in the region.','Talk to the locals — they always have stories.']]},
      { id: id+'_patron1', x:4, y:7, name:'Weary Traveler', sprite:'ant',
        dialogue:[['I have traveled far to reach this village.','The creatures outside grow bolder every day...','Be careful on the roads.']]},
      { id: id+'_patron2', x:10, y:7, name:'Jolly Firefly', sprite:'firefly',
        dialogue:[['Ha! Another adventurer! Pull up a seat!','I once tried to fight the boss here...','Did not go well. Heh.']]},
    );
  });

  // --- SHOP ---
  defArea(id + '_shop', name + ' — Shop', 11, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 7, 3);
    for (let x = 2; x <= 8; x++) a.tiles[2][x] = 1;
    a.tiles[2][5] = 3;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 9, ty: 34 });
    a.npcs.push(
      { id: id+'_shopkeeper', x:5, y:1, name:'Shopkeeper', sprite:'beetle_elder',
        dialogue:[['Browse my wares! Only the finest gear.']], isShop:true, shopId:id },
      { id: id+'_assistant', x:3, y:5, name:'Shop Assistant', sprite:'moth',
        dialogue:[['The shopkeeper has the best items in the village!','Defeat enemies to earn coins for purchases.']]},
    );
  });

  // --- TOWN HALL ---
  defArea(id + '_hall', name + ' — Town Hall', 15, 11, theme, a => {
    clearRect(a.tiles, 1, 1, 13, 9, 3);
    a.tiles[3][7] = 1;
    a.transitions.push({ x: 7, y: 10, target: id, tx: 45, ty: 12 });
    a.npcs.push(
      { id: id+'_elder', x:7, y:2, name:'Village Elder', sprite:'beetle_elder',
        dialogue:[['I lead this village, though times are hard.','The boss that guards our orb terrorizes us.','If you can solve the puzzle and defeat it...','You would be a hero to all of us.']]},
      { id: id+'_scribe', x:3, y:5, name:'Village Scribe', sprite:'caterpillar',
        dialogue:[['I keep records of all who pass through.','Many have tried to defeat the boss. None succeeded.','Perhaps you will be different.']]},
      { id: id+'_guard_hall', x:11, y:5, name:'Hall Guard', sprite:'ant',
        dialogue:[['The elder is wise. Listen to their counsel.','The puzzle switches are scattered around the village.','Find all three and activate them in the right order.']]},
    );
  });

  // --- LIBRARY ---
  defArea(id + '_library', name + ' — Library', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    for (let y = 2; y <= 7; y++) { a.tiles[y][2] = 1; a.tiles[y][9] = 1; }
    a.tiles[4][5] = 1; a.tiles[4][6] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 15, ty: 11 });
    a.npcs.push(
      { id: id+'_librarian', x:5, y:2, name:'Librarian', sprite:'bookworm',
        dialogue:[['Knowledge is power, young one.','I have books on every creature in the land.','The bosses each have weaknesses — read carefully.']]},
      { id: id+'_reader', x:7, y:5, name:'Avid Reader', sprite:'pill_bug',
        dialogue:[['I study the history of the Orbs of Power.','They were created to contain the darkness.','Without them, the Great Tree suffers.']]},
    );
  });

  // --- WATCHTOWER ---
  defArea(id + '_watchtower', name + ' — Watchtower', 9, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 8, 3);
    a.tiles[4][4] = 1;
    a.transitions.push({ x: 4, y: 9, target: id, tx: 28, ty: 11 });
    a.npcs.push(
      { id: id+'_lookout', x:4, y:2, name:'Tower Guard', sprite:'dragonfly',
        dialogue:[['From up here I can see the whole area.','Enemy patrols grow larger each day.','We need our orb back to restore the barrier.']]},
    );
  });

  // --- OBSERVATORY ---
  defArea(id + '_observatory', name + ' — Observatory', 10, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 8, 8, 3);
    a.tiles[2][5] = 1;
    a.transitions.push({ x: 4, y: 9, target: id, tx: 62, ty: 11 });
    a.npcs.push(
      { id: id+'_astronomer', x:5, y:2, name:'Astronomer', sprite:'luna_moth',
        dialogue:[['The stars have shifted since the orbs were taken.','I track celestial patterns from this tower.','Something is very wrong in the heavens.']]},
      { id: id+'_stargazer', x:3, y:6, name:'Stargazer', sprite:'atlas_moth',
        dialogue:[['I saw a bright light streak across the sky last night.','Could it be an omen? Good or bad, I wonder...']]},
    );
  });

  // --- MUSEUM ---
  defArea(id + '_museum', name + ' — Museum', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[3][3] = 1; a.tiles[3][5] = 1; a.tiles[3][7] = 1;
    a.tiles[6][3] = 1; a.tiles[6][5] = 1; a.tiles[6][7] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 77, ty: 11 });
    a.npcs.push(
      { id: id+'_curator', x:9, y:2, name:'Curator', sprite:'jewel_beetle',
        dialogue:[['Welcome to the museum! We preserve the village history.','These display cases hold artifacts from before the darkness.','Each orb was once kept safely in its village temple.']]},
      { id: id+'_visitor', x:4, y:7, name:'Museum Visitor', sprite:'ladybug',
        dialogue:[['Such wonderful relics! I could stare for hours.','Did you know the orbs were forged by the Ancient Ones?']]},
    );
  });

  // --- SMITHY ---
  defArea(id + '_smithy', name + ' — Smithy', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[2][2] = 1; a.tiles[2][3] = 1;
    a.tiles[6][8] = 1; a.tiles[6][9] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 27, ty: 22 });
    a.npcs.push(
      { id: id+'_blacksmith', x:3, y:2, name:'Blacksmith', sprite:'stag_beetle',
        dialogue:[['I forge weapons and armor for the village.','The shop sells my finest work.','Hit the training dummies to test your strength!']]},
      { id: id+'_apprentice', x:8, y:5, name:'Apprentice', sprite:'click_beetle',
        dialogue:[['I am learning the craft of metalwork.','One day I will make armor strong enough to face the boss!']]},
    );
  });

  // --- ARMORY ---
  defArea(id + '_armory', name + ' — Armory', 11, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 7, 3);
    for (let y = 2; y <= 6; y++) { a.tiles[y][2] = 1; }
    a.tiles[4][7] = 1;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 64, ty: 21 });
    a.npcs.push(
      { id: id+'_armorer', x:5, y:3, name:'Armorer', sprite:'iron_beetle',
        dialogue:[['Every piece of armor here was forged with care.','The best defense against the boss is preparation.','Buy what you can from the shop before the fight.']]},
    );
  });

  // --- JEWELER ---
  defArea(id + '_jeweler', name + ' — Jeweler', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[3][2] = 1; a.tiles[3][6] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 78, ty: 21 });
    a.npcs.push(
      { id: id+'_gemcutter', x:4, y:3, name:'Gem Cutter', sprite:'jewel_wasp',
        dialogue:[['I cut and polish the finest gems in the land.','The orbs themselves are said to be perfect gems.','If you bring one back I could examine it!']]},
    );
  });

  // --- APOTHECARY ---
  defArea(id + '_apothecary', name + ' — Apothecary', 11, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 8, 3);
    for (let y = 2; y <= 5; y++) { a.tiles[y][2] = 1; a.tiles[y][8] = 1; }
    a.transitions.push({ x: 5, y: 9, target: id, tx: 90, ty: 22 });
    a.npcs.push(
      { id: id+'_apothecary_npc', x:5, y:2, name:'Apothecary', sprite:'mantis',
        dialogue:[['I brew remedies from the herbs of the land.','The corruption taints our ingredients now.','Restore the orb and the herbs will grow pure again.']]},
      { id: id+'_herbgather', x:3, y:7, name:'Herb Gatherer', sprite:'grasshopper',
        dialogue:[['I risk the wilderness to collect herbs.','The enemies make it harder every season.','But the village needs medicine.']]},
    );
  });

  // --- HEALER'S HUT ---
  defArea(id + '_healer', name + " — Healer's Hut", 11, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][8] = 1;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 22, ty: 34 });
    a.npcs.push(
      { id: id+'_healer_npc', x:5, y:3, name:'Healer', sprite:'luna_moth',
        dialogue:[['I tend to the wounded who return from battle.','The corruption from the boss poisons everything.','Retrieve the orb and the land will heal.']]},
    );
  });

  // --- TRAINING GROUND ---
  defArea(id + '_training', name + ' — Training Ground', 13, 12, theme, a => {
    clearRect(a.tiles, 1, 1, 11, 10, 0);
    a.tiles[3][3] = 1; a.tiles[3][9] = 1;
    a.tiles[5][6] = 1;
    a.tiles[7][3] = 1; a.tiles[7][9] = 1;
    a.transitions.push({ x: 6, y: 11, target: id, tx: 73, ty: 37 });
    a.npcs.push(
      { id: id+'_trainer', x:6, y:2, name:'Combat Trainer', sprite:'rhinoceros_beetle',
        dialogue:[['Practice your attacks on these dummies!','Press SPACE to attack. Hold SPACE for a charged strike!','You will need all your skill against the boss.']]},
    );
    a.enemies.push({ type: 'wasp', x: 3, y: 5 }, { type: 'wasp', x: 9, y: 7 });
  });

  // --- GUILD HALL ---
  defArea(id + '_guild', name + ' — Guild Hall', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    // Long table
    for (let x = 3; x <= 8; x++) a.tiles[4][x] = 1;
    a.tiles[4][5] = 3; a.tiles[4][6] = 3;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 87, ty: 35 });
    a.npcs.push(
      { id: id+'_guildmaster', x:5, y:2, name:'Guild Master', sprite:'hercules_beetle',
        dialogue:[['The Adventurers Guild stands ready.','We have been tracking the boss movements.','Strike when the puzzle is solved — do not hesitate.']]},
      { id: id+'_guildmember', x:8, y:6, name:'Guild Member', sprite:'soldier_beetle',
        dialogue:[['I took on the boss once. Almost had it.','Watch for its pattern — every boss telegraphs.']]},
    );
  });

  // --- WORKSHOP ---
  defArea(id + '_workshop', name + ' — Workshop', 11, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][3] = 1;
    a.tiles[5][7] = 1; a.tiles[5][8] = 1;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 86, ty: 44 });
    a.npcs.push(
      { id: id+'_craftsman', x:6, y:3, name:'Craftsman', sprite:'weevil',
        dialogue:[['I build furniture and tools for the village.','Keeps me busy, keeps my mind off the troubles.','If you need anything repaired, just ask!']]},
    );
  });

  // --- BAKERY ---
  defArea(id + '_bakery', name + ' — Bakery', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][3] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 9, ty: 52 });
    a.npcs.push(
      { id: id+'_baker', x:5, y:3, name:'Baker', sprite:'honeybee',
        dialogue:[['Fresh honeycakes! Well... they would be fresh.','Hard to bake when the village is under threat.','Defeat that boss and business will boom again!']]},
    );
  });

  // --- INN ---
  defArea(id + '_inn', name + ' — Inn', 11, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 7, 3);
    a.tiles[2][3] = 1; a.tiles[2][7] = 1;
    a.tiles[5][2] = 1; a.tiles[5][8] = 1;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 22, ty: 52 });
    a.npcs.push(
      { id: id+'_innkeeper', x:5, y:2, name:'Innkeeper', sprite:'moth',
        dialogue:[['Welcome to the inn. We offer rest to travelers.','Many adventurers pass through here.','Some head for the arena... few return.']]},
      { id: id+'_guest', x:3, y:6, name:'Resting Beetle', sprite:'beetle',
        dialogue:[['Zzz... oh! Sorry, just resting.','I fought some enemies earlier. Tough stuff.','Coins are hard to come by out there.']]},
    );
  });

  // --- GARDEN HOUSE ---
  defArea(id + '_garden', name + ' — Garden House', 9, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 6, 0);
    a.tiles[3][2] = 5; a.tiles[3][3] = 5; a.tiles[3][5] = 5; a.tiles[3][6] = 5;
    a.tiles[5][2] = 5; a.tiles[5][3] = 5; a.tiles[5][5] = 5; a.tiles[5][6] = 5;
    a.transitions.push({ x: 4, y: 7, target: id, tx: 35, ty: 51 });
    a.npcs.push(
      { id: id+'_gardener', x:4, y:2, name:'Gardener', sprite:'caterpillar',
        dialogue:[['I grow medicinal herbs in my garden.','The corruption has made some plants wither.','The orb used to keep everything flourishing.']]},
    );
  });

  // --- STABLES ---
  defArea(id + '_stables', name + ' — Stables', 12, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 7, 0);
    a.tiles[2][3] = 1; a.tiles[2][7] = 1;
    a.tiles[5][3] = 1; a.tiles[5][7] = 1;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 63, ty: 52 });
    a.npcs.push(
      { id: id+'_stablehand', x:5, y:3, name:'Stablehand', sprite:'dung_beetle_npc',
        dialogue:[['I tend to the riding beetles in these stalls.','They are restless since the boss appeared.','Animals can sense danger before we can.']]},
    );
  });

  // --- BREWERY ---
  defArea(id + '_brewery', name + ' — Brewery', 10, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 8, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][3] = 1;
    a.tiles[5][6] = 1; a.tiles[5][7] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 78, ty: 52 });
    a.npcs.push(
      { id: id+'_brewer', x:5, y:4, name:'Brewer', sprite:'cicada',
        dialogue:[['I brew the finest nectars and ales!','Business has been slow with all the danger about.','Defeat the boss and I will have a special brew waiting!']]},
    );
  });

  // --- SCOUT POST ---
  defArea(id + '_scout', name + ' — Scout Post', 9, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 6, 3);
    a.tiles[2][4] = 1;
    a.transitions.push({ x: 4, y: 7, target: id, tx: 8, ty: 60 });
    a.npcs.push(
      { id: id+'_headscout', x:4, y:3, name:'Head Scout', sprite:'tiger_beetle',
        dialogue:[['I map enemy movements around the village.','The boss sends patrols to intimidate us.','Show them we will not cower!']]},
    );
  });

  // --- BATHHOUSE ---
  defArea(id + '_bathhouse', name + ' — Bathhouse', 10, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 8, 7, 3);
    clearRect(a.tiles, 3, 3, 6, 5, 2);
    a.transitions.push({ x: 4, y: 8, target: id, tx: 22, ty: 61 });
    a.npcs.push(
      { id: id+'_attendant', x:7, y:2, name:'Bath Attendant', sprite:'water_strider',
        dialogue:[['The warm springs soothe weary travelers.','Take a moment to relax before your quest.','Even heroes need to rest sometimes.']]},
    );
  });

  // --- SCHOOLHOUSE ---
  defArea(id + '_schoolhouse', name + ' — Schoolhouse', 10, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 8, 7, 3);
    a.tiles[3][3] = 1; a.tiles[3][6] = 1;
    a.tiles[5][3] = 1; a.tiles[5][6] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 42, ty: 61 });
    a.npcs.push(
      { id: id+'_teacher', x:5, y:2, name:'Teacher', sprite:'silkworm',
        dialogue:[['I teach the young ones about the world.','Every creature has its place in the ecosystem.','Even the bosses were not always evil...']]},
      { id: id+'_student', x:3, y:5, name:'Eager Student', sprite:'aphid',
        dialogue:[['I want to be an adventurer just like you!','Teacher says I have to finish my studies first.','But one day I will explore the whole forest!']]},
    );
  });

  // --- WAREHOUSE ---
  defArea(id + '_warehouse', name + ' — Warehouse', 11, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][4] = 1; a.tiles[2][6] = 1; a.tiles[2][8] = 1;
    a.tiles[5][2] = 1; a.tiles[5][4] = 1; a.tiles[5][6] = 1; a.tiles[5][8] = 1;
    a.transitions.push({ x: 5, y: 8, target: id, tx: 62, ty: 61 });
    a.npcs.push(
      { id: id+'_warehousekeeper', x:5, y:4, name:'Warehouse Keeper', sprite:'termite',
        dialogue:[['All village supplies are stored here.','We ration carefully in these difficult times.','Coins from defeated enemies help us resupply.']]},
    );
  });

  // --- THEATER ---
  defArea(id + '_theater', name + ' — Theater', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    // Stage at top
    for (let x = 3; x <= 8; x++) a.tiles[3][x] = 1;
    a.tiles[3][5] = 3; a.tiles[3][6] = 3;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 79, ty: 62 });
    a.npcs.push(
      { id: id+'_performer', x:5, y:2, name:'Performer', sprite:'prismatic_moth',
        dialogue:[['The show must go on! Even in dark times.','I perform tales of ancient heroes who defeated great evils.','Perhaps you will be the next tale I tell!']]},
      { id: id+'_director', x:8, y:7, name:'Director', sprite:'cricket',
        dialogue:[['We stage plays about the Orbs of Power.','The audience loves a good hero story.','Will you give us a happy ending to perform?']]},
    );
  });

  // --- HOME 1 ---
  defArea(id + '_home1', name + ' — Cozy Home', 8, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 6, 6, 3);
    a.tiles[2][2] = 1; a.tiles[2][5] = 1;
    a.transitions.push({ x: 3, y: 7, target: id, tx: 11, ty: 70 });
    a.npcs.push(
      { id: id+'_resident1', x:3, y:3, name:'Homebody', sprite:'ladybug',
        dialogue:[['Oh, a visitor! How exciting!','I do not venture outside much anymore.','The creatures near the village scare me.']]},
    );
  });

  // --- HOME 2 ---
  defArea(id + '_home2', name + ' — Warm Burrow', 8, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 6, 6, 3);
    a.tiles[2][3] = 1; a.tiles[2][4] = 1;
    a.transitions.push({ x: 3, y: 7, target: id, tx: 25, ty: 70 });
    a.npcs.push(
      { id: id+'_resident2', x:3, y:4, name:'Old Timer', sprite:'beetle_elder',
        dialogue:[['Back in my day, there were no bosses...','The darkness crept in slowly.','Now even our orb is stolen. Terrible times.']]},
    );
  });

  // --- HOME 3 ---
  defArea(id + '_home3', name + ' — Quiet Dwelling', 8, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 6, 6, 3);
    a.tiles[2][2] = 1; a.tiles[2][5] = 1;
    a.transitions.push({ x: 3, y: 7, target: id, tx: 43, ty: 70 });
    a.npcs.push(
      { id: id+'_resident3', x:3, y:3, name:'Retired Scout', sprite:'walking_stick',
        dialogue:[['I used to patrol these lands in my youth.','Now my legs do not carry me as they used to.','But I can still share what I know about the boss.']]},
    );
  });

  // --- HOME 4 ---
  defArea(id + '_home4', name + ' — Warm Nook', 8, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 6, 6, 3);
    a.tiles[3][2] = 1; a.tiles[3][5] = 1;
    a.transitions.push({ x: 3, y: 7, target: id, tx: 63, ty: 70 });
    a.npcs.push(
      { id: id+'_resident4', x:3, y:4, name:'Young Larva', sprite:'silkworm',
        dialogue:[['I am still growing! One day I will be big and strong.','My parents say a hero will come to save us.','Is that you?!']]},
    );
  });

  // --- HOME 5 ---
  defArea(id + '_home5', name + ' — Snug Hideaway', 8, 8, theme, a => {
    clearRect(a.tiles, 1, 1, 6, 6, 3);
    a.tiles[3][3] = 1;
    a.transitions.push({ x: 3, y: 7, target: id, tx: 81, ty: 70 });
    a.npcs.push(
      { id: id+'_resident5', x:3, y:3, name:'Dreamer', sprite:'glowworm',
        dialogue:[['I dream of a world without fear.','The orbs once kept the balance.','Someday they will shine again. I believe it.']]},
    );
  });

  // --- BOSS ARENA ---
  defArea(id + '_arena', name + ' Arena', 22, 20, theme, a => {
    clearRect(a.tiles, 1, 1, 20, 18, 0);
    carvePath(a.tiles, 8, 16, 14, 16);
    a.transitions.push({ x: 10, y: 19, target: id, tx: 50, ty: 2 });
    a.bossSpawn = { type: bossType, x: 10, y: 5, name: bossName, hp: 80 };
    const arenaEnemies = Object.entries(ENEMY_TYPES).filter(([,v]) => v.habitat === theme || v.habitat === 'any');
    for (let i = 0; i < 2; i++) {
      const [etype] = arenaEnemies[Math.floor(Math.random() * arenaEnemies.length)];
      a.enemies.push({ type: etype, x: 4 + i * 12, y: 10 });
    }
    a.bossDoor = { x: 10, y: 0, open: false };
    a.tiles[0][10] = 1;
    a.transitions.push({ x: 10, y: 0, target: id + '_orb', tx: 5, ty: 8, requireBossDoor: true });
  });

  // --- ORB ROOM ---
  defArea(id + '_orb', name + ' — Orb Chamber', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.transitions.push({ x: 5, y: 9, target: id + '_arena', tx: 10, ty: 18 });
    a.orbPedestal = { x: 5, y: 3, color: orbColor, villageId: id };
  });
}

// ===================================================================
// 6 VILLAGES — 20 outdoor NPCs each (~33 total per village)
// ===================================================================

defVillage('treetop_village', 'Treetop Village', 'treetop', 'thornclaw', 'Thornclaw', '#d4aa40', [
  { x: 44, y: 33, name: 'Branch Walker', sprite: 'walking_stick', dialogue: [['Welcome to the treetops! Watch your step.', 'The puzzle switches are hidden around the village.', 'Activate them in order: LEFT, RIGHT, then CENTER.']] },
  { x: 56, y: 33, name: 'Nest Builder', sprite: 'weaver_ant', dialogue: [['Thornclaw guards the orb in the arena to the north.', 'Solve the puzzle to open the arena door.']] },
  { x: 50, y: 40, name: 'Leaf Dancer', sprite: 'lacewing', dialogue: [['The switches glow when activated in the right order!', 'Wrong order resets them all. Be careful!']] },
  { x: 25, y: 35, name: 'Old Weaver', sprite: 'silk_spider', dialogue: [['I miss the days before Thornclaw moved in...', 'Defeat him and free our village!']] },
  { x: 75, y: 35, name: 'Canopy Scout', sprite: 'dragonfly', dialogue: [['I patrol the treetop edges.', 'The views from up here are breathtaking!', 'But watch for wasps near the outer branches.']] },
  { x: 50, y: 20, name: 'Bark Carver', sprite: 'bark_beetle', dialogue: [['I carve paths through the great branches.', 'The tavern has good nectar if you need rest.']] },
  { x: 30, y: 50, name: 'Garden Tender', sprite: 'leafhopper', dialogue: [['I tend the hanging gardens here.', 'Even in dark times, beauty persists.']] },
  { x: 70, y: 50, name: 'Seedling Guard', sprite: 'stag_beetle', dialogue: [['I guard the seedling nursery.', 'New trees must grow to replace the old.']] },
  { x: 60, y: 15, name: 'Lookout', sprite: 'hawk_moth', dialogue: [['From up here I can see the whole forest.', 'Something dark stirs near the Great Tree...']] },
  { x: 35, y: 15, name: 'Rope Bridge Keeper', sprite: 'orb_weaver', dialogue: [['The bridges here are woven from spider silk.', 'Strong as iron but light as a feather!']] },
  { x: 85, y: 35, name: 'Edge Dweller', sprite: 'treehopper', dialogue: [['I live on the village outskirts.', 'The enemies grow bolder every day.', 'Please help us!']] },
  { x: 50, y: 68, name: 'Village Guard', sprite: 'rhinoceros_beetle', dialogue: [['Halt! Welcome to Treetop Village.', 'The town square is ahead. Stay on the paths.']] },
  { x: 15, y: 25, name: 'Vine Swinger', sprite: 'spider_npc', dialogue: [['I travel between the branches by vine!', 'It is the fastest way around the canopy.']] },
  { x: 85, y: 50, name: 'Sap Collector', sprite: 'aphid', dialogue: [['Tree sap is a delicacy up here.', 'I collect the sweetest from the oldest branches.']] },
  { x: 40, y: 55, name: 'Nest Weaver', sprite: 'caddisfly', dialogue: [['I weave nests from leaf fibers.', 'Each family has a unique pattern.']] },
  { x: 60, y: 55, name: 'Canopy Singer', sprite: 'cicada', dialogue: [['My song carries through the treetops!', 'It warns others when enemies approach.']] },
  { x: 20, y: 60, name: 'Branch Mender', sprite: 'termite', dialogue: [['Broken branches threaten the village.', 'I patch them before they can fall.']] },
  { x: 80, y: 25, name: 'Wind Reader', sprite: 'damselfly', dialogue: [['The wind tells stories to those who listen.', 'A storm is coming from the north...']] },
  { x: 45, y: 60, name: 'Pollen Bearer', sprite: 'honeybee', dialogue: [['I carry pollen between the great flower gardens.', 'Without pollination, the treetops would wither.']] },
  { x: 55, y: 60, name: 'Old Climber', sprite: 'beetle_elder', dialogue: [['I have climbed every branch of this great tree.', 'The secret is patience. Slow and steady.']] },
], 'forest_crossroads');

defVillage('hill_village', 'Hill Village', 'hill', 'stoneshell', 'Stoneshell', '#7a9a5a', [
  { x: 44, y: 33, name: 'Hill Climber', sprite: 'grasshopper', dialogue: [['Hill Village sits atop the great mound.', 'Three switches control the arena gate.', 'The order is: LEFT first, CENTER, then RIGHT.']] },
  { x: 56, y: 33, name: 'Boulder Bug', sprite: 'pill_bug', dialogue: [['Stoneshell has an impenetrable shell!', 'Attack when he charges — he gets dizzy after.']] },
  { x: 50, y: 40, name: 'Grass Runner', sprite: 'cricket', dialogue: [['The hills are beautiful but dangerous.', 'Stay on the paths if you can.']] },
  { x: 75, y: 20, name: 'Hill Elder', sprite: 'beetle_elder', dialogue: [['We need a hero to defeat Stoneshell.', 'Could you be the one?']] },
  { x: 25, y: 35, name: 'Pebble Collector', sprite: 'dung_beetle_npc', dialogue: [['I collect the smoothest pebbles from the hilltop.', 'Some say they have magical properties...']] },
  { x: 30, y: 50, name: 'Meadow Watcher', sprite: 'ladybug', dialogue: [['The meadow flowers bloom beautifully here.', 'If only the creatures would leave us in peace.']] },
  { x: 70, y: 50, name: 'Wind Listener', sprite: 'luna_moth', dialogue: [['The wind carries messages from far away.', 'I hear the Great Tree calling for help...']] },
  { x: 50, y: 20, name: 'Stone Mason', sprite: 'hercules_beetle', dialogue: [['I build the walls of our village.', 'Stone from the hillside is strong and plentiful.']] },
  { x: 85, y: 15, name: 'Hilltop Hermit', sprite: 'walking_stick', dialogue: [['I came here for the quiet.', 'Then Stoneshell arrived. No more quiet.']] },
  { x: 35, y: 68, name: 'Hill Guard', sprite: 'soldier_beetle', dialogue: [['Welcome, traveler. Hill Village lies ahead.', 'Visit the shop for supplies before facing the boss.']] },
  { x: 60, y: 15, name: 'Summit Singer', sprite: 'cicada', dialogue: [['I sing songs to brighten spirits.', 'Even in darkness, hope remains!']] },
  { x: 20, y: 15, name: 'Burrow Digger', sprite: 'mole_cricket', dialogue: [['I dig tunnels through the hillside.', 'Found some coins buried deep once!', 'Try hitting the walls — some have secrets.']] },
  { x: 85, y: 50, name: 'Seed Planter', sprite: 'weevil', dialogue: [['I plant wildflower seeds on every hill.', 'Someday these slopes will bloom again.']] },
  { x: 15, y: 50, name: 'Rock Polisher', sprite: 'click_beetle', dialogue: [['I find rough stones and polish them smooth.', 'Each one has a story to tell.']] },
  { x: 40, y: 55, name: 'Trail Marker', sprite: 'ant', dialogue: [['I mark safe paths through the hills.', 'Follow the stone cairns to stay safe.']] },
  { x: 60, y: 55, name: 'Moss Farmer', sprite: 'slug', dialogue: [['I cultivate rare mosses on the hillstones.', 'They make excellent medicine.']] },
  { x: 80, y: 35, name: 'Boulder Spotter', sprite: 'pill_millipede', dialogue: [['I keep watch for loose boulders.', 'One nearly crushed the bathhouse last week!']] },
  { x: 15, y: 35, name: 'Spring Finder', sprite: 'water_strider', dialogue: [['There are fresh springs hidden in these hills.', 'The water is pure and cold.']] },
  { x: 50, y: 48, name: 'Butterfly Chaser', sprite: 'caterpillar', dialogue: [['Someday I will grow wings and fly!', 'For now I chase the ones who already can.']] },
  { x: 65, y: 68, name: 'Dusk Patrol', sprite: 'firefly', dialogue: [['I light the village paths at twilight.', 'Without me, the dark would swallow everything.']] },
], 'forest_crossroads');

defVillage('underwater_village', 'Underwater Village', 'underwater', 'tidejaw', 'Tidejaw', '#3a8aba', [
  { x: 44, y: 33, name: 'Bubble Diver', sprite: 'diving_beetle', dialogue: [['Breathing underwater takes practice!', 'The puzzle order: CENTER, LEFT, then RIGHT.']] },
  { x: 56, y: 33, name: 'Pearl Collector', sprite: 'water_strider', dialogue: [['Tidejaw lurks in the deep arena.', 'He creates whirlpools — keep moving!']] },
  { x: 50, y: 40, name: 'Current Rider', sprite: 'damselfly', dialogue: [['The currents can help or hinder you.', 'Follow the bubbles to find your way.']] },
  { x: 25, y: 25, name: 'Coral Sage', sprite: 'sea_slug', dialogue: [['The underwater orb glows with blue light.', 'Tidejaw stole it from our temple long ago.']] },
  { x: 75, y: 25, name: 'Kelp Farmer', sprite: 'caddisfly', dialogue: [['I grow the finest kelp in the deep.', 'It is good for healing wounds!']] },
  { x: 30, y: 50, name: 'Shell Polisher', sprite: 'hermit_crab', dialogue: [['Beautiful shells can be found here.', 'I polish them and trade for supplies.']] },
  { x: 70, y: 50, name: 'Tide Watcher', sprite: 'nautilus', dialogue: [['The tides shift constantly down here.', 'Some paths open and close with them.']] },
  { x: 50, y: 68, name: 'Reef Guard', sprite: 'crayfish', dialogue: [['Welcome to the deep. Mind the currents.', 'The arena is to the north. Be prepared.']] },
  { x: 85, y: 35, name: 'Deep Diver', sprite: 'bioluminescent', dialogue: [['My light helps me see in the deep.', 'There are secrets hidden in the dark waters.']] },
  { x: 15, y: 35, name: 'Anemone Keeper', sprite: 'sea_spider', dialogue: [['The anemones protect our village borders.', 'They sting anything that is not welcome.']] },
  { x: 60, y: 15, name: 'Bubble Artist', sprite: 'water_boatman', dialogue: [['I make beautiful bubble sculptures!', 'Too bad they always pop eventually...']] },
  { x: 35, y: 15, name: 'Ancient Clam', sprite: 'trilobite', dialogue: [['I have lived in these waters for ages.', 'The orb brought warmth and light to the deep.', 'Without it, the cold creeps in.']] },
  { x: 85, y: 55, name: 'Sand Sifter', sprite: 'flea', dialogue: [['I sift the sand for buried treasures.', 'Found a strange coin once. Spent it at the shop.']] },
  { x: 15, y: 55, name: 'Bubble Courier', sprite: 'water_boatman', dialogue: [['I carry messages in bubble capsules.', 'Communication is tricky underwater!']] },
  { x: 40, y: 60, name: 'Coral Sculptor', sprite: 'glass_wing', dialogue: [['I shape coral into beautiful art.', 'The reef is my canvas.']] },
  { x: 60, y: 60, name: 'Plankton Herder', sprite: 'aphid', dialogue: [['I guide plankton swarms to feed the village.', 'Without them, the food chain collapses.']] },
  { x: 20, y: 45, name: 'Deep Current Navigator', sprite: 'centipede_npc', dialogue: [['I map the deep currents below.', 'Some lead to hidden caves full of treasure.']] },
  { x: 80, y: 45, name: 'Sponge Harvester', sprite: 'slug', dialogue: [['Sponges grow on every surface down here.', 'They make excellent building material.']] },
  { x: 50, y: 55, name: 'Luminous Guide', sprite: 'lantern_bug', dialogue: [['I guide lost travelers through the dark waters.', 'My glow keeps the deep creatures away.']] },
  { x: 42, y: 20, name: 'Wave Singer', sprite: 'cricket', dialogue: [['Sound travels far underwater.', 'My songs echo through every cavern.']] },
], 'forest_crossroads');

defVillage('mushroom_village', 'Mushroom Hollow', 'mushroom', 'sporeblight', 'Sporeblight', '#8a3a8a', [
  { x: 44, y: 33, name: 'Spore Tender', sprite: 'fungus_beetle', dialogue: [['Welcome to Mushroom Hollow!', 'The switches here: RIGHT, CENTER, LEFT — remember that!']] },
  { x: 56, y: 33, name: 'Cap Dweller', sprite: 'glowworm', dialogue: [['Sporeblight was once one of us...', 'The corruption changed her. Now she guards the orb fiercely.']] },
  { x: 50, y: 40, name: 'Fungus Farmer', sprite: 'pill_millipede', dialogue: [['Mushrooms grow in strange patterns here.', 'Some are helpful, some are... not.']] },
  { x: 25, y: 35, name: 'Hollow Hermit', sprite: 'slug', dialogue: [['The purple orb pulses with strange energy.', 'Free it from Sporeblight\'s grasp!']] },
  { x: 75, y: 35, name: 'Mycelium Weaver', sprite: 'orb_weaver', dialogue: [['The mycelium network connects everything here.', 'Step carefully — the ground is alive!']] },
  { x: 30, y: 50, name: 'Glow Shroom Keeper', sprite: 'bioluminescent', dialogue: [['I tend the glow shrooms that light our paths.', 'Without them, Mushroom Hollow would be pitch dark.']] },
  { x: 70, y: 50, name: 'Truffle Hunter', sprite: 'truffle_beetle', dialogue: [['Truffles hide deep underground.', 'Worth a fortune if you can find them!']] },
  { x: 50, y: 68, name: 'Hollow Guard', sprite: 'earwig', dialogue: [['Watch your step in the Hollow.', 'The spores in the air can be disorienting.']] },
  { x: 60, y: 15, name: 'Decomposer', sprite: 'woodlouse', dialogue: [['I break down old matter into new soil.', 'The circle of life in the Hollow is beautiful.']] },
  { x: 20, y: 15, name: 'Spore Collector', sprite: 'harvestman', dialogue: [['I collect rare spores for potions.', 'Sporeblight corrupted our best specimens...']] },
  { x: 85, y: 35, name: 'Mold Sculptor', sprite: 'jewel_beetle', dialogue: [['I sculpt art from living mold!', 'Beauty can be found in unexpected places.']] },
  { x: 35, y: 15, name: 'Cap Elder', sprite: 'beetle_elder', dialogue: [['The Hollow was peaceful before Sporeblight.', 'Our mushroom homes grew freely then.', 'Help us reclaim our orb and our home.']] },
  { x: 15, y: 50, name: 'Toxin Brewer', sprite: 'scorpion', dialogue: [['I brew antidotes from toxic mushrooms.', 'Ironic, is it not? Poison curing poison.']] },
  { x: 85, y: 50, name: 'Spore Light Keeper', sprite: 'firefly', dialogue: [['I mix bioluminescent spores into lanterns.', 'They glow for days without fading.']] },
  { x: 40, y: 55, name: 'Root Navigator', sprite: 'centipede_npc', dialogue: [['I travel through the root tunnels beneath.', 'The mycelium whispers directions to those who listen.']] },
  { x: 60, y: 55, name: 'Mold Painter', sprite: 'glass_wing', dialogue: [['I paint murals using colored molds.', 'They grow and change over time — living art!']] },
  { x: 20, y: 60, name: 'Spore Duster', sprite: 'moth', dialogue: [['My wings scatter spores to fertilize the ground.', 'Without us, nothing would grow here.']] },
  { x: 80, y: 60, name: 'Cap Builder', sprite: 'termite', dialogue: [['I build homes inside giant mushroom caps.', 'They are surprisingly sturdy and warm.']] },
  { x: 50, y: 48, name: 'Mycelium Listener', sprite: 'cave_cricket', dialogue: [['If you press your ear to the ground...', 'You can hear the mycelium humming.']] },
  { x: 65, y: 25, name: 'Fungal Healer', sprite: 'caterpillar', dialogue: [['Certain fungi have incredible healing properties.', 'I cultivate them for the village healer.']] },
], 'forest_crossroads');

defVillage('crystal_village', 'Crystal Caverns', 'crystal', 'prismfang', 'Prismfang', '#4ac8e8', [
  { x: 44, y: 33, name: 'Crystal Miner', sprite: 'cave_beetle', dialogue: [['The crystals here amplify everything.', 'Puzzle order: RIGHT, LEFT, then CENTER.']] },
  { x: 56, y: 33, name: 'Gem Cutter', sprite: 'click_beetle', dialogue: [['Prismfang reflects attacks with her crystal armor!', 'Wait for her to drop her guard between attacks.']] },
  { x: 50, y: 40, name: 'Light Weaver', sprite: 'prismatic_moth', dialogue: [['The cyan orb was the heart of our caverns.', 'Without it, the crystals grow dim.']] },
  { x: 75, y: 20, name: 'Deep Miner', sprite: 'termite', dialogue: [['I found something strange deeper in the caves...', 'But Prismfang blocks the way.']] },
  { x: 25, y: 20, name: 'Prism Dancer', sprite: 'glass_wing', dialogue: [['I dance in the light that the crystals refract!', 'Each color tells a different story.']] },
  { x: 30, y: 50, name: 'Geode Cracker', sprite: 'bombardier', dialogue: [['Crack open a geode and find treasure inside!', 'Some of the walls here hide coins too.']] },
  { x: 70, y: 50, name: 'Echo Listener', sprite: 'cave_cricket', dialogue: [['Sound bounces beautifully off crystal walls.', 'I can hear the boss from all the way here...']] },
  { x: 50, y: 68, name: 'Cavern Guard', sprite: 'iron_beetle', dialogue: [['Welcome to Crystal Caverns.', 'The light here is not from the sun — it is from the crystals themselves.']] },
  { x: 85, y: 35, name: 'Mineral Sage', sprite: 'beetle_elder', dialogue: [['Each crystal frequency resonates differently.', 'The orb was the master crystal.', 'Its loss threw everything out of tune.']] },
  { x: 15, y: 35, name: 'Tunnel Mapper', sprite: 'centipede_npc', dialogue: [['I map the cave systems beneath us.', 'There are tunnels that go deeper than anyone has explored.']] },
  { x: 60, y: 15, name: 'Polisher', sprite: 'jewel_wasp', dialogue: [['I keep the main crystals clean and bright.', 'A polished crystal shines ten times as far!']] },
  { x: 35, y: 15, name: 'Stalactite Spotter', sprite: 'cave_spider', dialogue: [['Watch for falling stalactites!', 'The cavern shifts when Prismfang moves around.']] },
  { x: 85, y: 55, name: 'Ore Smelter', sprite: 'stag_beetle', dialogue: [['I smelt raw crystal ore into pure gems.', 'The heat required is tremendous.']] },
  { x: 15, y: 55, name: 'Cave Painter', sprite: 'silkworm', dialogue: [['I paint the cavern walls with mineral pigments.', 'The art has lasted thousands of seasons.']] },
  { x: 40, y: 60, name: 'Bat Caller', sprite: 'moth', dialogue: [['The cave bats are our friends.', 'They eat the pests that damage crystals.']] },
  { x: 60, y: 60, name: 'Steam Vent Watcher', sprite: 'flea', dialogue: [['Geothermal steam powers our village.', 'The vents must be monitored constantly.']] },
  { x: 20, y: 45, name: 'Stone Carver', sprite: 'pill_bug', dialogue: [['I carve stone furniture for the homes.', 'Crystal-embedded chairs are quite popular!']] },
  { x: 80, y: 45, name: 'Phosphor Mixer', sprite: 'glowworm', dialogue: [['I mix phosphorescent paints for path markers.', 'Even in total darkness, you can find your way.']] },
  { x: 50, y: 55, name: 'Crystal Tuner', sprite: 'cicada', dialogue: [['I tune the great crystals with my song.', 'Each pitch makes them glow a different color.']] },
  { x: 42, y: 48, name: 'Gem Courier', sprite: 'ant', dialogue: [['I transport precious gems between villages.', 'Dangerous work, but someone has to do it.']] },
], 'forest_crossroads');

defVillage('shadow_village', 'Shadow Thicket', 'shadow', 'duskwing', 'Duskwing', '#6a4a8a', [
  { x: 44, y: 33, name: 'Shadow Walker', sprite: 'phantom_beetle', dialogue: [['The shadows here are alive...', 'Puzzle sequence: CENTER, RIGHT, then LEFT.']] },
  { x: 56, y: 33, name: 'Night Watcher', sprite: 'death_watch', dialogue: [['Duskwing commands the darkness itself.', 'She teleports — watch for the shadow before she strikes!']] },
  { x: 50, y: 40, name: 'Dusk Keeper', sprite: 'shadow_moth', dialogue: [['The purple-dark orb holds back the deepest shadows.', 'Without it, this thicket will be consumed.']] },
  { x: 25, y: 35, name: 'Fading Moth', sprite: 'ghost_moth', dialogue: [['My light grows weaker each day...', 'Please, defeat Duskwing and restore the orb.']] },
  { x: 75, y: 35, name: 'Shade Weaver', sprite: 'silk_spider', dialogue: [['I weave shadow silk for clothing and shelter.', 'It keeps us hidden from the worst creatures.']] },
  { x: 30, y: 50, name: 'Gloom Gardener', sprite: 'nightcrawler', dialogue: [['Night-blooming flowers grow in the thicket.', 'They are hauntingly beautiful.']] },
  { x: 70, y: 50, name: 'Dark Alchemist', sprite: 'scorpion', dialogue: [['I brew potions from shadow essence.', 'Useful but... unpredictable.']] },
  { x: 50, y: 68, name: 'Thicket Guard', sprite: 'black_widow', dialogue: [['Enter carefully. The shadows play tricks.', 'Stay near the light sources when you can.']] },
  { x: 85, y: 35, name: 'Whisper Listener', sprite: 'will_o_wisp', dialogue: [['I listen to what the shadows whisper.', 'They speak of the Hollow King atop the Great Tree...', 'Even Duskwing fears that name.']] },
  { x: 15, y: 35, name: 'Candle Keeper', sprite: 'lantern_bug', dialogue: [['I maintain the last candles in the thicket.', 'Without the orb, true darkness will come.']] },
  { x: 60, y: 15, name: 'Twilight Scholar', sprite: 'beetle_elder', dialogue: [['I study the boundary between light and dark.', 'Duskwing upset the balance.', 'The orb must be restored to fix it.']] },
  { x: 35, y: 15, name: 'Shadow Child', sprite: 'shadow_fly', dialogue: [['I was born in the thicket. The shadows are my friends.', 'But even I can feel them growing... hungry.']] },
  { x: 85, y: 55, name: 'Nightmare Catcher', sprite: 'orb_weaver', dialogue: [['I weave nightmare catchers to protect the sleeping.', 'The dark dreams have grown worse lately.']] },
  { x: 15, y: 55, name: 'Dusk Forager', sprite: 'harvestman', dialogue: [['I forage for shadow berries at twilight.', 'They only ripen when darkness falls.']] },
  { x: 40, y: 60, name: 'Mist Caller', sprite: 'damselfly', dialogue: [['I summon protective mists around the village.', 'It confuses the shadow creatures.']] },
  { x: 60, y: 60, name: 'Bone Carver', sprite: 'earwig', dialogue: [['I carve protective totems from old wood.', 'They ward off the deeper shadows.']] },
  { x: 20, y: 25, name: 'Eclipse Moth', sprite: 'atlas_moth', dialogue: [['My wings block out even the faintest light.', 'Useful for hiding from predators.']] },
  { x: 80, y: 25, name: 'Grave Tender', sprite: 'woodlouse', dialogue: [['I tend the memorial grove for the fallen.', 'Many brave souls lost to the darkness.']] },
  { x: 50, y: 55, name: 'Dark Courier', sprite: 'flea', dialogue: [['I carry messages through the shadow paths.', 'Speed is survival in the thicket.']] },
  { x: 42, y: 25, name: 'Void Gazer', sprite: 'cave_spider', dialogue: [['I stare into the void to understand it.', 'The void stares back, but I do not flinch.']] },
], 'forest_crossroads');



// Great Tree entrance
defArea('great_tree_entrance', 'The Great Tree', 22, 20, 'greattree', a => {
  clearRect(a.tiles, 1, 1, 20, 18, 0);
  carvePath(a.tiles, 10, 18, 10, 10);
  // 6 orb slots along the bottom of a massive trunk
  a.orbSlots = { x: 7, y: 5, placed: 0 };
  for (let x = 7; x <= 13; x++) a.tiles[4][x] = 1;
  for (let x = 7; x <= 13; x++) a.tiles[6][x] = 1;
  a.tiles[5][7] = 1; a.tiles[5][13] = 1;
  // Door behind slots (opens when all 6 placed)
  a.bossDoor = { x: 10, y: 4, open: false };
  a.transitions.push({ x: 10, y: 19, target: 'forest_crossroads', tx: 27, ty: 3 });
  a.transitions.push({ x: 10, y: 3, target: 'great_tree_f1', tx: 15, ty: 28, requireBossDoor: true });
  a.npcs.push(
    { id: 'tree_guardian', x: 10, y: 12, name: 'Tree Guardian', sprite: 'beetle_elder',
      dialogue: [
        ['This is the Great Tree, source of all life.', 'Place the six Orbs of Power in the slots above.', 'Only then will the way forward open.'],
        ['The darkness festers at the top. You must climb and purge it.'],
      ]},
  );
});

// Great Tree floors
defArea('great_tree_f1', 'Great Tree — Floor 1', 30, 30, 'greattree', a => {
  scatterWalls(a.tiles, 0.12);
  carvePath(a.tiles, 15, 28, 15, 15);
  carvePath(a.tiles, 15, 15, 15, 1);
  clearRect(a.tiles, 12, 12, 18, 18, 0);
  a.transitions.push({ x: 15, y: 29, target: 'great_tree_entrance', tx: 10, ty: 5 });
  a.transitions.push({ x: 15, y: 0, target: 'great_tree_f2', tx: 12, ty: 23 });
  a.enemies.push(
    { type: 'hollow_beetle', x: 8, y: 8 }, { type: 'bark_wraith', x: 22, y: 8 },
    { type: 'splinter_wasp', x: 10, y: 20 }, { type: 'trunk_centipede', x: 20, y: 20 },
    { type: 'ring_worm', x: 15, y: 5 }, { type: 'lignin_ant', x: 5, y: 15 },
    { type: 'cambium_mite', x: 25, y: 15 }, { type: 'tannin_fly', x: 18, y: 25 },
  );
});

defArea('great_tree_f2', 'Great Tree — Floor 2', 25, 25, 'greattree', a => {
  scatterWalls(a.tiles, 0.15);
  carvePath(a.tiles, 12, 24, 12, 12);
  carvePath(a.tiles, 12, 12, 12, 1);
  clearRect(a.tiles, 9, 9, 15, 15, 0);
  a.transitions.push({ x: 12, y: 24, target: 'great_tree_f1', tx: 15, ty: 1 });
  a.transitions.push({ x: 12, y: 0, target: 'great_tree_f3', tx: 10, ty: 18 });
  a.enemies.push(
    { type: 'sap_horror', x: 5, y: 5 }, { type: 'heartwood_spider', x: 19, y: 5 },
    { type: 'phloem_tick', x: 5, y: 19 }, { type: 'xylem_wasp', x: 19, y: 19 },
    { type: 'pith_beetle', x: 15, y: 8 }, { type: 'resin_grub', x: 8, y: 12 },
    { type: 'mini_boss_shade', x: 12, y: 12, name: 'Shade Guardian', hp: 50 },
  );
});

defArea('great_tree_f3', 'Great Tree — Floor 3', 22, 20, 'greattree', a => {
  scatterWalls(a.tiles, 0.1);
  carvePath(a.tiles, 10, 19, 10, 1);
  clearRect(a.tiles, 7, 7, 13, 13, 0);
  a.transitions.push({ x: 10, y: 19, target: 'great_tree_f2', tx: 12, ty: 1 });
  a.transitions.push({ x: 10, y: 0, target: 'summit_arena', tx: 12, ty: 23 });
  a.enemies.push(
    { type: 'knot_scorpion', x: 5, y: 5 }, { type: 'crown_rot_moth', x: 16, y: 5 },
    { type: 'great_bark_mantis', x: 5, y: 15 }, { type: 'canker_spider', x: 16, y: 15 },
    { type: 'amber_drone', x: 10, y: 10 }, { type: 'blight_centipede', x: 15, y: 12 },
  );
});

defArea('summit_arena', 'Tree Summit', 25, 25, 'greattree', a => {
  clearRect(a.tiles, 1, 1, 23, 23, 0);
  carvePath(a.tiles, 10, 20, 14, 20);
  a.transitions.push({ x: 12, y: 24, target: 'great_tree_f3', tx: 10, ty: 1 });
  a.bossSpawn = { type: 'hollow_king', x: 12, y: 6, name: 'The Hollow King', hp: 200, isFinal: true };
  a.bossDoor = { x: 12, y: 0, open: false };
  a.tiles[0][12] = 1;
  a.transitions.push({ x: 12, y: 0, target: 'victory_room', tx: 5, ty: 8, requireBossDoor: true });
});

defArea('victory_room', 'Heart of the World', 12, 10, 'greattree', a => {
  clearRect(a.tiles, 1, 1, 10, 8, 3);
  a.orbPedestal = { x: 5, y: 4, color: '#ffffff', villageId: 'victory' };
});

// ============================================================
// ENEMY TYPES
// ============================================================
const ENEMY_TYPES = {
  // ===== FOREST (22 enemies) =====
  wasp:               { hp: 15, speed: 50, damage: 5,  range: 150, color: '#c8a820', size: 10, xp: 5,  habitat: 'forest' },
  centipede:          { hp: 25, speed: 35, damage: 8,  range: 120, color: '#8a4020', size: 14, xp: 8,  habitat: 'forest' },
  bark_beetle:        { hp: 12, speed: 40, damage: 4,  range: 130, color: '#6a5030', size: 9,  xp: 4,  habitat: 'forest' },
  stag_beetle:        { hp: 22, speed: 30, damage: 7,  range: 110, color: '#5a3a1a', size: 14, xp: 7,  habitat: 'forest' },
  hornet:             { hp: 14, speed: 55, damage: 6,  range: 160, color: '#d4a010', size: 10, xp: 5,  habitat: 'forest' },
  greenfly:           { hp: 10, speed: 60, damage: 3,  range: 140, color: '#6aba40', size: 8,  xp: 3,  habitat: 'forest' },
  wood_louse:         { hp: 20, speed: 25, damage: 5,  range: 100, color: '#7a6a5a', size: 12, xp: 6,  habitat: 'forest' },
  earwig:             { hp: 18, speed: 42, damage: 6,  range: 130, color: '#8a5a2a', size: 11, xp: 5,  habitat: 'forest' },
  sawfly:             { hp: 13, speed: 52, damage: 5,  range: 150, color: '#b89830', size: 9,  xp: 4,  habitat: 'forest' },
  aphid_swarm:        { hp: 10, speed: 45, damage: 3,  range: 120, color: '#90c040', size: 8,  xp: 3,  habitat: 'forest' },
  click_beetle:       { hp: 16, speed: 48, damage: 5,  range: 140, color: '#6a4a2a', size: 10, xp: 5,  habitat: 'forest' },
  weevil:             { hp: 14, speed: 35, damage: 4,  range: 110, color: '#4a4a30', size: 9,  xp: 4,  habitat: 'forest' },
  longhorn_beetle:    { hp: 24, speed: 32, damage: 7,  range: 120, color: '#5a5040', size: 15, xp: 8,  habitat: 'forest' },
  leaf_hopper:        { hp: 11, speed: 65, damage: 4,  range: 160, color: '#50b830', size: 8,  xp: 4,  habitat: 'forest' },
  thorn_bug:          { hp: 18, speed: 38, damage: 6,  range: 125, color: '#7a5a3a', size: 11, xp: 6,  habitat: 'forest' },
  pine_borer:         { hp: 20, speed: 30, damage: 6,  range: 110, color: '#5a3a2a', size: 12, xp: 6,  habitat: 'forest' },
  dung_beetle:        { hp: 25, speed: 28, damage: 7,  range: 100, color: '#4a3a20', size: 13, xp: 7,  habitat: 'forest' },
  shield_bug:         { hp: 22, speed: 32, damage: 6,  range: 115, color: '#5a7a3a', size: 12, xp: 6,  habitat: 'forest' },
  robber_fly:         { hp: 16, speed: 58, damage: 6,  range: 155, color: '#a0a060', size: 10, xp: 5,  habitat: 'forest' },
  velvet_ant:         { hp: 19, speed: 40, damage: 7,  range: 125, color: '#c05030', size: 11, xp: 6,  habitat: 'forest' },
  brimstone_moth:     { hp: 12, speed: 55, damage: 4,  range: 145, color: '#d0c050', size: 10, xp: 4,  habitat: 'forest' },
  dragonhunter:       { hp: 23, speed: 45, damage: 8,  range: 150, color: '#3a7a4a', size: 13, xp: 8,  habitat: 'forest' },

  // ===== UNDERGROUND (20 enemies) =====
  cave_crawler:       { hp: 20, speed: 30, damage: 6,  range: 110, color: '#5a4a30', size: 12, xp: 6,  habitat: 'underground' },
  grub_worm:          { hp: 15, speed: 22, damage: 5,  range: 90,  color: '#c0a070', size: 11, xp: 4,  habitat: 'underground' },
  tunnel_mite:        { hp: 12, speed: 45, damage: 4,  range: 130, color: '#8a7060', size: 9,  xp: 4,  habitat: 'underground' },
  blind_borer:        { hp: 22, speed: 28, damage: 7,  range: 100, color: '#6a5a4a', size: 13, xp: 7,  habitat: 'underground' },
  root_gnawer:        { hp: 18, speed: 35, damage: 6,  range: 115, color: '#7a5a40', size: 11, xp: 5,  habitat: 'underground' },
  pale_cricket:       { hp: 14, speed: 50, damage: 5,  range: 140, color: '#d0c0a0', size: 10, xp: 5,  habitat: 'underground' },
  cave_spider:        { hp: 25, speed: 38, damage: 8,  range: 125, color: '#4a3020', size: 14, xp: 8,  habitat: 'underground' },
  pit_scorpion:       { hp: 28, speed: 32, damage: 9,  range: 115, color: '#6a3a1a', size: 15, xp: 9,  habitat: 'underground' },
  glowworm:           { hp: 10, speed: 20, damage: 3,  range: 80,  color: '#80c060', size: 8,  xp: 3,  habitat: 'underground' },
  rock_louse:         { hp: 24, speed: 24, damage: 7,  range: 95,  color: '#7a7a6a', size: 13, xp: 7,  habitat: 'underground' },
  burrowing_tick:     { hp: 16, speed: 42, damage: 6,  range: 130, color: '#5a4030', size: 10, xp: 5,  habitat: 'underground' },
  mole_cricket:       { hp: 22, speed: 36, damage: 7,  range: 120, color: '#8a6a40', size: 14, xp: 7,  habitat: 'underground' },
  carrion_beetle:     { hp: 20, speed: 30, damage: 6,  range: 110, color: '#3a3a2a', size: 12, xp: 6,  habitat: 'underground' },
  termite_soldier:    { hp: 18, speed: 40, damage: 6,  range: 125, color: '#c0a060', size: 11, xp: 5,  habitat: 'underground' },
  subterranean_ant:   { hp: 15, speed: 44, damage: 5,  range: 130, color: '#6a4a30', size: 10, xp: 5,  habitat: 'underground' },
  trapdoor_spider:    { hp: 26, speed: 25, damage: 8,  range: 90,  color: '#5a3a20', size: 15, xp: 8,  habitat: 'underground' },
  cave_centipede:     { hp: 30, speed: 34, damage: 9,  range: 120, color: '#8a5030', size: 16, xp: 10, habitat: 'underground' },
  fungus_gnat:        { hp: 11, speed: 55, damage: 4,  range: 145, color: '#a09060', size: 8,  xp: 3,  habitat: 'underground' },
  depth_worm:         { hp: 32, speed: 22, damage: 10, range: 95,  color: '#4a2a1a', size: 17, xp: 11, habitat: 'underground' },
  tomb_scarab:        { hp: 24, speed: 38, damage: 8,  range: 130, color: '#8a7a30', size: 13, xp: 8,  habitat: 'underground' },

  // ===== TREETOP (20 enemies) =====
  canopy_wasp:        { hp: 18, speed: 55, damage: 6,  range: 155, color: '#d0b040', size: 10, xp: 5,  habitat: 'treetop' },
  twig_mantis:        { hp: 25, speed: 35, damage: 8,  range: 120, color: '#7a6a30', size: 14, xp: 8,  habitat: 'treetop' },
  leaf_spider:        { hp: 20, speed: 42, damage: 7,  range: 135, color: '#5a8a2a', size: 11, xp: 6,  habitat: 'treetop' },
  acorn_weevil:       { hp: 16, speed: 30, damage: 5,  range: 100, color: '#6a5a20', size: 10, xp: 5,  habitat: 'treetop' },
  branch_walker:      { hp: 22, speed: 38, damage: 7,  range: 125, color: '#8a7040', size: 13, xp: 7,  habitat: 'treetop' },
  bark_scorpion:      { hp: 28, speed: 30, damage: 9,  range: 110, color: '#6a4a1a', size: 15, xp: 9,  habitat: 'treetop' },
  canopy_moth:        { hp: 14, speed: 50, damage: 5,  range: 150, color: '#c0b080', size: 10, xp: 4,  habitat: 'treetop' },
  needle_ant:         { hp: 17, speed: 48, damage: 6,  range: 140, color: '#8a5a20', size: 10, xp: 5,  habitat: 'treetop' },
  sky_cicada:         { hp: 15, speed: 52, damage: 5,  range: 155, color: '#70aa50', size: 11, xp: 5,  habitat: 'treetop' },
  crown_beetle:       { hp: 30, speed: 28, damage: 9,  range: 105, color: '#5a4a10', size: 16, xp: 10, habitat: 'treetop' },
  vine_crawler:       { hp: 20, speed: 36, damage: 6,  range: 120, color: '#4a7a2a', size: 12, xp: 6,  habitat: 'treetop' },
  nest_guard:         { hp: 26, speed: 40, damage: 8,  range: 130, color: '#a08830', size: 14, xp: 8,  habitat: 'treetop' },
  amber_hornet:       { hp: 19, speed: 58, damage: 7,  range: 165, color: '#d09020', size: 10, xp: 6,  habitat: 'treetop' },
  treehopper:         { hp: 13, speed: 60, damage: 4,  range: 150, color: '#6a9a40', size: 9,  xp: 4,  habitat: 'treetop' },
  bough_spider:       { hp: 24, speed: 34, damage: 8,  range: 115, color: '#5a4a30', size: 13, xp: 7,  habitat: 'treetop' },
  sawyer_beetle:      { hp: 22, speed: 32, damage: 7,  range: 110, color: '#7a5a20', size: 14, xp: 7,  habitat: 'treetop' },
  emerald_borer:      { hp: 20, speed: 45, damage: 7,  range: 140, color: '#30a060', size: 11, xp: 6,  habitat: 'treetop' },
  gall_wasp:          { hp: 12, speed: 55, damage: 5,  range: 155, color: '#b0a040', size: 9,  xp: 4,  habitat: 'treetop' },
  canopy_assassin:    { hp: 32, speed: 42, damage: 10, range: 140, color: '#4a3a10', size: 15, xp: 11, habitat: 'treetop' },
  lichen_crab:        { hp: 18, speed: 28, damage: 6,  range: 100, color: '#90a870', size: 12, xp: 5,  habitat: 'treetop' },

  // ===== HILL (20 enemies) =====
  hill_roller:        { hp: 24, speed: 35, damage: 7,  range: 120, color: '#7a8a50', size: 13, xp: 7,  habitat: 'hill' },
  boulder_bug:        { hp: 35, speed: 22, damage: 10, range: 95,  color: '#8a8a70', size: 16, xp: 10, habitat: 'hill' },
  grass_hopper:       { hp: 14, speed: 60, damage: 5,  range: 160, color: '#60a830', size: 10, xp: 4,  habitat: 'hill' },
  wind_beetle:        { hp: 18, speed: 50, damage: 6,  range: 150, color: '#90b070', size: 11, xp: 5,  habitat: 'hill' },
  meadow_ant:         { hp: 15, speed: 42, damage: 5,  range: 130, color: '#6a5030', size: 10, xp: 5,  habitat: 'hill' },
  ridge_scorpion:     { hp: 30, speed: 28, damage: 9,  range: 105, color: '#8a6a30', size: 15, xp: 9,  habitat: 'hill' },
  pebble_mite:        { hp: 12, speed: 45, damage: 4,  range: 135, color: '#a0a090', size: 9,  xp: 4,  habitat: 'hill' },
  cliff_spider:       { hp: 26, speed: 38, damage: 8,  range: 125, color: '#6a6050', size: 14, xp: 8,  habitat: 'hill' },
  summit_fly:         { hp: 13, speed: 58, damage: 5,  range: 155, color: '#7aa060', size: 9,  xp: 4,  habitat: 'hill' },
  slate_crawler:      { hp: 22, speed: 30, damage: 7,  range: 110, color: '#5a6a5a', size: 13, xp: 7,  habitat: 'hill' },
  moss_beetle:        { hp: 20, speed: 34, damage: 6,  range: 115, color: '#4a7a40', size: 12, xp: 6,  habitat: 'hill' },
  gale_moth:          { hp: 16, speed: 55, damage: 5,  range: 150, color: '#b0c090', size: 10, xp: 5,  habitat: 'hill' },
  crag_centipede:     { hp: 32, speed: 30, damage: 10, range: 110, color: '#7a5a3a', size: 16, xp: 10, habitat: 'hill' },
  highland_hornet:    { hp: 20, speed: 52, damage: 7,  range: 155, color: '#c0a030', size: 11, xp: 6,  habitat: 'hill' },
  tor_beetle:         { hp: 28, speed: 26, damage: 8,  range: 100, color: '#6a7a60', size: 15, xp: 8,  habitat: 'hill' },
  heath_spider:       { hp: 22, speed: 40, damage: 7,  range: 130, color: '#5a5a40', size: 12, xp: 7,  habitat: 'hill' },
  alpine_tick:        { hp: 18, speed: 44, damage: 6,  range: 135, color: '#7a7a60', size: 11, xp: 5,  habitat: 'hill' },
  stonefly:           { hp: 15, speed: 50, damage: 5,  range: 145, color: '#8a9a80', size: 10, xp: 5,  habitat: 'hill' },
  tundra_weevil:      { hp: 20, speed: 32, damage: 6,  range: 110, color: '#5a6a50', size: 12, xp: 6,  habitat: 'hill' },
  peak_mantis:        { hp: 34, speed: 36, damage: 11, range: 125, color: '#6a8a40', size: 16, xp: 12, habitat: 'hill' },

  // ===== UNDERWATER (20 enemies) =====
  diving_beetle:      { hp: 20, speed: 45, damage: 6,  range: 140, color: '#2a6a90', size: 12, xp: 6,  habitat: 'underwater' },
  water_strider:      { hp: 14, speed: 58, damage: 5,  range: 155, color: '#4a8ab0', size: 10, xp: 4,  habitat: 'underwater' },
  sea_scorpion:       { hp: 30, speed: 30, damage: 9,  range: 110, color: '#3a4a6a', size: 15, xp: 9,  habitat: 'underwater' },
  kelp_crab:          { hp: 24, speed: 28, damage: 7,  range: 100, color: '#3a7a5a', size: 14, xp: 7,  habitat: 'underwater' },
  current_jellyfish:  { hp: 16, speed: 40, damage: 6,  range: 135, color: '#60a0d0', size: 12, xp: 5,  habitat: 'underwater' },
  reef_shrimp:        { hp: 12, speed: 52, damage: 4,  range: 150, color: '#e08070', size: 9,  xp: 4,  habitat: 'underwater' },
  bubble_snail:       { hp: 22, speed: 20, damage: 5,  range: 85,  color: '#90b0c0', size: 13, xp: 6,  habitat: 'underwater' },
  pike_bug:           { hp: 18, speed: 55, damage: 7,  range: 160, color: '#2a5a7a', size: 11, xp: 6,  habitat: 'underwater' },
  tidal_worm:         { hp: 26, speed: 32, damage: 8,  range: 115, color: '#5a7090', size: 14, xp: 8,  habitat: 'underwater' },
  coral_mite:         { hp: 15, speed: 42, damage: 5,  range: 130, color: '#d07060', size: 10, xp: 5,  habitat: 'underwater' },
  abyssal_leech:      { hp: 28, speed: 25, damage: 9,  range: 95,  color: '#2a3a4a', size: 15, xp: 9,  habitat: 'underwater' },
  nautilus_drone:     { hp: 20, speed: 38, damage: 6,  range: 125, color: '#5080a0', size: 12, xp: 6,  habitat: 'underwater' },
  barnacle_warrior:   { hp: 32, speed: 24, damage: 10, range: 90,  color: '#6a7a7a', size: 16, xp: 10, habitat: 'underwater' },
  surf_beetle:        { hp: 17, speed: 50, damage: 6,  range: 145, color: '#40a0c0', size: 11, xp: 5,  habitat: 'underwater' },
  depth_angler:       { hp: 25, speed: 35, damage: 8,  range: 120, color: '#1a3a5a', size: 14, xp: 8,  habitat: 'underwater' },
  brine_fly:          { hp: 11, speed: 60, damage: 4,  range: 160, color: '#70b0d0', size: 8,  xp: 3,  habitat: 'underwater' },
  urchin_crawler:     { hp: 22, speed: 26, damage: 7,  range: 100, color: '#6050a0', size: 13, xp: 7,  habitat: 'underwater' },
  lagoon_spider:      { hp: 20, speed: 42, damage: 7,  range: 135, color: '#3a8070', size: 12, xp: 6,  habitat: 'underwater' },
  whirlpool_nymph:    { hp: 18, speed: 48, damage: 6,  range: 140, color: '#50c0e0', size: 11, xp: 5,  habitat: 'underwater' },
  deep_trilobite:     { hp: 35, speed: 22, damage: 11, range: 90,  color: '#3a3a5a', size: 17, xp: 12, habitat: 'underwater' },

  // ===== MUSHROOM (20 enemies) =====
  spore_drone:        { hp: 18, speed: 40, damage: 6,  range: 130, color: '#8a4a7a', size: 11, xp: 5,  habitat: 'mushroom' },
  cap_beetle:         { hp: 22, speed: 35, damage: 7,  range: 120, color: '#a0405a', size: 13, xp: 7,  habitat: 'mushroom' },
  mycelium_crawler:   { hp: 25, speed: 30, damage: 8,  range: 110, color: '#c0a0b0', size: 14, xp: 8,  habitat: 'mushroom' },
  toadstool_mite:     { hp: 14, speed: 48, damage: 5,  range: 140, color: '#d05050', size: 9,  xp: 4,  habitat: 'mushroom' },
  puffball_fly:       { hp: 12, speed: 55, damage: 4,  range: 150, color: '#c0b080', size: 9,  xp: 3,  habitat: 'mushroom' },
  rot_grub:           { hp: 20, speed: 25, damage: 6,  range: 95,  color: '#6a4a3a', size: 12, xp: 6,  habitat: 'mushroom' },
  bracket_bug:        { hp: 28, speed: 28, damage: 9,  range: 100, color: '#7a3a4a', size: 15, xp: 9,  habitat: 'mushroom' },
  truffle_beetle:     { hp: 24, speed: 32, damage: 7,  range: 115, color: '#5a3a5a', size: 14, xp: 7,  habitat: 'mushroom' },
  mold_wasp:          { hp: 16, speed: 52, damage: 6,  range: 155, color: '#90607a', size: 10, xp: 5,  habitat: 'mushroom' },
  chanterelle_crab:   { hp: 26, speed: 26, damage: 8,  range: 100, color: '#d0a030', size: 14, xp: 8,  habitat: 'mushroom' },
  death_cap_ant:      { hp: 20, speed: 42, damage: 7,  range: 135, color: '#90c070', size: 11, xp: 6,  habitat: 'mushroom' },
  spore_moth:         { hp: 15, speed: 50, damage: 5,  range: 145, color: '#b080a0', size: 10, xp: 4,  habitat: 'mushroom' },
  enoki_stalker:      { hp: 30, speed: 36, damage: 9,  range: 125, color: '#c0b090', size: 15, xp: 10, habitat: 'mushroom' },
  morel_scorpion:     { hp: 32, speed: 30, damage: 10, range: 110, color: '#7a5a2a', size: 16, xp: 10, habitat: 'mushroom' },
  lichen_tick:        { hp: 17, speed: 44, damage: 5,  range: 135, color: '#80a060', size: 10, xp: 5,  habitat: 'mushroom' },
  ink_cap_spider:     { hp: 22, speed: 38, damage: 7,  range: 125, color: '#2a2a3a', size: 13, xp: 7,  habitat: 'mushroom' },
  amanita_drone:      { hp: 19, speed: 46, damage: 6,  range: 140, color: '#d03030', size: 11, xp: 6,  habitat: 'mushroom' },
  boletus_worm:       { hp: 24, speed: 24, damage: 8,  range: 95,  color: '#6a4030', size: 14, xp: 7,  habitat: 'mushroom' },
  cordyceps_zombie:   { hp: 35, speed: 20, damage: 11, range: 85,  color: '#c06030', size: 17, xp: 12, habitat: 'mushroom' },
  phantom_spore:      { hp: 15, speed: 58, damage: 5,  range: 160, color: '#d0c0d0', size: 10, xp: 5,  habitat: 'mushroom' },

  // ===== CRYSTAL (20 enemies) =====
  shard_beetle:       { hp: 25, speed: 38, damage: 8,  range: 125, color: '#4a8ab0', size: 13, xp: 7,  habitat: 'crystal' },
  prism_fly:          { hp: 14, speed: 55, damage: 5,  range: 155, color: '#80d0e0', size: 9,  xp: 4,  habitat: 'crystal' },
  geode_crab:         { hp: 32, speed: 24, damage: 10, range: 95,  color: '#6a5090', size: 16, xp: 10, habitat: 'crystal' },
  quartz_ant:         { hp: 18, speed: 44, damage: 6,  range: 135, color: '#d0c0d0', size: 11, xp: 5,  habitat: 'crystal' },
  amethyst_spider:    { hp: 28, speed: 35, damage: 9,  range: 120, color: '#8a50b0', size: 15, xp: 9,  habitat: 'crystal' },
  sapphire_moth:      { hp: 15, speed: 52, damage: 5,  range: 150, color: '#3070c0', size: 10, xp: 4,  habitat: 'crystal' },
  opal_mite:          { hp: 20, speed: 42, damage: 6,  range: 130, color: '#b0a0c0', size: 11, xp: 6,  habitat: 'crystal' },
  diamond_tick:       { hp: 22, speed: 40, damage: 7,  range: 128, color: '#c0d0e0', size: 12, xp: 7,  habitat: 'crystal' },
  topaz_hornet:       { hp: 17, speed: 56, damage: 6,  range: 158, color: '#d0a040', size: 10, xp: 5,  habitat: 'crystal' },
  jade_centipede:     { hp: 30, speed: 30, damage: 9,  range: 110, color: '#40a060', size: 16, xp: 10, habitat: 'crystal' },
  obsidian_beetle:    { hp: 35, speed: 26, damage: 11, range: 100, color: '#2a2a30', size: 17, xp: 12, habitat: 'crystal' },
  ruby_wasp:          { hp: 16, speed: 58, damage: 6,  range: 160, color: '#c02030', size: 10, xp: 5,  habitat: 'crystal' },
  beryl_crawler:      { hp: 24, speed: 32, damage: 7,  range: 115, color: '#60b080', size: 14, xp: 7,  habitat: 'crystal' },
  garnet_scorpion:    { hp: 30, speed: 28, damage: 10, range: 105, color: '#a03040', size: 15, xp: 9,  habitat: 'crystal' },
  onyx_drone:         { hp: 20, speed: 46, damage: 7,  range: 140, color: '#1a1a2a', size: 12, xp: 6,  habitat: 'crystal' },
  citrine_fly:        { hp: 13, speed: 60, damage: 4,  range: 160, color: '#e0c040', size: 8,  xp: 3,  habitat: 'crystal' },
  lapis_worm:         { hp: 26, speed: 25, damage: 8,  range: 95,  color: '#2050a0', size: 14, xp: 8,  habitat: 'crystal' },
  moonstone_nymph:    { hp: 18, speed: 48, damage: 6,  range: 142, color: '#c0c8d8', size: 11, xp: 5,  habitat: 'crystal' },
  zircon_mantis:      { hp: 28, speed: 36, damage: 9,  range: 122, color: '#5090b0', size: 15, xp: 9,  habitat: 'crystal' },
  facet_guardian:     { hp: 38, speed: 30, damage: 12, range: 115, color: '#3a5a8a', size: 18, xp: 14, habitat: 'crystal' },

  // ===== SHADOW (20 enemies) =====
  shadow_beetle:      { hp: 30, speed: 40, damage: 10, range: 130, color: '#3a2a4a', size: 12, xp: 10, habitat: 'shadow' },
  shadow_wasp:        { hp: 20, speed: 60, damage: 8,  range: 160, color: '#5a3a6a', size: 10, xp: 8,  habitat: 'shadow' },
  dusk_crawler:       { hp: 28, speed: 36, damage: 9,  range: 120, color: '#2a1a3a', size: 14, xp: 9,  habitat: 'shadow' },
  phantom_moth:       { hp: 18, speed: 55, damage: 7,  range: 155, color: '#6a4a8a', size: 10, xp: 6,  habitat: 'shadow' },
  void_ant:           { hp: 22, speed: 42, damage: 8,  range: 135, color: '#1a1a2a', size: 12, xp: 7,  habitat: 'shadow' },
  nether_spider:      { hp: 32, speed: 34, damage: 10, range: 120, color: '#3a1a5a', size: 15, xp: 10, habitat: 'shadow' },
  eclipse_beetle:     { hp: 35, speed: 30, damage: 11, range: 110, color: '#1a0a2a', size: 16, xp: 12, habitat: 'shadow' },
  wraith_fly:         { hp: 16, speed: 60, damage: 6,  range: 165, color: '#7a6a9a', size: 9,  xp: 5,  habitat: 'shadow' },
  umbral_tick:        { hp: 24, speed: 38, damage: 8,  range: 125, color: '#4a3060', size: 13, xp: 8,  habitat: 'shadow' },
  shade_scorpion:     { hp: 30, speed: 32, damage: 10, range: 115, color: '#2a1a40', size: 15, xp: 10, habitat: 'shadow' },
  twilight_mite:      { hp: 15, speed: 50, damage: 6,  range: 145, color: '#5a4070', size: 10, xp: 5,  habitat: 'shadow' },
  dark_mantis:        { hp: 34, speed: 36, damage: 11, range: 125, color: '#2a2040', size: 16, xp: 12, habitat: 'shadow' },
  gloom_grub:         { hp: 20, speed: 28, damage: 7,  range: 100, color: '#3a3050', size: 12, xp: 6,  habitat: 'shadow' },
  murk_centipede:     { hp: 36, speed: 32, damage: 12, range: 115, color: '#2a1a30', size: 17, xp: 13, habitat: 'shadow' },
  penumbra_drone:     { hp: 22, speed: 46, damage: 8,  range: 140, color: '#5a3a7a', size: 12, xp: 7,  habitat: 'shadow' },
  nightshade_wasp:    { hp: 19, speed: 56, damage: 7,  range: 155, color: '#4a2a5a', size: 10, xp: 6,  habitat: 'shadow' },
  stygian_worm:       { hp: 38, speed: 22, damage: 13, range: 90,  color: '#1a0a1a', size: 18, xp: 15, habitat: 'shadow' },
  dread_weevil:       { hp: 26, speed: 40, damage: 9,  range: 130, color: '#3a2050', size: 14, xp: 8,  habitat: 'shadow' },
  cimmerian_crab:     { hp: 30, speed: 26, damage: 10, range: 100, color: '#1a1030', size: 15, xp: 10, habitat: 'shadow' },
  erebus_hornet:      { hp: 25, speed: 52, damage: 9,  range: 155, color: '#4a3a6a', size: 12, xp: 8,  habitat: 'shadow' },

  // ===== GREATTREE (22 enemies) =====
  mini_boss_shade:    { hp: 50, speed: 30, damage: 12, range: 140, color: '#2a1a3a', size: 18, xp: 25, habitat: 'greattree' },
  hollow_beetle:      { hp: 35, speed: 38, damage: 10, range: 130, color: '#5a3a1a', size: 14, xp: 10, habitat: 'greattree' },
  bark_wraith:        { hp: 32, speed: 42, damage: 11, range: 135, color: '#4a2a10', size: 13, xp: 10, habitat: 'greattree' },
  sap_horror:         { hp: 40, speed: 28, damage: 12, range: 110, color: '#8a6a20', size: 16, xp: 13, habitat: 'greattree' },
  trunk_centipede:    { hp: 38, speed: 34, damage: 11, range: 120, color: '#6a4a20', size: 17, xp: 12, habitat: 'greattree' },
  splinter_wasp:      { hp: 25, speed: 55, damage: 9,  range: 155, color: '#7a5a30', size: 11, xp: 8,  habitat: 'greattree' },
  heartwood_spider:   { hp: 36, speed: 36, damage: 11, range: 125, color: '#5a2a1a', size: 15, xp: 11, habitat: 'greattree' },
  knot_scorpion:      { hp: 42, speed: 26, damage: 13, range: 105, color: '#4a3a1a', size: 18, xp: 14, habitat: 'greattree' },
  ring_worm:          { hp: 30, speed: 30, damage: 10, range: 110, color: '#6a5a30', size: 14, xp: 10, habitat: 'greattree' },
  amber_drone:        { hp: 28, speed: 48, damage: 9,  range: 145, color: '#c0a040', size: 12, xp: 9,  habitat: 'greattree' },
  pith_beetle:        { hp: 34, speed: 32, damage: 10, range: 115, color: '#8a7040', size: 15, xp: 11, habitat: 'greattree' },
  cambium_mite:       { hp: 22, speed: 50, damage: 8,  range: 150, color: '#90a060', size: 10, xp: 7,  habitat: 'greattree' },
  resin_grub:         { hp: 26, speed: 25, damage: 9,  range: 95,  color: '#d0a060', size: 13, xp: 8,  habitat: 'greattree' },
  lignin_ant:         { hp: 25, speed: 44, damage: 8,  range: 135, color: '#5a4a20', size: 11, xp: 8,  habitat: 'greattree' },
  tannin_fly:         { hp: 20, speed: 56, damage: 7,  range: 158, color: '#a07a40', size: 10, xp: 6,  habitat: 'greattree' },
  phloem_tick:        { hp: 30, speed: 36, damage: 10, range: 120, color: '#7a5a2a', size: 14, xp: 10, habitat: 'greattree' },
  xylem_wasp:         { hp: 24, speed: 52, damage: 8,  range: 150, color: '#5a7a30', size: 11, xp: 7,  habitat: 'greattree' },
  crown_rot_moth:     { hp: 28, speed: 45, damage: 9,  range: 140, color: '#4a3020', size: 13, xp: 9,  habitat: 'greattree' },
  great_bark_mantis:  { hp: 45, speed: 32, damage: 13, range: 120, color: '#3a2010', size: 19, xp: 16, habitat: 'greattree' },
  hollow_worm:        { hp: 36, speed: 28, damage: 11, range: 105, color: '#2a1a0a', size: 16, xp: 12, habitat: 'greattree' },
  canker_spider:      { hp: 32, speed: 40, damage: 10, range: 130, color: '#6a3a10', size: 14, xp: 10, habitat: 'greattree' },
  blight_centipede:   { hp: 40, speed: 34, damage: 12, range: 125, color: '#3a3a1a', size: 18, xp: 14, habitat: 'greattree' },

  // ===== ANY (16 enemies — appear in multiple biomes) =====
  common_mite:        { hp: 10, speed: 42, damage: 3,  range: 120, color: '#8a8a7a', size: 8,  xp: 3,  habitat: 'any' },
  wandering_beetle:   { hp: 18, speed: 38, damage: 5,  range: 125, color: '#6a6a50', size: 11, xp: 5,  habitat: 'any' },
  nomad_fly:          { hp: 12, speed: 55, damage: 4,  range: 150, color: '#9a9a80', size: 9,  xp: 4,  habitat: 'any' },
  pilgrim_ant:        { hp: 16, speed: 44, damage: 5,  range: 135, color: '#7a5a3a', size: 10, xp: 5,  habitat: 'any' },
  rover_spider:       { hp: 22, speed: 36, damage: 7,  range: 120, color: '#5a4a3a', size: 13, xp: 7,  habitat: 'any' },
  drifter_moth:       { hp: 13, speed: 50, damage: 4,  range: 145, color: '#a0a090', size: 10, xp: 4,  habitat: 'any' },
  vagrant_scorpion:   { hp: 28, speed: 30, damage: 8,  range: 110, color: '#6a5040', size: 15, xp: 8,  habitat: 'any' },
  migrant_centipede:  { hp: 24, speed: 32, damage: 7,  range: 115, color: '#8a6050', size: 14, xp: 7,  habitat: 'any' },
  roaming_tick:       { hp: 15, speed: 46, damage: 5,  range: 138, color: '#7a7a6a', size: 10, xp: 4,  habitat: 'any' },
  stray_hornet:       { hp: 17, speed: 54, damage: 6,  range: 155, color: '#c0b040', size: 10, xp: 5,  habitat: 'any' },
  gypsy_beetle:       { hp: 20, speed: 40, damage: 6,  range: 128, color: '#6a5a40', size: 12, xp: 6,  habitat: 'any' },
  transient_bug:      { hp: 14, speed: 48, damage: 5,  range: 140, color: '#8a8060', size: 10, xp: 4,  habitat: 'any' },
  ranger_wasp:        { hp: 19, speed: 52, damage: 6,  range: 150, color: '#b0a050', size: 11, xp: 6,  habitat: 'any' },
  frontier_grub:      { hp: 16, speed: 28, damage: 5,  range: 95,  color: '#a09070', size: 11, xp: 4,  habitat: 'any' },
  world_weaver:       { hp: 25, speed: 34, damage: 7,  range: 118, color: '#5a5a4a', size: 13, xp: 7,  habitat: 'any' },
  eternal_mite:       { hp: 20, speed: 42, damage: 6,  range: 130, color: '#7a7060', size: 11, xp: 6,  habitat: 'any' },
};

const BOSS_TYPES = {
  thornclaw:    { hp: 80,  speed: 40, damage: 12, color: '#6a4a10', size: 24, pattern: 'charge' },
  stoneshell:   { hp: 100, speed: 25, damage: 15, color: '#7a7a6a', size: 28, pattern: 'charge' },
  tidejaw:      { hp: 80,  speed: 50, damage: 10, color: '#2a5a8a', size: 24, pattern: 'circle' },
  sporeblight:  { hp: 70,  speed: 45, damage: 12, color: '#6a2a5a', size: 22, pattern: 'teleport' },
  prismfang:    { hp: 90,  speed: 35, damage: 14, color: '#4aaaca', size: 26, pattern: 'charge' },
  duskwing:     { hp: 75,  speed: 55, damage: 11, color: '#4a2a6a', size: 22, pattern: 'teleport' },
  hollow_king:  { hp: 200, speed: 30, damage: 18, color: '#1a0a2a', size: 36, pattern: 'multi' },
};

// ============================================================
// GAME STATE
// ============================================================
const G = {
  state: 'playing', // playing, dialogue, map, gameover, victory, inventory, shop
  area: null,
  areaId: null,
  player: null,
  camera: { x: 0, y: 0 },
  entities: [],  // active NPCs
  enemies: [],   // active enemies
  boss: null,
  projectiles: [],
  particles: [],
  coins: 0,
  coinPickups: [],  // { x, y, value, life }
  orbs: [],      // collected orb village IDs
  orbsPlaced: false,
  bossesDefeated: [],
  puzzleStates: {},
  questState: 'explore',
  dialogueState: null,
  mapOpen: false,
  inventoryOpen: false,
  shopOpen: false,
  shopItems: [],
  shopCursor: 0,
  invCursor: 0,
  flashTimer: 0,
  shakeTimer: 0,
  deathTimer: 0,
  victoryTimer: 0,
  eishkaReturnDone: false,
  transitionCooldown: 0,
  notifications: [],
  sideQuests: [],
  secretWalls: [],  // { x, y, coins, broken }
  inventory: [],    // equipped items by id
  equipped: null,   // currently equipped item id
  time: 0,
};

// ============================================================
// PLAYER
// ============================================================
// ============================================================
// ITEMS & SHOP DATA
// ============================================================
const ITEMS = {
  sharp_mandibles:  { name: 'Sharp Mandibles',   cost: 30,  desc: '+3 attack damage',           stat: 'damage', bonus: 3,  color: '#cca040' },
  swift_wings:      { name: 'Swift Wings',        cost: 40,  desc: '+25% movement speed',        stat: 'speed',  bonus: 30, color: '#60c0e0' },
  tough_shell:      { name: 'Tough Shell',        cost: 50,  desc: '+20 max HP',                 stat: 'maxHp',  bonus: 20, color: '#8a8a6a' },
  venom_stinger:    { name: 'Venom Stinger',      cost: 60,  desc: '+5 attack damage',           stat: 'damage', bonus: 5,  color: '#40c040' },
  wind_charm:       { name: 'Wind Charm',         cost: 70,  desc: '+40% movement speed',        stat: 'speed',  bonus: 48, color: '#a0e0ff' },
  iron_carapace:    { name: 'Iron Carapace',      cost: 80,  desc: '+40 max HP',                 stat: 'maxHp',  bonus: 40, color: '#6a7a8a' },
  fury_fang:        { name: 'Fury Fang',          cost: 100, desc: '+8 damage, charged attack',  stat: 'damage', bonus: 8,  color: '#e04040', charged: true },
  ancient_bark:     { name: 'Ancient Bark Armor', cost: 120, desc: '+60 max HP',                 stat: 'maxHp',  bonus: 60, color: '#5a4a30' },
  shadow_cloak:     { name: 'Shadow Cloak',       cost: 90,  desc: '+50% speed, +3 damage',      stat: 'multi',  speed: 60, damage: 3, color: '#3a2a5a' },
  orb_amplifier:    { name: 'Orb Amplifier',      cost: 150, desc: '+12 damage (best weapon)',   stat: 'damage', bonus: 12, color: '#ffcc00', charged: true },
};

// Each village shop has different items
const SHOP_INVENTORIES = {
  treetop_village:  ['sharp_mandibles', 'swift_wings', 'tough_shell'],
  hill_village:     ['tough_shell', 'venom_stinger', 'sharp_mandibles'],
  underwater_village:['swift_wings', 'wind_charm', 'venom_stinger'],
  mushroom_village: ['venom_stinger', 'iron_carapace', 'fury_fang'],
  crystal_village:  ['fury_fang', 'wind_charm', 'ancient_bark'],
  shadow_village:   ['shadow_cloak', 'ancient_bark', 'orb_amplifier'],
};

function getPlayerDamage() {
  let dmg = 10;
  for (const id of G.inventory) {
    const item = ITEMS[id];
    if (item.stat === 'damage') dmg += item.bonus;
    if (item.stat === 'multi' && item.damage) dmg += item.damage;
  }
  return dmg;
}

function getPlayerSpeed() {
  let spd = 120;
  for (const id of G.inventory) {
    const item = ITEMS[id];
    if (item.stat === 'speed') spd += item.bonus;
    if (item.stat === 'multi' && item.speed) spd += item.speed;
  }
  return spd;
}

function getPlayerMaxHp() {
  let hp = 50;
  for (const id of G.inventory) {
    const item = ITEMS[id];
    if (item.stat === 'maxHp') hp += item.bonus;
  }
  return hp;
}

function hasChargedAttack() {
  return G.inventory.some(id => ITEMS[id]?.charged);
}

function createPlayer(x, y) {
  return {
    x: x * TILE + TILE / 2, y: y * TILE + TILE / 2,
    w: 20, h: 20,
    speed: 120,
    hp: 50, maxHp: 50,
    facing: 'down',
    attacking: false, attackTimer: 0, attackCooldown: 0,
    charging: false, chargeTimer: 0,
    invincible: 0,
    animTimer: 0,
    walkFrame: 0,
  };
}

function updatePlayer(p, dt) {
  if (G.state !== 'playing') return;

  // Dynamic stats from equipped items
  p.maxHp = getPlayerMaxHp();
  p.speed = getPlayerSpeed();

  p.animTimer += dt;
  if (p.invincible > 0) p.invincible -= dt;
  if (p.attackCooldown > 0) p.attackCooldown -= dt;
  if (p.attackTimer > 0) {
    p.attackTimer -= dt;
    if (p.attackTimer <= 0) p.attacking = false;
  }

  // Movement
  let dx = 0, dy = 0;
  if (keys['ArrowUp'] || keys['w'] || keys['W']) { dy = -1; p.facing = 'up'; }
  if (keys['ArrowDown']) { dy = 1; p.facing = 'down'; }
  if (keys['ArrowLeft'] || keys['a'] || keys['A']) { dx = -1; p.facing = 'left'; }
  if (keys['ArrowRight'] || keys['d'] || keys['D']) { dx = 1; p.facing = 'right'; }

  if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }
  if (dx !== 0 || dy !== 0) {
    p.walkFrame += dt * 8;
  }

  const nx = p.x + dx * p.speed * dt;
  const ny = p.y + dy * p.speed * dt;

  if (isWalkable(nx, p.y)) p.x = nx;
  if (isWalkable(p.x, ny)) p.y = ny;

  // Attack — tap Space for normal, hold Space for charged attack (if unlocked)
  if (keys[' ']) {
    if (hasChargedAttack() && !p.attacking && p.attackCooldown <= 0) {
      p.charging = true;
      p.chargeTimer += dt;
    }
  }
  if (!keys[' '] && p.charging) {
    p.charging = false;
    if (p.chargeTimer >= 0.6) {
      p.attacking = true;
      p.attackTimer = 0.3;
      p.attackCooldown = 0.5;
      doAttack(p, true);
    } else {
      p.attacking = true;
      p.attackTimer = 0.2;
      p.attackCooldown = 0.35;
      doAttack(p, false);
    }
    p.chargeTimer = 0;
  }
  if (consumePress(' ')) {
    if (!p.charging && p.attackCooldown <= 0 && !hasChargedAttack()) {
      p.attacking = true;
      p.attackTimer = 0.2;
      p.attackCooldown = 0.35;
      doAttack(p, false);
    }
  }

  // Interact
  if (consumePress('e') || consumePress('E')) {
    tryInteract(p);
  }

  // Map
  if (consumePress('q') || consumePress('Q')) {
    G.mapOpen = !G.mapOpen;
    G.state = G.mapOpen ? 'map' : 'playing';
  }

  // Inventory
  if (consumePress('r') || consumePress('R')) {
    G.inventoryOpen = true;
    G.invCursor = 0;
    G.state = 'inventory';
  }

  // Pick up coins
  for (let i = G.coinPickups.length - 1; i >= 0; i--) {
    const c = G.coinPickups[i];
    c.life -= dt;
    // Float toward player if close
    const cd = Math.hypot(c.x - p.x, c.y - p.y);
    if (cd < 60) {
      const angle = Math.atan2(p.y - c.y, p.x - c.x);
      c.x += Math.cos(angle) * 200 * dt;
      c.y += Math.sin(angle) * 200 * dt;
    }
    if (cd < 15) {
      G.coins += c.value;
      G.coinPickups.splice(i, 1);
    } else if (c.life <= 0) {
      G.coinPickups.splice(i, 1);
    }
  }

  // Check transitions
  if (G.transitionCooldown <= 0) checkTransitions(p);
  else G.transitionCooldown -= dt;
}

// ============================================================
// COLLISION
// ============================================================
function getTile(px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (!G.area || !G.area.tiles[ty]) return 1;
  return G.area.tiles[ty][tx] ?? 1;
}

function isWalkable(px, py) {
  const half = 8;
  return getTile(px - half, py - half) !== 1 && getTile(px + half, py - half) !== 1 &&
         getTile(px - half, py + half) !== 1 && getTile(px + half, py + half) !== 1 &&
         getTile(px, py) !== 2;
}

// ============================================================
// AREA LOADING
// ============================================================
function loadArea(areaId, px, py) {
  const def = AREAS[areaId];
  if (!def) return;

  generateTiles(def);
  G.area = def;
  G.areaId = areaId;
  G.entities = [];
  G.enemies = [];
  G.boss = null;
  G.projectiles = [];

  // Restore puzzle state
  if (G.puzzleStates[areaId]) {
    const ps = G.puzzleStates[areaId];
    if (ps.bossDoorOpen && def.bossDoor) {
      def.bossDoor.open = true;
      def.tiles[def.bossDoor.y][def.bossDoor.x] = 3;
    }
  }

  // Check if boss already defeated (for arenas)
  if (def.bossSpawn && G.bossesDefeated.includes(areaId)) {
    if (def.bossDoor) {
      def.bossDoor.open = true;
      def.tiles[def.bossDoor.y][def.bossDoor.x] = 3;
    }
  }

  // Spawn NPCs
  for (const npcDef of def.npcs) {
    G.entities.push({
      type: 'npc', x: npcDef.x * TILE + TILE / 2, y: npcDef.y * TILE + TILE / 2,
      name: npcDef.name, sprite: npcDef.sprite || 'beetle', dialogue: npcDef.dialogue,
      questGive: npcDef.questGive, isShop: npcDef.isShop || false, shopId: npcDef.shopId,
      dialogueIndex: 0,
    });
  }

  // Spawn enemies (only if not already cleared in some contexts)
  for (const eDef of def.enemies) {
    const et = ENEMY_TYPES[eDef.type] || ENEMY_TYPES.wasp;
    G.enemies.push({
      type: eDef.type, x: eDef.x * TILE + TILE / 2, y: eDef.y * TILE + TILE / 2,
      hp: eDef.hp || et.hp, maxHp: eDef.hp || et.hp, speed: et.speed, damage: et.damage,
      range: et.range, color: et.color, size: et.size,
      name: eDef.name || eDef.type, flashTimer: 0,
      aiTimer: 0, aiState: 'idle', startX: eDef.x * TILE + TILE / 2, startY: eDef.y * TILE + TILE / 2,
    });
  }

  // Spawn boss
  if (def.bossSpawn && !G.bossesDefeated.includes(areaId)) {
    const bt = BOSS_TYPES[def.bossSpawn.type] || BOSS_TYPES.thornclaw;
    G.boss = {
      type: def.bossSpawn.type, x: def.bossSpawn.x * TILE + TILE / 2, y: def.bossSpawn.y * TILE + TILE / 2,
      hp: def.bossSpawn.hp || bt.hp, maxHp: def.bossSpawn.hp || bt.hp,
      speed: bt.speed, damage: bt.damage, color: bt.color, size: bt.size,
      pattern: bt.pattern, name: def.bossSpawn.name, isFinal: def.bossSpawn.isFinal || false,
      flashTimer: 0, phaseTimer: 0, phase: 'idle', attackCooldown: 1,
      startX: def.bossSpawn.x * TILE + TILE / 2, startY: def.bossSpawn.y * TILE + TILE / 2,
    };
  }

  // Shopkeepers are now inside shop interior areas

  // Place secret walls (breakable walls that drop coins)
  G.secretWalls = [];
  G.coinPickups = [];
  if (def.w > 20) {
    const numSecrets = randInt(2, 5);
    for (let i = 0; i < numSecrets; i++) {
      const sx = randInt(3, def.w - 3);
      const sy = randInt(3, def.h - 3);
      if (def.tiles[sy] && def.tiles[sy][sx] === 1) {
        // Check if adjacent to walkable tile so player can reach it
        const adj = [[0,1],[0,-1],[1,0],[-1,0]];
        const reachable = adj.some(([dx,dy]) => def.tiles[sy+dy]?.[sx+dx] === 0 || def.tiles[sy+dy]?.[sx+dx] === 3);
        if (reachable) {
          G.secretWalls.push({ x: sx, y: sy, coins: randInt(5, 15), broken: false });
        }
      }
    }
  }

  // Player position
  if (!G.player) G.player = createPlayer(px, py);
  else { G.player.x = px * TILE + TILE / 2; G.player.y = py * TILE + TILE / 2; }
  G.transitionCooldown = 0.5;

  // Generate 3D environment decorations
  generateDecorations();
}

// ============================================================
// TRANSITIONS
// ============================================================
const VILLAGE_IDS = ['treetop_village','hill_village','underwater_village','mushroom_village','crystal_village','shadow_village'];

function checkTransitions(p) {
  const ptx = Math.floor(p.x / TILE), pty = Math.floor(p.y / TILE);
  for (const tr of G.area.transitions) {
    if (ptx === tr.x && pty === tr.y) {
      if (tr.requireBossDoor) {
        if (G.area.bossDoor && !G.area.bossDoor.open) return;
      }
      if (tr.target === 'great_tree_entrance' && G.orbs.length < 6) return;
      // Block villages until player has met Eishka
      if (VILLAGE_IDS.includes(tr.target) && G.questState === 'explore') {
        addNotification('The path is blocked. Seek Eishka first.');
        return;
      }
      loadArea(tr.target, tr.tx, tr.ty);
      return;
    }
  }
}

// ============================================================
// INTERACTION
// ============================================================
function tryInteract(p) {
  const range = TILE * 1.5;

  // Check NPCs (shops first)
  for (const npc of G.entities) {
    if (npc.type === 'npc' && dist(p, npc) < range) {
      if (npc.isShop) {
        openShop(npc.shopId);
        return;
      }
      startDialogue(npc);
      return;
    }
  }

  // Check puzzle switches
  if (G.area.puzzleSwitches) {
    for (const sw of G.area.puzzleSwitches) {
      const sx = sw.x * TILE + TILE / 2, sy = sw.y * TILE + TILE / 2;
      if (Math.hypot(p.x - sx, p.y - sy) < range) {
        activateSwitch(sw);
        return;
      }
    }
  }

  // Check orb pedestal
  if (G.area.orbPedestal) {
    const orb = G.area.orbPedestal;
    const ox = orb.x * TILE + TILE / 2, oy = orb.y * TILE + TILE / 2;
    if (Math.hypot(p.x - ox, p.y - oy) < range) {
      if (orb.villageId === 'victory') {
        // Final victory pedestal
        G.state = 'victory';
        G.victoryTimer = 0;
        return;
      }
      if (!G.orbs.includes(orb.villageId)) {
        G.orbs.push(orb.villageId);
        addNotification(`Orb of Power collected! (${G.orbs.length}/6)`);
        if (G.orbs.length === 6) {
          G.questState = 'return_eishka';
          addNotification('All orbs collected! Return to Eishka!');
        }
      }
      return;
    }
  }

  // Check orb slots at great tree entrance
  if (G.area.orbSlots && G.orbs.length === 6 && !G.orbsPlaced) {
    const os = G.area.orbSlots;
    const osx = os.x * TILE + TILE / 2, osy = os.y * TILE + TILE / 2;
    if (Math.hypot(p.x - osx - TILE * 3, p.y - osy) < range * 2) {
      G.orbsPlaced = true;
      if (G.area.bossDoor) {
        G.area.bossDoor.open = true;
        G.area.tiles[G.area.bossDoor.y][G.area.bossDoor.x] = 3;
      }
      addNotification('The orbs glow! The great door opens!');
      G.questState = 'climb_tree';
      return;
    }
  }
}

// ============================================================
// PUZZLE SYSTEM
// ============================================================
function activateSwitch(sw) {
  const areaId = G.areaId;
  if (!G.puzzleStates[areaId]) G.puzzleStates[areaId] = { nextOrder: 1, solved: false };
  const ps = G.puzzleStates[areaId];
  if (ps.solved) { addNotification('Puzzle already solved!'); return; }

  if (sw.order === ps.nextOrder) {
    sw.active = true;
    ps.nextOrder++;
    addNotification(`Switch ${sw.order}/3 activated!`);

    if (ps.nextOrder > 3) {
      ps.solved = true;
      ps.bossDoorOpen = true;
      if (G.area.bossDoor) {
        G.area.bossDoor.open = true;
        G.area.tiles[G.area.bossDoor.y][G.area.bossDoor.x] = 3;
      }
      addNotification('Puzzle solved! The arena door opens!');
    }
  } else {
    // Wrong order — reset
    for (const s of G.area.puzzleSwitches) s.active = false;
    ps.nextOrder = 1;
    addNotification('Wrong order! Switches reset.');
  }
}

// ============================================================
// DIALOGUE
// ============================================================
function startDialogue(npc) {
  let lines;
  // Eishka has dynamic dialogue
  if (npc.questGive === 'collect_orbs') {
    if (G.questState === 'explore' || G.questState === 'find_eishka') {
      lines = npc.dialogue[0];
      G.questState = 'collect_orbs';
    } else if (G.questState === 'return_eishka' && !G.eishkaReturnDone) {
      lines = ['You have all six Orbs! Magnificent!', 'I can feel them pulling toward the Great Tree to the north.', 'Go to the Forest Crossroads and head north.', 'Place the orbs at the base of the Great Tree.', 'The darkness lurks within. You must ascend and destroy it.', 'Press Q to check your map. The objective is marked.', 'Be brave, little one. The world depends on you.'];
      G.eishkaReturnDone = true;
      G.questState = 'enter_tree';
    } else {
      let text = npc.dialogue[1] ? [...npc.dialogue[1]] : ['Keep going!'];
      text[0] = text[0].replace('{orbs}', G.orbs.length);
      lines = text;
    }
  } else {
    lines = npc.dialogue[npc.dialogueIndex] || npc.dialogue[0];
  }

  G.dialogueState = { lines, lineIndex: 0, charIndex: 0, timer: 0, name: npc.name, done: false };
  G.state = 'dialogue';
}

function updateDialogue(dt) {
  if (!G.dialogueState) return;
  const d = G.dialogueState;
  const currentLine = d.lines[d.lineIndex];
  if (d.charIndex < currentLine.length) {
    d.timer += dt;
    if (d.timer > 0.02) { d.charIndex++; d.timer = 0; }
  }
  if (consumePress('e') || consumePress('E') || consumePress(' ')) {
    if (d.charIndex < currentLine.length) {
      d.charIndex = currentLine.length;
    } else {
      d.lineIndex++;
      d.charIndex = 0;
      if (d.lineIndex >= d.lines.length) {
        G.dialogueState = null;
        G.state = 'playing';
      }
    }
  }
}

// ============================================================
// COMBAT
// ============================================================
function doAttack(p, charged) {
  const range = charged ? TILE * 1.8 : TILE * 1.2;
  let hx = p.x, hy = p.y;
  if (p.facing === 'up') hy -= range;
  if (p.facing === 'down') hy += range;
  if (p.facing === 'left') hx -= range;
  if (p.facing === 'right') hx += range;

  const baseDmg = getPlayerDamage();
  const attackDamage = charged ? Math.floor(baseDmg * 1.8) : baseDmg;
  const hitRadius = charged ? 25 : 15;
  spawnParticle(hx, hy, charged ? '#ffdd44' : '#fff', charged ? 12 : 5);

  // Hit enemies
  for (const e of G.enemies) {
    if (Math.hypot(e.x - hx, e.y - hy) < e.size + hitRadius) {
      e.hp -= attackDamage;
      e.flashTimer = 0.15;
      spawnParticle(e.x, e.y, '#ff4444', 8);
      if (e.hp <= 0) {
        spawnParticle(e.x, e.y, e.color, 15);
        dropCoins(e.x, e.y, randInt(2, 6));
        G.enemies = G.enemies.filter(en => en !== e);
      }
    }
  }

  // Hit boss
  if (G.boss) {
    if (Math.hypot(G.boss.x - hx, G.boss.y - hy) < G.boss.size + hitRadius) {
      G.boss.hp -= attackDamage;
      G.boss.flashTimer = 0.15;
      G.shakeTimer = 0.1;
      spawnParticle(G.boss.x, G.boss.y, charged ? '#ffdd44' : '#ff4444', 10);
      if (G.boss.hp <= 0) {
        defeatBoss();
      }
    }
  }

  // Hit secret walls
  for (const sw of G.secretWalls) {
    if (!sw.broken && Math.hypot(sw.x * TILE + TILE / 2 - hx, sw.y * TILE + TILE / 2 - hy) < TILE) {
      sw.broken = true;
      G.area.tiles[sw.y][sw.x] = 0;
      dropCoins(sw.x * TILE + TILE / 2, sw.y * TILE + TILE / 2, sw.coins);
      spawnParticle(sw.x * TILE + TILE / 2, sw.y * TILE + TILE / 2, '#ffcc44', 12);
      addNotification('Secret found! Coins!');
    }
  }
}

function dropCoins(x, y, count) {
  for (let i = 0; i < count; i++) {
    G.coinPickups.push({
      x: x + rand(-20, 20), y: y + rand(-20, 20),
      value: 1, life: 8,
    });
  }
}

function defeatBoss() {
  spawnParticle(G.boss.x, G.boss.y, G.boss.color, 30);
  G.bossesDefeated.push(G.areaId);
  dropCoins(G.boss.x, G.boss.y, G.boss.isFinal ? 50 : 20);
  addNotification(`${G.boss.name} defeated!`);
  if (G.area.bossDoor) {
    G.area.bossDoor.open = true;
    G.area.tiles[G.area.bossDoor.y][G.area.bossDoor.x] = 3;
    G.puzzleStates[G.areaId] = G.puzzleStates[G.areaId] || {};
    G.puzzleStates[G.areaId].bossDoorOpen = true;
  }
  if (G.boss.isFinal) {
    G.questState = 'victory';
  }
  G.boss = null;
}

// ============================================================
// ENEMY AI
// ============================================================
function updateEnemies(dt) {
  for (const e of G.enemies) {
    if (e.flashTimer > 0) e.flashTimer -= dt;
    e.aiTimer += dt;
    const d = dist(e, G.player);

    if (d < e.range) {
      // Chase player
      const angle = Math.atan2(G.player.y - e.y, G.player.x - e.x);
      const nx = e.x + Math.cos(angle) * e.speed * dt;
      const ny = e.y + Math.sin(angle) * e.speed * dt;
      if (isWalkable(nx, ny)) { e.x = nx; e.y = ny; }

      // Damage player on contact
      if (d < e.size + 10 && G.player.invincible <= 0) {
        G.player.hp -= e.damage;
        G.player.invincible = 0.5;
        G.shakeTimer = 0.15;
        G.flashTimer = 0.1;
        spawnParticle(G.player.x, G.player.y, '#ff0000', 6);
        if (G.player.hp <= 0) { G.state = 'gameover'; G.deathTimer = 0; }
      }
    } else {
      // Wander near start
      if (e.aiTimer > 2) {
        e.aiTimer = 0;
        const wx = e.startX + rand(-50, 50), wy = e.startY + rand(-50, 50);
        const angle = Math.atan2(wy - e.y, wx - e.x);
        const nx = e.x + Math.cos(angle) * e.speed * dt * 10;
        const ny = e.y + Math.sin(angle) * e.speed * dt * 10;
        if (isWalkable(nx, ny)) { e.x = nx; e.y = ny; }
      }
    }
  }
}

// ============================================================
// BOSS AI
// ============================================================
function updateBoss(dt) {
  if (!G.boss) return;
  const b = G.boss;
  if (b.flashTimer > 0) b.flashTimer -= dt;
  b.phaseTimer += dt;
  b.attackCooldown -= dt;

  const d = dist(b, G.player);

  if (b.pattern === 'charge') {
    if (b.phase === 'idle' && d < 300) { b.phase = 'charge_windup'; b.phaseTimer = 0; }
    if (b.phase === 'charge_windup' && b.phaseTimer > 0.8) {
      b.phase = 'charging'; b.phaseTimer = 0;
      b.chargeAngle = Math.atan2(G.player.y - b.y, G.player.x - b.x);
    }
    if (b.phase === 'charging') {
      b.x += Math.cos(b.chargeAngle) * b.speed * 3 * dt;
      b.y += Math.sin(b.chargeAngle) * b.speed * 3 * dt;
      if (b.phaseTimer > 0.6) { b.phase = 'stunned'; b.phaseTimer = 0; }
    }
    if (b.phase === 'stunned' && b.phaseTimer > 1.5) { b.phase = 'idle'; b.phaseTimer = 0; }
  } else if (b.pattern === 'circle') {
    const angle = b.phaseTimer * 1.5;
    const cx = b.startX, cy = b.startY;
    b.x = cx + Math.cos(angle) * 80;
    b.y = cy + Math.sin(angle) * 80;
    if (b.attackCooldown <= 0 && d < 200) {
      b.attackCooldown = 1.5;
      shootProjectile(b.x, b.y, G.player.x, G.player.y, b.damage, b.color);
    }
  } else if (b.pattern === 'teleport') {
    if (b.phase === 'idle' && b.phaseTimer > 2) {
      b.phase = 'teleporting'; b.phaseTimer = 0;
      spawnParticle(b.x, b.y, b.color, 12);
    }
    if (b.phase === 'teleporting' && b.phaseTimer > 0.3) {
      b.x = G.player.x + rand(-100, 100);
      b.y = G.player.y + rand(-100, 100);
      b.phase = 'attack'; b.phaseTimer = 0;
      spawnParticle(b.x, b.y, b.color, 12);
    }
    if (b.phase === 'attack') {
      const angle = Math.atan2(G.player.y - b.y, G.player.x - b.x);
      b.x += Math.cos(angle) * b.speed * 2 * dt;
      b.y += Math.sin(angle) * b.speed * 2 * dt;
      if (b.phaseTimer > 1) { b.phase = 'idle'; b.phaseTimer = 0; }
    }
  } else if (b.pattern === 'multi') {
    // Final boss: combines patterns based on health
    const hpPct = b.hp / b.maxHp;
    if (hpPct > 0.6) {
      // Phase 1: charge
      if (b.phase === 'idle' && d < 300) { b.phase = 'charge_windup'; b.phaseTimer = 0; }
      if (b.phase === 'charge_windup' && b.phaseTimer > 0.6) {
        b.phase = 'charging'; b.phaseTimer = 0;
        b.chargeAngle = Math.atan2(G.player.y - b.y, G.player.x - b.x);
      }
      if (b.phase === 'charging') {
        b.x += Math.cos(b.chargeAngle) * b.speed * 3.5 * dt;
        b.y += Math.sin(b.chargeAngle) * b.speed * 3.5 * dt;
        if (b.phaseTimer > 0.5) { b.phase = 'idle'; b.phaseTimer = 0; }
      }
    } else if (hpPct > 0.3) {
      // Phase 2: teleport + projectiles
      if (b.phase !== 'teleporting' && b.phase !== 'attack' && b.phaseTimer > 1.5) {
        b.phase = 'teleporting'; b.phaseTimer = 0;
        spawnParticle(b.x, b.y, '#6a0a8a', 15);
      }
      if (b.phase === 'teleporting' && b.phaseTimer > 0.3) {
        b.x = G.player.x + rand(-120, 120);
        b.y = G.player.y + rand(-120, 120);
        b.phase = 'attack'; b.phaseTimer = 0;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * PI2;
          shootProjectile(b.x, b.y, b.x + Math.cos(a) * 200, b.y + Math.sin(a) * 200, b.damage, '#8a2aba');
        }
      }
      if (b.phase === 'attack' && b.phaseTimer > 1) { b.phase = 'idle'; b.phaseTimer = 0; }
    } else {
      // Phase 3: enraged — fast chase + projectiles
      const angle = Math.atan2(G.player.y - b.y, G.player.x - b.x);
      b.x += Math.cos(angle) * b.speed * 2 * dt;
      b.y += Math.sin(angle) * b.speed * 2 * dt;
      if (b.attackCooldown <= 0) {
        b.attackCooldown = 0.8;
        shootProjectile(b.x, b.y, G.player.x, G.player.y, b.damage, '#aa1a3a');
      }
    }
  }

  // Boss contact damage
  if (d < b.size + 10 && G.player.invincible <= 0) {
    G.player.hp -= b.damage;
    G.player.invincible = 0.6;
    G.shakeTimer = 0.2;
    G.flashTimer = 0.15;
    spawnParticle(G.player.x, G.player.y, '#ff0000', 8);
    if (G.player.hp <= 0) { G.state = 'gameover'; G.deathTimer = 0; }
  }
}

// ============================================================
// PROJECTILES
// ============================================================
function shootProjectile(x, y, tx, ty, damage, color) {
  const angle = Math.atan2(ty - y, tx - x);
  G.projectiles.push({ x, y, vx: Math.cos(angle) * 180, vy: Math.sin(angle) * 180, damage, color, life: 3 });
}

function updateProjectiles(dt) {
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const p = G.projectiles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0 || getTile(p.x, p.y) === 1) { G.projectiles.splice(i, 1); continue; }
    if (Math.hypot(p.x - G.player.x, p.y - G.player.y) < 12 && G.player.invincible <= 0) {
      G.player.hp -= p.damage;
      G.player.invincible = 0.5;
      G.shakeTimer = 0.1;
      spawnParticle(G.player.x, G.player.y, '#ff0000', 6);
      G.projectiles.splice(i, 1);
      if (G.player.hp <= 0) { G.state = 'gameover'; G.deathTimer = 0; }
    }
  }
}

// ============================================================
// PARTICLES
// ============================================================
function spawnParticle(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    G.particles.push({
      x, y, vx: rand(-80, 80), vy: rand(-80, 80), color, life: rand(0.3, 0.8), maxLife: 0.8, size: rand(2, 5),
    });
  }
}

function updateParticles(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0) G.particles.splice(i, 1);
  }
}

// ============================================================
// NOTIFICATIONS
// ============================================================
function addNotification(text) {
  G.notifications.push({ text, timer: 3 });
}

function updateNotifications(dt) {
  for (let i = G.notifications.length - 1; i >= 0; i--) {
    G.notifications[i].timer -= dt;
    if (G.notifications[i].timer <= 0) G.notifications.splice(i, 1);
  }
}

// ============================================================
// CAMERA
// ============================================================
function updateCamera() {
  if (!G.player || !G.area) return;
  const targetX = G.player.x - canvas.width / 2;
  const targetY = G.player.y - canvas.height / 2;
  G.camera.x = lerp(G.camera.x, targetX, 0.1);
  G.camera.y = lerp(G.camera.y, targetY, 0.1);
  G.camera.x = clamp(G.camera.x, 0, G.area.w * TILE - canvas.width);
  G.camera.y = clamp(G.camera.y, 0, G.area.h * TILE - canvas.height);
}

// ============================================================
// ENVIRONMENT DECORATIONS (3D trees, rocks, bushes)
// ============================================================
// ============================================================
// ENHANCED ENVIRONMENT DECORATIONS — 3D MASTERPIECE SYSTEM
// ============================================================
let envDecorations = [];

function generateDecorations() {
  envDecorations = [];
  if (!G.area) return;
  const a = G.area;
  const th = a.theme;
  for (let y = 2; y < a.h - 2; y++) {
    for (let x = 2; x < a.w - 2; x++) {
      const tile = a.tiles[y]?.[x];
      if (tile !== 0 && tile !== 5) continue;
      const n = hash(x * 31, y * 37);
      const n2 = hash(x * 47, y * 53);
      // Adjacent wall check - skip spots right next to walls for large decos
      if (a.tiles[y - 1]?.[x] === 1 || a.tiles[y + 1]?.[x] === 1) continue;

      // Primary decoration — high density (12-15%)
      const chance = (th === 'forest' || th === 'treetop' || th === 'hill') ? 0.14 :
                     (th === 'mushroom') ? 0.12 : (th === 'crystal') ? 0.10 :
                     (th === 'underwater') ? 0.11 : (th === 'shadow') ? 0.09 : 0.10;
      if ((n & 0xff) / 255 > chance) continue;

      // Pick decoration kind with theme-aware weighting
      let kind;
      const roll = (n >> 8) & 0xff;
      if (th === 'mushroom') {
        kind = roll < 80 ? 'mushroom_tree' : roll < 120 ? 'bush' : roll < 160 ? 'flower_cluster' :
               roll < 190 ? 'moss_boulder' : roll < 220 ? 'fallen_log' : 'lantern_post';
      } else if (th === 'crystal') {
        kind = roll < 90 ? 'crystal_spire' : roll < 130 ? 'rock' : roll < 160 ? 'moss_boulder' :
               roll < 190 ? 'statue' : roll < 220 ? 'flower_cluster' : 'lantern_post';
      } else if (th === 'underwater') {
        kind = roll < 100 ? 'coral' : roll < 150 ? 'rock' : roll < 190 ? 'flower_cluster' :
               roll < 220 ? 'moss_boulder' : 'barrel_stack';
      } else if (th === 'shadow') {
        kind = roll < 80 ? 'dead_tree' : roll < 120 ? 'rock' : roll < 150 ? 'moss_boulder' :
               roll < 180 ? 'fallen_log' : roll < 210 ? 'campfire' : roll < 230 ? 'statue' : 'lantern_post';
      } else if (th === 'underground') {
        kind = roll < 70 ? 'rock' : roll < 110 ? 'moss_boulder' : roll < 150 ? 'mushroom_tree' :
               roll < 180 ? 'campfire' : roll < 210 ? 'barrel_stack' : roll < 235 ? 'fallen_log' : 'lantern_post';
      } else {
        // forest, treetop, hill, greattree
        kind = roll < 55 ? 'tree' : roll < 90 ? 'bush' : roll < 115 ? 'rock' :
               roll < 140 ? 'flower_cluster' : roll < 160 ? 'fallen_log' :
               roll < 175 ? 'tree_stump' : roll < 188 ? 'moss_boulder' :
               roll < 200 ? 'campfire' : roll < 212 ? 'bench' :
               roll < 222 ? 'lantern_post' : roll < 232 ? 'barrel_stack' :
               roll < 240 ? 'signpost' : roll < 248 ? 'well' : 'statue';
      }

      envDecorations.push({
        x: x * TILE + TILE / 2 + ((n >> 12) % 10 - 5),
        y: y * TILE + TILE / 2 + ((n >> 16) % 8 - 4),
        kind, seed: n,
        height: 20 + (n % 25),
        size: 8 + (n % 12),
        variant: n2 % 4,
        age: (n2 >> 4) % 3,
        leafDensity: 3 + (n2 >> 8) % 5,
      });
    }
  }
}

function renderDecoration(d) {
  const sx = d.x - G.camera.x, sy = d.y - G.camera.y;
  if (sx < -80 || sx > canvas.width + 80 || sy < -120 || sy > canvas.height + 80) return;
  const th = G.area?.theme || 'forest';
  const sway = Math.sin(G.time * 1.2 + d.seed * 0.1) * 2;
  const sway2 = Math.sin(G.time * 0.8 + d.seed * 0.07) * 1.5;

  // ==================== TREE ====================
  if (d.kind === 'tree') {
    const tH = d.height * 1.2;
    const cr = d.size * 1.1;
    const trunkW = 3 + (d.seed % 2);

    // Dappled light on ground beneath
    for (let dl = 0; dl < 4; dl++) {
      const dlx = sx + (hash(d.seed + dl * 7, dl * 13) % 20) - 10;
      const dly = sy + (hash(d.seed + dl * 3, dl * 17) % 8) - 2;
      const dlA = 0.04 + Math.sin(G.time * 1.5 + dl * 2 + d.seed) * 0.02;
      ctx.fillStyle = `rgba(255,240,180,${dlA})`;
      ctx.beginPath(); ctx.ellipse(dlx, dly, 4 + dl, 2, 0.3 * dl, 0, PI2); ctx.fill();
    }

    // Ground shadow (organic shape)
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(sx - cr * 0.7, sy + 5);
    ctx.quadraticCurveTo(sx - cr * 0.3, sy + 2, sx + 6, sy + 6);
    ctx.quadraticCurveTo(sx + cr * 0.6, sy + 3, sx + cr * 0.5, sy + 5);
    ctx.quadraticCurveTo(sx + cr * 0.2, sy + 8, sx - cr * 0.7, sy + 5);
    ctx.fill();

    // Visible roots at base
    ctx.strokeStyle = '#4a3018';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let r = 0; r < 3; r++) {
      const rDir = (r - 1) * 0.7;
      const rLen = 5 + (hash(d.seed, r + 100) % 5);
      ctx.beginPath();
      ctx.moveTo(sx + rDir * 2, sy);
      ctx.quadraticCurveTo(sx + rDir * rLen * 0.6, sy + 1, sx + rDir * rLen, sy + 2);
      ctx.stroke();
    }

    // Trunk with bark texture
    const trunkGrad = ctx.createLinearGradient(sx - trunkW, sy, sx + trunkW, sy);
    trunkGrad.addColorStop(0, '#2a1808');
    trunkGrad.addColorStop(0.3, '#4a3018');
    trunkGrad.addColorStop(0.7, '#3a2210');
    trunkGrad.addColorStop(1, '#1a0c04');
    ctx.fillStyle = trunkGrad;
    ctx.fillRect(sx - trunkW, sy - tH * 0.45, trunkW * 2, tH * 0.45);

    // Bark texture lines
    ctx.strokeStyle = 'rgba(20,10,0,0.3)';
    ctx.lineWidth = 0.5;
    for (let bl = 0; bl < 5; bl++) {
      const bly = sy - tH * 0.1 * bl - (d.seed % 5);
      ctx.beginPath();
      ctx.moveTo(sx - trunkW + 1, bly);
      ctx.quadraticCurveTo(sx, bly + (hash(d.seed, bl) % 3) - 1, sx + trunkW - 1, bly + 1);
      ctx.stroke();
    }
    // Knothole
    if (d.variant === 0) {
      const ky = sy - tH * 0.2;
      ctx.fillStyle = '#1a0a00';
      ctx.beginPath(); ctx.ellipse(sx + 1, ky, 2, 1.5, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,15,0.5)';
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.ellipse(sx + 1, ky, 2.5, 2, 0, 0, PI2); ctx.stroke();
    }

    // 4-5 canopy layers with individual leaf clusters
    const layers = 4 + (d.seed % 2);
    const baseG = th === 'treetop' ? [60, 90, 30] : th === 'hill' ? [50, 100, 40] : th === 'greattree' ? [40, 65, 25] : [30, 70, 20];
    for (let i = layers - 1; i >= 0; i--) {
      const ly = sy - tH * 0.45 - i * cr * 0.3 + sway * (i * 0.35);
      const lx = sx + sway * (1 + i * 0.2) + sway2 * i * 0.15;
      const layerR = cr * (1.1 - i * 0.12);

      // Main canopy mass
      const cg = ctx.createRadialGradient(lx - 3, ly - 3, 1, lx, ly, layerR);
      cg.addColorStop(0, `rgb(${baseG[0] + 25 + i * 8},${baseG[1] + 25 + i * 8},${baseG[2] + 12})`);
      cg.addColorStop(0.6, `rgb(${baseG[0] + 5},${baseG[1] + 5},${baseG[2]})`);
      cg.addColorStop(1, `rgb(${baseG[0] - 15},${baseG[1] - 10},${baseG[2] - 8})`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(lx, ly, layerR, layerR * 0.75, 0, 0, PI2); ctx.fill();

      // Individual leaf clusters on each layer
      const leafCount = 5 + d.leafDensity + (hash(d.seed, i + 50) % 3);
      for (let lc = 0; lc < leafCount; lc++) {
        const la = (lc / leafCount) * PI2 + i * 0.4;
        const lr = layerR * (0.5 + (hash(d.seed + lc * 7, i * 13) % 30) / 100);
        const lcx = lx + Math.cos(la) * lr * 0.7 + sway * (hash(d.seed, lc) % 3) * 0.15;
        const lcy = ly + Math.sin(la) * lr * 0.5;
        const lcr = 3 + (hash(d.seed + lc, i) % 3);
        const shade = (hash(d.seed + lc * 3, i * 7) % 20) - 10;
        ctx.fillStyle = `rgb(${clamp(baseG[0] + 10 + shade, 0, 255)},${clamp(baseG[1] + 15 + shade, 0, 255)},${clamp(baseG[2] + 5, 0, 255)})`;
        ctx.beginPath(); ctx.ellipse(lcx, lcy, lcr, lcr * 0.65, la * 0.3, 0, PI2); ctx.fill();
        // Vein line
        ctx.strokeStyle = `rgba(${baseG[0] - 10},${baseG[1] - 5},${baseG[2]},0.15)`;
        ctx.lineWidth = 0.3;
        ctx.beginPath(); ctx.moveTo(lcx - lcr * 0.6, lcy); ctx.lineTo(lcx + lcr * 0.6, lcy); ctx.stroke();
      }
    }

    // Canopy highlight
    ctx.fillStyle = 'rgba(255,255,220,0.1)';
    ctx.beginPath(); ctx.ellipse(sx - 4 + sway, sy - tH * 0.6, cr * 0.45, cr * 0.3, -0.3, 0, PI2); ctx.fill();

    // Hanging moss/vines (forest themes)
    if (th === 'forest' || th === 'greattree') {
      for (let v = 0; v < 2 + (d.seed % 2); v++) {
        const vx = sx + (hash(d.seed, v + 200) % 14) - 7 + sway;
        const vy = sy - tH * 0.3 + (hash(d.seed + v, 201) % 8);
        const vLen = 6 + (hash(d.seed, v + 202) % 8);
        const vSway = Math.sin(G.time * 1.5 + d.seed + v * 2) * 1.5;
        ctx.strokeStyle = 'rgba(40,70,30,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(vx, vy);
        ctx.quadraticCurveTo(vx + vSway, vy + vLen * 0.5, vx + vSway * 0.8, vy + vLen);
        ctx.stroke();
      }
    }

    // Fruit/flowers on some trees
    if (d.variant === 1 && (th === 'forest' || th === 'hill')) {
      for (let f = 0; f < 3; f++) {
        const fx = sx + (hash(d.seed + f, 300) % 16) - 8 + sway;
        const fy = sy - tH * 0.35 - (hash(d.seed, f + 301) % 12);
        const fruitCol = (d.seed + f) % 3 === 0 ? '#cc4444' : (d.seed + f) % 3 === 1 ? '#ddaa22' : '#dd7755';
        ctx.fillStyle = fruitCol;
        ctx.beginPath(); ctx.arc(fx, fy, 2, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(fx - 0.5, fy - 0.5, 0.7, 0, PI2); ctx.fill();
      }
    }

    // Butterfly near tree (rare, animated)
    if (d.variant === 2 && Math.sin(G.time * 0.3 + d.seed) > 0.7) {
      const bfx = sx + Math.sin(G.time * 2 + d.seed) * 12;
      const bfy = sy - tH * 0.3 + Math.cos(G.time * 1.7 + d.seed) * 8;
      const wingFlap = Math.sin(G.time * 8 + d.seed) * 0.7;
      ctx.fillStyle = d.seed % 2 ? '#dd88cc' : '#88ccdd';
      ctx.beginPath(); ctx.ellipse(bfx - 2, bfy, 2, 1 + wingFlap, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bfx + 2, bfy, 2, 1 + wingFlap, 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#333';
      ctx.beginPath(); ctx.arc(bfx, bfy, 0.5, 0, PI2); ctx.fill();
    }

  // ==================== BUSH ====================
  } else if (d.kind === 'bush') {
    const cr = d.size * 0.7;
    const baseG = th === 'hill' ? [50, 90, 35] : th === 'treetop' ? [55, 85, 30] : [35, 65, 25];

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, cr * 0.8, cr * 0.25, 0.2, 0, PI2); ctx.fill();

    // Multiple overlapping leaf clusters
    for (let lc = 0; lc < 5; lc++) {
      const lcx = sx + (hash(d.seed, lc + 400) % 10) - 5 + sway * 0.5;
      const lcy = sy - cr * 0.2 - (hash(d.seed + lc, 401) % 6);
      const lcr = cr * (0.5 + (hash(d.seed, lc + 402) % 20) / 60);
      const shade = (hash(d.seed + lc, 403) % 25) - 12;
      const cg = ctx.createRadialGradient(lcx - 1, lcy - 1, 0.5, lcx, lcy, lcr);
      cg.addColorStop(0, `rgb(${baseG[0] + 30 + shade},${baseG[1] + 30 + shade},${baseG[2] + 15})`);
      cg.addColorStop(1, `rgb(${baseG[0] + shade},${baseG[1] + shade},${baseG[2]})`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(lcx, lcy, lcr, lcr * 0.65, (lc * 0.4), 0, PI2); ctx.fill();
    }

    // Small flowers mixed in
    if (d.variant < 2) {
      for (let fl = 0; fl < 3; fl++) {
        const flx = sx + (hash(d.seed, fl + 410) % 12) - 6 + sway * 0.3;
        const fly = sy - cr * 0.2 - (hash(d.seed + fl, 411) % 5);
        const flCol = ['#dd88aa', '#eecc44', '#88bbdd'][fl % 3];
        ctx.fillStyle = flCol;
        for (let p = 0; p < 4; p++) {
          const pa = (p / 4) * PI2 + d.seed * 0.01;
          ctx.beginPath(); ctx.arc(flx + Math.cos(pa) * 1.5, fly + Math.sin(pa) * 1.5, 0.8, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#ffee88';
        ctx.beginPath(); ctx.arc(flx, fly, 0.6, 0, PI2); ctx.fill();
      }
    }

    // Berries
    if (d.variant >= 2) {
      const berryCol = d.seed % 2 ? '#cc3344' : '#5544aa';
      for (let b = 0; b < 4; b++) {
        const bx = sx + (hash(d.seed, b + 420) % 10) - 5 + sway * 0.3;
        const by = sy - (hash(d.seed + b, 421) % 6) - 1;
        ctx.fillStyle = berryCol;
        ctx.beginPath(); ctx.arc(bx, by, 1.5, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(bx - 0.4, by - 0.4, 0.5, 0, PI2); ctx.fill();
      }
    }

    // Specular highlight
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.ellipse(sx - 2 + sway, sy - cr * 0.5, cr * 0.3, cr * 0.2, -0.3, 0, PI2); ctx.fill();

  // ==================== ROCK ====================
  } else if (d.kind === 'rock') {
    const rw = d.size * 0.6, rh = d.size * 0.4;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(sx + 5, sy + 3, rw * 0.9, rh * 0.35, 0.2, 0, PI2);
    ctx.fill();

    // Main rock body with 3D shading
    const rg = ctx.createLinearGradient(sx - rw, sy - rh, sx + rw * 0.5, sy + rh * 0.5);
    rg.addColorStop(0, '#9a9a8a');
    rg.addColorStop(0.4, '#7a7a6a');
    rg.addColorStop(0.8, '#5a5a4a');
    rg.addColorStop(1, '#3a3a2a');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(sx - rw, sy);
    ctx.quadraticCurveTo(sx - rw * 0.8, sy - rh * 1.6, sx - rw * 0.1, sy - rh * 1.3);
    ctx.quadraticCurveTo(sx + rw * 0.3, sy - rh * 1.7, sx + rw, sy - rh * 0.3);
    ctx.quadraticCurveTo(sx + rw * 1.1, sy + rh * 0.1, sx + rw * 0.6, sy + rh * 0.2);
    ctx.quadraticCurveTo(sx, sy + rh * 0.4, sx - rw, sy);
    ctx.fill();

    // Layered sediment lines
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.5;
    for (let sl = 0; sl < 3; sl++) {
      const sly = sy - rh * 0.3 + sl * rh * 0.3;
      ctx.beginPath();
      ctx.moveTo(sx - rw * 0.7, sly);
      ctx.quadraticCurveTo(sx, sly + (hash(d.seed, sl + 500) % 3) - 1, sx + rw * 0.7, sly + 1);
      ctx.stroke();
    }

    // Moss on top/north side
    if (d.age < 2) {
      ctx.fillStyle = `rgba(40,80,30,${0.2 + d.age * 0.1})`;
      ctx.beginPath(); ctx.ellipse(sx - rw * 0.2, sy - rh * 1.0, rw * 0.5, rh * 0.3, -0.2, 0, PI2); ctx.fill();
    }

    // Cracks
    if (d.variant > 0) {
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(sx - rw * 0.3, sy - rh * 0.5);
      ctx.lineTo(sx + rw * 0.1, sy - rh * 0.2);
      ctx.lineTo(sx + rw * 0.3, sy + rh * 0.1);
      ctx.stroke();
    }

    // Lichen patches
    if (d.age > 0) {
      ctx.fillStyle = 'rgba(140,150,60,0.2)';
      ctx.beginPath(); ctx.arc(sx + rw * 0.3, sy - rh * 0.6, 2, 0, PI2); ctx.fill();
    }

    // Specular highlight
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.ellipse(sx - rw * 0.3, sy - rh * 0.8, rw * 0.25, rh * 0.2, -0.4, 0, PI2); ctx.fill();

    // Small plant growing from crack
    if (d.variant === 2) {
      const px = sx + rw * 0.1, py = sy - rh * 0.3;
      ctx.strokeStyle = 'rgba(40,80,30,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + sway * 0.5, py - 5); ctx.stroke();
      ctx.fillStyle = 'rgba(50,100,35,0.6)';
      ctx.beginPath(); ctx.ellipse(px + sway * 0.5, py - 5, 2, 1, 0, 0, PI2); ctx.fill();
    }

  // ==================== MUSHROOM TREE ====================
  } else if (d.kind === 'mushroom_tree') {
    const tH = d.height * 0.9;
    const capR = d.size * 0.8;
    const capColors = ['#8a3a6a', '#6a2a5a', '#aa4a7a', '#7a3a5a'];
    const capCol = capColors[d.seed % capColors.length];

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, capR * 0.8, capR * 0.2, 0.2, 0, PI2); ctx.fill();

    // Smaller mushrooms at base
    for (let sm = 0; sm < 2 + (d.seed % 2); sm++) {
      const smx = sx + (hash(d.seed, sm + 600) % 12) - 6;
      const smy = sy - 1;
      const smh = 3 + (hash(d.seed, sm + 601) % 3);
      ctx.fillStyle = '#8a7a6a';
      ctx.fillRect(smx - 0.5, smy - smh, 1, smh);
      ctx.fillStyle = capCol;
      ctx.beginPath(); ctx.ellipse(smx, smy - smh, 2.5, 1.5, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.arc(smx - 0.5, smy - smh - 0.5, 0.5, 0, PI2); ctx.fill();
    }

    // Thick stalk with ring detail
    const stalkGrad = ctx.createLinearGradient(sx - 3, sy, sx + 3, sy);
    stalkGrad.addColorStop(0, '#6a5a4a');
    stalkGrad.addColorStop(0.5, '#9a8a7a');
    stalkGrad.addColorStop(1, '#5a4a3a');
    ctx.fillStyle = stalkGrad;
    ctx.fillRect(sx - 3, sy - tH * 0.4, 6, tH * 0.4);

    // Stalk rings
    ctx.strokeStyle = 'rgba(60,50,40,0.3)';
    ctx.lineWidth = 0.5;
    for (let sr = 0; sr < 3; sr++) {
      const sry = sy - tH * 0.1 * (sr + 1);
      ctx.beginPath(); ctx.moveTo(sx - 3, sry); ctx.lineTo(sx + 3, sry); ctx.stroke();
    }

    // Bioluminescent veins up stalk
    const veinGlow = Math.sin(G.time * 2 + d.seed) * 0.15 + 0.2;
    ctx.strokeStyle = `rgba(180,100,220,${veinGlow})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(sx - 1, sy);
    ctx.quadraticCurveTo(sx - 2, sy - tH * 0.2, sx, sy - tH * 0.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx + 1, sy);
    ctx.quadraticCurveTo(sx + 2, sy - tH * 0.2, sx, sy - tH * 0.4);
    ctx.stroke();

    // Huge cap with gradient
    const capGrad = ctx.createRadialGradient(sx - 3 + sway, sy - tH * 0.5, 2, sx + sway, sy - tH * 0.4, capR);
    capGrad.addColorStop(0, capCol);
    capGrad.addColorStop(0.7, `rgb(${parseInt(capCol.slice(1, 3), 16) - 30},${parseInt(capCol.slice(3, 5), 16) - 20},${parseInt(capCol.slice(5, 7), 16) - 20})`);
    capGrad.addColorStop(1, '#2a0a1a');
    ctx.fillStyle = capGrad;
    ctx.beginPath(); ctx.ellipse(sx + sway, sy - tH * 0.4, capR, capR * 0.45, 0, Math.PI, PI2); ctx.fill();

    // Cap underside gills
    const glowAlpha = 0.1 + Math.sin(G.time * 1.5 + d.seed) * 0.05;
    ctx.fillStyle = `rgba(200,120,255,${glowAlpha})`;
    ctx.beginPath(); ctx.ellipse(sx + sway, sy - tH * 0.35, capR * 0.85, capR * 0.15, 0, 0, Math.PI); ctx.fill();
    // Gill lines
    ctx.strokeStyle = `rgba(140,80,180,${glowAlpha + 0.1})`;
    ctx.lineWidth = 0.3;
    for (let gl = 0; gl < 6; gl++) {
      const glx = sx + sway - capR * 0.6 + gl * capR * 0.24;
      ctx.beginPath(); ctx.moveTo(glx, sy - tH * 0.37); ctx.lineTo(glx, sy - tH * 0.32); ctx.stroke();
    }

    // Spots on cap
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let sp = 0; sp < 4; sp++) {
      const spx = sx + sway + (hash(d.seed, sp + 610) % 12) - 6;
      const spy = sy - tH * 0.42 - (hash(d.seed + sp, 611) % 5);
      const spr = 1 + (hash(d.seed, sp + 612) % 2);
      ctx.beginPath(); ctx.arc(spx, spy, spr, 0, PI2); ctx.fill();
    }

    // Spore particles floating upward
    for (let sp = 0; sp < 3; sp++) {
      const spPhase = G.time * 0.5 + sp * 2.1 + d.seed * 0.01;
      const spY = sy - tH * 0.5 - (spPhase % 3) * 10;
      const spX = sx + Math.sin(spPhase * 2 + sp) * 6;
      const spAlpha = clamp(0.3 - (spPhase % 3) * 0.1, 0, 0.3);
      ctx.fillStyle = `rgba(200,140,255,${spAlpha})`;
      ctx.beginPath(); ctx.arc(spX, spY, 1, 0, PI2); ctx.fill();
    }

  // ==================== CRYSTAL SPIRE ====================
  } else if (d.kind === 'crystal_spire') {
    const h = d.height * 0.8;

    // Rainbow refraction spots on ground
    const refractT = G.time * 0.5 + d.seed;
    for (let rf = 0; rf < 3; rf++) {
      const rfx = sx + 8 + Math.sin(refractT + rf * 2) * 6;
      const rfy = sy + 2 + Math.cos(refractT + rf * 1.5) * 4;
      const hue = ((d.seed + rf * 60 + G.time * 20) % 360);
      const rfAlpha = 0.08 + Math.sin(G.time * 2 + rf) * 0.04;
      ctx.fillStyle = `hsla(${hue},70%,60%,${rfAlpha})`;
      ctx.beginPath(); ctx.ellipse(rfx, rfy, 3, 1.5, refractT * 0.3, 0, PI2); ctx.fill();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, d.size * 0.5, d.size * 0.15, 0.3, 0, PI2); ctx.fill();

    // Small crystal growths at base
    for (let sc = 0; sc < 3; sc++) {
      const scx = sx + (hash(d.seed, sc + 700) % 10) - 5;
      const scH = 4 + (hash(d.seed + sc, 701) % 4);
      const scShimmer = Math.sin(G.time * 3 + sc * 2 + d.seed) * 0.1 + 0.25;
      ctx.fillStyle = `rgba(100,200,240,${scShimmer})`;
      ctx.beginPath();
      ctx.moveTo(scx, sy); ctx.lineTo(scx + 1.5, sy - scH); ctx.lineTo(scx + 3, sy);
      ctx.closePath(); ctx.fill();
    }

    // 5-7 crystal cluster
    const crystalCount = 5 + (d.seed % 3);
    for (let c = 0; c < crystalCount; c++) {
      const cx = sx + (hash(d.seed, c + 710) % 10) - 5;
      const cH = h * (0.4 + (hash(d.seed + c, 711) % 40) / 100);
      const cW = 2 + (hash(d.seed, c + 712) % 3);
      const hueShift = (G.time * 15 + c * 30 + d.seed) % 360;
      const shimmer = Math.sin(G.time * 2.5 + c * 1.7 + d.seed) * 0.12 + 0.35;

      // Crystal body
      ctx.fillStyle = `hsla(${190 + (hash(d.seed, c) % 30)},60%,55%,${shimmer + 0.2})`;
      ctx.beginPath();
      ctx.moveTo(cx, sy);
      ctx.lineTo(cx - cW, sy - cH * 0.3);
      ctx.lineTo(cx - cW * 0.5, sy - cH);
      ctx.lineTo(cx + cW * 0.5, sy - cH * 0.9);
      ctx.lineTo(cx + cW, sy - cH * 0.25);
      ctx.closePath(); ctx.fill();

      // Bright facet
      ctx.fillStyle = `rgba(180,230,255,${shimmer})`;
      ctx.beginPath();
      ctx.moveTo(cx - cW * 0.5, sy - cH);
      ctx.lineTo(cx - cW * 0.3, sy - cH * 0.5);
      ctx.lineTo(cx + cW * 0.2, sy - cH * 0.7);
      ctx.closePath(); ctx.fill();

      // Specular point
      ctx.fillStyle = `rgba(255,255,255,${shimmer * 0.8})`;
      ctx.beginPath(); ctx.arc(cx - cW * 0.3, sy - cH * 0.7, 1, 0, PI2); ctx.fill();
    }

    // Central glow
    const gg = ctx.createRadialGradient(sx, sy - h * 0.4, 2, sx, sy - h * 0.4, d.size * 1.5);
    const glowPulse = Math.sin(G.time * 1.5 + d.seed) * 0.08 + 0.15;
    gg.addColorStop(0, `rgba(100,200,255,${glowPulse})`);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(sx - d.size * 1.5, sy - h, d.size * 3, h + d.size);

  // ==================== CORAL ====================
  } else if (d.kind === 'coral') {
    const coralTypes = ['branch', 'brain', 'fan'];
    const cType = coralTypes[d.variant % 3];
    const coralColors = ['#cc6060', '#e08050', '#cc80a0', '#d0a060', '#cc5080'];
    const cCol = coralColors[d.seed % coralColors.length];

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, d.size * 0.5, d.size * 0.15, 0, 0, PI2); ctx.fill();

    if (cType === 'branch') {
      const branches = 4 + (d.seed % 3);
      ctx.lineCap = 'round';
      for (let i = 0; i < branches; i++) {
        const angle = -Math.PI / 2 + (i - branches / 2) * 0.4;
        const len = d.height * 0.35 + (hash(d.seed, i + 800) % 10);
        const sw2 = Math.sin(G.time * 1.2 + i + d.seed) * 2;
        const tipX = sx + Math.cos(angle) * len + sw2;
        const tipY = sy + Math.sin(angle) * len;
        // Thicker base, thinner tip
        ctx.strokeStyle = cCol;
        ctx.lineWidth = 3 - i * 0.3;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + Math.cos(angle) * len * 0.5 + sw2 * 0.5, sy + Math.sin(angle) * len * 0.5, tipX, tipY);
        ctx.stroke();
        // Sub-branches
        if (i % 2 === 0) {
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(angle) * len * 0.5 + sw2 * 0.5, sy + Math.sin(angle) * len * 0.5);
          ctx.lineTo(tipX + 4 * (i % 2 ? 1 : -1), tipY - 3);
          ctx.stroke();
        }
        // Polyp dots at tips
        ctx.fillStyle = `rgba(255,200,200,0.4)`;
        ctx.beginPath(); ctx.arc(tipX, tipY, 1.5, 0, PI2); ctx.fill();
      }
    } else if (cType === 'brain') {
      // Rounded brain coral
      const bcr = d.size * 0.5;
      const bcg = ctx.createRadialGradient(sx - 2, sy - bcr * 0.3, 1, sx, sy, bcr);
      bcg.addColorStop(0, cCol);
      bcg.addColorStop(1, `rgb(${parseInt(cCol.slice(1, 3), 16) - 40},${parseInt(cCol.slice(3, 5), 16) - 30},${parseInt(cCol.slice(5, 7), 16) - 30})`);
      ctx.fillStyle = bcg;
      ctx.beginPath(); ctx.ellipse(sx, sy - bcr * 0.3, bcr, bcr * 0.7, 0, 0, PI2); ctx.fill();
      // Brain grooves
      ctx.strokeStyle = 'rgba(0,0,0,0.15)';
      ctx.lineWidth = 0.5;
      for (let gr = 0; gr < 4; gr++) {
        const gry = sy - bcr * 0.5 + gr * bcr * 0.25;
        const grSw = Math.sin(gr * 1.5 + d.seed) * 3;
        ctx.beginPath();
        ctx.moveTo(sx - bcr * 0.5, gry);
        ctx.quadraticCurveTo(sx + grSw, gry + 2, sx + bcr * 0.5, gry - 1);
        ctx.stroke();
      }
    } else {
      // Fan coral
      const fanH = d.height * 0.4;
      const fanW = d.size * 0.6;
      const fanSway = Math.sin(G.time * 1.0 + d.seed) * 2;
      ctx.fillStyle = cCol;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx - fanW + fanSway, sy - fanH * 0.5, sx - fanW * 0.8 + fanSway, sy - fanH);
      ctx.quadraticCurveTo(sx + fanSway, sy - fanH * 1.2, sx + fanW * 0.8 + fanSway, sy - fanH);
      ctx.quadraticCurveTo(sx + fanW + fanSway, sy - fanH * 0.5, sx, sy);
      ctx.fill();
      // Fan ribs
      ctx.strokeStyle = 'rgba(0,0,0,0.1)';
      ctx.lineWidth = 0.3;
      for (let fr = 0; fr < 5; fr++) {
        const fra = -Math.PI * 0.3 + fr * Math.PI * 0.6 / 4;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(fra) * fanW * 0.8 + fanSway, sy + Math.sin(fra) * fanH * 0.8 - fanH * 0.3);
        ctx.stroke();
      }
    }

    // Anemone tentacles
    if (d.variant === 0) {
      for (let at = 0; at < 5; at++) {
        const atx = sx + (hash(d.seed, at + 820) % 8) - 4;
        const atSway = Math.sin(G.time * 2 + at * 0.8 + d.seed) * 3;
        ctx.strokeStyle = `rgba(200,100,150,0.3)`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(atx, sy + 2);
        ctx.quadraticCurveTo(atx + atSway, sy - 4, atx + atSway * 1.5, sy - 8);
        ctx.stroke();
      }
    }

    // Bubble stream
    for (let bu = 0; bu < 2; bu++) {
      const buPhase = G.time * 0.8 + bu * 1.5 + d.seed * 0.01;
      const buY = sy - (buPhase % 4) * 5 - 5;
      const buX = sx + Math.sin(buPhase * 3 + bu) * 2;
      const buAlpha = clamp(0.3 - (buPhase % 4) * 0.08, 0, 0.3);
      ctx.strokeStyle = `rgba(150,220,255,${buAlpha})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(buX, buY, 1.5, 0, PI2); ctx.stroke();
    }

  // ==================== DEAD TREE ====================
  } else if (d.kind === 'dead_tree') {
    const tH = d.height * 0.9;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, d.size * 0.5, d.size * 0.15, 0.2, 0, PI2); ctx.fill();

    // Dead leaves at base
    for (let dl = 0; dl < 4; dl++) {
      const dlx = sx + (hash(d.seed, dl + 900) % 14) - 7;
      const dly = sy + (hash(d.seed + dl, 901) % 4) - 1;
      ctx.fillStyle = `rgba(60,45,35,${0.2 + (hash(d.seed, dl) % 10) / 50})`;
      ctx.beginPath(); ctx.ellipse(dlx, dly, 2, 1, hash(d.seed, dl) * 0.01, 0, PI2); ctx.fill();
    }

    // Gnarled trunk
    ctx.strokeStyle = '#3a3040';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + sway * 0.2 - 1, sy - tH * 0.2, sx + sway * 0.3, sy - tH * 0.45);
    ctx.stroke();

    // Peeling bark patches
    ctx.strokeStyle = 'rgba(70,55,50,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx + 2, sy - tH * 0.1);
    ctx.lineTo(sx + 3, sy - tH * 0.2);
    ctx.stroke();

    // Bare branches
    ctx.strokeStyle = '#3a3040';
    ctx.lineWidth = 2;
    const branchAngles = [-0.8, -0.3, 0.4, 0.9];
    for (let br = 0; br < branchAngles.length; br++) {
      const brY = sy - tH * (0.25 + br * 0.06);
      const brLen = 6 + (hash(d.seed, br + 910) % 6);
      const brAng = branchAngles[br];
      const brSw = Math.sin(G.time * 0.8 + br + d.seed) * 1;
      ctx.beginPath();
      ctx.moveTo(sx + sway * 0.2, brY);
      ctx.lineTo(sx + sway * 0.4 + Math.cos(brAng) * brLen + brSw, brY + Math.sin(brAng) * brLen - 3);
      ctx.stroke();
    }

    // Spiderweb between branches (variant 0)
    if (d.variant === 0) {
      ctx.strokeStyle = 'rgba(200,200,200,0.1)';
      ctx.lineWidth = 0.3;
      const web1x = sx + sway * 0.4 + Math.cos(branchAngles[0]) * 6;
      const web1y = sy - tH * 0.25 + Math.sin(branchAngles[0]) * 6 - 3;
      const web2x = sx + sway * 0.4 + Math.cos(branchAngles[1]) * 6;
      const web2y = sy - tH * 0.31 + Math.sin(branchAngles[1]) * 6 - 3;
      ctx.beginPath(); ctx.moveTo(web1x, web1y);
      ctx.quadraticCurveTo((web1x + web2x) / 2, (web1y + web2y) / 2 + 4, web2x, web2y);
      ctx.stroke();
    }

    // Fungal growths
    if (d.variant === 1) {
      for (let fg = 0; fg < 2; fg++) {
        const fgy = sy - tH * (0.1 + fg * 0.12);
        ctx.fillStyle = '#6a5a4a';
        ctx.beginPath(); ctx.ellipse(sx + 2, fgy, 2.5, 1.2, 0, Math.PI, 0); ctx.fill();
      }
    }

    // Ghostly wisp
    if (d.variant === 2) {
      const wispA = Math.sin(G.time * 1.5 + d.seed) * 0.1 + 0.1;
      const wispY = sy - tH * 0.3 + Math.sin(G.time * 0.8 + d.seed) * 5;
      const wispX = sx + Math.sin(G.time * 1.2 + d.seed) * 8;
      ctx.fillStyle = `rgba(100,80,150,${wispA})`;
      ctx.beginPath(); ctx.arc(wispX, wispY, 3, 0, PI2); ctx.fill();
      const wg = ctx.createRadialGradient(wispX, wispY, 1, wispX, wispY, 8);
      wg.addColorStop(0, `rgba(120,100,180,${wispA * 0.5})`);
      wg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wg;
      ctx.fillRect(wispX - 8, wispY - 8, 16, 16);
    }

    // Raven perched (rare, based on time)
    if (d.variant === 3 || (d.seed % 7 === 0 && Math.sin(G.time * 0.1 + d.seed) > 0.5)) {
      const rvx = sx + sway * 0.4 + 4;
      const rvy = sy - tH * 0.4;
      ctx.fillStyle = '#1a1a2a';
      ctx.beginPath(); ctx.ellipse(rvx, rvy, 3, 2, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(rvx + 2, rvy - 1.5, 2, 1.5, 0, 0, PI2); ctx.fill();
      // Beak
      ctx.fillStyle = '#4a3a20';
      ctx.beginPath(); ctx.moveTo(rvx + 3.5, rvy - 1.5); ctx.lineTo(rvx + 5, rvy - 1); ctx.lineTo(rvx + 3.5, rvy - 0.5); ctx.closePath(); ctx.fill();
    }

  // ==================== FLOWER CLUSTER ====================
  } else if (d.kind === 'flower_cluster') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, d.size * 0.5, d.size * 0.15, 0, 0, PI2); ctx.fill();

    const flowerCount = 8 + (d.seed % 8);
    const colorSets = [
      ['#dd6688', '#ee88aa', '#cc5577'],
      ['#ddaa44', '#eecc66', '#cc8822'],
      ['#8888dd', '#aaaaee', '#6666bb'],
      ['#dd8844', '#eeaa66', '#cc6622'],
    ];
    const colors = colorSets[d.variant % colorSets.length];

    for (let f = 0; f < flowerCount; f++) {
      const fx = sx + (hash(d.seed, f + 1000) % 18) - 9;
      const fy = sy - (hash(d.seed + f, 1001) % 8) - 1;
      const stemH = 4 + (hash(d.seed, f + 1002) % 5);
      const fSway = Math.sin(G.time * 1.5 + f * 0.7 + d.seed * 0.01) * 1.5;

      // Stem
      ctx.strokeStyle = `rgba(40,80,30,0.5)`;
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + fSway * 0.5, fy - stemH * 0.5, fx + fSway, fy - stemH);
      ctx.stroke();

      // Leaf on some stems
      if (f % 3 === 0) {
        const leafY = fy - stemH * 0.4;
        ctx.fillStyle = 'rgba(50,90,35,0.5)';
        ctx.beginPath(); ctx.ellipse(fx + fSway * 0.3 + 2, leafY, 2, 1, 0.5, 0, PI2); ctx.fill();
      }

      // Petals
      const petalCount = 4 + (hash(d.seed + f, 1003) % 3);
      const fCol = colors[f % colors.length];
      const topX = fx + fSway, topY = fy - stemH;
      for (let p = 0; p < petalCount; p++) {
        const pa = (p / petalCount) * PI2 + d.seed * 0.01;
        const pr = 1.5 + (hash(d.seed + f, p + 1004) % 2) * 0.5;
        ctx.fillStyle = fCol;
        ctx.beginPath(); ctx.ellipse(topX + Math.cos(pa) * pr, topY + Math.sin(pa) * pr * 0.7, 1.2, 0.7, pa, 0, PI2); ctx.fill();
      }
      // Center
      ctx.fillStyle = '#ffee77';
      ctx.beginPath(); ctx.arc(topX, topY, 0.8, 0, PI2); ctx.fill();
    }

    // Butterfly
    if (Math.sin(G.time * 0.5 + d.seed) > 0.6) {
      const bfx = sx + Math.sin(G.time * 2.5 + d.seed) * 10;
      const bfy = sy - 8 + Math.cos(G.time * 2 + d.seed) * 4;
      const wingF = Math.abs(Math.sin(G.time * 7 + d.seed)) * 1.5;
      ctx.fillStyle = colors[0];
      ctx.beginPath(); ctx.ellipse(bfx - 1.5, bfy, 2, wingF, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bfx + 1.5, bfy, 2, wingF, 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(bfx, bfy, 0.4, 0, PI2); ctx.fill();
    }

  // ==================== FALLEN LOG ====================
  } else if (d.kind === 'fallen_log') {
    const logLen = d.size * 1.5;
    const logR = 3 + (d.seed % 2);
    const logAngle = (d.seed % 100) * 0.03;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + logR + 1, logLen * 0.55, logR * 0.4, logAngle, 0, PI2); ctx.fill();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(logAngle);

    // Bark body
    const lbg = ctx.createLinearGradient(0, -logR, 0, logR);
    lbg.addColorStop(0, '#5a4030');
    lbg.addColorStop(0.5, '#4a3020');
    lbg.addColorStop(1, '#3a2010');
    ctx.fillStyle = lbg;
    ctx.beginPath();
    ctx.ellipse(0, 0, logLen * 0.5, logR, 0, 0, PI2);
    ctx.fill();

    // Bark texture
    ctx.strokeStyle = 'rgba(30,15,5,0.25)';
    ctx.lineWidth = 0.4;
    for (let bt = 0; bt < 6; bt++) {
      const btx = -logLen * 0.4 + bt * logLen * 0.16;
      ctx.beginPath();
      ctx.moveTo(btx, -logR + 1);
      ctx.lineTo(btx + (hash(d.seed, bt) % 3) - 1, logR - 1);
      ctx.stroke();
    }

    // Cut end showing rings
    ctx.fillStyle = '#6a5540';
    ctx.beginPath(); ctx.ellipse(logLen * 0.5, 0, logR * 0.4, logR, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(80,60,40,0.3)';
    ctx.lineWidth = 0.3;
    for (let ring = 1; ring <= 3; ring++) {
      ctx.beginPath(); ctx.ellipse(logLen * 0.5, 0, logR * 0.12 * ring, logR * 0.3 * ring, 0, 0, PI2); ctx.stroke();
    }

    // Moss on top
    ctx.fillStyle = 'rgba(40,80,30,0.3)';
    ctx.beginPath(); ctx.ellipse(-logLen * 0.1, -logR + 1, logLen * 0.3, 2, 0, 0, PI2); ctx.fill();

    // Shelf mushrooms
    for (let sm = 0; sm < 2; sm++) {
      const smx = -logLen * 0.2 + sm * logLen * 0.3;
      ctx.fillStyle = '#8a6a4a';
      ctx.beginPath(); ctx.ellipse(smx, logR - 1, 3, 1.5, 0, Math.PI, 0); ctx.fill();
    }

    ctx.restore();

  // ==================== TREE STUMP ====================
  } else if (d.kind === 'tree_stump') {
    const stR = 4 + (d.seed % 3);
    const stH = 5 + (d.seed % 4);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, stR + 2, stR * 0.3, 0, 0, PI2); ctx.fill();

    // Stump body
    const stg = ctx.createLinearGradient(sx - stR, sy, sx + stR, sy);
    stg.addColorStop(0, '#3a2515');
    stg.addColorStop(0.5, '#5a4025');
    stg.addColorStop(1, '#2a1a0a');
    ctx.fillStyle = stg;
    ctx.fillRect(sx - stR, sy - stH, stR * 2, stH);

    // Top face with rings
    ctx.fillStyle = '#6a5a40';
    ctx.beginPath(); ctx.ellipse(sx, sy - stH, stR, stR * 0.4, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(80,60,35,0.4)';
    ctx.lineWidth = 0.3;
    for (let ring = 1; ring <= 3; ring++) {
      ctx.beginPath(); ctx.ellipse(sx, sy - stH, stR * 0.25 * ring, stR * 0.1 * ring, 0, 0, PI2); ctx.stroke();
    }

    // Moss and small growth
    ctx.fillStyle = 'rgba(40,80,30,0.3)';
    ctx.beginPath(); ctx.ellipse(sx + 2, sy - stH - 1, stR * 0.4, 2, 0.3, 0, PI2); ctx.fill();

    // Small mushroom on stump
    if (d.variant === 0) {
      ctx.fillStyle = '#aa7a5a';
      ctx.fillRect(sx - 0.5, sy - stH - 3, 1, 2);
      ctx.fillStyle = '#cc8866';
      ctx.beginPath(); ctx.ellipse(sx, sy - stH - 3, 2, 1, 0, Math.PI, 0); ctx.fill();
    }

  // ==================== CAMPFIRE ====================
  } else if (d.kind === 'campfire') {
    // Red glow radius on ground
    const glowPulse = 0.1 + Math.sin(G.time * 3 + d.seed) * 0.03;
    const fireGlow = ctx.createRadialGradient(sx, sy - 3, 2, sx, sy - 3, 25);
    fireGlow.addColorStop(0, `rgba(255,120,30,${glowPulse})`);
    fireGlow.addColorStop(0.5, `rgba(255,80,10,${glowPulse * 0.4})`);
    fireGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fireGlow;
    ctx.fillRect(sx - 25, sy - 28, 50, 50);

    // Log arrangement (3 logs in triangle)
    ctx.fillStyle = '#4a3018';
    for (let lg = 0; lg < 3; lg++) {
      const la = lg * PI2 / 3 + 0.3;
      ctx.save();
      ctx.translate(sx + Math.cos(la) * 4, sy + Math.sin(la) * 2);
      ctx.rotate(la);
      ctx.fillRect(-5, -1.5, 10, 3);
      ctx.restore();
    }

    // Flame layers (6 layers, animated)
    for (let fl = 0; fl < 6; fl++) {
      const flH = 8 + fl * 2;
      const flW = 4 - fl * 0.4;
      const flY = sy - 2 - fl * 1.5;
      const flSway = Math.sin(G.time * (5 + fl) + fl * 1.3 + d.seed) * (2 + fl * 0.5);
      const flAlpha = 0.6 - fl * 0.08;
      const r = 255;
      const g = clamp(200 - fl * 30, 0, 255);
      const b = clamp(50 - fl * 15, 0, 255);
      ctx.fillStyle = `rgba(${r},${g},${b},${flAlpha})`;
      ctx.beginPath();
      ctx.moveTo(sx - flW + flSway * 0.3, sy - 1);
      ctx.quadraticCurveTo(sx - flW * 0.5 + flSway * 0.6, flY - flH * 0.5, sx + flSway, flY - flH);
      ctx.quadraticCurveTo(sx + flW * 0.5 + flSway * 0.6, flY - flH * 0.5, sx + flW + flSway * 0.3, sy - 1);
      ctx.fill();
    }

    // Core white-hot center
    ctx.fillStyle = 'rgba(255,255,200,0.5)';
    ctx.beginPath(); ctx.ellipse(sx, sy - 4, 2, 3, 0, 0, PI2); ctx.fill();

    // Spark particles
    for (let sp = 0; sp < 4; sp++) {
      const spPhase = G.time * 2 + sp * 1.5 + d.seed * 0.01;
      const spY = sy - 5 - (spPhase % 3) * 8;
      const spX = sx + Math.sin(spPhase * 3 + sp * 2) * 5;
      const spAlpha = clamp(0.6 - (spPhase % 3) * 0.2, 0, 0.6);
      ctx.fillStyle = `rgba(255,200,80,${spAlpha})`;
      ctx.beginPath(); ctx.arc(spX, spY, 0.8, 0, PI2); ctx.fill();
    }

    // Smoke rising
    for (let sm = 0; sm < 3; sm++) {
      const smPhase = G.time * 0.4 + sm * 2 + d.seed * 0.01;
      const smY = sy - 20 - (smPhase % 5) * 8;
      const smX = sx + Math.sin(smPhase * 1.5 + sm) * 6;
      const smAlpha = clamp(0.1 - (smPhase % 5) * 0.02, 0, 0.1);
      const smR = 3 + (smPhase % 5) * 2;
      ctx.fillStyle = `rgba(100,100,100,${smAlpha})`;
      ctx.beginPath(); ctx.arc(smX, smY, smR, 0, PI2); ctx.fill();
    }

  // ==================== LANTERN POST ====================
  } else if (d.kind === 'lantern_post') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 2, 5, 2, 0.3, 0, PI2); ctx.fill();

    // Warm light radius
    const lightPulse = 0.08 + Math.sin(G.time * 4 + d.seed) * 0.02;
    const lGlow = ctx.createRadialGradient(sx, sy - 18, 2, sx, sy - 18, 22);
    lGlow.addColorStop(0, `rgba(255,200,100,${lightPulse})`);
    lGlow.addColorStop(0.6, `rgba(255,160,60,${lightPulse * 0.3})`);
    lGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lGlow;
    ctx.fillRect(sx - 22, sy - 40, 44, 44);

    // Wooden post
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 1.5, sy - 20, 3, 20);
    // Post grain
    ctx.strokeStyle = 'rgba(40,25,10,0.2)';
    ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 20); ctx.stroke();

    // Hanging chain/arm
    ctx.strokeStyle = '#6a6a6a';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy - 19); ctx.lineTo(sx + 4, sy - 20); ctx.lineTo(sx + 4, sy - 18); ctx.stroke();

    // Glass lantern
    ctx.fillStyle = 'rgba(255,200,100,0.3)';
    ctx.fillRect(sx + 2, sy - 20, 4, 4);
    ctx.strokeStyle = '#6a5a3a';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(sx + 2, sy - 20, 4, 4);

    // Flame inside
    const flameSway = Math.sin(G.time * 6 + d.seed) * 0.5;
    ctx.fillStyle = 'rgba(255,180,60,0.7)';
    ctx.beginPath(); ctx.ellipse(sx + 4 + flameSway, sy - 18.5, 1, 1.5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,200,0.6)';
    ctx.beginPath(); ctx.arc(sx + 4 + flameSway, sy - 18.5, 0.5, 0, PI2); ctx.fill();

    // Moth circling (animated)
    const mothAngle = G.time * 3 + d.seed;
    const mothR = 6 + Math.sin(G.time * 1.5 + d.seed) * 2;
    const mothX = sx + 4 + Math.cos(mothAngle) * mothR;
    const mothY = sy - 18 + Math.sin(mothAngle) * mothR * 0.5;
    const mothWing = Math.abs(Math.sin(G.time * 10 + d.seed));
    ctx.fillStyle = 'rgba(180,170,150,0.4)';
    ctx.beginPath(); ctx.ellipse(mothX, mothY, 1.5, mothWing * 1.5, mothAngle, 0, PI2); ctx.fill();

  // ==================== WELL ====================
  } else if (d.kind === 'well') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, 10, 4, 0, 0, PI2); ctx.fill();

    // Stone circular wall
    ctx.fillStyle = '#6a6a5a';
    ctx.beginPath(); ctx.ellipse(sx, sy, 8, 5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#5a5a4a';
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, 8, 5, 0, 0, PI2); ctx.fill();
    // Dark water inside
    ctx.fillStyle = '#0a1a2a';
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, 5, 3, 0, 0, PI2); ctx.fill();
    // Water reflection
    ctx.fillStyle = 'rgba(60,100,140,0.2)';
    ctx.beginPath(); ctx.ellipse(sx - 1, sy - 3.5, 2, 1, 0, 0, PI2); ctx.fill();

    // Mortar lines
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.ellipse(sx, sy - 1, 8, 5, 0, 0, PI2); ctx.stroke();

    // Wooden frame
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 7, sy - 15, 2, 12);
    ctx.fillRect(sx + 5, sy - 15, 2, 12);
    // Crossbar
    ctx.fillRect(sx - 7, sy - 16, 14, 2);

    // Rope
    ctx.strokeStyle = '#8a7a5a';
    ctx.lineWidth = 0.8;
    const ropeSwing = Math.sin(G.time * 0.5 + d.seed) * 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 15);
    ctx.quadraticCurveTo(sx + ropeSwing, sy - 8, sx + ropeSwing * 0.5, sy - 4);
    ctx.stroke();

    // Bucket
    ctx.fillStyle = '#6a5a3a';
    ctx.fillRect(sx + ropeSwing * 0.5 - 2, sy - 5, 4, 3);
    ctx.strokeStyle = '#8a7a5a';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(sx + ropeSwing * 0.5 - 2, sy - 5, 4, 3);

  // ==================== BARREL STACK ====================
  } else if (d.kind === 'barrel_stack') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 8, 3, 0, 0, PI2); ctx.fill();

    const barrelCount = 2 + (d.variant % 2);
    for (let b = 0; b < barrelCount; b++) {
      const bx = sx + (b - 1) * 8;
      const by = sy;
      const bh = 10;
      const bw = 5;
      // Barrel body
      const bg = ctx.createLinearGradient(bx - bw, by, bx + bw, by);
      bg.addColorStop(0, '#4a3018');
      bg.addColorStop(0.3, '#6a4a28');
      bg.addColorStop(0.7, '#6a4a28');
      bg.addColorStop(1, '#3a2010');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(bx, by - bh / 2, bw, bh / 2, 0, 0, PI2);
      ctx.fill();
      // Top
      ctx.fillStyle = '#5a4020';
      ctx.beginPath(); ctx.ellipse(bx, by - bh, bw, bw * 0.35, 0, 0, PI2); ctx.fill();
      // Metal bands
      ctx.strokeStyle = '#8a8a7a';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(bx, by - bh * 0.25, bw + 0.5, bh * 0.08, 0, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(bx, by - bh * 0.75, bw + 0.5, bh * 0.08, 0, 0, PI2); ctx.stroke();
      // Stave lines
      ctx.strokeStyle = 'rgba(30,15,5,0.15)';
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(bx - 2, by); ctx.lineTo(bx - 2, by - bh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx + 2, by); ctx.lineTo(bx + 2, by - bh); ctx.stroke();
    }

  // ==================== SIGNPOST ====================
  } else if (d.kind === 'signpost') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 4, 1.5, 0, 0, PI2); ctx.fill();

    // Post
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 1.5, sy - 18, 3, 18);

    // Sign board (angled arrow)
    ctx.fillStyle = '#6a5030';
    const signDir = d.seed % 2 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(sx + signDir * 2, sy - 16);
    ctx.lineTo(sx + signDir * 14, sy - 16);
    ctx.lineTo(sx + signDir * 17, sy - 14);
    ctx.lineTo(sx + signDir * 14, sy - 12);
    ctx.lineTo(sx + signDir * 2, sy - 12);
    ctx.closePath(); ctx.fill();

    // Text scratches
    ctx.strokeStyle = 'rgba(200,180,140,0.3)';
    ctx.lineWidth = 0.4;
    for (let txt = 0; txt < 3; txt++) {
      ctx.beginPath();
      ctx.moveTo(sx + signDir * (4 + txt * 3), sy - 15);
      ctx.lineTo(sx + signDir * (5 + txt * 3), sy - 13);
      ctx.stroke();
    }

    // Weathering
    if (d.age > 0) {
      ctx.fillStyle = 'rgba(40,80,30,0.15)';
      ctx.beginPath(); ctx.ellipse(sx, sy - 2, 2, 1.5, 0, 0, PI2); ctx.fill();
    }

  // ==================== BENCH ====================
  } else if (d.kind === 'bench') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 10, 2, 0, 0, PI2); ctx.fill();

    // Legs
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 8, sy - 4, 2, 6);
    ctx.fillRect(sx + 6, sy - 4, 2, 6);

    // Seat (wooden slats)
    ctx.fillStyle = '#6a5030';
    ctx.fillRect(sx - 9, sy - 6, 18, 2);
    ctx.fillRect(sx - 9, sy - 4, 18, 1.5);
    // Slat gaps
    ctx.strokeStyle = 'rgba(40,20,5,0.2)';
    ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.moveTo(sx - 3, sy - 6); ctx.lineTo(sx - 3, sy - 2.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 3, sy - 6); ctx.lineTo(sx + 3, sy - 2.5); ctx.stroke();

    // Back rest
    ctx.fillStyle = '#5a4025';
    ctx.fillRect(sx - 8, sy - 11, 1.5, 7);
    ctx.fillRect(sx + 6.5, sy - 11, 1.5, 7);
    ctx.fillRect(sx - 8, sy - 12, 16, 2);

    // Fallen leaf on seat
    if (d.variant < 2) {
      ctx.fillStyle = 'rgba(100,70,30,0.4)';
      ctx.beginPath(); ctx.ellipse(sx + 1, sy - 5, 2, 1, 0.3, 0, PI2); ctx.fill();
    }

  // ==================== MOSS BOULDER ====================
  } else if (d.kind === 'moss_boulder') {
    const rw = d.size * 0.7, rh = d.size * 0.5;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, rw, rh * 0.3, 0.2, 0, PI2); ctx.fill();

    // Main boulder
    const rg = ctx.createRadialGradient(sx - rw * 0.3, sy - rh * 0.5, 2, sx, sy, rw);
    rg.addColorStop(0, '#7a7a6a');
    rg.addColorStop(0.5, '#5a5a4a');
    rg.addColorStop(1, '#3a3a2a');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(sx - rw, sy);
    ctx.quadraticCurveTo(sx - rw, sy - rh * 1.8, sx, sy - rh * 1.5);
    ctx.quadraticCurveTo(sx + rw, sy - rh * 1.8, sx + rw, sy);
    ctx.quadraticCurveTo(sx, sy + rh * 0.3, sx - rw, sy);
    ctx.fill();

    // Heavy moss coverage
    ctx.fillStyle = `rgba(35,75,25,0.45)`;
    ctx.beginPath(); ctx.ellipse(sx - rw * 0.1, sy - rh * 1.1, rw * 0.7, rh * 0.5, -0.1, 0, PI2); ctx.fill();
    ctx.fillStyle = `rgba(45,90,30,0.3)`;
    ctx.beginPath(); ctx.ellipse(sx + rw * 0.3, sy - rh * 0.8, rw * 0.4, rh * 0.3, 0.2, 0, PI2); ctx.fill();

    // Specular
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.ellipse(sx - rw * 0.3, sy - rh * 1.0, rw * 0.2, rh * 0.15, -0.3, 0, PI2); ctx.fill();

  // ==================== STATUE ====================
  } else if (d.kind === 'statue') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, 7, 3, 0, 0, PI2); ctx.fill();

    // Stone pedestal
    ctx.fillStyle = '#6a6a5a';
    ctx.fillRect(sx - 6, sy - 4, 12, 4);
    ctx.fillStyle = '#7a7a6a';
    ctx.fillRect(sx - 5, sy - 6, 10, 3);

    // Figure body
    const fg = ctx.createLinearGradient(sx - 3, sy - 20, sx + 3, sy - 6);
    fg.addColorStop(0, '#8a8a7a');
    fg.addColorStop(1, '#5a5a4a');
    ctx.fillStyle = fg;
    // Torso
    ctx.fillRect(sx - 3, sy - 16, 6, 10);
    // Head
    ctx.beginPath(); ctx.arc(sx, sy - 18, 3, 0, PI2); ctx.fill();
    // Arms
    ctx.fillRect(sx - 5, sy - 14, 2, 6);
    ctx.fillRect(sx + 3, sy - 14, 2, 6);

    // Held object (orb/sword depending on variant)
    if (d.variant < 2) {
      ctx.fillStyle = '#aaa';
      ctx.beginPath(); ctx.arc(sx + 5, sy - 10, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,200,0.15)';
      ctx.beginPath(); ctx.arc(sx + 5, sy - 10, 1, 0, PI2); ctx.fill();
    } else {
      ctx.strokeStyle = '#aaa';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx + 5, sy - 14); ctx.lineTo(sx + 5, sy - 7); ctx.stroke();
    }

    // Moss coverage
    ctx.fillStyle = 'rgba(40,80,30,0.2)';
    ctx.beginPath(); ctx.ellipse(sx, sy - 7, 4, 2, 0, 0, PI2); ctx.fill();

    // Cracks
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.moveTo(sx - 1, sy - 13); ctx.lineTo(sx + 1, sy - 10); ctx.stroke();

  // ==================== VINE CURTAIN ====================
  } else if (d.kind === 'vine_curtain') {
    for (let v = 0; v < 5; v++) {
      const vx = sx + (v - 2) * 4;
      const vLen = 10 + (hash(d.seed, v + 1100) % 10);
      const vSway = Math.sin(G.time * 1.2 + v * 0.6 + d.seed * 0.01) * 2;
      ctx.strokeStyle = `rgba(40,80,30,0.4)`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(vx, sy - 10);
      ctx.quadraticCurveTo(vx + vSway, sy - 10 + vLen * 0.5, vx + vSway * 0.8, sy - 10 + vLen);
      ctx.stroke();
      // Leaves on vines
      for (let lf = 0; lf < 3; lf++) {
        const lfy = sy - 10 + (lf + 1) * vLen / 4;
        ctx.fillStyle = 'rgba(50,100,35,0.4)';
        ctx.beginPath(); ctx.ellipse(vx + vSway * (lf / 3), lfy, 2, 1, 0.5 * (v % 2 ? 1 : -1), 0, PI2); ctx.fill();
      }
    }
  }
}

// Y-sorted rendering: render decorations behind the player (above them on screen)

function renderEntitiesYSorted() {
  const drawList = [];

  // Player
  if (G.player && !(G.player.invincible > 0 && Math.floor(G.player.invincible * 10) % 2 === 0)) {
    drawList.push({ y: G.player.y, type: 'player' });
  }

  // NPCs
  for (const npc of G.entities) {
    if (npc.type === 'npc') drawList.push({ y: npc.y, type: 'npc', ref: npc });
  }

  // Enemies
  for (const e of G.enemies) {
    drawList.push({ y: e.y, type: 'enemy', ref: e });
  }

  // Boss
  if (G.boss) {
    drawList.push({ y: G.boss.y, type: 'boss' });
  }

  // Environment decorations
  for (const d of envDecorations) {
    drawList.push({ y: d.y, type: 'decoration', ref: d });
  }

  // Sort by Y (entities further up = further away = drawn first)
  drawList.sort((a, b) => a.y - b.y);

  for (const item of drawList) {
    if (item.type === 'decoration') renderDecoration(item.ref);
    // other types rendered by their own functions in the main loop
    // we just use this for decorations interleaved with entity depth
  }
}

// Separate function to render decorations behind entities at same Y
function renderDecorationsBelow() {
  const py = G.player?.y || 0;
  for (const d of envDecorations) {
    if (d.y < py) renderDecoration(d);
  }
}

// Render decorations in front of the player (below them on screen)
function renderDecorationsAbove() {
  const py = G.player?.y || 0;
  for (const d of envDecorations) {
    if (d.y >= py) renderDecoration(d);
  }
}


// ============================================================
// RENDERING
// ============================================================
// ============================================================
// ============================================================
// AMBIENT PARTICLES (250+ floating particles)
// ============================================================
// ============================================================
// ENHANCED AMBIENT PARTICLE SYSTEM (250+ particles)
// ============================================================
const ambientParts = [];
let _weatherRain = false;
let _fogPatches = [];

(function initAmbientParts() {
  _weatherRain = Math.random() < 0.10;
  for (let i = 0; i < 280; i++) {
    const r = Math.random();
    let type;
    if (r < 0.08) type = 'firefly';
    else if (r < 0.14) type = 'leaf';
    else if (r < 0.22) type = 'pollen';
    else if (r < 0.28) type = 'bubble';
    else if (r < 0.34) type = 'sparkle';
    else if (r < 0.40) type = 'spore';
    else if (r < 0.46) type = 'ember';
    else if (r < 0.52) type = 'snow';
    else if (r < 0.57) type = 'shadow_wisp';
    else if (r < 0.62) type = 'dandelion';
    else if (r < 0.66) type = 'butterfly';
    else if (r < 0.70) type = 'dragonfly_part';
    else if (r < 0.78) type = 'fog';
    else if (r < 0.86) type = 'rain';
    else type = 'dust';
    ambientParts.push({
      x: Math.random(), y: Math.random(),
      vx: rand(-12, 12), vy: rand(-20, -1),
      size: rand(1.5, 6), life: rand(0, 10), maxLife: rand(6, 16),
      type,
      rot: rand(0, PI2), rotSpeed: rand(-2.5, 2.5),
      phase: rand(0, PI2),
      dirChangeTimer: rand(0, 3),
      trailX: 0, trailY: 0,
      wingPhase: rand(0, PI2),
      colorIdx: Math.floor(rand(0, 5)),
      hoverTimer: rand(0, 5),
      spiralAngle: rand(0, PI2),
      tumbleX: rand(0, PI2), tumbleY: rand(0, PI2),
    });
  }
  for (let i = 0; i < 8; i++) {
    _fogPatches.push({
      x: Math.random(), y: Math.random(),
      vx: rand(-3, 3), vy: rand(-1, 1),
      size: rand(80, 200), alpha: rand(0.03, 0.08),
      phase: rand(0, PI2),
    });
  }
})();

function updateAmbient(dt) {
  const aw = G.area ? G.area.w * TILE : 1000;
  const ah = G.area ? G.area.h * TILE : 800;
  for (const p of ambientParts) {
    p.trailX = p.x;
    p.trailY = p.y;
    p.life += dt;
    p.rot += p.rotSpeed * dt;
    p.tumbleX += dt * 1.8;
    p.tumbleY += dt * 1.3;
    p.wingPhase += dt * 12;
    p.spiralAngle += dt * 0.8;

    if (p.type === 'firefly') {
      p.dirChangeTimer -= dt;
      if (p.dirChangeTimer <= 0) {
        p.vx = rand(-8, 8);
        p.vy = rand(-8, 8);
        p.dirChangeTimer = rand(1, 4);
      }
      p.x += p.vx * dt / aw;
      p.y += p.vy * dt / ah;
    } else if (p.type === 'butterfly') {
      const flutter = Math.sin(G.time * 3 + p.phase) * 0.4;
      p.x += (p.vx * 0.3 + Math.sin(G.time * 0.5 + p.phase) * 4) * dt / aw;
      p.y += (p.vy * 0.15 + flutter * 5) * dt / ah;
    } else if (p.type === 'dragonfly_part') {
      p.hoverTimer -= dt;
      if (p.hoverTimer <= 0) {
        p.vx = rand(-25, 25);
        p.vy = rand(-15, 15);
        p.hoverTimer = rand(0.5, 2.5);
      }
      p.x += p.vx * dt / aw;
      p.y += p.vy * dt / ah;
    } else if (p.type === 'dandelion') {
      p.x += (p.vx * 0.2 + Math.sin(G.time * 0.4 + p.phase) * 3) * dt / aw;
      p.y += (-3 + Math.sin(G.time * 0.6 + p.phase * 2) * 2) * dt / ah;
    } else if (p.type === 'rain') {
      p.x += 15 * dt / aw;
      p.y += 120 * dt / ah;
    } else if (p.type === 'ember') {
      p.x += (p.vx * 0.3 + Math.sin(G.time * 2 + p.phase) * 5) * dt / aw;
      p.y += (-25 - p.life * 3) * dt / ah;
    } else if (p.type === 'snow') {
      p.x += (p.vx * 0.15 + Math.sin(G.time * 0.3 + p.phase) * 4) * dt / aw;
      p.y += 8 * dt / ah;
    } else if (p.type === 'shadow_wisp') {
      p.x += (Math.sin(G.time * 0.7 + p.phase) * 6) * dt / aw;
      p.y += (Math.cos(G.time * 0.5 + p.phase * 1.3) * 4 - 2) * dt / ah;
    } else if (p.type === 'spore') {
      p.x += (p.vx * 0.2 + Math.sin(G.time * 1.2 + p.phase) * 5) * dt / aw;
      p.y += (-6 + Math.sin(G.time + p.phase * 2) * 3) * dt / ah;
    } else if (p.type === 'pollen') {
      const spiral = p.spiralAngle;
      p.x += (p.vx * 0.15 + Math.cos(spiral) * 3) * dt / aw;
      p.y += (p.vy * 0.1 + Math.sin(spiral) * 2) * dt / ah;
    } else if (p.type === 'fog') {
      p.x += p.vx * 0.02 * dt / aw;
      p.y += p.vy * 0.01 * dt / ah;
    } else {
      p.x += p.vx * dt / aw;
      p.y += p.vy * dt / ah;
    }

    if (p.life > p.maxLife || p.y < -0.1 || p.y > 1.15) {
      p.x = Math.random();
      p.y = p.type === 'rain' || p.type === 'snow' || p.type === 'dust' ? -0.02 : (p.type === 'ember' ? 1.05 : 1.1);
      p.life = 0;
      p.maxLife = rand(6, 16);
      p.dirChangeTimer = rand(0.5, 3);
    }
    if (p.x < -0.08) p.x = 1.08;
    if (p.x > 1.08) p.x = -0.08;
  }
  for (const fp of _fogPatches) {
    fp.x += fp.vx * 0.005 * dt;
    fp.y += fp.vy * 0.003 * dt;
    if (fp.x < -0.3) fp.x = 1.3;
    if (fp.x > 1.3) fp.x = -0.3;
    if (fp.y < -0.2) fp.y = 1.2;
    if (fp.y > 1.2) fp.y = -0.2;
  }
}

// ============================================================
// ENHANCED AMBIENT RENDERING
// ============================================================

// seeded noise for tile detail
function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return (h ^ (h >> 16)) & 0xffff; }
function noiseAt(x, y) { return (hash(x, y) & 0xff) / 255; }

// ============================================================
// 3D-STYLE TILE RENDERING
// ============================================================
const WALL_HEIGHT = 22;
const SHADOW_LEN = 12;
const LIGHT_DIR_X = 0.4;  // directional light from top-left
const LIGHT_DIR_Y = 0.6;

function renderTiles() {
  if (!G.area) return;
  const th = G.area.theme;
  const t = THEMES[th] || THEMES.forest;
  const startX = Math.max(0, Math.floor(G.camera.x / TILE) - 1);
  const startY = Math.max(0, Math.floor(G.camera.y / TILE) - 1);
  const endX = Math.min(startX + Math.ceil(canvas.width / TILE) + 3, G.area.w);
  const endY = Math.min(startY + Math.ceil(canvas.height / TILE) + 3, G.area.h);

  // Pre-parse theme colors once per frame
  const pathR = parseInt(t.path.slice(1, 3), 16), pathG = parseInt(t.path.slice(3, 5), 16), pathB = parseInt(t.path.slice(5, 7), 16);
  const gndR = parseInt(t.ground.slice(1, 3), 16), gndG = parseInt(t.ground.slice(3, 5), 16), gndB = parseInt(t.ground.slice(5, 7), 16);
  const gnd2R = parseInt(t.ground2.slice(1, 3), 16), gnd2G = parseInt(t.ground2.slice(3, 5), 16), gnd2B = parseInt(t.ground2.slice(5, 7), 16);
  const wr = parseInt(t.wall.slice(1, 3), 16), wg = parseInt(t.wall.slice(3, 5), 16), wb = parseInt(t.wall.slice(5, 7), 16);
  const tr2 = parseInt(t.wallTop.slice(1, 3), 16), tg2 = parseInt(t.wallTop.slice(3, 5), 16), tb2 = parseInt(t.wallTop.slice(5, 7), 16);

  // Wind parameters
  const windBase = G.time * 1.8;
  const windGust = Math.sin(G.time * 0.4) * 0.5 + 0.5;

  // --- Pass 1: ground, water, paths ---
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const tile = G.area.tiles[y]?.[x] ?? 1;
      if (tile === 1) continue;
      const sx = Math.floor(x * TILE - G.camera.x);
      const sy = Math.floor(y * TILE - G.camera.y);
      const n = noiseAt(x, y);
      const n2 = noiseAt(x + 100, y + 100);
      const n3 = noiseAt(x + 200, y + 200);
      const wallAbove = (G.area.tiles[y - 1]?.[x] === 1);
      const wallBelow = (G.area.tiles[y + 1]?.[x] === 1);
      const wallLeft = (G.area.tiles[y]?.[x - 1] === 1);
      const wallRight = (G.area.tiles[y]?.[x + 1] === 1);

      // ========== WATER TILES ==========
      if (tile === 2) {
        // 5-layer wave system
        const w1 = Math.sin(G.time * 1.5 + x * 0.8 + y * 0.6) * 0.12;
        const w2 = Math.sin(G.time * 2.1 + x * 1.2 - y * 0.4) * 0.08;
        const w3 = Math.sin(G.time * 0.8 + x * 0.3 + y * 1.1) * 0.06;
        const w4 = Math.sin(G.time * 3.2 + x * 2.0 + y * 0.2) * 0.04;
        const w5 = Math.sin(G.time * 0.5 - x * 0.5 + y * 1.5) * 0.03;
        const wave = w1 + w2 + w3 + w4 + w5;
        const depth = 0.5 + n * 0.5;

        // Deep water gradient base
        const adjLeft = G.area.tiles[y]?.[x - 1]; const adjRight = G.area.tiles[y]?.[x + 1];
        const adjUp = G.area.tiles[y - 1]?.[x]; const adjDown = G.area.tiles[y + 1]?.[x];
        const edgeDist = Math.min(
          adjLeft === 2 ? 1 : 0.3, adjRight === 2 ? 1 : 0.3,
          adjUp === 2 ? 1 : 0.3, adjDown === 2 ? 1 : 0.3
        );
        const depthMul = 0.6 + edgeDist * 0.4;
        const bR = Math.floor(clamp(12 + wave * 25 * depth * depthMul, 0, 60));
        const bG = Math.floor(clamp(40 + n * 20 + wave * 40 * depth * depthMul, 20, 100));
        const bB = Math.floor(clamp(85 + n * 35 + w2 * 25 + (1 - depthMul) * 30, 50, 160));
        ctx.fillStyle = `rgb(${bR},${bG},${bB})`;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

        // Underwater stones visible through transparency
        if (hash(x * 173, y * 179) % 6 === 0) {
          const stX = sx + (hash(x * 181, y * 191) % (TILE - 8)) + 4;
          const stY = sy + (hash(x * 191, y * 181) % (TILE - 8)) + 4;
          const stR = 3 + (hash(x * 193, y * 197) % 3);
          ctx.fillStyle = `rgba(${bR + 15},${bG + 10},${bB - 10},0.3)`;
          ctx.beginPath(); ctx.ellipse(stX, stY, stR, stR * 0.6, hash(x, y) * 0.01, 0, PI2); ctx.fill();
          ctx.fillStyle = `rgba(${bR + 25},${bG + 20},${bB},0.15)`;
          ctx.beginPath(); ctx.ellipse(stX - 1, stY - 1, stR * 0.5, stR * 0.3, 0, 0, PI2); ctx.fill();
        }

        // Caustic network — connected sin/cos interference lines
        ctx.strokeStyle = `rgba(140,220,255,${0.06 + wave * 0.12})`;
        ctx.lineWidth = 0.8;
        for (let ci = 0; ci < 4; ci++) {
          const phase = ci * 1.57 + G.time * (0.8 + ci * 0.3);
          ctx.beginPath();
          for (let step = 0; step < 6; step++) {
            const t2 = step / 5;
            const cx2 = sx + t2 * TILE + Math.sin(phase + t2 * 4 + y * 0.5) * 6;
            const cy2 = sy + (ci / 4) * TILE + Math.cos(phase + t2 * 3 + x * 0.5) * 5;
            if (step === 0) ctx.moveTo(cx2, cy2); else ctx.lineTo(cx2, cy2);
          }
          ctx.stroke();
        }

        // Bright specular caustic spots
        for (let sp = 0; sp < 2; sp++) {
          const specPhase = G.time * (2.5 + sp) + x * (3 + sp * 2) + y * (2 - sp);
          const specX = sx + 8 + sp * 14 + Math.sin(specPhase) * 8;
          const specY = sy + 8 + sp * 12 + Math.cos(specPhase * 0.7) * 8;
          const specA = Math.max(0, Math.sin(specPhase * 1.5)) * 0.2 * depth;
          if (specA > 0.03) {
            ctx.fillStyle = `rgba(220,245,255,${specA})`;
            ctx.beginPath(); ctx.arc(specX, specY, 2.5 - sp * 0.5, 0, PI2); ctx.fill();
          }
        }

        // Shore foam with individual bubbles
        const foamBase = 0.25 + Math.sin(G.time * 2 + x + y) * 0.1;
        const drawShore = (edgeX, edgeY, edgeW, edgeH, adj) => {
          if (adj !== undefined && adj !== 2) {
            // Foam band
            const fg = ctx.createLinearGradient(
              edgeW > edgeH ? edgeX : edgeX, edgeW > edgeH ? edgeY : edgeY,
              edgeW > edgeH ? edgeX : edgeX + edgeW, edgeW > edgeH ? edgeY + edgeH : edgeY
            );
            fg.addColorStop(0, `rgba(200,235,250,${foamBase * 0.8})`);
            fg.addColorStop(0.5, `rgba(180,220,240,${foamBase * 0.5})`);
            fg.addColorStop(1, `rgba(160,210,235,0)`);
            ctx.fillStyle = fg;
            ctx.fillRect(edgeX, edgeY, edgeW, edgeH);
            // Individual foam bubbles
            for (let fb = 0; fb < 3; fb++) {
              const fbx = edgeX + (hash(x * 199 + fb, y * 211) % Math.max(1, edgeW));
              const fby = edgeY + (hash(x * 211 + fb, y * 199) % Math.max(1, edgeH));
              const fbr = 0.8 + (hash(x + fb * 7, y + fb * 11) % 3) * 0.3;
              const fbAlpha = foamBase * (0.4 + Math.sin(G.time * 4 + fb * 2.1 + x) * 0.3);
              ctx.fillStyle = `rgba(230,245,255,${clamp(fbAlpha, 0, 1)})`;
              ctx.beginPath(); ctx.arc(fbx, fby, fbr, 0, PI2); ctx.fill();
            }
          }
        };
        drawShore(sx, sy, 5, TILE, adjLeft);
        drawShore(sx + TILE - 5, sy, 5, TILE, adjRight);
        drawShore(sx, sy, TILE, 5, adjUp);
        drawShore(sx, sy + TILE - 5, TILE, 5, adjDown);

        // Animated reed/cattail silhouettes at water edges
        if ((adjLeft !== undefined && adjLeft !== 2) || (adjUp !== undefined && adjUp !== 2)) {
          const reedX = (adjLeft !== undefined && adjLeft !== 2) ? sx + 2 : sx + (hash(x * 223, y * 227) % 20);
          const reedY = sy + TILE - 3;
          const reedH = 10 + (hash(x * 229, y * 233) % 6);
          const reedSway = Math.sin(G.time * 1.2 + reedX * 0.03) * 2;
          ctx.strokeStyle = 'rgba(40,70,25,0.5)';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(reedX, reedY);
          ctx.quadraticCurveTo(reedX + reedSway * 0.5, reedY - reedH * 0.5, reedX + reedSway, reedY - reedH);
          ctx.stroke();
          // Cattail head
          ctx.fillStyle = 'rgba(90,60,30,0.5)';
          ctx.beginPath(); ctx.ellipse(reedX + reedSway, reedY - reedH - 2, 1.5, 3, 0, 0, PI2); ctx.fill();
        }

        // Lily pads with 3D shading, veins, and rare frog
        if ((th === 'forest' || th === 'hill' || th === 'treetop') && hash(x * 71, y * 73) % 5 === 0) {
          const lpx = sx + 8 + (hash(x * 79, y * 83) % 16);
          const lpy = sy + 8 + (hash(x * 83, y * 79) % 16);
          const lpBob = Math.sin(G.time * 1.2 + x * 2 + y) * 1.5;
          const lpAng = (hash(x, y) % 100) * 0.0628;
          const lpR = 5 + (hash(x * 237, y * 241) % 2);
          // Pad shadow on water
          ctx.fillStyle = `rgba(10,30,20,0.2)`;
          ctx.beginPath(); ctx.ellipse(lpx + 1, lpy + lpBob + 1, lpR, lpR * 0.7, lpAng, 0, PI2); ctx.fill();
          // Pad body gradient
          const lpGrad = ctx.createRadialGradient(lpx - 1, lpy + lpBob - 1, 1, lpx, lpy + lpBob, lpR);
          lpGrad.addColorStop(0, 'rgba(70,140,50,0.75)');
          lpGrad.addColorStop(0.6, 'rgba(45,110,35,0.7)');
          lpGrad.addColorStop(1, 'rgba(30,80,25,0.6)');
          ctx.fillStyle = lpGrad;
          ctx.beginPath(); ctx.ellipse(lpx, lpy + lpBob, lpR, lpR * 0.7, lpAng, 0, PI2); ctx.fill();
          // Vein lines
          ctx.strokeStyle = 'rgba(25,65,18,0.4)';
          ctx.lineWidth = 0.4;
          for (let v = 0; v < 4; v++) {
            const va = lpAng + v * 0.8 - 1.2;
            ctx.beginPath(); ctx.moveTo(lpx, lpy + lpBob);
            ctx.lineTo(lpx + Math.cos(va) * lpR * 0.8, lpy + lpBob + Math.sin(va) * lpR * 0.5);
            ctx.stroke();
          }
          // Specular highlight
          ctx.fillStyle = 'rgba(180,230,160,0.2)';
          ctx.beginPath(); ctx.ellipse(lpx - 1.5, lpy + lpBob - 1, lpR * 0.35, lpR * 0.2, lpAng - 0.3, 0, PI2); ctx.fill();
          // Rare frog sitting on pad
          if (hash(x * 251, y * 257) % 15 === 0) {
            const frogBob = Math.sin(G.time * 0.5 + x * 3) * 0.5;
            ctx.fillStyle = 'rgba(60,120,40,0.8)';
            ctx.beginPath(); ctx.ellipse(lpx, lpy + lpBob - 2 + frogBob, 2.5, 2, 0, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(80,150,50,0.6)';
            ctx.beginPath(); ctx.arc(lpx, lpy + lpBob - 3.5 + frogBob, 1.5, 0, PI2); ctx.fill();
            ctx.fillStyle = '#222';
            ctx.beginPath(); ctx.arc(lpx - 0.8, lpy + lpBob - 4 + frogBob, 0.5, 0, PI2); ctx.fill();
            ctx.beginPath(); ctx.arc(lpx + 0.8, lpy + lpBob - 4 + frogBob, 0.5, 0, PI2); ctx.fill();
          }
        }

        // Fish with actual bodies (not just shadows)
        if (hash(x * 89, y * 97) % 10 === 0) {
          const fishT = G.time * 0.6 + hash(x, y) * 0.01;
          const fishX = sx + ((fishT * 22 + hash(x * 101, y) * 0.1) % (TILE + 10)) - 5;
          const fishY = sy + 8 + (hash(x * 103, y * 107) % 14);
          const fishDir = (hash(x * 109, y * 113) % 2) ? 1 : -1;
          const fishLen = 5 + (hash(x * 127, y * 131) % 3);
          const tailWag = Math.sin(G.time * 6 + hash(x, y)) * 2;
          // Fish body shadow underneath
          ctx.fillStyle = `rgba(5,15,30,0.15)`;
          ctx.beginPath();
          ctx.ellipse(fishX, fishY + 2, fishLen, fishLen * 0.35, 0, 0, PI2);
          ctx.fill();
          // Fish body with color
          const fishCols = ['rgba(180,140,60,0.4)', 'rgba(120,160,80,0.4)', 'rgba(200,120,60,0.35)'];
          ctx.fillStyle = fishCols[hash(x * 137, y * 139) % fishCols.length];
          ctx.beginPath();
          ctx.moveTo(fishX + fishLen * fishDir, fishY);
          ctx.quadraticCurveTo(fishX, fishY - fishLen * 0.4, fishX - fishLen * fishDir, fishY);
          ctx.quadraticCurveTo(fishX, fishY + fishLen * 0.4, fishX + fishLen * fishDir, fishY);
          ctx.fill();
          // Tail fin
          ctx.beginPath();
          ctx.moveTo(fishX - fishLen * fishDir, fishY);
          ctx.lineTo(fishX - (fishLen + 3) * fishDir, fishY - 2 + tailWag);
          ctx.lineTo(fishX - (fishLen + 3) * fishDir, fishY + 2 + tailWag);
          ctx.closePath(); ctx.fill();
          // Eye
          ctx.fillStyle = 'rgba(10,20,30,0.3)';
          ctx.beginPath(); ctx.arc(fishX + (fishLen * 0.5) * fishDir, fishY - 0.5, 0.8, 0, PI2); ctx.fill();
        }

        // Water bugs skating on surface
        if (hash(x * 263, y * 269) % 20 === 0) {
          const bugT = G.time * 1.5 + hash(x, y) * 0.02;
          const bugX = sx + 16 + Math.sin(bugT) * 10;
          const bugY = sy + 16 + Math.cos(bugT * 0.7) * 8;
          ctx.fillStyle = 'rgba(40,40,30,0.3)';
          ctx.beginPath(); ctx.ellipse(bugX, bugY, 2, 1, 0, 0, PI2); ctx.fill();
          // Leg ripples
          for (let leg = 0; leg < 4; leg++) {
            const la = leg * 1.57;
            const lx = bugX + Math.cos(la) * 3;
            const ly = bugY + Math.sin(la) * 2;
            ctx.strokeStyle = 'rgba(180,220,250,0.15)';
            ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.arc(lx, ly, 1.5 + Math.sin(G.time * 3 + leg) * 0.5, 0, PI2); ctx.stroke();
          }
        }

        // Floating debris (sticks, leaves, flower petals)
        if (hash(x * 271, y * 277) % 8 === 0) {
          const dbT = G.time * 0.3 + hash(x * 281, y * 283) * 0.01;
          const dbX = sx + ((dbT * 15) % TILE);
          const dbY = sy + 10 + (hash(x * 293, y * 307) % 14) + Math.sin(G.time * 1.2 + x) * 1.5;
          const dbType = hash(x * 311, y * 313) % 3;
          if (dbType === 0) {
            // Floating stick
            ctx.strokeStyle = 'rgba(100,70,30,0.35)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(dbX - 3, dbY); ctx.lineTo(dbX + 3, dbY + 0.5); ctx.stroke();
          } else if (dbType === 1) {
            // Floating leaf
            ctx.fillStyle = 'rgba(60,100,30,0.3)';
            ctx.beginPath(); ctx.ellipse(dbX, dbY, 2, 1, G.time * 0.5, 0, PI2); ctx.fill();
          } else {
            // Flower petal
            ctx.fillStyle = 'rgba(220,160,180,0.25)';
            ctx.beginPath(); ctx.ellipse(dbX, dbY, 1.5, 0.8, G.time * 0.3 + x, 0, PI2); ctx.fill();
          }
        }

        // Underwater vegetation (wavy green strands)
        if (hash(x * 109, y * 113) % 3 === 0) {
          const strandCount = 3 + (hash(x * 127, y * 131) % 3);
          for (let s = 0; s < strandCount; s++) {
            const stX = sx + 3 + s * 7 + (hash(x + s * 137, y) % 6);
            const stSway = Math.sin(G.time * 1.5 + stX * 0.05 + s) * 3.5;
            const stH = 7 + (hash(x + s, y + s * 3) % 6);
            const stGreen = 60 + (hash(x * 3 + s, y * 5) % 40);
            ctx.strokeStyle = `rgba(25,${stGreen},35,0.35)`;
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(stX, sy + TILE - 1);
            ctx.bezierCurveTo(stX + stSway * 0.3, sy + TILE - stH * 0.3, stX + stSway * 0.7, sy + TILE - stH * 0.6, stX + stSway, sy + TILE - 1 - stH);
            ctx.stroke();
            // Leaf at tip
            if (hash(x + s * 317, y + s) % 3 === 0) {
              ctx.fillStyle = `rgba(30,${stGreen + 15},40,0.25)`;
              ctx.beginPath(); ctx.ellipse(stX + stSway, sy + TILE - 1 - stH, 2, 1, stSway * 0.1, 0, PI2); ctx.fill();
            }
          }
        }

        // Surface sparkles (multiple)
        for (let sk = 0; sk < 2; sk++) {
          const sparkle = Math.sin(G.time * (5 + sk * 2) + x * (17 + sk * 3) + y * (13 - sk * 2));
          if (sparkle > 0.9) {
            const spx = sx + (hash(x * (139 + sk * 10), y * (149 + sk * 10)) % TILE);
            const spy = sy + (hash(x * (149 + sk * 10), y * (139 + sk * 10)) % TILE);
            const spAlpha = (sparkle - 0.9) * 7;
            ctx.fillStyle = `rgba(255,255,255,${clamp(spAlpha, 0, 0.6)})`;
            ctx.beginPath(); ctx.arc(spx, spy, 1.2, 0, PI2); ctx.fill();
            // Cross sparkle shape
            ctx.strokeStyle = `rgba(255,255,255,${clamp(spAlpha * 0.5, 0, 0.3)})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.moveTo(spx - 2, spy); ctx.lineTo(spx + 2, spy); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(spx, spy - 2); ctx.lineTo(spx, spy + 2); ctx.stroke();
          }
        }

        // Reflection of door glow (if door tile is adjacent)
        if (adjLeft === 4 || adjRight === 4 || adjUp === 4 || adjDown === 4) {
          const refAlpha = 0.06 + Math.sin(G.time * 1.5) * 0.02;
          ctx.fillStyle = `rgba(255,200,100,${refAlpha})`;
          ctx.fillRect(sx, sy, TILE, TILE);
        }

        continue;
      }

      // ========== GROUND & PATH BASE ==========
      const checker = (x + y) % 2;
      let baseR, baseG, baseB;
      if (tile === 3) {
        baseR = pathR; baseG = pathG; baseB = pathB;
      } else {
        baseR = checker ? gndR : gnd2R;
        baseG = checker ? gndG : gnd2G;
        baseB = checker ? gndB : gnd2B;
      }

      // Terrain normal-map simulation: per-pixel heightfield shading
      const vary = (n - 0.5) * 12;
      const nLeft = noiseAt(x - 1, y), nRight = noiseAt(x + 1, y);
      const nUp = noiseAt(x, y - 1), nDown = noiseAt(x, y + 1);
      const nDx = (nRight - nLeft) * 0.5;
      const nDy = (nDown - nUp) * 0.5;
      const normalLight = clamp(0.5 + nDx * LIGHT_DIR_X * 15 + nDy * LIGHT_DIR_Y * 15, 0.3, 1.0);
      const litR = clamp((baseR + vary) * normalLight, 0, 255) | 0;
      const litG = clamp((baseG + vary) * normalLight, 0, 255) | 0;
      const litB = clamp((baseB + vary) * normalLight, 0, 255) | 0;
      ctx.fillStyle = `rgb(${litR},${litG},${litB})`;
      ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

      // Subtle terrain bump texture overlay (3-4 noise samples blended)
      for (let bn = 0; bn < 3; bn++) {
        const bx = sx + (hash(x * (41 + bn * 7), y * (43 + bn * 11)) % TILE);
        const by = sy + (hash(x * (47 + bn * 11), y * (53 + bn * 7)) % TILE);
        const bumpN = noiseAt(x * 3 + bn, y * 3 + bn);
        const bumpAlpha = bumpN > 0.5 ? (bumpN - 0.5) * 0.08 : 0;
        if (bumpAlpha > 0.01) {
          ctx.fillStyle = `rgba(255,255,220,${bumpAlpha})`;
          ctx.beginPath(); ctx.arc(bx, by, 2 + bn, 0, PI2); ctx.fill();
        }
      }

      // Ground cracks with shadowed depth
      if (hash(x * 331, y * 337) % 12 === 0 && (tile === 0 || tile === 5)) {
        const crX = sx + (hash(x * 347, y * 349) % (TILE - 8)) + 4;
        const crY = sy + (hash(x * 353, y * 359) % (TILE - 8)) + 4;
        ctx.strokeStyle = `rgba(0,0,0,0.12)`;
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(crX, crY);
        const crLen = 4 + (hash(x * 367, y * 373) % 6);
        const crAng = hash(x * 379, y * 383) * 0.001;
        ctx.bezierCurveTo(
          crX + Math.cos(crAng) * crLen * 0.3, crY + Math.sin(crAng) * crLen * 0.3 + 1,
          crX + Math.cos(crAng) * crLen * 0.7, crY + Math.sin(crAng) * crLen * 0.7 - 0.5,
          crX + Math.cos(crAng) * crLen, crY + Math.sin(crAng) * crLen
        );
        ctx.stroke();
        // Shadow inside crack
        ctx.strokeStyle = `rgba(0,0,0,0.06)`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // ========== GROUND DETAIL (type 0, 5) ==========
      if (tile === 0 || tile === 5) {

        // Dense grass blades (10-15 per tile) with multi-segment bezier, variable thickness
        const grassCount = 10 + (hash(x * 2, y * 3) % 6);
        for (let g = 0; g < grassCount; g++) {
          const gx = sx + (hash(x * 7 + g, y * 13) % TILE);
          const gy = sy + (hash(x * 11 + g, y * 7) % (TILE - 2)) + 2;
          const windPhase = windBase + gx * 0.03 + g * 0.5;
          const sway = (Math.sin(windPhase) * 2.8 + Math.sin(windPhase * 2.3 + 1.2) * 1.2) * (1 + windGust * 0.4);
          const h = 4 + (hash(x + g, y + g) % 8);
          const gShade = (hash(x * 3 + g, y * 5 + g) % 40) - 20;
          const thickness = 0.8 + (hash(x + g * 3, y + g * 5) % 3) * 0.4;

          // Grass color variation per blade
          const gR = clamp(baseR - 15 + gShade, 0, 255);
          const gG2 = clamp(baseG + 25 + gShade, 0, 255);
          const gB2 = clamp(baseB - 10 + (hash(x + g * 11, y + g * 13) % 10), 0, 255);

          ctx.strokeStyle = `rgba(${gR},${gG2},${gB2},0.75)`;
          ctx.lineWidth = thickness;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          // Multi-segment bezier (3 control points for natural curve)
          const midX1 = gx + sway * 0.2;
          const midY1 = gy - h * 0.33;
          const midX2 = gx + sway * 0.6;
          const midY2 = gy - h * 0.66;
          const tipX = gx + sway * 1.4;
          const tipY = gy - h;
          ctx.bezierCurveTo(midX1, midY1, midX2, midY2, tipX, tipY);
          ctx.stroke();

          // Bent tip (drooping end)
          if (h > 7) {
            ctx.strokeStyle = `rgba(${gR},${gG2 + 10},${gB2},0.5)`;
            ctx.lineWidth = thickness * 0.5;
            ctx.beginPath(); ctx.moveTo(tipX, tipY);
            ctx.quadraticCurveTo(tipX + sway * 0.3, tipY + 0.5, tipX + sway * 0.5, tipY + 2);
            ctx.stroke();
          }

          // Dew drop on some blades (catching light)
          if (g % 5 === 0 && hash(x * 389 + g, y * 397) % 4 === 0) {
            const dewX = gx + sway * 0.4;
            const dewY = gy - h * 0.5;
            ctx.fillStyle = 'rgba(200,230,255,0.4)';
            ctx.beginPath(); ctx.arc(dewX, dewY, 0.8, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            ctx.beginPath(); ctx.arc(dewX - 0.3, dewY - 0.3, 0.3, 0, PI2); ctx.fill();
          }
        }

        // Clover patches (3-leaf clusters)
        if (hash(x * 401, y * 409) % 10 === 0) {
          const clX = sx + (hash(x * 419, y * 421) % (TILE - 8)) + 4;
          const clY = sy + (hash(x * 431, y * 433) % (TILE - 8)) + 4;
          ctx.fillStyle = `rgba(35,${80 + (hash(x, y) % 20)},25,0.5)`;
          for (let cl = 0; cl < 3; cl++) {
            const ca = cl * 2.09 - 0.5;
            ctx.beginPath(); ctx.ellipse(clX + Math.cos(ca) * 2, clY + Math.sin(ca) * 2, 1.8, 1.2, ca, 0, PI2); ctx.fill();
          }
          // 4-leaf clover (very rare)
          if (hash(x * 439, y * 443) % 50 === 0) {
            ctx.beginPath(); ctx.ellipse(clX + Math.cos(3.6) * 2, clY + Math.sin(3.6) * 2, 1.8, 1.2, 3.6, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,100,0.15)'; // Lucky glow
            ctx.beginPath(); ctx.arc(clX, clY, 4, 0, PI2); ctx.fill();
          }
        }

        // Dandelions with seed heads
        if (hash(x * 449, y * 457) % 15 === 0) {
          const dnX = sx + (hash(x * 461, y * 463) % (TILE - 6)) + 3;
          const dnY = sy + (hash(x * 467, y * 479) % (TILE - 6)) + 3;
          const dnH = 5 + (hash(x * 487, y * 491) % 3);
          const dnSway = Math.sin(G.time * 1.5 + dnX * 0.05) * 1.5;
          // Stem
          ctx.strokeStyle = 'rgba(80,110,40,0.5)';
          ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.moveTo(dnX, dnY);
          ctx.quadraticCurveTo(dnX + dnSway * 0.5, dnY - dnH * 0.5, dnX + dnSway, dnY - dnH);
          ctx.stroke();
          // Seed head (fluffy ball)
          const headX = dnX + dnSway, headY = dnY - dnH;
          ctx.fillStyle = 'rgba(230,230,220,0.4)';
          ctx.beginPath(); ctx.arc(headX, headY, 2.5, 0, PI2); ctx.fill();
          // Individual seeds radiating out
          ctx.strokeStyle = 'rgba(240,240,230,0.25)';
          ctx.lineWidth = 0.3;
          for (let sd = 0; sd < 6; sd++) {
            const sa = sd * 1.05;
            ctx.beginPath(); ctx.moveTo(headX, headY);
            ctx.lineTo(headX + Math.cos(sa) * 3, headY + Math.sin(sa) * 3);
            ctx.stroke();
          }
        }

        // Wild berries
        if (hash(x * 499, y * 503) % 18 === 0) {
          const brX = sx + (hash(x * 509, y * 521) % (TILE - 6)) + 3;
          const brY = sy + (hash(x * 523, y * 541) % (TILE - 6)) + 3;
          const berryCols = th === 'mushroom' ? ['rgba(140,40,120,0.6)', 'rgba(160,50,140,0.5)'] :
                            th === 'shadow' ? ['rgba(50,30,70,0.6)', 'rgba(60,20,80,0.5)'] :
                            ['rgba(180,30,30,0.6)', 'rgba(140,25,25,0.5)'];
          for (let br = 0; br < 2 + (hash(x * 547, y * 557) % 2); br++) {
            const bOff = (br - 1) * 2.5;
            ctx.fillStyle = berryCols[br % berryCols.length];
            ctx.beginPath(); ctx.arc(brX + bOff, brY, 1.5, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.beginPath(); ctx.arc(brX + bOff - 0.4, brY - 0.5, 0.5, 0, PI2); ctx.fill();
          }
        }

        // Ant trail (line of tiny dots crossing tile)
        if (hash(x * 563, y * 569) % 25 === 0) {
          const atY = sy + (hash(x * 571, y * 577) % (TILE - 4)) + 2;
          ctx.fillStyle = 'rgba(30,20,10,0.25)';
          const antOffset = (G.time * 8 + hash(x, y) * 0.5) % 4;
          for (let a = 0; a < 8; a++) {
            const ax = sx + (a * 4 + antOffset) % TILE;
            ctx.beginPath(); ctx.arc(ax, atY + Math.sin(a * 0.8) * 1, 0.6, 0, PI2); ctx.fill();
          }
        }

        // Theme-specific ground detail
        if (th === 'forest' || th === 'treetop') {
          // Fallen acorns
          if (hash(x * 587, y * 593) % 14 === 0) {
            const acX = sx + (hash(x * 599, y * 601) % (TILE - 4)) + 2;
            const acY = sy + (hash(x * 607, y * 613) % (TILE - 4)) + 2;
            ctx.fillStyle = 'rgba(140,90,30,0.5)';
            ctx.beginPath(); ctx.ellipse(acX, acY, 1.5, 2, 0.3, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(100,70,25,0.5)';
            ctx.beginPath(); ctx.ellipse(acX, acY - 1.5, 2, 1, 0, 0, Math.PI); ctx.fill();
          }
          // Pine needles scattered
          if (hash(x * 617, y * 619) % 6 === 0) {
            ctx.strokeStyle = 'rgba(90,70,30,0.3)';
            ctx.lineWidth = 0.5;
            for (let pn = 0; pn < 3; pn++) {
              const pnx = sx + (hash(x * 631 + pn, y * 641) % TILE);
              const pny = sy + (hash(x * 643 + pn, y * 647) % TILE);
              const pna = (hash(x + pn * 653, y + pn * 659) % 100) * 0.0628;
              ctx.beginPath(); ctx.moveTo(pnx, pny);
              ctx.lineTo(pnx + Math.cos(pna) * 3, pny + Math.sin(pna) * 3);
              ctx.stroke();
            }
          }
        }
        if (th === 'mushroom') {
          // Glowing spores
          if (hash(x * 661, y * 673) % 7 === 0) {
            const spCount = 2 + (hash(x * 677, y * 683) % 2);
            for (let sp = 0; sp < spCount; sp++) {
              const spx = sx + (hash(x * 691 + sp, y * 701) % TILE);
              const spy = sy + (hash(x * 709 + sp, y * 719) % TILE);
              const spPulse = 0.2 + Math.sin(G.time * 3 + sp * 2 + x) * 0.15;
              const spGrad = ctx.createRadialGradient(spx, spy, 0, spx, spy, 4);
              spGrad.addColorStop(0, `rgba(200,100,255,${spPulse})`);
              spGrad.addColorStop(1, `rgba(200,100,255,0)`);
              ctx.fillStyle = spGrad;
              ctx.fillRect(spx - 4, spy - 4, 8, 8);
              ctx.fillStyle = `rgba(220,140,255,${spPulse * 1.5})`;
              ctx.beginPath(); ctx.arc(spx, spy, 0.8, 0, PI2); ctx.fill();
            }
          }
        }
        if (th === 'crystal') {
          // Ice crystals on ground
          if (hash(x * 727, y * 733) % 9 === 0) {
            const icX = sx + (hash(x * 739, y * 743) % (TILE - 6)) + 3;
            const icY = sy + (hash(x * 751, y * 757) % (TILE - 6)) + 3;
            const shimmer = 0.15 + Math.sin(G.time * 2.5 + x * 3 + y) * 0.1;
            ctx.strokeStyle = `rgba(140,210,255,${shimmer})`;
            ctx.lineWidth = 0.8;
            for (let ic = 0; ic < 3; ic++) {
              const ica = ic * 1.05 + (hash(x + ic, y) % 100) * 0.01;
              const icl = 2 + (hash(x * 761 + ic, y * 769) % 3);
              ctx.beginPath(); ctx.moveTo(icX, icY);
              ctx.lineTo(icX + Math.cos(ica) * icl, icY + Math.sin(ica) * icl);
              ctx.stroke();
            }
            ctx.fillStyle = `rgba(180,230,255,${shimmer * 0.8})`;
            ctx.beginPath(); ctx.arc(icX, icY, 1, 0, PI2); ctx.fill();
          }
        }
        if (th === 'shadow') {
          // Dried/dead leaves
          if (hash(x * 773, y * 787) % 8 === 0) {
            const dlX = sx + (hash(x * 797, y * 809) % (TILE - 4)) + 2;
            const dlY = sy + (hash(x * 811, y * 821) % (TILE - 4)) + 2;
            const dlAng = hash(x * 823, y * 827) * 0.001;
            ctx.fillStyle = 'rgba(60,45,30,0.4)';
            ctx.beginPath(); ctx.ellipse(dlX, dlY, 2.5, 1.5, dlAng, 0, PI2); ctx.fill();
            ctx.strokeStyle = 'rgba(40,30,20,0.3)';
            ctx.lineWidth = 0.3;
            ctx.beginPath(); ctx.moveTo(dlX - 2, dlY); ctx.lineTo(dlX + 2, dlY); ctx.stroke();
          }
        }

        // Earthworm holes (small dark circles with dirt ring)
        if (hash(x * 829, y * 839) % 20 === 0) {
          const ewX = sx + (hash(x * 853, y * 857) % (TILE - 6)) + 3;
          const ewY = sy + (hash(x * 859, y * 863) % (TILE - 6)) + 3;
          ctx.fillStyle = `rgba(${baseR + 15},${baseG + 10},${baseB + 5},0.4)`;
          ctx.beginPath(); ctx.arc(ewX, ewY, 2.5, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.2)';
          ctx.beginPath(); ctx.arc(ewX, ewY, 1.5, 0, PI2); ctx.fill();
        }

        // Root systems crossing tiles (thick organic bezier curves)
        if (hash(x * 877, y * 881) % 15 === 0 && (th === 'forest' || th === 'treetop' || th === 'greattree')) {
          const rtX1 = sx + (hash(x * 883, y * 887) % 8);
          const rtY1 = sy + (hash(x * 907, y * 911) % TILE);
          const rtX2 = sx + TILE - (hash(x * 919, y * 929) % 8);
          const rtY2 = sy + (hash(x * 937, y * 941) % TILE);
          ctx.strokeStyle = `rgba(${baseR + 20},${baseG - 5},${baseB - 5},0.3)`;
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(rtX1, rtY1);
          ctx.bezierCurveTo(sx + TILE * 0.3, rtY1 + 3, sx + TILE * 0.7, rtY2 - 3, rtX2, rtY2);
          ctx.stroke();
          // Root texture lines
          ctx.strokeStyle = `rgba(0,0,0,0.08)`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }

        // Flower clusters with petals (enhanced)
        if (n > 0.62) {
          const fx = sx + (hash(x * 3, y * 5) % (TILE - 6)) + 3;
          const fy = sy + (hash(x * 5, y * 3) % (TILE - 6)) + 3;
          const flowerColors = ['#dd88aa', '#bbcc55', '#eecc44', '#88ccdd', '#cc77cc', '#ff9988'];
          const fc = flowerColors[hash(x, y) % flowerColors.length];
          const petalCount = 4 + (hash(x * 2, y * 2) % 3);
          // Stem
          ctx.strokeStyle = 'rgba(60,90,30,0.4)';
          ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(fx, fy + 3); ctx.lineTo(fx, fy); ctx.stroke();
          // Petals with gradient effect
          for (let p = 0; p < petalCount; p++) {
            const pa = (p / petalCount) * PI2 + Math.sin(G.time * 0.5) * 0.05;
            const pr = 2.2;
            ctx.fillStyle = fc;
            ctx.globalAlpha = 0.7;
            ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * pr, fy + Math.sin(pa) * pr, 1.4, 0.8, pa, 0, PI2); ctx.fill();
          }
          ctx.globalAlpha = 1;
          // Flower center
          ctx.fillStyle = '#ffee88';
          ctx.beginPath(); ctx.arc(fx, fy, 1.2, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.beginPath(); ctx.arc(fx - 0.3, fy - 0.3, 0.5, 0, PI2); ctx.fill();
        }
        // Secondary smaller wildflowers
        if (n2 > 0.75) {
          const fx2 = sx + (hash(x * 11, y * 13) % (TILE - 4)) + 2;
          const fy2 = sy + (hash(x * 13, y * 11) % (TILE - 4)) + 2;
          const fc2 = ['#aabb66', '#bb99cc', '#ccaa77'][hash(x * 17, y * 19) % 3];
          ctx.fillStyle = fc2;
          ctx.beginPath(); ctx.arc(fx2, fy2, 1.2, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,200,0.4)';
          ctx.beginPath(); ctx.arc(fx2, fy2, 0.5, 0, PI2); ctx.fill();
        }

        // Pebbles/rocks (3-5 per tile)
        const rockCount = 3 + (hash(x * 23, y * 31) % 3);
        for (let r = 0; r < rockCount; r++) {
          const rx = sx + (hash(x * 19 + r, y * 29) % (TILE - 4)) + 2;
          const ry = sy + (hash(x * 29 + r, y * 19) % (TILE - 4)) + 2;
          const rr = 1 + (hash(x + r * 7, y + r * 11) % 2) * 0.7;
          const rAng = hash(x + r, y) * 0.01;
          // Rock shadow
          ctx.fillStyle = `rgba(0,0,0,0.1)`;
          ctx.beginPath(); ctx.ellipse(rx + 0.5, ry + 0.5, rr, rr * 0.6, rAng, 0, PI2); ctx.fill();
          // Rock body
          ctx.fillStyle = `rgba(${clamp(baseR + 35, 0, 255)},${clamp(baseG + 28, 0, 255)},${clamp(baseB + 22, 0, 255)},0.4)`;
          ctx.beginPath(); ctx.ellipse(rx, ry, rr, rr * 0.6, rAng, 0, PI2); ctx.fill();
          // Specular
          ctx.fillStyle = `rgba(255,255,255,0.1)`;
          ctx.beginPath(); ctx.arc(rx - rr * 0.2, ry - rr * 0.2, rr * 0.35, 0, PI2); ctx.fill();
        }

        // Fallen twigs with branching
        if (hash(x * 37, y * 41) % 5 === 0) {
          const twX = sx + (hash(x * 43, y * 47) % (TILE - 10)) + 5;
          const twY = sy + (hash(x * 47, y * 43) % (TILE - 10)) + 5;
          const twAng = (hash(x * 53, y * 59) % 100) * 0.0628;
          const twLen = 5 + (hash(x * 59, y * 53) % 5);
          ctx.strokeStyle = `rgba(${clamp(baseR + 40, 0, 255)},${clamp(baseG + 10, 0, 255)},${baseB},0.4)`;
          ctx.lineWidth = 1.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(twX, twY);
          const twEndX = twX + Math.cos(twAng) * twLen;
          const twEndY = twY + Math.sin(twAng) * twLen;
          ctx.lineTo(twEndX, twEndY);
          ctx.stroke();
          // Branch
          ctx.lineWidth = 0.6;
          const brAng = twAng + 0.7;
          ctx.beginPath(); ctx.moveTo(twX + Math.cos(twAng) * twLen * 0.5, twY + Math.sin(twAng) * twLen * 0.5);
          ctx.lineTo(twX + Math.cos(twAng) * twLen * 0.5 + Math.cos(brAng) * 3, twY + Math.sin(twAng) * twLen * 0.5 + Math.sin(brAng) * 3);
          ctx.stroke();
        }

        // Mushroom clusters (enhanced with 3D caps)
        if ((th === 'forest' || th === 'mushroom' || th === 'underground') && hash(x * 61, y * 67) % 7 === 0) {
          const mx = sx + (hash(x * 67, y * 71) % (TILE - 8)) + 4;
          const my = sy + (hash(x * 71, y * 67) % (TILE - 8)) + 4;
          const mCount = 2 + (hash(x + 73, y + 79) % 3);
          for (let m = 0; m < mCount; m++) {
            const mox = mx + (m - 1) * 3.5;
            const mh = 3 + (hash(x + m * 83, y) % 4);
            const capR = 2.5 + (hash(x + m * 89, y * 97) % 2) * 0.5;
            // Stem
            ctx.strokeStyle = 'rgba(210,195,170,0.55)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(mox, my); ctx.lineTo(mox, my - mh); ctx.stroke();
            // Cap shadow
            ctx.fillStyle = 'rgba(0,0,0,0.1)';
            ctx.beginPath(); ctx.ellipse(mox + 0.5, my - mh + 0.5, capR + 0.3, capR * 0.4 + 0.3, 0, 0, PI2); ctx.fill();
            // Cap with 3D gradient
            const mCols = th === 'mushroom' ? [[140, 50, 100], [180, 70, 130]] :
                          th === 'underground' ? [[120, 100, 70], [150, 125, 85]] :
                          [[130, 100, 65], [160, 120, 80]];
            const mcg = ctx.createRadialGradient(mox - 0.5, my - mh - 0.5, 0.5, mox, my - mh, capR);
            mcg.addColorStop(0, `rgba(${mCols[1][0]},${mCols[1][1]},${mCols[1][2]},0.7)`);
            mcg.addColorStop(1, `rgba(${mCols[0][0]},${mCols[0][1]},${mCols[0][2]},0.6)`);
            ctx.fillStyle = mcg;
            ctx.beginPath(); ctx.ellipse(mox, my - mh, capR, capR * 0.45, 0, 0, PI2); ctx.fill();
            // Cap spots (mushroom theme)
            if (th === 'mushroom' && hash(x + m * 101, y + m) % 3 === 0) {
              ctx.fillStyle = 'rgba(255,220,255,0.3)';
              ctx.beginPath(); ctx.arc(mox - 0.5, my - mh - 0.3, 0.6, 0, PI2); ctx.fill();
            }
          }
        }

        // Multi-layer moss near walls (3-4 layers with organic spread)
        if (wallAbove || wallLeft || wallRight || wallBelow) {
          for (let ml = 0; ml < 4; ml++) {
            const mossDir = wallAbove ? 'top' : wallLeft ? 'left' : wallRight ? 'right' : 'bottom';
            let mossCx, mossCy, mossRx, mossRy;
            if (mossDir === 'top') { mossCx = sx + (hash(x * (103 + ml * 7), y * 109) % TILE); mossCy = sy + ml * 2 + 1; mossRx = 4 + ml * 1.5 + (hash(x + ml, y) % 3); mossRy = 2 + ml * 0.5; }
            else if (mossDir === 'left') { mossCx = sx + ml * 2 + 1; mossCy = sy + (hash(x * 113, y * (107 + ml * 5)) % TILE); mossRx = 2 + ml * 0.5; mossRy = 3 + ml * 1.5 + (hash(x, y + ml) % 3); }
            else if (mossDir === 'right') { mossCx = sx + TILE - ml * 2 - 1; mossCy = sy + (hash(x * 127, y * (131 + ml * 3)) % TILE); mossRx = 2 + ml * 0.5; mossRy = 3 + ml * 1.5; }
            else { mossCx = sx + (hash(x * (137 + ml * 11), y * 139) % TILE); mossCy = sy + TILE - ml * 2 - 1; mossRx = 4 + ml * 1.5; mossRy = 2 + ml * 0.5; }
            const mossAlpha = 0.18 - ml * 0.035;
            const mossGreen = 55 + (hash(x + ml * 3, y + ml * 5) % 25);
            ctx.fillStyle = `rgba(25,${mossGreen},18,${clamp(mossAlpha, 0, 0.3)})`;
            ctx.beginPath(); ctx.ellipse(mossCx, mossCy, mossRx, mossRy, (hash(x + ml, y + ml) % 100) * 0.03, 0, PI2); ctx.fill();
          }
        }

        // Puddles with reflection
        if (hash(x * 107, y * 109) % 9 === 0) {
          const pdx = sx + (hash(x * 113, y * 127) % (TILE - 10)) + 5;
          const pdy = sy + (hash(x * 127, y * 113) % (TILE - 10)) + 5;
          const pdr = 3 + (hash(x * 131, y * 137) % 3);
          // Puddle water
          const pg = ctx.createRadialGradient(pdx, pdy, 0, pdx, pdy, pdr);
          pg.addColorStop(0, 'rgba(50,90,130,0.2)');
          pg.addColorStop(0.7, 'rgba(60,100,140,0.15)');
          pg.addColorStop(1, 'rgba(70,110,150,0.05)');
          ctx.fillStyle = pg;
          ctx.beginPath(); ctx.ellipse(pdx, pdy, pdr, pdr * 0.55, 0, 0, PI2); ctx.fill();
          // Reflection highlight
          ctx.fillStyle = 'rgba(140,190,230,0.12)';
          ctx.beginPath(); ctx.ellipse(pdx - 1, pdy - 0.5, pdr * 0.4, pdr * 0.2, -0.3, 0, PI2); ctx.fill();
          // Edge highlight
          ctx.strokeStyle = 'rgba(100,160,200,0.08)';
          ctx.lineWidth = 0.5;
          ctx.beginPath(); ctx.ellipse(pdx, pdy, pdr, pdr * 0.55, 0, 0, PI2); ctx.stroke();
        }
      }

      // ========== PATH TILES (type 3) ==========
      if (tile === 3) {
        // Cobblestone pattern with 8-12 individually shaped stones
        const stoneCount = 8 + (hash(x * 947, y * 953) % 5);
        for (let s = 0; s < stoneCount; s++) {
          const stSeed = hash(x * 9 + s * 967, y * 17 + s * 971);
          const stX = sx + (stSeed % (TILE - 4)) + 2;
          const stY = sy + ((stSeed >> 8) % (TILE - 4)) + 2;
          const stRx = 2 + (hash(x + s * 977, y + s * 983) % 3);
          const stRy = 1.5 + (hash(x + s * 991, y + s * 997) % 2);
          const stAng = (hash(x * 1009 + s, y * 1013) % 100) * 0.0628;
          const stShade = (hash(x + s * 3, y + s * 7) % 20) - 10;

          // Stone shadow
          ctx.fillStyle = `rgba(0,0,0,0.15)`;
          ctx.beginPath(); ctx.ellipse(stX + 0.8, stY + 0.8, stRx, stRy, stAng, 0, PI2); ctx.fill();
          // Stone body with individual gradient
          const stBrighter = s < stoneCount / 2 ? 15 : 5;
          ctx.fillStyle = `rgb(${clamp(baseR + 20 + stShade + stBrighter, 0, 255)},${clamp(baseG + 15 + stShade + stBrighter, 0, 255)},${clamp(baseB + 12 + stShade, 0, 255)})`;
          ctx.beginPath(); ctx.ellipse(stX, stY, stRx, stRy, stAng, 0, PI2); ctx.fill();
          // Top-left highlight
          ctx.fillStyle = `rgba(255,255,255,0.1)`;
          ctx.beginPath(); ctx.ellipse(stX - stRx * 0.25, stY - stRy * 0.25, stRx * 0.4, stRy * 0.35, stAng, 0, PI2); ctx.fill();
          // Bottom-right shadow on stone
          ctx.fillStyle = `rgba(0,0,0,0.06)`;
          ctx.beginPath(); ctx.ellipse(stX + stRx * 0.2, stY + stRy * 0.2, stRx * 0.5, stRy * 0.4, stAng, 0, PI2); ctx.fill();
        }

        // Mortar between stones (dark gaps)
        ctx.strokeStyle = `rgba(0,0,0,0.05)`;
        ctx.lineWidth = 0.5;
        for (let m = 0; m < 4; m++) {
          const mx = sx + (hash(x * 1019 + m, y * 1021) % TILE);
          const my = sy + (hash(x * 1031 + m, y * 1033) % TILE);
          ctx.beginPath(); ctx.arc(mx, my, 1, 0, PI2); ctx.stroke();
        }

        // Worn center (lighter, smoother)
        const centerDist = Math.abs((sx + TILE / 2) - (sx + TILE / 2)) + Math.abs((sy + TILE / 2) - (sy + TILE / 2));
        ctx.fillStyle = `rgba(${clamp(baseR + 12, 0, 255)},${clamp(baseG + 10, 0, 255)},${clamp(baseB + 8, 0, 255)},0.08)`;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2, sy + TILE / 2, TILE * 0.3, TILE * 0.3, 0, 0, PI2); ctx.fill();

        // Cart wheel rut marks
        if (hash(x * 1039, y * 1049) % 5 === 0) {
          ctx.strokeStyle = `rgba(0,0,0,0.05)`;
          ctx.lineWidth = 1.5;
          const rutY1 = sy + TILE * 0.35 + (hash(x, y * 1051) % 4) - 2;
          const rutY2 = sy + TILE * 0.65 + (hash(x * 1061, y) % 4) - 2;
          ctx.beginPath(); ctx.moveTo(sx, rutY1); ctx.lineTo(sx + TILE, rutY1 + (hash(x + 1, y) % 3) - 1); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(sx, rutY2); ctx.lineTo(sx + TILE, rutY2 + (hash(x + 2, y) % 3) - 1); ctx.stroke();
        }

        // Edge moss where path meets ground
        const pathLeft = G.area.tiles[y]?.[x - 1]; const pathRight = G.area.tiles[y]?.[x + 1];
        const pathUp = G.area.tiles[y - 1]?.[x]; const pathDown = G.area.tiles[y + 1]?.[x];
        if (pathLeft === 0 || pathLeft === 5) {
          ctx.fillStyle = `rgba(30,65,20,0.15)`;
          ctx.beginPath(); ctx.ellipse(sx + 2, sy + TILE / 2, 3, TILE * 0.3, 0, 0, PI2); ctx.fill();
        }
        if (pathRight === 0 || pathRight === 5) {
          ctx.fillStyle = `rgba(30,65,20,0.15)`;
          ctx.beginPath(); ctx.ellipse(sx + TILE - 2, sy + TILE / 2, 3, TILE * 0.3, 0, 0, PI2); ctx.fill();
        }

        // Dirt/debris scatter
        if (hash(x * 1063, y * 1069) % 4 === 0) {
          ctx.fillStyle = `rgba(${baseR - 5},${baseG - 5},${baseB - 3},0.15)`;
          const dbx = sx + (hash(x * 1087, y * 1091) % (TILE - 4)) + 2;
          const dby = sy + (hash(x * 1093, y * 1097) % (TILE - 4)) + 2;
          ctx.beginPath(); ctx.arc(dbx, dby, 1 + (hash(x * 1103, y * 1109) % 2) * 0.5, 0, PI2); ctx.fill();
        }
      }

      // ========== DOOR TILES (type 4) ==========
      if (tile === 4) {
        // Stone arch frame
        ctx.fillStyle = `rgb(${clamp(baseR - 10, 0, 255)},${clamp(baseG - 10, 0, 255)},${clamp(baseB - 10, 0, 255)})`;
        ctx.fillRect(sx, sy, TILE, TILE);
        // Arch stones
        const archCol = `rgb(${clamp(baseR + 15, 0, 255)},${clamp(baseG + 10, 0, 255)},${clamp(baseB + 8, 0, 255)})`;
        ctx.fillStyle = archCol;
        ctx.fillRect(sx, sy, 4, TILE); ctx.fillRect(sx + TILE - 4, sy, 4, TILE);
        // Arch top (curved)
        ctx.beginPath();
        ctx.moveTo(sx, sy + 2); ctx.quadraticCurveTo(sx + TILE / 2, sy - 4, sx + TILE, sy + 2);
        ctx.lineTo(sx + TILE, sy + 5); ctx.quadraticCurveTo(sx + TILE / 2, sy - 1, sx, sy + 5);
        ctx.closePath();
        ctx.fillStyle = archCol; ctx.fill();
        // Keystone
        ctx.fillStyle = `rgb(${clamp(baseR + 25, 0, 255)},${clamp(baseG + 20, 0, 255)},${clamp(baseB + 15, 0, 255)})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE / 2 - 3, sy - 2); ctx.lineTo(sx + TILE / 2 + 3, sy - 2);
        ctx.lineTo(sx + TILE / 2 + 2, sy + 3); ctx.lineTo(sx + TILE / 2 - 2, sy + 3);
        ctx.closePath(); ctx.fill();

        // Wooden door body with individual planks
        const doorGrad = ctx.createLinearGradient(sx + 5, sy, sx + TILE - 5, sy);
        doorGrad.addColorStop(0, '#4a2a10'); doorGrad.addColorStop(0.15, '#6a4a20');
        doorGrad.addColorStop(0.5, '#7a5a28'); doorGrad.addColorStop(0.85, '#6a4a20');
        doorGrad.addColorStop(1, '#4a2a10');
        ctx.fillStyle = doorGrad;
        ctx.fillRect(sx + 4, sy + 4, TILE - 8, TILE - 5);

        // Individual planks with grain
        const plankW = (TILE - 8) / 4;
        for (let pl = 0; pl < 4; pl++) {
          const plX = sx + 4 + pl * plankW;
          // Plank divider
          ctx.strokeStyle = 'rgba(30,15,5,0.3)';
          ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.moveTo(plX, sy + 5); ctx.lineTo(plX, sy + TILE - 2); ctx.stroke();
          // Wood grain (curved lines)
          ctx.strokeStyle = 'rgba(60,30,10,0.1)';
          ctx.lineWidth = 0.4;
          for (let gl = 0; gl < 3; gl++) {
            const gy = sy + 7 + gl * 8;
            ctx.beginPath(); ctx.moveTo(plX + 1, gy);
            ctx.quadraticCurveTo(plX + plankW / 2, gy + (hash(x + pl + gl, y) % 3) - 1, plX + plankW - 1, gy + 0.5);
            ctx.stroke();
          }
          // Wood knot (rare per plank)
          if (hash(x * 1117 + pl, y * 1123) % 8 === 0) {
            const kx = plX + plankW / 2;
            const ky = sy + 10 + (hash(x + pl * 7, y) % 15);
            ctx.strokeStyle = 'rgba(50,25,8,0.2)';
            ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.ellipse(kx, ky, 1.5, 1, 0, 0, PI2); ctx.stroke();
          }
        }

        // Iron bands across door
        for (let ib = 0; ib < 2; ib++) {
          const ibY = sy + 10 + ib * 14;
          ctx.fillStyle = 'rgba(60,55,50,0.6)';
          ctx.fillRect(sx + 3, ibY, TILE - 6, 2.5);
          ctx.fillStyle = 'rgba(90,85,75,0.3)';
          ctx.fillRect(sx + 3, ibY, TILE - 6, 1);
          // Rivets on iron band
          for (let rv = 0; rv < 3; rv++) {
            const rvX = sx + 7 + rv * 9;
            ctx.fillStyle = '#8a7a55';
            ctx.beginPath(); ctx.arc(rvX, ibY + 1.2, 1.5, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,220,150,0.3)';
            ctx.beginPath(); ctx.arc(rvX - 0.3, ibY + 0.8, 0.5, 0, PI2); ctx.fill();
          }
        }

        // Ornate door handle/knocker
        const hx = sx + TILE - 10, hy = sy + TILE / 2;
        // Knocker ring
        ctx.strokeStyle = '#bb9944';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(hx, hy + 1, 3, 0, Math.PI); ctx.stroke();
        // Handle plate
        ctx.fillStyle = '#aa8833';
        ctx.beginPath(); ctx.ellipse(hx, hy - 2, 2.5, 3, 0, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,220,100,0.35)';
        ctx.beginPath(); ctx.ellipse(hx - 0.5, hy - 2.5, 1.2, 1.5, -0.2, 0, PI2); ctx.fill();

        // Keyhole with glow from inside
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.arc(hx, hy - 2, 1, 0, PI2); ctx.fill();
        ctx.fillRect(hx - 0.5, hy - 2, 1, 2.5);
        const khGlow = ctx.createRadialGradient(hx, hy - 1, 0, hx, hy - 1, 5);
        khGlow.addColorStop(0, 'rgba(255,200,100,0.15)');
        khGlow.addColorStop(1, 'rgba(255,200,100,0)');
        ctx.fillStyle = khGlow; ctx.fillRect(hx - 5, hy - 6, 10, 10);

        // Light spilling from under/around door (volumetric)
        const doorGlow = ctx.createRadialGradient(sx + TILE / 2, sy + TILE, 3, sx + TILE / 2, sy + TILE, 25);
        doorGlow.addColorStop(0, 'rgba(255,200,100,0.2)');
        doorGlow.addColorStop(0.5, 'rgba(255,190,80,0.08)');
        doorGlow.addColorStop(1, 'rgba(255,180,60,0)');
        ctx.fillStyle = doorGlow;
        ctx.fillRect(sx - 15, sy + TILE - 20, TILE + 30, 35);
        // Light from sides
        ctx.fillStyle = 'rgba(255,200,100,0.04)';
        ctx.fillRect(sx - 3, sy + 5, 3, TILE - 8);
        ctx.fillRect(sx + TILE, sy + 5, 3, TILE - 8);

        // Hanging lantern above door
        const lanY = sy - 6;
        const lanSwing = Math.sin(G.time * 1.2) * 1.5;
        // Chain
        ctx.strokeStyle = 'rgba(120,110,80,0.5)';
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(sx + TILE / 2, sy - 1); ctx.lineTo(sx + TILE / 2 + lanSwing, lanY + 3); ctx.stroke();
        // Lantern body
        ctx.fillStyle = 'rgba(80,70,50,0.6)';
        ctx.fillRect(sx + TILE / 2 - 2 + lanSwing, lanY, 4, 5);
        // Lantern glow
        const lanGlow = ctx.createRadialGradient(sx + TILE / 2 + lanSwing, lanY + 2, 1, sx + TILE / 2 + lanSwing, lanY + 2, 12);
        const lanFlicker = 0.15 + Math.sin(G.time * 8 + x) * 0.04;
        lanGlow.addColorStop(0, `rgba(255,200,80,${lanFlicker})`);
        lanGlow.addColorStop(1, 'rgba(255,180,60,0)');
        ctx.fillStyle = lanGlow;
        ctx.fillRect(sx + TILE / 2 - 12 + lanSwing, lanY - 10, 24, 24);
        // Flame
        ctx.fillStyle = `rgba(255,200,80,${0.5 + Math.sin(G.time * 10) * 0.2})`;
        ctx.beginPath(); ctx.arc(sx + TILE / 2 + lanSwing, lanY + 2, 1.5, 0, PI2); ctx.fill();

        // Frame edges
        ctx.strokeStyle = '#2a1808';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 3, sy + 1, TILE - 6, TILE - 1);
      }

      // ========== AMBIENT OCCLUSION ==========
      if (wallAbove) {
        const shadow = ctx.createLinearGradient(sx, sy, sx, sy + SHADOW_LEN);
        shadow.addColorStop(0, 'rgba(0,0,0,0.4)');
        shadow.addColorStop(0.5, 'rgba(0,0,0,0.15)');
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(sx, sy, TILE, SHADOW_LEN);
      }
      if (wallLeft) {
        const shadow = ctx.createLinearGradient(sx, sy, sx + SHADOW_LEN * 0.7, sy);
        shadow.addColorStop(0, 'rgba(0,0,0,0.25)');
        shadow.addColorStop(0.5, 'rgba(0,0,0,0.08)');
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(sx, sy, SHADOW_LEN * 0.7, TILE);
      }
      if (wallRight) {
        const shadow = ctx.createLinearGradient(sx + TILE, sy, sx + TILE - SHADOW_LEN * 0.7, sy);
        shadow.addColorStop(0, 'rgba(0,0,0,0.2)');
        shadow.addColorStop(0.5, 'rgba(0,0,0,0.06)');
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(sx + TILE - SHADOW_LEN * 0.7, sy, SHADOW_LEN * 0.7, TILE);
      }
      // Corner darkening (where two walls meet at corner)
      if (wallAbove && wallLeft) {
        const cg = ctx.createRadialGradient(sx, sy, 0, sx, sy, SHADOW_LEN * 0.8);
        cg.addColorStop(0, 'rgba(0,0,0,0.2)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg; ctx.fillRect(sx, sy, SHADOW_LEN, SHADOW_LEN);
      }
      if (wallAbove && wallRight) {
        const cg = ctx.createRadialGradient(sx + TILE, sy, 0, sx + TILE, sy, SHADOW_LEN * 0.8);
        cg.addColorStop(0, 'rgba(0,0,0,0.15)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg; ctx.fillRect(sx + TILE - SHADOW_LEN, sy, SHADOW_LEN, SHADOW_LEN);
      }
    }
  }

  // --- Pass 2: 3D walls ---
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const tile = G.area.tiles[y]?.[x] ?? 0;
      if (tile !== 1) continue;
      const sx = Math.floor(x * TILE - G.camera.x);
      const sy = Math.floor(y * TILE - G.camera.y);
      const n = noiseAt(x, y);
      const tileBelow = G.area.tiles[y + 1]?.[x];
      const showFront = (tileBelow !== undefined && tileBelow !== 1);
      const tileRight = G.area.tiles[y]?.[x + 1];
      const showRight = (tileRight !== undefined && tileRight !== 1);
      const tileLeft = G.area.tiles[y]?.[x - 1];
      const showLeft = (tileLeft !== undefined && tileLeft !== 1);

      // Cast shadow on ground (directional light)
      const shadowOffX = Math.floor(LIGHT_DIR_X * WALL_HEIGHT * 0.6);
      const shadowOffY = Math.floor(LIGHT_DIR_Y * WALL_HEIGHT * 0.6);
      if (showFront) {
        // Soft multi-step shadow
        for (let ss = 0; ss < 3; ss++) {
          ctx.fillStyle = `rgba(0,0,0,${0.12 - ss * 0.03})`;
          ctx.fillRect(sx + shadowOffX - ss, sy + TILE + ss, TILE + ss * 2, shadowOffY - ss * 2);
        }
      }
      if (showRight) {
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.fillRect(sx + TILE, sy + 2, shadowOffX, TILE - 2);
      }

      // ===== FRONT FACE =====
      if (showFront) {
        // Deep 3D gradient
        const faceGrad = ctx.createLinearGradient(sx, sy, sx, sy + TILE);
        faceGrad.addColorStop(0, `rgb(${clamp(wr + 8, 0, 255)},${clamp(wg + 8, 0, 255)},${clamp(wb + 8, 0, 255)})`);
        faceGrad.addColorStop(0.3, `rgb(${wr},${wg},${wb})`);
        faceGrad.addColorStop(0.8, `rgb(${clamp(wr - 15, 0, 255)},${clamp(wg - 15, 0, 255)},${clamp(wb - 15, 0, 255)})`);
        faceGrad.addColorStop(1, `rgb(${clamp(wr - 35, 0, 255)},${clamp(wg - 35, 0, 255)},${clamp(wb - 35, 0, 255)})`);
        ctx.fillStyle = faceGrad;
        ctx.fillRect(sx, sy, TILE, TILE);

        // Individual bricks with 3D per-brick shading
        const brickRows = 4;
        const brickH = TILE / brickRows;
        for (let row = 0; row < brickRows; row++) {
          const brickCols = (row % 2) ? 2 : 3;
          const brickW = TILE / brickCols;
          const off = (row % 2) ? brickW * 0.5 : 0;
          for (let col = 0; col < brickCols + 1; col++) {
            const bx = sx + col * brickW - off;
            const by = sy + row * brickH;
            if (bx < sx || bx + brickW > sx + TILE + 1) continue;
            const bw = Math.min(brickW, sx + TILE - bx);
            const brickShade = (hash(x * 7 + col, y * 11 + row) % 16) - 8;
            // Brick top lit edge
            ctx.fillStyle = `rgba(255,255,255,0.05)`;
            ctx.fillRect(bx + 1, by + 1, bw - 2, 1);
            // Brick bottom shadow
            ctx.fillStyle = `rgba(0,0,0,0.06)`;
            ctx.fillRect(bx + 1, by + brickH - 1, bw - 2, 1);
            // Brick individual shade variation
            if (brickShade > 3) {
              ctx.fillStyle = `rgba(255,255,255,0.03)`;
              ctx.fillRect(bx + 1, by + 1, bw - 2, brickH - 2);
            } else if (brickShade < -3) {
              ctx.fillStyle = `rgba(0,0,0,0.03)`;
              ctx.fillRect(bx + 1, by + 1, bw - 2, brickH - 2);
            }
          }
          // Mortar lines
          ctx.strokeStyle = 'rgba(0,0,0,0.12)';
          ctx.lineWidth = 0.8;
          const my = sy + (row + 1) * brickH;
          if (my < sy + TILE) {
            ctx.beginPath(); ctx.moveTo(sx, my); ctx.lineTo(sx + TILE, my); ctx.stroke();
          }
          for (let col = 0; col <= brickCols; col++) {
            const jx = sx + col * brickW - off;
            if (jx > sx && jx < sx + TILE) {
              ctx.beginPath(); ctx.moveTo(jx, sy + row * brickH); ctx.lineTo(jx, sy + (row + 1) * brickH); ctx.stroke();
            }
          }
        }

        // Random crack patterns (bezier)
        if (hash(x * 1129, y * 1151) % 6 === 0) {
          const crX = sx + (hash(x * 1153, y * 1163) % (TILE - 8)) + 4;
          const crY = sy + (hash(x * 1171, y * 1181) % (TILE - 6)) + 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.15)';
          ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(crX, crY);
          ctx.bezierCurveTo(crX + 3, crY + 4, crX - 2, crY + 7, crX + 1, crY + 10);
          ctx.stroke();
          // Crack shadow depth
          ctx.strokeStyle = 'rgba(0,0,0,0.05)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Theme-specific wall texture
        if (th === 'forest' || th === 'greattree' || th === 'treetop') {
          // Moss/vine growth with animated tendrils
          if (n > 0.4) {
            const mossCount = 1 + (hash(x * 1187, y * 1193) % 3);
            for (let mv = 0; mv < mossCount; mv++) {
              const mvX = sx + (hash(x * 1201 + mv * 7, y * 1213) % (TILE - 4)) + 2;
              const mvY = sy + (hash(x * 1217 + mv * 11, y * 1223) % TILE);
              const mvLen = 4 + (hash(x + mv * 1229, y + mv) % 6);
              const mvSway = Math.sin(G.time * 0.8 + mvX * 0.05 + mv) * 1.5;
              ctx.strokeStyle = `rgba(35,${70 + (hash(x + mv, y) % 20)},25,0.35)`;
              ctx.lineWidth = 1.5;
              ctx.beginPath(); ctx.moveTo(mvX, mvY);
              ctx.bezierCurveTo(mvX + mvSway, mvY + mvLen * 0.3, mvX - mvSway, mvY + mvLen * 0.7, mvX + mvSway * 0.5, mvY + mvLen);
              ctx.stroke();
              // Small leaves on vine
              for (let lf = 0; lf < 2; lf++) {
                const lfT = 0.3 + lf * 0.4;
                const lfX = mvX + mvSway * lfT * (lf % 2 ? 1 : -1);
                const lfY = mvY + mvLen * lfT;
                ctx.fillStyle = `rgba(40,${80 + (hash(x + lf, y + mv) % 15)},30,0.3)`;
                ctx.beginPath(); ctx.ellipse(lfX + (lf % 2 ? 2 : -2), lfY, 1.5, 1, lf * 0.5, 0, PI2); ctx.fill();
              }
            }
          }
          // Weathering stains
          if (hash(x * 1231, y * 1237) % 5 === 0) {
            ctx.fillStyle = `rgba(30,50,20,0.08)`;
            ctx.beginPath(); ctx.ellipse(sx + TILE * 0.5, sy + TILE * 0.6, 6, 8, 0.2, 0, PI2); ctx.fill();
          }
        }
        if (th === 'crystal') {
          // Crystal veins glowing
          const veinAlpha = 0.12 + Math.sin(G.time * 2 + x * 4 + y * 3) * 0.06;
          ctx.strokeStyle = `rgba(80,180,255,${veinAlpha})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(sx + 3, sy + (hash(x * 1249, y * 1259) % TILE));
          ctx.bezierCurveTo(sx + TILE * 0.3, sy + TILE * 0.3, sx + TILE * 0.7, sy + TILE * 0.7, sx + TILE - 3, sy + (hash(x * 1277, y * 1279) % TILE));
          ctx.stroke();
          ctx.strokeStyle = `rgba(120,200,255,${veinAlpha * 0.5})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        if (th === 'mushroom') {
          // Pulsing mycelium network
          const mycAlpha = 0.08 + Math.sin(G.time * 1.5 + x * 2 + y) * 0.05;
          ctx.strokeStyle = `rgba(180,100,200,${mycAlpha})`;
          ctx.lineWidth = 0.6;
          for (let mc = 0; mc < 2; mc++) {
            ctx.beginPath();
            ctx.moveTo(sx + (hash(x * 1283 + mc, y * 1289) % TILE), sy);
            ctx.bezierCurveTo(sx + TILE * 0.5, sy + TILE * 0.3 + mc * 5, sx + TILE * 0.3, sy + TILE * 0.7 - mc * 3, sx + (hash(x * 1291 + mc, y * 1297) % TILE), sy + TILE);
            ctx.stroke();
          }
        }
        if (th === 'shadow') {
          // Ancient runes glowing
          if (hash(x * 1301, y * 1303) % 4 === 0) {
            const runeAlpha = 0.08 + Math.sin(G.time * 1.2 + x * 5 + y * 3) * 0.06;
            ctx.strokeStyle = `rgba(140,80,200,${runeAlpha})`;
            ctx.lineWidth = 0.8;
            const runeX = sx + 8 + (hash(x * 1307, y * 1319) % 16);
            const runeY = sy + 5 + (hash(x * 1321, y * 1327) % 20);
            // Simple rune shape
            ctx.beginPath();
            ctx.moveTo(runeX, runeY); ctx.lineTo(runeX + 4, runeY + 6);
            ctx.lineTo(runeX - 2, runeY + 4); ctx.lineTo(runeX + 6, runeY + 4);
            ctx.lineTo(runeX + 2, runeY + 8);
            ctx.stroke();
            // Rune glow
            const rg = ctx.createRadialGradient(runeX + 2, runeY + 4, 0, runeX + 2, runeY + 4, 8);
            rg.addColorStop(0, `rgba(140,80,200,${runeAlpha * 0.5})`);
            rg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = rg; ctx.fillRect(runeX - 6, runeY - 4, 16, 16);
          }
        }
        if (th === 'underwater') {
          // Barnacles
          if (hash(x * 1361, y * 1367) % 5 === 0) {
            for (let bn = 0; bn < 3; bn++) {
              const bnX = sx + (hash(x * 1373 + bn * 3, y * 1381) % (TILE - 4)) + 2;
              const bnY = sy + (hash(x * 1399 + bn * 5, y * 1409) % (TILE - 4)) + 2;
              ctx.fillStyle = 'rgba(140,130,110,0.3)';
              ctx.beginPath(); ctx.arc(bnX, bnY, 1.5, 0, PI2); ctx.fill();
              ctx.fillStyle = 'rgba(100,90,70,0.3)';
              ctx.beginPath(); ctx.arc(bnX, bnY, 0.8, 0, PI2); ctx.fill();
            }
          }
          // Water line stain
          ctx.fillStyle = 'rgba(30,80,120,0.12)';
          ctx.fillRect(sx, sy + TILE * 0.25, TILE, TILE * 0.4);
        }

        // Torch/lantern sconces (every 5-6 wall tiles)
        if ((x + y * 3) % 6 === 0 && showFront) {
          const torchX = sx + TILE / 2;
          const torchY = sy + TILE * 0.3;
          // Sconce bracket
          ctx.fillStyle = 'rgba(90,70,40,0.6)';
          ctx.fillRect(torchX - 1.5, torchY, 3, 6);
          ctx.fillRect(torchX - 3, torchY + 5, 6, 2);
          // Flame
          const flameH = 5 + Math.sin(G.time * 8 + x * 3) * 1.5;
          const flameW = 2 + Math.sin(G.time * 6 + y * 2) * 0.5;
          const flameGrad = ctx.createRadialGradient(torchX, torchY - flameH * 0.3, 0, torchX, torchY - flameH * 0.3, flameH);
          flameGrad.addColorStop(0, 'rgba(255,220,80,0.6)');
          flameGrad.addColorStop(0.3, 'rgba(255,160,40,0.4)');
          flameGrad.addColorStop(0.6, 'rgba(255,100,20,0.2)');
          flameGrad.addColorStop(1, 'rgba(255,60,10,0)');
          ctx.fillStyle = flameGrad;
          ctx.fillRect(torchX - flameH, torchY - flameH * 1.5, flameH * 2, flameH * 2);
          // Flame core
          ctx.fillStyle = `rgba(255,240,180,${0.5 + Math.sin(G.time * 12) * 0.2})`;
          ctx.beginPath();
          ctx.moveTo(torchX, torchY - flameH);
          ctx.quadraticCurveTo(torchX + flameW, torchY - flameH * 0.3, torchX, torchY);
          ctx.quadraticCurveTo(torchX - flameW, torchY - flameH * 0.3, torchX, torchY - flameH);
          ctx.fill();
          // Light radius on wall
          const lightR = ctx.createRadialGradient(torchX, torchY, 2, torchX, torchY, TILE * 1.2);
          lightR.addColorStop(0, 'rgba(255,180,80,0.08)');
          lightR.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = lightR;
          ctx.fillRect(sx - TILE * 0.3, sy - TILE * 0.3, TILE * 1.6, TILE * 1.6);
        }
      }

      // ===== RIGHT-SIDE FACE =====
      if (showRight) {
        const rightW = Math.floor(WALL_HEIGHT * 0.38);
        const rTopY = showFront ? sy - WALL_HEIGHT : sy;
        const rH = showFront ? TILE + WALL_HEIGHT : TILE;
        const rightGrad = ctx.createLinearGradient(sx + TILE, sy, sx + TILE + rightW, sy);
        rightGrad.addColorStop(0, `rgb(${clamp(wr - 18, 0, 255)},${clamp(wg - 18, 0, 255)},${clamp(wb - 18, 0, 255)})`);
        rightGrad.addColorStop(1, `rgb(${clamp(wr - 42, 0, 255)},${clamp(wg - 42, 0, 255)},${clamp(wb - 42, 0, 255)})`);
        ctx.fillStyle = rightGrad;
        ctx.fillRect(sx + TILE, rTopY, rightW, rH);
        // Brick pattern on right face
        const rBrickRows = Math.ceil(rH / (TILE / 3));
        const rBrickH = rH / rBrickRows;
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 0.5;
        for (let row = 0; row < rBrickRows; row++) {
          const my = rTopY + (row + 1) * rBrickH;
          ctx.beginPath(); ctx.moveTo(sx + TILE, my); ctx.lineTo(sx + TILE + rightW, my); ctx.stroke();
          if (row % 2 === 0) {
            ctx.beginPath(); ctx.moveTo(sx + TILE + rightW / 2, rTopY + row * rBrickH); ctx.lineTo(sx + TILE + rightW / 2, rTopY + (row + 1) * rBrickH); ctx.stroke();
          }
        }
      }

      // ===== LEFT-SIDE FACE =====
      if (showLeft) {
        const leftW = Math.floor(WALL_HEIGHT * 0.3);
        const lTopY = showFront ? sy - WALL_HEIGHT : sy;
        const lH = showFront ? TILE + WALL_HEIGHT : TILE;
        const leftGrad = ctx.createLinearGradient(sx, sy, sx - leftW, sy);
        leftGrad.addColorStop(0, `rgb(${clamp(wr - 10, 0, 255)},${clamp(wg - 10, 0, 255)},${clamp(wb - 10, 0, 255)})`);
        leftGrad.addColorStop(1, `rgb(${clamp(wr - 30, 0, 255)},${clamp(wg - 30, 0, 255)},${clamp(wb - 30, 0, 255)})`);
        ctx.fillStyle = leftGrad;
        ctx.fillRect(sx - leftW, lTopY, leftW, lH);
      }

      // ===== CORNER BEVEL HIGHLIGHTS =====
      if (showFront) {
        // Top-left corner
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.moveTo(sx, sy - WALL_HEIGHT);
        ctx.lineTo(sx + 4, sy - WALL_HEIGHT + 2);
        ctx.lineTo(sx, sy - WALL_HEIGHT + 4);
        ctx.closePath(); ctx.fill();
        // Top-right corner
        ctx.beginPath();
        ctx.moveTo(sx + TILE, sy - WALL_HEIGHT);
        ctx.lineTo(sx + TILE - 4, sy - WALL_HEIGHT + 2);
        ctx.lineTo(sx + TILE, sy - WALL_HEIGHT + 4);
        ctx.closePath(); ctx.fill();
        // Bottom edge highlight
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(sx, sy + TILE - 1, TILE, 1);
      }

      // ===== TOP FACE =====
      const topY = showFront ? sy - WALL_HEIGHT : sy;
      const topH = showFront ? WALL_HEIGHT + 2 : TILE;
      const v = (n - 0.5) * 12;
      const topGrad = ctx.createLinearGradient(sx, topY, sx + TILE, topY + topH);
      topGrad.addColorStop(0, `rgb(${clamp(tr2 + 22 + v, 0, 255)|0},${clamp(tg2 + 22 + v, 0, 255)|0},${clamp(tb2 + 22 + v, 0, 255)|0})`);
      topGrad.addColorStop(0.3, `rgb(${clamp(tr2 + 12 + v, 0, 255)|0},${clamp(tg2 + 12 + v, 0, 255)|0},${clamp(tb2 + 12 + v, 0, 255)|0})`);
      topGrad.addColorStop(1, `rgb(${clamp(tr2 - 5 + v, 0, 255)|0},${clamp(tg2 - 5 + v, 0, 255)|0},${clamp(tb2 - 5 + v, 0, 255)|0})`);
      ctx.fillStyle = topGrad;
      ctx.fillRect(sx, topY, TILE, topH);

      // Top face detail — theme-specific vegetation/texture
      if (th === 'forest' || th === 'treetop' || th === 'hill') {
        const canopySway = Math.sin(G.time * 0.8 + x * 2 + y) * 2;
        // Multi-layer canopy with individual leaf clusters
        const canopyR = 12 + (hash(x * 3, y * 7) % 8);
        for (let cl = 0; cl < 3; cl++) {
          const clOff = (cl - 1) * 5;
          const clR = canopyR * (1 - cl * 0.2);
          const clG = clamp(tg2 + 25 + cl * 8, 0, 255);
          ctx.fillStyle = `rgba(${clamp(tr2 - 10 + cl * 5, 0, 255)},${clG},${clamp(tb2 - 5 + cl * 3, 0, 255)},${0.5 - cl * 0.12})`;
          ctx.beginPath(); ctx.ellipse(sx + TILE / 2 + clOff + canopySway * (1 + cl * 0.3), topY + topH * (0.2 + cl * 0.15), clR * (0.9 - cl * 0.15), clR * (0.6 - cl * 0.08), cl * 0.3, 0, PI2); ctx.fill();
        }
        // Individual small leaves
        for (let lf = 0; lf < 4; lf++) {
          const lfX = sx + (hash(x * 1427 + lf * 3, y * 1429) % TILE);
          const lfY = topY + (hash(x * 1433 + lf * 7, y * 1439) % Math.max(1, topH));
          const lfSway = Math.sin(G.time * 1.5 + lf * 2 + x) * 1;
          ctx.fillStyle = `rgba(${clamp(tr2 + 5, 0, 255)},${clamp(tg2 + 35 + (hash(x + lf, y) % 10), 0, 255)},${clamp(tb2, 0, 255)},0.3)`;
          ctx.beginPath(); ctx.ellipse(lfX + lfSway, lfY, 2, 1, (hash(x + lf, y + lf) % 100) * 0.03, 0, PI2); ctx.fill();
        }
        // Hanging moss (draping over front edge)
        if (showFront && hash(x * 1447, y * 1451) % 4 === 0) {
          const hangLen = 4 + (hash(x * 1453, y * 1459) % 5);
          const hangX = sx + (hash(x * 1471, y * 1481) % (TILE - 6)) + 3;
          const hangSway = Math.sin(G.time * 0.6 + hangX * 0.04) * 1.5;
          ctx.strokeStyle = `rgba(35,70,25,0.3)`;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(hangX, sy);
          ctx.quadraticCurveTo(hangX + hangSway, sy + hangLen * 0.5, hangX + hangSway * 0.5, sy + hangLen);
          ctx.stroke();
        }
      }
      if (th === 'crystal') {
        const shimmer = Math.sin(G.time * 2.5 + x * 5 + y * 3) * 0.18 + 0.14;
        // Large crystal shard
        ctx.fillStyle = `rgba(80,200,255,${shimmer})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE / 2, topY + 1);
        ctx.lineTo(sx + TILE - 3, topY + topH * 0.55);
        ctx.lineTo(sx + TILE / 2 + 2, topY + topH * 0.75);
        ctx.lineTo(sx + 3, topY + topH * 0.55);
        ctx.closePath(); ctx.fill();
        // Second crystal
        const shim2 = Math.sin(G.time * 3 + x * 7 + y) * 0.12 + 0.09;
        ctx.fillStyle = `rgba(120,180,255,${shim2})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE * 0.25, topY + topH * 0.15);
        ctx.lineTo(sx + TILE * 0.45, topY + topH * 0.6);
        ctx.lineTo(sx + TILE * 0.1, topY + topH * 0.5);
        ctx.closePath(); ctx.fill();
        // Crystal facet reflections
        ctx.fillStyle = `rgba(200,240,255,${shimmer * 0.4})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE / 2 - 2, topY + 3);
        ctx.lineTo(sx + TILE / 2 + 2, topY + topH * 0.3);
        ctx.lineTo(sx + TILE / 2 - 4, topY + topH * 0.25);
        ctx.closePath(); ctx.fill();
      }
      if (th === 'mushroom') {
        const capR = 9 + (hash(x, y) % 6);
        // Cap shadow
        ctx.fillStyle = `rgba(0,0,0,0.1)`;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2 + 1, topY + topH * 0.35, capR, capR * 0.5, 0, 0, PI2); ctx.fill();
        // Mushroom cap with gradient
        const capGrad = ctx.createRadialGradient(sx + TILE / 2 - 2, topY + topH * 0.25, 2, sx + TILE / 2, topY + topH * 0.3, capR);
        capGrad.addColorStop(0, 'rgba(180,70,130,0.5)');
        capGrad.addColorStop(1, 'rgba(120,40,90,0.35)');
        ctx.fillStyle = capGrad;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2, topY + topH * 0.3, capR, capR * 0.5, 0, 0, PI2); ctx.fill();
        // Spots
        for (let d = 0; d < 4; d++) {
          const dx = (hash(x * 5 + d, y * 7) % 10) - 5;
          const dy = (hash(x * 7 + d, y * 5) % 5) - 2;
          ctx.fillStyle = 'rgba(220,120,180,0.25)';
          ctx.beginPath(); ctx.arc(sx + TILE / 2 + dx, topY + topH * 0.3 + dy, 1.5 + (hash(x + d, y + d) % 2) * 0.5, 0, PI2); ctx.fill();
        }
        // Bioluminescent glow
        const bioGlow = ctx.createRadialGradient(sx + TILE / 2, topY + topH * 0.3, 2, sx + TILE / 2, topY + topH * 0.3, capR * 1.5);
        const bioAlpha = 0.04 + Math.sin(G.time * 2 + x + y) * 0.02;
        bioGlow.addColorStop(0, `rgba(200,100,255,${bioAlpha})`);
        bioGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bioGlow;
        ctx.fillRect(sx - capR, topY + topH * 0.3 - capR, TILE + capR * 2, capR * 2);
      }
      if (th === 'shadow') {
        const wispAlpha = 0.12 + Math.sin(G.time * 1.5 + x * 3 + y * 2) * 0.08;
        ctx.fillStyle = `rgba(60,30,80,${wispAlpha})`;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2, topY + topH * 0.5, TILE * 0.4, topH * 0.3, 0, 0, PI2); ctx.fill();
        // Eerie eye-like glow
        if (hash(x * 1483, y * 1487) % 10 === 0) {
          const eyeAlpha = 0.15 + Math.sin(G.time * 2 + x * 7) * 0.1;
          ctx.fillStyle = `rgba(200,50,50,${eyeAlpha})`;
          ctx.beginPath(); ctx.ellipse(sx + TILE / 2, topY + topH * 0.4, 2, 1, 0, 0, PI2); ctx.fill();
        }
      }

      // Edge highlights and shadows
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx, topY); ctx.lineTo(sx + TILE, topY); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath(); ctx.moveTo(sx, topY); ctx.lineTo(sx, topY + topH); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath(); ctx.moveTo(sx + TILE, topY); ctx.lineTo(sx + TILE, topY + topH); ctx.stroke();
    }
  }

  // --- Pass 3: objects ---

  // Puzzle switches — ornate stone pedestals with carved runes
  if (G.area.puzzleSwitches) {
    for (const sw of G.area.puzzleSwitches) {
      const sx = sw.x * TILE - G.camera.x + TILE / 2;
      const sy = sw.y * TILE - G.camera.y + TILE / 2;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(sx + 1, sy + 10, 14, 5, 0, 0, PI2); ctx.fill();

      // 3D pedestal base (3 tiers)
      const tiers = [[14, 4, '#3a3a3a'], [11, 5, '#4a4a4a'], [8, 4, '#555']];
      let tierY = sy + 6;
      for (const [tw, th2, col] of tiers) {
        const tg3 = ctx.createLinearGradient(sx - tw, tierY, sx + tw, tierY);
        tg3.addColorStop(0, col); tg3.addColorStop(0.5, `rgb(${parseInt(col.slice(1, 3), 16) + 20},${parseInt(col.slice(3, 5), 16) + 20},${parseInt(col.slice(5, 7), 16) + 20})`); tg3.addColorStop(1, col);
        ctx.fillStyle = tg3;
        ctx.fillRect(sx - tw, tierY - th2, tw * 2, th2);
        // Top face
        ctx.fillStyle = `rgb(${parseInt(col.slice(1, 3), 16) + 15},${parseInt(col.slice(3, 5), 16) + 15},${parseInt(col.slice(5, 7), 16) + 15})`;
        ctx.fillRect(sx - tw, tierY - th2, tw * 2, 2);
        tierY -= th2;
      }

      // Carved rune lines on pedestal
      ctx.strokeStyle = 'rgba(100,100,100,0.3)';
      ctx.lineWidth = 0.5;
      for (let r = 0; r < 3; r++) {
        const ry2 = sy + 2 - r * 4;
        ctx.beginPath(); ctx.moveTo(sx - 6, ry2); ctx.lineTo(sx - 3, ry2 - 2); ctx.lineTo(sx + 3, ry2 - 2); ctx.lineTo(sx + 6, ry2); ctx.stroke();
      }

      // Gem on top
      const col = sw.active ? [80, 255, 80] : [180, 60, 60];
      const pulse = sw.active ? Math.sin(G.time * 3) * 0.2 + 0.8 : 1;

      // Gem shadow
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath(); ctx.arc(sx + 1, tierY + 1, 7, 0, PI2); ctx.fill();

      // Gem with faceted gradient
      const gemGrad = ctx.createRadialGradient(sx - 2, tierY - 3, 1, sx, tierY, 7);
      gemGrad.addColorStop(0, `rgba(${Math.min(255, col[0] + 60)},${Math.min(255, col[1] + 60)},${Math.min(255, col[2] + 60)},0.9)`);
      gemGrad.addColorStop(0.5, `rgb(${col[0]},${col[1]},${col[2]})`);
      gemGrad.addColorStop(1, `rgb(${Math.max(0, col[0] - 40)},${Math.max(0, col[1] - 40)},${Math.max(0, col[2] - 40)})`);
      ctx.fillStyle = gemGrad;
      ctx.beginPath(); ctx.arc(sx, tierY - 2, 6 * pulse, 0, PI2); ctx.fill();

      // Glow
      const glowAlpha = sw.active ? 0.5 + Math.sin(G.time * 3) * 0.2 : 0.1;
      const gg = ctx.createRadialGradient(sx, tierY - 2, 2, sx, tierY - 2, 22);
      gg.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${glowAlpha})`);
      gg.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${glowAlpha * 0.3})`);
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg; ctx.fillRect(sx - 22, tierY - 24, 44, 44);

      // Specular facet
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(sx - 2, tierY - 4, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(sx + 1, tierY - 1, 1, 0, PI2); ctx.fill();

      // Particle trail (active switch)
      if (sw.active) {
        for (let pt = 0; pt < 4; pt++) {
          const ptAngle = G.time * 2 + pt * 1.57;
          const ptR = 10 + Math.sin(G.time * 3 + pt) * 3;
          const ptX = sx + Math.cos(ptAngle) * ptR;
          const ptY = tierY - 2 + Math.sin(ptAngle) * ptR * 0.4;
          ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.3 + Math.sin(G.time * 4 + pt * 2) * 0.15})`;
          ctx.beginPath(); ctx.arc(ptX, ptY, 1.2, 0, PI2); ctx.fill();
        }
      }
    }
  }

  // Orb pedestal — elaborate multi-tier stone altar
  if (G.area.orbPedestal) {
    const orb = G.area.orbPedestal;
    const ox = orb.x * TILE - G.camera.x + TILE / 2;
    const oy = orb.y * TILE - G.camera.y + TILE / 2;

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(ox + 2, oy + 12, 18, 7, 0, 0, PI2); ctx.fill();

    // Multi-tier altar
    const altarTiers = [[18, 5, '#333'], [15, 5, '#3e3e3e'], [12, 5, '#4a4a4a'], [9, 4, '#555']];
    let altY = oy + 8;
    for (const [aw, ah, ac] of altarTiers) {
      const atg = ctx.createLinearGradient(ox - aw, altY, ox + aw, altY);
      atg.addColorStop(0, ac); atg.addColorStop(0.5, `rgb(${parseInt(ac.slice(1, 3), 16) + 25},${parseInt(ac.slice(3, 5), 16) + 25},${parseInt(ac.slice(5, 7), 16) + 25})`); atg.addColorStop(1, ac);
      ctx.fillStyle = atg;
      ctx.fillRect(ox - aw, altY - ah, aw * 2, ah);
      ctx.fillStyle = `rgba(255,255,255,0.08)`;
      ctx.fillRect(ox - aw, altY - ah, aw * 2, 1);
      altY -= ah;
    }

    // Glowing rune carvings on altar
    const runeAlpha = 0.15 + Math.sin(G.time * 1.5) * 0.08;
    ctx.strokeStyle = `rgba(200,180,100,${runeAlpha})`;
    ctx.lineWidth = 0.6;
    for (let r = 0; r < 3; r++) {
      const rx = ox - 10 + r * 10;
      const ry = oy + 2;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + 2, ry - 3); ctx.lineTo(rx + 4, ry); ctx.lineTo(rx + 2, ry + 2); ctx.closePath(); ctx.stroke();
    }

    if (!G.orbs.includes(orb.villageId)) {
      // Orbiting sparkle particles
      for (let sp = 0; sp < 6; sp++) {
        const spAngle = G.time * 1.5 + sp * 1.047;
        const spR = 18 + Math.sin(G.time * 2 + sp) * 4;
        const spX = ox + Math.cos(spAngle) * spR;
        const spY = altY - 8 + Math.sin(spAngle) * spR * 0.3;
        const spAlpha = 0.3 + Math.sin(G.time * 4 + sp * 3) * 0.2;
        ctx.fillStyle = `${orb.color}${Math.floor(spAlpha * 255).toString(16).padStart(2, '0')}`;
        ctx.beginPath(); ctx.arc(spX, spY, 1.5, 0, PI2); ctx.fill();
      }

      // Orb with glow
      const pulse = Math.sin(G.time * 2) * 0.15 + 0.85;
      // Outer glow
      const g2 = ctx.createRadialGradient(ox, altY - 10, 3, ox, altY - 10, 40);
      g2.addColorStop(0, `${orb.color}55`);
      g2.addColorStop(0.4, `${orb.color}22`);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2; ctx.fillRect(ox - 40, altY - 50, 80, 80);
      // Orb body
      const orbGrad = ctx.createRadialGradient(ox - 3, altY - 13, 1, ox, altY - 10, 11);
      orbGrad.addColorStop(0, '#fff');
      orbGrad.addColorStop(0.3, orb.color);
      orbGrad.addColorStop(1, `${orb.color}88`);
      ctx.fillStyle = orbGrad;
      ctx.beginPath(); ctx.arc(ox, altY - 10, 10 * pulse, 0, PI2); ctx.fill();
      // Ring
      ctx.beginPath(); ctx.arc(ox, altY - 10, 12 * pulse, 0, PI2);
      ctx.strokeStyle = `${orb.color}88`; ctx.lineWidth = 2; ctx.stroke();
      // Specular
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(ox - 3, altY - 13, 3, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(ox + 2, altY - 8, 1.5, 0, PI2); ctx.fill();
    }
  }

  // Orb slots
  if (G.area.orbSlots) {
    const os = G.area.orbSlots;
    const orbColors = ['#d4aa40', '#7a9a5a', '#3a8aba', '#8a3a8a', '#4ac8e8', '#6a4a8a'];
    for (let i = 0; i < 6; i++) {
      const sx = (os.x + i) * TILE - G.camera.x + TILE / 2;
      const sy = os.y * TILE - G.camera.y + TILE / 2;
      // Stone socket
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(sx, sy, 10, 0, PI2); ctx.fill();
      ctx.fillStyle = '#2a2a2a';
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, PI2); ctx.fill();
      // Inner recess
      ctx.fillStyle = G.orbsPlaced ? orbColors[i] : '#151515';
      ctx.beginPath(); ctx.arc(sx, sy, 7, 0, PI2); ctx.fill();
      if (G.orbsPlaced) {
        // Orb glow
        const og = ctx.createRadialGradient(sx, sy, 1, sx, sy, 16);
        og.addColorStop(0, `${orbColors[i]}66`);
        og.addColorStop(0.5, `${orbColors[i]}22`);
        og.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = og; ctx.fillRect(sx - 16, sy - 16, 32, 32);
        // Specular
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(sx - 2, sy - 2, 2, 0, PI2); ctx.fill();
      }
      // Metal rim
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, PI2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(sx, sy, 9, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    }
  }

  // Boss door — heavy iron-bound door with skull motif
  if (G.area.bossDoor && !G.area.bossDoor.open) {
    const dx = G.area.bossDoor.x * TILE - G.camera.x;
    const dy = G.area.bossDoor.y * TILE - G.camera.y;

    // Fire braziers on each side
    for (let side = -1; side <= 1; side += 2) {
      const bx = dx + (side === -1 ? -8 : TILE + 4);
      const by = dy + TILE * 0.6;
      // Brazier bowl
      ctx.fillStyle = '#4a3a2a';
      ctx.beginPath(); ctx.moveTo(bx - 4, by); ctx.lineTo(bx - 3, by + 5); ctx.lineTo(bx + 3, by + 5); ctx.lineTo(bx + 4, by); ctx.closePath(); ctx.fill();
      // Fire
      const fH = 6 + Math.sin(G.time * 7 + side * 3) * 2;
      const fW = 3 + Math.sin(G.time * 5 + side) * 0.8;
      const fg = ctx.createRadialGradient(bx, by - fH * 0.4, 0, bx, by - fH * 0.3, fH);
      fg.addColorStop(0, 'rgba(255,220,80,0.5)');
      fg.addColorStop(0.4, 'rgba(255,140,30,0.3)');
      fg.addColorStop(1, 'rgba(255,60,10,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(bx - fH, by - fH * 1.5, fH * 2, fH * 2);
      ctx.fillStyle = `rgba(255,240,180,${0.4 + Math.sin(G.time * 10 + side * 2) * 0.2})`;
      ctx.beginPath();
      ctx.moveTo(bx, by - fH); ctx.quadraticCurveTo(bx + fW, by - fH * 0.4, bx, by);
      ctx.quadraticCurveTo(bx - fW, by - fH * 0.4, bx, by - fH);
      ctx.fill();
    }

    // Iron door
    const dg = ctx.createLinearGradient(dx, dy, dx + TILE, dy + TILE);
    dg.addColorStop(0, '#3a1818'); dg.addColorStop(0.3, '#5a2828');
    dg.addColorStop(0.7, '#5a2828'); dg.addColorStop(1, '#3a1818');
    ctx.fillStyle = dg; ctx.fillRect(dx, dy, TILE, TILE);

    // Iron bands
    ctx.fillStyle = 'rgba(60,50,40,0.5)';
    ctx.fillRect(dx, dy + 4, TILE, 3);
    ctx.fillRect(dx, dy + TILE - 7, TILE, 3);

    // Rivets (8 total)
    ctx.fillStyle = '#aa7733';
    const rivetPos = [[5, 5], [TILE - 5, 5], [5, TILE - 5], [TILE - 5, TILE - 5], [TILE / 2, 5], [TILE / 2, TILE - 5], [5, TILE / 2], [TILE - 5, TILE / 2]];
    for (const [rx, ry] of rivetPos) {
      ctx.beginPath(); ctx.arc(dx + rx, dy + ry, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,200,100,0.3)';
      ctx.beginPath(); ctx.arc(dx + rx - 0.5, dy + ry - 0.5, 0.8, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa7733';
    }

    // Skull motif (center)
    const skX = dx + TILE / 2, skY = dy + TILE / 2 - 2;
    ctx.fillStyle = 'rgba(200,180,150,0.4)';
    ctx.beginPath(); ctx.ellipse(skX, skY, 5, 6, 0, 0, PI2); ctx.fill();
    // Eye sockets
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(skX - 2, skY - 1, 1.5, 2, 0, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(skX + 2, skY - 1, 1.5, 2, 0, 0, PI2); ctx.fill();
    // Red eye glow
    const eyeGlow = 0.15 + Math.sin(G.time * 2) * 0.1;
    ctx.fillStyle = `rgba(255,40,40,${eyeGlow})`;
    ctx.beginPath(); ctx.arc(skX - 2, skY - 1, 1, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(skX + 2, skY - 1, 1, 0, PI2); ctx.fill();
    // Nose
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.moveTo(skX, skY + 1); ctx.lineTo(skX - 1, skY + 2.5); ctx.lineTo(skX + 1, skY + 2.5); ctx.closePath(); ctx.fill();
    // Teeth
    ctx.fillStyle = 'rgba(200,180,150,0.3)';
    for (let t2 = -2; t2 <= 2; t2++) {
      ctx.fillRect(skX + t2 * 1.3 - 0.4, skY + 3, 0.8, 1.5);
    }

    // Pulsing red chains
    const chainAlpha = 0.2 + Math.sin(G.time * 2.5) * 0.1;
    ctx.strokeStyle = `rgba(200,40,40,${chainAlpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(dx + 2, dy + TILE / 2); ctx.lineTo(dx + TILE - 2, dy + TILE / 2); ctx.stroke();
    // Chain links
    for (let cl = 0; cl < 5; cl++) {
      const clx = dx + 4 + cl * 6;
      ctx.strokeStyle = `rgba(180,30,30,${chainAlpha * 0.7})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(clx, dy + TILE / 2, 2, 3, 0, 0, PI2); ctx.stroke();
    }

    // Lock (ornate)
    ctx.fillStyle = '#ddaa33';
    ctx.fillRect(dx + TILE / 2 - 5, dy + TILE - 13, 10, 8);
    ctx.fillStyle = '#bb8822';
    ctx.fillRect(dx + TILE / 2 - 2, dy + TILE - 17, 4, 5);
    ctx.strokeStyle = '#bb8822'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(dx + TILE / 2, dy + TILE - 17, 3, Math.PI, 0); ctx.stroke();
    // Lock glow
    const lockGlow = ctx.createRadialGradient(dx + TILE / 2, dy + TILE - 10, 1, dx + TILE / 2, dy + TILE - 10, 10);
    lockGlow.addColorStop(0, `rgba(255,180,50,${0.1 + Math.sin(G.time * 3) * 0.05})`);
    lockGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lockGlow;
    ctx.fillRect(dx + TILE / 2 - 10, dy + TILE - 20, 20, 20);
  }
}


// AMBIENT RENDERING
// ============================================================
function renderAmbient() {
  if (!G.area) return;
  const th = G.area.theme;
  const aw = G.area.w * TILE;
  const ah = G.area.h * TILE;

  // Render fog patches first (behind particles)
  for (const fp of _fogPatches) {
    const fx = fp.x * aw - G.camera.x;
    const fy = fp.y * ah - G.camera.y;
    if (fx < -fp.size * 2 || fx > canvas.width + fp.size * 2 || fy < -fp.size * 2 || fy > canvas.height + fp.size * 2) continue;
    const breathe = 1 + Math.sin(G.time * 0.3 + fp.phase) * 0.15;
    const sz = fp.size * breathe;
    const fogR = th === 'forest' ? '30,60,25' : th === 'underground' ? '40,30,20' : th === 'underwater' ? '20,50,80' :
                 th === 'mushroom' ? '50,20,50' : th === 'crystal' ? '30,50,70' : th === 'shadow' ? '20,15,35' : '40,50,30';
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, sz);
    g.addColorStop(0, `rgba(${fogR},${fp.alpha * 1.2})`);
    g.addColorStop(0.4, `rgba(${fogR},${fp.alpha * 0.6})`);
    g.addColorStop(0.7, `rgba(${fogR},${fp.alpha * 0.2})`);
    g.addColorStop(1, `rgba(${fogR},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(fx - sz, fy - sz, sz * 2, sz * 2);
    // secondary offset blob for volume
    const g2 = ctx.createRadialGradient(fx + sz * 0.3, fy - sz * 0.15, 0, fx + sz * 0.3, fy - sz * 0.15, sz * 0.7);
    g2.addColorStop(0, `rgba(${fogR},${fp.alpha * 0.5})`);
    g2.addColorStop(1, `rgba(${fogR},0)`);
    ctx.fillStyle = g2;
    ctx.fillRect(fx - sz, fy - sz, sz * 2, sz * 2);
  }

  for (const p of ambientParts) {
    const wx = p.x * aw - G.camera.x;
    const wy = p.y * ah - G.camera.y;
    if (wx < -50 || wx > canvas.width + 50 || wy < -50 || wy > canvas.height + 50) continue;
    const alpha = Math.min(1, p.life / 2) * Math.min(1, (p.maxLife - p.life) / 2) * 0.7;
    if (alpha < 0.01) continue;

    // --- FIREFLY: 3-layer radial glow, light trails, ground light pool ---
    if (p.type === 'firefly' && (th === 'forest' || th === 'underground' || th === 'shadow' || th === 'mushroom' || th === 'greattree')) {
      const flicker = 0.5 + Math.sin(G.time * 8 + p.rot * 10) * 0.5;
      const pulse = 0.7 + Math.sin(G.time * 3 + p.phase) * 0.3;
      const outerR = 22 + Math.sin(G.time * 2.5 + p.phase) * 6;
      const hue = th === 'mushroom' ? [180, 100, 220] : th === 'shadow' ? [100, 120, 220] : [200, 230, 100];
      // Ground light pool (cast on ground below)
      const groundG = ctx.createRadialGradient(wx, wy + 15, 0, wx, wy + 15, outerR * 1.5);
      groundG.addColorStop(0, `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha * flicker * 0.12})`);
      groundG.addColorStop(1, `rgba(${hue[0]},${hue[1]},${hue[2]},0)`);
      ctx.fillStyle = groundG;
      ctx.fillRect(wx - outerR * 1.5, wy, outerR * 3, outerR * 2);
      // Trail from previous position
      const twx = p.trailX * aw - G.camera.x;
      const twy = p.trailY * ah - G.camera.y;
      ctx.strokeStyle = `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha * flicker * 0.2})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(twx, twy); ctx.lineTo(wx, wy); ctx.stroke();
      // Outer glow (layer 3)
      const g3 = ctx.createRadialGradient(wx, wy, 0, wx, wy, outerR);
      g3.addColorStop(0, `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha * flicker * 0.15})`);
      g3.addColorStop(1, `rgba(${hue[0]},${hue[1]},${hue[2]},0)`);
      ctx.fillStyle = g3;
      ctx.fillRect(wx - outerR, wy - outerR, outerR * 2, outerR * 2);
      // Mid glow (layer 2)
      const g2 = ctx.createRadialGradient(wx, wy, 0, wx, wy, outerR * 0.5);
      g2.addColorStop(0, `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha * flicker * 0.5})`);
      g2.addColorStop(1, `rgba(${hue[0]},${hue[1]},${hue[2]},0)`);
      ctx.fillStyle = g2;
      ctx.fillRect(wx - outerR * 0.5, wy - outerR * 0.5, outerR, outerR);
      // Core bright point (layer 1)
      ctx.fillStyle = `rgba(255,255,${th === 'shadow' ? 255 : 200},${alpha * flicker * pulse})`;
      ctx.beginPath(); ctx.arc(wx, wy, 2.5, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${alpha * flicker * pulse * 0.6})`;
      ctx.beginPath(); ctx.arc(wx, wy, 1.2, 0, PI2); ctx.fill();

    // --- POLLEN: golden specks with spiral drift and light catch ---
    } else if (p.type === 'pollen' && (th === 'forest' || th === 'treetop' || th === 'hill')) {
      const drift = Math.sin(G.time * 1.5 + p.phase) * 4;
      const driftY = Math.cos(G.time * 1.1 + p.phase * 1.3) * 2;
      const catchLight = Math.pow(Math.max(0, Math.sin(G.time * 4 + p.phase * 7)), 6);
      const px = wx + drift, py = wy + driftY;
      // Soft glow when catching light
      if (catchLight > 0.1) {
        const lg = ctx.createRadialGradient(px, py, 0, px, py, 6);
        lg.addColorStop(0, `rgba(255,240,150,${catchLight * alpha * 0.4})`);
        lg.addColorStop(1, 'rgba(255,240,150,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(px - 6, py - 6, 12, 12);
      }
      ctx.globalAlpha = alpha * (0.5 + catchLight * 0.5);
      ctx.fillStyle = catchLight > 0.3 ? '#fff8d0' : '#e8d888';
      ctx.beginPath(); ctx.arc(px, py, 1.5 + catchLight * 1.5, 0, PI2); ctx.fill();
      ctx.globalAlpha = 1;

    // --- BUBBLE: 3D sphere with iridescence, highlight, pop ---
    } else if (p.type === 'bubble' && th === 'underwater') {
      const wobble = Math.sin(G.time * 3 + p.phase) * 2.5;
      const bSize = p.size * 0.9 + Math.sin(G.time * 2 + p.phase) * 0.6;
      const bx = wx + wobble, by = wy;
      const lifeRatio = p.life / p.maxLife;
      // Pop at end of life
      if (lifeRatio > 0.9) {
        const popAlpha = (1 - (lifeRatio - 0.9) * 10) * alpha;
        const popR = bSize * (1 + (lifeRatio - 0.9) * 15);
        ctx.strokeStyle = `rgba(180,230,255,${popAlpha * 0.4})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.arc(bx, by, popR, 0, PI2); ctx.stroke();
        for (let sp = 0; sp < 4; sp++) {
          const a = p.phase + sp * PI2 / 4;
          ctx.fillStyle = `rgba(200,240,255,${popAlpha * 0.3})`;
          ctx.beginPath(); ctx.arc(bx + Math.cos(a) * popR * 0.8, by + Math.sin(a) * popR * 0.8, 1, 0, PI2); ctx.fill();
        }
      } else {
        // Iridescent bubble body
        const iriHue = (G.time * 30 + p.phase * 100) % 360;
        ctx.globalAlpha = alpha * 0.35;
        ctx.strokeStyle = `hsla(${iriHue},60%,70%,0.6)`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(bx, by, bSize, 0, PI2); ctx.stroke();
        // Inner fill with subtle color
        ctx.fillStyle = `hsla(${(iriHue + 120) % 360},40%,80%,0.08)`;
        ctx.beginPath(); ctx.arc(bx, by, bSize, 0, PI2); ctx.fill();
        // Primary highlight
        ctx.fillStyle = `rgba(255,255,255,${alpha * 0.5})`;
        ctx.beginPath(); ctx.arc(bx - bSize * 0.3, by - bSize * 0.3, bSize * 0.3, 0, PI2); ctx.fill();
        // Secondary reflection
        ctx.fillStyle = `rgba(200,230,255,${alpha * 0.2})`;
        ctx.beginPath(); ctx.arc(bx + bSize * 0.2, by + bSize * 0.25, bSize * 0.15, 0, PI2); ctx.fill();
        // Rainbow sheen arc
        ctx.strokeStyle = `hsla(${(iriHue + 60) % 360},70%,75%,${alpha * 0.2})`;
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.arc(bx, by, bSize * 0.75, -0.8, 0.8); ctx.stroke();
        ctx.globalAlpha = 1;
      }

    // --- CRYSTAL SPARKLE: 4-pointed star with rainbow cycling ---
    } else if (p.type === 'sparkle' && th === 'crystal') {
      const flash = Math.pow(Math.max(0, Math.sin(G.time * 6 + p.phase * 10)), 6);
      if (flash > 0.05) {
        const hue = (G.time * 60 + p.phase * 200) % 360;
        const sSize = 2.5 + flash * 5;
        ctx.globalAlpha = flash * alpha;
        // 4-pointed star
        ctx.fillStyle = `hsla(${hue},80%,80%,1)`;
        ctx.beginPath();
        ctx.moveTo(wx, wy - sSize);
        ctx.lineTo(wx + sSize * 0.2, wy - sSize * 0.2);
        ctx.lineTo(wx + sSize, wy);
        ctx.lineTo(wx + sSize * 0.2, wy + sSize * 0.2);
        ctx.lineTo(wx, wy + sSize);
        ctx.lineTo(wx - sSize * 0.2, wy + sSize * 0.2);
        ctx.lineTo(wx - sSize, wy);
        ctx.lineTo(wx - sSize * 0.2, wy - sSize * 0.2);
        ctx.closePath(); ctx.fill();
        // Central bright core
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.9})`;
        ctx.beginPath(); ctx.arc(wx, wy, 1.5, 0, PI2); ctx.fill();
        // Outer glow
        const sg = ctx.createRadialGradient(wx, wy, 0, wx, wy, sSize * 2);
        sg.addColorStop(0, `hsla(${hue},80%,85%,${flash * 0.3})`);
        sg.addColorStop(1, `hsla(${hue},80%,85%,0)`);
        ctx.fillStyle = sg;
        ctx.fillRect(wx - sSize * 2, wy - sSize * 2, sSize * 4, sSize * 4);
        ctx.globalAlpha = 1;
      }

    // --- LEAF: fully shaped with veins, stem, curled edges, tumbling ---
    } else if (p.type === 'leaf') {
      const leafColors = ['#4a7a2a', '#6a8a30', '#8a7a20', '#aa6a10', '#7a3020'];
      const themeLeaf = th === 'mushroom' ? ['#7a3a6a', '#6a2a5a', '#8a4a7a'] :
                        th === 'crystal' ? ['#3a7a9a', '#4a8aaa', '#2a6a8a'] :
                        th === 'shadow' ? ['#3a3a5a', '#2a2a4a', '#4a3a6a'] : leafColors;
      const col = themeLeaf[p.colorIdx % themeLeaf.length];
      const tumbleScaleX = Math.cos(p.tumbleX);
      const tumbleScaleY = 0.3 + Math.abs(Math.cos(p.tumbleY)) * 0.7;

      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(p.rot);
      ctx.scale(tumbleScaleX, tumbleScaleY);
      ctx.globalAlpha = alpha;
      // Shadow on ground
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.beginPath(); ctx.ellipse(2, 10, p.size * 0.5, 1.5, 0, 0, PI2); ctx.fill();
      // Leaf shape (pointed oval with notch)
      const lw = p.size * 0.5, lh = p.size * 0.2;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(lw, 0);
      ctx.quadraticCurveTo(lw * 0.6, -lh * 1.5, 0, -lh * 0.3);
      ctx.quadraticCurveTo(-lw * 0.3, -lh * 0.8, -lw, 0);
      ctx.quadraticCurveTo(-lw * 0.3, lh * 0.8, 0, lh * 0.3);
      ctx.quadraticCurveTo(lw * 0.6, lh * 1.5, lw, 0);
      ctx.fill();
      // Central vein
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(-lw * 0.8, 0); ctx.lineTo(lw * 0.8, 0); ctx.stroke();
      // Side veins
      ctx.lineWidth = 0.3;
      for (let v = -2; v <= 2; v++) {
        if (v === 0) continue;
        const vx = v * lw * 0.25;
        ctx.beginPath(); ctx.moveTo(vx, 0); ctx.lineTo(vx + lw * 0.15, -lh * 0.6 * Math.sign(v)); ctx.stroke();
      }
      // Light highlight on one side
      ctx.fillStyle = 'rgba(255,255,200,0.15)';
      ctx.beginPath(); ctx.ellipse(lw * 0.2, -lh * 0.3, lw * 0.3, lh * 0.4, -0.3, 0, PI2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();

    // --- SPORE: glowing purple/pink with trail, pulsing size ---
    } else if (p.type === 'spore' && (th === 'mushroom' || th === 'underground')) {
      const pulse = 0.7 + Math.sin(G.time * 4 + p.phase) * 0.3;
      const sr = (1.5 + p.size * 0.3) * pulse;
      const hue = th === 'mushroom' ? [180, 80, 200] : [160, 120, 100];
      // Trail
      const twx = p.trailX * aw - G.camera.x;
      const twy = p.trailY * ah - G.camera.y;
      ctx.strokeStyle = `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha * 0.15})`;
      ctx.lineWidth = sr * 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(twx, twy); ctx.lineTo(wx, wy); ctx.stroke();
      // Outer glow
      const sg = ctx.createRadialGradient(wx, wy, 0, wx, wy, sr * 5);
      sg.addColorStop(0, `rgba(${hue[0]},${hue[1]},${hue[2]},${alpha * 0.2})`);
      sg.addColorStop(1, `rgba(${hue[0]},${hue[1]},${hue[2]},0)`);
      ctx.fillStyle = sg;
      ctx.fillRect(wx - sr * 5, wy - sr * 5, sr * 10, sr * 10);
      // Core
      ctx.fillStyle = `rgba(${hue[0] + 40},${hue[1] + 40},${hue[2] + 40},${alpha * 0.8})`;
      ctx.beginPath(); ctx.arc(wx, wy, sr, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(255,220,255,${alpha * pulse * 0.5})`;
      ctx.beginPath(); ctx.arc(wx, wy, sr * 0.4, 0, PI2); ctx.fill();

    // --- EMBER: orange sparks rising with cooling color shift ---
    } else if (p.type === 'ember' && (th === 'underground' || th === 'greattree')) {
      const lifeRatio = p.life / p.maxLife;
      const r = Math.floor(255 - lifeRatio * 100);
      const g = Math.floor(180 - lifeRatio * 150);
      const b = Math.floor(50 - lifeRatio * 50);
      const sz = (2 + p.size * 0.3) * (1 - lifeRatio * 0.6);
      // Trail
      const twx = p.trailX * aw - G.camera.x;
      const twy = p.trailY * ah - G.camera.y;
      ctx.strokeStyle = `rgba(${r},${g},${clamp(b, 0, 255)},${alpha * 0.3})`;
      ctx.lineWidth = sz * 0.6;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(twx, twy); ctx.lineTo(wx, wy); ctx.stroke();
      // Glow
      const eg = ctx.createRadialGradient(wx, wy, 0, wx, wy, sz * 4);
      eg.addColorStop(0, `rgba(${r},${g},${clamp(b, 0, 255)},${alpha * 0.25})`);
      eg.addColorStop(1, `rgba(${r},${g},${clamp(b, 0, 255)},0)`);
      ctx.fillStyle = eg;
      ctx.fillRect(wx - sz * 4, wy - sz * 4, sz * 8, sz * 8);
      // Core
      ctx.fillStyle = `rgba(${r},${g},${clamp(b, 0, 255)},${alpha})`;
      ctx.beginPath(); ctx.arc(wx, wy, sz, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,200,${alpha * 0.5 * (1 - lifeRatio)})`;
      ctx.beginPath(); ctx.arc(wx, wy, sz * 0.4, 0, PI2); ctx.fill();

    // --- SNOW/ICE: hexagonal shapes with sparkle ---
    } else if (p.type === 'snow' && th === 'crystal') {
      const sz = 2 + p.size * 0.3;
      const sparkle = Math.pow(Math.max(0, Math.sin(G.time * 5 + p.phase * 8)), 10);
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(p.rot * 0.3);
      ctx.globalAlpha = alpha * 0.7;
      // Hexagonal shape
      ctx.fillStyle = `rgba(220,240,255,${0.5 + sparkle * 0.5})`;
      ctx.beginPath();
      for (let h = 0; h < 6; h++) {
        const a = h * PI2 / 6;
        const hx = Math.cos(a) * sz, hy = Math.sin(a) * sz;
        if (h === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.closePath(); ctx.fill();
      // Crystal arms
      ctx.strokeStyle = 'rgba(200,230,255,0.4)';
      ctx.lineWidth = 0.4;
      for (let h = 0; h < 6; h++) {
        const a = h * PI2 / 6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * sz * 1.3, Math.sin(a) * sz * 1.3); ctx.stroke();
      }
      // Sparkle flash
      if (sparkle > 0.3) {
        ctx.fillStyle = `rgba(255,255,255,${sparkle * 0.7})`;
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, PI2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

    // --- SHADOW WISP: coiling dark tendrils ---
    } else if (p.type === 'shadow_wisp' && th === 'shadow') {
      ctx.globalAlpha = alpha * 0.5;
      const coil = G.time * 1.5 + p.phase;
      const segments = 6;
      ctx.strokeStyle = `rgba(40,20,60,0.4)`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      for (let s = 1; s <= segments; s++) {
        const t = s / segments;
        const cx2 = wx + Math.sin(coil + t * 3) * (8 + t * 10);
        const cy2 = wy - t * 15 + Math.cos(coil * 1.3 + t * 2) * 5;
        ctx.lineTo(cx2, cy2);
      }
      ctx.stroke();
      // Wispy fade at tip
      const tipX = wx + Math.sin(coil + 3) * 18;
      const tipY = wy - 15 + Math.cos(coil * 1.3 + 2) * 5;
      const tg = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 8);
      tg.addColorStop(0, `rgba(60,30,80,${alpha * 0.2})`);
      tg.addColorStop(1, 'rgba(60,30,80,0)');
      ctx.fillStyle = tg;
      ctx.fillRect(tipX - 8, tipY - 8, 16, 16);
      ctx.globalAlpha = 1;

    // --- DANDELION SEED: radiating filaments floating upward ---
    } else if (p.type === 'dandelion' && (th === 'forest' || th === 'hill' || th === 'treetop')) {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(Math.sin(G.time * 0.5 + p.phase) * 0.3);
      ctx.globalAlpha = alpha * 0.6;
      // Central seed
      ctx.fillStyle = '#8a7a50';
      ctx.beginPath(); ctx.ellipse(0, 0, 1, 1.5, 0, 0, PI2); ctx.fill();
      // Radiating filaments (parachute)
      ctx.strokeStyle = 'rgba(220,210,190,0.4)';
      ctx.lineWidth = 0.3;
      const filaments = 10 + (p.colorIdx * 2);
      for (let f = 0; f < filaments; f++) {
        const a = f * PI2 / filaments + Math.sin(G.time * 0.8 + f * 0.5 + p.phase) * 0.15;
        const fl = 4 + Math.sin(f * 2.3 + p.phase) * 1.5;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(a) * fl * 0.6, Math.sin(a) * fl * 0.6 - 1, Math.cos(a) * fl, Math.sin(a) * fl - 2);
        ctx.stroke();
        // Tiny tuft at end
        ctx.fillStyle = 'rgba(240,235,220,0.3)';
        ctx.beginPath(); ctx.arc(Math.cos(a) * fl, Math.sin(a) * fl - 2, 0.5, 0, PI2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

    // --- BUTTERFLY: detailed wings with eye spots ---
    } else if (p.type === 'butterfly' && (th === 'forest' || th === 'hill' || th === 'treetop')) {
      const wingFlap = Math.sin(p.wingPhase) * 0.7;
      const butterColors = [
        [[220, 120, 50], [250, 180, 80]],
        [[60, 100, 200], [100, 160, 240]],
        [[200, 60, 120], [240, 120, 160]],
        [[80, 180, 80], [140, 220, 120]],
        [[180, 80, 200], [220, 140, 240]],
      ];
      const cols = butterColors[p.colorIdx % butterColors.length];
      ctx.save();
      ctx.translate(wx, wy);
      ctx.globalAlpha = alpha * 0.85;
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.beginPath(); ctx.ellipse(2, 12, 6, 2, 0, 0, PI2); ctx.fill();
      // Body
      ctx.fillStyle = '#2a1a0a';
      ctx.beginPath(); ctx.ellipse(0, 0, 1.5, 5, 0, 0, PI2); ctx.fill();
      // Antennae
      ctx.strokeStyle = '#3a2a1a';
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.quadraticCurveTo(-3, -8, -4, -10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.quadraticCurveTo(3, -8, 4, -10); ctx.stroke();
      ctx.fillStyle = '#4a3a2a';
      ctx.beginPath(); ctx.arc(-4, -10, 0.8, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -10, 0.8, 0, PI2); ctx.fill();
      // Wings (perspective from wingFlap)
      const wingScaleX = Math.abs(wingFlap);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side * wingScaleX, 1);
        // Upper wing
        const ug = ctx.createRadialGradient(5, -2, 0, 5, -2, 10);
        ug.addColorStop(0, `rgb(${cols[1][0]},${cols[1][1]},${cols[1][2]})`);
        ug.addColorStop(1, `rgb(${cols[0][0]},${cols[0][1]},${cols[0][2]})`);
        ctx.fillStyle = ug;
        ctx.beginPath();
        ctx.moveTo(1, -3);
        ctx.quadraticCurveTo(6, -10, 10, -6);
        ctx.quadraticCurveTo(12, -1, 8, 1);
        ctx.quadraticCurveTo(4, 2, 1, 0);
        ctx.closePath(); ctx.fill();
        // Eye spot on upper wing
        ctx.fillStyle = `rgba(0,0,0,0.5)`;
        ctx.beginPath(); ctx.arc(6, -3, 2, 0, PI2); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,0.4)`;
        ctx.beginPath(); ctx.arc(6, -3, 1, 0, PI2); ctx.fill();
        // Lower wing
        ctx.fillStyle = `rgba(${cols[0][0]},${cols[0][1]},${cols[0][2]},0.9)`;
        ctx.beginPath();
        ctx.moveTo(1, 0);
        ctx.quadraticCurveTo(8, 2, 9, 5);
        ctx.quadraticCurveTo(7, 8, 3, 6);
        ctx.quadraticCurveTo(1, 4, 1, 1);
        ctx.closePath(); ctx.fill();
        // Wing edge highlight
        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
        ctx.lineWidth = 0.4;
        ctx.beginPath();
        ctx.moveTo(1, -3);
        ctx.quadraticCurveTo(6, -10, 10, -6);
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

    // --- DRAGONFLY: darting insect near water ---
    } else if (p.type === 'dragonfly_part' && (th === 'underwater' || th === 'forest' || th === 'hill')) {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.globalAlpha = alpha * 0.7;
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(2, 10, 5, 1.5, 0, 0, PI2); ctx.fill();
      // Body
      const bg = ctx.createLinearGradient(0, -6, 0, 8);
      bg.addColorStop(0, '#2080a0'); bg.addColorStop(1, '#105070');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 2, 7, 0, 0, PI2); ctx.fill();
      // Transparent wings
      const wingBuzz = Math.sin(p.wingPhase * 2) * 0.4;
      for (const side of [-1, 1]) {
        ctx.fillStyle = `rgba(180,220,255,${0.15 + Math.abs(wingBuzz) * 0.1})`;
        ctx.beginPath(); ctx.ellipse(side * 7 * Math.abs(wingBuzz + 0.6), -2, 7, 2.5, side * 0.2, 0, PI2); ctx.fill();
        ctx.fillStyle = `rgba(180,220,255,${0.1 + Math.abs(wingBuzz) * 0.08})`;
        ctx.beginPath(); ctx.ellipse(side * 5 * Math.abs(wingBuzz + 0.6), 1, 5, 2, side * 0.15, 0, PI2); ctx.fill();
      }
      // Eyes
      ctx.fillStyle = '#40d0c0';
      ctx.beginPath(); ctx.arc(-2, -6, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -6, 2, 0, PI2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();

    // --- RAIN: angled streaks with splash ---
    } else if (p.type === 'rain' && _weatherRain) {
      ctx.globalAlpha = alpha * 0.35;
      ctx.strokeStyle = 'rgba(180,200,220,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 4, wy + 12);
      ctx.stroke();
      // Splash at bottom of screen
      if (wy > canvas.height - 40 && p.life > p.maxLife * 0.8) {
        const splashAlpha = (1 - (p.life / p.maxLife - 0.8) * 5) * alpha * 0.4;
        ctx.fillStyle = `rgba(180,210,230,${splashAlpha})`;
        for (let sp = 0; sp < 3; sp++) {
          const sa = -Math.PI * 0.3 + sp * 0.3;
          const sd = 2 + sp;
          ctx.beginPath(); ctx.arc(wx + 4 + Math.cos(sa) * sd, wy + 12 + Math.sin(sa) * sd, 0.6, 0, PI2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

    // --- DUST MOTE: visible mainly in light beams ---
    } else if (p.type === 'dust') {
      const beamCheck = Math.sin(wx * 0.02 - 0.6 * wy * 0.015 + G.time * 0.15);
      const inBeam = beamCheck > 0.6;
      const dustAlpha = inBeam ? alpha * 0.5 : alpha * 0.12;
      const dustCol = th === 'underground' ? '#8a7a60' : th === 'greattree' ? '#6a5a40' : th === 'mushroom' ? '#7a5a7a' : '#aaa';
      ctx.globalAlpha = dustAlpha;
      ctx.fillStyle = dustCol;
      ctx.beginPath(); ctx.arc(wx, wy, p.size * 0.4 + (inBeam ? 0.5 : 0), 0, PI2); ctx.fill();
      if (inBeam) {
        ctx.fillStyle = `rgba(255,255,220,${dustAlpha * 0.3})`;
        ctx.beginPath(); ctx.arc(wx, wy, p.size * 0.2, 0, PI2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}

// ============================================================

// ============================================================
// ============================================================
// POST-PROCESSING (cinematic)

function renderPostFX() {
  const w = canvas.width, h = canvas.height;
  const cx = w / 2, cy = h / 2;
  const th = G.area ? G.area.theme : 'forest';

  // --- 1. THEMED DEPTH FOG (smooth distance-based with theme coloring) ---
  if (G.area && G.player) {
    const pcx = G.player.x - G.camera.x, pcy = G.player.y - G.camera.y;
    const fogColors = {
      forest: [20, 50, 15], underground: [30, 22, 12], treetop: [30, 40, 15],
      hill: [25, 45, 20], underwater: [10, 35, 60], mushroom: [40, 15, 45],
      crystal: [15, 30, 50], shadow: [15, 10, 25], greattree: [25, 18, 10],
    };
    const fc = fogColors[th] || [20, 20, 20];
    const fogRadius = Math.max(w, h) * 0.65;
    // Near fog (subtle, close)
    const nearFog = ctx.createRadialGradient(pcx, pcy, 100, pcx, pcy, fogRadius * 0.8);
    nearFog.addColorStop(0, 'rgba(0,0,0,0)');
    nearFog.addColorStop(0.7, `rgba(${fc[0]},${fc[1]},${fc[2]},0.05)`);
    nearFog.addColorStop(1, `rgba(${fc[0]},${fc[1]},${fc[2]},0.15)`);
    ctx.fillStyle = nearFog;
    ctx.fillRect(0, 0, w, h);
    // Far fog (stronger, edges)
    const farFog = ctx.createRadialGradient(pcx, pcy, 80, pcx, pcy, fogRadius);
    farFog.addColorStop(0, 'rgba(0,0,0,0)');
    farFog.addColorStop(0.5, 'rgba(0,0,0,0)');
    farFog.addColorStop(0.8, `rgba(${fc[0]},${fc[1]},${fc[2]},0.12)`);
    farFog.addColorStop(1, `rgba(${fc[0]},${fc[1]},${fc[2]},0.3)`);
    ctx.fillStyle = farFog;
    ctx.fillRect(0, 0, w, h);
  }

  // --- 2. ATMOSPHERIC SCATTERING (sky gradient at top) ---
  if (G.area) {
    const atmoColors = {
      forest: [40, 60, 80], underground: [25, 18, 12], treetop: [60, 70, 90],
      hill: [70, 90, 120], underwater: [15, 40, 70], mushroom: [45, 20, 50],
      crystal: [30, 50, 80], shadow: [15, 10, 25], greattree: [50, 40, 25],
    };
    const ac = atmoColors[th] || [40, 50, 60];
    const isIndoor = th === 'underground' || th === 'shadow';
    const atmoAlpha = isIndoor ? 0.06 : 0.04;
    const atmoGrad = ctx.createLinearGradient(0, 0, 0, h * 0.4);
    atmoGrad.addColorStop(0, `rgba(${ac[0]},${ac[1]},${ac[2]},${atmoAlpha})`);
    atmoGrad.addColorStop(1, `rgba(${ac[0]},${ac[1]},${ac[2]},0)`);
    ctx.fillStyle = atmoGrad;
    ctx.fillRect(0, 0, w, h * 0.4);
  }

  // --- 3. THEMED VIGNETTE (oval with theme-tinted edges) ---
  const maxR = Math.hypot(cx, cy);
  const vigColors = {
    forest: [10, 25, 5], underground: [15, 10, 5], treetop: [20, 18, 8],
    hill: [10, 20, 10], underwater: [5, 15, 35], mushroom: [20, 5, 25],
    crystal: [5, 15, 30], shadow: [10, 5, 20], greattree: [18, 12, 5],
  };
  const vc = vigColors[th] || [10, 10, 10];
  const vig = ctx.createRadialGradient(cx, cy, maxR * 0.3, cx, cy, maxR);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.55, 'rgba(0,0,0,0)');
  vig.addColorStop(0.75, `rgba(${vc[0]},${vc[1]},${vc[2]},0.15)`);
  vig.addColorStop(0.9, `rgba(${vc[0]},${vc[1]},${vc[2]},0.35)`);
  vig.addColorStop(1, `rgba(${vc[0]},${vc[1]},${vc[2]},0.6)`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // --- 4. CORNER SHADOWS (extra darkness in corners) ---
  const cornerR = maxR * 0.5;
  const corners = [[0, 0], [w, 0], [0, h], [w, h]];
  for (const [cx2, cy2] of corners) {
    const cg = ctx.createRadialGradient(cx2, cy2, cornerR * 0.6, cx2, cy2, cornerR);
    cg.addColorStop(0, 'rgba(0,0,0,0)');
    cg.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = cg;
    ctx.fillRect(cx2 - cornerR, cy2 - cornerR, cornerR * 2, cornerR * 2);
  }

  // --- 5. VOLUMETRIC GOD RAYS (8-10 shafts, perspective, dust) ---
  if (G.area && th !== 'underground' && th !== 'shadow') {
    ctx.save();
    const rayAngle = -0.55 + Math.sin(G.time * 0.12) * 0.06;
    ctx.translate(0, 0);
    ctx.rotate(rayAngle);
    const rayColorMap = {
      forest: [220, 200, 140], treetop: [230, 210, 150], hill: [210, 190, 130],
      underwater: [80, 160, 220], mushroom: [180, 120, 200], crystal: [100, 180, 240],
      greattree: [200, 170, 110],
    };
    const rayCol = rayColorMap[th] || [220, 200, 140];
    const baseRayAlpha = th === 'underwater' ? 0.025 : th === 'crystal' ? 0.035 : 0.03;
    const numRays = 9;
    for (let i = 0; i < numRays; i++) {
      const timeOff = G.time * 0.18 + i * 1.7;
      const rx = -120 + i * (w / (numRays - 2)) + Math.sin(timeOff) * 50;
      const brightness = 0.6 + Math.sin(G.time * 0.4 + i * 2.3) * 0.4;
      const topW = 15 + Math.sin(G.time * 0.25 + i * 3) * 8;
      const botW = topW * 2.5 + Math.sin(G.time * 0.15 + i) * 20;
      const rayAlpha = baseRayAlpha * brightness;
      // Trapezoidal ray (narrower at top, wider at bottom)
      ctx.beginPath();
      ctx.moveTo(rx - topW / 2, -60);
      ctx.lineTo(rx + topW / 2, -60);
      ctx.lineTo(rx + botW / 2, h * 1.5);
      ctx.lineTo(rx - botW / 2, h * 1.5);
      ctx.closePath();
      const rayGrad = ctx.createLinearGradient(rx, -60, rx, h * 1.5);
      rayGrad.addColorStop(0, `rgba(${rayCol[0]},${rayCol[1]},${rayCol[2]},${rayAlpha * 1.8})`);
      rayGrad.addColorStop(0.2, `rgba(${rayCol[0]},${rayCol[1]},${rayCol[2]},${rayAlpha})`);
      rayGrad.addColorStop(0.6, `rgba(${rayCol[0]},${rayCol[1]},${rayCol[2]},${rayAlpha * 0.6})`);
      rayGrad.addColorStop(1, `rgba(${rayCol[0]},${rayCol[1]},${rayCol[2]},0)`);
      ctx.fillStyle = rayGrad;
      ctx.fill();
      // Dust motes inside ray
      const dustCount = 3;
      for (let d = 0; d < dustCount; d++) {
        const dy = ((G.time * 15 + i * 200 + d * 350) % (h * 1.6)) - 60;
        const dx = rx + Math.sin(G.time * 0.5 + d * 2 + i) * (topW + (botW - topW) * (dy / (h * 1.5))) * 0.3;
        const dustBright = Math.sin(G.time * 3 + d * 5 + i * 2) * 0.5 + 0.5;
        ctx.fillStyle = `rgba(${rayCol[0]},${rayCol[1]},${rayCol[2]},${rayAlpha * dustBright * 3})`;
        ctx.beginPath(); ctx.arc(dx, dy, 1 + dustBright, 0, PI2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // --- 6. UNDERWATER CAUSTICS OVERLAY ---
  if (th === 'underwater') {
    ctx.globalAlpha = 0.04;
    for (let i = 0; i < 6; i++) {
      const cx2 = w * 0.2 + i * w * 0.12 + Math.sin(G.time * (0.8 + i * 0.3) + i * 2) * 60;
      const cy2 = h * 0.3 + Math.cos(G.time * (0.6 + i * 0.2) + i * 3) * 50;
      const cr = 40 + Math.sin(G.time * 0.5 + i) * 20;
      const cg = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, cr);
      cg.addColorStop(0, 'rgba(100,200,255,0.5)');
      cg.addColorStop(0.6, 'rgba(80,180,240,0.2)');
      cg.addColorStop(1, 'rgba(60,160,220,0)');
      ctx.fillStyle = cg;
      ctx.fillRect(cx2 - cr, cy2 - cr, cr * 2, cr * 2);
    }
    ctx.globalAlpha = 1;
  }

  // --- 7. BLOOM EFFECT (bright area soft glow) ---
  if (G.area) {
    const bloomAlpha = th === 'crystal' ? 0.03 : th === 'mushroom' ? 0.025 : 0.015;
    if (G.player) {
      const px = G.player.x - G.camera.x, py = G.player.y - G.camera.y;
      const bg = ctx.createRadialGradient(px, py, 0, px, py, 60);
      bg.addColorStop(0, `rgba(255,240,200,${bloomAlpha * 2})`);
      bg.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(px - 60, py - 60, 120, 120);
    }
  }

  // --- 8. HEAT SHIMMER (underground/mushroom bottom of screen) ---
  if (th === 'underground' || th === 'mushroom') {
    const shimmerH = h * 0.15;
    const shimmerY = h - shimmerH;
    const shimmerGrad = ctx.createLinearGradient(0, shimmerY, 0, h);
    const shimCol = th === 'mushroom' ? '50,20,50' : '30,20,10';
    shimmerGrad.addColorStop(0, `rgba(${shimCol},0)`);
    shimmerGrad.addColorStop(0.5, `rgba(${shimCol},0.04)`);
    shimmerGrad.addColorStop(1, `rgba(${shimCol},0.08)`);
    ctx.fillStyle = shimmerGrad;
    ctx.fillRect(0, shimmerY, w, shimmerH);
    // Wavy heat lines
    ctx.strokeStyle = `rgba(${shimCol},0.03)`;
    ctx.lineWidth = 1.5;
    for (let hl = 0; hl < 3; hl++) {
      const hly = shimmerY + hl * shimmerH * 0.3 + 10;
      ctx.beginPath();
      for (let hx = 0; hx <= w; hx += 8) {
        const hy = hly + Math.sin(G.time * 2 + hx * 0.03 + hl * 2) * 2;
        if (hx === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.stroke();
    }
  }

  // --- 9. DYNAMIC COLOR GRADING PER THEME ---
  if (G.area) {
    const gradeMap = {
      forest: 'rgba(15,35,8,0.07)',
      underground: 'rgba(20,15,8,0.12)',
      treetop: 'rgba(30,25,8,0.07)',
      hill: 'rgba(15,30,12,0.06)',
      underwater: 'rgba(8,18,45,0.12)',
      mushroom: 'rgba(30,8,35,0.09)',
      crystal: 'rgba(8,20,40,0.09)',
      shadow: 'rgba(15,8,25,0.14)',
      greattree: 'rgba(25,15,6,0.09)',
    };
    ctx.fillStyle = gradeMap[th] || 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, w, h);
    // Secondary warm/cool push
    const pushMap = {
      forest: 'rgba(20,10,0,0.03)',
      underground: 'rgba(15,8,0,0.04)',
      underwater: 'rgba(0,5,15,0.04)',
      crystal: 'rgba(0,8,15,0.03)',
      mushroom: 'rgba(10,0,10,0.03)',
      shadow: 'rgba(5,0,10,0.04)',
    };
    if (pushMap[th]) {
      ctx.fillStyle = pushMap[th];
      ctx.fillRect(0, 0, w, h);
    }
  }

  // --- 10. FILM GRAIN (animated noise overlay) ---
  const grainAlpha = 0.015;
  const grainTime = Math.floor(G.time * 12);
  ctx.fillStyle = `rgba(0,0,0,${grainAlpha})`;
  for (let gy = 0; gy < h; gy += 4) {
    for (let gx = 0; gx < w; gx += 4) {
      if (((gx * 7 + gy * 13 + grainTime * 31) & 0xff) > 128) {
        ctx.fillRect(gx, gy, 4, 4);
      }
    }
  }

  // --- 11. SCANLINES (subtle CRT stylization) ---
  ctx.fillStyle = 'rgba(0,0,0,0.025)';
  for (let sy = 0; sy < h; sy += 3) {
    ctx.fillRect(0, sy, w, 1);
  }

  // --- 12. LENS FLARE (near bright sources / boss arenas) ---
  if (G.boss && G.area) {
    const bx = G.boss.x - G.camera.x, by = G.boss.y - G.camera.y;
    const bDist = Math.hypot(bx - cx, by - cy);
    if (bDist < maxR * 0.8) {
      const flareStrength = (1 - bDist / (maxR * 0.8)) * 0.08;
      // Primary flare
      const fg = ctx.createRadialGradient(bx, by, 0, bx, by, 50);
      fg.addColorStop(0, `rgba(255,220,150,${flareStrength})`);
      fg.addColorStop(0.5, `rgba(255,200,100,${flareStrength * 0.3})`);
      fg.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(bx - 50, by - 50, 100, 100);
      // Ghost flares along line from boss to center
      const dx = cx - bx, dy = cy - by;
      for (let f = 0; f < 3; f++) {
        const ft = 0.3 + f * 0.25;
        const gfx = bx + dx * ft, gfy = by + dy * ft;
        const gfr = 8 + f * 5;
        const gfColors = ['rgba(255,180,100,', 'rgba(100,200,255,', 'rgba(200,150,255,'];
        ctx.fillStyle = gfColors[f] + `${flareStrength * 0.4})`;
        ctx.beginPath(); ctx.arc(gfx, gfy, gfr, 0, PI2); ctx.fill();
      }
    }
  }

  // --- 13. ENHANCED CHROMATIC ABERRATION ---
  if (G.area) {
    const edgeW = 40;
    // Left — red shift with gradient
    const lgR = ctx.createLinearGradient(0, 0, edgeW, 0);
    lgR.addColorStop(0, 'rgba(255,0,0,0.025)');
    lgR.addColorStop(1, 'rgba(255,0,0,0)');
    ctx.fillStyle = lgR;
    ctx.fillRect(0, 0, edgeW, h);
    // Right — cyan shift with gradient
    const rgC = ctx.createLinearGradient(w - edgeW, 0, w, 0);
    rgC.addColorStop(0, 'rgba(0,255,255,0)');
    rgC.addColorStop(1, 'rgba(0,255,255,0.025)');
    ctx.fillStyle = rgC;
    ctx.fillRect(w - edgeW, 0, edgeW, h);
    // Top — magenta
    const tgM = ctx.createLinearGradient(0, 0, 0, edgeW * 0.7);
    tgM.addColorStop(0, 'rgba(255,0,255,0.015)');
    tgM.addColorStop(1, 'rgba(255,0,255,0)');
    ctx.fillStyle = tgM;
    ctx.fillRect(0, 0, w, edgeW * 0.7);
    // Bottom — green
    const bgG = ctx.createLinearGradient(0, h - edgeW * 0.7, 0, h);
    bgG.addColorStop(0, 'rgba(0,255,0,0)');
    bgG.addColorStop(1, 'rgba(0,255,0,0.015)');
    ctx.fillStyle = bgG;
    ctx.fillRect(0, h - edgeW * 0.7, w, edgeW * 0.7);
  }

  // --- 14. RAIN OVERLAY (if weather is rain) ---
  if (_weatherRain && G.area) {
    // Rain mist at ground level
    const rainMist = ctx.createLinearGradient(0, h * 0.7, 0, h);
    rainMist.addColorStop(0, 'rgba(150,170,190,0)');
    rainMist.addColorStop(1, 'rgba(150,170,190,0.06)');
    ctx.fillStyle = rainMist;
    ctx.fillRect(0, h * 0.7, w, h * 0.3);
    // Overall rain tint
    ctx.fillStyle = 'rgba(100,120,140,0.03)';
    ctx.fillRect(0, 0, w, h);
  }
}



// PLAYER RENDERING (detailed 3D-style)
// ============================================================
function renderPlayer() {
  const p = G.player;
  if (!p) return;
  const sx = p.x - G.camera.x, sy = p.y - G.camera.y;
  if (p.invincible > 0 && Math.floor(p.invincible * 10) % 2 === 0) return;

  const moving = Math.abs(p.walkFrame) > 0.1;
  const breath = Math.sin(G.time * 2.5) * 0.8;
  const speedRatio = clamp(p.speed / 120, 0.5, 2.5);

  ctx.save();
  ctx.translate(sx, sy);

  // === 3-LAYER SHADOW SYSTEM ===
  // Layer 1: soft outer shadow (ambient)
  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  ctx.beginPath(); ctx.ellipse(3, 14, 20, 8, 0.1, 0, PI2); ctx.fill();
  // Layer 2: medium contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(2, 12, 15, 6, 0.05, 0, PI2); ctx.fill();
  // Layer 3: hard inner shadow (directly under body)
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(1, 10, 10, 4, 0, 0, PI2); ctx.fill();

  // === LEGS (6 legs, tripod gait, 3 segments each) ===
  const legPhase = p.walkFrame;
  const legPositions = [
    { side: -1, yOff: -6, group: 0 },  // front-left
    { side: 1,  yOff: -6, group: 1 },  // front-right
    { side: -1, yOff: 0,  group: 1 },  // mid-left
    { side: 1,  yOff: 0,  group: 0 },  // mid-right
    { side: -1, yOff: 6,  group: 0 },  // rear-left
    { side: 1,  yOff: 6,  group: 1 },  // rear-right
  ];

  for (const leg of legPositions) {
    const phase = leg.group === 0 ? Math.sin(legPhase) : Math.sin(legPhase + Math.PI);
    const liftAmt = moving ? Math.max(0, phase) * 3 : 0;
    const strideAmt = moving ? phase * 4 : 0;
    const baseX = leg.side * 10;
    const baseY = leg.yOff;

    // Coxa (first segment, thick)
    const coxaEndX = baseX + leg.side * 5;
    const coxaEndY = baseY + strideAmt * 0.2;

    // Femur (second segment, medium)
    const femurEndX = coxaEndX + leg.side * 6;
    const femurEndY = coxaEndY + strideAmt * 0.4 - liftAmt * 0.5;

    // Tarsus (third segment, thin, touches ground)
    const tarsusEndX = femurEndX + leg.side * 4;
    const tarsusEndY = femurEndY + 3 + strideAmt * 0.3 - liftAmt;

    // Leg shadow
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.arc(tarsusEndX + 1, tarsusEndY + 10 - liftAmt * 0.3, 1.5, 0, PI2); ctx.fill();

    // Draw segments
    ctx.lineCap = 'round';
    // Coxa
    ctx.strokeStyle = '#4a3018';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(coxaEndX, coxaEndY); ctx.stroke();
    // Femur
    ctx.strokeStyle = '#5a3a20';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(coxaEndX, coxaEndY); ctx.lineTo(femurEndX, femurEndY); ctx.stroke();
    // Tarsus
    ctx.strokeStyle = '#6a4a28';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(femurEndX, femurEndY); ctx.lineTo(tarsusEndX, tarsusEndY); ctx.stroke();

    // Joint dots
    ctx.fillStyle = '#5a4025';
    ctx.beginPath(); ctx.arc(coxaEndX, coxaEndY, 1.8, 0, PI2); ctx.fill();
    ctx.fillStyle = '#6a5030';
    ctx.beginPath(); ctx.arc(femurEndX, femurEndY, 1.4, 0, PI2); ctx.fill();

    // Footstep dust when leg touches down
    if (moving && liftAmt < 0.5 && phase < -0.8) {
      ctx.fillStyle = 'rgba(140,120,80,0.15)';
      ctx.beginPath(); ctx.arc(tarsusEndX, tarsusEndY + 2, 3 + Math.random(), 0, PI2); ctx.fill();
    }
  }

  // === ABDOMEN (rear, larger oval with segments) ===
  const abdBreath = 1 + breath * 0.02;
  const abdGrad = ctx.createRadialGradient(-3, 3, 2, 2, 7, 16 * abdBreath);
  abdGrad.addColorStop(0, '#c8a050');
  abdGrad.addColorStop(0.25, '#b89040');
  abdGrad.addColorStop(0.55, '#8a6a30');
  abdGrad.addColorStop(0.85, '#5a4018');
  abdGrad.addColorStop(1, '#3a2810');
  ctx.fillStyle = abdGrad;
  ctx.beginPath(); ctx.ellipse(0, 2, 11 * abdBreath, 13 * abdBreath, 0, 0, PI2); ctx.fill();
  // Abdomen outline
  ctx.strokeStyle = 'rgba(50,30,10,0.35)';
  ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.ellipse(0, 2, 11 * abdBreath, 13 * abdBreath, 0, 0, PI2); ctx.stroke();
  // Segment lines on abdomen (4 horizontal)
  ctx.strokeStyle = 'rgba(60,40,15,0.3)';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 4; i++) {
    const segY = -4 + i * 4;
    const segW = 9 * Math.sin((i + 1) / 5 * Math.PI) * abdBreath;
    ctx.beginPath();
    ctx.moveTo(-segW, segY);
    ctx.quadraticCurveTo(0, segY + 0.8, segW, segY);
    ctx.stroke();
  }

  // === ELYTRA (wing cases) ===
  const elytraOpen = moving ? Math.sin(G.time * 8) * 1.5 * speedRatio : 0;
  const facingAngle = { up: 0, down: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 }[p.facing] || 0;
  const iriShift = Math.sin(facingAngle + G.time * 0.5) * 15;

  // Left wing case
  ctx.save();
  ctx.translate(-1 - elytraOpen * 0.5, -2);
  const leftElytra = ctx.createRadialGradient(-2, -3, 1, 2, 2, 11);
  leftElytra.addColorStop(0, `rgb(${clamp(130 + iriShift, 60, 200)},${clamp(95 - iriShift * 0.3, 50, 150)},${clamp(40 + iriShift * 0.5, 20, 100)})`);
  leftElytra.addColorStop(0.4, `rgb(${clamp(100 + iriShift * 0.5, 50, 160)},${clamp(70, 40, 120)},30)`);
  leftElytra.addColorStop(1, '#3a2510');
  ctx.fillStyle = leftElytra;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.bezierCurveTo(-10, -8, -11, 4, -4, 8);
  ctx.bezierCurveTo(-1, 9, 0, 8, 0, 8);
  ctx.lineTo(0, -10);
  ctx.fill();
  // Hexagonal texture pattern
  ctx.strokeStyle = 'rgba(80,55,20,0.15)';
  ctx.lineWidth = 0.3;
  for (let hy = -8; hy < 7; hy += 3) {
    for (let hx = -9; hx < 0; hx += 3) {
      const off = (hy % 2) * 1.5;
      ctx.beginPath(); ctx.arc(hx + off, hy, 1.2, 0, PI2); ctx.stroke();
    }
  }
  // Specular highlight
  ctx.fillStyle = `rgba(255,235,190,${0.25 + Math.sin(G.time * 0.8) * 0.05})`;
  ctx.beginPath(); ctx.ellipse(-4, -5, 4, 2.5, -0.4, 0, PI2); ctx.fill();
  ctx.restore();

  // Right wing case
  ctx.save();
  ctx.translate(1 + elytraOpen * 0.5, -2);
  const rightElytra = ctx.createRadialGradient(2, -3, 1, -1, 2, 11);
  rightElytra.addColorStop(0, `rgb(${clamp(125 - iriShift * 0.5, 60, 190)},${clamp(90 + iriShift * 0.2, 50, 150)},${clamp(35 - iriShift * 0.3, 20, 90)})`);
  rightElytra.addColorStop(0.4, `rgb(${clamp(95 - iriShift * 0.3, 50, 150)},${clamp(68, 40, 120)},28)`);
  rightElytra.addColorStop(1, '#382410');
  ctx.fillStyle = rightElytra;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.bezierCurveTo(10, -8, 11, 4, 4, 8);
  ctx.bezierCurveTo(1, 9, 0, 8, 0, 8);
  ctx.lineTo(0, -10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,55,20,0.15)';
  ctx.lineWidth = 0.3;
  for (let hy = -8; hy < 7; hy += 3) {
    for (let hx = 0; hx < 9; hx += 3) {
      const off = (hy % 2) * 1.5;
      ctx.beginPath(); ctx.arc(hx + off, hy, 1.2, 0, PI2); ctx.stroke();
    }
  }
  ctx.fillStyle = `rgba(255,235,190,${0.15 + Math.sin(G.time * 0.8 + 1) * 0.04})`;
  ctx.beginPath(); ctx.ellipse(3, -4, 3, 2, 0.3, 0, PI2); ctx.fill();
  ctx.restore();

  // Wing shimmer (visible between elytra when moving)
  if (moving && elytraOpen > 0.5) {
    const wingAlpha = elytraOpen * 0.08;
    ctx.fillStyle = `rgba(200,220,255,${wingAlpha})`;
    ctx.beginPath(); ctx.ellipse(-5, -1, 8, 4, -0.2, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, -1, 8, 4, 0.2, 0, PI2); ctx.fill();
    // Wing veins
    ctx.strokeStyle = `rgba(180,200,240,${wingAlpha * 0.6})`;
    ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.moveTo(-2, -1); ctx.lineTo(-10, -3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, -1); ctx.lineTo(10, -3); ctx.stroke();
  }

  // === THORAX (front section connecting head) ===
  const thoraxGrad = ctx.createRadialGradient(-1, -9, 1, 1, -6, 7);
  thoraxGrad.addColorStop(0, '#b88a40');
  thoraxGrad.addColorStop(0.5, '#8a6830');
  thoraxGrad.addColorStop(1, '#5a4018');
  ctx.fillStyle = thoraxGrad;
  ctx.beginPath();
  ctx.moveTo(-6, -5);
  ctx.bezierCurveTo(-8, -10, -5, -14, 0, -14);
  ctx.bezierCurveTo(5, -14, 8, -10, 6, -5);
  ctx.closePath();
  ctx.fill();
  // Chitinous texture lines on thorax
  ctx.strokeStyle = 'rgba(70,45,15,0.25)';
  ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(-5, -8); ctx.quadraticCurveTo(0, -7.5, 5, -8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-4, -11); ctx.quadraticCurveTo(0, -10.5, 4, -11); ctx.stroke();
  // Iridescent sheen on thorax
  const sheenX = Math.sin(facingAngle + G.time * 0.3) * 3;
  ctx.fillStyle = `rgba(180,220,255,${0.06 + Math.sin(G.time + facingAngle) * 0.03})`;
  ctx.beginPath(); ctx.ellipse(sheenX, -10, 3, 2, 0, 0, PI2); ctx.fill();

  // === HEAD ===
  const hd = { up: [0, -17], down: [0, 13], left: [-13, -4], right: [13, -4] }[p.facing];
  const headTilt = Math.sin(G.time * 1.5) * 0.03;

  ctx.save();
  ctx.translate(hd[0], hd[1]);
  ctx.rotate(headTilt);

  // Head body
  const headGrad = ctx.createRadialGradient(-2, -2, 1, 1, 1, 8);
  headGrad.addColorStop(0, '#9a7a40');
  headGrad.addColorStop(0.4, '#7a5a30');
  headGrad.addColorStop(0.8, '#4a3018');
  headGrad.addColorStop(1, '#2a1808');
  ctx.fillStyle = headGrad;
  ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, PI2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,25,10,0.35)';
  ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, PI2); ctx.stroke();

  // Compound eyes with faceted look
  const eyeOff = { up: [[-3, -2], [3, -2]], down: [[-3, 2], [3, 2]], left: [[-3, -1], [-3, 3]], right: [[3, -1], [3, 3]] }[p.facing];
  const th = G.area?.theme || 'forest';
  const darkTheme = (th === 'underground' || th === 'shadow' || th === 'greattree');

  for (const [ex, ey] of eyeOff) {
    // Eye base (dark)
    ctx.fillStyle = '#1a1008';
    ctx.beginPath(); ctx.ellipse(ex, ey, 2.8, 2.2, 0, 0, PI2); ctx.fill();
    // Faceted hexagonal pattern
    const eyeCol = darkTheme ? 'rgba(200,255,180,0.7)' : 'rgba(255,240,200,0.6)';
    ctx.fillStyle = eyeCol;
    for (let fi = 0; fi < 5; fi++) {
      const fa = (fi / 5) * PI2;
      ctx.beginPath(); ctx.arc(ex + Math.cos(fa) * 1.2, ey + Math.sin(fa) * 0.9, 0.6, 0, PI2); ctx.fill();
    }
    ctx.fillStyle = darkTheme ? 'rgba(180,255,150,0.3)' : 'rgba(255,230,180,0.25)';
    ctx.beginPath(); ctx.arc(ex, ey, 0.5, 0, PI2); ctx.fill();
    // Eye glow in dark themes
    if (darkTheme) {
      const eyeGlow = ctx.createRadialGradient(ex, ey, 1, ex, ey, 8);
      eyeGlow.addColorStop(0, 'rgba(180,255,150,0.15)');
      eyeGlow.addColorStop(1, 'rgba(180,255,150,0)');
      ctx.fillStyle = eyeGlow;
      ctx.fillRect(ex - 8, ey - 8, 16, 16);
    }
  }

  // Antennae
  const antSway = Math.sin(G.time * 3 + (moving ? p.walkFrame * 2 : 0)) * 4;
  const antSway2 = Math.sin(G.time * 3.3 + 1.5 + (moving ? p.walkFrame * 2 : 0)) * 4;
  const antBase = { up: [0, -5], down: [0, 5], left: [-5, 0], right: [5, 0] }[p.facing];
  const antDir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.facing];

  ctx.strokeStyle = '#5a3a18';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  // Left antenna (3 segments)
  const la1x = antBase[0] - 2, la1y = antBase[1];
  const la2x = la1x + antDir[0] * 5 - 3 + antSway * 0.3, la2y = la1y + antDir[1] * 5 - 3;
  const la3x = la2x + antDir[0] * 4 - 2 + antSway * 0.7, la3y = la2y + antDir[1] * 4 - 4 + antSway * 0.2;
  ctx.beginPath(); ctx.moveTo(la1x, la1y); ctx.quadraticCurveTo(la2x, la2y, la3x, la3y); ctx.stroke();
  ctx.fillStyle = '#7a5a30';
  ctx.beginPath(); ctx.arc(la3x, la3y, 1, 0, PI2); ctx.fill();
  // Right antenna
  const ra1x = antBase[0] + 2, ra1y = antBase[1];
  const ra2x = ra1x + antDir[0] * 5 + 3 + antSway2 * 0.3, ra2y = ra1y + antDir[1] * 5 - 3;
  const ra3x = ra2x + antDir[0] * 4 + 2 + antSway2 * 0.7, ra3y = ra2y + antDir[1] * 4 - 4 + antSway2 * 0.2;
  ctx.beginPath(); ctx.moveTo(ra1x, ra1y); ctx.quadraticCurveTo(ra2x, ra2y, ra3x, ra3y); ctx.stroke();
  ctx.fillStyle = '#7a5a30';
  ctx.beginPath(); ctx.arc(ra3x, ra3y, 1, 0, PI2); ctx.fill();

  // Mandibles
  if (p.facing !== 'up') {
    const mDir = p.facing === 'down' ? 1 : 0;
    const mx = p.facing === 'left' ? -4 : p.facing === 'right' ? 4 : 0;
    const my = p.facing === 'down' ? 5 : 2;
    const attackAnim = p.attacking ? Math.sin(p.attackTimer * 20) * 2 + 3 : 0;
    const mOpen = 1 + attackAnim;

    ctx.strokeStyle = '#5a3a15';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    // Left mandible (curved)
    ctx.beginPath();
    ctx.moveTo(mx - 2, my);
    ctx.quadraticCurveTo(mx - 3 - mOpen, my + 2 + mDir, mx - 2 - mOpen * 1.2, my + 5 + mDir);
    ctx.stroke();
    // Right mandible
    ctx.beginPath();
    ctx.moveTo(mx + 2, my);
    ctx.quadraticCurveTo(mx + 3 + mOpen, my + 2 + mDir, mx + 2 + mOpen * 1.2, my + 5 + mDir);
    ctx.stroke();
    // Mandible tips
    ctx.fillStyle = '#3a2008';
    ctx.beginPath(); ctx.arc(mx - 2 - mOpen * 1.2, my + 5 + mDir, 1, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + 2 + mOpen * 1.2, my + 5 + mDir, 1, 0, PI2); ctx.fill();

    // Attack motion blur arc
    if (p.attacking && p.attackTimer > 0.1) {
      ctx.strokeStyle = `rgba(200,180,100,${p.attackTimer * 2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my + 2, 8, -Math.PI * 0.3, Math.PI * 0.3);
      ctx.stroke();
    }
  }

  ctx.restore(); // head transform

  // === CHARGE EFFECT ===
  if (p.charging && p.chargeTimer > 0) {
    const chargeT = clamp(p.chargeTimer / 1.5, 0, 1);
    // Inner glow
    const chargeGlow = ctx.createRadialGradient(0, 0, 3, 0, 0, 20 + chargeT * 15);
    chargeGlow.addColorStop(0, `rgba(255,220,80,${chargeT * 0.35})`);
    chargeGlow.addColorStop(0.5, `rgba(255,180,40,${chargeT * 0.15})`);
    chargeGlow.addColorStop(1, 'rgba(255,150,20,0)');
    ctx.fillStyle = chargeGlow;
    ctx.fillRect(-35, -35, 70, 70);
    // Spiral particles
    for (let i = 0; i < 6; i++) {
      const angle = G.time * 4 + i * PI2 / 6;
      const r = 18 - chargeT * 10;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      ctx.fillStyle = `rgba(255,230,100,${chargeT * 0.6})`;
      ctx.beginPath(); ctx.arc(px, py, 1.5 + chargeT, 0, PI2); ctx.fill();
    }
    // Ground tremor circles
    ctx.strokeStyle = `rgba(200,180,100,${chargeT * 0.3})`;
    ctx.lineWidth = 1;
    const tremR = 12 + Math.sin(G.time * 15) * 3;
    ctx.beginPath(); ctx.ellipse(0, 10, tremR, tremR * 0.35, 0, 0, PI2); ctx.stroke();
  }

  // === ATTACK SPARK PARTICLES ===
  if (p.attacking && p.attackTimer > 0.15) {
    const atkDir = { up: [0, -20], down: [0, 20], left: [-20, 0], right: [20, 0] }[p.facing];
    for (let i = 0; i < 4; i++) {
      const sparkX = atkDir[0] + (Math.random() - 0.5) * 15;
      const sparkY = atkDir[1] + (Math.random() - 0.5) * 15;
      ctx.fillStyle = `rgba(255,${200 + Math.random() * 55},80,${p.attackTimer * 3})`;
      ctx.beginPath(); ctx.arc(sparkX, sparkY, 1 + Math.random() * 1.5, 0, PI2); ctx.fill();
    }
  }

  // === RIM LIGHT (subtle edge highlight from light direction) ===
  ctx.strokeStyle = `rgba(255,240,200,0.12)`;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(-3, -1, 12, 14, 0, Math.PI * 0.7, Math.PI * 1.5); ctx.stroke();

  // === DAMAGE FLASH OVERLAY ===
  if (p.invincible > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255,40,40,${Math.sin(G.time * 20) * 0.15 + 0.1})`;
    ctx.fillRect(-20, -20, 40, 40);
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}


// ============================================================
// NPC RENDERING (detailed)
// ============================================================
function renderNPCs() {
  for (const npc of G.entities) {
    if (npc.type !== 'npc') continue;
    const sx = npc.x - G.camera.x, sy = npc.y - G.camera.y;
    const bob = Math.sin(G.time * 2 + npc.x * 0.1) * 1.5;

    ctx.save();
    ctx.translate(sx, sy + bob);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(1, 11 - bob, 11, 4.5, 0, 0, PI2); ctx.fill();

    const sp = npc.sprite;

    if (sp === 'eishka') {
      const eGrad = ctx.createRadialGradient(-3, -4, 3, 2, 3, 22);
      eGrad.addColorStop(0, '#6a3a7a'); eGrad.addColorStop(1, '#4a1a5a');
      ctx.fillStyle = eGrad;
      ctx.beginPath(); ctx.ellipse(0, 0, 18, 20, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(140,60,180,0.3)';
      ctx.beginPath(); ctx.ellipse(0, -4, 10, 8, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#4a1a5a'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const ly = -10 + i * 6, sw = Math.sin(G.time * 2 + i) * 3;
        ctx.beginPath(); ctx.moveTo(-18, ly); ctx.quadraticCurveTo(-28 + sw, ly - 6, -24, ly - 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(18, ly); ctx.quadraticCurveTo(28 + sw, ly - 6, 24, ly - 16); ctx.stroke();
      }
      ctx.fillStyle = '#ff4466';
      for (let i = -1; i <= 1; i += 2) for (let j = 0; j < 3; j++) {
        ctx.beginPath(); ctx.arc(i * (4 + j * 2), -10 + j * 4, 2.5 - j * 0.3, 0, PI2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,60,100,0.15)';
      ctx.beginPath(); ctx.ellipse(0, -6, 12, 8, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-5, -8, 6, 4, -0.4, 0, PI2); ctx.fill();
    } else if (sp === 'dragonfly') {
      const bg = ctx.createLinearGradient(0, -14, 0, 14);
      bg.addColorStop(0, '#30a0d0'); bg.addColorStop(1, '#1060a0');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 14, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(180,220,255,0.25)';
      ctx.beginPath(); ctx.ellipse(-10, -4, 10, 4, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -4, 10, 4, 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(180,220,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-8, 2, 8, 3, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(8, 2, 8, 3, 0.2, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(100,180,220,0.3)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(-2, -4); ctx.lineTo(-18, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(18, -6); ctx.stroke();
      ctx.fillStyle = '#40e0d0';
      ctx.beginPath(); ctx.arc(-3, -10, 3.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -10, 3.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(-3, -10, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -10, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'stag_beetle') {
      const bg = ctx.createRadialGradient(-2, -2, 2, 1, 2, 14);
      bg.addColorStop(0, '#5a3020'); bg.addColorStop(1, '#3a1810');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 13, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#6a4030'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-4, -12); ctx.quadraticCurveTo(-10, -20, -4, -22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, -12); ctx.quadraticCurveTo(10, -20, 4, -22); ctx.stroke();
      ctx.strokeStyle = '#2a1008'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 8); ctx.stroke();
      ctx.fillStyle = '#ff8844';
      ctx.beginPath(); ctx.arc(-4, -6, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -6, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-3, -4, 4, 3, -0.3, 0, PI2); ctx.fill();
    } else if (sp === 'honeybee') {
      const bg = ctx.createRadialGradient(-1, -2, 2, 1, 2, 11);
      bg.addColorStop(0, '#e8c030'); bg.addColorStop(1, '#b08010');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#2a1a08';
      for (let i = -1; i <= 2; i++) ctx.fillRect(-9, -3 + i * 5, 18, 2);
      ctx.strokeStyle = 'rgba(230,200,80,0.4)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 12, 0, 0, PI2); ctx.stroke();
      ctx.fillStyle = 'rgba(200,220,255,0.3)';
      ctx.beginPath(); ctx.ellipse(-7, -6, 6, 3, -0.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(7, -6, 6, 3, 0.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-3, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'grasshopper') {
      ctx.fillStyle = '#4a8a30';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 13, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a7020'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-7, 4); ctx.lineTo(-14, -6); ctx.lineTo(-16, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, 4); ctx.lineTo(14, -6); ctx.lineTo(16, 8); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-6, -2); ctx.lineTo(-10, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, -2); ctx.lineTo(10, 2); ctx.stroke();
      ctx.fillStyle = '#ffcc00';
      ctx.beginPath(); ctx.arc(-3, -9, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -9, 2, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a7020'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-2, -12); ctx.lineTo(-4, -20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(4, -20); ctx.stroke();
    } else if (sp === 'mantis') {
      ctx.fillStyle = '#40a040';
      ctx.beginPath(); ctx.ellipse(0, 2, 6, 14, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#50b050';
      ctx.beginPath(); ctx.moveTo(-5, -14); ctx.lineTo(5, -14); ctx.lineTo(0, -20); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#308030'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      const armSway = Math.sin(G.time * 1.5) * 2;
      ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(-10, -14 + armSway); ctx.lineTo(-8, -18 + armSway); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(5, -6); ctx.lineTo(10, -14 + armSway); ctx.lineTo(8, -18 + armSway); ctx.stroke();
      ctx.fillStyle = '#ffee00';
      ctx.beginPath(); ctx.arc(-3, -16, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -16, 2, 0, PI2); ctx.fill();
    } else if (sp === 'pill_bug') {
      ctx.fillStyle = '#6a6a7a';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 10, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5a5a6a'; ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(-9, i * 4); ctx.quadraticCurveTo(0, i * 4 - 2, 9, i * 4); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-2, -3, 4, 3, -0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#333';
      ctx.beginPath(); ctx.arc(-3, -7, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -7, 1, 0, PI2); ctx.fill();
    } else if (sp === 'walking_stick' || sp === 'stick_insect') {
      ctx.strokeStyle = '#6a5030'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 12); ctx.stroke();
      ctx.lineWidth = 1.5;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(-1, i * 6); ctx.lineTo(-10, i * 6 + 3); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(1, i * 6); ctx.lineTo(10, i * 6 + 3); ctx.stroke();
      }
      ctx.fillStyle = '#7a6040';
      ctx.beginPath(); ctx.arc(0, -14, 3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-1, -15, 0.8, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -15, 0.8, 0, PI2); ctx.fill();
    } else if (sp === 'tiger_beetle') {
      const bg = ctx.createRadialGradient(-2, -3, 1, 1, 2, 12);
      bg.addColorStop(0, '#20c060'); bg.addColorStop(0.6, '#108040'); bg.addColorStop(1, '#064020');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#ffcc44'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(6, -4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, 4); ctx.lineTo(6, 4); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.ellipse(-3, -4, 3, 2, -0.3, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#108040'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-3, -10); ctx.lineTo(-6, -15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, -10); ctx.lineTo(6, -15); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-3, -6, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 2, 0, PI2); ctx.fill();
    } else if (sp === 'click_beetle') {
      ctx.fillStyle = '#4a3828';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 12, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#6a5838'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 10); ctx.stroke();
      ctx.fillStyle = '#5a4838';
      ctx.beginPath(); ctx.ellipse(0, -6, 7, 4, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa8844';
      ctx.beginPath(); ctx.arc(-3, -6, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'luna_moth') {
      ctx.fillStyle = '#70c090';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 8, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(140,230,170,0.5)';
      ctx.beginPath(); ctx.ellipse(-12, -2, 12, 8, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(12, -2, 12, 8, 0.2, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(120,210,150,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-8, 6); ctx.quadraticCurveTo(-12, 14, -6, 18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, 6); ctx.quadraticCurveTo(12, 14, 6, 18); ctx.stroke();
      ctx.fillStyle = 'rgba(60,100,120,0.5)';
      ctx.beginPath(); ctx.arc(-12, -2, 3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(12, -2, 3, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#90d0a0'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-2, -8); ctx.quadraticCurveTo(-8, -18, -4, -20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -8); ctx.quadraticCurveTo(8, -18, 4, -20); ctx.stroke();
    } else if (sp === 'bookworm') {
      ctx.fillStyle = '#d8c0a0';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.ellipse(0, -6 + i * 4, 4 + i * 0.5, 3, 0, 0, PI2); ctx.fill();
      }
      ctx.strokeStyle = '#444'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(-3, -8, 2.5, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.arc(3, -8, 2.5, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.5, -8); ctx.lineTo(0.5, -8); ctx.stroke();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-3, -8, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -8, 1, 0, PI2); ctx.fill();
    } else if (sp === 'silkworm') {
      ctx.fillStyle = '#e8e0d0';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.ellipse(0, -5 + i * 5, 7 - i * 0.5, 4, 0, 0, PI2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(230,180,180,0.3)';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#333';
      ctx.beginPath(); ctx.arc(-2, -8, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -8, 1, 0, PI2); ctx.fill();
    } else if (sp === 'weevil') {
      ctx.fillStyle = '#5a4a3a';
      ctx.beginPath(); ctx.ellipse(0, 2, 7, 8, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5a4a3a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -16); ctx.stroke();
      ctx.fillStyle = '#aa8866';
      ctx.beginPath(); ctx.arc(-4, -6, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -6, 2, 0, PI2); ctx.fill();
    } else if (sp === 'cicada') {
      ctx.fillStyle = '#5a7a3a';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(200,220,180,0.2)';
      ctx.beginPath(); ctx.ellipse(-6, -2, 10, 6, -0.1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(6, -2, 10, 6, 0.1, 0, PI2); ctx.fill();
      ctx.fillStyle = '#cc2200';
      ctx.beginPath(); ctx.arc(-5, -6, 3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(5, -6, 3, 0, PI2); ctx.fill();
    } else if (sp === 'scorpion') {
      ctx.fillStyle = '#8a6040';
      ctx.beginPath(); ctx.ellipse(0, 2, 8, 9, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8a6040'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(-14, -10); ctx.lineTo(-12, -14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(14, -10); ctx.lineTo(12, -14); ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.quadraticCurveTo(0, 18, -4, 14); ctx.quadraticCurveTo(-6, 10, -2, 6); ctx.stroke();
      ctx.fillStyle = '#cc4444';
      ctx.beginPath(); ctx.arc(-4, 14, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-3, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'cricket') {
      ctx.fillStyle = '#3a3028';
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 10, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-7, 4); ctx.lineTo(-12, -4); ctx.lineTo(-14, 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, 4); ctx.lineTo(12, -4); ctx.lineTo(14, 6); ctx.stroke();
      ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 1;
      const antSway = Math.sin(G.time * 3) * 3;
      ctx.beginPath(); ctx.moveTo(-2, -9); ctx.quadraticCurveTo(-6 + antSway, -20, -4 + antSway, -24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -9); ctx.quadraticCurveTo(6 + antSway, -20, 4 + antSway, -24); ctx.stroke();
      ctx.fillStyle = '#666';
      ctx.beginPath(); ctx.arc(-3, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'jewel_beetle') {
      const hue = (G.time * 30 + npc.x * 0.5) % 360;
      const bg = ctx.createRadialGradient(-2, -3, 1, 1, 2, 12);
      bg.addColorStop(0, `hsl(${hue}, 70%, 60%)`);
      bg.addColorStop(1, `hsl(${(hue + 40) % 360}, 70%, 35%)`);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `hsla(${(hue + 120) % 360}, 80%, 70%, 0.2)`;
      ctx.beginPath(); ctx.ellipse(-2, -4, 4, 3, -0.3, 0, PI2); ctx.fill();
      ctx.strokeStyle = `hsl(${(hue + 180) % 360}, 60%, 30%)`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 6); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-3, -5, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 2, 0, PI2); ctx.fill();
    } else if (sp === 'hercules_beetle') {
      const bg = ctx.createRadialGradient(-2, -2, 2, 1, 2, 16);
      bg.addColorStop(0, '#5a5a30'); bg.addColorStop(1, '#3a3a18');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 2, 12, 14, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#4a4020'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(2, -24, 0, -28); ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(-2, -18, 0, -22); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-3, -2, 5, 4, -0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#cc8844';
      ctx.beginPath(); ctx.arc(-5, -6, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(5, -6, 2, 0, PI2); ctx.fill();
    } else if (sp === 'glowworm') {
      const glowPulse = 0.3 + Math.sin(G.time * 3 + npc.x) * 0.2;
      const gg = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
      gg.addColorStop(0, `rgba(100,255,100,${glowPulse})`);
      gg.addColorStop(1, 'rgba(100,255,100,0)');
      ctx.fillStyle = gg; ctx.fillRect(-16, -16, 32, 32);
      ctx.fillStyle = 'rgba(140,230,140,0.7)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.ellipse(0, -6 + i * 4, 4, 3, 0, 0, PI2); ctx.fill();
      }
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-2, -8, 0.8, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -8, 0.8, 0, PI2); ctx.fill();
    } else if (sp === 'atlas_moth') {
      ctx.fillStyle = '#8a5030';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 7, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(180,100,60,0.5)';
      ctx.beginPath(); ctx.ellipse(-14, -2, 14, 10, -0.1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(14, -2, 14, 10, 0.1, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(220,180,120,0.3)';
      ctx.beginPath(); ctx.ellipse(-14, -2, 8, 5, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(14, -2, 8, 5, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,180,0.4)';
      ctx.beginPath(); ctx.ellipse(-14, -2, 3, 2, 0.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(14, -2, 3, 2, -0.5, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8a5030'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-2, -7); ctx.quadraticCurveTo(-8, -16, -3, -18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -7); ctx.quadraticCurveTo(8, -16, 3, -18); ctx.stroke();
    } else if (sp === 'spider_npc') {
      ctx.fillStyle = '#5a4040';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#4a3030'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const ly = -6 + i * 4, sw = Math.sin(G.time * 2 + i) * 2;
        ctx.beginPath(); ctx.moveTo(-10, ly); ctx.quadraticCurveTo(-16 + sw, ly - 4, -14, ly - 10); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(10, ly); ctx.quadraticCurveTo(16 + sw, ly - 4, 14, ly - 10); ctx.stroke();
      }
      ctx.fillStyle = '#cc4444';
      ctx.beginPath(); ctx.arc(-3, -5, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(-2, -2, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -2, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'water_strider') {
      ctx.fillStyle = '#4a5a6a';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 8, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a4a5a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-3, -2); ctx.lineTo(-18, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, -2); ctx.lineTo(18, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3, 2); ctx.lineTo(-16, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, 2); ctx.lineTo(16, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3, 5); ctx.lineTo(-12, 10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, 5); ctx.lineTo(12, 10); ctx.stroke();
      ctx.strokeStyle = 'rgba(100,150,200,0.2)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, 2, 20, 6, 0, 0, PI2); ctx.stroke();
    } else if (sp === 'damselfly') {
      ctx.fillStyle = '#6090c0';
      ctx.beginPath(); ctx.ellipse(0, 0, 3, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(160,200,240,0.2)';
      ctx.beginPath(); ctx.ellipse(-7, -3, 7, 3, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(7, -3, 7, 3, 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#40b0e0';
      ctx.beginPath(); ctx.arc(-2, -9, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -9, 2, 0, PI2); ctx.fill();
    } else if (sp === 'earwig') {
      ctx.fillStyle = '#3a2a20';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5a3a28'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3, 10); ctx.quadraticCurveTo(-6, 16, -2, 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, 10); ctx.quadraticCurveTo(6, 16, 2, 16); ctx.stroke();
      ctx.fillStyle = '#555';
      ctx.beginPath(); ctx.arc(-3, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'aphid') {
      ctx.fillStyle = '#80c060';
      ctx.beginPath(); ctx.ellipse(0, 2, 6, 7, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#90d070';
      ctx.beginPath(); ctx.arc(0, -5, 4, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#60a040'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-4, 4); ctx.lineTo(-6, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(6, 8); ctx.stroke();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-2, -6, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -6, 1, 0, PI2); ctx.fill();
    } else if (sp === 'termite') {
      ctx.fillStyle = '#d8c8a8';
      ctx.beginPath(); ctx.ellipse(0, 2, 7, 9, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#c8b898';
      ctx.beginPath(); ctx.arc(0, -8, 6, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#a08868'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-3, -12); ctx.lineTo(-5, -16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, -12); ctx.lineTo(5, -16); ctx.stroke();
      ctx.fillStyle = '#444';
      ctx.beginPath(); ctx.arc(-3, -8, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -8, 1, 0, PI2); ctx.fill();
    } else if (sp === 'centipede_npc') {
      ctx.fillStyle = '#8a4830';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath(); ctx.ellipse(0, -8 + i * 4, 5, 3, 0, 0, PI2); ctx.fill();
        ctx.strokeStyle = '#6a3820'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-5, -8 + i * 4); ctx.lineTo(-9, -6 + i * 4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(5, -8 + i * 4); ctx.lineTo(9, -6 + i * 4); ctx.stroke();
      }
      ctx.fillStyle = '#ff6644';
      ctx.beginPath(); ctx.arc(-2, -10, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -10, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'flea') {
      ctx.fillStyle = '#2a1a18';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 7, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a2a28'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-4, 4); ctx.lineTo(-8, -2); ctx.lineTo(-10, 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(8, -2); ctx.lineTo(10, 6); ctx.stroke();
      ctx.fillStyle = '#444';
      ctx.beginPath(); ctx.arc(-1, -4, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -4, 1, 0, PI2); ctx.fill();
    } else if (sp === 'dung_beetle_npc') {
      ctx.fillStyle = '#2a2a30';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a4a30';
      ctx.beginPath(); ctx.arc(0, 12, 6, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath(); ctx.ellipse(-2, -2, 3, 2, -0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#555';
      ctx.beginPath(); ctx.arc(-3, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'bark_beetle') {
      ctx.fillStyle = '#5a3a20';
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-7, i*4); ctx.lineTo(7, i*4); ctx.stroke(); }
      ctx.fillStyle = 'rgba(90,60,30,0.4)';
      ctx.beginPath(); ctx.ellipse(-2, -3, 3, 2, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa7744'; ctx.beginPath(); ctx.arc(-3, -6, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'bioluminescent') {
      const bp = 0.4 + Math.sin(G.time * 2.5 + npc.x) * 0.3;
      const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
      bg.addColorStop(0, `rgba(60,220,200,${bp})`); bg.addColorStop(1, 'rgba(60,220,200,0)');
      ctx.fillStyle = bg; ctx.fillRect(-18, -18, 36, 36);
      ctx.fillStyle = `rgba(80,240,220,${0.5+bp*0.3})`;
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 9, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-2, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'black_widow') {
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.ellipse(0, 2, 9, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#cc2020';
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(-3, 4); ctx.lineTo(0, 2); ctx.lineTo(3, 4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const ly = -4+i*3, sw = Math.sin(G.time*2+i)*1.5;
        ctx.beginPath(); ctx.moveTo(-9, ly); ctx.quadraticCurveTo(-15+sw, ly-3, -13, ly-8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(9, ly); ctx.quadraticCurveTo(15+sw, ly-3, 13, ly-8); ctx.stroke(); }
      ctx.fillStyle = '#cc0000'; ctx.beginPath(); ctx.arc(-3, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'bombardier') {
      ctx.fillStyle = '#3a3a4a';
      ctx.beginPath(); ctx.ellipse(0, -3, 8, 7, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#cc5522';
      ctx.beginPath(); ctx.ellipse(0, 6, 7, 6, 0, 0, PI2); ctx.fill();
      const ep = 0.2+Math.sin(G.time*4)*0.15;
      ctx.fillStyle = `rgba(255,100,30,${ep})`;
      ctx.beginPath(); ctx.ellipse(0, 10, 5, 4, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(-3, -6, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'caddisfly') {
      ctx.fillStyle = '#7a6a5a';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 9, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(140,130,110,0.35)';
      ctx.beginPath(); ctx.moveTo(-3, -4); ctx.lineTo(-14, -10); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(3, -4); ctx.lineTo(14, -10); ctx.lineTo(12, 4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6a5a4a'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-2, -9); ctx.lineTo(-6, -18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -9); ctx.lineTo(6, -18); ctx.stroke();
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-2, -5, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -5, 1, 0, PI2); ctx.fill();
    } else if (sp === 'cave_beetle') {
      ctx.fillStyle = '#2a2a30';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 12, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(60,60,80,0.4)';
      ctx.beginPath(); ctx.ellipse(-3, -3, 4, 3, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aabbcc';
      ctx.beginPath(); ctx.arc(-4, -5, 2.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -5, 2.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#ddeeff'; ctx.beginPath(); ctx.arc(-4, -5, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -5, 1, 0, PI2); ctx.fill();
    } else if (sp === 'cave_cricket') {
      ctx.fillStyle = '#c8c0b0';
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 9, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#a8a090'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-5, 3); ctx.lineTo(-10, -4); ctx.lineTo(-12, 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(5, 3); ctx.lineTo(10, -4); ctx.lineTo(12, 5); ctx.stroke();
      const as = Math.sin(G.time*2.5)*4;
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-2, -9); ctx.quadraticCurveTo(-8+as, -24, -4+as, -28); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -9); ctx.quadraticCurveTo(8+as, -24, 4+as, -28); ctx.stroke();
      ctx.fillStyle = '#888'; ctx.beginPath(); ctx.arc(-2, -5, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -5, 1, 0, PI2); ctx.fill();
    } else if (sp === 'cave_spider') {
      ctx.fillStyle = '#b8b0a0';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 8, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#a0988a'; ctx.lineWidth = 1; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const ly = -4+i*3;
        ctx.beginPath(); ctx.moveTo(-7, ly); ctx.lineTo(-16, ly-6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(7, ly); ctx.lineTo(16, ly-6); ctx.stroke(); }
      ctx.fillStyle = '#ddd';
      for (let i = -1; i <= 1; i++) for (let j = 0; j < 2; j++) {
        ctx.beginPath(); ctx.arc(i*3, -5+j*3, 1, 0, PI2); ctx.fill(); }
    } else if (sp === 'centipede') {
      ctx.fillStyle = '#8a4830';
      for (let i = 0; i < 7; i++) {
        ctx.beginPath(); ctx.ellipse(0, -9+i*4, 4.5, 2.5, 0, 0, PI2); ctx.fill();
        ctx.strokeStyle = '#6a3020'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-4.5, -9+i*4); ctx.lineTo(-8, -7+i*4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(4.5, -9+i*4); ctx.lineTo(8, -7+i*4); ctx.stroke(); }
      ctx.fillStyle = '#ff6633'; ctx.beginPath(); ctx.arc(-2, -11, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -11, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'crayfish') {
      ctx.fillStyle = '#aa3020';
      ctx.beginPath(); ctx.ellipse(0, 2, 8, 10, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#cc4030'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-14, -10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, -10); ctx.lineTo(-16, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, -10); ctx.lineTo(-12, -14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, -4); ctx.lineTo(14, -10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(14, -10); ctx.lineTo(16, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(14, -10); ctx.lineTo(12, -14); ctx.stroke();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-3, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'death_watch') {
      ctx.fillStyle = '#1a1818';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#d8d0c0';
      ctx.beginPath(); ctx.arc(0, -2, 4, 0, PI2); ctx.fill();
      ctx.fillStyle = '#1a1818';
      ctx.beginPath(); ctx.arc(-1.5, -3, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1.5, -3, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(0, -1); ctx.lineTo(1, 0); ctx.stroke();
      ctx.fillStyle = 'rgba(100,0,0,0.15)';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 12, 0, 0, PI2); ctx.fill();
    } else if (sp === 'diving_beetle') {
      const bg = ctx.createLinearGradient(0, -12, 0, 12);
      bg.addColorStop(0, '#2a4a2a'); bg.addColorStop(1, '#1a3a1a');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 12, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(100,180,200,0.2)';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 13, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#1a3a1a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-7, 2); ctx.lineTo(-12, 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, 2); ctx.lineTo(12, 6); ctx.stroke();
      ctx.fillStyle = '#88cc88'; ctx.beginPath(); ctx.arc(-3, -6, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 2, 0, PI2); ctx.fill();
    } else if (sp === 'dung_beetle') {
      ctx.fillStyle = '#2a2a30';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a4a30';
      ctx.beginPath(); ctx.arc(0, 13, 6, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath(); ctx.ellipse(-2, -2, 3, 2, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(-3, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'fungus_beetle') {
      ctx.fillStyle = '#8a6030';
      ctx.beginPath(); ctx.ellipse(0, 2, 9, 9, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#c08040';
      ctx.beginPath(); ctx.ellipse(0, -6, 11, 6, 0, Math.PI, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,200,100,0.3)';
      for (const [dx,dy] of [[-4,0],[3,2],[0,-1],[5,4]]) { ctx.beginPath(); ctx.arc(dx, dy, 2, 0, PI2); ctx.fill(); }
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-3, -3, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -3, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'ghost_moth') {
      const gp = 0.3 + Math.sin(G.time*2+npc.x)*0.2;
      ctx.fillStyle = `rgba(220,220,240,${gp})`;
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 8, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(240,240,255,${gp*0.4})`;
      ctx.beginPath(); ctx.ellipse(-10, -2, 10, 6, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -2, 10, 6, 0.2, 0, PI2); ctx.fill();
      const gg = ctx.createRadialGradient(0, 0, 3, 0, 0, 16);
      gg.addColorStop(0, `rgba(200,200,240,${gp*0.3})`); gg.addColorStop(1, 'rgba(200,200,240,0)');
      ctx.fillStyle = gg; ctx.fillRect(-16, -16, 32, 32);
      ctx.fillStyle = `rgba(180,180,220,${gp+0.2})`; ctx.beginPath(); ctx.arc(-2, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'glass_wing') {
      ctx.fillStyle = '#4a3828';
      ctx.beginPath(); ctx.ellipse(0, 0, 3, 7, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(100,100,120,0.4)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(-9, -2, 9, 6, -0.2, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(9, -2, 9, 6, 0.2, 0, PI2); ctx.stroke();
      ctx.fillStyle = 'rgba(200,210,230,0.08)';
      ctx.beginPath(); ctx.ellipse(-9, -2, 8, 5, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(9, -2, 8, 5, 0.2, 0, PI2); ctx.fill();
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(-1, -4, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -4, 1, 0, PI2); ctx.fill();
    } else if (sp === 'harvestman') {
      ctx.fillStyle = '#7a6a50';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#6a5a40'; ctx.lineWidth = 0.7;
      for (let i = 0; i < 4; i++) { const a = -0.8+i*0.5;
        ctx.beginPath(); ctx.moveTo(-3, i*2-3); ctx.quadraticCurveTo(-12, -10+i*4, -18, -6+i*5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, i*2-3); ctx.quadraticCurveTo(12, -10+i*4, 18, -6+i*5); ctx.stroke(); }
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-1, -2, 0.8, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -2, 0.8, 0, PI2); ctx.fill();
    } else if (sp === 'hawk_moth') {
      ctx.fillStyle = '#8a7060';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(140,120,100,0.45)';
      ctx.beginPath(); ctx.moveTo(-3, -4); ctx.lineTo(-16, -8); ctx.lineTo(-14, 4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(3, -4); ctx.lineTo(16, -8); ctx.lineTo(14, 4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6a5040'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(-14, -2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(14, -2); ctx.stroke();
      ctx.fillStyle = '#cc8844'; ctx.beginPath(); ctx.arc(-2, -6, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -6, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'hermit_crab') {
      ctx.fillStyle = '#b08050';
      ctx.beginPath(); ctx.ellipse(2, 2, 10, 9, 0.3, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8a6040'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(2, 0, 8, Math.PI*0.8, Math.PI*2.2); ctx.stroke();
      ctx.fillStyle = '#cc6644';
      ctx.beginPath(); ctx.ellipse(-8, 2, 4, 3, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#cc6644'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-10, -2); ctx.lineTo(-14, -6); ctx.lineTo(-12, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, -2); ctx.lineTo(-14, -4); ctx.stroke();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-9, -1, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(-6, -1, 1, 0, PI2); ctx.fill();
    } else if (sp === 'iron_beetle') {
      const bg = ctx.createRadialGradient(-2, -3, 2, 1, 2, 13);
      bg.addColorStop(0, '#a0a0b0'); bg.addColorStop(0.5, '#707080'); bg.addColorStop(1, '#50505a');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 12, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#888890'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(8, -2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.ellipse(-3, -5, 3, 2, -0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#66ddff'; ctx.beginPath(); ctx.arc(-3, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'jewel_wasp') {
      const hue2 = (G.time*20+npc.x)%360;
      ctx.fillStyle = `hsl(${hue2}, 80%, 40%)`;
      ctx.beginPath(); ctx.ellipse(0, -5, 5, 5, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `hsl(${(hue2+30)%360}, 70%, 35%)`;
      ctx.beginPath(); ctx.ellipse(0, 5, 5, 7, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = `hsl(${hue2}, 60%, 30%)`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, 1); ctx.stroke();
      ctx.fillStyle = 'rgba(200,220,255,0.3)';
      ctx.beginPath(); ctx.ellipse(-6, -4, 5, 3, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(6, -4, 5, 3, 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-2, -7, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -7, 1, 0, PI2); ctx.fill();
    } else if (sp === 'lacewing') {
      ctx.fillStyle = '#70b060';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 8, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(150,220,130,0.3)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.ellipse(-8, -2, 8, 5, -0.2, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(8, -2, 8, 5, 0.2, 0, PI2); ctx.stroke();
      ctx.fillStyle = 'rgba(180,240,160,0.12)';
      ctx.beginPath(); ctx.ellipse(-8, -2, 7, 4, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(8, -2, 7, 4, 0.2, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(150,220,130,0.2)'; ctx.lineWidth = 0.3;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-4, -3+i*2); ctx.lineTo(-12, -4+i*2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(4, -3+i*2); ctx.lineTo(12, -4+i*2); ctx.stroke(); }
      ctx.fillStyle = '#ffdd00'; ctx.beginPath(); ctx.arc(-1.5, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1.5, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'lantern_bug') {
      ctx.fillStyle = '#5a7a40';
      ctx.beginPath(); ctx.ellipse(0, 2, 7, 9, 0, 0, PI2); ctx.fill();
      const lp = 0.5+Math.sin(G.time*3+npc.x)*0.3;
      const lg = ctx.createRadialGradient(0, -10, 1, 0, -10, 10);
      lg.addColorStop(0, `rgba(255,240,100,${lp})`); lg.addColorStop(1, 'rgba(255,240,100,0)');
      ctx.fillStyle = lg; ctx.fillRect(-10, -20, 20, 20);
      ctx.fillStyle = `rgba(255,230,80,${lp+0.2})`;
      ctx.beginPath(); ctx.ellipse(0, -10, 4, 5, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(-2, -2, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -2, 1, 0, PI2); ctx.fill();
    } else if (sp === 'leafhopper') {
      ctx.fillStyle = '#50c040';
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(-6, 2); ctx.lineTo(-4, 8); ctx.lineTo(4, 8); ctx.lineTo(6, 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#40a030';
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(-3, 0); ctx.lineTo(3, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#40a030'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-5, 4); ctx.lineTo(-10, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(5, 4); ctx.lineTo(10, 8); ctx.stroke();
      ctx.fillStyle = '#ff4444'; ctx.beginPath(); ctx.arc(-2, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'mole_cricket') {
      ctx.fillStyle = '#6a5040';
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8a6a50'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(-14, -2); ctx.lineTo(-16, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(14, -2); ctx.lineTo(16, 2); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-6, 4); ctx.lineTo(-10, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, 4); ctx.lineTo(10, 8); ctx.stroke();
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(-3, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'nautilus') {
      ctx.fillStyle = '#c0906a';
      ctx.beginPath(); ctx.arc(2, 0, 10, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#a07050'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(2, 0, 7, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.arc(2, 0, 4, 0, PI2); ctx.stroke();
      ctx.fillStyle = '#d0a080';
      ctx.beginPath(); ctx.ellipse(-6, 2, 4, 3, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8a6050'; ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-8, 0+i*2); ctx.lineTo(-14, -4+i*3); ctx.stroke(); }
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-6, 0, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(-3, 0, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'nightcrawler') {
      ctx.fillStyle = '#4a2838';
      for (let i = 0; i < 7; i++) {
        ctx.beginPath(); ctx.ellipse(Math.sin(i*0.4+G.time)*1.5, -9+i*4, 4, 3, 0, 0, PI2); ctx.fill(); }
      ctx.fillStyle = '#5a3848';
      ctx.beginPath(); ctx.arc(Math.sin(G.time)*1.5, -9, 3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#888'; ctx.beginPath(); ctx.arc(Math.sin(G.time)*1.5-1, -10, 0.8, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(Math.sin(G.time)*1.5+1, -10, 0.8, 0, PI2); ctx.fill();
    } else if (sp === 'orb_weaver') {
      ctx.fillStyle = '#d0a030';
      ctx.beginPath(); ctx.ellipse(0, 2, 8, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.moveTo(-3, -2); ctx.lineTo(0, -6); ctx.lineTo(3, -2); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#b08020'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const ly = -2+i*3;
        ctx.beginPath(); ctx.moveTo(-8, ly); ctx.lineTo(-14, ly-5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(8, ly); ctx.lineTo(14, ly-5); ctx.stroke(); }
      ctx.fillStyle = '#ff4444'; ctx.beginPath(); ctx.arc(-3, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'phantom_beetle') {
      const pp = 0.3+Math.sin(G.time*2+npc.x)*0.15;
      const pg = ctx.createRadialGradient(0, 0, 2, 0, 0, 14);
      pg.addColorStop(0, `rgba(80,60,100,${pp+0.2})`); pg.addColorStop(1, `rgba(60,40,80,0)`);
      ctx.fillStyle = pg; ctx.fillRect(-14, -14, 28, 28);
      ctx.fillStyle = `rgba(100,80,130,${pp+0.1})`;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(160,100,200,${pp})`;
      ctx.beginPath(); ctx.ellipse(-2, -3, 4, 3, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(200,180,255,${pp+0.3})`; ctx.beginPath(); ctx.arc(-3, -4, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 2, 0, PI2); ctx.fill();
    } else if (sp === 'pill_millipede') {
      ctx.fillStyle = '#3a3a40';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 10, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#2a2a30'; ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-9, i*3); ctx.quadraticCurveTo(0, i*3-1, 9, i*3); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath(); ctx.ellipse(-2, -3, 4, 3, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#666'; ctx.beginPath(); ctx.arc(-3, -6, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 1, 0, PI2); ctx.fill();
    } else if (sp === 'prismatic_moth') {
      const hue3 = (G.time*40+npc.x*0.3)%360;
      ctx.fillStyle = '#6a5a4a';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 7, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `hsla(${hue3}, 80%, 60%, 0.4)`;
      ctx.beginPath(); ctx.ellipse(-10, -2, 10, 7, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -2, 10, 7, 0.2, 0, PI2); ctx.fill();
      ctx.fillStyle = `hsla(${(hue3+120)%360}, 80%, 60%, 0.3)`;
      ctx.beginPath(); ctx.ellipse(-10, -2, 6, 4, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -2, 6, 4, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-1.5, -4, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1.5, -4, 1, 0, PI2); ctx.fill();
    } else if (sp === 'rhinoceros_beetle') {
      const bg = ctx.createRadialGradient(-2, -2, 2, 1, 2, 15);
      bg.addColorStop(0, '#4a4030'); bg.addColorStop(1, '#2a2018');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 2, 11, 13, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a3020'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(3, -22, 0, -26); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-3, -2, 4, 3, -0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa7733'; ctx.beginPath(); ctx.arc(-4, -4, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -4, 2, 0, PI2); ctx.fill();
    } else if (sp === 'sea_slug') {
      const hue4 = (npc.x*0.3+npc.y*0.2)%360;
      ctx.fillStyle = `hsl(${hue4}, 70%, 55%)`;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 6, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `hsl(${(hue4+60)%360}, 80%, 65%)`;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.ellipse(i*4, -6, 2, 4, i*0.2, 0, PI2); ctx.fill(); }
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-3, -1, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -1, 1, 0, PI2); ctx.fill();
    } else if (sp === 'sea_spider') {
      ctx.fillStyle = '#c0b8a8';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 5, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#a0988a'; ctx.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) { const a = -1.2+i*0.7;
        ctx.beginPath(); ctx.moveTo(-3, i*2-3); ctx.lineTo(-16, -8+i*5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, i*2-3); ctx.lineTo(16, -8+i*5); ctx.stroke(); }
      ctx.fillStyle = '#666'; ctx.beginPath(); ctx.arc(-1, -2, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(1, -2, 1, 0, PI2); ctx.fill();
    } else if (sp === 'shadow_fly') {
      ctx.fillStyle = '#2a1a2a';
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 7, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(40,20,50,0.3)';
      ctx.beginPath(); ctx.ellipse(-6, -3, 6, 3, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(6, -3, 6, 3, 0.3, 0, PI2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const sx2 = Math.sin(G.time*3+i*2)*4, sy2 = Math.cos(G.time*2+i)*4;
        ctx.fillStyle = `rgba(60,30,70,${0.2-i*0.05})`;
        ctx.beginPath(); ctx.arc(sx2, sy2+6+i*3, 2-i*0.3, 0, PI2); ctx.fill(); }
      ctx.fillStyle = '#8844aa'; ctx.beginPath(); ctx.arc(-2, -3, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -3, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'shadow_moth') {
      ctx.fillStyle = '#2a1a30';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 8, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(60,30,80,0.5)';
      ctx.beginPath(); ctx.ellipse(-10, -2, 10, 7, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -2, 10, 7, 0.2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(100,50,130,0.3)';
      ctx.beginPath(); ctx.ellipse(-10, -2, 5, 3, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, -2, 5, 3, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa66cc'; ctx.beginPath(); ctx.arc(-2, -4, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -4, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'silk_spider') {
      ctx.fillStyle = '#d0d0d8';
      ctx.beginPath(); ctx.ellipse(0, 2, 7, 8, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#c0c0c8';
      ctx.beginPath(); ctx.arc(0, -5, 5, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#b0b0b8'; ctx.lineWidth = 1; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) { const ly = -2+i*3;
        ctx.beginPath(); ctx.moveTo(-7, ly); ctx.lineTo(-13, ly-4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(7, ly); ctx.lineTo(13, ly-4); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(200,200,220,0.3)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 18); ctx.stroke();
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-2, -6, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -6, 1.2, 0, PI2); ctx.fill();
    } else if (sp === 'slug') {
      ctx.fillStyle = '#7a7060';
      ctx.beginPath(); ctx.ellipse(0, 2, 6, 8, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#8a8070';
      ctx.beginPath(); ctx.ellipse(0, 2, 5, 7, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#7a7060'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-2, -6); ctx.lineTo(-3, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(3, -12); ctx.stroke();
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(-3, -12, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -12, 1.2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(200,200,180,0.15)';
      ctx.beginPath(); ctx.ellipse(0, 6, 3, 4, 0, 0, PI2); ctx.fill();
    } else if (sp === 'soldier_beetle') {
      ctx.fillStyle = '#cc6030';
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 11, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.ellipse(0, -6, 7, 4, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 6); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.ellipse(-3, -2, 3, 2, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#ffaa44'; ctx.beginPath(); ctx.arc(-3, -6, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'treehopper') {
      ctx.fillStyle = '#40a040';
      ctx.beginPath(); ctx.ellipse(0, 2, 6, 7, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#50b050';
      ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(0, -16); ctx.lineTo(4, -4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#60c060';
      ctx.beginPath(); ctx.moveTo(-2, -4); ctx.lineTo(0, -12); ctx.lineTo(2, -4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-2, 0, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, 0, 1.2, 0, PI2); ctx.fill();
    } else if (sp === 'trilobite') {
      ctx.fillStyle = '#6a5a48';
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 12, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5a4a38'; ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-9, i*3); ctx.lineTo(9, i*3); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 10); ctx.stroke();
      ctx.fillStyle = '#8a7a68';
      ctx.beginPath(); ctx.ellipse(0, -6, 7, 4, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-3, -6, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -6, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'truffle_beetle') {
      ctx.fillStyle = '#6a5040';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 10, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(180,140,100,0.4)';
      for (const [dx,dy] of [[-3,-2],[4,1],[-1,4],[2,-5],[5,3]]) { ctx.beginPath(); ctx.arc(dx, dy, 2, 0, PI2); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath(); ctx.ellipse(-2, -3, 3, 2, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(-3, -5, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1.5, 0, PI2); ctx.fill();
    } else if (sp === 'water_boatman') {
      ctx.fillStyle = '#5a6a50';
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 8, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#4a5a40'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-14, 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(14, 4); ctx.stroke();
      ctx.strokeStyle = 'rgba(100,150,200,0.2)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.ellipse(0, 2, 16, 4, 0, 0, PI2); ctx.stroke();
      ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(-2, -4, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -4, 1, 0, PI2); ctx.fill();
    } else if (sp === 'weaver_ant') {
      ctx.fillStyle = '#c06030';
      ctx.beginPath(); ctx.arc(0, -6, 5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 2, 3, 4, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 10, 5, 5, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#a04820'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(-9, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(9, -8); ctx.stroke();
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-3, i*4); ctx.lineTo(-8, i*4+2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, i*4); ctx.lineTo(8, i*4+2); ctx.stroke(); }
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-2, -7, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -7, 1, 0, PI2); ctx.fill();
    } else if (sp === 'will_o_wisp') {
      const wp = 0.4+Math.sin(G.time*3+npc.x*0.5)*0.3;
      const wg = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
      wg.addColorStop(0, `rgba(180,220,255,${wp})`); wg.addColorStop(0.4, `rgba(100,180,255,${wp*0.5})`);
      wg.addColorStop(1, 'rgba(80,160,255,0)');
      ctx.fillStyle = wg; ctx.fillRect(-16, -16, 32, 32);
      ctx.fillStyle = `rgba(200,230,255,${wp+0.2})`;
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, PI2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const tx = Math.sin(G.time*2+i*2.1)*6, ty = Math.cos(G.time*1.5+i*1.7)*6;
        ctx.fillStyle = `rgba(150,200,255,${0.15-i*0.04})`;
        ctx.beginPath(); ctx.arc(tx, ty, 2-i*0.4, 0, PI2); ctx.fill(); }
    } else if (sp === 'woodlouse') {
      ctx.fillStyle = '#7a7a80';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 10, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#6a6a70'; ctx.lineWidth = 0.8;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-8, i*3); ctx.quadraticCurveTo(0, i*3-1, 8, i*3); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath(); ctx.ellipse(-2, -3, 3, 2, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-3, -5, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 1, 0, PI2); ctx.fill();
    } else if (sp === 'ant') {
      ctx.fillStyle = '#7a4a2a';
      ctx.beginPath(); ctx.arc(0, -7, 5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 1, 3.5, 4, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 9, 5, 5, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5a3018'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      const as2 = Math.sin(G.time*2.5)*2;
      ctx.beginPath(); ctx.moveTo(-2, -11); ctx.quadraticCurveTo(-6+as2, -18, -4+as2, -20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -11); ctx.quadraticCurveTo(6+as2, -18, 4+as2, -20); ctx.stroke();
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-3, -1+i*4); ctx.lineTo(-8, -3+i*4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, -1+i*4); ctx.lineTo(8, -3+i*4); ctx.stroke(); }
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-2, -8, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2, -8, 1.2, 0, PI2); ctx.fill();
    } else if (sp === 'beetle') {
      const bg = ctx.createRadialGradient(-2, -3, 2, 1, 2, 12);
      bg.addColorStop(0, '#5a9a4a'); bg.addColorStop(1, '#3a7a2a');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#2a6a1a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 6); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.ellipse(-3, -4, 3, 2, -0.3, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#3a7a2a'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-8, -3+i*4); ctx.lineTo(-12, -5+i*4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(8, -3+i*4); ctx.lineTo(12, -5+i*4); ctx.stroke(); }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-3, -5, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -5, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-2.5, -4.5, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3.5, -4.5, 1, 0, PI2); ctx.fill();
    } else {
      const defaultColors = {
        beetle_elder: ['#b8a050', '#8a7a30'],
        moth: ['#a090b0', '#7a6a8a'],
        firefly: ['#c8d050', '#9aa030'], caterpillar: ['#6aaa4a', '#4a8a2a'],
        ladybug: ['#e04040', '#aa2020'],
      };
      const [c1, c2] = defaultColors[sp] || ['#6a9a5a', '#4a7a3a'];
      const nGrad = ctx.createRadialGradient(-2, -3, 2, 1, 2, 12);
      nGrad.addColorStop(0, c1); nGrad.addColorStop(1, c2);
      ctx.fillStyle = nGrad;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 11, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = c2; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 4); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.ellipse(-2, -4, 3, 2, -0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-3, -4, 2.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -4, 2.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-2.5, -3.5, 1.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3.5, -3.5, 1.2, 0, PI2); ctx.fill();
      if (sp === 'ladybug') {
        ctx.fillStyle = '#222';
        for (const [dx, dy] of [[-3, 2], [4, 0], [-1, 5], [3, 6]]) {
          ctx.beginPath(); ctx.arc(dx, dy, 1.8, 0, PI2); ctx.fill();
        }
      }
      if (sp === 'firefly') {
        const gp = 0.3 + Math.sin(G.time * 4 + npc.x) * 0.3;
        const fg = ctx.createRadialGradient(0, 4, 1, 0, 4, 10);
        fg.addColorStop(0, `rgba(200,230,100,${gp})`);
        fg.addColorStop(1, 'rgba(200,230,100,0)');
        ctx.fillStyle = fg; ctx.fillRect(-10, -6, 20, 20);
      }
      if (sp === 'caterpillar') {
        ctx.fillStyle = c2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.ellipse(0, -4 + i * 5, 8, 3.5, 0, 0, PI2); ctx.fill();
        }
      }
      if (sp === 'moth') {
        ctx.fillStyle = 'rgba(160,140,180,0.3)';
        ctx.beginPath(); ctx.ellipse(-8, -2, 7, 4, -0.3, 0, PI2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(8, -2, 7, 4, 0.3, 0, PI2); ctx.fill();
      }
      if (sp === 'beetle_elder') {
        ctx.fillStyle = '#ddaa44';
        ctx.beginPath(); ctx.arc(0, -14, 3, 0, PI2); ctx.fill();
      }
      if (npc.isShop) {
        ctx.fillStyle = '#ffcc44';
        ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
        ctx.fillText('$', 0, -16);
      }
    }
    ctx.restore();

    // Name tag with shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.font = '10px monospace'; ctx.textAlign = 'center';
    ctx.fillText(npc.name, sx + 1, sy - 17);
    ctx.fillStyle = '#ddd';
    ctx.fillText(npc.name, sx, sy - 18);

    if (dist(npc, G.player) < TILE * 1.5) {
      const pulse = 0.7 + Math.sin(G.time * 4) * 0.3;
      ctx.fillStyle = `rgba(255,220,68,${pulse})`;
      ctx.font = 'bold 12px monospace';
      ctx.fillText(npc.isShop ? '[E] Shop' : '[E]', sx, sy - 30);
    }
  }
}


// ============================================================
// ULTRA-DETAILED ENEMY RENDERING
// ============================================================
function renderEnemies() {
  for (const e of G.enemies) {
    const sx = e.x - G.camera.x, sy = e.y - G.camera.y;
    if (sx < -60 || sx > canvas.width + 60 || sy < -60 || sy > canvas.height + 60) continue;

    const flash = e.flashTimer > 0;
    const hpRatio = e.hp / e.maxHp;
    const bob = Math.sin(G.time * 2.5 + e.x * 0.1) * 1.5;
    const breath = 1 + Math.sin(G.time * 3 + e.y * 0.1) * 0.04;
    const sz = e.size * breath;
    const isLarge = e.size >= 13;
    const time = G.time;

    ctx.save();
    ctx.translate(sx, sy + bob);

    // === MULTI-LAYER SHADOW WITH PENUMBRA ===
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.beginPath(); ctx.ellipse(3, sz + 6 - bob, sz * 1.3, sz * 0.4, 0.06, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(2, sz + 4 - bob, sz * 1.1, sz * 0.35, 0.05, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(1, sz + 2 - bob, sz * 0.8, sz * 0.25, 0, 0, PI2); ctx.fill();

    // === THREAT AURA (pulsing, more intense when attacking) ===
    if (G.player) {
      const d = Math.hypot(e.x - G.player.x, e.y - G.player.y);
      if (d < 80 + e.size * 2) {
        const threatAlpha = clamp((1 - d / (80 + e.size * 2)) * 0.3, 0, 0.3);
        const auraR = sz * 2.2 + Math.sin(time * 4 + e.x) * 4;
        const isAttacking = e.aiState === 'chase' && d < e.range * 1.2;
        const auraIntensity = isAttacking ? threatAlpha * 1.5 : threatAlpha;
        const aura = ctx.createRadialGradient(0, 0, sz * 0.4, 0, 0, auraR);
        aura.addColorStop(0, `rgba(255,60,40,0)`);
        aura.addColorStop(0.5, `rgba(255,60,40,${auraIntensity * 0.2})`);
        aura.addColorStop(0.8, `rgba(255,30,20,${auraIntensity * 0.4})`);
        aura.addColorStop(1, `rgba(255,30,20,0)`);
        ctx.fillStyle = aura;
        ctx.fillRect(-auraR, -auraR, auraR * 2, auraR * 2);
        // Pulsing ring
        if (isAttacking) {
          const ringPhase = (time * 3 + e.x * 0.01) % 1;
          const ringR = sz + ringPhase * sz;
          ctx.strokeStyle = `rgba(255,80,40,${(1 - ringPhase) * auraIntensity * 0.5})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(0, 0, ringR, 0, PI2); ctx.stroke();
        }
      }
    }

    // === ANIMATED LEGS (6 for large, 4 for small, with joints) ===
    const legCount = isLarge ? 6 : 4;
    const legPhase = time * 5 + e.x * 0.2;
    for (let i = 0; i < legCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const yPos = -sz * 0.5 + (Math.floor(i / 2) / (legCount / 2 - 1)) * sz;
      const phase = Math.sin(legPhase + i * Math.PI * 0.5) * 3;
      const legLen = sz * 0.65;

      // Upper segment
      ctx.strokeStyle = flash ? '#ddd' : lightenColor(e.color, -40);
      ctx.lineWidth = isLarge ? 2 : 1.4;
      ctx.lineCap = 'round';
      const midX = side * (sz * 0.6 + legLen * 0.4);
      const midY = yPos + phase * 0.2;
      ctx.beginPath();
      ctx.moveTo(side * sz * 0.55, yPos);
      ctx.lineTo(midX, midY);
      ctx.stroke();

      // Lower segment
      ctx.strokeStyle = flash ? '#ccc' : lightenColor(e.color, -25);
      ctx.lineWidth = isLarge ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.quadraticCurveTo(side * (sz * 0.6 + legLen * 0.7), yPos + phase * 0.5,
                           side * (sz * 0.6 + legLen), yPos + phase + 2);
      ctx.stroke();

      // Joint dot
      ctx.fillStyle = flash ? '#eee' : lightenColor(e.color, -15);
      ctx.beginPath(); ctx.arc(midX, midY, isLarge ? 1.5 : 1, 0, PI2); ctx.fill();

      // Claw tip
      ctx.strokeStyle = flash ? '#bbb' : lightenColor(e.color, -50);
      ctx.lineWidth = 0.6;
      const tipX = side * (sz * 0.6 + legLen), tipY = yPos + phase + 2;
      ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(tipX + side * 1, tipY + 1.5); ctx.stroke();
    }

    // === BODY (organic shape with 3D depth) ===
    if (isLarge) {
      // Multi-plate armored body
      const bodyGrad = ctx.createRadialGradient(-sz * 0.2, -sz * 0.25, sz * 0.1, sz * 0.1, sz * 0.15, sz * 1.2);
      bodyGrad.addColorStop(0, flash ? '#fff' : lightenColor(e.color, 55));
      bodyGrad.addColorStop(0.25, flash ? '#eee' : lightenColor(e.color, 25));
      bodyGrad.addColorStop(0.55, flash ? '#ccc' : e.color);
      bodyGrad.addColorStop(0.8, flash ? '#aaa' : lightenColor(e.color, -30));
      bodyGrad.addColorStop(1, flash ? '#888' : lightenColor(e.color, -50));
      ctx.fillStyle = bodyGrad;
      // Angular armored shape
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.lineTo(sz * 0.65, -sz * 0.55);
      ctx.lineTo(sz * 0.8, -sz * 0.1);
      ctx.lineTo(sz * 0.75, sz * 0.3);
      ctx.lineTo(sz * 0.45, sz * 0.9);
      ctx.lineTo(0, sz);
      ctx.lineTo(-sz * 0.45, sz * 0.9);
      ctx.lineTo(-sz * 0.75, sz * 0.3);
      ctx.lineTo(-sz * 0.8, -sz * 0.1);
      ctx.lineTo(-sz * 0.65, -sz * 0.55);
      ctx.closePath();
      ctx.fill();
      // Armor plate lines
      ctx.strokeStyle = `rgba(0,0,0,0.2)`;
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-sz * 0.65, -sz * 0.25); ctx.lineTo(sz * 0.65, -sz * 0.25); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-sz * 0.6, sz * 0.15); ctx.lineTo(sz * 0.6, sz * 0.15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-sz * 0.5, sz * 0.5); ctx.lineTo(sz * 0.5, sz * 0.5); ctx.stroke();
      // Center spine
      ctx.strokeStyle = `rgba(0,0,0,0.15)`;
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(0, -sz * 0.8); ctx.lineTo(0, sz * 0.8); ctx.stroke();
    } else {
      // Rounded organic body with undulating bezier shape
      const undulate = Math.sin(time * 3 + e.y * 0.05) * 0.5;
      const bodyGrad = ctx.createRadialGradient(-sz * 0.25, -sz * 0.3, sz * 0.1, sz * 0.1, sz * 0.1, sz * 1.1);
      bodyGrad.addColorStop(0, flash ? '#fff' : lightenColor(e.color, 50));
      bodyGrad.addColorStop(0.3, flash ? '#eee' : lightenColor(e.color, 20));
      bodyGrad.addColorStop(0.65, flash ? '#bbb' : e.color);
      bodyGrad.addColorStop(1, flash ? '#888' : lightenColor(e.color, -40));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.bezierCurveTo(sz * (0.8 + undulate * 0.1), -sz * 0.9, sz * (1 + undulate * 0.05), -sz * 0.2,
                         sz * (0.7 + undulate * 0.08), sz * 0.5);
      ctx.bezierCurveTo(sz * 0.5, sz * (1 + undulate * 0.05), -sz * 0.5, sz * (1 + undulate * 0.05),
                         -sz * (0.7 + undulate * 0.08), sz * 0.5);
      ctx.bezierCurveTo(-sz * (1 + undulate * 0.05), -sz * 0.2, -sz * (0.8 + undulate * 0.1), -sz * 0.9, 0, -sz);
      ctx.fill();
    }
    // Body outline
    ctx.strokeStyle = `rgba(0,0,0,0.3)`;
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Segment joints (subtle body division lines)
    ctx.strokeStyle = `rgba(0,0,0,0.12)`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-sz * 0.5, -sz * 0.1);
    ctx.quadraticCurveTo(0, -sz * 0.05, sz * 0.5, -sz * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-sz * 0.4, sz * 0.3);
    ctx.quadraticCurveTo(0, sz * 0.35, sz * 0.4, sz * 0.3);
    ctx.stroke();

    // Surface pattern (small markings)
    ctx.fillStyle = flash ? 'rgba(255,255,255,0.1)' : `rgba(0,0,0,0.06)`;
    for (let dot = 0; dot < 4; dot++) {
      const dx = (hash(Math.floor(e.x) + dot, Math.floor(e.y)) % 10 - 5) * sz * 0.08;
      const dy = (hash(Math.floor(e.x), Math.floor(e.y) + dot) % 10 - 5) * sz * 0.08;
      ctx.beginPath(); ctx.arc(dx, dy, 1, 0, PI2); ctx.fill();
    }

    // Specular highlight (3D sheen)
    ctx.fillStyle = flash ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.ellipse(-sz * 0.2, -sz * 0.4, sz * 0.3, sz * 0.2, -0.3, 0, PI2); ctx.fill();
    // Secondary highlight
    ctx.fillStyle = flash ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.ellipse(sz * 0.1, -sz * 0.2, sz * 0.15, sz * 0.1, 0.2, 0, PI2); ctx.fill();

    // === GLOWING EYES (track player with parallax) ===
    let eyeDir = 0;
    if (G.player) {
      eyeDir = Math.atan2(G.player.y - e.y, G.player.x - e.x);
    }
    const eyeTrackX = Math.cos(eyeDir) * 1.5;
    const eyeTrackY = Math.sin(eyeDir) * 1;
    const eyeSpacing = isLarge ? sz * 0.3 : sz * 0.25;
    const eyeSize = isLarge ? 2.5 : 2;

    for (let ei = -1; ei <= 1; ei += 2) {
      const ex = ei * eyeSpacing + eyeTrackX;
      const ey = -sz * 0.5 + eyeTrackY;

      // Eye socket (dark)
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.arc(ex, ey, eyeSize + 1, 0, PI2); ctx.fill();

      // Eye glow (larger, more dramatic)
      const glowR = eyeSize * 4;
      const eyeGlow = ctx.createRadialGradient(ex, ey, 0.5, ex, ey, glowR);
      const glowCol = hpRatio < 0.3 ? [255, 50, 30] : [255, 200, 100];
      eyeGlow.addColorStop(0, `rgba(${glowCol[0]},${glowCol[1]},${glowCol[2]},0.6)`);
      eyeGlow.addColorStop(0.3, `rgba(${glowCol[0]},${glowCol[1]},${glowCol[2]},0.2)`);
      eyeGlow.addColorStop(1, `rgba(${glowCol[0]},${glowCol[1]},${glowCol[2]},0)`);
      ctx.fillStyle = eyeGlow;
      ctx.fillRect(ex - glowR, ey - glowR, glowR * 2, glowR * 2);

      // Eye iris
      ctx.fillStyle = hpRatio < 0.3 ? '#ff4422' : '#ffdd66';
      ctx.beginPath(); ctx.arc(ex, ey, eyeSize, 0, PI2); ctx.fill();
      // Eye pupil (slit for predator look)
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.ellipse(ex + eyeTrackX * 0.3, ey + eyeTrackY * 0.2, eyeSize * 0.3, eyeSize * 0.7, 0, 0, PI2); ctx.fill();
      // Eye highlight
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(ex - 0.5, ey - 0.5, eyeSize * 0.35, 0, PI2); ctx.fill();
    }

    // === MANDIBLE/PINCERS (for large enemies) ===
    if (isLarge) {
      const mOpen = e.aiState === 'chase' ? 2 + Math.sin(time * 6) * 1.5 : 0.5;
      ctx.strokeStyle = flash ? '#ddd' : lightenColor(e.color, -30);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-sz * 0.2, -sz * 0.7);
      ctx.quadraticCurveTo(-sz * 0.5 - mOpen, -sz * 0.9, -sz * 0.3 - mOpen * 1.5, -sz * 1.1);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sz * 0.2, -sz * 0.7);
      ctx.quadraticCurveTo(sz * 0.5 + mOpen, -sz * 0.9, sz * 0.3 + mOpen * 1.5, -sz * 1.1);
      ctx.stroke();
    }

    // === ATTACK TELEGRAPH (enhanced) ===
    if (e.aiState === 'chase' && G.player) {
      const d = Math.hypot(e.x - G.player.x, e.y - G.player.y);
      if (d < e.range * 0.6) {
        const telAlpha = Math.sin(time * 10) * 0.2 + 0.2;
        // Danger ring
        ctx.strokeStyle = `rgba(255,100,50,${telAlpha})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(0, 0, sz + 5, 0, PI2); ctx.stroke();
        ctx.setLineDash([]);
        // Inner warning glow
        const wg = ctx.createRadialGradient(0, 0, sz * 0.5, 0, 0, sz + 8);
        wg.addColorStop(0, 'rgba(255,100,50,0)');
        wg.addColorStop(0.8, `rgba(255,80,30,${telAlpha * 0.15})`);
        wg.addColorStop(1, 'rgba(255,60,20,0)');
        ctx.fillStyle = wg;
        ctx.fillRect(-sz - 8, -sz - 8, (sz + 8) * 2, (sz + 8) * 2);
      }
    }

    // === 3D HEALTH BAR (glass-like) ===
    if (e.hp < e.maxHp) {
      const barW = sz * 2.8;
      const barH = 5;
      const barX = -barW / 2;
      const barY = -sz - 14;

      // Shadow beneath bar
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(barX + 1, barY + barH + 1, barW, 1);

      // Outer frame
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
      // Inner background
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(barX, barY, barW, barH);

      // HP fill with gradient
      const fillW = barW * hpRatio;
      const hpGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
      const hpCol = hpRatio > 0.5 ? [80, 220, 60] : hpRatio > 0.25 ? [220, 180, 40] : [220, 50, 40];
      hpGrad.addColorStop(0, `rgb(${hpCol[0] + 50},${hpCol[1] + 50},${hpCol[2] + 30})`);
      hpGrad.addColorStop(0.4, `rgb(${hpCol[0] + 15},${hpCol[1] + 15},${hpCol[2] + 10})`);
      hpGrad.addColorStop(0.6, `rgb(${hpCol[0]},${hpCol[1]},${hpCol[2]})`);
      hpGrad.addColorStop(1, `rgb(${clamp(hpCol[0] - 35, 0, 255)},${clamp(hpCol[1] - 35, 0, 255)},${clamp(hpCol[2] - 25, 0, 255)})`);
      ctx.fillStyle = hpGrad;
      ctx.fillRect(barX, barY, fillW, barH);

      // Glass reflection sweep
      const shineX = barX + ((time * 40 + e.x) % (barW + 15)) - 8;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(clamp(shineX, barX, barX + fillW - 4), barY, 4, barH * 0.45);

      // Top bevel highlight
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(barX, barY, fillW, 1);
      // Bottom edge shadow
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(barX, barY + barH - 1, fillW, 1);
    }

    // === DEATH EXPLOSION PARTICLES (shown when recently killed via flash) ===
    if (flash && hpRatio <= 0) {
      for (let dp = 0; dp < 8; dp++) {
        const dAngle = dp * PI2 / 8 + time * 2;
        const dR = 5 + time * 20;
        const dpx = Math.cos(dAngle) * dR;
        const dpy = Math.sin(dAngle) * dR;
        ctx.fillStyle = `rgba(${parseInt(e.color.slice(1, 3), 16)},${parseInt(e.color.slice(3, 5), 16)},${parseInt(e.color.slice(5, 7), 16)},0.5)`;
        ctx.beginPath(); ctx.arc(dpx, dpy, 2, 0, PI2); ctx.fill();
      }
    }

    // === ENRAGED INDICATOR (low HP flames + screen shake-worthy) ===
    if (hpRatio < 0.3) {
      for (let fi = 0; fi < 5; fi++) {
        const fx = Math.sin(time * 6 + fi * 1.5) * sz * 0.5;
        const fy = -sz * 0.2 - fi * 2.5;
        const fh = 5 + Math.sin(time * 8 + fi * 1.1) * 2.5;
        const fAlpha = 0.35 - fi * 0.06;
        ctx.fillStyle = `rgba(255,${60 + fi * 25},15,${fAlpha})`;
        ctx.beginPath();
        ctx.moveTo(fx - 2.5, fy);
        ctx.quadraticCurveTo(fx + Math.sin(time * 10 + fi) * 1.5, fy - fh, fx + 2.5, fy);
        ctx.fill();
      }
      // Pulsing red inner glow
      const ragePulse = Math.sin(time * 5) * 0.08 + 0.1;
      const rg = ctx.createRadialGradient(0, 0, sz * 0.2, 0, 0, sz);
      rg.addColorStop(0, `rgba(255,30,10,${ragePulse})`);
      rg.addColorStop(1, 'rgba(255,30,10,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, sz, 0, PI2); ctx.fill();
    }

    // === RIM LIGHT ===
    ctx.strokeStyle = flash ? 'rgba(255,255,255,0.3)' : 'rgba(255,240,220,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, sz * 0.85, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();

    ctx.restore();
  }
}

// ============================================================
// COLOR UTILITY
// ============================================================
function lightenColor(hex, amt) {
  if (!hex || typeof hex !== 'string') return '#888888';
  let col = hex.replace('#', '');
  if (col.length === 3) col = col[0] + col[0] + col[1] + col[1] + col[2] + col[2];
  const num = parseInt(col, 16);
  if (isNaN(num)) return '#888888';
  const r = clamp(((num >> 16) & 0xff) + amt, 0, 255);
  const g = clamp(((num >> 8) & 0xff) + amt, 0, 255);
  const b = clamp((num & 0xff) + amt, 0, 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// ============================================================
// ULTRA-DETAILED BOSS RENDERING — CINEMATIC TERROR
// ============================================================
function renderBoss() {
  const b = G.boss;
  if (!b) return;
  const sx = b.x - G.camera.x, sy = b.y - G.camera.y;
  if (sx < -150 || sx > canvas.width + 150 || sy < -150 || sy > canvas.height + 150) return;

  const flash = b.flashTimer > 0;
  const hpRatio = b.hp / b.maxHp;
  const stunned = b.phase === 'stunned';
  const phase2 = hpRatio < 0.5;
  const phase3 = hpRatio < 0.25;
  const breath = 1 + Math.sin(G.time * 1.8) * (phase3 ? 0.08 : 0.04);
  const sz = b.size * breath;
  const time = G.time;

  ctx.save();
  ctx.translate(sx, sy);

  // === 4-LAYER SHADOW (terrifyingly large) ===
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  ctx.beginPath(); ctx.ellipse(7, sz + 15, sz * 1.8, sz * 0.6, 0.1, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath(); ctx.ellipse(5, sz + 10, sz * 1.4, sz * 0.5, 0.08, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(3, sz + 6, sz * 1.1, sz * 0.4, 0.04, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath(); ctx.ellipse(1, sz + 3, sz * 0.8, sz * 0.3, 0, 0, PI2); ctx.fill();

  // === GROUND EFFECT (environmental impact) ===
  if (phase2) {
    const groundPulse = Math.sin(time * (phase3 ? 6 : 3)) * 0.15 + 0.2;
    const groundR = sz * (phase3 ? 3 : 2.2) + Math.sin(time * 3) * 10;
    const gfx = ctx.createRadialGradient(0, sz * 0.5, sz * 0.3, 0, sz * 0.5, groundR);
    gfx.addColorStop(0, `rgba(255,50,20,${groundPulse * (phase3 ? 0.35 : 0.2)})`);
    gfx.addColorStop(0.4, `rgba(200,30,10,${groundPulse * (phase3 ? 0.2 : 0.1)})`);
    gfx.addColorStop(0.7, `rgba(150,20,10,${groundPulse * 0.05})`);
    gfx.addColorStop(1, 'rgba(150,20,10,0)');
    ctx.fillStyle = gfx;
    ctx.beginPath(); ctx.ellipse(0, sz * 0.5, groundR, groundR * 0.4, 0, 0, PI2); ctx.fill();

    // Ground crack network
    ctx.strokeStyle = `rgba(255,100,30,${groundPulse * (phase3 ? 0.6 : 0.35)})`;
    ctx.lineWidth = phase3 ? 1.5 : 0.8;
    for (let ci = 0; ci < (phase3 ? 12 : 8); ci++) {
      const ca = ci * PI2 / (phase3 ? 12 : 8) + time * 0.2;
      const cr = sz * 1.5 + Math.sin(time * 2 + ci) * 5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ca) * sz * 0.5, sz * 0.5 + Math.sin(ca) * sz * 0.2);
      const midA = ca + (hash(ci, 42) % 10 - 5) * 0.02;
      ctx.quadraticCurveTo(Math.cos(midA) * cr * 0.7, sz * 0.5 + Math.sin(midA) * cr * 0.25,
                           Math.cos(ca) * cr, sz * 0.5 + Math.sin(ca) * cr * 0.3);
      ctx.stroke();
      // Branch cracks
      if (phase3 && ci % 2 === 0) {
        const branchA = ca + 0.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(midA) * cr * 0.6, sz * 0.5 + Math.sin(midA) * cr * 0.2);
        ctx.lineTo(Math.cos(branchA) * cr * 0.8, sz * 0.5 + Math.sin(branchA) * cr * 0.25);
        ctx.stroke();
      }
    }
  }

  // === RED MIST (phase 2+) ===
  if (phase2) {
    const mistAlpha = phase3 ? 0.15 : 0.07;
    for (let mi = 0; mi < (phase3 ? 8 : 5); mi++) {
      const mx = Math.sin(time * 1.5 + mi * 1.3) * sz * (phase3 ? 1.3 : 1);
      const my = Math.cos(time * 1.2 + mi * 1.7) * sz * 0.6;
      const mr = 10 + Math.sin(time * 2 + mi) * 4;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, `rgba(200,30,30,${mistAlpha})`);
      mg.addColorStop(1, 'rgba(200,30,30,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }
  }

  // === ORBITING ENERGY PARTICLES (with trails) ===
  const particleCount = phase3 ? 14 : phase2 ? 10 : 8;
  const orbitSpeed = phase3 ? 4.5 : phase2 ? 2.5 : 1.5;
  const orbitR = sz * 1.6 + (phase3 ? Math.sin(time * 5) * 10 : 0);
  for (let i = 0; i < particleCount; i++) {
    const angle = time * orbitSpeed + i * PI2 / particleCount;
    const chaotic = phase3 ? Math.sin(time * 8 + i * 3) * 8 : phase2 ? Math.sin(time * 4 + i * 2) * 3 : 0;
    const orbY = 0.5 + (phase3 ? Math.sin(time * 3 + i) * 0.2 : 0);
    const px = Math.cos(angle) * (orbitR + chaotic);
    const py = Math.sin(angle) * (orbitR * orbY + chaotic * 0.5);
    const pSize = 2.5 + Math.sin(time * 3 + i) * 1;

    // Particle trail (longer in later phases)
    const trailLen = phase3 ? 5 : phase2 ? 4 : 3;
    const pCol = phase3 ? '255,80,40' : phase2 ? '255,160,60' : '200,180,255';
    for (let ti = trailLen; ti >= 1; ti--) {
      const tAngle = angle - ti * 0.18;
      const tx = Math.cos(tAngle) * orbitR;
      const ty = Math.sin(tAngle) * orbitR * orbY;
      ctx.fillStyle = `rgba(${pCol},${0.35 / ti})`;
      ctx.beginPath(); ctx.arc(tx, ty, pSize * (1 - ti * 0.12), 0, PI2); ctx.fill();
    }

    // Particle glow
    const pGlow = ctx.createRadialGradient(px, py, 0, px, py, 10);
    pGlow.addColorStop(0, `rgba(${pCol},0.65)`);
    pGlow.addColorStop(0.4, `rgba(${pCol},0.2)`);
    pGlow.addColorStop(1, `rgba(${pCol},0)`);
    ctx.fillStyle = pGlow;
    ctx.fillRect(px - 10, py - 10, 20, 20);
    // Bright core
    ctx.fillStyle = `rgba(255,255,255,0.85)`;
    ctx.beginPath(); ctx.arc(px, py, pSize, 0, PI2); ctx.fill();
  }

  // === INNER MAGMA GLOW (phase 2+) ===
  if (phase2) {
    const innerGlow = ctx.createRadialGradient(0, 0, sz * 0.2, 0, 0, sz);
    innerGlow.addColorStop(0, `rgba(255,120,30,${phase3 ? 0.45 : 0.22})`);
    innerGlow.addColorStop(0.4, `rgba(255,60,10,${phase3 ? 0.25 : 0.12})`);
    innerGlow.addColorStop(0.7, `rgba(200,40,10,${phase3 ? 0.1 : 0.05})`);
    innerGlow.addColorStop(1, 'rgba(200,40,10,0)');
    ctx.fillStyle = innerGlow;
    ctx.beginPath(); ctx.arc(0, 0, sz, 0, PI2); ctx.fill();
  }

  // === ARMOR PLATES (8 overlapping, with individual shading) ===
  const plateCount = 8;
  for (let pi = 0; pi < plateCount; pi++) {
    const plateAngle = pi * PI2 / plateCount + (stunned ? Math.sin(time * 8 + pi) * 0.25 : 0);
    const plateR = sz * 0.88;
    const jitter = stunned ? Math.sin(time * 6 + pi * 2) * 4 : 0;
    const plateCx = Math.cos(plateAngle) * sz * 0.15 + jitter;
    const plateCy = Math.sin(plateAngle) * sz * 0.15 + jitter * 0.7;
    const platePulse = 1 + Math.sin(time * 2 + pi * 1.2) * (phase3 ? 0.07 : 0.025);

    const pGrad = ctx.createRadialGradient(plateCx - sz * 0.15, plateCy - sz * 0.15, sz * 0.05, plateCx, plateCy, plateR * platePulse);
    pGrad.addColorStop(0, flash ? '#fff' : lightenColor(b.color, 60));
    pGrad.addColorStop(0.2, flash ? '#eee' : lightenColor(b.color, 30));
    pGrad.addColorStop(0.5, flash ? '#ccc' : lightenColor(b.color, 5));
    pGrad.addColorStop(0.8, flash ? '#aaa' : lightenColor(b.color, -20));
    pGrad.addColorStop(1, flash ? '#888' : lightenColor(b.color, -50));
    ctx.fillStyle = pGrad;

    ctx.beginPath();
    const aStart = plateAngle - Math.PI / plateCount;
    const aEnd = plateAngle + Math.PI / plateCount;
    ctx.moveTo(plateCx, plateCy);
    ctx.arc(plateCx, plateCy, plateR * platePulse, aStart, aEnd);
    ctx.closePath();
    ctx.fill();

    // Plate edge highlight (top)
    ctx.strokeStyle = `rgba(255,255,255,0.08)`;
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(plateCx, plateCy, plateR * platePulse, aStart, aStart + 0.3); ctx.stroke();
    // Plate edge shadow (bottom)
    ctx.strokeStyle = `rgba(0,0,0,0.3)`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(plateCx, plateCy, plateR * platePulse, aEnd - 0.1, aEnd); ctx.stroke();

    // Crack lines (phase 2+, with glow)
    if (phase2 && pi % 2 === 0) {
      const crackGlow = phase3 ? 0.7 : 0.35;
      ctx.strokeStyle = `rgba(255,${phase3 ? 80 : 160},${phase3 ? 20 : 60},${crackGlow})`;
      ctx.lineWidth = phase3 ? 2 : 1;
      const crackX = Math.cos(plateAngle) * sz * 0.3;
      const crackY = Math.sin(plateAngle) * sz * 0.3;
      ctx.beginPath();
      ctx.moveTo(crackX, crackY);
      ctx.lineTo(crackX + Math.cos(plateAngle) * sz * 0.3, crackY + Math.sin(plateAngle) * sz * 0.3);
      ctx.lineTo(crackX + Math.cos(plateAngle + 0.3) * sz * 0.4, crackY + Math.sin(plateAngle + 0.3) * sz * 0.35);
      ctx.stroke();
      // Magma glow from crack
      if (phase3) {
        ctx.strokeStyle = `rgba(255,200,80,${crackGlow * 0.3})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
  }

  // === CENTRAL BODY MASS ===
  const coreGrad = ctx.createRadialGradient(-sz * 0.15, -sz * 0.15, sz * 0.08, 0, 0, sz * 0.6);
  coreGrad.addColorStop(0, flash ? '#fff' : lightenColor(b.color, 45));
  coreGrad.addColorStop(0.3, flash ? '#eee' : lightenColor(b.color, 20));
  coreGrad.addColorStop(0.7, flash ? '#bbb' : lightenColor(b.color, -5));
  coreGrad.addColorStop(1, flash ? '#999' : lightenColor(b.color, -25));
  ctx.fillStyle = coreGrad;
  ctx.beginPath(); ctx.arc(0, 0, sz * 0.55, 0, PI2); ctx.fill();

  // Core outline
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(0, 0, sz * 0.55, 0, PI2); ctx.stroke();

  // === BOSS-SPECIFIC SIGNATURE DETAILS ===
  if (b.type === 'thornclaw') {
    // Massive thorny spines with 3D shading
    for (let si = 0; si < 10; si++) {
      const sa = si * PI2 / 10 + Math.sin(time * 0.5) * 0.08;
      const sLen = sz * 0.65 + Math.sin(time * 2 + si) * 4;
      const sBase = sz * 0.6;
      const thornW = 3 + (si % 3);
      // Spine body
      const sg = ctx.createLinearGradient(
        Math.cos(sa) * sBase, Math.sin(sa) * sBase,
        Math.cos(sa) * (sBase + sLen), Math.sin(sa) * (sBase + sLen));
      sg.addColorStop(0, flash ? '#ddd' : '#6a3a1a');
      sg.addColorStop(0.7, flash ? '#bbb' : '#4a2010');
      sg.addColorStop(1, flash ? '#999' : '#2a0a05');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(Math.cos(sa - 0.1) * sBase, Math.sin(sa - 0.1) * sBase);
      ctx.lineTo(Math.cos(sa) * (sBase + sLen), Math.sin(sa) * (sBase + sLen));
      ctx.lineTo(Math.cos(sa + 0.1) * sBase, Math.sin(sa + 0.1) * sBase);
      ctx.closePath(); ctx.fill();
      // Dripping poison
      if (si % 3 === 0) {
        const tipX = Math.cos(sa) * (sBase + sLen);
        const tipY = Math.sin(sa) * (sBase + sLen);
        const dripPhase = (time * 2 + si) % 3;
        const dripY = tipY + dripPhase * 4;
        ctx.fillStyle = `rgba(100,200,60,${0.4 - dripPhase * 0.13})`;
        ctx.beginPath(); ctx.arc(tipX, dripY, 1.5, 0, PI2); ctx.fill();
      }
    }
    // Vine tendrils from body
    ctx.strokeStyle = flash ? 'rgba(200,220,180,0.3)' : 'rgba(60,100,30,0.4)';
    ctx.lineWidth = 1.5;
    for (let vi = 0; vi < 4; vi++) {
      const va = vi * PI2 / 4 + time * 0.3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(va) * sz * 0.5, Math.sin(va) * sz * 0.5);
      const vSway = Math.sin(time * 2 + vi) * 10;
      ctx.quadraticCurveTo(Math.cos(va + 0.5) * sz + vSway, Math.sin(va + 0.5) * sz,
                           Math.cos(va + 0.3) * sz * 1.3, Math.sin(va + 0.3) * sz * 1.3);
      ctx.stroke();
    }
  } else if (b.type === 'stoneshell') {
    // 3D rocky plates with shadows
    for (let ri = 0; ri < 8; ri++) {
      const ra = ri * PI2 / 8 + 0.3;
      const rx = Math.cos(ra) * sz * 0.4;
      const ry = Math.sin(ra) * sz * 0.4;
      const plateSize = 8 + (ri % 3) * 2;
      // Plate shadow
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath();
      ctx.moveTo(rx + 2, ry + 2); ctx.lineTo(rx + plateSize + 2, ry - plateSize * 0.4 + 2);
      ctx.lineTo(rx + plateSize * 1.2 + 2, ry + plateSize * 0.3 + 2);
      ctx.lineTo(rx + plateSize * 0.6 + 2, ry + plateSize * 0.8 + 2);
      ctx.closePath(); ctx.fill();
      // Plate
      const pg = ctx.createLinearGradient(rx, ry - 4, rx + plateSize, ry + 4);
      pg.addColorStop(0, flash ? '#ccc' : `rgb(${100 + ri * 5},${95 + ri * 3},${85 + ri * 4})`);
      pg.addColorStop(1, flash ? '#888' : `rgb(${60 + ri * 3},${55 + ri * 2},${50 + ri * 2})`);
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(rx, ry); ctx.lineTo(rx + plateSize, ry - plateSize * 0.4);
      ctx.lineTo(rx + plateSize * 1.2, ry + plateSize * 0.3);
      ctx.lineTo(rx + plateSize * 0.6, ry + plateSize * 0.8);
      ctx.lineTo(rx - 2, ry + plateSize * 0.4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 0.5; ctx.stroke();
    }
    // Floating debris
    for (let fi = 0; fi < 4; fi++) {
      const fa = time * 0.5 + fi * PI2 / 4;
      const fr = sz * 1.2 + Math.sin(time + fi) * 5;
      const fx = Math.cos(fa) * fr;
      const fy = Math.sin(fa) * fr * 0.5 - 10 + Math.sin(time * 1.5 + fi) * 5;
      ctx.fillStyle = flash ? '#bbb' : '#7a7a6a';
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(time * 2 + fi);
      ctx.fillRect(-3, -2, 6, 4);
      ctx.restore();
    }
  } else if (b.type === 'tidejaw') {
    // Swirling water tendrils with foam
    for (let ti = 0; ti < 8; ti++) {
      const ta = ti * PI2 / 8 + time * 0.6;
      const tLen = sz * 0.9 + Math.sin(time * 1.5 + ti) * 5;
      const tSway = Math.sin(time * 2 + ti * 1.3) * 8;
      ctx.strokeStyle = flash ? 'rgba(200,220,255,0.6)' : `rgba(60,140,200,${0.35 + Math.sin(time + ti) * 0.1})`;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(ta) * sz * 0.5, Math.sin(ta) * sz * 0.5);
      ctx.quadraticCurveTo(
        Math.cos(ta + 0.4) * (sz * 0.5 + tLen * 0.5) + tSway,
        Math.sin(ta + 0.4) * (sz * 0.5 + tLen * 0.5),
        Math.cos(ta + 0.2) * (sz * 0.5 + tLen),
        Math.sin(ta + 0.2) * (sz * 0.5 + tLen)
      );
      ctx.stroke();
      // Foam at tips
      const tipX = Math.cos(ta + 0.2) * (sz * 0.5 + tLen);
      const tipY = Math.sin(ta + 0.2) * (sz * 0.5 + tLen);
      ctx.fillStyle = 'rgba(220,240,255,0.3)';
      ctx.beginPath(); ctx.arc(tipX, tipY, 3, 0, PI2); ctx.fill();
    }
    // Water vortex effect
    ctx.strokeStyle = `rgba(80,160,220,${0.1 + Math.sin(time * 2) * 0.05})`;
    ctx.lineWidth = 1;
    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath(); ctx.arc(0, 0, sz * (0.5 + ring * 0.2), time * (1 + ring * 0.5), time * (1 + ring * 0.5) + PI2 * 0.7); ctx.stroke();
    }
  } else if (b.type === 'sporeblight') {
    // Toxic spore clouds with pulsing bioluminescence
    for (let si = 0; si < 10; si++) {
      const sa = time * 0.8 + si * PI2 / 10;
      const sr = sz * 0.75 + Math.sin(time * 2 + si) * 6;
      const spx = Math.cos(sa) * sr;
      const spy = Math.sin(sa) * sr;
      const sporeGlow = 0.15 + Math.sin(time * 3 + si * 1.5) * 0.08;
      const sg = ctx.createRadialGradient(spx, spy, 0, spx, spy, 6);
      sg.addColorStop(0, flash ? 'rgba(255,255,200,0.4)' : `rgba(180,120,200,${sporeGlow * 2})`);
      sg.addColorStop(1, flash ? 'rgba(255,255,200,0)' : `rgba(180,120,200,0)`);
      ctx.fillStyle = sg;
      ctx.fillRect(spx - 6, spy - 6, 12, 12);
      ctx.fillStyle = flash ? 'rgba(255,255,200,0.3)' : `rgba(200,150,220,${sporeGlow})`;
      ctx.beginPath(); ctx.arc(spx, spy, 3 + Math.sin(time + si) * 1.5, 0, PI2); ctx.fill();
    }
    // Fungal body texture
    ctx.fillStyle = `rgba(100,60,120,0.15)`;
    for (let fi = 0; fi < 5; fi++) {
      const fx = Math.cos(fi * PI2 / 5) * sz * 0.3;
      const fy = Math.sin(fi * PI2 / 5) * sz * 0.3;
      ctx.beginPath(); ctx.arc(fx, fy, 4, 0, PI2); ctx.fill();
    }
  } else if (b.type === 'prismfang') {
    // Prismatic crystal facets that scatter rainbow
    for (let ci = 0; ci < 7; ci++) {
      const ca = ci * PI2 / 7 + time * 0.3;
      const hue = (time * 40 + ci * 51) % 360;
      const facetR = sz * 0.5;
      const cx2 = Math.cos(ca) * facetR;
      const cy2 = Math.sin(ca) * facetR;
      // Crystal body
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.4)' : `hsla(${hue},70%,60%,0.3)`;
      ctx.beginPath();
      ctx.moveTo(cx2, cy2 - 10);
      ctx.lineTo(cx2 + 6, cy2);
      ctx.lineTo(cx2, cy2 + 8);
      ctx.lineTo(cx2 - 6, cy2);
      ctx.closePath();
      ctx.fill();
      // Bright facet
      ctx.fillStyle = `hsla(${hue},80%,80%,0.2)`;
      ctx.beginPath();
      ctx.moveTo(cx2, cy2 - 10);
      ctx.lineTo(cx2 + 3, cy2 - 2);
      ctx.lineTo(cx2 - 3, cy2 - 2);
      ctx.closePath(); ctx.fill();
      // Rainbow refraction beams
      if (ci % 2 === 0) {
        ctx.strokeStyle = `hsla(${(hue + 60) % 360},60%,70%,0.15)`;
        ctx.lineWidth = 1;
        const beamLen = sz * 0.8;
        ctx.beginPath();
        ctx.moveTo(cx2, cy2);
        ctx.lineTo(cx2 + Math.cos(ca + 0.5) * beamLen, cy2 + Math.sin(ca + 0.5) * beamLen);
        ctx.stroke();
      }
    }
    // Central prism glow
    const prisGlow = ctx.createRadialGradient(0, 0, sz * 0.1, 0, 0, sz * 0.4);
    const hue = (time * 30) % 360;
    prisGlow.addColorStop(0, `hsla(${hue},60%,80%,0.2)`);
    prisGlow.addColorStop(1, `hsla(${hue},60%,60%,0)`);
    ctx.fillStyle = prisGlow;
    ctx.beginPath(); ctx.arc(0, 0, sz * 0.4, 0, PI2); ctx.fill();
  } else if (b.type === 'duskwing') {
    // Massive shadow wings with ethereal edge
    const wingSpread = sz * 1.6 + Math.sin(time * 2) * 6;
    const wingFlap = Math.sin(time * 1.5) * 3;
    for (const side of [-1, 1]) {
      // Wing shadow
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.beginPath();
      ctx.moveTo(side * sz * 0.3, -sz * 0.1);
      ctx.bezierCurveTo(side * wingSpread, -sz * 0.7 + wingFlap + 3,
                         side * wingSpread * 0.8, sz * 0.4 + 3,
                         side * sz * 0.2, sz * 0.3);
      ctx.closePath(); ctx.fill();
      // Wing body
      const wg = ctx.createLinearGradient(0, 0, side * wingSpread, 0);
      wg.addColorStop(0, flash ? 'rgba(200,200,220,0.4)' : 'rgba(50,25,70,0.45)');
      wg.addColorStop(0.5, flash ? 'rgba(180,180,200,0.3)' : 'rgba(35,15,55,0.35)');
      wg.addColorStop(1, flash ? 'rgba(160,160,180,0.1)' : 'rgba(20,8,40,0.1)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(side * sz * 0.3, -sz * 0.2);
      ctx.bezierCurveTo(side * wingSpread, -sz * 0.8 + wingFlap,
                         side * wingSpread * 0.8, sz * 0.3,
                         side * sz * 0.2, sz * 0.2);
      ctx.closePath(); ctx.fill();
      // Wing membrane veins
      ctx.strokeStyle = flash ? 'rgba(180,180,200,0.15)' : 'rgba(60,30,80,0.2)';
      ctx.lineWidth = 0.5;
      for (let vi = 0; vi < 4; vi++) {
        const vt = 0.2 + vi * 0.2;
        ctx.beginPath();
        ctx.moveTo(side * sz * 0.3, -sz * 0.1);
        ctx.quadraticCurveTo(side * wingSpread * vt, -sz * 0.5 * (1 - vt) + wingFlap * vt,
                             side * wingSpread * vt * 0.8, sz * 0.1 * vt);
        ctx.stroke();
      }
    }
    // Shadow particles dripping
    for (let dp = 0; dp < 4; dp++) {
      const dpx = Math.sin(time * 1.5 + dp * 1.5) * wingSpread * 0.6;
      const dpy = sz * 0.3 + (time * 2 + dp * 2) % 3 * 5;
      const dpAlpha = 0.2 - ((time * 2 + dp * 2) % 3) * 0.07;
      ctx.fillStyle = `rgba(30,15,50,${clamp(dpAlpha, 0, 0.2)})`;
      ctx.beginPath(); ctx.arc(dpx, dpy, 2, 0, PI2); ctx.fill();
    }
  } else if (b.type === 'hollow_king') {
    // Crown of shadow energy
    for (let ci = 0; ci < 7; ci++) {
      const ca = ci * PI2 / 7 - Math.PI / 2;
      const crownR = sz * 0.6;
      const spikeH = 12 + Math.sin(time * 3 + ci * 2) * 3;
      const tipX = Math.cos(ca) * (crownR + spikeH);
      const tipY = Math.sin(ca) * (crownR + spikeH) - sz * 0.3;
      const baseX = Math.cos(ca) * crownR;
      const baseY = Math.sin(ca) * crownR - sz * 0.3;
      ctx.fillStyle = flash ? 'rgba(200,200,220,0.5)' : `rgba(60,20,80,${0.4 + Math.sin(time * 4 + ci) * 0.1})`;
      ctx.beginPath();
      ctx.moveTo(baseX - 3, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(baseX + 3, baseY);
      ctx.closePath(); ctx.fill();
      // Energy crackle at tips
      ctx.fillStyle = `rgba(150,80,200,${0.3 + Math.sin(time * 6 + ci * 3) * 0.15})`;
      ctx.beginPath(); ctx.arc(tipX, tipY, 2, 0, PI2); ctx.fill();
    }
    // Void aura
    const voidG = ctx.createRadialGradient(0, 0, sz * 0.3, 0, 0, sz * 1.2);
    voidG.addColorStop(0, 'rgba(0,0,0,0)');
    voidG.addColorStop(0.6, `rgba(20,0,30,${phase3 ? 0.15 : 0.08})`);
    voidG.addColorStop(1, 'rgba(10,0,20,0)');
    ctx.fillStyle = voidG;
    ctx.beginPath(); ctx.arc(0, 0, sz * 1.2, 0, PI2); ctx.fill();
  }

  // === EYES (terrifying, tracking player) ===
  const eyeGlowCol = phase3 ? '255,50,20' : phase2 ? '255,150,50' : '255,200,100';
  for (let ei = -1; ei <= 1; ei += 2) {
    const ex = ei * sz * 0.22;
    const ey = -sz * 0.3;
    // Eye socket shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.arc(ex, ey, 5, 0, PI2); ctx.fill();
    // Eye glow (intense)
    const eGlow = ctx.createRadialGradient(ex, ey, 1, ex, ey, 14);
    eGlow.addColorStop(0, `rgba(${eyeGlowCol},0.8)`);
    eGlow.addColorStop(0.3, `rgba(${eyeGlowCol},0.4)`);
    eGlow.addColorStop(0.6, `rgba(${eyeGlowCol},0.1)`);
    eGlow.addColorStop(1, `rgba(${eyeGlowCol},0)`);
    ctx.fillStyle = eGlow;
    ctx.fillRect(ex - 14, ey - 14, 28, 28);
    // Eye iris
    ctx.fillStyle = flash ? '#fff' : `rgb(${eyeGlowCol})`;
    ctx.beginPath(); ctx.arc(ex, ey, 4, 0, PI2); ctx.fill();
    // Slit pupil (tracking player)
    let pupilDir = 0;
    if (G.player) pupilDir = Math.atan2(G.player.y - b.y, G.player.x - b.x);
    const pupilX = ex + Math.cos(pupilDir) * 1.5;
    const pupilY = ey + Math.sin(pupilDir) * 1;
    ctx.fillStyle = '#0a0000';
    ctx.beginPath(); ctx.ellipse(pupilX, pupilY, 1, 3, 0, 0, PI2); ctx.fill();
    // Eye highlight
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.arc(ex - 1, ey - 1.5, 1.5, 0, PI2); ctx.fill();
  }

  // === STUNNED STATE (elaborate) ===
  if (stunned) {
    for (let si = 0; si < 6; si++) {
      const sa = time * 5 + si * PI2 / 6;
      const sr = sz * 0.85 + Math.sin(time * 3 + si) * 4;
      const starX = Math.cos(sa) * sr;
      const starY = Math.sin(sa) * sr * 0.4 - sz;
      // Trail
      for (let tri = 1; tri <= 4; tri++) {
        const tsa = sa - tri * 0.25;
        ctx.fillStyle = `rgba(255,255,100,${0.35 / tri})`;
        ctx.beginPath(); ctx.arc(Math.cos(tsa) * sr, Math.sin(tsa) * sr * 0.4 - sz, 3.5 - tri * 0.5, 0, PI2); ctx.fill();
      }
      // Star
      ctx.fillStyle = '#ffff88';
      ctx.save();
      ctx.translate(starX, starY);
      ctx.rotate(time * 8 + si);
      ctx.beginPath();
      ctx.moveTo(0, -5); ctx.lineTo(1.5, -1.5); ctx.lineTo(5, 0); ctx.lineTo(1.5, 1.5);
      ctx.lineTo(0, 5); ctx.lineTo(-1.5, 1.5); ctx.lineTo(-5, 0); ctx.lineTo(-1.5, -1.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // === CHARGE MOTION BLUR (enhanced) ===
  if (b.phase === 'charging') {
    const dir = G.player ? Math.atan2(G.player.y - b.y, G.player.x - b.x) : 0;
    for (let mi = 1; mi <= 5; mi++) {
      const mx = -Math.cos(dir) * mi * 10;
      const my = -Math.sin(dir) * mi * 10;
      const r = parseInt(b.color.slice(1, 3), 16) || 128;
      const g = parseInt(b.color.slice(3, 5), 16) || 80;
      const bl = parseInt(b.color.slice(5, 7), 16) || 60;
      ctx.fillStyle = `rgba(${r},${g},${bl},${0.18 / mi})`;
      ctx.beginPath(); ctx.arc(mx, my, sz * 0.85, 0, PI2); ctx.fill();
    }
  }

  // === SPECULAR HIGHLIGHT & RIM LIGHT ===
  ctx.fillStyle = flash ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.2)';
  ctx.beginPath(); ctx.ellipse(-sz * 0.25, -sz * 0.35, sz * 0.3, sz * 0.2, -0.3, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath(); ctx.ellipse(sz * 0.1, -sz * 0.15, sz * 0.15, sz * 0.1, 0.2, 0, PI2); ctx.fill();

  ctx.strokeStyle = `rgba(255,240,220,${phase3 ? 0.25 : 0.12})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, sz * 0.9, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();

  ctx.restore();

  // === CINEMATIC HEALTH BAR (top of screen, ornate) ===
  if (b.hp < b.maxHp || b.phase !== 'idle') {
    const barW = Math.min(canvas.width * 0.5, 400);
    const barH = 14;
    const barX = (canvas.width - barW) / 2;
    const barY = 28;

    // Ornate outer frame
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(barX - 8, barY - 8, barW + 16, barH + 16);
    ctx.fillStyle = 'rgba(40,20,10,0.9)';
    ctx.fillRect(barX - 6, barY - 6, barW + 12, barH + 12);
    // Gold border
    ctx.strokeStyle = `rgba(255,200,100,${0.2 + Math.sin(time * 2) * 0.05})`;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX - 5, barY - 5, barW + 10, barH + 10);
    // Inner bevel
    ctx.strokeStyle = 'rgba(255,200,100,0.1)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(barX - 3, barY - 3, barW + 6, barH + 6);

    // Dark bar background
    ctx.fillStyle = '#0a0808';
    ctx.fillRect(barX, barY, barW, barH);

    // HP fill with phase-dependent gradient
    const fillW = barW * hpRatio;
    const hpGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
    if (phase3) {
      hpGrad.addColorStop(0, '#ff5050'); hpGrad.addColorStop(0.3, '#dd3030');
      hpGrad.addColorStop(0.7, '#bb1818'); hpGrad.addColorStop(1, '#881010');
    } else if (phase2) {
      hpGrad.addColorStop(0, '#eeaa40'); hpGrad.addColorStop(0.3, '#dd8830');
      hpGrad.addColorStop(0.7, '#cc6620'); hpGrad.addColorStop(1, '#994410');
    } else {
      hpGrad.addColorStop(0, '#bb88ee'); hpGrad.addColorStop(0.3, '#9966cc');
      hpGrad.addColorStop(0.7, '#7744aa'); hpGrad.addColorStop(1, '#553388');
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(barX, barY, fillW, barH);

    // Animated shine sweep
    const shineX = barX + ((time * 50) % (barW + 20)) - 10;
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(clamp(shineX, barX, barX + fillW - 5), barY, 5, barH * 0.4);
    // Smaller second shine
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(clamp(shineX + 8, barX, barX + fillW - 3), barY, 3, barH * 0.3);

    // Top bevel highlight
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(barX, barY, fillW, 1.5);
    // Bottom edge shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(barX, barY + barH - 1.5, fillW, 1.5);

    // Boss name label (above bar)
    ctx.fillStyle = `rgba(255,220,150,${0.6 + Math.sin(time * 1.5) * 0.1})`;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    const bossName = (b.type || 'boss').toUpperCase().replace(/_/g, ' ');
    ctx.fillText(bossName, canvas.width / 2, barY - 11);

    // Decorative skull/diamond at bar edges
    for (const side of [barX - 4, barX + barW + 4]) {
      ctx.fillStyle = 'rgba(255,200,100,0.3)';
      ctx.beginPath();
      ctx.moveTo(side, barY + barH / 2 - 4);
      ctx.lineTo(side + 3, barY + barH / 2);
      ctx.lineTo(side, barY + barH / 2 + 4);
      ctx.lineTo(side - 3, barY + barH / 2);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function renderSecretWalls() {
  if (!G.area || !G.area.secretWalls) return;
  for (const sw of G.area.secretWalls) {
    if (sw.revealed) continue;
    const sx = sw.x * TILE - G.camera.x, sy = sw.y * TILE - G.camera.y;
    if (sx < -TILE || sx > canvas.width + TILE || sy < -TILE || sy > canvas.height + TILE) continue;
    const th = THEMES[G.area.theme] || THEMES.forest;
    ctx.fillStyle = th.wall;
    ctx.fillRect(sx, sy, TILE, TILE);
  }
}

function renderCoins() {
  if (!G.area || !G.coinDrops || !G.coinDrops.length) return;
  const time = G.time;
  for (const c of G.coinDrops) {
    if (c.collected) continue;
    const sx = c.x - G.camera.x, sy = c.y - G.camera.y;
    if (sx < -16 || sx > canvas.width + 16 || sy < -16 || sy > canvas.height + 16) continue;
    const bob = Math.sin(time * 3 + c.x * 0.1) * 2;
    const glow = ctx.createRadialGradient(sx, sy + bob, 2, sx, sy + bob, 10);
    glow.addColorStop(0, 'rgba(255,220,80,0.4)');
    glow.addColorStop(1, 'rgba(255,220,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 10, sy + bob - 10, 20, 20);
    ctx.fillStyle = '#ffd040';
    ctx.beginPath(); ctx.arc(sx, sy + bob, 4, 0, PI2); ctx.fill();
    ctx.strokeStyle = '#cc9900';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(sx, sy + bob, 4, 0, PI2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,220,0.5)';
    ctx.beginPath(); ctx.arc(sx - 1, sy + bob - 1, 1.5, 0, PI2); ctx.fill();
  }
}

function renderProjectiles() {
  for (const p of G.projectiles) {
    const sx = p.x - G.camera.x, sy = p.y - G.camera.y;
    // Glow
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 14);
    g.addColorStop(0, `${p.color}88`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(sx - 14, sy - 14, 28, 28);
    // Core
    ctx.beginPath(); ctx.arc(sx, sy, 5, 0, PI2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.arc(sx, sy, 6, 0, PI2);
    ctx.strokeStyle = p.color; ctx.lineWidth = 2; ctx.stroke();
    // Trail dots
    for (let i = 1; i <= 3; i++) {
      const tx = sx - p.vx * 0.01 * i, ty = sy - p.vy * 0.01 * i;
      ctx.globalAlpha = 0.5 - i * 0.15;
      ctx.beginPath(); ctx.arc(tx, ty, 3 - i * 0.5, 0, PI2);
      ctx.fillStyle = p.color; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// ============================================================
// PARTICLE RENDERING (upgraded)
// ============================================================
function renderParticles() {
  for (const p of G.particles) {
    const alpha = p.life / p.maxLife;
    const sx = p.x - G.camera.x, sy = p.y - G.camera.y;
    ctx.globalAlpha = alpha;
    // Glow
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, p.size * 2);
    g.addColorStop(0, p.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - p.size * 2, sy - p.size * 2, p.size * 4, p.size * 4);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(sx, sy, p.size * 0.6, 0, PI2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ============================================================
// HUD
// ============================================================
// ============================================================
// ENHANCED UI RENDERING — AAA RPG INTERFACE
// ============================================================

// Persistent HUD state for animations
let _hudLastCoins = 0;
let _hudCoinSparkle = 0;
let _hudAreaNameTimer = 0;
let _hudLastAreaId = null;
let _hudDamagePreview = 0;
let _hudDamagePreviewTimer = 0;

function drawPanel(x, y, w, h, borderColor, bgColor) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(x + 2, y + 2, w, h);
  ctx.fillStyle = bgColor || 'rgba(10,8,5,0.88)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = borderColor || '#8a7a5a';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath(); ctx.moveTo(x + 3, y + 3); ctx.lineTo(x + w - 3, y + 3); ctx.stroke();
}

function drawOrnateFrame(x, y, w, h, theme) {
  // Multi-layer frame with vine/root decoration
  // Outer shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(x + 3, y + 3, w, h);
  // Main background
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, 'rgba(30,22,14,0.96)');
  bg.addColorStop(0.3, 'rgba(22,16,10,0.98)');
  bg.addColorStop(0.7, 'rgba(18,12,8,0.98)');
  bg.addColorStop(1, 'rgba(25,18,12,0.96)');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  // Parchment texture lines
  ctx.strokeStyle = 'rgba(100,80,50,0.04)';
  ctx.lineWidth = 1;
  for (let yy = y + 10; yy < y + h - 8; yy += 5) {
    ctx.beginPath();
    ctx.moveTo(x + 8, yy + Math.sin(yy * 0.2) * 1);
    ctx.lineTo(x + w - 8, yy + Math.sin(yy * 0.2 + 1) * 1);
    ctx.stroke();
  }
  // Triple border: outer dark, mid gold, inner glow
  ctx.strokeStyle = '#1a0e06';
  ctx.lineWidth = 4;
  ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
  ctx.strokeStyle = '#5a4020';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.strokeStyle = '#a89060';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(200,180,120,0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  // Top edge glow
  const topGlow = ctx.createLinearGradient(x, y, x, y + 10);
  topGlow.addColorStop(0, 'rgba(255,240,200,0.06)');
  topGlow.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(x + 6, y + 6, w - 12, 10);
  // Corner ornaments (larger, decorative knots)
  const corners = [[x + 5, y + 5], [x + w - 5, y + 5], [x + 5, y + h - 5], [x + w - 5, y + h - 5]];
  for (const [cx2, cy2] of corners) {
    // Outer ring
    ctx.strokeStyle = '#8a7040';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx2, cy2, 5, 0, PI2); ctx.stroke();
    // Inner fill
    const og = ctx.createRadialGradient(cx2 - 1, cy2 - 1, 0, cx2, cy2, 4);
    og.addColorStop(0, '#c8a860');
    og.addColorStop(1, '#6a5020');
    ctx.fillStyle = og;
    ctx.beginPath(); ctx.arc(cx2, cy2, 3.5, 0, PI2); ctx.fill();
    // Specular
    ctx.fillStyle = 'rgba(255,240,180,0.5)';
    ctx.beginPath(); ctx.arc(cx2 - 1, cy2 - 1, 1.2, 0, PI2); ctx.fill();
  }
  // Vine decorations along top and bottom edges
  const themeAccent = theme === 'mushroom' ? [120, 50, 100] :
                      theme === 'crystal' ? [60, 140, 180] :
                      theme === 'underwater' ? [40, 100, 140] :
                      theme === 'shadow' ? [80, 60, 100] : [50, 90, 40];
  ctx.strokeStyle = `rgba(${themeAccent[0]},${themeAccent[1]},${themeAccent[2]},0.25)`;
  ctx.lineWidth = 1.5;
  // Top vine
  ctx.beginPath();
  ctx.moveTo(x + 20, y + 3);
  for (let vx = x + 20; vx < x + w - 20; vx += 12) {
    const vy = y + 3 + Math.sin(vx * 0.08 + G.time * 0.5) * 2;
    ctx.lineTo(vx, vy);
  }
  ctx.stroke();
  // Small leaves on vine
  ctx.fillStyle = `rgba(${themeAccent[0]},${themeAccent[1]},${themeAccent[2]},0.2)`;
  for (let lx = x + 30; lx < x + w - 30; lx += 24) {
    const ly = y + 3 + Math.sin(lx * 0.08 + G.time * 0.5) * 2;
    ctx.beginPath();
    ctx.ellipse(lx, ly, 3, 1.5, Math.sin(lx * 0.1) * 0.5, 0, PI2);
    ctx.fill();
  }
}

function drawGemIcon(x, y, r, color, t) {
  // 3D faceted gem icon with animated glow
  const shimmer = Math.sin(t * 3 + x * 0.1) * 0.15 + 0.85;
  // Glow behind
  const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 2.5);
  glow.addColorStop(0, `${color}44`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r * 2.5, y - r * 2.5, r * 5, r * 5);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 1, y + r * 0.6, r * 0.7, r * 0.25, 0, 0, PI2); ctx.fill();
  // Main gem gradient
  const ig = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  ig.addColorStop(0, '#fff');
  ig.addColorStop(0.2, lightenColor(color, 40));
  ig.addColorStop(0.5, color);
  ig.addColorStop(1, lightenColor(color, -40));
  ctx.fillStyle = ig;
  // Diamond shape
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.85, y - r * 0.1);
  ctx.lineTo(x + r * 0.5, y + r);
  ctx.lineTo(x - r * 0.5, y + r);
  ctx.lineTo(x - r * 0.85, y - r * 0.1);
  ctx.closePath();
  ctx.fill();
  // Facet lines
  ctx.strokeStyle = `rgba(255,255,255,${0.15 * shimmer})`;
  ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x - r * 0.5, y + r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.5, y + r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r * 0.85, y - r * 0.1); ctx.lineTo(x + r * 0.85, y - r * 0.1); ctx.stroke();
  // Top specular
  ctx.fillStyle = `rgba(255,255,255,${0.5 * shimmer})`;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.3, y - r * 0.6);
  ctx.lineTo(x + r * 0.1, y - r * 0.6);
  ctx.lineTo(x, y - r * 0.2);
  ctx.closePath();
  ctx.fill();
  // Border
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.85, y - r * 0.1);
  ctx.lineTo(x + r * 0.5, y + r);
  ctx.lineTo(x - r * 0.5, y + r);
  ctx.lineTo(x - r * 0.85, y - r * 0.1);
  ctx.closePath();
  ctx.stroke();
}

function renderHUD() {
  if (!G.player) return;
  const t = G.time;

  // Track coin changes for sparkle effect
  if (G.coins !== _hudLastCoins) {
    _hudCoinSparkle = 1.0;
    _hudLastCoins = G.coins;
  }
  if (_hudCoinSparkle > 0) _hudCoinSparkle -= 0.02;

  // Track area changes for name display
  if (G.areaId !== _hudLastAreaId) {
    _hudAreaNameTimer = 3.0;
    _hudLastAreaId = G.areaId;
  }
  if (_hudAreaNameTimer > 0) _hudAreaNameTimer -= 0.016;

  // Top bar gradient — wider, more dramatic
  const topBar = ctx.createLinearGradient(0, 0, 0, 60);
  topBar.addColorStop(0, 'rgba(0,0,0,0.6)');
  topBar.addColorStop(0.7, 'rgba(0,0,0,0.2)');
  topBar.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, canvas.width, 60);

  // ===== HEALTH BAR (ornate vine frame) =====
  const hpX = 14, hpY = 10, hpW = 210, hpH = 30;
  const hpPct = G.player.hp / G.player.maxHp;
  const lowHp = hpPct < 0.3;
  const hpPulse = lowHp ? 0.6 + Math.sin(t * 8) * 0.4 : 1;
  const hpShake = lowHp ? Math.sin(t * 20) * 1.5 : 0;

  ctx.save();
  ctx.translate(hpShake, lowHp ? Math.cos(t * 24) * 0.5 : 0);

  // HP bar frame background
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(hpX + 2, hpY + 2, hpW, hpH);
  const frameBg = ctx.createLinearGradient(hpX, hpY, hpX, hpY + hpH);
  frameBg.addColorStop(0, 'rgba(40,15,15,0.92)');
  frameBg.addColorStop(0.5, 'rgba(25,8,8,0.95)');
  frameBg.addColorStop(1, 'rgba(35,12,12,0.92)');
  ctx.fillStyle = frameBg;
  ctx.fillRect(hpX, hpY, hpW, hpH);

  // Ornate vine frame border
  ctx.strokeStyle = '#3a1a0a';
  ctx.lineWidth = 3;
  ctx.strokeRect(hpX - 1, hpY - 1, hpW + 2, hpH + 2);
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(hpX + 1, hpY + 1, hpW - 2, hpH - 2);
  ctx.strokeStyle = '#c8a060';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(hpX + 3, hpY + 3, hpW - 6, hpH - 6);

  // Vine decoration along top of HP bar
  ctx.strokeStyle = 'rgba(60,100,30,0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(hpX, hpY - 1);
  for (let vx = hpX; vx < hpX + hpW; vx += 8) {
    ctx.lineTo(vx, hpY - 1 + Math.sin(vx * 0.15 + t * 0.5) * 1.5);
  }
  ctx.stroke();

  // Heart icon
  const heartX = hpX + 12, heartY = hpY + hpH / 2;
  const heartPulse = 1 + Math.sin(t * (lowHp ? 8 : 2)) * (lowHp ? 0.15 : 0.05);
  ctx.save();
  ctx.translate(heartX, heartY);
  ctx.scale(heartPulse, heartPulse);
  // Heart shape
  ctx.fillStyle = lowHp ? `rgba(220,40,40,${hpPulse})` : '#cc3344';
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.bezierCurveTo(-5, -3, -9, -3, -9, 0);
  ctx.bezierCurveTo(-9, 3, -5, 6, 0, 9);
  ctx.bezierCurveTo(5, 6, 9, 3, 9, 0);
  ctx.bezierCurveTo(9, -3, 5, -3, 0, 2);
  ctx.fill();
  // Heart glow
  if (lowHp) {
    const hg = ctx.createRadialGradient(0, 2, 2, 0, 2, 14);
    hg.addColorStop(0, `rgba(255,50,50,${hpPulse * 0.3})`);
    hg.addColorStop(1, 'rgba(255,50,50,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(-14, -12, 28, 28);
  }
  // Heart specular
  ctx.fillStyle = 'rgba(255,180,180,0.4)';
  ctx.beginPath(); ctx.ellipse(-3, -1, 2.5, 1.5, -0.3, 0, PI2); ctx.fill();
  ctx.restore();

  // HP fill bar
  const barX = hpX + 24, barY = hpY + 5, barW = hpW - 32, barH = hpH - 10;
  const hpFillW = barW * hpPct;
  if (hpFillW > 0) {
    const hpGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
    if (hpPct > 0.6) {
      hpGrad.addColorStop(0, '#5acc5a');
      hpGrad.addColorStop(0.4, '#3aaa3a');
      hpGrad.addColorStop(1, '#2a8a2a');
    } else if (hpPct > 0.3) {
      hpGrad.addColorStop(0, '#ddcc40');
      hpGrad.addColorStop(0.4, '#ccaa30');
      hpGrad.addColorStop(1, '#aa8820');
    } else {
      hpGrad.addColorStop(0, `rgba(240,60,60,${hpPulse})`);
      hpGrad.addColorStop(0.4, `rgba(200,40,40,${hpPulse})`);
      hpGrad.addColorStop(1, `rgba(160,30,30,${hpPulse})`);
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(barX, barY, hpFillW, barH);

    // Animated shine sweep
    const shinePos = ((t * 60) % (barW + 40)) - 20;
    if (shinePos >= 0 && shinePos < hpFillW) {
      const shine = ctx.createLinearGradient(barX + shinePos - 10, 0, barX + shinePos + 10, 0);
      shine.addColorStop(0, 'rgba(255,255,255,0)');
      shine.addColorStop(0.5, 'rgba(255,255,255,0.2)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.fillRect(barX, barY, hpFillW, barH);
    }

    // Top specular band
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(barX, barY, hpFillW, barH * 0.35);
    // Bottom shadow
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(barX, barY + barH * 0.75, hpFillW, barH * 0.25);
  }

  // HP text with shadow
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText(`${Math.ceil(G.player.hp)}/${G.player.maxHp}`, barX + barW / 2 + 1, barY + barH - 3 + 1);
  ctx.fillStyle = '#fff';
  ctx.fillText(`${Math.ceil(G.player.hp)}/${G.player.maxHp}`, barX + barW / 2, barY + barH - 3);

  // Gold accent dots at bar ends
  ctx.fillStyle = '#c8a060';
  ctx.beginPath(); ctx.arc(hpX + 3, hpY + 3, 1.5, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(hpX + hpW - 3, hpY + 3, 1.5, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(hpX + 3, hpY + hpH - 3, 1.5, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(hpX + hpW - 3, hpY + hpH - 3, 1.5, 0, PI2); ctx.fill();

  ctx.restore(); // end HP shake transform

  // ===== ORB DISPLAY (ornate circular frame) =====
  const orbColors = ['#d4aa40', '#7a9a5a', '#3a8aba', '#8a3a8a', '#4ac8e8', '#6a4a8a'];
  const orbIds = ['treetop_village', 'hill_village', 'underwater_village', 'mushroom_village', 'crystal_village', 'shadow_village'];
  const orbFrameX = 14, orbFrameY = 46, orbFrameW = 155, orbFrameH = 28;
  // Frame
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(orbFrameX + 2, orbFrameY + 2, orbFrameW, orbFrameH);
  ctx.fillStyle = 'rgba(10,8,5,0.88)';
  ctx.fillRect(orbFrameX, orbFrameY, orbFrameW, orbFrameH);
  ctx.strokeStyle = '#5a5a3a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(orbFrameX + 1, orbFrameY + 1, orbFrameW - 2, orbFrameH - 2);
  // Rune marks
  ctx.strokeStyle = 'rgba(120,100,60,0.12)';
  ctx.lineWidth = 0.5;
  for (let rx = orbFrameX + 10; rx < orbFrameX + orbFrameW - 10; rx += 7) {
    const ry = orbFrameY + orbFrameH / 2;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 3);
    ctx.lineTo(rx + 2, ry);
    ctx.lineTo(rx, ry + 3);
    ctx.stroke();
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a7a5a';
  ctx.font = 'bold 9px monospace';
  ctx.fillText('ORBS', orbFrameX + 8, orbFrameY + 18);

  for (let i = 0; i < 6; i++) {
    const ox = orbFrameX + 52 + i * 16, oy = orbFrameY + 14;
    const hasOrb = G.orbs.includes(orbIds[i]);
    // Slot ring
    ctx.strokeStyle = hasOrb ? `${orbColors[i]}88` : '#2a2a2a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ox, oy, 7, 0, PI2); ctx.stroke();
    // Slot fill
    ctx.beginPath(); ctx.arc(ox, oy, 5.5, 0, PI2);
    if (hasOrb) {
      const orbGrad = ctx.createRadialGradient(ox - 1, oy - 1, 0, ox, oy, 5.5);
      orbGrad.addColorStop(0, '#fff');
      orbGrad.addColorStop(0.3, lightenColor(orbColors[i], 30));
      orbGrad.addColorStop(0.7, orbColors[i]);
      orbGrad.addColorStop(1, lightenColor(orbColors[i], -30));
      ctx.fillStyle = orbGrad;
      ctx.fill();
      // Glow
      const glow = ctx.createRadialGradient(ox, oy, 2, ox, oy, 14);
      glow.addColorStop(0, `${orbColors[i]}33`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(ox - 14, oy - 14, 28, 28);
      // Orbiting sparkle
      const sparkAngle = t * 2 + i * 1.05;
      const sparkR = 8;
      const spx = ox + Math.cos(sparkAngle) * sparkR;
      const spy = oy + Math.sin(sparkAngle) * sparkR;
      ctx.fillStyle = `rgba(255,255,200,${0.4 + Math.sin(t * 6 + i) * 0.3})`;
      ctx.beginPath(); ctx.arc(spx, spy, 1, 0, PI2); ctx.fill();
      // Specular highlight
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(ox - 1.5, oy - 2, 1.5, 0, PI2); ctx.fill();
    } else {
      ctx.fillStyle = '#111';
      ctx.fill();
      // Faint inner glow
      ctx.fillStyle = 'rgba(60,50,40,0.15)';
      ctx.beginPath(); ctx.arc(ox, oy, 3, 0, PI2); ctx.fill();
    }
  }

  // ===== COIN DISPLAY (3D spinning coin) =====
  const coinText = `${G.coins}`;
  ctx.font = 'bold 13px monospace';
  const coinTW = ctx.measureText(coinText).width + 52;
  const coinPanelX = canvas.width - coinTW - 14, coinPanelY = 10;
  // Panel
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(coinPanelX + 2, coinPanelY + 2, coinTW, 30);
  ctx.fillStyle = 'rgba(15,12,5,0.9)';
  ctx.fillRect(coinPanelX, coinPanelY, coinTW, 30);
  ctx.strokeStyle = '#6a5a2a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(coinPanelX + 1, coinPanelY + 1, coinTW - 2, 28);
  ctx.strokeStyle = 'rgba(200,180,100,0.1)';
  ctx.strokeRect(coinPanelX + 3, coinPanelY + 3, coinTW - 6, 24);

  // 3D spinning coin
  const coinX = coinPanelX + 16, coinY = coinPanelY + 15;
  const coinScale = Math.cos(t * 3);
  const coinAbsScale = Math.abs(coinScale);
  ctx.save();
  ctx.translate(coinX, coinY);
  // Coin shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(1, 8, 6 * coinAbsScale, 1.5, 0, 0, PI2); ctx.fill();
  // Coin edge (3D thickness)
  if (coinAbsScale > 0.1) {
    ctx.fillStyle = '#aa7710';
    ctx.fillRect(-1, -7, 2 * coinAbsScale, 14);
  }
  // Coin face
  ctx.scale(coinAbsScale, 1);
  const coinFaceGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
  coinFaceGrad.addColorStop(0, '#ffe880');
  coinFaceGrad.addColorStop(0.4, '#ddcc40');
  coinFaceGrad.addColorStop(0.8, '#cc9920');
  coinFaceGrad.addColorStop(1, '#aa7710');
  ctx.fillStyle = coinFaceGrad;
  ctx.beginPath(); ctx.arc(0, 0, 8, 0, PI2); ctx.fill();
  // Inner ring
  ctx.strokeStyle = 'rgba(180,140,40,0.5)';
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, PI2); ctx.stroke();
  // $ symbol
  ctx.fillStyle = '#aa8010';
  ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
  ctx.fillText('$', 0, 4);
  // Specular
  ctx.fillStyle = 'rgba(255,255,220,0.45)';
  ctx.beginPath(); ctx.arc(-2, -3, 3, 0, PI2); ctx.fill();
  ctx.restore();

  // Coin sparkle effect when count changes
  if (_hudCoinSparkle > 0) {
    for (let sp = 0; sp < 5; sp++) {
      const spAngle = sp * 1.26 + t * 4;
      const spR = (1 - _hudCoinSparkle) * 20;
      const spx2 = coinX + Math.cos(spAngle) * spR;
      const spy2 = coinY + Math.sin(spAngle) * spR;
      ctx.fillStyle = `rgba(255,230,100,${_hudCoinSparkle})`;
      ctx.beginPath(); ctx.arc(spx2, spy2, 1.5 * _hudCoinSparkle, 0, PI2); ctx.fill();
    }
  }

  // Gold metallic text
  ctx.textAlign = 'right';
  ctx.font = 'bold 13px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText(coinText, coinPanelX + coinTW - 10 + 1, coinPanelY + 21 + 1);
  const goldGrad = ctx.createLinearGradient(0, coinPanelY + 8, 0, coinPanelY + 24);
  goldGrad.addColorStop(0, '#ffe880');
  goldGrad.addColorStop(0.5, '#ffdd44');
  goldGrad.addColorStop(1, '#ccaa20');
  ctx.fillStyle = goldGrad;
  ctx.fillText(coinText, coinPanelX + coinTW - 10, coinPanelY + 21);

  // ===== CHARGE BAR =====
  if (G.player.charging && hasChargedAttack()) {
    const chargePct = Math.min(1, G.player.chargeTimer / 0.6);
    const chX = 14, chY = 80, chW = 120, chH = 12;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(chX + 1, chY + 1, chW, chH);
    ctx.fillStyle = 'rgba(15,12,5,0.85)';
    ctx.fillRect(chX, chY, chW, chH);
    ctx.strokeStyle = chargePct >= 1 ? '#ccaa30' : '#554422';
    ctx.lineWidth = 1;
    ctx.strokeRect(chX, chY, chW, chH);
    // Fill
    const chGrad = ctx.createLinearGradient(chX + 2, chY, chX + 2, chY + chH);
    if (chargePct >= 1) {
      chGrad.addColorStop(0, '#ffee55');
      chGrad.addColorStop(0.5, '#ffdd33');
      chGrad.addColorStop(1, '#ddaa20');
    } else {
      chGrad.addColorStop(0, '#aa8833');
      chGrad.addColorStop(1, '#775520');
    }
    ctx.fillStyle = chGrad;
    ctx.fillRect(chX + 2, chY + 2, (chW - 4) * chargePct, chH - 4);
    if (chargePct >= 1) {
      // Glow when full
      const chGlow = ctx.createLinearGradient(chX, chY - 4, chX, chY + chH + 4);
      chGlow.addColorStop(0, 'rgba(255,238,85,0)');
      chGlow.addColorStop(0.5, `rgba(255,238,85,${0.1 + Math.sin(t * 6) * 0.1})`);
      chGlow.addColorStop(1, 'rgba(255,238,85,0)');
      ctx.fillStyle = chGlow;
      ctx.fillRect(chX - 2, chY - 4, chW + 4, chH + 8);
      // "READY" text
      ctx.fillStyle = `rgba(255,238,85,${0.6 + Math.sin(t * 4) * 0.4})`;
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('READY', chX + chW / 2, chY + chH - 1);
    }
  }

  // ===== AREA NAME (centered, fading in/out) =====
  if (G.area) {
    // Persistent small area name
    ctx.font = 'bold 12px monospace';
    const nameW = ctx.measureText(G.area.name).width + 32;
    const nameX = canvas.width / 2 - nameW / 2, nameY = 8;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(nameX + 1, nameY + 1, nameW, 24);
    ctx.fillStyle = 'rgba(10,10,8,0.85)';
    ctx.fillRect(nameX, nameY, nameW, 24);
    ctx.strokeStyle = '#6a6a5a';
    ctx.lineWidth = 1;
    ctx.strokeRect(nameX + 1, nameY + 1, nameW - 2, 22);
    // Accent dots
    ctx.fillStyle = '#8a7a5a';
    ctx.beginPath(); ctx.arc(nameX + 6, nameY + 12, 1.5, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(nameX + nameW - 6, nameY + 12, 1.5, 0, PI2); ctx.fill();
    ctx.fillStyle = '#ddd';
    ctx.textAlign = 'center';
    ctx.fillText(G.area.name, canvas.width / 2, nameY + 17);

    // Large fade-in area name on transition
    if (_hudAreaNameTimer > 0) {
      const fadeAlpha = _hudAreaNameTimer > 2.5 ? (_hudAreaNameTimer - 2.5) * 2 :
                        _hudAreaNameTimer < 0.5 ? _hudAreaNameTimer * 2 : 1;
      ctx.globalAlpha = fadeAlpha * 0.9;
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'center';
      const bigNameY = canvas.height * 0.25;
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(G.area.name, canvas.width / 2 + 2, bigNameY + 2);
      // Gold text
      const bigGrad = ctx.createLinearGradient(0, bigNameY - 20, 0, bigNameY + 5);
      bigGrad.addColorStop(0, '#ffe880');
      bigGrad.addColorStop(0.5, '#ddcc40');
      bigGrad.addColorStop(1, '#aa8820');
      ctx.fillStyle = bigGrad;
      ctx.fillText(G.area.name, canvas.width / 2, bigNameY);
      // Decorative line under name
      const lineW = ctx.measureText(G.area.name).width + 20;
      ctx.strokeStyle = `rgba(200,180,100,${fadeAlpha * 0.5})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2 - lineW / 2, bigNameY + 10);
      ctx.lineTo(canvas.width / 2 + lineW / 2, bigNameY + 10);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ===== QUEST OBJECTIVE =====
  ctx.textAlign = 'left';
  const objectives = {
    explore: 'Explore the forest. Talk to everyone.',
    find_eishka: 'Find the ancient spider Eishka underground.',
    collect_orbs: `Collect the Orbs of Power (${G.orbs.length}/6)`,
    return_eishka: 'Return to Eishka in the Underground Grove.',
    enter_tree: 'Go to the Great Tree (north of crossroads).',
    climb_tree: 'Climb the Great Tree and defeat the darkness!',
    final_boss: 'Defeat The Hollow King!',
    victory: 'You saved the world!',
  };
  if (objectives[G.questState]) {
    const questText = objectives[G.questState];
    ctx.font = '11px monospace';
    const questW = ctx.measureText(questText).width + 40;
    const qx = 10, qy = canvas.height - 40;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(qx + 1, qy + 1, questW, 28);
    ctx.fillStyle = 'rgba(10,8,4,0.88)';
    ctx.fillRect(qx, qy, questW, 28);
    ctx.strokeStyle = '#8a7a4a';
    ctx.lineWidth = 1;
    ctx.strokeRect(qx + 1, qy + 1, questW - 2, 26);
    // Quest star icon
    const starX = qx + 12, starY = qy + 14;
    const starPulse = 0.6 + Math.sin(t * 3) * 0.4;
    ctx.fillStyle = `rgba(255,220,80,${starPulse})`;
    ctx.beginPath();
    for (let si = 0; si < 5; si++) {
      const a = si * PI2 / 5 - Math.PI / 2;
      const r2 = si === 0 ? 5 : 5;
      ctx.lineTo(starX + Math.cos(a) * r2, starY + Math.sin(a) * r2);
      const a2 = a + PI2 / 10;
      ctx.lineTo(starX + Math.cos(a2) * 2.5, starY + Math.sin(a2) * 2.5);
    }
    ctx.closePath(); ctx.fill();
    // Quest text
    ctx.fillStyle = '#ffdd88';
    ctx.fillText(questText, qx + 24, qy + 18);
  }

  // ===== CONTROLS HINT =====
  ctx.font = '9px monospace';
  const ctrlText = 'Arrows:Move  S:Attack  E:Talk  Q:Map  R:Items';
  const ctrlW = ctx.measureText(ctrlText).width + 16;
  ctx.fillStyle = 'rgba(5,5,5,0.5)';
  ctx.fillRect(canvas.width - ctrlW - 10, canvas.height - 28, ctrlW, 18);
  ctx.fillStyle = '#555';
  ctx.textAlign = 'right';
  ctx.fillText(ctrlText, canvas.width - 14, canvas.height - 15);

  // ===== MINI-MAP (top right corner) =====
  if (G.area && G.area.w > 10) {
    const mmW = 90, mmH = 70;
    const mmX = canvas.width - mmW - 14, mmY = 46;
    const mmScaleX = mmW / (G.area.w * TILE);
    const mmScaleY = mmH / (G.area.h * TILE);
    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(mmX + 1, mmY + 1, mmW, mmH);
    ctx.fillStyle = 'rgba(10,10,15,0.75)';
    ctx.fillRect(mmX, mmY, mmW, mmH);
    // Draw tiles as tiny pixels
    const th = THEMES[G.area.theme] || THEMES.forest;
    const tilePixW = Math.max(1, Math.floor(mmW / G.area.w));
    const tilePixH = Math.max(1, Math.floor(mmH / G.area.h));
    for (let my2 = 0; my2 < G.area.h; my2 += Math.max(1, Math.floor(G.area.h / mmH))) {
      for (let mx2 = 0; mx2 < G.area.w; mx2 += Math.max(1, Math.floor(G.area.w / mmW))) {
        const tile = G.area.tiles[my2]?.[mx2];
        if (tile === undefined) continue;
        const px2 = mmX + (mx2 / G.area.w) * mmW;
        const py2 = mmY + (my2 / G.area.h) * mmH;
        if (tile === 1) ctx.fillStyle = 'rgba(80,70,50,0.6)';
        else if (tile === 2) ctx.fillStyle = 'rgba(30,60,100,0.6)';
        else if (tile === 3) ctx.fillStyle = 'rgba(90,80,50,0.5)';
        else if (tile === 4) ctx.fillStyle = 'rgba(140,100,40,0.7)';
        else ctx.fillStyle = 'rgba(40,60,30,0.4)';
        ctx.fillRect(px2, py2, Math.max(1, tilePixW), Math.max(1, tilePixH));
      }
    }
    // Player dot
    const plrMX = mmX + (G.player.x / (G.area.w * TILE)) * mmW;
    const plrMY = mmY + (G.player.y / (G.area.h * TILE)) * mmH;
    const plrPulse = 2 + Math.sin(t * 4) * 0.5;
    ctx.fillStyle = `rgba(255,220,80,${0.3 + Math.sin(t * 3) * 0.2})`;
    ctx.beginPath(); ctx.arc(plrMX, plrMY, plrPulse + 2, 0, PI2); ctx.fill();
    ctx.fillStyle = '#ffe040';
    ctx.beginPath(); ctx.arc(plrMX, plrMY, 2, 0, PI2); ctx.fill();
    // Enemy dots
    for (const e of G.enemies) {
      const eMX = mmX + (e.x / (G.area.w * TILE)) * mmW;
      const eMY = mmY + (e.y / (G.area.h * TILE)) * mmH;
      ctx.fillStyle = `rgba(220,60,60,${0.3 + Math.sin(t * 2 + e.x * 0.01) * 0.2})`;
      ctx.fillRect(eMX - 0.5, eMY - 0.5, 1.5, 1.5);
    }
    // Border
    ctx.strokeStyle = '#5a5a4a';
    ctx.lineWidth = 1;
    ctx.strokeRect(mmX, mmY, mmW, mmH);
  }

  // ===== BOSS HP BAR (cinematic) =====
  if (G.boss) {
    const bw = Math.min(380, canvas.width * 0.5);
    const bx = canvas.width / 2 - bw / 2;
    const bossBarY = 48;
    const bossBarH = 22;
    const bossHpPct = G.boss.hp / G.boss.maxHp;
    const bossLow = bossHpPct < 0.25;

    // Boss name with shadow
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(G.boss.name, canvas.width / 2 + 1, bossBarY - 5 + 1);
    ctx.fillStyle = bossLow ? `rgba(255,80,80,${0.7 + Math.sin(t * 6) * 0.3})` : '#eee';
    ctx.fillText(G.boss.name, canvas.width / 2, bossBarY - 5);

    // Iron frame with spikes
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx + 2, bossBarY + 2, bw, bossBarH);
    // Dark iron background
    const ironBg = ctx.createLinearGradient(bx, bossBarY, bx, bossBarY + bossBarH);
    ironBg.addColorStop(0, '#2a1515');
    ironBg.addColorStop(0.5, '#1a0a0a');
    ironBg.addColorStop(1, '#2a1515');
    ctx.fillStyle = ironBg;
    ctx.fillRect(bx, bossBarY, bw, bossBarH);
    // Spike decorations
    for (let sp = 0; sp < 2; sp++) {
      const spX = sp === 0 ? bx - 4 : bx + bw + 4;
      ctx.fillStyle = '#4a3030';
      ctx.beginPath();
      ctx.moveTo(spX, bossBarY + bossBarH / 2 - 6);
      ctx.lineTo(spX + (sp === 0 ? -6 : 6), bossBarY + bossBarH / 2);
      ctx.lineTo(spX, bossBarY + bossBarH / 2 + 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6a4040';
      ctx.beginPath(); ctx.arc(spX, bossBarY + bossBarH / 2, 3, 0, PI2); ctx.fill();
    }
    // Frame border
    ctx.strokeStyle = '#5a3030';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, bossBarY, bw, bossBarH);
    ctx.strokeStyle = '#8a5050';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 2, bossBarY + 2, bw - 4, bossBarH - 4);

    // HP fill
    const bossFillW = (bw - 6) * bossHpPct;
    if (bossFillW > 0) {
      const bossGrad = ctx.createLinearGradient(bx + 3, bossBarY + 3, bx + 3, bossBarY + bossBarH - 3);
      if (bossLow) {
        const enrage = 0.6 + Math.sin(t * 8) * 0.4;
        bossGrad.addColorStop(0, `rgba(255,60,60,${enrage})`);
        bossGrad.addColorStop(0.5, `rgba(200,30,30,${enrage})`);
        bossGrad.addColorStop(1, `rgba(160,20,20,${enrage})`);
      } else {
        bossGrad.addColorStop(0, '#dd3355');
        bossGrad.addColorStop(0.4, '#cc2244');
        bossGrad.addColorStop(1, '#aa1133');
      }
      ctx.fillStyle = bossGrad;
      ctx.fillRect(bx + 3, bossBarY + 3, bossFillW, bossBarH - 6);
      // Shimmer sweep
      const shimmerX = ((t * 80) % (bw + 40)) - 20;
      if (shimmerX > 0 && shimmerX < bossFillW) {
        const shimmer = ctx.createLinearGradient(bx + shimmerX - 10, 0, bx + shimmerX + 10, 0);
        shimmer.addColorStop(0, 'rgba(255,255,255,0)');
        shimmer.addColorStop(0.5, 'rgba(255,255,255,0.18)');
        shimmer.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = shimmer;
        ctx.fillRect(bx + 3, bossBarY + 3, bossFillW, bossBarH - 6);
      }
      // Top specular
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(bx + 3, bossBarY + 3, bossFillW, (bossBarH - 6) * 0.3);
    }
    // Phase markers at 50% and 25%
    for (const pMark of [0.5, 0.25]) {
      const pmX = bx + 3 + (bw - 6) * pMark;
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pmX, bossBarY + 3);
      ctx.lineTo(pmX, bossBarY + bossBarH - 3);
      ctx.stroke();
    }
    // HP text
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(G.boss.hp)} / ${G.boss.maxHp}`, canvas.width / 2, bossBarY + bossBarH - 5);
  }

  // ===== NOTIFICATIONS (slide-in toasts) =====
  ctx.textAlign = 'center';
  for (let i = 0; i < G.notifications.length; i++) {
    const n = G.notifications[i];
    const alpha = Math.min(1, n.timer);
    const slideIn = Math.min(1, (3 - n.timer) * 4); // slides in from right
    const slideX = (1 - slideIn) * 80;

    ctx.font = 'bold 12px monospace';
    const nw = ctx.measureText(n.text).width + 44;
    const nx = canvas.width / 2 - nw / 2 + slideX;
    const ny = (G.boss ? 80 : 42) + i * 34;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Glow behind
    const nGlow = ctx.createLinearGradient(nx, ny, nx + nw, ny);
    nGlow.addColorStop(0, 'rgba(200,180,100,0)');
    nGlow.addColorStop(0.5, 'rgba(200,180,100,0.08)');
    nGlow.addColorStop(1, 'rgba(200,180,100,0)');
    ctx.fillStyle = nGlow;
    ctx.fillRect(nx - 10, ny - 2, nw + 20, 30);
    // Panel
    ctx.fillStyle = 'rgba(10,8,4,0.88)';
    ctx.fillRect(nx, ny, nw, 26);
    ctx.strokeStyle = `rgba(200,180,100,0.5)`;
    ctx.lineWidth = 1;
    ctx.strokeRect(nx + 1, ny + 1, nw - 2, 24);
    // Star icon
    ctx.fillStyle = '#ffe880';
    ctx.font = '14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('★', nx + 6, ny + 19);
    // Text
    ctx.fillStyle = '#ffe880';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(n.text, nx + nw / 2 + 6, ny + 18);
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

// ============================================================
// DIALOGUE BOX (Parchment scroll with ornate frame)
// ============================================================
function renderDialogue() {
  if (!G.dialogueState) return;
  const d = G.dialogueState;
  const t = G.time;
  const th = G.area?.theme || 'forest';
  const bx = 24, by = canvas.height - 170, bw = canvas.width - 48, bh = 150;

  // Dim background slightly
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx + 4, by + 4, bw, bh);

  // Parchment background with texture
  const parchGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
  parchGrad.addColorStop(0, 'rgba(32,24,16,0.96)');
  parchGrad.addColorStop(0.15, 'rgba(26,18,12,0.98)');
  parchGrad.addColorStop(0.85, 'rgba(24,16,10,0.98)');
  parchGrad.addColorStop(1, 'rgba(30,22,14,0.96)');
  ctx.fillStyle = parchGrad;
  ctx.fillRect(bx, by, bw, bh);

  // Parchment stain/age spots
  ctx.fillStyle = 'rgba(60,45,25,0.06)';
  for (let i = 0; i < 15; i++) {
    const sx2 = bx + ((i * 97 + 31) % (bw - 20)) + 10;
    const sy2 = by + ((i * 71 + 53) % (bh - 20)) + 10;
    ctx.beginPath(); ctx.ellipse(sx2, sy2, 5 + (i % 4) * 2, 3 + (i % 3), i * 0.5, 0, PI2); ctx.fill();
  }
  // Horizontal texture lines (parchment rule)
  ctx.strokeStyle = 'rgba(100,80,50,0.04)';
  ctx.lineWidth = 1;
  for (let yy = by + 14; yy < by + bh - 10; yy += 5) {
    ctx.beginPath();
    ctx.moveTo(bx + 12, yy);
    ctx.lineTo(bx + bw - 12, yy);
    ctx.stroke();
  }

  // Ornate wooden frame
  drawOrnateFrame(bx, by, bw, bh, th);

  // ===== NPC PORTRAIT AREA (left side) =====
  const portX = bx + 14, portY = by + 14, portW = 50, portH = 50;
  // Portrait frame
  ctx.fillStyle = 'rgba(15,10,5,0.8)';
  ctx.fillRect(portX, portY, portW, portH);
  ctx.strokeStyle = '#8a7040';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(portX, portY, portW, portH);
  // Simple character representation (colored circle based on sprite type)
  const spriteColors = {
    eishka: '#7a3a9a', beetle: '#8a6a30', ant: '#6a3020', beetle_elder: '#5a7a3a',
    moth: '#aa88cc', firefly: '#ccdd44', caterpillar: '#6aaa40', ladybug: '#cc3333',
    dragonfly: '#30a0d0', stag_beetle: '#5a3020', honeybee: '#e8c030',
  };
  const portColor = spriteColors[d.npc?.sprite] || '#8a8a6a';
  const pg = ctx.createRadialGradient(portX + portW / 2 - 3, portY + portH / 2 - 3, 2, portX + portW / 2, portY + portH / 2, 16);
  pg.addColorStop(0, lightenColor(portColor, 40));
  pg.addColorStop(0.5, portColor);
  pg.addColorStop(1, lightenColor(portColor, -30));
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.ellipse(portX + portW / 2, portY + portH / 2, 16, 18, 0, 0, PI2);
  ctx.fill();
  // Eyes
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(portX + portW / 2 - 4, portY + portH / 2 - 4, 2.5, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(portX + portW / 2 + 4, portY + portH / 2 - 4, 2.5, 0, PI2); ctx.fill();
  ctx.fillStyle = '#111';
  ctx.beginPath(); ctx.arc(portX + portW / 2 - 4, portY + portH / 2 - 4, 1.2, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(portX + portW / 2 + 4, portY + portH / 2 - 4, 1.2, 0, PI2); ctx.fill();
  // Specular
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath(); ctx.ellipse(portX + portW / 2 - 5, portY + portH / 2 - 8, 6, 4, -0.3, 0, PI2); ctx.fill();

  // ===== FLOATING NAME PLATE =====
  ctx.font = 'bold 13px monospace';
  const nameW = ctx.measureText(d.name).width + 28;
  const npX = bx + 70, npY = by - 12;
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(npX + 1, npY + 1, nameW, 24);
  // Background
  const npGrad = ctx.createLinearGradient(npX, npY, npX, npY + 24);
  npGrad.addColorStop(0, 'rgba(50,38,20,0.95)');
  npGrad.addColorStop(1, 'rgba(35,25,14,0.95)');
  ctx.fillStyle = npGrad;
  ctx.fillRect(npX, npY, nameW, 24);
  ctx.strokeStyle = '#a89060';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(npX, npY, nameW, 24);
  // Corner dots
  ctx.fillStyle = '#c8a860';
  ctx.beginPath(); ctx.arc(npX + 4, npY + 4, 1.5, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(npX + nameW - 4, npY + 4, 1.5, 0, PI2); ctx.fill();
  // Name text
  ctx.fillStyle = '#e8d8a0';
  ctx.textAlign = 'left';
  ctx.fillText(d.name, npX + 14, npY + 17);

  // ===== DIALOGUE TEXT (typewriter with warm parchment color) =====
  ctx.fillStyle = '#d8d0c0';
  ctx.font = '13px monospace';
  const text = d.lines[d.lineIndex].substring(0, d.charIndex);
  const words = text.split(' ');
  let line = '', ly = by + 30;
  const textStartX = bx + 72;
  const maxW = bw - 90;
  for (const word of words) {
    const test = line + (line ? ' ' : '') + word;
    if (ctx.measureText(test).width > maxW) {
      ctx.fillText(line, textStartX, ly);
      line = word; ly += 18;
    } else line = test;
  }
  ctx.fillText(line, textStartX, ly);

  // Blinking cursor
  if (d.charIndex < d.lines[d.lineIndex].length) {
    const cursorX = textStartX + ctx.measureText(line).width + 2;
    const cursorAlpha = Math.sin(t * 6) > 0 ? 0.8 : 0;
    ctx.fillStyle = `rgba(200,180,140,${cursorAlpha})`;
    ctx.fillRect(cursorX, ly - 10, 7, 13);
  }

  // ===== CONTINUE / CLOSE PROMPT =====
  if (d.charIndex >= d.lines[d.lineIndex].length) {
    const isLast = d.lineIndex >= d.lines.length - 1;
    const promptText = isLast ? '[E] Close' : '[E] Continue';
    const bounce = Math.sin(t * 5) * 3;
    const promptX = bx + bw - 20;
    const promptY = by + bh - 16 + bounce;

    ctx.textAlign = 'right';
    ctx.font = 'bold 12px monospace';
    // Glow behind prompt
    ctx.fillStyle = `rgba(200,180,100,${0.1 + Math.sin(t * 3) * 0.05})`;
    const pW = ctx.measureText(promptText).width + 24;
    ctx.fillRect(promptX - pW, promptY - 14, pW + 4, 20);

    ctx.fillStyle = '#a89060';
    ctx.fillText(promptText, promptX, promptY);

    if (!isLast) {
      // Animated arrow with glow trail
      const arrowX = promptX + 6;
      for (let tr = 0; tr < 3; tr++) {
        ctx.fillStyle = `rgba(168,144,96,${0.1 * (3 - tr)})`;
        ctx.beginPath();
        ctx.moveTo(arrowX + tr * 2, promptY - 8);
        ctx.lineTo(arrowX + 6 + tr * 2, promptY - 4);
        ctx.lineTo(arrowX + tr * 2, promptY);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#c8a860';
      ctx.beginPath();
      ctx.moveTo(arrowX, promptY - 8);
      ctx.lineTo(arrowX + 6, promptY - 4);
      ctx.lineTo(arrowX, promptY);
      ctx.closePath(); ctx.fill();
    }
  }

  // ===== EMOTION INDICATORS =====
  const currentText = d.lines[d.lineIndex];
  if (currentText.includes('!') && d.charIndex > currentText.indexOf('!')) {
    // Exclamation effect
    const eX = bx + bw - 50, eY = by + 16;
    ctx.fillStyle = `rgba(255,200,80,${0.3 + Math.sin(t * 5) * 0.2})`;
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('!', eX, eY);
  }
  if (currentText.includes('?') && d.charIndex > currentText.indexOf('?')) {
    const eX = bx + bw - 35, eY = by + 16;
    ctx.fillStyle = `rgba(100,180,255,${0.3 + Math.sin(t * 4) * 0.2})`;
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('?', eX, eY);
  }

  // ===== DIALOGUE PROGRESS DOTS =====
  const dotY = by + bh - 10;
  const totalLines = d.lines.length;
  for (let di = 0; di < totalLines; di++) {
    const dx2 = bx + 16 + di * 8;
    ctx.fillStyle = di <= d.lineIndex ? '#a89060' : '#3a3028';
    ctx.beginPath(); ctx.arc(dx2, dotY, 2, 0, PI2); ctx.fill();
  }
}

// ============================================================
// MAP OVERLAY (Full parchment world map)
// ============================================================
function renderMap() {
  const t = G.time;
  // Darkened backdrop
  ctx.fillStyle = 'rgba(5,5,10,0.95)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const mcx = canvas.width / 2, mcy = canvas.height / 2;
  const mapW = Math.min(canvas.width - 40, 700), mapH = Math.min(canvas.height - 40, 520);
  const mx = mcx - mapW / 2, my = mcy - mapH / 2;

  // Parchment background with radial aging
  const parchGrad = ctx.createRadialGradient(mcx, mcy, 20, mcx, mcy, mapW * 0.6);
  parchGrad.addColorStop(0, '#d8c8a0');
  parchGrad.addColorStop(0.5, '#c8b888');
  parchGrad.addColorStop(0.8, '#b8a878');
  parchGrad.addColorStop(1, '#a89060');
  ctx.fillStyle = parchGrad;
  ctx.fillRect(mx, my, mapW, mapH);

  // Parchment texture noise (more varied)
  for (let i = 0; i < 200; i++) {
    const px = mx + ((i * 97 + 31) % mapW);
    const py = my + ((i * 71 + 53) % mapH);
    ctx.fillStyle = `rgba(80,60,30,${0.02 + (i % 5) * 0.01})`;
    ctx.fillRect(px, py, 2 + (i % 4), 1 + (i % 3));
  }
  // Coffee stain ring
  ctx.strokeStyle = 'rgba(100,70,30,0.06)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(mx + mapW * 0.7, my + mapH * 0.3, 25, 0, PI2); ctx.stroke();

  // Burn/age edges (more pronounced)
  const edgeGrad = ctx.createLinearGradient(mx, my, mx, my + 15);
  edgeGrad.addColorStop(0, 'rgba(80,50,20,0.25)');
  edgeGrad.addColorStop(1, 'rgba(80,50,20,0)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(mx, my, mapW, 15);
  const edgeGrad2 = ctx.createLinearGradient(mx, my + mapH - 15, mx, my + mapH);
  edgeGrad2.addColorStop(0, 'rgba(80,50,20,0)');
  edgeGrad2.addColorStop(1, 'rgba(80,50,20,0.25)');
  ctx.fillStyle = edgeGrad2;
  ctx.fillRect(mx, my + mapH - 15, mapW, 15);
  const edgeGrad3 = ctx.createLinearGradient(mx, my, mx + 15, my);
  edgeGrad3.addColorStop(0, 'rgba(80,50,20,0.2)');
  edgeGrad3.addColorStop(1, 'rgba(80,50,20,0)');
  ctx.fillStyle = edgeGrad3;
  ctx.fillRect(mx, my, 15, mapH);
  const edgeGrad4 = ctx.createLinearGradient(mx + mapW - 15, my, mx + mapW, my);
  edgeGrad4.addColorStop(0, 'rgba(80,50,20,0)');
  edgeGrad4.addColorStop(1, 'rgba(80,50,20,0.2)');
  ctx.fillStyle = edgeGrad4;
  ctx.fillRect(mx + mapW - 15, my, 15, mapH);

  // Vine border decoration
  ctx.strokeStyle = 'rgba(50,80,30,0.2)';
  ctx.lineWidth = 2;
  // Top vine
  ctx.beginPath(); ctx.moveTo(mx + 10, my + 6);
  for (let vx = mx + 10; vx < mx + mapW - 10; vx += 15) {
    ctx.lineTo(vx, my + 6 + Math.sin(vx * 0.06) * 3);
  }
  ctx.stroke();
  // Bottom vine
  ctx.beginPath(); ctx.moveTo(mx + 10, my + mapH - 6);
  for (let vx = mx + 10; vx < mx + mapW - 10; vx += 15) {
    ctx.lineTo(vx, my + mapH - 6 + Math.sin(vx * 0.06 + 2) * 3);
  }
  ctx.stroke();
  // Small leaves on vines
  ctx.fillStyle = 'rgba(50,80,30,0.15)';
  for (let lx = mx + 25; lx < mx + mapW - 25; lx += 30) {
    ctx.beginPath(); ctx.ellipse(lx, my + 6 + Math.sin(lx * 0.06) * 3, 4, 2, Math.sin(lx * 0.1) * 0.5, 0, PI2); ctx.fill();
  }

  // Outer frame (triple)
  ctx.strokeStyle = '#3a2a14';
  ctx.lineWidth = 4;
  ctx.strokeRect(mx - 1, my - 1, mapW + 2, mapH + 2);
  ctx.strokeStyle = '#5a4a30';
  ctx.lineWidth = 2;
  ctx.strokeRect(mx + 2, my + 2, mapW - 4, mapH - 4);
  ctx.strokeStyle = '#8a7a50';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx + 5, my + 5, mapW - 10, mapH - 10);

  // Title with decorative elements
  ctx.fillStyle = '#3a2a10';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('~ World of Wildborne ~', mcx, my + 30);
  // Decorative underline with flourishes
  ctx.strokeStyle = '#5a4a30';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(mcx - 130, my + 36);
  ctx.lineTo(mcx + 130, my + 36);
  ctx.stroke();
  // Flourish ends
  ctx.beginPath(); ctx.arc(mcx - 130, my + 36, 3, 0, PI2);
  ctx.fillStyle = '#5a4a30'; ctx.fill();
  ctx.beginPath(); ctx.arc(mcx + 130, my + 36, 3, 0, PI2); ctx.fill();

  // ===== COMPASS ROSE (animated) =====
  const compX = mx + mapW - 42, compY = my + 44;
  // Compass circle
  ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(compX, compY, 18, 0, PI2); ctx.stroke();
  ctx.fillStyle = 'rgba(200,180,120,0.08)';
  ctx.beginPath(); ctx.arc(compX, compY, 17, 0, PI2); ctx.fill();
  // Cross lines
  ctx.strokeStyle = '#6a5a3a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(compX, compY - 15); ctx.lineTo(compX, compY + 15); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(compX - 15, compY); ctx.lineTo(compX + 15, compY); ctx.stroke();
  // Diagonal lines
  ctx.strokeStyle = 'rgba(100,80,50,0.4)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(compX - 10, compY - 10); ctx.lineTo(compX + 10, compY + 10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(compX + 10, compY - 10); ctx.lineTo(compX - 10, compY + 10); ctx.stroke();
  // Direction labels
  ctx.fillStyle = '#3a2a10'; ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N', compX, compY - 19);
  ctx.fillText('S', compX, compY + 24);
  ctx.fillText('W', compX - 21, compY + 3);
  ctx.fillText('E', compX + 21, compY + 3);
  // Animated needle
  const needleAngle = Math.sin(t * 0.3) * 0.05; // subtle wobble
  ctx.save(); ctx.translate(compX, compY); ctx.rotate(needleAngle);
  // North half (red)
  ctx.fillStyle = '#aa3030';
  ctx.beginPath();
  ctx.moveTo(0, -12); ctx.lineTo(-3, 0); ctx.lineTo(3, 0); ctx.closePath(); ctx.fill();
  // South half (white)
  ctx.fillStyle = '#ddd';
  ctx.beginPath();
  ctx.moveTo(0, 12); ctx.lineTo(-3, 0); ctx.lineTo(3, 0); ctx.closePath(); ctx.fill();
  // Center pin
  ctx.fillStyle = '#8a6a30';
  ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, PI2); ctx.fill();
  ctx.restore();

  // ===== SEA CREATURES in margins =====
  // Small serpent
  ctx.strokeStyle = 'rgba(60,80,50,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let sx2 = mx + 20; sx2 < mx + 80; sx2 += 4) {
    ctx.lineTo(sx2, my + mapH - 30 + Math.sin(sx2 * 0.1 + t * 0.5) * 5);
  }
  ctx.stroke();

  const cx2 = mcx, cy2 = mcy + 15;
  const locations = [
    { name: 'Starting Glade', x: cx2 - 200, y: cy2 - 20, id: 'starting_glade', icon: 'glade' },
    { name: 'Whispering Woods', x: cx2 - 90, y: cy2 - 20, id: 'whispering_woods', icon: 'tree' },
    { name: 'Deep Forest', x: cx2 - 90, y: cy2 + 45, id: 'deep_forest', icon: 'tree' },
    { name: 'Underground Grove', x: cx2 - 90, y: cy2 + 110, id: 'underground_grove', icon: 'cave' },
    { name: 'Forest Crossroads', x: cx2 + 70, y: cy2 - 20, id: 'forest_crossroads', icon: 'cross' },
    { name: 'Treetop Village', x: cx2 - 20, y: cy2 - 110, id: 'treetop_village', orb: '#d4aa40', icon: 'village' },
    { name: 'Hill Village', x: cx2 + 160, y: cy2 - 110, id: 'hill_village', orb: '#7a9a5a', icon: 'village' },
    { name: 'Underwater Village', x: cx2 + 220, y: cy2 - 20, id: 'underwater_village', orb: '#3a8aba', icon: 'village' },
    { name: 'Mushroom Hollow', x: cx2 - 20, y: cy2 + 70, id: 'mushroom_village', orb: '#8a3a8a', icon: 'village' },
    { name: 'Crystal Caverns', x: cx2 + 160, y: cy2 + 70, id: 'crystal_village', orb: '#4ac8e8', icon: 'village' },
    { name: 'Shadow Thicket', x: cx2 + 70, y: cy2 + 130, id: 'shadow_village', orb: '#6a4a8a', icon: 'village' },
    { name: 'The Great Tree', x: cx2 + 70, y: cy2 - 135, id: 'great_tree_entrance', icon: 'bigtree' },
  ];

  // Dotted road connections with varied thickness
  const connections = [
    [0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [4, 6], [4, 7], [4, 8], [4, 9], [4, 10], [4, 11],
  ];
  for (const [a, b] of connections) {
    const la = locations[a], lb = locations[b];
    const dx = lb.x - la.x, dy = lb.y - la.y;
    const dist2 = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.floor(dist2 / 5);
    for (let s = 0; s < steps; s++) {
      const tVal = s / steps;
      const dotSize = (s % 3 === 0) ? 1.5 : 1;
      ctx.fillStyle = (s % 3 === 0) ? '#6a5a3a' : '#8a7a5a';
      ctx.beginPath();
      ctx.arc(la.x + dx * tVal, la.y + dy * tVal, dotSize, 0, PI2);
      ctx.fill();
    }
  }

  // Draw location icons
  for (const loc of locations) {
    const isCurrent = G.areaId === loc.id || G.areaId?.startsWith(loc.id);
    const hasOrb = loc.orb && G.orbs.includes(loc.id);
    const bossDefeated = G.bossesDefeated.includes(loc.id + '_arena');

    // Current location pulse glow
    if (isCurrent) {
      const pulse = 0.25 + Math.sin(t * 3) * 0.15;
      const pg2 = ctx.createRadialGradient(loc.x, loc.y, 2, loc.x, loc.y, 22);
      pg2.addColorStop(0, `rgba(255,220,80,${pulse})`);
      pg2.addColorStop(0.6, `rgba(255,220,80,${pulse * 0.3})`);
      pg2.addColorStop(1, 'rgba(255,220,80,0)');
      ctx.fillStyle = pg2; ctx.fillRect(loc.x - 22, loc.y - 22, 44, 44);
      // "You Are Here" small ring
      ctx.strokeStyle = `rgba(255,220,80,${0.3 + Math.sin(t * 3) * 0.2})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 15 + Math.sin(t * 2) * 2, 0, PI2); ctx.stroke();
    }

    // Location icons (enhanced)
    const ic = loc.icon;
    if (ic === 'village') {
      // House with chimney and window
      ctx.fillStyle = isCurrent ? '#5a3a1a' : '#6a5a3a';
      ctx.fillRect(loc.x - 6, loc.y - 2, 12, 9);
      ctx.beginPath();
      ctx.moveTo(loc.x - 8, loc.y - 2);
      ctx.lineTo(loc.x, loc.y - 10);
      ctx.lineTo(loc.x + 8, loc.y - 2);
      ctx.closePath();
      ctx.fillStyle = '#8a4a2a'; ctx.fill();
      // Chimney
      ctx.fillStyle = '#5a4a3a';
      ctx.fillRect(loc.x + 3, loc.y - 12, 3, 6);
      // Smoke
      ctx.fillStyle = 'rgba(100,100,100,0.15)';
      ctx.beginPath(); ctx.arc(loc.x + 4.5 + Math.sin(t + loc.x) * 1, loc.y - 15, 2, 0, PI2); ctx.fill();
      // Door
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(loc.x - 1, loc.y + 2, 3, 5);
      // Window
      ctx.fillStyle = '#aa9a60';
      ctx.fillRect(loc.x + 2, loc.y, 2, 2);
    } else if (ic === 'bigtree') {
      ctx.fillStyle = '#4a3a1a';
      ctx.fillRect(loc.x - 3, loc.y - 2, 6, 12);
      ctx.fillStyle = '#3a6a2a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y - 7, 10, 0, PI2); ctx.fill();
      ctx.fillStyle = '#4a7a3a';
      ctx.beginPath(); ctx.arc(loc.x - 3, loc.y - 10, 6, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a8a4a';
      ctx.beginPath(); ctx.arc(loc.x + 4, loc.y - 8, 5, 0, PI2); ctx.fill();
      // Crown sparkle
      ctx.fillStyle = `rgba(255,255,200,${0.3 + Math.sin(t * 2 + 1) * 0.2})`;
      ctx.beginPath(); ctx.arc(loc.x, loc.y - 14, 1.5, 0, PI2); ctx.fill();
    } else if (ic === 'cave') {
      ctx.fillStyle = '#5a5a5a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 9, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 6, Math.PI, 0); ctx.fill();
      // Stalactite
      ctx.fillStyle = '#4a4a4a';
      ctx.beginPath(); ctx.moveTo(loc.x - 3, loc.y - 3); ctx.lineTo(loc.x - 2, loc.y + 2); ctx.lineTo(loc.x - 4, loc.y - 3); ctx.fill();
    } else if (ic === 'cross') {
      ctx.strokeStyle = '#6a5a3a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(loc.x - 7, loc.y); ctx.lineTo(loc.x + 7, loc.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(loc.x, loc.y - 7); ctx.lineTo(loc.x, loc.y + 7); ctx.stroke();
      ctx.fillStyle = '#8a7a5a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 3.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa9a6a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 1.5, 0, PI2); ctx.fill();
    } else {
      ctx.fillStyle = '#4a7a3a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y - 3, 7, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a8a4a';
      ctx.beginPath(); ctx.arc(loc.x + 2, loc.y - 5, 4, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a3a1a';
      ctx.fillRect(loc.x - 1, loc.y + 3, 2, 5);
    }

    // Orb indicator (enhanced with glow)
    if (loc.orb) {
      const orbX = loc.x + 14, orbY = loc.y - 12;
      ctx.beginPath(); ctx.arc(orbX, orbY, 5, 0, PI2);
      if (hasOrb) {
        const orbGrad = ctx.createRadialGradient(orbX - 1, orbY - 1, 0, orbX, orbY, 5);
        orbGrad.addColorStop(0, '#fff');
        orbGrad.addColorStop(0.3, lightenColor(loc.orb, 20));
        orbGrad.addColorStop(1, loc.orb);
        ctx.fillStyle = orbGrad;
      } else {
        ctx.fillStyle = 'rgba(50,50,50,0.5)';
      }
      ctx.fill();
      ctx.strokeStyle = hasOrb ? loc.orb : '#555'; ctx.lineWidth = 1; ctx.stroke();
      if (hasOrb) {
        const og2 = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 10);
        og2.addColorStop(0, `${loc.orb}44`); og2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = og2; ctx.fillRect(orbX - 10, orbY - 10, 20, 20);
        // Specular
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath(); ctx.arc(orbX - 1, orbY - 2, 1.5, 0, PI2); ctx.fill();
      }
    }

    // Label (enhanced with shadow)
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.font = isCurrent ? 'bold 10px monospace' : '9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(loc.name, loc.x + 1, loc.y + 20);
    ctx.fillStyle = isCurrent ? '#2a1a0a' : '#4a3a20';
    ctx.fillText(loc.name, loc.x, loc.y + 19);
    if (bossDefeated) {
      ctx.fillStyle = '#2a6a2a';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('✓', loc.x + ctx.measureText(loc.name).width / 2 + 6, loc.y + 19);
    }
  }

  // ===== LEGEND (bottom-left corner) =====
  const legX = mx + 12, legY = my + mapH - 60;
  ctx.fillStyle = 'rgba(200,180,120,0.2)';
  ctx.fillRect(legX, legY, 90, 50);
  ctx.strokeStyle = 'rgba(90,70,40,0.3)';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(legX, legY, 90, 50);
  ctx.fillStyle = '#5a4a30';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('LEGEND', legX + 4, legY + 10);
  // Village icon
  ctx.fillStyle = '#6a5a3a'; ctx.fillRect(legX + 6, legY + 15, 5, 4);
  ctx.fillText('Village', legX + 16, legY + 19);
  // Forest icon
  ctx.fillStyle = '#4a7a3a';
  ctx.beginPath(); ctx.arc(legX + 8, legY + 28, 3, 0, PI2); ctx.fill();
  ctx.fillText('Forest', legX + 16, legY + 30);
  // Orb icon
  ctx.fillStyle = '#d4aa40';
  ctx.beginPath(); ctx.arc(legX + 8, legY + 40, 2.5, 0, PI2); ctx.fill();
  ctx.fillText('Orb', legX + 16, legY + 42);

  // Quest objective panel at bottom
  const questObjs = {
    explore: 'Explore the forest',
    find_eishka: 'Find Eishka underground',
    collect_orbs: `Collect Orbs (${G.orbs.length}/6)`,
    return_eishka: 'Return to Eishka',
    enter_tree: 'Go to the Great Tree',
    climb_tree: 'Ascend the Great Tree',
    final_boss: 'Defeat the Hollow King',
  };
  if (questObjs[G.questState]) {
    const qpW = 340, qpH = 28;
    const qpX = mcx - qpW / 2, qpY = my + mapH - 38;
    ctx.fillStyle = 'rgba(30,22,14,0.92)';
    ctx.fillRect(qpX, qpY, qpW, qpH);
    ctx.strokeStyle = '#8a7a4a';
    ctx.lineWidth = 1;
    ctx.strokeRect(qpX, qpY, qpW, qpH);
    ctx.fillStyle = '#e8d8a0';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Quest: ${questObjs[G.questState]}`, mcx, qpY + 19);
  }

  // Close hint
  ctx.fillStyle = '#5a4a30';
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Press Q to close', mcx, my + mapH + 18);
}

// ============================================================
// SHOP (Wooden counter with shelves)
// ============================================================
function renderShop() {
  const t = G.time;
  ctx.fillStyle = 'rgba(5,5,10,0.94)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cx2 = canvas.width / 2, cy2 = canvas.height / 2;
  const panelW = 460, panelH = 380;
  const px = cx2 - panelW / 2, py = cy2 - panelH / 2;

  // Wooden panel background with rich wood grain
  const woodGrad = ctx.createLinearGradient(px, py, px, py + panelH);
  woodGrad.addColorStop(0, '#3a2a18');
  woodGrad.addColorStop(0.15, '#2e2014');
  woodGrad.addColorStop(0.5, '#2a1e12');
  woodGrad.addColorStop(0.85, '#2e2014');
  woodGrad.addColorStop(1, '#1a140c');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(px, py, panelW, panelH);

  // Wood grain (more varied)
  for (let yy = py + 6; yy < py + panelH - 6; yy += 4) {
    const grainAlpha = 0.08 + Math.sin(yy * 0.3) * 0.04;
    ctx.strokeStyle = `rgba(60,45,25,${grainAlpha})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(px + 6, yy + Math.sin(yy * 0.2) * 3);
    for (let gx = px + 6; gx < px + panelW - 6; gx += 20) {
      ctx.lineTo(gx, yy + Math.sin(yy * 0.2 + gx * 0.01) * 3);
    }
    ctx.stroke();
  }
  // Knot holes
  ctx.fillStyle = 'rgba(30,20,10,0.3)';
  ctx.beginPath(); ctx.ellipse(px + 80, py + 100, 6, 4, 0.3, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(px + panelW - 60, py + 250, 5, 3, -0.5, 0, PI2); ctx.fill();

  // Ornate frame
  drawOrnateFrame(px, py, panelW, panelH, G.area?.theme || 'forest');

  // Shelves background (top of panel)
  ctx.fillStyle = 'rgba(40,28,16,0.5)';
  ctx.fillRect(px + 10, py + 10, panelW - 20, 30);
  // Shelf bottles/items decorative
  for (let bi = 0; bi < 7; bi++) {
    const bx2 = px + 20 + bi * 60;
    const by2 = py + 18;
    const bCol = ['#4a8a4a', '#8a4a4a', '#4a4a8a', '#8a8a4a', '#6a4a8a', '#4a8a8a', '#8a6a4a'][bi];
    // Bottle shape
    ctx.fillStyle = bCol;
    ctx.fillRect(bx2, by2, 4, 14);
    ctx.fillRect(bx2 - 1, by2 + 2, 6, 10);
    ctx.fillStyle = `rgba(255,255,255,0.15)`;
    ctx.fillRect(bx2, by2 + 3, 1, 8);
  }

  // Shop sign header
  const signW = 160, signH = 28;
  const signX = cx2 - signW / 2, signY = py - 10;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(signX + 2, signY + 2, signW, signH);
  ctx.fillStyle = 'rgba(50,35,18,0.96)';
  ctx.fillRect(signX, signY, signW, signH);
  ctx.strokeStyle = '#a89060';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(signX, signY, signW, signH);
  ctx.strokeStyle = '#c8a860';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(signX + 3, signY + 3, signW - 6, signH - 6);
  ctx.fillStyle = '#e8d8a0';
  ctx.font = 'bold 17px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SHOP', cx2, signY + 20);
  // Hanging chains
  ctx.strokeStyle = '#6a5a3a';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(signX + 10, signY); ctx.lineTo(signX + 10, signY - 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(signX + signW - 10, signY); ctx.lineTo(signX + signW - 10, signY - 8); ctx.stroke();

  // Coin purse display (enhanced)
  const purseX = cx2 - 50, purseY = py + 46;
  ctx.fillStyle = 'rgba(30,22,14,0.8)';
  ctx.fillRect(purseX, purseY, 100, 22);
  ctx.strokeStyle = '#6a5a2a';
  ctx.lineWidth = 1;
  ctx.strokeRect(purseX, purseY, 100, 22);
  // Mini spinning coin
  const mcScale = Math.abs(Math.cos(t * 3));
  ctx.save();
  ctx.translate(purseX + 14, purseY + 11);
  ctx.scale(mcScale, 1);
  ctx.fillStyle = '#ffe880';
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, PI2); ctx.fill();
  ctx.fillStyle = '#cc9920';
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, PI2); ctx.fill();
  ctx.fillStyle = '#aa7710';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('$', 0, 3);
  ctx.restore();
  ctx.fillStyle = '#ffe880';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${G.coins}`, purseX + 60, purseY + 16);

  // Item list
  ctx.textAlign = 'left';
  const startY = py + 76;
  for (let i = 0; i < G.shopItems.length; i++) {
    const itemId = G.shopItems[i];
    const item = ITEMS[itemId];
    const y = startY + i * 60;
    const owned = G.inventory.includes(itemId);
    const selected = i === G.shopCursor;

    // Item row background
    if (selected) {
      const selGrad = ctx.createLinearGradient(px + 10, 0, px + panelW - 10, 0);
      selGrad.addColorStop(0, 'rgba(120,100,50,0)');
      selGrad.addColorStop(0.3, 'rgba(120,100,50,0.25)');
      selGrad.addColorStop(0.7, 'rgba(120,100,50,0.25)');
      selGrad.addColorStop(1, 'rgba(120,100,50,0)');
      ctx.fillStyle = selGrad;
      ctx.fillRect(px + 10, y - 8, panelW - 20, 52);
      ctx.strokeStyle = '#a89060';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 12, y - 7, panelW - 24, 50);
      // Selection arrow (animated)
      ctx.fillStyle = '#e8d8a0';
      const arrBounce = Math.sin(t * 5) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 18 + arrBounce, y + 12);
      ctx.lineTo(px + 24 + arrBounce, y + 16);
      ctx.lineTo(px + 18 + arrBounce, y + 20);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(20,15,10,0.25)';
      ctx.fillRect(px + 12, y - 6, panelW - 24, 48);
    }

    // Item gem icon (using drawGemIcon)
    drawGemIcon(px + 38, y + 12, 8, item.color, t + i);

    // Item name and description
    ctx.fillStyle = owned ? '#6a9a6a' : '#e8d8c0';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(item.name, px + 54, y + 12);
    ctx.fillStyle = '#8a7a6a';
    ctx.font = '11px monospace';
    ctx.fillText(item.desc, px + 54, y + 28);

    // Stat change preview (when selected and not owned)
    if (selected && !owned) {
      const statColor = item.stat === 'damage' ? '#dd6644' : item.stat === 'speed' ? '#44aadd' : item.stat === 'maxHp' ? '#66cc66' : '#ddcc44';
      ctx.fillStyle = statColor;
      ctx.font = 'bold 10px monospace';
      const preview = item.stat === 'multi' ? `+${item.speed || 0} SPD, +${item.damage || 0} ATK` : `+${item.bonus} ${item.stat.toUpperCase()}`;
      ctx.fillText(preview, px + 54, y + 42);
    }

    // Price / status
    ctx.textAlign = 'right';
    if (owned) {
      ctx.fillStyle = '#6a9a6a';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('OWNED', px + panelW - 20, y + 16);
      // Checkmark
      ctx.fillStyle = '#4a8a4a';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('✓', px + panelW - 60, y + 17);
    } else {
      const canAfford = G.coins >= item.cost;
      ctx.fillStyle = canAfford ? '#ffe880' : '#aa4444';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(`${item.cost}`, px + panelW - 20, y + 16);
      // Mini coin
      const priceW = ctx.measureText(`${item.cost}`).width;
      ctx.fillStyle = canAfford ? '#cc9920' : '#663333';
      ctx.beginPath(); ctx.arc(px + panelW - 24 - priceW, y + 12, 4, 0, PI2); ctx.fill();
      // Affordability indicator
      if (!canAfford) {
        ctx.fillStyle = '#aa4444';
        ctx.font = '9px monospace';
        ctx.fillText('Not enough!', px + panelW - 20, y + 32);
      }
    }
    ctx.textAlign = 'left';
  }

  // Controls
  const ctrlY = py + panelH - 30;
  ctx.fillStyle = 'rgba(20,15,10,0.85)';
  ctx.fillRect(cx2 - 160, ctrlY, 320, 24);
  ctx.strokeStyle = '#6a5a3a';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx2 - 160, ctrlY, 320, 24);
  ctx.fillStyle = '#8a7a5a';
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('↑↓ Select  |  E: Buy  |  ESC: Close', cx2, ctrlY + 16);
}

// ============================================================
// INVENTORY (Leather-bound book)
// ============================================================
function renderInventory() {
  const t = G.time;
  ctx.fillStyle = 'rgba(5,5,10,0.94)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cx2 = canvas.width / 2, cy2 = canvas.height / 2;
  const panelW = 480, panelH = 420;
  const px = cx2 - panelW / 2, py = cy2 - panelH / 2;

  // Book spine (left edge)
  const spineW = 12;
  const spineGrad = ctx.createLinearGradient(px - spineW, py, px, py);
  spineGrad.addColorStop(0, '#1a1410');
  spineGrad.addColorStop(0.5, '#2a2018');
  spineGrad.addColorStop(1, '#1e1812');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(px - spineW, py + 5, spineW, panelH - 10);
  // Spine ridges
  ctx.strokeStyle = 'rgba(60,50,35,0.4)';
  ctx.lineWidth = 1;
  for (let sy = py + 20; sy < py + panelH - 20; sy += 30) {
    ctx.beginPath(); ctx.moveTo(px - spineW + 2, sy); ctx.lineTo(px - 2, sy); ctx.stroke();
  }
  // Spine gold
  ctx.fillStyle = '#8a7040';
  ctx.fillRect(px - spineW + 3, py + 10, spineW - 6, 2);
  ctx.fillRect(px - spineW + 3, py + panelH - 12, spineW - 6, 2);

  // Leather background (richer)
  const leatherGrad = ctx.createLinearGradient(px, py, px + panelW, py + panelH);
  leatherGrad.addColorStop(0, '#2e2822');
  leatherGrad.addColorStop(0.3, '#24201c');
  leatherGrad.addColorStop(0.7, '#201c18');
  leatherGrad.addColorStop(1, '#1a1614');
  ctx.fillStyle = leatherGrad;
  ctx.fillRect(px, py, panelW, panelH);

  // Leather texture (scattered dots and lines)
  for (let i = 0; i < 120; i++) {
    const lx = px + ((i * 83 + 17) % panelW);
    const ly2 = py + ((i * 59 + 29) % panelH);
    ctx.fillStyle = `rgba(40,35,28,${0.1 + (i % 4) * 0.03})`;
    ctx.fillRect(lx, ly2, 3 + (i % 3), 1);
  }

  // Stitching detail along edges
  ctx.strokeStyle = 'rgba(100,80,50,0.25)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.strokeRect(px + 8, py + 8, panelW - 16, panelH - 16);
  ctx.setLineDash([]);

  // Frame
  ctx.strokeStyle = '#3a5a3a';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, panelW, panelH);
  ctx.strokeStyle = '#6a8a6a';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 3, py + 3, panelW - 6, panelH - 6);

  // Title plate
  const titleW = 170, titleH = 28;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(cx2 - titleW / 2 + 1, py - 9, titleW, titleH);
  const titleGrad = ctx.createLinearGradient(0, py - 10, 0, py + titleH - 10);
  titleGrad.addColorStop(0, 'rgba(30,45,30,0.96)');
  titleGrad.addColorStop(1, 'rgba(20,30,20,0.96)');
  ctx.fillStyle = titleGrad;
  ctx.fillRect(cx2 - titleW / 2, py - 10, titleW, titleH);
  ctx.strokeStyle = '#6a8a6a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx2 - titleW / 2, py - 10, titleW, titleH);
  ctx.fillStyle = '#a0c8a0';
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('INVENTORY', cx2, py + 9);

  // ===== STATS PANEL (top) =====
  const statPanelX = px + 15, statPanelY = py + 24, statPanelW = panelW - 30, statPanelH = 50;
  ctx.fillStyle = 'rgba(15,20,15,0.8)';
  ctx.fillRect(statPanelX, statPanelY, statPanelW, statPanelH);
  ctx.strokeStyle = '#5a6a5a';
  ctx.lineWidth = 1;
  ctx.strokeRect(statPanelX, statPanelY, statPanelW, statPanelH);

  const statW = statPanelW / 3;
  // ATK stat with bar
  const atkVal = getPlayerDamage();
  ctx.fillStyle = '#dd6644';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`ATK: ${atkVal}`, statPanelX + statW * 0.5, statPanelY + 18);
  // ATK bar
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(statPanelX + statW * 0.1, statPanelY + 24, statW * 0.8, 6);
  ctx.fillStyle = '#dd6644';
  ctx.fillRect(statPanelX + statW * 0.1, statPanelY + 24, Math.min(statW * 0.8, (atkVal / 30) * statW * 0.8), 6);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(statPanelX + statW * 0.1, statPanelY + 24, Math.min(statW * 0.8, (atkVal / 30) * statW * 0.8), 2);
  // Icon
  ctx.fillStyle = '#dd6644';
  ctx.font = '12px monospace';
  ctx.fillText('⚔', statPanelX + statW * 0.5, statPanelY + 44);

  // SPD stat with bar
  const spdVal = getPlayerSpeed();
  ctx.fillStyle = '#44aadd';
  ctx.font = 'bold 11px monospace';
  ctx.fillText(`SPD: ${spdVal}`, statPanelX + statW * 1.5, statPanelY + 18);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(statPanelX + statW * 1.1, statPanelY + 24, statW * 0.8, 6);
  ctx.fillStyle = '#44aadd';
  ctx.fillRect(statPanelX + statW * 1.1, statPanelY + 24, Math.min(statW * 0.8, (spdVal / 300) * statW * 0.8), 6);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(statPanelX + statW * 1.1, statPanelY + 24, Math.min(statW * 0.8, (spdVal / 300) * statW * 0.8), 2);
  ctx.fillText('💨', statPanelX + statW * 1.5, statPanelY + 44);

  // HP stat with bar
  const hpMax = getPlayerMaxHp();
  ctx.fillStyle = '#66cc66';
  ctx.font = 'bold 11px monospace';
  ctx.fillText(`HP: ${hpMax}`, statPanelX + statW * 2.5, statPanelY + 18);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(statPanelX + statW * 2.1, statPanelY + 24, statW * 0.8, 6);
  ctx.fillStyle = '#66cc66';
  ctx.fillRect(statPanelX + statW * 2.1, statPanelY + 24, Math.min(statW * 0.8, (hpMax / 150) * statW * 0.8), 6);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(statPanelX + statW * 2.1, statPanelY + 24, Math.min(statW * 0.8, (hpMax / 150) * statW * 0.8), 2);
  ctx.fillText('❤', statPanelX + statW * 2.5, statPanelY + 44);

  // ===== ITEMS LIST =====
  if (G.inventory.length === 0) {
    ctx.fillStyle = '#5a5a5a';
    ctx.font = '14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('No items yet.', cx2, cy2);
    ctx.fillStyle = '#4a4a4a';
    ctx.font = '11px monospace';
    ctx.fillText('Visit a village shop to gear up!', cx2, cy2 + 22);
    // Decorative empty satchel icon
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx2, cy2 + 55, 15, Math.PI, 0);
    ctx.lineTo(cx2 + 15, cy2 + 75);
    ctx.lineTo(cx2 - 15, cy2 + 75);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.textAlign = 'left';
    const startY = py + 85;
    for (let i = 0; i < G.inventory.length; i++) {
      const itemId = G.inventory[i];
      const item = ITEMS[itemId];
      const y = startY + i * 46;
      const selected = i === G.invCursor;
      const equipped = G.equipped === itemId;

      // Selection highlight
      if (selected) {
        const selGrad = ctx.createLinearGradient(px + 10, 0, px + panelW - 10, 0);
        selGrad.addColorStop(0, 'rgba(80,120,80,0)');
        selGrad.addColorStop(0.3, 'rgba(80,120,80,0.2)');
        selGrad.addColorStop(0.7, 'rgba(80,120,80,0.2)');
        selGrad.addColorStop(1, 'rgba(80,120,80,0)');
        ctx.fillStyle = selGrad;
        ctx.fillRect(px + 10, y - 6, panelW - 20, 40);
        ctx.strokeStyle = '#6a8a6a';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 12, y - 5, panelW - 24, 38);
        // Arrow
        ctx.fillStyle = '#a0c8a0';
        const arrB = Math.sin(t * 5) * 2;
        ctx.beginPath();
        ctx.moveTo(px + 16 + arrB, y + 10);
        ctx.lineTo(px + 22 + arrB, y + 14);
        ctx.lineTo(px + 16 + arrB, y + 18);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(15,18,15,0.2)';
        ctx.fillRect(px + 12, y - 4, panelW - 24, 36);
      }

      // Equipped golden glow
      if (equipped) {
        const eqGlow = ctx.createRadialGradient(px + 36, y + 12, 2, px + 36, y + 12, 20);
        eqGlow.addColorStop(0, 'rgba(255,220,80,0.15)');
        eqGlow.addColorStop(1, 'rgba(255,220,80,0)');
        ctx.fillStyle = eqGlow;
        ctx.fillRect(px + 16, y - 8, 40, 40);
      }

      // Item gem icon
      drawGemIcon(px + 36, y + 12, 8, item.color, t + i * 0.5);

      // Item name
      ctx.fillStyle = equipped ? '#ffe880' : '#d8d0c0';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(item.name, px + 54, y + 14);

      // Description
      ctx.fillStyle = '#7a7a6a';
      ctx.font = '11px monospace';
      ctx.fillText(item.desc, px + 54, y + 28);

      // Charged attack badge
      if (item.charged) {
        ctx.textAlign = 'right';
        const spark = 0.6 + Math.sin(t * 4 + i) * 0.4;
        ctx.fillStyle = `rgba(255,221,68,${spark})`;
        ctx.font = 'bold 10px monospace';
        ctx.fillText('⚡ CHARGE', px + panelW - 20, y + 14);
        ctx.textAlign = 'left';
      }

      // Equipped badge
      if (equipped) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffe880';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('EQUIPPED', px + panelW - 20, y + 28);
        ctx.textAlign = 'left';
      }
    }
  }

  // Controls
  const ctrlY = py + panelH - 30;
  ctx.fillStyle = 'rgba(15,20,15,0.85)';
  ctx.fillRect(cx2 - 90, ctrlY, 180, 22);
  ctx.strokeStyle = '#5a6a5a';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx2 - 90, ctrlY, 180, 22);
  ctx.fillStyle = '#6a7a6a';
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('R / ESC: Close', cx2, ctrlY + 15);
}

// ============================================================
// GAME OVER (Dramatic death screen)
// ============================================================
function renderGameOver(dt) {
  G.deathTimer += dt;
  const t = G.time;

  // Dramatic red-tinted fade
  const fadeAlpha = Math.min(0.85, G.deathTimer * 0.4);
  const redTint = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 50, canvas.width / 2, canvas.height / 2, canvas.width * 0.6);
  redTint.addColorStop(0, `rgba(30,0,0,${fadeAlpha * 0.7})`);
  redTint.addColorStop(0.5, `rgba(15,0,0,${fadeAlpha})`);
  redTint.addColorStop(1, `rgba(5,0,0,${fadeAlpha})`);
  ctx.fillStyle = redTint;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Cracked screen effect (radial lines from center)
  if (G.deathTimer > 0.3) {
    const crackAlpha = Math.min(0.3, (G.deathTimer - 0.3) * 0.5);
    ctx.strokeStyle = `rgba(80,20,20,${crackAlpha})`;
    ctx.lineWidth = 1;
    const cx2 = canvas.width / 2, cy2 = canvas.height / 2;
    for (let ci = 0; ci < 12; ci++) {
      const angle = ci * PI2 / 12 + 0.3;
      const len = 50 + hash(ci * 37, 99) % 80;
      ctx.beginPath();
      ctx.moveTo(cx2, cy2);
      let crX = cx2, crY = cy2;
      for (let seg = 0; seg < 5; seg++) {
        const segLen = len / 5;
        crX += Math.cos(angle + (hash(ci * 11, seg * 7) % 20 - 10) * 0.05) * segLen;
        crY += Math.sin(angle + (hash(ci * 13, seg * 11) % 20 - 10) * 0.05) * segLen;
        ctx.lineTo(crX, crY);
      }
      ctx.stroke();
    }
  }

  // Ember/ash particles
  if (G.deathTimer > 0.5) {
    const particleCount = Math.min(30, Math.floor((G.deathTimer - 0.5) * 20));
    for (let pi = 0; pi < particleCount; pi++) {
      const px2 = (hash(pi * 73, 42) % canvas.width);
      const baseY = canvas.height - (hash(pi * 97, 13) % (canvas.height * 0.6));
      const py2 = baseY - ((G.deathTimer - 0.5) * (20 + hash(pi * 31, 7) % 30)) % canvas.height;
      const drift = Math.sin(t * 1.5 + pi * 0.7) * 15;
      const pAlpha = 0.3 + Math.sin(t * 3 + pi) * 0.2;
      const isEmber = pi % 3 === 0;
      ctx.fillStyle = isEmber ? `rgba(220,100,30,${pAlpha})` : `rgba(100,80,60,${pAlpha * 0.5})`;
      ctx.beginPath();
      ctx.arc(px2 + drift, py2, isEmber ? 1.5 : 2, 0, PI2);
      ctx.fill();
      if (isEmber) {
        ctx.fillStyle = `rgba(255,150,50,${pAlpha * 0.3})`;
        ctx.beginPath(); ctx.arc(px2 + drift, py2, 4, 0, PI2); ctx.fill();
      }
    }
  }

  if (G.deathTimer > 1) {
    const textAlpha = Math.min(1, (G.deathTimer - 1) * 2);
    ctx.globalAlpha = textAlpha;

    // "YOU DIED" text with dramatic glow
    const cx2 = canvas.width / 2, cy2 = canvas.height / 2 - 30;
    // Glow behind text
    const textGlow = ctx.createRadialGradient(cx2, cy2, 10, cx2, cy2, 120);
    textGlow.addColorStop(0, 'rgba(180,30,30,0.3)');
    textGlow.addColorStop(1, 'rgba(180,30,30,0)');
    ctx.fillStyle = textGlow;
    ctx.fillRect(cx2 - 120, cy2 - 40, 240, 80);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('YOU DIED', cx2 + 3, cy2 + 3);
    // Main text with gradient
    const deathGrad = ctx.createLinearGradient(cx2 - 100, cy2 - 20, cx2 + 100, cy2 + 10);
    deathGrad.addColorStop(0, '#dd3333');
    deathGrad.addColorStop(0.5, '#ff4444');
    deathGrad.addColorStop(1, '#aa2222');
    ctx.fillStyle = deathGrad;
    ctx.fillText('YOU DIED', cx2, cy2);

    // Pulsing respawn prompt
    if (G.deathTimer > 2) {
      const promptAlpha = 0.5 + Math.sin(t * 3) * 0.3;
      ctx.fillStyle = `rgba(150,140,120,${promptAlpha})`;
      ctx.font = '14px monospace';
      ctx.fillText('Press ENTER to respawn', cx2, cy2 + 50);
      // Decorative line
      ctx.strokeStyle = `rgba(150,140,120,${promptAlpha * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx2 - 100, cy2 + 60); ctx.lineTo(cx2 + 100, cy2 + 60); ctx.stroke();
    }

    ctx.globalAlpha = 1;

    if (consumePress('Enter')) {
      G.player.hp = G.player.maxHp;
      G.state = 'playing';
      const firstTr = G.area.transitions[G.area.transitions.length - 1];
      if (firstTr) loadArea(G.areaId, firstTr.x, firstTr.y);
      else { G.player.x = G.area.w / 2 * TILE; G.player.y = G.area.h / 2 * TILE; }
    }
  }
}

// ============================================================
// VICTORY (Golden triumph screen)
// ============================================================
function renderVictory(dt) {
  G.victoryTimer += dt;
  const t = G.time;
  const vt = G.victoryTimer;

  // Fade to golden-black
  const fadeAlpha = Math.min(1, vt * 0.3);
  ctx.fillStyle = `rgba(0,0,0,${fadeAlpha})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Golden light from center
  if (vt > 0.5) {
    const lightAlpha = Math.min(0.3, (vt - 0.5) * 0.1);
    const lightGrad = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 20, canvas.width / 2, canvas.height / 2, canvas.width * 0.5);
    lightGrad.addColorStop(0, `rgba(255,220,100,${lightAlpha})`);
    lightGrad.addColorStop(0.5, `rgba(200,180,80,${lightAlpha * 0.3})`);
    lightGrad.addColorStop(1, `rgba(0,0,0,0)`);
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Light beams radiating from center
  if (vt > 1) {
    const beamAlpha = Math.min(0.1, (vt - 1) * 0.03);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    for (let bi = 0; bi < 8; bi++) {
      const angle = bi * PI2 / 8 + t * 0.1;
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = `rgba(255,220,100,${beamAlpha})`;
      ctx.fillRect(-5, -canvas.height, 10, canvas.height);
      ctx.restore();
    }
    ctx.restore();
  }

  // Celebration particles: sparkles, confetti
  if (vt > 1.5) {
    const pCount = Math.min(60, Math.floor((vt - 1.5) * 20));
    const orbColors = ['#d4aa40', '#7a9a5a', '#3a8aba', '#8a3a8a', '#4ac8e8', '#6a4a8a'];
    for (let pi = 0; pi < pCount; pi++) {
      const pSeed = hash(pi * 71, pi * 97);
      const px2 = (pSeed % canvas.width);
      const py2 = ((pSeed >> 8) % canvas.height);
      const drift2 = Math.sin(t * 2 + pi * 0.3) * 20;
      const fall = ((vt - 1.5) * (10 + (pSeed % 20))) % canvas.height;
      const finalY = (py2 + fall) % canvas.height;
      const pColor = orbColors[pi % 6];
      const pAlpha = 0.5 + Math.sin(t * 4 + pi) * 0.3;

      if (pi % 4 === 0) {
        // Star sparkle
        ctx.fillStyle = `rgba(255,255,200,${pAlpha})`;
        const sSize = 2 + Math.sin(t * 6 + pi) * 1.5;
        ctx.fillRect(px2 + drift2 - sSize, finalY - 0.5, sSize * 2, 1);
        ctx.fillRect(px2 + drift2 - 0.5, finalY - sSize, 1, sSize * 2);
      } else {
        // Confetti
        ctx.save();
        ctx.translate(px2 + drift2, finalY);
        ctx.rotate(t * 3 + pi);
        ctx.fillStyle = `${pColor}${Math.floor(pAlpha * 255).toString(16).padStart(2, '0')}`;
        ctx.fillRect(-3, -1.5, 6, 3);
        ctx.restore();
      }
    }
  }

  if (vt > 2) {
    const textAlpha = Math.min(1, (vt - 2) * 0.5);
    ctx.globalAlpha = textAlpha;

    const cx2 = canvas.width / 2;
    let y = canvas.height / 2 - 90;

    // Main victory text
    ctx.fillStyle = '#c8b88a';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText('All darkness is vanquished.', cx2 + 2, y + 2);
    // Golden gradient text
    const vicGrad = ctx.createLinearGradient(cx2 - 200, y - 20, cx2 + 200, y + 5);
    vicGrad.addColorStop(0, '#ffe880');
    vicGrad.addColorStop(0.3, '#c8b88a');
    vicGrad.addColorStop(0.7, '#c8b88a');
    vicGrad.addColorStop(1, '#ffe880');
    ctx.fillStyle = vicGrad;
    ctx.fillText('All darkness is vanquished.', cx2, y);

    // Animated shine sweep over text
    const shineX = ((t * 60) % 500) - 250;
    const shine = ctx.createLinearGradient(cx2 + shineX - 20, 0, cx2 + shineX + 20, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0)');
    shine.addColorStop(0.5, 'rgba(255,255,255,0.3)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fillText('All darkness is vanquished.', cx2, y);

    if (vt > 4) {
      ctx.fillStyle = '#8a9a7b';
      ctx.font = '18px monospace';
      ctx.fillText('You have saved many lives.', cx2, y + 55);
      ctx.fillText('The world is at peace once more.', cx2, y + 81);
      // Decorative separator
      ctx.strokeStyle = 'rgba(200,180,120,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx2 - 80, y + 100); ctx.lineTo(cx2 + 80, y + 100); ctx.stroke();
    }

    if (vt > 7) {
      // "WILDBORNE" title
      ctx.font = 'bold 24px monospace';
      const wbGrad = ctx.createLinearGradient(cx2 - 60, y + 120, cx2 + 60, y + 150);
      wbGrad.addColorStop(0, '#ffe880');
      wbGrad.addColorStop(0.5, '#fff');
      wbGrad.addColorStop(1, '#ffe880');
      ctx.fillStyle = wbGrad;
      ctx.fillText('WILDBORNE', cx2, y + 140);

      // Subtitle
      ctx.fillStyle = '#8a8a7a';
      ctx.font = '12px monospace';
      ctx.fillText('A Bug\'s Journey', cx2, y + 160);

      // New game prompt
      const promptAlpha = 0.5 + Math.sin(t * 3) * 0.3;
      ctx.fillStyle = `rgba(180,180,160,${promptAlpha})`;
      ctx.font = '14px monospace';
      ctx.fillText('Press ENTER for New Game', cx2, y + 195);

      if (consumePress('Enter')) {
        newGame();
      }
    }

    ctx.globalAlpha = 1;
  }
}

// NEW GAME
// ============================================================
function newGame() {
  G.orbs = [];
  G.orbsPlaced = false;
  G.bossesDefeated = [];
  G.puzzleStates = {};
  G.questState = 'explore';
  G.dialogueState = null;
  G.mapOpen = false;
  G.inventoryOpen = false;
  G.shopOpen = false;
  G.coins = 0;
  G.coinPickups = [];
  G.inventory = [];
  G.equipped = null;
  G.secretWalls = [];
  G.state = 'playing';
  G.notifications = [];
  G.eishkaReturnDone = false;
  G.player = null;
  G.victoryTimer = 0;
  G.deathTimer = 0;
  loadArea('starting_glade', 15, 12);
}

function updateShop() {
  if (consumePress('Escape') || consumePress('e') || consumePress('E')) {
    G.state = 'playing';
    return;
  }
  const items = G.shopItems || [];
  if (consumePress('ArrowUp') || consumePress('w') || consumePress('W')) {
    G.shopSel = Math.max(0, (G.shopSel || 0) - 1);
  }
  if (consumePress('ArrowDown') || consumePress('s') || consumePress('S')) {
    G.shopSel = Math.min(items.length - 1, (G.shopSel || 0) + 1);
  }
  if (consumePress(' ') || consumePress('Enter')) {
    const sel = G.shopSel || 0;
    if (items[sel] && G.coins >= items[sel].cost) {
      G.coins -= items[sel].cost;
      G.inventory.push(items[sel].id);
      G.notifications.push({ text: `Bought ${items[sel].name}!`, timer: 2 });
    }
  }
}

function updateInventory() {
  if (consumePress('Escape') || consumePress('i') || consumePress('I')) {
    G.state = 'playing';
    return;
  }
  const inv = G.inventory || [];
  if (consumePress('ArrowUp') || consumePress('w') || consumePress('W')) {
    G.invSel = Math.max(0, (G.invSel || 0) - 1);
  }
  if (consumePress('ArrowDown') || consumePress('s') || consumePress('S')) {
    G.invSel = Math.min(inv.length - 1, (G.invSel || 0) + 1);
  }
  if (consumePress(' ') || consumePress('Enter')) {
    const sel = G.invSel || 0;
    if (inv[sel]) {
      G.equipped = inv[sel];
      G.notifications.push({ text: `Equipped ${inv[sel]}`, timer: 2 });
    }
  }
}

// ============================================================
// GAME LOOP
// ============================================================
let lastTime = 0;

let _gameError = null;

function _tryCall(name, fn) {
  try { fn(); } catch (e) {
    _gameError = name + ': ' + e.message + '\n' + (e.stack || '').split('\n').slice(0,3).join('\n');
    console.error('WILDBORNE ERROR in ' + name, e);
  }
}

function gameLoop(time) {
  if (_gameError) {
    ctx.fillStyle = '#0a0a0f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ff4444';
    ctx.font = '18px monospace';
    const lines = _gameError.split('\n');
    lines.forEach((l, i) => ctx.fillText(l, 20, 40 + i * 24));
    requestAnimationFrame(gameLoop);
    return;
  }

  const dt = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;
  G.time = time / 1000;

  // Update
  if (G.state === 'playing') {
    _tryCall('updatePlayer', () => updatePlayer(G.player, dt));
    _tryCall('updateEnemies', () => updateEnemies(dt));
    _tryCall('updateBoss', () => updateBoss(dt));
    _tryCall('updateProjectiles', () => updateProjectiles(dt));
    _tryCall('updateParticles', () => updateParticles(dt));
    _tryCall('updateAmbient', () => updateAmbient(dt));
    _tryCall('updateNotifications', () => updateNotifications(dt));
    _tryCall('updateCamera', () => updateCamera());
    if (G.shakeTimer > 0) G.shakeTimer -= dt;
    if (G.flashTimer > 0) G.flashTimer -= dt;
  } else if (G.state === 'dialogue') {
    _tryCall('updateDialogue', () => updateDialogue(dt));
    _tryCall('updateParticles', () => updateParticles(dt));
    _tryCall('updateNotifications', () => updateNotifications(dt));
  } else if (G.state === 'map') {
    if (consumePress('q') || consumePress('Q') || consumePress('Escape')) {
      G.mapOpen = false;
      G.state = 'playing';
    }
  } else if (G.state === 'shop') {
    _tryCall('updateShop', () => updateShop());
    _tryCall('updateNotifications', () => updateNotifications(dt));
  } else if (G.state === 'inventory') {
    _tryCall('updateInventory', () => updateInventory());
  }

  if (_gameError) { requestAnimationFrame(gameLoop); return; }

  // Render
  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (G.state !== 'victory' || G.victoryTimer < 2) {
    ctx.save();
    if (G.shakeTimer > 0) {
      ctx.translate(rand(-3, 3), rand(-3, 3));
    }
    _tryCall('renderTiles', () => renderTiles());
    _tryCall('renderSecretWalls', () => renderSecretWalls());
    _tryCall('renderCoins', () => renderCoins());
    _tryCall('renderDecorationsBelow', () => renderDecorationsBelow());
    _tryCall('renderNPCs', () => renderNPCs());
    _tryCall('renderEnemies', () => renderEnemies());
    _tryCall('renderBoss', () => renderBoss());
    _tryCall('renderProjectiles', () => renderProjectiles());
    _tryCall('renderPlayer', () => renderPlayer());
    _tryCall('renderDecorationsAbove', () => renderDecorationsAbove());
    _tryCall('renderParticles', () => renderParticles());
    _tryCall('renderAmbient', () => renderAmbient());
    ctx.restore();

    // Damage flash overlay
    if (G.flashTimer > 0) {
      ctx.fillStyle = `rgba(255,0,0,${G.flashTimer * 2})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  _tryCall('renderPostFX', () => renderPostFX());
  _tryCall('renderHUD', () => renderHUD());

  if (G.state === 'dialogue') _tryCall('renderDialogue', () => renderDialogue());
  if (G.state === 'map') _tryCall('renderMap', () => renderMap());
  if (G.state === 'shop') _tryCall('renderShop', () => renderShop());
  if (G.state === 'inventory') _tryCall('renderInventory', () => renderInventory());
  if (G.state === 'gameover') _tryCall('renderGameOver', () => renderGameOver(dt));
  if (G.state === 'victory') _tryCall('renderVictory', () => renderVictory(dt));

  clearPresses();
  requestAnimationFrame(gameLoop);
}

// ============================================================
// START
// ============================================================
try {
  newGame();
} catch (e) {
  _gameError = 'newGame: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0,3).join('\n');
  console.error('WILDBORNE ERROR in newGame', e);
}
requestAnimationFrame(gameLoop);
