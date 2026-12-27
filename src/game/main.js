// ============================================================
// WILDBORNE — A Bug's Journey
// ============================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const TILE = 32;
const PI2 = Math.PI * 2;
const WALL_HEIGHT = 32;
const SHADOW_LEN = 20;
const LIGHT_DIR_X = 0.45;
const LIGHT_DIR_Y = 0.65;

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
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = ((h ^ (h >> 13)) * 1274126177) | 0; return ((h ^ (h >> 16)) >>> 0); }
function terrainHeight(x, y) {
  return 0.5 + 0.22 * Math.sin(x * 0.55 + y * 0.23) + 0.18 * Math.sin(y * 0.47 - x * 0.31 + 1.7) + 0.1 * Math.sin((x + y) * 0.9 + 4.1);
}
function noiseAt(x, y) { const h = hash(x, y); return (h & 0xffff) / 65536; }
function hashf(x, y) { return (hash(x, y) & 0xffff) / 65536; }
function hexRGB(hex) {
  if (!hex || typeof hex !== 'string') return [128, 128, 128];
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return [isNaN(r) ? 128 : r, isNaN(g) ? 128 : g, isNaN(b) ? 128 : b];
}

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

// --- MEGA VILLAGE TEMPLATE (30 buildings, 100x80, organized districts) ---
function defVillage(id, name, theme, bossType, bossName, orbColor, npcData, exitTarget) {
  defArea(id, name, 100, 80, theme, a => {
    scatterWalls(a.tiles, 0.02);

    // === GRAND TOWN SQUARE (center) ===
    clearRect(a.tiles, 33, 30, 67, 50, 0);
    for (let x = 32; x <= 68; x++) { a.tiles[29][x] = 3; a.tiles[51][x] = 3; }
    for (let y = 29; y <= 51; y++) { a.tiles[y][32] = 3; a.tiles[y][68] = 3; }
    // Central fountain (ornate water feature)
    clearRect(a.tiles, 45, 36, 55, 44, 2);
    a.tiles[40][50] = 0; a.tiles[38][50] = 0;
    // Decorative corners with tall grass
    a.tiles[31][34] = 5; a.tiles[31][66] = 5; a.tiles[49][34] = 5; a.tiles[49][66] = 5;
    a.tiles[31][36] = 5; a.tiles[31][64] = 5; a.tiles[49][36] = 5; a.tiles[49][64] = 5;

    // === MARKET PLAZA (east of square) ===
    clearRect(a.tiles, 70, 32, 82, 48, 3);
    clearRect(a.tiles, 73, 36, 79, 44, 0); // Open market area

    // === GARDEN DISTRICT (west of square) ===
    clearRect(a.tiles, 18, 32, 30, 48, 5);
    clearRect(a.tiles, 21, 36, 27, 44, 2); // Garden pond
    clearRect(a.tiles, 22, 38, 26, 42, 2); // Inner pool

    // === 30 BUILDINGS ===

    // --- CIVIC DISTRICT (Row 1, y=4): 5 grand buildings ---
    addBuilding(a.tiles, 36, 4, 16, 10);  // Town Hall (grand)
    a.tiles[13][44] = 4;
    addBuilding(a.tiles, 10, 4, 12, 9);   // Temple
    a.tiles[12][16] = 4;
    addBuilding(a.tiles, 58, 4, 12, 9);   // Guild Hall
    a.tiles[12][64] = 4;
    addBuilding(a.tiles, 76, 4, 10, 8);   // Courthouse
    a.tiles[11][81] = 4;
    addBuilding(a.tiles, 90, 4, 8, 8);    // Observatory
    a.tiles[11][94] = 4;

    // --- MARKET DISTRICT (Row 2, y=16): 6 shops ---
    addBuilding(a.tiles, 5, 16, 11, 8);   // Tavern (large)
    a.tiles[23][10] = 4;
    addBuilding(a.tiles, 20, 16, 10, 7);  // Weapon Shop
    a.tiles[22][25] = 4;
    addBuilding(a.tiles, 34, 16, 9, 7);   // Armor Shop
    a.tiles[22][38] = 4;
    addBuilding(a.tiles, 56, 16, 9, 7);   // Potion Shop
    a.tiles[22][60] = 4;
    addBuilding(a.tiles, 70, 16, 10, 7);  // Magic Shop
    a.tiles[22][75] = 4;
    addBuilding(a.tiles, 84, 16, 10, 7);  // Jeweler
    a.tiles[22][89] = 4;

    // --- CRAFT DISTRICT (flanking town square, y=30-48): 4 workshops ---
    addBuilding(a.tiles, 5, 30, 10, 7);   // Blacksmith
    a.tiles[36][10] = 4;
    addBuilding(a.tiles, 84, 30, 10, 7);  // Alchemist Lab
    a.tiles[36][89] = 4;
    addBuilding(a.tiles, 5, 42, 10, 7);   // Tailor
    a.tiles[48][10] = 4;
    addBuilding(a.tiles, 84, 42, 10, 7);  // Enchanter
    a.tiles[48][89] = 4;

    // --- CULTURE DISTRICT (Row 4, y=54): 5 cultural buildings ---
    addBuilding(a.tiles, 5, 54, 10, 7);   // Library
    a.tiles[60][10] = 4;
    addBuilding(a.tiles, 20, 54, 10, 7);  // Museum
    a.tiles[60][25] = 4;
    addBuilding(a.tiles, 34, 54, 9, 7);   // Theater
    a.tiles[60][38] = 4;
    addBuilding(a.tiles, 56, 54, 10, 7);  // Concert Hall
    a.tiles[60][61] = 4;
    addBuilding(a.tiles, 70, 54, 9, 7);   // Art Gallery
    a.tiles[60][74] = 4;

    // --- RESIDENTIAL (Row 5, y=64): 5 homes ---
    addBuilding(a.tiles, 5, 64, 7, 6);    // Home 1
    a.tiles[69][8] = 4;
    addBuilding(a.tiles, 16, 64, 7, 6);   // Home 2
    a.tiles[69][19] = 4;
    addBuilding(a.tiles, 27, 64, 7, 6);   // Home 3
    a.tiles[69][30] = 4;
    addBuilding(a.tiles, 56, 64, 7, 6);   // Home 4
    a.tiles[69][59] = 4;
    addBuilding(a.tiles, 67, 64, 7, 6);   // Home 5
    a.tiles[69][70] = 4;

    // === MAJOR ROADS (double-wide paths) ===
    carvePath(a.tiles, 50, 1, 50, 79);
    carvePath(a.tiles, 49, 1, 49, 79);
    carvePath(a.tiles, 1, 40, 99, 40);
    carvePath(a.tiles, 1, 41, 99, 41);

    // === SECONDARY ROADS ===
    carvePath(a.tiles, 16, 13, 16, 75);
    carvePath(a.tiles, 25, 13, 25, 72);
    carvePath(a.tiles, 38, 13, 38, 75);
    carvePath(a.tiles, 61, 13, 61, 75);
    carvePath(a.tiles, 75, 13, 75, 72);
    carvePath(a.tiles, 89, 13, 89, 72);
    carvePath(a.tiles, 5, 14, 95, 14);
    carvePath(a.tiles, 5, 25, 95, 25);
    carvePath(a.tiles, 5, 52, 95, 52);
    carvePath(a.tiles, 5, 62, 95, 62);
    carvePath(a.tiles, 5, 72, 95, 72);

    // === CONNECTOR PATHS ===
    carvePath(a.tiles, 44, 14, 44, 13);
    carvePath(a.tiles, 16, 14, 16, 12);
    carvePath(a.tiles, 64, 14, 64, 12);
    carvePath(a.tiles, 81, 14, 81, 11);
    carvePath(a.tiles, 94, 14, 94, 11);
    carvePath(a.tiles, 10, 25, 10, 23);
    carvePath(a.tiles, 25, 25, 25, 22);
    carvePath(a.tiles, 38, 25, 38, 22);
    carvePath(a.tiles, 60, 25, 60, 22);
    carvePath(a.tiles, 75, 25, 75, 22);
    carvePath(a.tiles, 89, 25, 89, 22);
    carvePath(a.tiles, 10, 40, 10, 36);
    carvePath(a.tiles, 89, 40, 89, 36);
    carvePath(a.tiles, 10, 52, 10, 48);
    carvePath(a.tiles, 89, 52, 89, 48);
    carvePath(a.tiles, 10, 62, 10, 60);
    carvePath(a.tiles, 25, 62, 25, 60);
    carvePath(a.tiles, 38, 62, 38, 60);
    carvePath(a.tiles, 61, 62, 61, 60);
    carvePath(a.tiles, 74, 62, 74, 60);
    carvePath(a.tiles, 8, 72, 8, 69);
    carvePath(a.tiles, 19, 72, 19, 69);
    carvePath(a.tiles, 30, 72, 30, 69);
    carvePath(a.tiles, 59, 72, 59, 69);
    carvePath(a.tiles, 70, 72, 70, 69);

    // === DECORATION ZONES ===
    clearRect(a.tiles, 2, 2, 7, 3, 5);
    clearRect(a.tiles, 93, 2, 98, 3, 5);
    clearRect(a.tiles, 2, 77, 7, 78, 5);
    clearRect(a.tiles, 93, 77, 98, 78, 5);
    clearRect(a.tiles, 78, 64, 82, 68, 2);
    clearRect(a.tiles, 40, 66, 44, 68, 2);

    // === ENTRANCE ===
    a.transitions.push({ x: 50, y: 79, target: exitTarget || 'forest_crossroads', tx: 27, ty: 20 });

    // === INTERIOR TRANSITIONS (30 buildings) ===
    // Civic
    a.transitions.push({ x: 44, y: 13, target: id + '_hall', tx: 8, ty: 11 });
    a.transitions.push({ x: 16, y: 12, target: id + '_temple', tx: 6, ty: 10 });
    a.transitions.push({ x: 64, y: 12, target: id + '_guild', tx: 6, ty: 10 });
    a.transitions.push({ x: 81, y: 11, target: id + '_courthouse', tx: 5, ty: 9 });
    a.transitions.push({ x: 94, y: 11, target: id + '_observatory', tx: 4, ty: 9 });
    // Market
    a.transitions.push({ x: 10, y: 23, target: id + '_tavern', tx: 6, ty: 9 });
    a.transitions.push({ x: 25, y: 22, target: id + '_weapon', tx: 5, ty: 8 });
    a.transitions.push({ x: 38, y: 22, target: id + '_armor', tx: 5, ty: 8 });
    a.transitions.push({ x: 60, y: 22, target: id + '_potion', tx: 5, ty: 8 });
    a.transitions.push({ x: 75, y: 22, target: id + '_magic', tx: 5, ty: 8 });
    a.transitions.push({ x: 89, y: 22, target: id + '_jeweler', tx: 5, ty: 8 });
    // Craft
    a.transitions.push({ x: 10, y: 36, target: id + '_smithy', tx: 5, ty: 8 });
    a.transitions.push({ x: 89, y: 36, target: id + '_alchemist', tx: 5, ty: 8 });
    a.transitions.push({ x: 10, y: 48, target: id + '_tailor', tx: 5, ty: 8 });
    a.transitions.push({ x: 89, y: 48, target: id + '_enchanter', tx: 5, ty: 8 });
    // Culture
    a.transitions.push({ x: 10, y: 60, target: id + '_library', tx: 5, ty: 8 });
    a.transitions.push({ x: 25, y: 60, target: id + '_museum', tx: 5, ty: 8 });
    a.transitions.push({ x: 38, y: 60, target: id + '_theater', tx: 5, ty: 8 });
    a.transitions.push({ x: 61, y: 60, target: id + '_concert', tx: 5, ty: 8 });
    a.transitions.push({ x: 74, y: 60, target: id + '_gallery', tx: 5, ty: 8 });
    // Residential
    a.transitions.push({ x: 8, y: 69, target: id + '_home1', tx: 4, ty: 7 });
    a.transitions.push({ x: 19, y: 69, target: id + '_home2', tx: 4, ty: 7 });
    a.transitions.push({ x: 30, y: 69, target: id + '_home3', tx: 4, ty: 7 });
    a.transitions.push({ x: 59, y: 69, target: id + '_home4', tx: 4, ty: 7 });
    a.transitions.push({ x: 70, y: 69, target: id + '_home5', tx: 4, ty: 7 });

    // === PUZZLE SWITCHES (3 corners) ===
    a.puzzleSwitches = [
      { x: 5, y: 5, order: 1, active: false },
      { x: 95, y: 5, order: 2, active: false },
      { x: 50, y: 75, order: 3, active: false },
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
    for (let i = 0; i < 15; i++) {
      const [etype] = habitatEnemies[Math.floor(Math.random() * habitatEnemies.length)];
      let ex, ey;
      do { ex = 3 + Math.floor(Math.random() * (a.w - 6)); ey = 3 + Math.floor(Math.random() * (a.h - 6)); }
      while (a.tiles[ey][ex] === 1 || (ex > 31 && ex < 69 && ey > 28 && ey < 52));
      a.enemies.push({ type: etype, x: ex, y: ey });
    }
  });

  // ===================================================================
  // INTERIOR SUB-AREAS (30 buildings + arena + orb room = 32 areas)
  // ===================================================================

  // --- TOWN HALL ---
  defArea(id + '_hall', name + ' — Town Hall', 18, 13, theme, a => {
    clearRect(a.tiles, 1, 1, 16, 11, 3);
    for (let x = 5; x <= 12; x++) a.tiles[5][x] = 1;
    a.tiles[5][8] = 3; a.tiles[5][9] = 3;
    a.tiles[3][3] = 1; a.tiles[3][14] = 1; a.tiles[8][3] = 1; a.tiles[8][14] = 1;
    a.transitions.push({ x: 8, y: 12, target: id, tx: 44, ty: 14 });
    a.npcs.push(
      { id: id+'_elder', x:8, y:2, name:'Village Elder', sprite:'beetle_elder',
        dialogue:[['I lead this village in these troubled times.','The boss that guards our orb terrorizes us all.','If you solve the puzzle and defeat it...','You would be our greatest hero.']]},
      { id: id+'_advisor', x:4, y:4, name:'Chief Advisor', sprite:'praying_mantis',
        dialogue:[['I counsel the Elder on village defense.','Our walls hold for now, but each day is harder.','The orb is the key — it powers our protective barrier.']]},
      { id: id+'_scribe', x:13, y:4, name:'Village Scribe', sprite:'caterpillar',
        dialogue:[['I keep records of all who pass through here.','Many have attempted the puzzle. Most give up.','The switches must be activated in the correct order.']]},
      { id: id+'_diplomat', x:8, y:8, name:'Diplomat', sprite:'monarch',
        dialogue:[['I negotiate with the other villages.','We are all suffering without our orbs.','United we stand, divided we fall.']]},
    );
  });

  // --- TEMPLE ---
  defArea(id + '_temple', name + ' — Temple', 14, 12, theme, a => {
    clearRect(a.tiles, 1, 1, 12, 10, 3);
    a.tiles[3][6] = 1; a.tiles[3][7] = 1;
    for (let y = 5; y <= 8; y++) { a.tiles[y][3] = 1; a.tiles[y][10] = 1; }
    a.transitions.push({ x: 6, y: 11, target: id, tx: 16, ty: 13 });
    a.npcs.push(
      { id: id+'_priest', x:6, y:2, name:'High Priest', sprite:'luna_moth',
        dialogue:[['The temple stands as a beacon of hope.','The orb was once kept on this very altar.','Its light blessed the entire village.','Restore it, and blessings shall return.']]},
      { id: id+'_acolyte', x:3, y:7, name:'Acolyte', sprite:'firefly',
        dialogue:[['I study the ancient texts of the Order.','The orbs were created by the First Bugs.','They channeled the power of nature itself.']]},
      { id: id+'_pilgrim', x:10, y:7, name:'Pilgrim', sprite:'snail',
        dialogue:[['I traveled from afar to pray at this temple.','The journey was perilous but my faith sustained me.']]},
    );
  });

  // --- GUILD HALL ---
  defArea(id + '_guild', name + ' — Guild Hall', 14, 12, theme, a => {
    clearRect(a.tiles, 1, 1, 12, 10, 3);
    for (let x = 4; x <= 9; x++) a.tiles[4][x] = 1;
    a.tiles[4][6] = 3;
    a.tiles[2][3] = 1; a.tiles[2][5] = 1; a.tiles[2][8] = 1; a.tiles[2][10] = 1;
    a.transitions.push({ x: 6, y: 11, target: id, tx: 64, ty: 13 });
    a.npcs.push(
      { id: id+'_guildmaster', x:6, y:2, name:'Guild Master', sprite:'hercules_beetle',
        dialogue:[['The Adventurers Guild stands ready to aid you.','We have been tracking the boss for seasons.','Strike when the puzzle is solved — do not hesitate.']]},
      { id: id+'_veteran', x:10, y:6, name:'Guild Veteran', sprite:'stag_beetle',
        dialogue:[['I fought the boss once. Nearly lost a leg.','Watch for its attack pattern — every boss telegraphs.','Patience wins more fights than brute force.']]},
      { id: id+'_recruit', x:3, y:6, name:'Fresh Recruit', sprite:'ant',
        dialogue:[['I just joined the guild! So exciting!','They say the boss drops rare loot.']]},
    );
  });

  // --- COURTHOUSE ---
  defArea(id + '_courthouse', name + ' — Courthouse', 12, 11, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 9, 3);
    a.tiles[3][5] = 1; a.tiles[3][6] = 1;
    a.tiles[6][3] = 1; a.tiles[6][8] = 1;
    a.transitions.push({ x: 5, y: 10, target: id, tx: 81, ty: 12 });
    a.npcs.push(
      { id: id+'_judge', x:5, y:2, name:'Chief Magistrate', sprite:'mantis',
        dialogue:[['Order in the court! Ah, a visitor.','I adjudicate disputes and enforce village law.','Even in chaos, we must maintain order.']]},
      { id: id+'_bailiff', x:9, y:5, name:'Bailiff', sprite:'rhino_beetle',
        dialogue:[['I keep the peace in this courthouse.','Crime has risen since the orb was stolen.']]},
    );
  });

  // --- OBSERVATORY ---
  defArea(id + '_observatory', name + ' — Observatory', 10, 11, theme, a => {
    clearRect(a.tiles, 1, 1, 8, 9, 3);
    a.tiles[3][4] = 1; a.tiles[3][5] = 1;
    a.tiles[5][2] = 1; a.tiles[5][7] = 1;
    a.transitions.push({ x: 4, y: 10, target: id, tx: 94, ty: 12 });
    a.npcs.push(
      { id: id+'_astronomer', x:4, y:2, name:'Star Gazer', sprite:'atlas_moth',
        dialogue:[['The stars tell tales of past and future.','I have read portents of a hero who would come.','Could that hero be you? The signs are strong.']]},
      { id: id+'_apprentice_obs', x:6, y:7, name:'Sky Apprentice', sprite:'mayfly',
        dialogue:[['I chart the movements of the celestial bodies.','The Great Tree reaches toward the stars themselves.']]},
    );
  });

  // --- TAVERN ---
  defArea(id + '_tavern', name + ' — Tavern', 14, 11, theme, a => {
    clearRect(a.tiles, 1, 1, 12, 9, 3);
    for (let x = 3; x <= 10; x++) a.tiles[3][x] = 1;
    a.tiles[3][6] = 3; a.tiles[3][7] = 3;
    a.tiles[6][4] = 1; a.tiles[6][9] = 1;
    a.tiles[8][4] = 1; a.tiles[8][9] = 1;
    a.transitions.push({ x: 6, y: 10, target: id, tx: 10, ty: 24 });
    a.npcs.push(
      { id: id+'_barkeep', x:6, y:2, name:'Barkeeper', sprite:'beetle_elder',
        dialogue:[['Welcome! Finest nectar in the region.','Rest your legs, adventurer.','Talk to the locals — they always have stories.']]},
      { id: id+'_bard', x:3, y:7, name:'Wandering Bard', sprite:'cricket',
        dialogue:[['~♪ Oh brave hero, venture forth! ~♪','~♪ Defeat the beast of dreadful worth! ~♪','I compose ballads about adventurers like you!']]},
      { id: id+'_drunk', x:9, y:7, name:'Tipsy Patron', sprite:'blow_fly',
        dialogue:[['*hic* I sheen the boss once! Huge it wash!','*hic* You should totally fight it.']]},
      { id: id+'_informant', x:9, y:4, name:'Shady Figure', sprite:'assassin_bug',
        dialogue:[['Psst... I have information for the right price.','The boss has a weak spot.','Charge attacks deal extra damage. Use them wisely.']]},
    );
  });

  // --- WEAPON SHOP ---
  defArea(id + '_weapon', name + ' — Weapon Shop', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    for (let x = 2; x <= 8; x++) a.tiles[2][x] = 1;
    a.tiles[2][5] = 3;
    a.tiles[5][2] = 1; a.tiles[5][9] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 25, ty: 23 });
    a.npcs.push(
      { id: id+'_weaponsmith', x:5, y:1, name:'Weaponsmith', sprite:'stag_beetle',
        dialogue:[['Blades, bludgeons, and bows! Take your pick.','A sharp weapon is a warrior\'s best friend.']], isShop:true, shopId:id },
      { id: id+'_weapons_asst', x:3, y:6, name:'Weapon Polisher', sprite:'click_beetle',
        dialogue:[['I keep every weapon here razor-sharp.']]},
    );
  });

  // --- ARMOR SHOP ---
  defArea(id + '_armor', name + ' — Armor Shop', 11, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 8, 3);
    for (let x = 2; x <= 7; x++) a.tiles[2][x] = 1;
    a.tiles[2][4] = 3;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 38, ty: 23 });
    a.npcs.push(
      { id: id+'_armorer', x:5, y:1, name:'Master Armorer', sprite:'tortoise_beetle',
        dialogue:[['Defense wins battles! Browse my armor.','Each piece is forged to deflect the worst attacks.']], isShop:true, shopId:id },
      { id: id+'_armortest', x:7, y:6, name:'Armor Tester', sprite:'pill_bug',
        dialogue:[['I test every piece before it goes on sale.','Jumped on, smashed, and poked. Only the best survives!']]},
    );
  });

  // --- POTION SHOP ---
  defArea(id + '_potion', name + ' — Potion Shop', 11, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 8, 3);
    for (let y = 2; y <= 5; y++) { a.tiles[y][2] = 1; a.tiles[y][8] = 1; }
    a.transitions.push({ x: 5, y: 9, target: id, tx: 60, ty: 23 });
    a.npcs.push(
      { id: id+'_potioneer', x:5, y:2, name:'Potioneer', sprite:'mantis',
        dialogue:[['Potions for every ailment and adventure!','Stock up before facing the boss!']], isShop:true, shopId:id },
      { id: id+'_taster', x:3, y:7, name:'Potion Taster', sprite:'caterpillar',
        dialogue:[['I taste-test the new brews. The last one turned me green.']]},
    );
  });

  // --- MAGIC SHOP ---
  defArea(id + '_magic', name + ' — Magic Shop', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[3][3] = 1; a.tiles[3][5] = 1; a.tiles[3][7] = 1;
    a.tiles[6][3] = 1; a.tiles[6][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 75, ty: 23 });
    a.npcs.push(
      { id: id+'_wizard', x:5, y:2, name:'Arcane Dealer', sprite:'atlas_moth',
        dialogue:[['Enchantments, scrolls, and magical trinkets!','My wares pale compared to the orbs... but they help!']], isShop:true, shopId:id },
      { id: id+'_familiar', x:8, y:6, name:'Shop Familiar', sprite:'spider',
        dialogue:[['I am bound to this shop. I watch over the inventory.']]},
    );
  });

  // --- JEWELER ---
  defArea(id + '_jeweler', name + ' — Jeweler', 11, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 8, 3);
    a.tiles[3][3] = 1; a.tiles[3][7] = 1;
    a.tiles[6][5] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 89, ty: 23 });
    a.npcs.push(
      { id: id+'_gemcutter', x:5, y:2, name:'Master Jeweler', sprite:'jewel_beetle',
        dialogue:[['I cut gems with exquisite precision.','The orbs themselves are perfect gems — divine craftsmanship.']]},
      { id: id+'_appraiser', x:7, y:6, name:'Gem Appraiser', sprite:'jewel_beetle',
        dialogue:[['I evaluate the worth of precious stones.','Every gem has a story if you look closely enough.']]},
    );
  });

  // --- BLACKSMITH ---
  defArea(id + '_smithy', name + ' — Blacksmith', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[2][2] = 1; a.tiles[2][3] = 1;
    a.tiles[5][7] = 1; a.tiles[5][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 10, ty: 37 });
    a.npcs.push(
      { id: id+'_blacksmith', x:3, y:2, name:'Master Smith', sprite:'rhinoceros_beetle',
        dialogue:[['The forge burns hot today! Good for tempering.','I make the finest weapons and armor in the land.']]},
      { id: id+'_striker', x:7, y:4, name:'Striker', sprite:'dung_beetle',
        dialogue:[['I swing the heavy hammer for the master.','My arms are the strongest in the village!']]},
    );
  });

  // --- ALCHEMIST LAB ---
  defArea(id + '_alchemist', name + ' — Alchemist Lab', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    for (let x = 2; x <= 4; x++) a.tiles[3][x] = 1;
    for (let x = 7; x <= 9; x++) a.tiles[3][x] = 1;
    a.tiles[6][5] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 89, ty: 37 });
    a.npcs.push(
      { id: id+'_alchemist_npc', x:5, y:2, name:'Master Alchemist', sprite:'scorpion',
        dialogue:[['Transmutation! Distillation! Sublimation!','The orbs contain pure elemental essence — fascinating.']]},
      { id: id+'_labrat', x:3, y:7, name:'Lab Assistant', sprite:'mite',
        dialogue:[['Last experiment turned my antennae purple.','The master says that is a sign of success.']]},
    );
  });

  // --- TAILOR ---
  defArea(id + '_tailor', name + ' — Tailor', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[3][2] = 1; a.tiles[3][3] = 1;
    a.tiles[6][7] = 1; a.tiles[6][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 10, ty: 49 });
    a.npcs.push(
      { id: id+'_tailor_npc', x:4, y:2, name:'Village Tailor', sprite:'orb_weaver',
        dialogue:[['I weave the finest fabrics in the land!','Fashion is armor for the soul, darling.']]},
      { id: id+'_seamstress', x:8, y:5, name:'Seamstress', sprite:'crab_spider',
        dialogue:[['I stitch repairs on adventurer gear.','Acid burns, claw marks, scorch holes...']]},
    );
  });

  // --- ENCHANTER ---
  defArea(id + '_enchanter', name + ' — Enchanter', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[3][5] = 1;
    a.tiles[2][2] = 1; a.tiles[2][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 89, ty: 49 });
    a.npcs.push(
      { id: id+'_enchanter_npc', x:5, y:2, name:'Enchantress', sprite:'luna_moth',
        dialogue:[['I weave magic into objects, giving them power.','Without the orbs, our enchantments slowly fade.']]},
      { id: id+'_familiar2', x:8, y:6, name:'Enchanted Sprite', sprite:'firefly',
        dialogue:[['I was once a regular firefly!','The enchantress gave me sentience.']]},
    );
  });

  // --- LIBRARY ---
  defArea(id + '_library', name + ' — Library', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    for (let y = 2; y <= 7; y++) { a.tiles[y][2] = 1; a.tiles[y][9] = 1; }
    a.tiles[4][5] = 1; a.tiles[4][6] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 10, ty: 61 });
    a.npcs.push(
      { id: id+'_librarian', x:5, y:2, name:'Head Librarian', sprite:'silverfish',
        dialogue:[['Shh! This is a place of learning.','I have records of every boss weakness.','Read the bestiary before fighting.']]},
      { id: id+'_scholar', x:3, y:5, name:'Orb Scholar', sprite:'pill_bug',
        dialogue:[['The Orbs of Power date back millennia.','Created by the Ancient Ones to maintain balance.','Six orbs, six villages, one Great Tree.']]},
      { id: id+'_archivist', x:8, y:5, name:'Archivist', sprite:'bookworm',
        dialogue:[['I preserve ancient manuscripts in this archive.','Some texts describe the world before the darkness.']]},
    );
  });

  // --- MUSEUM ---
  defArea(id + '_museum', name + ' — Museum', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    a.tiles[3][3] = 1; a.tiles[3][5] = 1; a.tiles[3][7] = 1;
    a.tiles[6][3] = 1; a.tiles[6][5] = 1; a.tiles[6][7] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 25, ty: 61 });
    a.npcs.push(
      { id: id+'_curator', x:9, y:2, name:'Museum Curator', sprite:'jewel_beetle',
        dialogue:[['Welcome! We preserve the village heritage.','Each orb was once kept safely in its village temple.']]},
      { id: id+'_guide', x:4, y:7, name:'Museum Guide', sprite:'ladybug',
        dialogue:[['This exhibit shows the original Orb Guardian.','The bosses we face today are corrupted versions.']]},
    );
  });

  // --- THEATER ---
  defArea(id + '_theater', name + ' — Theater', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    for (let x = 3; x <= 8; x++) a.tiles[3][x] = 1;
    a.tiles[3][5] = 3; a.tiles[3][6] = 3;
    a.tiles[6][3] = 1; a.tiles[6][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 38, ty: 61 });
    a.npcs.push(
      { id: id+'_actor', x:5, y:2, name:'Lead Actor', sprite:'morpho',
        dialogue:[['The show must go on! Even in dark times.','Perhaps you will be the next legend I portray!']]},
      { id: id+'_director', x:8, y:7, name:'Director', sprite:'cricket',
        dialogue:[['We stage plays about the Orbs of Power.','Will you give us a happy ending to perform?']]},
    );
  });

  // --- CONCERT HALL ---
  defArea(id + '_concert', name + ' — Concert Hall', 12, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 10, 8, 3);
    for (let x = 3; x <= 8; x++) a.tiles[2][x] = 1;
    a.tiles[2][5] = 3;
    a.tiles[5][3] = 1; a.tiles[5][8] = 1;
    a.tiles[7][3] = 1; a.tiles[7][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 61, ty: 61 });
    a.npcs.push(
      { id: id+'_conductor', x:5, y:2, name:'Conductor', sprite:'cicada',
        dialogue:[['Music is the universal language of bugs!','When the orb returns, I will compose a victory anthem!']]},
      { id: id+'_musician', x:3, y:4, name:'First Violin', sprite:'katydid',
        dialogue:[['I play melodies that soothe the weary soul.']]},
    );
  });

  // --- ART GALLERY ---
  defArea(id + '_gallery', name + ' — Art Gallery', 11, 10, theme, a => {
    clearRect(a.tiles, 1, 1, 9, 8, 3);
    a.tiles[2][2] = 1; a.tiles[2][5] = 1; a.tiles[2][8] = 1;
    a.tiles[5][2] = 1; a.tiles[5][5] = 1; a.tiles[5][8] = 1;
    a.transitions.push({ x: 5, y: 9, target: id, tx: 74, ty: 61 });
    a.npcs.push(
      { id: id+'_artist', x:5, y:3, name:'Gallery Curator', sprite:'swallowtail',
        dialogue:[['Art captures what words cannot express.','This painting shows the village before the corruption.']]},
      { id: id+'_painter', x:8, y:7, name:'Visiting Painter', sprite:'damselfly',
        dialogue:[['I paint scenes from every village I visit.','I hope my paintings inspire hope.']]},
    );
  });

  // --- HOME 1 ---
  defArea(id + '_home1', name + ' — Cozy Cottage', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][6] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 8, ty: 70 });
    a.npcs.push(
      { id: id+'_resident1', x:4, y:3, name:'Homebody', sprite:'ladybug',
        dialogue:[['Oh, a visitor! How exciting!','The creatures near the village scare me.']]},
      { id: id+'_child1', x:5, y:5, name:'Curious Larva', sprite:'caterpillar',
        dialogue:[['Are you an adventurer? So cool!','When I grow up I want to explore too!']]},
    );
  });

  // --- HOME 2 ---
  defArea(id + '_home2', name + ' — Warm Burrow', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[2][3] = 1; a.tiles[2][4] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 19, ty: 70 });
    a.npcs.push(
      { id: id+'_resident2', x:3, y:4, name:'Old Timer', sprite:'beetle_elder',
        dialogue:[['Back in my day, there were no bosses.','The darkness crept in slowly over the generations.']]},
      { id: id+'_grandchild', x:5, y:6, name:'Grandchild', sprite:'aphid',
        dialogue:[['Grandpa tells the BEST stories!','Did you know bugs used to fly to the sun?']]},
    );
  });

  // --- HOME 3 ---
  defArea(id + '_home3', name + ' — Quiet Dwelling', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[2][2] = 1; a.tiles[2][6] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 30, ty: 70 });
    a.npcs.push(
      { id: id+'_resident3', x:4, y:3, name:'Retired Scout', sprite:'walking_stick',
        dialogue:[['I patrolled these lands in my youth.','But I can share what I know about the boss.']]},
    );
  });

  // --- HOME 4 ---
  defArea(id + '_home4', name + ' — Warm Nook', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[3][2] = 1; a.tiles[3][6] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 59, ty: 70 });
    a.npcs.push(
      { id: id+'_resident4', x:3, y:4, name:'Young Larva', sprite:'worm',
        dialogue:[['I am still growing! One day I will be big!','My parents say a hero will come to save us.']]},
      { id: id+'_parent', x:5, y:2, name:'Caring Parent', sprite:'moth',
        dialogue:[['Please be careful out there.','Defeat the boss and give them hope.']]},
    );
  });

  // --- HOME 5 ---
  defArea(id + '_home5', name + ' — Snug Hideaway', 9, 9, theme, a => {
    clearRect(a.tiles, 1, 1, 7, 7, 3);
    a.tiles[3][4] = 1;
    a.transitions.push({ x: 4, y: 8, target: id, tx: 70, ty: 70 });
    a.npcs.push(
      { id: id+'_resident5', x:4, y:3, name:'Dreamer', sprite:'glowworm',
        dialogue:[['I dream of a world without fear.','Someday the orbs will shine again. I believe it.']]},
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
// 6 VILLAGES — 36 outdoor NPCs each = 216 outdoor + ~85 interior = 301 total
// ===================================================================

defVillage('treetop_village', 'Treetop Village', 'treetop', 'thornclaw', 'Thornclaw', '#d4aa40', [
  // === TOWN SQUARE ===
  { x: 44, y: 36, name: 'Branch Walker', sprite: 'walking_stick', dialogue: [['Welcome to the treetops! Watch your step.', 'The puzzle switches are hidden around the village.', 'Activate them in order: LEFT, RIGHT, then CENTER.']] },
  { x: 56, y: 36, name: 'Nest Builder', sprite: 'orb_weaver', dialogue: [['Thornclaw guards the golden orb in the arena to the north.', 'Solve the puzzle switches to open the arena door.', 'Be prepared — Thornclaw is ruthless.']] },
  { x: 50, y: 42, name: 'Leaf Dancer', sprite: 'lacewing', dialogue: [['The switches glow when activated in the right order!', 'Wrong order resets them all. Be careful!']] },
  { x: 50, y: 32, name: 'Fountain Keeper', sprite: 'water_strider', dialogue: [['The fountain collects dew from the highest leaves.', 'It is the purest water in all the forest.']] },
  // === CANOPY DISTRICT ===
  { x: 25, y: 20, name: 'Old Weaver', sprite: 'garden_spider', dialogue: [['I miss the days before Thornclaw moved in...', 'The golden orb kept our bridges strong.', 'Without it, the walkways grow brittle.']] },
  { x: 75, y: 20, name: 'Canopy Scout', sprite: 'dragonfly', dialogue: [['I patrol the treetop edges every dawn.', 'Watch for wasps near the outer branches.']] },
  { x: 50, y: 10, name: 'Bark Carver', sprite: 'bark_beetle', dialogue: [['I carve pathways through the great branches.', 'The tavern has good nectar if you need rest.']] },
  { x: 85, y: 10, name: 'Wind Reader', sprite: 'damselfly', dialogue: [['The wind carries stories to those who listen.', 'Thornclaw grows restless before storms.']] },
  { x: 15, y: 10, name: 'Rope Bridge Keeper', sprite: 'orb_weaver', dialogue: [['The bridges here are woven from spider silk.', 'The golden orb used to reinforce them magically.']] },
  // === MARKET AREA ===
  { x: 73, y: 38, name: 'Honey Vendor', sprite: 'bee', dialogue: [['Sweet honeydew for sale! Freshly gathered!', 'Nothing like a drop of honey before battle.']] },
  { x: 76, y: 44, name: 'Silk Trader', sprite: 'morpho', dialogue: [['Fine silk from the highest branches!', 'Lightweight yet strong — perfect for adventurers.']] },
  // === GARDEN AREA ===
  { x: 24, y: 38, name: 'Garden Tender', sprite: 'leafhopper', dialogue: [['I tend the hanging gardens here.', 'The flowers remember the orb\'s warmth.']] },
  { x: 24, y: 44, name: 'Seedling Guard', sprite: 'stag_beetle', dialogue: [['I guard the seedling nursery from pests.', 'The golden orb accelerated their growth.']] },
  // === CULTURE DISTRICT ===
  { x: 30, y: 58, name: 'Canopy Singer', sprite: 'cicada', dialogue: [['My song carries through the treetops!', 'Music is both beauty and survival.']] },
  { x: 65, y: 58, name: 'Lore Keeper', sprite: 'beetle_elder', dialogue: [['I keep the oral traditions of the treetop folk.', 'Before darkness, the trees grew endlessly upward.']] },
  // === RESIDENTIAL AREA ===
  { x: 48, y: 67, name: 'Pollen Bearer', sprite: 'bee', dialogue: [['I carry pollen between the great flower gardens.', 'Without pollination, the treetops would wither.']] },
  { x: 72, y: 67, name: 'Nest Weaver', sprite: 'crab_spider', dialogue: [['I weave cozy nests from leaf fibers.', 'Each family has a unique pattern woven in.']] },
  // === OUTSKIRTS ===
  { x: 30, y: 76, name: 'Village Guard', sprite: 'rhinoceros_beetle', dialogue: [['Halt! Welcome to Treetop Village.', 'Report any enemy sightings to the barracks.']] },
  { x: 70, y: 76, name: 'Vine Swinger', sprite: 'spider', dialogue: [['I travel between the branches by vine!', 'It is the fastest way around the canopy.']] },
  // === WANDERERS ===
  { x: 15, y: 40, name: 'Sap Collector', sprite: 'aphid', dialogue: [['Tree sap is a delicacy up here.', 'I collect the sweetest from the oldest branches.']] },
  { x: 85, y: 40, name: 'Edge Dweller', sprite: 'treehopper', dialogue: [['I live on the village outskirts by choice.', 'The enemies grow bolder though. Troubling.']] },
  { x: 40, y: 48, name: 'Branch Mender', sprite: 'termite', dialogue: [['Broken branches threaten the village.', 'Without the orb, they break faster than I can fix them.']] },
  { x: 60, y: 48, name: 'Dew Collector', sprite: 'mayfly', dialogue: [['I gather morning dew for the village water supply.', 'Each drop is precious at this height.']] },
  { x: 90, y: 25, name: 'Lookout', sprite: 'moth', dialogue: [['From the edge I can see the forest floor far below.', 'Something dark stirs near the Great Tree...']] },
  { x: 10, y: 58, name: 'Old Climber', sprite: 'beetle_elder', dialogue: [['I have climbed every branch of this great tree.', 'The secret is patience. Slow and steady.']] },
  { x: 90, y: 58, name: 'Moss Gatherer', sprite: 'slug', dialogue: [['Moss grows thick on the north-facing branches.', 'Makes excellent bedding and bandages.']] },
  { x: 35, y: 25, name: 'Canopy Philosopher', sprite: 'praying_mantis', dialogue: [['From the treetops, all problems look small.', 'The orb is not just power — it is hope.']] },
  { x: 65, y: 25, name: 'Acorn Stockpiler', sprite: 'weevil', dialogue: [['I hoard acorns for the lean seasons.', 'Without the orb, every season feels lean.']] },
  { x: 15, y: 76, name: 'Night Patrol', sprite: 'firefly', dialogue: [['I light the village paths at twilight.', 'Without me, the dark would swallow the walkways.']] },
  { x: 85, y: 76, name: 'Courier', sprite: 'hover_fly', dialogue: [['I carry messages between the villages.', 'Hill Village sent word — they suffer too.']] },
  { x: 42, y: 15, name: 'Web Architect', sprite: 'wolf_spider', dialogue: [['I design the structural webs that hold the village together.', 'Every strand is calculated for maximum strength.']] },
  { x: 58, y: 15, name: 'Resin Collector', sprite: 'scarab', dialogue: [['Tree resin makes the best adhesive.', 'I use it to seal cracks in the walkways.']] },
  { x: 30, y: 67, name: 'Lullaby Singer', sprite: 'moth', dialogue: [['I sing the little ones to sleep each night.', 'At least... my songs used to keep the nightmares at bay.']] },
  { x: 80, y: 48, name: 'Platform Inspector', sprite: 'centipede', dialogue: [['I check every platform for structural weakness.', 'The golden orb kept the wood from decaying.']] },
  { x: 50, y: 58, name: 'Young Explorer', sprite: 'butterfly', dialogue: [['I just got my wings! Everything is so exciting!', 'Have you seen the theater? The actor is amazing!']] },
  { x: 42, y: 25, name: 'Leaf Presser', sprite: 'stick_bug', dialogue: [['I press leaves into paper for the library.', 'Knowledge must be preserved, even in dark times.']] },
], 'forest_crossroads');

defVillage('hill_village', 'Hill Village', 'hill', 'stoneshell', 'Stoneshell', '#7a9a5a', [
  // === TOWN SQUARE ===
  { x: 44, y: 36, name: 'Hill Climber', sprite: 'grasshopper', dialogue: [['Hill Village sits atop the great mound.', 'Puzzle order: LEFT first, CENTER, then RIGHT.']] },
  { x: 56, y: 36, name: 'Boulder Bug', sprite: 'pill_bug', dialogue: [['Stoneshell has an impenetrable shell!', 'Attack when he charges — he gets dizzy after.']] },
  { x: 50, y: 42, name: 'Grass Runner', sprite: 'cricket', dialogue: [['The hills are beautiful but dangerous.', 'Stay on the paths if you value your legs.']] },
  { x: 50, y: 32, name: 'Stone Sculptor', sprite: 'hercules_beetle', dialogue: [['I carve the fountain stones into works of art.', 'Each piece tells a story of the hill folk.']] },
  // === UPPER SLOPES ===
  { x: 75, y: 10, name: 'Summit Sage', sprite: 'beetle_elder', dialogue: [['From the peak, I ponder the meaning of it all.', 'Stoneshell was once a gentle creature.', 'The corruption twisted him into a monster.']] },
  { x: 25, y: 10, name: 'Hilltop Hermit', sprite: 'walking_stick', dialogue: [['I came here for the quiet and the views.', 'Then Stoneshell arrived. No more quiet.']] },
  { x: 50, y: 10, name: 'Stone Mason', sprite: 'hercules_beetle', dialogue: [['I build the terraced walls of our village.', 'Stone from the hillside is strong and plentiful.']] },
  { x: 85, y: 15, name: 'Kite Flyer', sprite: 'dragonfly', dialogue: [['The hilltop winds are perfect for kite flying!', 'On clear days you can see three other villages.']] },
  { x: 15, y: 15, name: 'Burrow Digger', sprite: 'worm', dialogue: [['I dig tunnels through the hillside.', 'Found coins buried deep once!']] },
  // === MARKET ===
  { x: 73, y: 38, name: 'Herb Seller', sprite: 'caterpillar', dialogue: [['Fresh herbs from the hillside meadows!', 'Mountain thyme, hill sage, boulder moss...']] },
  { x: 76, y: 44, name: 'Wool Trader', sprite: 'moth', dialogue: [['I trade in the finest moth-silk wool.', 'Keeps you warm on the cold hilltops.']] },
  // === GARDEN ===
  { x: 24, y: 38, name: 'Meadow Watcher', sprite: 'ladybug', dialogue: [['The meadow flowers bloom beautifully here.', 'The green orb kept the meadows lush.']] },
  { x: 24, y: 44, name: 'Boulder Spotter', sprite: 'millipede', dialogue: [['I keep watch for loose boulders.', 'Stoneshell sends them rolling at us for fun.']] },
  // === CULTURE ===
  { x: 30, y: 58, name: 'Summit Singer', sprite: 'cicada', dialogue: [['I sing songs of the hills to brighten spirits!', 'Even in darkness, the hills stand strong.']] },
  { x: 65, y: 58, name: 'History Keeper', sprite: 'snail', dialogue: [['Slow and steady wins the race, they say.', 'I have recorded every event in hill village history.']] },
  // === RESIDENTIAL ===
  { x: 48, y: 67, name: 'Rock Polisher', sprite: 'click_beetle', dialogue: [['I find rough stones and polish them smooth.', 'Each one becomes a gem in its own right.']] },
  { x: 72, y: 67, name: 'Wildflower Planter', sprite: 'butterfly', dialogue: [['I plant wildflower seeds on every hillside.', 'Someday these slopes will burst with color again!']] },
  // === OUTSKIRTS ===
  { x: 30, y: 76, name: 'Hill Guard', sprite: 'rhinoceros_beetle', dialogue: [['Welcome, traveler! Hill Village lies ahead.', 'Visit the shop for supplies.']] },
  { x: 70, y: 76, name: 'Dusk Patrol', sprite: 'firefly', dialogue: [['I light the village paths at twilight.', 'The hills are treacherous in the dark.']] },
  // === WANDERERS ===
  { x: 15, y: 40, name: 'Pebble Collector', sprite: 'dung_beetle', dialogue: [['I collect the smoothest pebbles from the hilltop.', 'Some say they have magical properties...']] },
  { x: 85, y: 40, name: 'Wind Listener', sprite: 'luna_moth', dialogue: [['The wind carries messages from far away.', 'I hear the Great Tree calling for help...']] },
  { x: 40, y: 48, name: 'Trail Marker', sprite: 'ant', dialogue: [['I mark safe paths through the hills with cairns.', 'Follow the stone stacks to stay safe.']] },
  { x: 60, y: 48, name: 'Moss Farmer', sprite: 'slug', dialogue: [['I cultivate rare mosses on the hillstones.', 'They make excellent medicine and dyes.']] },
  { x: 90, y: 25, name: 'Weathervane Keeper', sprite: 'crane_fly', dialogue: [['I maintain the weathervane atop the observatory.', 'Storms approach from the west today.']] },
  { x: 10, y: 58, name: 'Spring Finder', sprite: 'water_strider', dialogue: [['There are fresh springs hidden in these hills.', 'The water is pure, cold, and healing.']] },
  { x: 90, y: 58, name: 'Seed Planter', sprite: 'weevil', dialogue: [['I plant grass seeds to prevent erosion.', 'The hills need their green coat to stay strong.']] },
  { x: 50, y: 58, name: 'Butterfly Chaser', sprite: 'caterpillar', dialogue: [['Someday I will grow wings and fly!', 'For now I chase the ones who already can.']] },
  { x: 35, y: 25, name: 'Terrace Builder', sprite: 'termite', dialogue: [['I construct the terraced farmlands.', 'The green orb helped the terraces hold firm.']] },
  { x: 65, y: 25, name: 'Grazer', sprite: 'grasshopper', dialogue: [['I graze on the sweetest hilltop grasses.', 'The flavor changes with the season!']] },
  { x: 15, y: 76, name: 'Tunnel Guard', sprite: 'mite', dialogue: [['I guard the underground passages.', 'Some lead to hidden treasure rooms...']] },
  { x: 85, y: 76, name: 'Courier', sprite: 'hover_fly', dialogue: [['Messages from Treetop Village! They struggle too.', 'All six villages need their orbs restored.']] },
  { x: 42, y: 15, name: 'Cloud Watcher', sprite: 'mayfly', dialogue: [['I study the cloud patterns from the peak.', 'Red sky at morning, bugs take warning!']] },
  { x: 58, y: 15, name: 'Mineral Prospector', sprite: 'stink_bug', dialogue: [['I search for valuable ore deposits.', 'The hills hide treasures beneath the surface.']] },
  { x: 30, y: 67, name: 'Stone Skipper', sprite: 'flea', dialogue: [['I skip stones across the puddles!', 'My record is twelve bounces!']] },
  { x: 80, y: 48, name: 'Landslide Watcher', sprite: 'centipede', dialogue: [['After heavy rain, landslides threaten the lower paths.', 'The green orb used to stabilize everything.']] },
], 'forest_crossroads');

defVillage('underwater_village', 'Underwater Village', 'underwater', 'tidejaw', 'Tidejaw', '#3a8aba', [
  // === TOWN SQUARE ===
  { x: 44, y: 36, name: 'Bubble Diver', sprite: 'diving_beetle', dialogue: [['Breathing underwater takes practice!', 'Puzzle order: CENTER, LEFT, then RIGHT.']] },
  { x: 56, y: 36, name: 'Pearl Collector', sprite: 'water_strider', dialogue: [['Tidejaw lurks in the deep arena above.', 'He creates whirlpools — keep moving!']] },
  { x: 50, y: 42, name: 'Current Rider', sprite: 'damselfly', dialogue: [['The currents can help or hinder you.', 'Follow the bubbles to find your way.']] },
  { x: 50, y: 32, name: 'Fountain Tender', sprite: 'mayfly', dialogue: [['This fountain creates a column of warm water.', 'It is the heart of our underwater village.']] },
  // === DEEP DISTRICT ===
  { x: 25, y: 10, name: 'Coral Sage', sprite: 'snail', dialogue: [['The blue orb glows with oceanic light.', 'Tidejaw stole it from our temple long ago.', 'The deep grows colder without its warmth.']] },
  { x: 75, y: 10, name: 'Kelp Farmer', sprite: 'slug', dialogue: [['I grow the finest kelp in the deep.', 'It is good for healing wounds!']] },
  { x: 50, y: 10, name: 'Ancient Clam', sprite: 'pill_bug', dialogue: [['I have lived in these waters for ages.', 'Without the orb, the cold creeps ever closer.']] },
  { x: 85, y: 15, name: 'Bubble Artist', sprite: 'hover_fly', dialogue: [['I make beautiful bubble sculptures!', 'Too bad they always pop eventually...']] },
  { x: 15, y: 15, name: 'Anemone Keeper', sprite: 'spider', dialogue: [['The anemones protect our village borders.', 'They sting anything that is not welcome.']] },
  // === MARKET ===
  { x: 73, y: 38, name: 'Shell Polisher', sprite: 'scarab', dialogue: [['Beautiful shells! Polished to perfection!', 'Each one unique, each one a treasure.']] },
  { x: 76, y: 44, name: 'Seaweed Vendor', sprite: 'caterpillar', dialogue: [['Dried seaweed snacks! Nutritious and delicious!', 'A staple of the underwater diet.']] },
  // === GARDEN ===
  { x: 24, y: 38, name: 'Coral Sculptor', sprite: 'jewel_beetle', dialogue: [['I shape living coral into beautiful art.', 'The reef is my canvas, the sea my muse.']] },
  { x: 24, y: 44, name: 'Plankton Herder', sprite: 'aphid', dialogue: [['I guide plankton swarms to feed the village.', 'Without them, the entire food chain collapses.']] },
  // === CULTURE ===
  { x: 30, y: 58, name: 'Wave Singer', sprite: 'cricket', dialogue: [['Sound travels beautifully underwater!', 'My songs echo through every cavern.']] },
  { x: 65, y: 58, name: 'Tide Historian', sprite: 'beetle_elder', dialogue: [['I record the patterns of the great tides.', 'Each cycle tells a chapter of our history.']] },
  // === RESIDENTIAL ===
  { x: 48, y: 67, name: 'Sand Sifter', sprite: 'flea', dialogue: [['I sift the sand for buried treasures.', 'Found a strange coin once!']] },
  { x: 72, y: 67, name: 'Luminous Guide', sprite: 'lantern_bug', dialogue: [['I guide lost travelers through the dark waters.', 'My glow keeps the deep creatures away.']] },
  // === OUTSKIRTS ===
  { x: 30, y: 76, name: 'Reef Guard', sprite: 'stag_beetle', dialogue: [['Welcome to the deep. Mind the currents.', 'The arena is to the north. Be prepared.']] },
  { x: 70, y: 76, name: 'Bubble Courier', sprite: 'hover_fly', dialogue: [['I carry messages in bubble capsules!', 'Communication is tricky underwater!']] },
  // === WANDERERS ===
  { x: 15, y: 40, name: 'Deep Current Navigator', sprite: 'centipede', dialogue: [['I map the deep currents below the village.', 'Some lead to hidden caves full of treasure.']] },
  { x: 85, y: 40, name: 'Sponge Harvester', sprite: 'slug', dialogue: [['Sponges grow on every surface down here.', 'They make excellent building material.']] },
  { x: 40, y: 48, name: 'Pressure Adaptor', sprite: 'pill_bug', dialogue: [['The water pressure increases with depth.', 'Some creatures from the shallows cannot survive here.']] },
  { x: 60, y: 48, name: 'Bioluminescent Artist', sprite: 'glowworm', dialogue: [['I paint with bioluminescent pigments!', 'My art glows in the dark waters.']] },
  { x: 90, y: 25, name: 'Deep Diver', sprite: 'diving_beetle', dialogue: [['I explore the deepest trenches.', 'There are secrets hidden in the abyss.']] },
  { x: 10, y: 58, name: 'Tide Watcher', sprite: 'water_strider', dialogue: [['The tides shift constantly down here.', 'Some paths open and close with them.']] },
  { x: 90, y: 58, name: 'Barnacle Scraper', sprite: 'mite', dialogue: [['Barnacles clog everything if left unchecked.', 'I keep the village pathways clear.']] },
  { x: 50, y: 58, name: 'Jellyfish Tender', sprite: 'lacewing', dialogue: [['The jellyfish here are trained, not wild!', 'They light our streets and guard our borders.']] },
  { x: 35, y: 25, name: 'Shipwreck Explorer', sprite: 'robber_fly', dialogue: [['I salvage treasures from sunken vessels.', 'You would be amazed what sinks to the bottom.']] },
  { x: 65, y: 25, name: 'Current Mapper', sprite: 'dragonfly', dialogue: [['I chart the underwater currents for safe travel.', 'The blue orb used to calm the wildest ones.']] },
  { x: 15, y: 76, name: 'Night Diver', sprite: 'firefly', dialogue: [['I patrol the depths after dark.', 'My glow is the only light in the abyss.']] },
  { x: 85, y: 76, name: 'Surface Messenger', sprite: 'crane_fly', dialogue: [['I carry messages to the surface villages.', 'The transition between air and water is jarring!']] },
  { x: 42, y: 15, name: 'Whirlpool Watcher', sprite: 'tick', dialogue: [['I monitor the whirlpools near the arena.', 'Tidejaw creates them when angry.']] },
  { x: 58, y: 15, name: 'Oxygen Gardener', sprite: 'leafhopper', dialogue: [['I grow the aquatic plants that produce our air bubbles.', 'Without them, we could not breathe down here.']] },
  { x: 30, y: 67, name: 'Scale Polisher', sprite: 'silverfish', dialogue: [['I polish the decorative scales on our buildings.', 'Everything shines brighter underwater.']] },
  { x: 80, y: 48, name: 'Trench Scout', sprite: 'cave_spider', dialogue: [['The deepest trenches hide ancient things.', 'Some should stay hidden. Others could help us.']] },
], 'forest_crossroads');

defVillage('mushroom_village', 'Mushroom Hollow', 'mushroom', 'sporeblight', 'Sporeblight', '#8a3a8a', [
  // === TOWN SQUARE ===
  { x: 44, y: 36, name: 'Spore Tender', sprite: 'earwig', dialogue: [['Welcome to Mushroom Hollow!', 'Puzzle order: RIGHT, CENTER, LEFT — remember that!']] },
  { x: 56, y: 36, name: 'Cap Dweller', sprite: 'glowworm', dialogue: [['Sporeblight was once one of us...', 'The corruption changed her completely.']] },
  { x: 50, y: 42, name: 'Fungus Farmer', sprite: 'millipede', dialogue: [['Mushrooms grow in strange patterns here.', 'Some are helpful, some are definitely not.']] },
  { x: 50, y: 32, name: 'Spore Counter', sprite: 'mite', dialogue: [['I count the spore density in the air each day.', 'It has been rising since the orb was taken.']] },
  // === UPPER HOLLOW ===
  { x: 25, y: 10, name: 'Hollow Hermit', sprite: 'slug', dialogue: [['The purple orb pulses with strange energy.', 'Free it from Sporeblight\'s grasp!']] },
  { x: 75, y: 10, name: 'Mycelium Weaver', sprite: 'orb_weaver', dialogue: [['The mycelium network connects everything here.', 'Step carefully — the ground is alive!']] },
  { x: 50, y: 10, name: 'Cap Elder', sprite: 'beetle_elder', dialogue: [['The Hollow was peaceful before Sporeblight.', 'Help us reclaim our orb and our home.']] },
  { x: 85, y: 15, name: 'Decomposer', sprite: 'woodlouse', dialogue: [['I break down old matter into new soil.', 'Even death feeds new growth.']] },
  { x: 15, y: 15, name: 'Spore Collector', sprite: 'tick', dialogue: [['I collect rare spores for the apothecary.', 'Sporeblight corrupted our best specimens...']] },
  // === MARKET ===
  { x: 73, y: 38, name: 'Truffle Vendor', sprite: 'dung_beetle', dialogue: [['Fresh truffles! Dug from the deepest roots!', 'Worth their weight in gold.']] },
  { x: 76, y: 44, name: 'Potion Seller', sprite: 'scorpion', dialogue: [['Antidotes and remedies! Protection from toxins!', 'You will need these near Sporeblight.']] },
  // === GARDEN ===
  { x: 24, y: 38, name: 'Glow Shroom Keeper', sprite: 'firefly', dialogue: [['I tend the glow shrooms that light our paths.', 'Without them, Mushroom Hollow would be pitch dark.']] },
  { x: 24, y: 44, name: 'Root Tender', sprite: 'centipede', dialogue: [['The root systems here are incredibly complex.', 'They feed the giant mushrooms that form our buildings.']] },
  // === CULTURE ===
  { x: 30, y: 58, name: 'Spore Painter', sprite: 'swallowtail', dialogue: [['I paint murals using colored spore pigments.', 'They grow and change over time — living art!']] },
  { x: 65, y: 58, name: 'Fungal Historian', sprite: 'snail', dialogue: [['Fungi predate most other life forms.', 'Our records go back further than any other village.']] },
  // === RESIDENTIAL ===
  { x: 48, y: 67, name: 'Cap Builder', sprite: 'termite', dialogue: [['I build homes inside giant mushroom caps.', 'They are surprisingly sturdy and warm.']] },
  { x: 72, y: 67, name: 'Spore Duster', sprite: 'moth', dialogue: [['My wings scatter spores to fertilize the ground.', 'Without us, nothing would grow here.']] },
  // === OUTSKIRTS ===
  { x: 30, y: 76, name: 'Hollow Guard', sprite: 'earwig', dialogue: [['Watch your step in the Hollow.', 'The spores in the air can be disorienting.']] },
  { x: 70, y: 76, name: 'Toxin Watcher', sprite: 'stink_bug', dialogue: [['I monitor toxic gas levels near the entrance.', 'Some days are worse than others.']] },
  // === WANDERERS ===
  { x: 15, y: 40, name: 'Toxin Brewer', sprite: 'scorpion', dialogue: [['I brew antidotes from toxic mushrooms.', 'Ironic, is it not? Poison curing poison.']] },
  { x: 85, y: 40, name: 'Spore Light Keeper', sprite: 'firefly', dialogue: [['I mix bioluminescent spores into lanterns.', 'They glow for days without fading.']] },
  { x: 40, y: 48, name: 'Root Navigator', sprite: 'centipede', dialogue: [['I travel through the root tunnels beneath.', 'The mycelium whispers directions to those who listen.']] },
  { x: 60, y: 48, name: 'Mold Sculptor', sprite: 'jewel_beetle', dialogue: [['I sculpt art from living mold!', 'Beauty can be found in unexpected places.']] },
  { x: 90, y: 25, name: 'Spore Analyst', sprite: 'mantis', dialogue: [['I study Sporeblight\'s toxic emissions.', 'Each spore type has a unique signature.']] },
  { x: 10, y: 58, name: 'Mycelium Listener', sprite: 'cave_spider', dialogue: [['If you press your ear to the ground...', 'You can hear the mycelium network humming.']] },
  { x: 90, y: 58, name: 'Fungal Healer', sprite: 'caterpillar', dialogue: [['Certain fungi have incredible healing properties.', 'I cultivate them for the village apothecary.']] },
  { x: 50, y: 58, name: 'Bioluminescent Bug', sprite: 'glowworm', dialogue: [['My natural glow helps me navigate the dark tunnels.', 'The purple orb made us all glow brighter.']] },
  { x: 35, y: 25, name: 'Compost Turner', sprite: 'dung_beetle', dialogue: [['I turn the great compost heaps!', 'Nothing goes to waste in the Hollow.']] },
  { x: 65, y: 25, name: 'Spore Sorter', sprite: 'ant', dialogue: [['I sort and catalog every spore species.', 'There are over three hundred types in the Hollow alone!']] },
  { x: 15, y: 76, name: 'Night Watch', sprite: 'lantern_bug', dialogue: [['I patrol the Hollow at night with my lantern.', 'The glow shrooms dim after dark.']] },
  { x: 85, y: 76, name: 'Courier', sprite: 'fruit_fly', dialogue: [['Messages from Crystal Caverns!', 'They say Prismfang grows more aggressive.']] },
  { x: 42, y: 15, name: 'Mushroom Climber', sprite: 'flea', dialogue: [['I climb the tallest mushroom caps!', 'The view from the top is incredible.']] },
  { x: 58, y: 15, name: 'Rot Doctor', sprite: 'blow_fly', dialogue: [['I specialize in treating mushroom blight.', 'Sporeblight\'s corruption spreads like a disease.']] },
  { x: 30, y: 67, name: 'Underground Guide', sprite: 'cave_spider', dialogue: [['I guide travelers through the underground passages.', 'The root tunnels connect to other biomes.']] },
  { x: 80, y: 48, name: 'Enzyme Specialist', sprite: 'worm', dialogue: [['I study the digestive enzymes of fungi.', 'Fascinating stuff! They dissolve almost anything.']] },
], 'forest_crossroads');

defVillage('crystal_village', 'Crystal Caverns', 'crystal', 'prismfang', 'Prismfang', '#4ac8e8', [
  // === TOWN SQUARE ===
  { x: 44, y: 36, name: 'Crystal Miner', sprite: 'rhinoceros_beetle', dialogue: [['The crystals here amplify everything!', 'Puzzle order: RIGHT, LEFT, then CENTER.']] },
  { x: 56, y: 36, name: 'Gem Expert', sprite: 'click_beetle', dialogue: [['Prismfang reflects attacks with crystal armor!', 'Wait for her to drop guard between attacks.']] },
  { x: 50, y: 42, name: 'Light Weaver', sprite: 'morpho', dialogue: [['The cyan orb was the heart of our caverns.', 'Without it, the crystals grow dim and brittle.']] },
  { x: 50, y: 32, name: 'Crystal Tuner', sprite: 'cicada', dialogue: [['I tune the great crystals with my song.', 'The orb was the master tuning fork.']] },
  // === DEEP CAVERNS ===
  { x: 75, y: 10, name: 'Deep Miner', sprite: 'termite', dialogue: [['I found something strange deeper in the caves...', 'Defeat Prismfang and I can explore further.']] },
  { x: 25, y: 10, name: 'Prism Dancer', sprite: 'lacewing', dialogue: [['I dance in the light that the crystals refract!', 'Each color tells a different story.']] },
  { x: 50, y: 10, name: 'Mineral Sage', sprite: 'beetle_elder', dialogue: [['Each crystal frequency resonates differently.', 'Its loss threw everything out of tune.']] },
  { x: 85, y: 15, name: 'Polisher', sprite: 'jewel_beetle', dialogue: [['I keep the main crystals clean and bright.', 'A polished crystal shines ten times as far!']] },
  { x: 15, y: 15, name: 'Stalactite Spotter', sprite: 'cave_spider', dialogue: [['Watch for falling stalactites!', 'The cavern shifts when Prismfang moves around.']] },
  // === MARKET ===
  { x: 73, y: 38, name: 'Crystal Vendor', sprite: 'jewel_beetle', dialogue: [['Crystals for every purpose! Healing, light, power!', 'Without the orb, they slowly lose their charge.']] },
  { x: 76, y: 44, name: 'Geode Cracker', sprite: 'stag_beetle', dialogue: [['Crack open a geode and find treasure inside!', 'Some of the walls here hide coins too.']] },
  // === GARDEN ===
  { x: 24, y: 38, name: 'Crystal Gardener', sprite: 'springtail', dialogue: [['I cultivate living crystal formations.', 'They grow like plants but take centuries!']] },
  { x: 24, y: 44, name: 'Echo Listener', sprite: 'katydid', dialogue: [['Sound bounces beautifully off crystal walls.', 'I can hear the boss from all the way here...']] },
  // === CULTURE ===
  { x: 30, y: 58, name: 'Cave Painter', sprite: 'monarch', dialogue: [['I paint the cavern walls with mineral pigments.', 'The art has lasted thousands of seasons.']] },
  { x: 65, y: 58, name: 'Crystal Chronicler', sprite: 'silverfish', dialogue: [['I etch our history into crystal tablets.', 'They preserve better than any paper.']] },
  // === RESIDENTIAL ===
  { x: 48, y: 67, name: 'Stone Carver', sprite: 'pill_bug', dialogue: [['I carve stone furniture for the homes.', 'Crystal-embedded chairs are quite popular!']] },
  { x: 72, y: 67, name: 'Phosphor Mixer', sprite: 'glowworm', dialogue: [['I mix phosphorescent paints for path markers.', 'Even in total darkness, you can find your way.']] },
  // === OUTSKIRTS ===
  { x: 30, y: 76, name: 'Cavern Guard', sprite: 'stag_beetle', dialogue: [['Welcome to Crystal Caverns.', 'The light here is from the crystals, not the sun.']] },
  { x: 70, y: 76, name: 'Gem Courier', sprite: 'ant', dialogue: [['I transport precious gems between villages.', 'Dangerous work, but someone has to do it.']] },
  // === WANDERERS ===
  { x: 15, y: 40, name: 'Tunnel Mapper', sprite: 'centipede', dialogue: [['I map the cave systems beneath us.', 'There are tunnels deeper than anyone has explored.']] },
  { x: 85, y: 40, name: 'Ore Smelter', sprite: 'hercules_beetle', dialogue: [['I smelt raw crystal ore into pure gems.', 'The heat required is tremendous.']] },
  { x: 40, y: 48, name: 'Bat Caller', sprite: 'moth', dialogue: [['The cave bats are our friends!', 'They eat the pests that damage crystals.']] },
  { x: 60, y: 48, name: 'Steam Vent Watcher', sprite: 'flea', dialogue: [['Geothermal steam powers our village.', 'The vents must be monitored constantly.']] },
  { x: 90, y: 25, name: 'Seismologist', sprite: 'worm', dialogue: [['I monitor cavern vibrations.', 'Prismfang causes tremors when she is agitated.']] },
  { x: 10, y: 58, name: 'Mineral Collector', sprite: 'scarab', dialogue: [['I gather rare minerals from the deep veins.', 'Each one glitters like a tiny star.']] },
  { x: 90, y: 58, name: 'Light Reflector', sprite: 'morpho', dialogue: [['I position mirrors to reflect crystal light.', 'Natural illumination, no torches needed!']] },
  { x: 50, y: 58, name: 'Gem Polisher', sprite: 'ladybug', dialogue: [['I polish every gem until it sparkles.', 'Beauty is in the details!']] },
  { x: 35, y: 25, name: 'Vein Tracker', sprite: 'bark_beetle', dialogue: [['I follow crystal veins through the stone.', 'The best gems are always deeper.']] },
  { x: 65, y: 25, name: 'Stalagmite Sculptor', sprite: 'longhorn_beetle', dialogue: [['I carve stalagmites into decorative pillars.', 'Nature provides the form, I provide the finish.']] },
  { x: 15, y: 76, name: 'Dark Zone Patrol', sprite: 'firefly', dialogue: [['I patrol the unlit sections of the caverns.', 'My glow is the only defense against the dark.']] },
  { x: 85, y: 76, name: 'Surface Messenger', sprite: 'crane_fly', dialogue: [['I carry news to the surface villages.', 'The daylight always burns my eyes at first.']] },
  { x: 42, y: 15, name: 'Crystal Harmonist', sprite: 'cricket', dialogue: [['I play music on crystal instruments.', 'Each note makes the cavern walls sing back.']] },
  { x: 58, y: 15, name: 'Lava Flow Monitor', sprite: 'shield_bug', dialogue: [['I track the underground lava flows.', 'They heat our forges but must be respected.']] },
  { x: 30, y: 67, name: 'Gem Diver', sprite: 'diving_beetle', dialogue: [['I dive into the underground lakes for gems.', 'The deepest pools hide the rarest crystals.']] },
  { x: 80, y: 48, name: 'Vibration Reader', sprite: 'wolf_spider', dialogue: [['I feel vibrations through the stone floor.', 'Enemies approaching from the east — be ready.']] },
], 'forest_crossroads');

defVillage('shadow_village', 'Shadow Thicket', 'shadow', 'duskwing', 'Duskwing', '#6a4a8a', [
  // === TOWN SQUARE ===
  { x: 44, y: 36, name: 'Shadow Walker', sprite: 'tarantula', dialogue: [['The shadows here are alive...', 'Puzzle sequence: CENTER, RIGHT, then LEFT.']] },
  { x: 56, y: 36, name: 'Night Watcher', sprite: 'wolf_spider', dialogue: [['Duskwing commands the darkness itself.', 'She teleports — watch for the shadow before she strikes!']] },
  { x: 50, y: 42, name: 'Dusk Keeper', sprite: 'moth', dialogue: [['The violet orb holds back the deepest shadows.', 'Without it, this thicket will be consumed entirely.']] },
  { x: 50, y: 32, name: 'Shadow Counter', sprite: 'mite', dialogue: [['I count how many shadows move on their own.', 'The number grows larger each day.']] },
  // === DARK FOREST ===
  { x: 25, y: 10, name: 'Fading Moth', sprite: 'luna_moth', dialogue: [['My light grows weaker each day...', 'Please, defeat Duskwing and restore the orb.']] },
  { x: 75, y: 10, name: 'Shade Weaver', sprite: 'garden_spider', dialogue: [['I weave shadow silk for clothing and shelter.', 'It keeps us hidden from the worst creatures.']] },
  { x: 50, y: 10, name: 'Twilight Scholar', sprite: 'beetle_elder', dialogue: [['I study the boundary between light and dark.', 'The orb must be restored to fix the balance.']] },
  { x: 85, y: 15, name: 'Eclipse Moth', sprite: 'atlas_moth', dialogue: [['My wings block out even the faintest light.', 'Useful for hiding from predators.']] },
  { x: 15, y: 15, name: 'Shadow Child', sprite: 'springtail', dialogue: [['I was born in the thicket. The shadows are my friends.', 'But even I can feel them growing... hungry.']] },
  // === MARKET ===
  { x: 73, y: 38, name: 'Dark Herb Seller', sprite: 'caterpillar', dialogue: [['Night-blooming herbs! Rare and potent!', 'They only grow in the deepest shadows.']] },
  { x: 76, y: 44, name: 'Shadow Silk Trader', sprite: 'orb_weaver', dialogue: [['Shadow silk cloaks! Near-invisible in the dark!', 'Protection against the creatures of the thicket.']] },
  // === GARDEN ===
  { x: 24, y: 38, name: 'Gloom Gardener', sprite: 'worm', dialogue: [['Night-blooming flowers grow in the thicket.', 'They are hauntingly beautiful.']] },
  { x: 24, y: 44, name: 'Nightmare Catcher', sprite: 'orb_weaver', dialogue: [['I weave nightmare catchers to protect the sleeping.', 'The dark dreams have grown worse lately.']] },
  // === CULTURE ===
  { x: 30, y: 58, name: 'Bone Carver', sprite: 'earwig', dialogue: [['I carve protective totems from old wood.', 'They ward off the deeper shadows.']] },
  { x: 65, y: 58, name: 'Shadow Historian', sprite: 'silverfish', dialogue: [['I record history in invisible ink.', 'Only those who know the trick can read it.']] },
  // === RESIDENTIAL ===
  { x: 48, y: 67, name: 'Candle Maker', sprite: 'bee', dialogue: [['I make candles from shadow wax.', 'They burn with a gentle violet flame.']] },
  { x: 72, y: 67, name: 'Dream Reader', sprite: 'luna_moth', dialogue: [['I interpret the dreams of the villagers.', 'Lately, all dreams lead to darkness.']] },
  // === OUTSKIRTS ===
  { x: 30, y: 76, name: 'Thicket Guard', sprite: 'stag_beetle', dialogue: [['Enter carefully. The shadows play tricks.', 'Stay near the light sources when you can.']] },
  { x: 70, y: 76, name: 'Mist Caller', sprite: 'damselfly', dialogue: [['I summon protective mists around the village.', 'It confuses the shadow creatures.']] },
  // === WANDERERS ===
  { x: 15, y: 40, name: 'Dark Alchemist', sprite: 'scorpion', dialogue: [['I brew potions from shadow essence.', 'Handle with extreme care.']] },
  { x: 85, y: 40, name: 'Whisper Listener', sprite: 'will_o_wisp', dialogue: [['I listen to what the shadows whisper.', 'They speak of the Hollow King atop the Great Tree...']] },
  { x: 40, y: 48, name: 'Candle Keeper', sprite: 'lantern_bug', dialogue: [['I maintain the last candles in the thicket.', 'Each candle is a small act of defiance.']] },
  { x: 60, y: 48, name: 'Grave Tender', sprite: 'woodlouse', dialogue: [['I tend the memorial grove for the fallen.', 'Many brave souls lost to the darkness.']] },
  { x: 90, y: 25, name: 'Void Gazer', sprite: 'cave_spider', dialogue: [['I stare into the void to understand it.', 'The void stares back, but I do not flinch.']] },
  { x: 10, y: 58, name: 'Dusk Forager', sprite: 'tick', dialogue: [['I forage for shadow berries at twilight.', 'They only ripen when darkness falls.']] },
  { x: 90, y: 58, name: 'Dark Courier', sprite: 'flea', dialogue: [['I carry messages through the shadow paths.', 'Speed is survival in the thicket.']] },
  { x: 50, y: 58, name: 'Umbra Weaver', sprite: 'crab_spider', dialogue: [['I weave darkness into physical fabric.', 'Shadow cloth protects against the cold of the void.']] },
  { x: 35, y: 25, name: 'Twilight Singer', sprite: 'cricket', dialogue: [['I sing at the boundary of light and dark.', 'My songs hold back the shadows for a while.']] },
  { x: 65, y: 25, name: 'Phantom Tracker', sprite: 'wolf_spider', dialogue: [['I track the shadow beasts that roam the thicket.', 'They move in patterns, predictable if you study them.']] },
  { x: 15, y: 76, name: 'Night Patrol', sprite: 'firefly', dialogue: [['I patrol the village borders after dark.', 'My light is a beacon for lost travelers.']] },
  { x: 85, y: 76, name: 'Village Courier', sprite: 'hover_fly', dialogue: [['Messages from Mushroom Hollow!', 'They say Sporeblight\'s corruption is spreading.']] },
  { x: 42, y: 15, name: 'Shadow Puppeteer', sprite: 'walking_stick', dialogue: [['I control shadows for entertainment!', 'But sometimes the shadows refuse to obey...']] },
  { x: 58, y: 15, name: 'Darkness Measurer', sprite: 'boxelder_bug', dialogue: [['I measure the depth of darkness daily.', 'It grows incrementally but constantly.']] },
  { x: 30, y: 67, name: 'Gloom Spider', sprite: 'tarantula', dialogue: [['I am not scary. I protect the village homes.', 'My webs catch shadow parasites before they enter.']] },
  { x: 80, y: 48, name: 'Void Researcher', sprite: 'praying_mantis', dialogue: [['I study what lies beyond the shadows.', 'The orb kept its gaze at bay.']] },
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
  const maxX = G.area.w * TILE - canvas.width, maxY = G.area.h * TILE - canvas.height;
  G.camera.x = maxX < 0 ? maxX / 2 : clamp(G.camera.x, 0, maxX);
  G.camera.y = maxY < 0 ? maxY / 2 : clamp(G.camera.y, 0, maxY);
}

// ============================================================
// ENVIRONMENT DECORATIONS (3D trees, rocks, bushes)
// ============================================================
// ============================================================
// ENHANCED ENVIRONMENT DECORATIONS — 3D MASTERPIECE SYSTEM
// ============================================================
let envDecorations = [];

const DECO_TYPES = [
  'tree','dead_tree','pine','willow','palm','mushroom','giant_mushroom','crystal','crystal_cluster',
  'flower','flower_patch','tall_grass_tuft','fern','vine','moss_rock','boulder','rock_pile',
  'stump','log','bush','berry_bush','cactus','coral','seaweed','lily_pad','cattail','reed',
  'stalagmite','stalactite','web','cocoon','egg_sac','lantern','torch','sign','well',
  'fountain','statue','grave','tombstone','barrel','crate','pot','campfire','tent',
  'flag','banner','shrine','totem','pillar','arch','bridge_post','dock_plank',
  'sunflower','orchid','venus_trap','biolum_shroom','shadow_wisp','ember_plant',
  'ice_crystal','sand_rose','petrified_tree','hanging_moss','root_arch','hollow_log'
];

function generateDecorations() {
  envDecorations = [];
  if (!G.area) return;
  const a = G.area;
  const th = a.theme;
  const w = a.w, h = a.h;
  const density = 0.22;
  const seed = (a.id || '').charCodeAt(0) || 42;

  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const tile = a.tiles[ty * w + tx];
      if (tile === 1 || tile === 2) continue;
      const n = noiseAt(tx + seed, ty + seed);
      if (n > density) continue;
      const n2 = noiseAt(tx * 3 + seed, ty * 3 + seed);
      const n3 = noiseAt(tx * 7, ty * 7);
      const px = tx * TILE + TILE / 2 + (n2 - 0.5) * TILE * 0.6;
      const py = ty * TILE + TILE / 2 + (n3 - 0.5) * TILE * 0.6;

      let type;
      const roll = hashf(tx + seed * 3, ty + seed * 7);

      if (th === 'forest' || th === 'treetop') {
        if (roll < 0.12) type = 'tree';
        else if (roll < 0.17) type = 'pine';
        else if (roll < 0.21) type = 'willow';
        else if (roll < 0.26) type = 'fern';
        else if (roll < 0.32) type = 'bush';
        else if (roll < 0.36) type = 'flower';
        else if (roll < 0.40) type = 'tall_grass_tuft';
        else if (roll < 0.44) type = 'moss_rock';
        else if (roll < 0.47) type = 'stump';
        else if (roll < 0.50) type = 'log';
        else if (roll < 0.53) type = 'berry_bush';
        else if (roll < 0.55) type = 'mushroom';
        else if (roll < 0.57) type = 'hanging_moss';
        else if (roll < 0.59) type = 'root_arch';
        else if (roll < 0.61) type = 'hollow_log';
        else if (roll < 0.63) type = 'flower_patch';
        else if (roll < 0.65) type = 'vine';
        else type = 'tall_grass_tuft';
      } else if (th === 'mushroom') {
        if (roll < 0.15) type = 'giant_mushroom';
        else if (roll < 0.28) type = 'mushroom';
        else if (roll < 0.35) type = 'biolum_shroom';
        else if (roll < 0.42) type = 'moss_rock';
        else if (roll < 0.48) type = 'fern';
        else if (roll < 0.53) type = 'vine';
        else if (roll < 0.57) type = 'cocoon';
        else if (roll < 0.60) type = 'web';
        else if (roll < 0.63) type = 'log';
        else type = 'tall_grass_tuft';
      } else if (th === 'crystal') {
        if (roll < 0.18) type = 'crystal';
        else if (roll < 0.30) type = 'crystal_cluster';
        else if (roll < 0.38) type = 'stalagmite';
        else if (roll < 0.44) type = 'boulder';
        else if (roll < 0.50) type = 'rock_pile';
        else if (roll < 0.54) type = 'ice_crystal';
        else if (roll < 0.58) type = 'moss_rock';
        else if (roll < 0.62) type = 'flower';
        else type = 'tall_grass_tuft';
      } else if (th === 'underwater') {
        if (roll < 0.15) type = 'coral';
        else if (roll < 0.28) type = 'seaweed';
        else if (roll < 0.36) type = 'lily_pad';
        else if (roll < 0.42) type = 'reed';
        else if (roll < 0.48) type = 'cattail';
        else if (roll < 0.53) type = 'boulder';
        else if (roll < 0.57) type = 'biolum_shroom';
        else if (roll < 0.61) type = 'shell';
        else type = 'seaweed';
      } else if (th === 'shadow') {
        if (roll < 0.14) type = 'dead_tree';
        else if (roll < 0.22) type = 'shadow_wisp';
        else if (roll < 0.30) type = 'grave';
        else if (roll < 0.36) type = 'tombstone';
        else if (roll < 0.42) type = 'web';
        else if (roll < 0.48) type = 'cocoon';
        else if (roll < 0.53) type = 'petrified_tree';
        else if (roll < 0.57) type = 'stump';
        else if (roll < 0.60) type = 'ember_plant';
        else type = 'tall_grass_tuft';
      } else if (th === 'desert' || th === 'hill') {
        if (roll < 0.12) type = 'cactus';
        else if (roll < 0.22) type = 'boulder';
        else if (roll < 0.30) type = 'rock_pile';
        else if (roll < 0.36) type = 'sand_rose';
        else if (roll < 0.42) type = 'dead_tree';
        else if (roll < 0.47) type = 'bush';
        else if (roll < 0.52) type = 'tall_grass_tuft';
        else if (roll < 0.56) type = 'flower';
        else type = 'tall_grass_tuft';
      } else if (th === 'greattree') {
        if (roll < 0.14) type = 'root_arch';
        else if (roll < 0.24) type = 'hanging_moss';
        else if (roll < 0.32) type = 'vine';
        else if (roll < 0.40) type = 'fern';
        else if (roll < 0.46) type = 'mushroom';
        else if (roll < 0.52) type = 'flower';
        else if (roll < 0.56) type = 'moss_rock';
        else if (roll < 0.60) type = 'hollow_log';
        else type = 'tall_grass_tuft';
      } else {
        if (roll < 0.12) type = 'tree';
        else if (roll < 0.20) type = 'bush';
        else if (roll < 0.30) type = 'flower';
        else if (roll < 0.38) type = 'boulder';
        else if (roll < 0.46) type = 'tall_grass_tuft';
        else if (roll < 0.52) type = 'fern';
        else type = 'tall_grass_tuft';
      }

      const size = 0.7 + n2 * 0.65;
      envDecorations.push({
        x: px, y: py, type, size,
        variant: Math.floor(n3 * 5),
        sway: hashf(tx * 11, ty * 13),
        hueShift: (hashf(tx * 17, ty * 19) - 0.5) * 20,
      });
    }
  }
  envDecorations.sort((a, b) => a.y - b.y);
}

function renderDecoration(d) {
  const sx = d.x - G.camera.x, sy = d.y - G.camera.y;
  if (sx < -80 || sx > canvas.width + 80 || sy < -80 || sy > canvas.height + 80) return;

  const time = G.time;
  const th = G.area ? G.area.theme : 'forest';
  const t = THEMES[th] || THEMES.forest;
  const sz = (d.size || 1) * TILE;
  const sway = Math.sin(time * 1.5 + d.sway * 10) * 2.5 * (d.size || 1);
  const hue = d.hueShift || 0;
  const PI2 = Math.PI * 2;
  const PI = Math.PI;

  ctx.save();
  ctx.translate(sx, sy);

  // Universal cast shadow for all decorations
  {
    const shR = sz * 0.5;
    const shOffX = LIGHT_DIR_X * sz * 0.4;
    const shOffY = LIGHT_DIR_Y * sz * 0.3;
    const shGrad = ctx.createRadialGradient(shOffX, shOffY + 4, 0, shOffX, shOffY + 4, shR);
    shGrad.addColorStop(0, 'rgba(0,0,0,0.18)');
    shGrad.addColorStop(0.6, 'rgba(0,0,0,0.08)');
    shGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath(); ctx.ellipse(shOffX, shOffY + 4, shR, shR * 0.35, 0.15, 0, PI2); ctx.fill();
  }

  switch (d.type) {
    case 'tree': {
      const trunkH = sz * 1.6;
      const canopyR = sz * 0.9;
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath(); ctx.ellipse(4, 6, canopyR * 0.8, canopyR * 0.25, 0.1, 0, PI2); ctx.fill();
      // Trunk with bark texture gradient
      const tGrad = ctx.createLinearGradient(-sz * 0.12, 0, sz * 0.12, 0);
      tGrad.addColorStop(0, '#3a2510');
      tGrad.addColorStop(0.3, '#5a3a1a');
      tGrad.addColorStop(0.5, '#6a4a22');
      tGrad.addColorStop(0.7, '#5a3a1a');
      tGrad.addColorStop(1, '#3a2510');
      ctx.fillStyle = tGrad;
      ctx.fillRect(-sz * 0.12, -trunkH + canopyR * 0.5, sz * 0.24, trunkH - canopyR * 0.3);
      // Bark lines
      ctx.strokeStyle = 'rgba(30,18,8,0.3)';
      ctx.lineWidth = 0.5;
      for (let bi = 0; bi < 6; bi++) {
        const by = -trunkH + canopyR * 0.5 + bi * (trunkH - canopyR * 0.3) / 6;
        ctx.beginPath(); ctx.moveTo(-sz * 0.1, by); ctx.lineTo(-sz * 0.08 + Math.sin(bi) * 2, by + 4); ctx.stroke();
      }
      // Roots at base
      for (let ri = 0; ri < 3; ri++) {
        const ra = -0.8 + ri * 0.8;
        ctx.strokeStyle = '#4a3018';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(ra) * sz * 0.3, 2, Math.cos(ra) * sz * 0.4, 5); ctx.stroke();
      }
      // Canopy layers (3 overlapping circles for depth)
      const canopyY = -trunkH + canopyR * 0.3;
      for (let layer = 0; layer < 3; layer++) {
        const layerR = canopyR * (1.1 - layer * 0.15);
        const lox = layer * 1.5 - 1.5 + sway * (layer * 0.3 + 0.4);
        const loy = canopyY + layer * 2;
        const layerGrad = ctx.createRadialGradient(lox - 2, loy - 3, 1, lox, loy, layerR);
        const g = clamp(90 + hue + layer * 15, 40, 180);
        layerGrad.addColorStop(0, `rgb(${60 + layer * 10},${g + 30},${30 + layer * 5})`);
        layerGrad.addColorStop(0.4, `rgb(${40 + layer * 8},${g},${20 + layer * 3})`);
        layerGrad.addColorStop(0.8, `rgb(${25 + layer * 5},${g - 25},${12})`);
        layerGrad.addColorStop(1, `rgb(${18},${g - 40},${8})`);
        ctx.fillStyle = layerGrad;
        ctx.beginPath(); ctx.arc(lox, loy, layerR, 0, PI2); ctx.fill();
      }
      // Leaf highlight
      ctx.fillStyle = 'rgba(140,200,80,0.08)';
      ctx.beginPath(); ctx.arc(sway - 3, canopyY - 4, canopyR * 0.5, 0, PI2); ctx.fill();
      // Canopy outline
      ctx.strokeStyle = 'rgba(20,40,10,0.2)';
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.arc(sway, canopyY, canopyR, 0, PI2); ctx.stroke();
      break;
    }

    case 'pine': {
      const treeH = sz * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath(); ctx.ellipse(3, 5, sz * 0.4, sz * 0.12, 0.1, 0, PI2); ctx.fill();
      // Trunk
      ctx.fillStyle = '#4a2a12';
      ctx.fillRect(-sz * 0.07, -treeH * 0.3, sz * 0.14, treeH * 0.35);
      // 4 tier triangle canopy
      for (let tier = 0; tier < 4; tier++) {
        const tierY = -treeH * 0.25 - tier * treeH * 0.2;
        const tierW = sz * (0.55 - tier * 0.1);
        const tierH = treeH * 0.28;
        const tGrad = ctx.createLinearGradient(0, tierY, 0, tierY - tierH);
        const green = clamp(60 + hue, 20, 120);
        tGrad.addColorStop(0, `rgb(${25},${green + 20},${15})`);
        tGrad.addColorStop(0.5, `rgb(${20},${green},${10})`);
        tGrad.addColorStop(1, `rgb(${15},${green - 15},${8})`);
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.moveTo(-tierW + sway * (tier + 1) * 0.15, tierY);
        ctx.lineTo(sway * (tier + 1) * 0.2, tierY - tierH);
        ctx.lineTo(tierW + sway * (tier + 1) * 0.15, tierY);
        ctx.closePath(); ctx.fill();
        // Snow cap or highlight
        ctx.strokeStyle = 'rgba(200,220,180,0.1)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(-tierW * 0.3 + sway * 0.1, tierY - tierH * 0.6);
        ctx.lineTo(sway * 0.15, tierY - tierH);
        ctx.lineTo(tierW * 0.3 + sway * 0.1, tierY - tierH * 0.6);
        ctx.stroke();
      }
      break;
    }

    case 'willow': {
      const treeH = sz * 1.5;
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.beginPath(); ctx.ellipse(3, 5, sz * 0.7, sz * 0.2, 0.08, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a4020';
      ctx.fillRect(-sz * 0.1, -treeH * 0.5, sz * 0.2, treeH * 0.55);
      // Canopy
      const canopyGrad = ctx.createRadialGradient(0, -treeH * 0.5, 2, 0, -treeH * 0.4, sz * 0.6);
      canopyGrad.addColorStop(0, `rgb(${50 + hue},${100 + hue},${35})`);
      canopyGrad.addColorStop(1, `rgb(${30},${70 + hue},${20})`);
      ctx.fillStyle = canopyGrad;
      ctx.beginPath(); ctx.arc(0, -treeH * 0.45, sz * 0.55, 0, PI2); ctx.fill();
      // Hanging fronds (8-12 drooping curves)
      for (let fi = 0; fi < 10; fi++) {
        const fa = (fi / 10) * PI2;
        const fx = Math.cos(fa) * sz * 0.5;
        const fy = -treeH * 0.45 + Math.sin(fa) * sz * 0.3;
        const frondSway = Math.sin(time * 1.2 + fi * 0.5) * 3;
        ctx.strokeStyle = `rgba(${50 + hue},${90 + hue},${30},0.5)`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(fx + frondSway, fy + sz * 0.5, fx + frondSway * 1.5, fy + sz * 0.9);
        ctx.stroke();
      }
      break;
    }

    case 'dead_tree': {
      const treeH = sz * 1.4;
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.beginPath(); ctx.ellipse(2, 4, sz * 0.3, sz * 0.1, 0, 0, PI2); ctx.fill();
      const tGrad = ctx.createLinearGradient(-sz * 0.1, 0, sz * 0.1, 0);
      tGrad.addColorStop(0, '#2a1a0a');
      tGrad.addColorStop(0.5, '#4a3018');
      tGrad.addColorStop(1, '#2a1a0a');
      ctx.fillStyle = tGrad;
      ctx.fillRect(-sz * 0.1, -treeH, sz * 0.2, treeH);
      // Bare branches
      ctx.strokeStyle = '#3a2510';
      ctx.lineWidth = 1.5;
      for (let bi = 0; bi < 5; bi++) {
        const by = -treeH + bi * treeH * 0.18;
        const side = bi % 2 === 0 ? -1 : 1;
        const bLen = sz * 0.4 + Math.sin(bi * 1.3) * sz * 0.15;
        ctx.beginPath(); ctx.moveTo(0, by);
        ctx.quadraticCurveTo(side * bLen * 0.5, by - 4, side * bLen, by - 2 + Math.sin(bi) * 3);
        ctx.stroke();
        // Sub-branches
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(side * bLen * 0.6, by - 3);
        ctx.lineTo(side * bLen * 0.8, by - 8); ctx.stroke();
        ctx.lineWidth = 1.5;
      }
      break;
    }

    case 'mushroom': {
      const mh = sz * 0.5;
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(1, 3, sz * 0.2, sz * 0.06, 0, 0, PI2); ctx.fill();
      // Stem
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(-sz * 0.04, -mh, sz * 0.08, mh);
      // Cap
      const capGrad = ctx.createRadialGradient(0, -mh - 1, 0, 0, -mh, sz * 0.2);
      capGrad.addColorStop(0, `rgb(${clamp(200 + hue, 100, 255)},${clamp(80 + hue * 0.5, 30, 180)},${60})`);
      capGrad.addColorStop(0.6, `rgb(${clamp(170 + hue, 80, 230)},${clamp(60 + hue * 0.3, 20, 150)},${45})`);
      capGrad.addColorStop(1, `rgb(${clamp(140 + hue, 60, 200)},${clamp(40 + hue * 0.2, 10, 120)},${30})`);
      ctx.fillStyle = capGrad;
      ctx.beginPath(); ctx.ellipse(0, -mh, sz * 0.2, sz * 0.12, 0, PI, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, -mh, sz * 0.2, sz * 0.05, 0, 0, PI); ctx.fill();
      // Spots
      ctx.fillStyle = 'rgba(255,255,220,0.3)';
      ctx.beginPath(); ctx.arc(-sz * 0.06, -mh - sz * 0.06, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(sz * 0.08, -mh - sz * 0.04, 1, 0, PI2); ctx.fill();
      // Gills under cap
      ctx.strokeStyle = 'rgba(180,160,120,0.2)';
      ctx.lineWidth = 0.3;
      for (let gi = 0; gi < 5; gi++) {
        const gx = -sz * 0.14 + gi * sz * 0.07;
        ctx.beginPath(); ctx.moveTo(gx, -mh); ctx.lineTo(gx, -mh + sz * 0.04); ctx.stroke();
      }
      break;
    }

    case 'giant_mushroom': {
      const mh = sz * 1.2;
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath(); ctx.ellipse(3, 5, sz * 0.5, sz * 0.15, 0.05, 0, PI2); ctx.fill();
      // Thick stem
      const stemGrad = ctx.createLinearGradient(-sz * 0.15, 0, sz * 0.15, 0);
      stemGrad.addColorStop(0, '#c8b898');
      stemGrad.addColorStop(0.5, '#e8dcc8');
      stemGrad.addColorStop(1, '#c8b898');
      ctx.fillStyle = stemGrad;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.12, 0); ctx.quadraticCurveTo(-sz * 0.15, -mh * 0.5, -sz * 0.1, -mh * 0.65);
      ctx.lineTo(sz * 0.1, -mh * 0.65); ctx.quadraticCurveTo(sz * 0.15, -mh * 0.5, sz * 0.12, 0);
      ctx.closePath(); ctx.fill();
      // Massive cap with 3D gradient
      const capGrad = ctx.createRadialGradient(-sz * 0.1, -mh - 2, 1, 0, -mh * 0.65, sz * 0.5);
      capGrad.addColorStop(0, `rgb(${clamp(220 + hue, 120, 255)},${clamp(100 + hue * 0.5, 40, 200)},${80})`);
      capGrad.addColorStop(0.4, `rgb(${clamp(190 + hue, 100, 240)},${clamp(70 + hue * 0.3, 25, 170)},${55})`);
      capGrad.addColorStop(0.8, `rgb(${clamp(150 + hue, 70, 210)},${clamp(45 + hue * 0.2, 15, 140)},${35})`);
      capGrad.addColorStop(1, `rgb(${clamp(120 + hue, 50, 180)},${clamp(30 + hue * 0.1, 10, 110)},${25})`);
      ctx.fillStyle = capGrad;
      ctx.beginPath(); ctx.ellipse(0, -mh * 0.65, sz * 0.5, sz * 0.25, 0, PI, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, -mh * 0.65, sz * 0.5, sz * 0.1, 0, 0, PI); ctx.fill();
      // Large spots on cap
      for (let si = 0; si < 5; si++) {
        const sx2 = (hashf(si, d.variant || 0) - 0.5) * sz * 0.6;
        const sy2 = -mh * 0.65 - sz * 0.08 - hashf(si, (d.variant || 0) + 10) * sz * 0.12;
        const spotR = 2 + hashf(si, (d.variant || 0) + 20) * 2;
        ctx.fillStyle = 'rgba(255,255,220,0.25)';
        ctx.beginPath(); ctx.arc(sx2, sy2, spotR, 0, PI2); ctx.fill();
      }
      // Gills
      ctx.strokeStyle = 'rgba(180,160,120,0.15)';
      ctx.lineWidth = 0.5;
      for (let gi = 0; gi < 10; gi++) {
        const gx = -sz * 0.4 + gi * sz * 0.09;
        ctx.beginPath(); ctx.moveTo(gx, -mh * 0.65); ctx.lineTo(gx * 0.6, -mh * 0.65 + sz * 0.08); ctx.stroke();
      }
      // Bioluminescent glow
      if (th === 'mushroom') {
        const glow = ctx.createRadialGradient(0, -mh * 0.65, sz * 0.1, 0, -mh * 0.65, sz * 0.6);
        glow.addColorStop(0, `rgba(${clamp(180 + hue, 100, 255)},${clamp(220 + hue * 0.5, 150, 255)},${clamp(120 + hue, 60, 200)},${0.08 + Math.sin(time * 2 + d.sway * 5) * 0.03})`);
        glow.addColorStop(1, 'rgba(180,220,120,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(-sz * 0.6, -mh - sz * 0.3, sz * 1.2, sz * 0.8);
      }
      break;
    }

    case 'biolum_shroom': {
      const mh = sz * 0.6;
      ctx.fillStyle = '#d8c8a8';
      ctx.fillRect(-sz * 0.03, -mh, sz * 0.06, mh);
      const glowColor = d.variant % 3 === 0 ? [80, 200, 255] : d.variant % 3 === 1 ? [180, 80, 255] : [80, 255, 120];
      const capGrad = ctx.createRadialGradient(0, -mh, 1, 0, -mh, sz * 0.18);
      capGrad.addColorStop(0, `rgb(${glowColor[0] + 40},${glowColor[1] + 40},${glowColor[2] + 40})`);
      capGrad.addColorStop(1, `rgb(${glowColor[0] - 20},${glowColor[1] - 20},${glowColor[2] - 20})`);
      ctx.fillStyle = capGrad;
      ctx.beginPath(); ctx.ellipse(0, -mh, sz * 0.18, sz * 0.1, 0, PI, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, -mh, sz * 0.18, sz * 0.04, 0, 0, PI); ctx.fill();
      // Glow aura
      const pulse = 0.06 + Math.sin(time * 2.5 + d.sway * 8) * 0.025;
      const aura = ctx.createRadialGradient(0, -mh, 2, 0, -mh, sz * 0.5);
      aura.addColorStop(0, `rgba(${glowColor[0]},${glowColor[1]},${glowColor[2]},${pulse})`);
      aura.addColorStop(1, `rgba(${glowColor[0]},${glowColor[1]},${glowColor[2]},0)`);
      ctx.fillStyle = aura;
      ctx.fillRect(-sz * 0.5, -mh - sz * 0.4, sz, sz * 0.8);
      break;
    }

    case 'crystal':
    case 'ice_crystal': {
      const ch = sz * 0.8;
      const isIce = d.type === 'ice_crystal';
      const baseColor = isIce ? [160, 200, 240] : [clamp(140 + hue, 60, 255), clamp(80 + hue * 0.5, 30, 200), clamp(200 - hue, 80, 255)];
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(2, 3, sz * 0.2, sz * 0.06, 0, 0, PI2); ctx.fill();
      // Main crystal shard
      const cGrad = ctx.createLinearGradient(-sz * 0.08, 0, sz * 0.08, -ch);
      cGrad.addColorStop(0, `rgba(${baseColor[0] - 30},${baseColor[1] - 30},${baseColor[2] - 20},0.8)`);
      cGrad.addColorStop(0.5, `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},0.6)`);
      cGrad.addColorStop(1, `rgba(${baseColor[0] + 30},${baseColor[1] + 30},${baseColor[2] + 20},0.5)`);
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.08, 0); ctx.lineTo(-sz * 0.03, -ch); ctx.lineTo(sz * 0.03, -ch);
      ctx.lineTo(sz * 0.08, 0); ctx.closePath(); ctx.fill();
      // Facet edge
      ctx.strokeStyle = `rgba(${baseColor[0] + 50},${baseColor[1] + 50},${baseColor[2] + 40},0.3)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -ch); ctx.stroke();
      // Specular
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.moveTo(-sz * 0.04, -ch * 0.3);
      ctx.lineTo(-sz * 0.01, -ch * 0.8); ctx.lineTo(0, -ch * 0.3); ctx.closePath(); ctx.fill();
      // Smaller side crystal
      ctx.save(); ctx.translate(sz * 0.06, -sz * 0.1); ctx.rotate(0.4);
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.04, 0); ctx.lineTo(-sz * 0.01, -ch * 0.5);
      ctx.lineTo(sz * 0.01, -ch * 0.5); ctx.lineTo(sz * 0.04, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
      // Sparkle
      const sparkle = Math.sin(time * 3 + d.sway * 10) * 0.5 + 0.5;
      ctx.fillStyle = `rgba(255,255,255,${sparkle * 0.3})`;
      ctx.beginPath(); ctx.arc(-sz * 0.02, -ch * 0.6, 1.5, 0, PI2); ctx.fill();
      break;
    }

    case 'crystal_cluster': {
      const ch = sz * 0.6;
      for (let ci = 0; ci < 4; ci++) {
        const cx = (ci - 1.5) * sz * 0.12;
        const cch = ch * (0.6 + hashf(ci, d.variant || 0) * 0.5);
        const angle = (ci - 1.5) * 0.15;
        const hueOff = ci * 20;
        ctx.save(); ctx.translate(cx, 0); ctx.rotate(angle);
        const baseColor = [clamp(140 + hue + hueOff, 60, 255), clamp(80 + hue * 0.3 + hueOff * 0.3, 30, 200), clamp(200 - hue + hueOff * 0.5, 80, 255)];
        ctx.fillStyle = `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},0.6)`;
        ctx.beginPath();
        ctx.moveTo(-sz * 0.04, 0); ctx.lineTo(0, -cch); ctx.lineTo(sz * 0.04, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(${baseColor[0] + 40},${baseColor[1] + 40},${baseColor[2] + 30},0.3)`;
        ctx.lineWidth = 0.4;
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'flower':
    case 'sunflower':
    case 'orchid': {
      const fh = sz * 0.35;
      // Stem
      ctx.strokeStyle = '#3a7a2a';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sway * 0.3, -fh * 0.5, sway * 0.5, -fh); ctx.stroke();
      // Petals
      const petalCount = d.type === 'sunflower' ? 12 : d.type === 'orchid' ? 5 : 6;
      const colors = d.type === 'orchid' ? [[200, 80, 180], [220, 100, 200]] :
        d.type === 'sunflower' ? [[240, 200, 40], [220, 180, 20]] :
        d.variant % 4 === 0 ? [[240, 80, 80], [220, 60, 60]] :
        d.variant % 4 === 1 ? [[240, 200, 80], [220, 180, 60]] :
        d.variant % 4 === 2 ? [[180, 80, 240], [160, 60, 220]] :
        [[240, 180, 200], [220, 160, 180]];
      const fx = sway * 0.5, fy = -fh;
      for (let pi = 0; pi < petalCount; pi++) {
        const pa = pi * PI2 / petalCount + time * 0.2;
        const pr = sz * 0.12;
        ctx.fillStyle = `rgb(${colors[0][0]},${colors[0][1]},${colors[0][2]})`;
        ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * pr, fy + Math.sin(pa) * pr * 0.6, sz * 0.06, sz * 0.03, pa, 0, PI2); ctx.fill();
      }
      // Center
      ctx.fillStyle = d.type === 'sunflower' ? '#6a4a10' : '#ffa040';
      ctx.beginPath(); ctx.arc(fx, fy, sz * 0.04, 0, PI2); ctx.fill();
      break;
    }

    case 'flower_patch': {
      for (let fi = 0; fi < 5; fi++) {
        const fpx = (hashf(fi, d.variant || 0) - 0.5) * sz * 0.6;
        const fpy = (hashf(fi, (d.variant || 0) + 10) - 0.5) * sz * 0.3;
        const fcolor = fi % 3 === 0 ? '#e06060' : fi % 3 === 1 ? '#e0c040' : '#c060e0';
        ctx.strokeStyle = '#3a7a2a';
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(fpx, fpy); ctx.lineTo(fpx + sway * 0.2, fpy - sz * 0.15); ctx.stroke();
        ctx.fillStyle = fcolor;
        ctx.beginPath(); ctx.arc(fpx + sway * 0.2, fpy - sz * 0.15, 2, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'tall_grass_tuft': {
      const bladeCount = 5 + (d.variant || 0);
      for (let bi = 0; bi < bladeCount; bi++) {
        const bx = (bi - bladeCount / 2) * 2;
        const bh = sz * (0.25 + hashf(bi, d.variant || 0) * 0.2);
        const bSway = Math.sin(time * 1.8 + bi * 0.5 + d.sway * 6) * 3;
        const green = clamp(80 + hue + bi * 5, 40, 160);
        ctx.strokeStyle = `rgb(${40 + bi * 3},${green},${25 + bi * 2})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(bx, 0);
        ctx.quadraticCurveTo(bx + bSway * 0.3, -bh * 0.5, bx + bSway, -bh);
        ctx.stroke();
      }
      break;
    }

    case 'fern': {
      const fh = sz * 0.5;
      ctx.strokeStyle = `rgb(${40 + hue},${clamp(90 + hue, 50, 160)},${30})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sway * 0.4, -fh * 0.6, sway * 0.6, -fh); ctx.stroke();
      // Fronds
      for (let fi = 0; fi < 6; fi++) {
        const ft = 0.15 + fi * 0.14;
        const fx = lerp(0, sway * 0.6, ft);
        const fy = lerp(0, -fh, ft);
        const side = fi % 2 === 0 ? -1 : 1;
        ctx.strokeStyle = `rgba(${50 + hue},${clamp(100 + hue, 60, 170)},${35},0.6)`;
        ctx.lineWidth = 0.6;
        const frondSway = Math.sin(time * 1.5 + fi * 0.8 + d.sway * 5) * 2;
        ctx.beginPath(); ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(fx + side * sz * 0.15 + frondSway, fy - sz * 0.03, fx + side * sz * 0.25 + frondSway, fy + sz * 0.02);
        ctx.stroke();
      }
      break;
    }

    case 'bush':
    case 'berry_bush': {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(2, 3, sz * 0.3, sz * 0.08, 0, 0, PI2); ctx.fill();
      const bGrad = ctx.createRadialGradient(-2 + sway * 0.2, -sz * 0.2, 1, sway * 0.1, -sz * 0.1, sz * 0.3);
      const green = clamp(80 + hue, 40, 150);
      bGrad.addColorStop(0, `rgb(${55},${green + 25},${35})`);
      bGrad.addColorStop(0.5, `rgb(${40},${green},${25})`);
      bGrad.addColorStop(1, `rgb(${25},${green - 20},${15})`);
      ctx.fillStyle = bGrad;
      ctx.beginPath(); ctx.ellipse(sway * 0.15, -sz * 0.15, sz * 0.28, sz * 0.22, 0, 0, PI2); ctx.fill();
      // Outline
      ctx.strokeStyle = `rgba(20,${green - 30},10,0.2)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.ellipse(sway * 0.15, -sz * 0.15, sz * 0.28, sz * 0.22, 0, 0, PI2); ctx.stroke();
      // Berries
      if (d.type === 'berry_bush') {
        const berryColors = ['#c03030', '#d04040', '#b02020'];
        for (let bi = 0; bi < 5; bi++) {
          const bx = (hashf(bi, d.variant || 0) - 0.5) * sz * 0.4 + sway * 0.1;
          const by = -sz * 0.15 + (hashf(bi, (d.variant || 0) + 5) - 0.5) * sz * 0.3;
          ctx.fillStyle = berryColors[bi % 3];
          ctx.beginPath(); ctx.arc(bx, by, 2, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.2)';
          ctx.beginPath(); ctx.arc(bx - 0.5, by - 0.5, 0.6, 0, PI2); ctx.fill();
        }
      }
      break;
    }

    case 'boulder':
    case 'rock_pile':
    case 'moss_rock': {
      const rockCount = d.type === 'rock_pile' ? 4 : 1;
      for (let ri = 0; ri < rockCount; ri++) {
        const rx = ri === 0 ? 0 : (hashf(ri, d.variant || 0) - 0.5) * sz * 0.4;
        const ry = ri === 0 ? 0 : (hashf(ri, (d.variant || 0) + 5) - 0.5) * sz * 0.2;
        const rSize = ri === 0 ? sz * 0.25 : sz * 0.15;
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.beginPath(); ctx.ellipse(rx + 2, ry + 3, rSize * 0.9, rSize * 0.3, 0, 0, PI2); ctx.fill();
        const rGrad = ctx.createRadialGradient(rx - 2, ry - 2, 0.5, rx + 1, ry + 1, rSize);
        rGrad.addColorStop(0, '#8a8070');
        rGrad.addColorStop(0.4, '#706858');
        rGrad.addColorStop(0.8, '#5a5040');
        rGrad.addColorStop(1, '#4a4030');
        ctx.fillStyle = rGrad;
        ctx.beginPath(); ctx.ellipse(rx, ry - rSize * 0.3, rSize, rSize * 0.7, 0, 0, PI2); ctx.fill();
        // Stone texture
        ctx.strokeStyle = 'rgba(90,80,60,0.15)';
        ctx.lineWidth = 0.4;
        ctx.beginPath(); ctx.moveTo(rx - rSize * 0.3, ry - rSize * 0.4);
        ctx.lineTo(rx + rSize * 0.1, ry - rSize * 0.2); ctx.stroke();
        // Moss patches
        if (d.type === 'moss_rock') {
          ctx.fillStyle = 'rgba(60,120,40,0.3)';
          ctx.beginPath(); ctx.ellipse(rx - rSize * 0.2, ry - rSize * 0.5, rSize * 0.3, rSize * 0.15, -0.3, 0, PI2); ctx.fill();
        }
      }
      break;
    }

    case 'stump': {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(2, 3, sz * 0.2, sz * 0.06, 0, 0, PI2); ctx.fill();
      const stGrad = ctx.createLinearGradient(-sz * 0.12, 0, sz * 0.12, 0);
      stGrad.addColorStop(0, '#3a2510');
      stGrad.addColorStop(0.5, '#5a3a1a');
      stGrad.addColorStop(1, '#3a2510');
      ctx.fillStyle = stGrad;
      ctx.fillRect(-sz * 0.12, -sz * 0.25, sz * 0.24, sz * 0.25);
      // Top face (rings)
      ctx.fillStyle = '#6a5030';
      ctx.beginPath(); ctx.ellipse(0, -sz * 0.25, sz * 0.12, sz * 0.05, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,70,40,0.3)';
      ctx.lineWidth = 0.4;
      for (let ri = 1; ri < 4; ri++) {
        ctx.beginPath(); ctx.ellipse(0, -sz * 0.25, sz * 0.03 * ri, sz * 0.012 * ri, 0, 0, PI2); ctx.stroke();
      }
      break;
    }

    case 'log':
    case 'hollow_log': {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(0, 3, sz * 0.35, sz * 0.06, 0.1, 0, PI2); ctx.fill();
      const logGrad = ctx.createLinearGradient(0, -sz * 0.1, 0, sz * 0.1);
      logGrad.addColorStop(0, '#6a4a28');
      logGrad.addColorStop(0.5, '#5a3a1a');
      logGrad.addColorStop(1, '#4a2a10');
      ctx.fillStyle = logGrad;
      ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.35, sz * 0.08, 0.1, 0, PI2); ctx.fill();
      // Bark texture
      ctx.strokeStyle = 'rgba(40,25,10,0.2)';
      ctx.lineWidth = 0.4;
      for (let bi = 0; bi < 4; bi++) {
        const bx = -sz * 0.25 + bi * sz * 0.17;
        ctx.beginPath(); ctx.moveTo(bx, -sz * 0.05); ctx.lineTo(bx + 2, sz * 0.05); ctx.stroke();
      }
      // Hollow opening
      if (d.type === 'hollow_log') {
        ctx.fillStyle = '#1a0a05';
        ctx.beginPath(); ctx.ellipse(-sz * 0.3, 0, sz * 0.07, sz * 0.06, 0, 0, PI2); ctx.fill();
        ctx.fillStyle = '#2a1a0a';
        ctx.beginPath(); ctx.ellipse(-sz * 0.3, 0, sz * 0.05, sz * 0.04, 0, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'coral': {
      const ch = sz * 0.5;
      const coralColors = [[240, 100, 80], [240, 160, 60], [200, 80, 160], [80, 200, 180]];
      const cc = coralColors[d.variant % 4];
      // Multiple branches
      for (let bi = 0; bi < 5; bi++) {
        const bx = (bi - 2) * sz * 0.1;
        const bh = ch * (0.6 + hashf(bi, d.variant || 0) * 0.4);
        const bSway = Math.sin(time * 0.8 + bi * 0.5) * 1.5;
        ctx.strokeStyle = `rgb(${cc[0] - bi * 10},${cc[1] - bi * 8},${cc[2] - bi * 5})`;
        ctx.lineWidth = 2.5 - bi * 0.3;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(bx, 0);
        ctx.quadraticCurveTo(bx + bSway, -bh * 0.6, bx + bSway * 1.2, -bh);
        ctx.stroke();
        // Branch tip
        ctx.fillStyle = `rgb(${cc[0] + 20},${cc[1] + 15},${cc[2] + 10})`;
        ctx.beginPath(); ctx.arc(bx + bSway * 1.2, -bh, 1.5, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'seaweed': {
      for (let si = 0; si < 3; si++) {
        const sx2 = (si - 1) * sz * 0.08;
        const sh = sz * (0.4 + hashf(si, d.variant || 0) * 0.3);
        ctx.strokeStyle = `rgba(${40 + si * 10},${clamp(120 + hue + si * 15, 60, 200)},${50 + si * 5},0.6)`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(sx2, 0);
        const waveSway = Math.sin(time * 1.2 + si * 1.3 + d.sway * 5) * 4;
        ctx.bezierCurveTo(sx2 + waveSway * 0.3, -sh * 0.3, sx2 + waveSway * 0.8, -sh * 0.6, sx2 + waveSway, -sh);
        ctx.stroke();
      }
      break;
    }

    case 'lily_pad': {
      ctx.fillStyle = `rgba(${50 + hue},${clamp(120 + hue, 70, 180)},${40},0.5)`;
      ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.2, sz * 0.1, time * 0.1, 0, PI * 1.85); ctx.fill();
      ctx.strokeStyle = `rgba(${35 + hue},${clamp(90 + hue, 50, 150)},${30},0.3)`;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      // Flower on some
      if (d.variant % 3 === 0) {
        ctx.fillStyle = '#e8a0c0';
        for (let pi = 0; pi < 4; pi++) {
          const pa = pi * PI2 / 4;
          ctx.beginPath(); ctx.ellipse(Math.cos(pa) * 3, Math.sin(pa) * 1.5, 2, 1, pa, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#f0d060';
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'cattail':
    case 'reed': {
      const rh = sz * 0.6;
      const isCattail = d.type === 'cattail';
      ctx.strokeStyle = `rgb(${60 + hue},${clamp(100 + hue, 50, 160)},${40})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(sway * 0.3, -rh * 0.5, sway * 0.5, -rh);
      ctx.stroke();
      if (isCattail) {
        ctx.fillStyle = '#5a3a1a';
        ctx.beginPath(); ctx.ellipse(sway * 0.45, -rh + sz * 0.03, sz * 0.03, sz * 0.08, 0, 0, PI2); ctx.fill();
      }
      // Leaves
      ctx.strokeStyle = `rgba(${55 + hue},${clamp(95 + hue, 45, 155)},${35},0.5)`;
      ctx.lineWidth = 0.8;
      for (let li = 0; li < 2; li++) {
        const lh = rh * (0.4 + li * 0.2);
        const lSway = Math.sin(time * 1.3 + li + d.sway * 4) * 3;
        const lSide = li === 0 ? -1 : 1;
        ctx.beginPath(); ctx.moveTo(0, -lh * 0.3);
        ctx.quadraticCurveTo(lSide * sz * 0.15 + lSway, -lh * 0.5, lSide * sz * 0.2 + lSway, -lh * 0.3);
        ctx.stroke();
      }
      break;
    }

    case 'stalagmite': {
      const sh = sz * 0.6;
      const sGrad = ctx.createLinearGradient(-sz * 0.1, 0, sz * 0.1, -sh);
      sGrad.addColorStop(0, '#5a5040');
      sGrad.addColorStop(0.5, '#706858');
      sGrad.addColorStop(1, '#8a8070');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.1, 0); ctx.lineTo(-sz * 0.03, -sh);
      ctx.lineTo(sz * 0.03, -sh); ctx.lineTo(sz * 0.1, 0);
      ctx.closePath(); ctx.fill();
      // Moisture drops
      if (d.variant % 2 === 0) {
        const dropY = (-sh * 0.7) + ((time * 20 + d.sway * 100) % (sh * 0.5));
        ctx.fillStyle = 'rgba(140,180,220,0.3)';
        ctx.beginPath(); ctx.ellipse(sz * 0.01, dropY, 1, 1.5, 0, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'web': {
      ctx.strokeStyle = 'rgba(200,200,200,0.15)';
      ctx.lineWidth = 0.3;
      const webR = sz * 0.3;
      // Radial lines
      for (let ri = 0; ri < 8; ri++) {
        const ra = ri * PI2 / 8;
        ctx.beginPath(); ctx.moveTo(0, -sz * 0.15);
        ctx.lineTo(Math.cos(ra) * webR, -sz * 0.15 + Math.sin(ra) * webR * 0.5); ctx.stroke();
      }
      // Spiral
      for (let si = 0; si < 4; si++) {
        const sr = webR * (0.3 + si * 0.2);
        ctx.beginPath();
        for (let a = 0; a < PI2; a += 0.3) {
          const wx = Math.cos(a) * sr;
          const wy = -sz * 0.15 + Math.sin(a) * sr * 0.5;
          if (a === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
      }
      break;
    }

    case 'cocoon': {
      ctx.fillStyle = 'rgba(180,170,150,0.4)';
      ctx.beginPath(); ctx.ellipse(0, -sz * 0.2, sz * 0.06, sz * 0.1, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(160,150,130,0.3)';
      ctx.lineWidth = 0.4;
      for (let si = 0; si < 4; si++) {
        const sy2 = -sz * 0.3 + si * sz * 0.05;
        ctx.beginPath(); ctx.moveTo(-sz * 0.05, sy2); ctx.lineTo(sz * 0.05, sy2 + 1); ctx.stroke();
      }
      // Thread
      ctx.strokeStyle = 'rgba(200,190,170,0.2)';
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(0, -sz * 0.3); ctx.lineTo(0 + sway * 0.1, -sz * 0.5); ctx.stroke();
      break;
    }

    case 'cactus': {
      const ch = sz * 0.7;
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(2, 3, sz * 0.12, sz * 0.04, 0, 0, PI2); ctx.fill();
      const cGrad = ctx.createLinearGradient(-sz * 0.08, 0, sz * 0.08, 0);
      cGrad.addColorStop(0, '#2a6a1a');
      cGrad.addColorStop(0.3, '#3a8a2a');
      cGrad.addColorStop(0.5, '#4a9a35');
      cGrad.addColorStop(0.7, '#3a8a2a');
      cGrad.addColorStop(1, '#2a6a1a');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.08, 0);
      ctx.quadraticCurveTo(-sz * 0.09, -ch * 0.5, -sz * 0.07, -ch);
      ctx.lineTo(sz * 0.07, -ch);
      ctx.quadraticCurveTo(sz * 0.09, -ch * 0.5, sz * 0.08, 0);
      ctx.closePath(); ctx.fill();
      // Arms
      ctx.strokeStyle = '#3a8a2a';
      ctx.lineWidth = sz * 0.06;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-sz * 0.07, -ch * 0.5);
      ctx.quadraticCurveTo(-sz * 0.25, -ch * 0.5, -sz * 0.25, -ch * 0.7);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sz * 0.07, -ch * 0.35);
      ctx.quadraticCurveTo(sz * 0.2, -ch * 0.35, sz * 0.2, -ch * 0.55);
      ctx.stroke();
      // Spines
      ctx.strokeStyle = 'rgba(200,200,180,0.4)';
      ctx.lineWidth = 0.3;
      for (let si = 0; si < 8; si++) {
        const spY = -ch * 0.1 - si * ch * 0.1;
        for (let ss = -1; ss <= 1; ss += 2) {
          ctx.beginPath(); ctx.moveTo(ss * sz * 0.07, spY);
          ctx.lineTo(ss * sz * 0.12, spY - 2); ctx.stroke();
        }
      }
      // Flower on top
      if (d.variant % 3 === 0) {
        ctx.fillStyle = '#e0608a';
        for (let pi = 0; pi < 5; pi++) {
          const pa = pi * PI2 / 5;
          ctx.beginPath(); ctx.arc(Math.cos(pa) * 3, -ch + Math.sin(pa) * 2, 1.5, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#f0d040';
        ctx.beginPath(); ctx.arc(0, -ch, 1, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'vine':
    case 'hanging_moss': {
      const isVine = d.type === 'vine';
      const strandCount = isVine ? 3 : 5;
      for (let vi = 0; vi < strandCount; vi++) {
        const vx = (vi - strandCount / 2) * sz * 0.06;
        const vh = sz * (0.3 + hashf(vi, d.variant || 0) * 0.3);
        const vSway = Math.sin(time * 1.2 + vi * 0.7 + d.sway * 5) * 2;
        const green = isVine ? clamp(100 + hue, 50, 170) : clamp(80 + hue, 40, 140);
        ctx.strokeStyle = `rgba(${40},${green},${25},${isVine ? 0.5 : 0.3})`;
        ctx.lineWidth = isVine ? 1 : 0.6;
        ctx.beginPath(); ctx.moveTo(vx, -sz * 0.3);
        ctx.quadraticCurveTo(vx + vSway * 0.4, -sz * 0.3 + vh * 0.5, vx + vSway, -sz * 0.3 + vh);
        ctx.stroke();
      }
      break;
    }

    case 'root_arch': {
      const archH = sz * 0.5;
      const archW = sz * 0.4;
      ctx.strokeStyle = '#5a3a18';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-archW, 0);
      ctx.quadraticCurveTo(-archW * 0.3, -archH, 0, -archH);
      ctx.quadraticCurveTo(archW * 0.3, -archH, archW, 0);
      ctx.stroke();
      // Bark texture on arch
      ctx.strokeStyle = 'rgba(40,25,10,0.2)';
      ctx.lineWidth = 0.5;
      for (let bi = 0; bi < 5; bi++) {
        const bt = 0.1 + bi * 0.2;
        const bx = lerp(-archW, archW, bt);
        const by = -archH * Math.sin(bt * PI);
        ctx.beginPath(); ctx.moveTo(bx - 1, by - 1); ctx.lineTo(bx + 1, by + 1); ctx.stroke();
      }
      // Small roots
      ctx.strokeStyle = '#4a2a10';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-archW, 0); ctx.lineTo(-archW - 4, 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(archW, 0); ctx.lineTo(archW + 4, 3); ctx.stroke();
      break;
    }

    case 'shadow_wisp': {
      const wispPhase = time * 2 + d.sway * 10;
      const wx = Math.sin(wispPhase) * 5;
      const wy = Math.cos(wispPhase * 0.7) * 3 - sz * 0.3;
      const wGrad = ctx.createRadialGradient(wx, wy, 0, wx, wy, sz * 0.2);
      wGrad.addColorStop(0, 'rgba(80,40,120,0.3)');
      wGrad.addColorStop(0.5, 'rgba(50,20,80,0.15)');
      wGrad.addColorStop(1, 'rgba(30,10,50,0)');
      ctx.fillStyle = wGrad;
      ctx.fillRect(wx - sz * 0.3, wy - sz * 0.3, sz * 0.6, sz * 0.6);
      // Core
      ctx.fillStyle = 'rgba(140,80,200,0.5)';
      ctx.beginPath(); ctx.arc(wx, wy, 2, 0, PI2); ctx.fill();
      // Trail
      for (let ti = 0; ti < 4; ti++) {
        const twx = Math.sin(wispPhase - ti * 0.5) * 5;
        const twy = Math.cos((wispPhase - ti * 0.5) * 0.7) * 3 - sz * 0.3;
        ctx.fillStyle = `rgba(100,50,160,${0.15 - ti * 0.03})`;
        ctx.beginPath(); ctx.arc(twx, twy, 1.5 - ti * 0.2, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'ember_plant': {
      const ph = sz * 0.4;
      ctx.strokeStyle = '#4a2a1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -ph); ctx.stroke();
      // Glowing bud
      const budGlow = ctx.createRadialGradient(0, -ph, 0, 0, -ph, sz * 0.15);
      budGlow.addColorStop(0, `rgba(255,180,60,${0.5 + Math.sin(time * 3 + d.sway * 5) * 0.15})`);
      budGlow.addColorStop(0.4, 'rgba(255,120,30,0.3)');
      budGlow.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = budGlow;
      ctx.fillRect(-sz * 0.15, -ph - sz * 0.15, sz * 0.3, sz * 0.3);
      ctx.fillStyle = '#ff8020';
      ctx.beginPath(); ctx.arc(0, -ph, 2.5, 0, PI2); ctx.fill();
      // Sparks
      for (let si = 0; si < 3; si++) {
        const sa = time * 4 + si * 2 + d.sway * 5;
        const sparkX = Math.sin(sa) * 3;
        const sparkY = -ph - 3 - Math.abs(Math.sin(sa * 1.5)) * 6;
        ctx.fillStyle = `rgba(255,${180 - si * 20},${60 - si * 15},${0.4 - si * 0.1})`;
        ctx.beginPath(); ctx.arc(sparkX, sparkY, 1, 0, PI2); ctx.fill();
      }
      break;
    }

    case 'sand_rose': {
      const rh = sz * 0.3;
      ctx.fillStyle = '#c8b090';
      ctx.fillRect(-sz * 0.03, -rh, sz * 0.06, rh);
      for (let pi = 0; pi < 5; pi++) {
        const pa = pi * PI2 / 5 + 0.3;
        const petalSize = sz * 0.1;
        ctx.fillStyle = `rgba(210,${180 + pi * 5},${150 + pi * 8},0.5)`;
        ctx.beginPath();
        ctx.ellipse(Math.cos(pa) * sz * 0.06, -rh + Math.sin(pa) * sz * 0.03,
          petalSize, petalSize * 0.5, pa, 0, PI2);
        ctx.fill();
      }
      break;
    }

    case 'petrified_tree': {
      const th2 = sz * 1;
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.ellipse(2, 3, sz * 0.2, sz * 0.06, 0, 0, PI2); ctx.fill();
      const pGrad = ctx.createLinearGradient(-sz * 0.1, 0, sz * 0.1, 0);
      pGrad.addColorStop(0, '#5a5048');
      pGrad.addColorStop(0.5, '#7a7068');
      pGrad.addColorStop(1, '#5a5048');
      ctx.fillStyle = pGrad;
      ctx.fillRect(-sz * 0.1, -th2, sz * 0.2, th2);
      // Stone texture lines
      ctx.strokeStyle = 'rgba(90,85,75,0.3)';
      ctx.lineWidth = 0.5;
      for (let si = 0; si < 5; si++) {
        const sy2 = -th2 + si * th2 * 0.2;
        ctx.beginPath(); ctx.moveTo(-sz * 0.09, sy2); ctx.lineTo(sz * 0.09, sy2 + 2); ctx.stroke();
      }
      // Broken top
      ctx.strokeStyle = '#6a6058';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-sz * 0.08, -th2);
      ctx.lineTo(-sz * 0.03, -th2 - sz * 0.08); ctx.lineTo(sz * 0.02, -th2 - sz * 0.04);
      ctx.lineTo(sz * 0.08, -th2); ctx.stroke();
      break;
    }

    case 'grave':
    case 'tombstone': {
      const gh = sz * 0.4;
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      ctx.beginPath(); ctx.ellipse(1, 2, sz * 0.15, sz * 0.04, 0, 0, PI2); ctx.fill();
      const gGrad = ctx.createLinearGradient(-sz * 0.08, 0, sz * 0.08, -gh);
      gGrad.addColorStop(0, '#5a5550');
      gGrad.addColorStop(0.5, '#7a7570');
      gGrad.addColorStop(1, '#6a6560');
      ctx.fillStyle = gGrad;
      if (d.type === 'tombstone') {
        ctx.beginPath();
        ctx.moveTo(-sz * 0.08, 0); ctx.lineTo(-sz * 0.08, -gh * 0.7);
        ctx.quadraticCurveTo(-sz * 0.08, -gh, 0, -gh);
        ctx.quadraticCurveTo(sz * 0.08, -gh, sz * 0.08, -gh * 0.7);
        ctx.lineTo(sz * 0.08, 0); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillRect(-sz * 0.08, -gh, sz * 0.16, gh);
        ctx.fillRect(-sz * 0.12, -gh * 0.7, sz * 0.24, sz * 0.04);
      }
      // Worn text
      ctx.strokeStyle = 'rgba(90,85,80,0.2)';
      ctx.lineWidth = 0.4;
      for (let li = 0; li < 3; li++) {
        const lw = sz * 0.08 - li * sz * 0.01;
        ctx.beginPath(); ctx.moveTo(-lw, -gh * 0.4 + li * 4); ctx.lineTo(lw, -gh * 0.4 + li * 4); ctx.stroke();
      }
      break;
    }

    case 'venus_trap': {
      const vh = sz * 0.4;
      ctx.strokeStyle = '#2a6a1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sway * 0.2, -vh * 0.5, sway * 0.3, -vh); ctx.stroke();
      // Trap jaws
      const jawOpen = 0.3 + Math.sin(time * 2 + d.sway * 5) * 0.15;
      const jx = sway * 0.3, jy = -vh;
      ctx.fillStyle = '#4a9a2a';
      ctx.beginPath(); ctx.ellipse(jx, jy, sz * 0.1, sz * 0.06, -jawOpen, PI, PI2); ctx.fill();
      ctx.fillStyle = '#3a7a1a';
      ctx.beginPath(); ctx.ellipse(jx, jy, sz * 0.1, sz * 0.06, jawOpen, 0, PI); ctx.fill();
      // Inner mouth
      ctx.fillStyle = '#c04040';
      ctx.beginPath(); ctx.ellipse(jx, jy, sz * 0.06, sz * 0.02, 0, 0, PI2); ctx.fill();
      // Teeth
      ctx.strokeStyle = '#e0e0d0';
      ctx.lineWidth = 0.5;
      for (let ti = 0; ti < 4; ti++) {
        const ta = -sz * 0.07 + ti * sz * 0.045;
        ctx.beginPath(); ctx.moveTo(jx + ta, jy - sz * 0.02); ctx.lineTo(jx + ta, jy + sz * 0.02); ctx.stroke();
      }
      break;
    }

    default: {
      // Generic small plant
      ctx.fillStyle = `rgba(${60 + hue},${clamp(100 + hue, 50, 170)},${40},0.3)`;
      ctx.beginPath(); ctx.arc(sway * 0.2, -sz * 0.1, sz * 0.08, 0, PI2); ctx.fill();
      break;
    }
  }

  ctx.restore();
}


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
  const camY = G.camera.y;
  const playerY = G.player ? G.player.y : camY + canvas.height / 2;
  for (let i = 0; i < envDecorations.length; i++) {
    const d = envDecorations[i];
    if (d.y < playerY) renderDecoration(d);
    else break;
  }
}

function renderSecretWalls() {
  for (const sw of G.secretWalls) {
    if (sw.broken) continue;
    const sx = sw.x * TILE - G.camera.x, sy = sw.y * TILE - G.camera.y;
    if (sx < -TILE || sx > canvas.width || sy < -TILE || sy > canvas.height) continue;
    const glint = 0.25 + Math.sin(G.time * 2 + sw.x) * 0.15;
    ctx.strokeStyle = `rgba(255,205,90,${glint})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx + 9, sy + 7); ctx.lineTo(sx + 15, sy + 14); ctx.lineTo(sx + 12, sy + 20); ctx.lineTo(sx + 20, sy + 27);
    ctx.moveTo(sx + 15, sy + 14); ctx.lineTo(sx + 23, sy + 11);
    ctx.stroke();
  }
}

function renderCoins() {
  for (const c of G.coinPickups) {
    if (c.life < 2 && Math.floor(c.life * 8) % 2 === 0) continue;
    const sx = c.x - G.camera.x, sy = c.y - G.camera.y;
    if (sx < -16 || sx > canvas.width + 16 || sy < -16 || sy > canvas.height + 16) continue;
    const cy = sy - 4 + Math.sin(G.time * 3 + c.x * 0.1) * 2;
    const spin = Math.max(0.2, Math.abs(Math.cos(G.time * 3 + c.x)));
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(sx + 1, sy + 4, 4, 1.8, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#a87808';
    ctx.beginPath(); ctx.ellipse(sx + 1, cy, 5 * spin, 5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#ffd040';
    ctx.beginPath(); ctx.ellipse(sx, cy, 5 * spin, 5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,220,0.7)';
    ctx.beginPath(); ctx.ellipse(sx - 1.5 * spin, cy - 1.5, 1.5 * spin, 1.5, 0, 0, PI2); ctx.fill();
  }
}

function renderDecorationsAbove() {
  const camY = G.camera.y;
  const playerY = G.player ? G.player.y : camY + canvas.height / 2;
  let started = false;
  for (let i = 0; i < envDecorations.length; i++) {
    const d = envDecorations[i];
    if (d.y >= playerY) { started = true; renderDecoration(d); }
    else if (started) break;
  }
}


// AMBIENT PARTICLES
// ============================================================
// MEGA AMBIENT PARTICLE SYSTEM (800+ particles, 30 types)
// ============================================================
const ambientParts = [];
let _weatherRain = false;
let _fogPatches = [];
let _groundLightPools = [];
let _fogDensity = 0.5;
let _windStrength = 0;
let _windAngle = 0;
let _ambientLightColor = [255, 255, 255];
let _ambientLightIntensity = 1;
let _screenShakeX = 0;
let _screenShakeY = 0;
let _damageFlash = 0;
let _prevPlayerHP = -1;
let _bossPhaseFlash = 0;
let _speedLineTimer = 0;
let _prevBossPhase = 0;
let _rainSplashes = [];
let _lightShafts = [];

const PARTICLE_TYPES = [
  'firefly', 'dust_mote', 'pollen', 'leaf_fall', 'snowflake', 'ember', 'bubble',
  'spore', 'crystal_shard', 'dandelion_seed', 'butterfly', 'dragonfly',
  'moth', 'rain_drop', 'fog_wisp', 'mist_ground', 'light_mote', 'shadow_wisp',
  'ash_flake', 'petal_fall', 'seed_spin', 'sparkle_flash', 'water_droplet', 'lightning_bug',
  'cosmic_dust', 'smoke_particle', 'steam_vent', 'magic_orb', 'feather', 'sand_grain'
];

const THEME_WEIGHTS = {
  forest:     { firefly: 10, dust_mote: 6, pollen: 12, leaf_fall: 14, dandelion_seed: 7, butterfly: 6, dragonfly: 4, moth: 5, fog_wisp: 5, mist_ground: 4, light_mote: 6, petal_fall: 5, seed_spin: 4, sparkle_flash: 2, rain_drop: 5, smoke_particle: 2, feather: 2, ember: 1 },
  treetop:    { firefly: 5, dust_mote: 4, pollen: 14, leaf_fall: 18, dandelion_seed: 10, butterfly: 10, dragonfly: 3, moth: 4, fog_wisp: 4, mist_ground: 3, light_mote: 8, petal_fall: 8, seed_spin: 7, sparkle_flash: 2, rain_drop: 4, feather: 4 },
  underwater: { bubble: 22, dust_mote: 4, water_droplet: 10, dragonfly: 2, light_mote: 10, fog_wisp: 6, mist_ground: 5, sparkle_flash: 4, magic_orb: 3, rain_drop: 0 },
  mushroom:   { spore: 20, firefly: 6, dust_mote: 5, fog_wisp: 8, mist_ground: 6, moth: 6, ember: 4, shadow_wisp: 3, light_mote: 5, sparkle_flash: 3, smoke_particle: 2 },
  crystal:    { crystal_shard: 18, snowflake: 14, sparkle_flash: 12, light_mote: 10, dust_mote: 4, fog_wisp: 5, mist_ground: 3, cosmic_dust: 5, magic_orb: 4 },
  shadow:     { shadow_wisp: 18, moth: 8, dust_mote: 5, fog_wisp: 10, mist_ground: 8, ash_flake: 6, ember: 3, firefly: 3, light_mote: 2, smoke_particle: 3 },
  hill:       { dust_mote: 6, pollen: 10, leaf_fall: 10, dandelion_seed: 9, butterfly: 8, dragonfly: 4, fog_wisp: 5, mist_ground: 4, light_mote: 4, petal_fall: 7, seed_spin: 5, snowflake: 4, rain_drop: 6, feather: 3, sand_grain: 2 },
  desert:     { dust_mote: 18, ash_flake: 10, ember: 6, fog_wisp: 3, mist_ground: 2, sparkle_flash: 3, light_mote: 3, seed_spin: 3, sand_grain: 15, steam_vent: 2 },
  greattree:  { cosmic_dust: 15, light_mote: 12, firefly: 8, ember: 6, leaf_fall: 5, sparkle_flash: 5, fog_wisp: 4, mist_ground: 3, dust_mote: 4, ash_flake: 3, magic_orb: 5 },
};

(function initAmbientParts() {
  _weatherRain = Math.random() < 0.14;
  _windStrength = rand(0.5, 3.5);
  _windAngle = rand(-0.3, 0.3);

  for (let i = 0; i < 800; i++) {
    const r = Math.random();
    let type;
    if (r < 0.035) type = 'firefly';
    else if (r < 0.065) type = 'dust_mote';
    else if (r < 0.095) type = 'pollen';
    else if (r < 0.135) type = 'leaf_fall';
    else if (r < 0.165) type = 'snowflake';
    else if (r < 0.195) type = 'ember';
    else if (r < 0.225) type = 'bubble';
    else if (r < 0.260) type = 'spore';
    else if (r < 0.290) type = 'crystal_shard';
    else if (r < 0.315) type = 'dandelion_seed';
    else if (r < 0.345) type = 'butterfly';
    else if (r < 0.370) type = 'dragonfly';
    else if (r < 0.400) type = 'moth';
    else if (r < 0.470) type = 'rain_drop';
    else if (r < 0.510) type = 'fog_wisp';
    else if (r < 0.545) type = 'mist_ground';
    else if (r < 0.580) type = 'light_mote';
    else if (r < 0.615) type = 'shadow_wisp';
    else if (r < 0.645) type = 'ash_flake';
    else if (r < 0.680) type = 'petal_fall';
    else if (r < 0.710) type = 'seed_spin';
    else if (r < 0.740) type = 'sparkle_flash';
    else if (r < 0.770) type = 'water_droplet';
    else if (r < 0.800) type = 'lightning_bug';
    else if (r < 0.830) type = 'cosmic_dust';
    else if (r < 0.855) type = 'smoke_particle';
    else if (r < 0.880) type = 'steam_vent';
    else if (r < 0.910) type = 'magic_orb';
    else if (r < 0.945) type = 'feather';
    else type = 'sand_grain';

    ambientParts.push({
      x: Math.random(), y: Math.random(),
      vx: rand(-15, 15), vy: rand(-25, -1),
      size: rand(1.5, 7), life: rand(0, 10), maxLife: rand(6, 22),
      type,
      rot: rand(0, PI2), rotSpeed: rand(-3, 3),
      phase: rand(0, PI2),
      dirChangeTimer: rand(0, 4),
      trailX: 0, trailY: 0, trail2X: 0, trail2Y: 0, trail3X: 0, trail3Y: 0, trail4X: 0, trail4Y: 0,
      wingPhase: rand(0, PI2),
      colorIdx: Math.floor(rand(0, 7)),
      hoverTimer: rand(0, 5),
      spiralAngle: rand(0, PI2),
      tumbleX: rand(0, PI2), tumbleY: rand(0, PI2),
      flashTimer: rand(0, 8),
      flashOn: false,
      groupId: Math.floor(rand(0, 8)),
      landTimer: 0,
      splashFrame: 0,
      popFrame: 0,
      scale: rand(0.6, 1.4),
      opacity: 1,
      gravity: 0,
      bounceY: 0,
      orbAngle: rand(0, PI2),
      orbRadius: rand(20, 60),
      smokeSize: rand(3, 12),
      featherLen: rand(4, 10),
      burstTimer: rand(0, 8),
      burstPhase: 0,
      colorHue: rand(0, 360),
      glowPulse: rand(0, PI2),
      dragCoeff: rand(0.92, 0.98),
      bounciness: rand(0.3, 0.6),
      settled: false,
      settleY: 0,
    });
  }

  for (let i = 0; i < 20; i++) {
    _fogPatches.push({
      x: Math.random(), y: Math.random(),
      vx: rand(-4, 4), vy: rand(-2, 2),
      size: rand(80, 350), alpha: rand(0.02, 0.09),
      phase: rand(0, PI2),
      layer: i < 7 ? 0 : i < 14 ? 1 : 2,
      colorShift: rand(-20, 20),
      density: rand(0.3, 1),
      waveFreq: rand(0.1, 0.5),
    });
  }

  for (let i = 0; i < 12; i++) {
    _groundLightPools.push({
      x: Math.random(), y: Math.random(),
      size: rand(25, 90),
      intensity: rand(0.02, 0.08),
      hue: rand(0, 360),
      warm: Math.random() > 0.5,
      phase: rand(0, PI2),
      flicker: rand(0.5, 2),
    });
  }

  for (let i = 0; i < 6; i++) {
    _lightShafts.push({
      x: rand(0.1, 0.9), angle: rand(-0.4, 0.4),
      width: rand(30, 80), alpha: rand(0.02, 0.06),
      phase: rand(0, PI2), speed: rand(0.1, 0.4),
      dustCount: Math.floor(rand(3, 8)),
    });
  }
})();

function updateAmbient(dt) {
  const aw = G.area ? G.area.w * TILE : 1000;
  const ah = G.area ? G.area.h * TILE : 800;
  const th = G.area ? G.area.theme : 'forest';
  const weights = THEME_WEIGHTS[th] || THEME_WEIGHTS.forest;

  _windAngle += rand(-0.02, 0.02) * dt;
  _windStrength += rand(-0.3, 0.3) * dt;
  _windStrength = clamp(_windStrength, 0.3, 4.5);
  const windX = Math.cos(_windAngle) * _windStrength;
  const windY = Math.sin(_windAngle) * _windStrength * 0.3;

  _fogDensity = th === 'shadow' ? 1.2 : th === 'mushroom' ? 0.9 : th === 'underwater' ? 1.0 : th === 'crystal' ? 0.7 : 0.55;
  if (_weatherRain) _fogDensity += 0.25;

  const ambLights = {
    forest: [240, 230, 200], treetop: [245, 235, 210], underwater: [140, 180, 220],
    mushroom: [200, 160, 220], crystal: [180, 210, 240], shadow: [140, 130, 170],
    hill: [235, 225, 200], desert: [250, 230, 190], greattree: [220, 200, 170],
  };
  _ambientLightColor = ambLights[th] || [240, 230, 200];
  _ambientLightIntensity = _weatherRain ? 0.55 : (th === 'shadow' ? 0.35 : th === 'underwater' ? 0.65 : 1.0);

  if (_damageFlash > 0) _damageFlash -= dt * 2.5;
  if (G.player && _prevPlayerHP >= 0 && G.player.hp < _prevPlayerHP) {
    _damageFlash = 1;
    _screenShakeX = rand(-4, 4);
    _screenShakeY = rand(-4, 4);
  }
  if (G.player) _prevPlayerHP = G.player.hp;
  _screenShakeX *= 0.82;
  _screenShakeY *= 0.82;

  if (_bossPhaseFlash > 0) _bossPhaseFlash -= dt * 2;
  if (G.boss) {
    const bossHpRatio = G.boss.hp / G.boss.maxHp;
    const curPhase = bossHpRatio <= 0.25 ? 3 : bossHpRatio <= 0.5 ? 2 : 1;
    if (curPhase > _prevBossPhase && _prevBossPhase > 0) {
      _bossPhaseFlash = 1;
      _screenShakeX = rand(-6, 6);
      _screenShakeY = rand(-6, 6);
    }
    _prevBossPhase = curPhase;
  } else {
    _prevBossPhase = 0;
  }

  if (_speedLineTimer > 0) _speedLineTimer -= dt;
  if (G.player && G.player.chargeTimer > 0) _speedLineTimer = 0.3;

  while (_rainSplashes.length > 60) _rainSplashes.shift();
  for (let i = _rainSplashes.length - 1; i >= 0; i--) {
    _rainSplashes[i].life -= dt * 4;
    if (_rainSplashes[i].life <= 0) _rainSplashes.splice(i, 1);
  }

  for (const p of ambientParts) {
    p.trail4X = p.trail3X; p.trail4Y = p.trail3Y;
    p.trail3X = p.trail2X; p.trail3Y = p.trail2Y;
    p.trail2X = p.trailX; p.trail2Y = p.trailY;
    p.trailX = p.x; p.trailY = p.y;
    p.life += dt;
    p.rot += p.rotSpeed * dt;
    p.tumbleX += dt * 1.8;
    p.tumbleY += dt * 1.3;
    p.wingPhase += dt * 12;
    p.spiralAngle += dt * 0.8;
    p.glowPulse += dt * 2.5;

    const w0 = weights[p.type] || 0;
    if (w0 === 0) { p.opacity = 0; continue; }
    p.opacity = 1;

    if (p.type === 'firefly') {
      p.dirChangeTimer -= dt;
      if (p.dirChangeTimer <= 0) {
        p.vx = rand(-12, 12);
        p.vy = rand(-12, 12);
        p.dirChangeTimer = rand(1, 5);
      }
      p.x += (p.vx + windX * 0.3) * dt / aw;
      p.y += (p.vy + windY * 0.2) * dt / ah;
    } else if (p.type === 'dust_mote') {
      p.x += (rand(-3, 3) + windX * 0.6) * dt / aw;
      p.y += (rand(-2, 2) + windY * 0.4) * dt / ah;
    } else if (p.type === 'pollen') {
      const spiral = p.spiralAngle;
      p.x += (p.vx * 0.15 + Math.cos(spiral) * 4 + windX * 0.6) * dt / aw;
      p.y += (-3 + Math.sin(spiral) * 3 + windY * 0.3) * dt / ah;
    } else if (p.type === 'leaf_fall') {
      const airResist = 0.92;
      const tumbleForce = Math.sin(p.tumbleX) * 15;
      p.vx = p.vx * airResist + (tumbleForce + windX * 2) * dt;
      p.vy = p.vy * airResist + (12 + Math.abs(Math.sin(p.tumbleY)) * 8) * dt;
      p.x += p.vx * dt / aw;
      p.y += p.vy * dt / ah;
      p.rot += Math.sin(p.tumbleX) * 3 * dt;
      if (p.y > 0.95 && !p.settled) {
        p.settled = true;
        p.settleY = p.y;
        p.vy = -p.vy * p.bounciness;
      }
      if (p.settled) {
        p.vx *= 0.95;
        p.vy *= 0.95;
      }
    } else if (p.type === 'snowflake') {
      p.x += (p.vx * 0.15 + Math.sin(G.time * 0.3 + p.phase) * 6 + windX * 0.9) * dt / aw;
      p.y += (8 + Math.sin(G.time * 0.7 + p.phase * 3) * 2.5) * dt / ah;
    } else if (p.type === 'ember') {
      p.x += (p.vx * 0.3 + Math.sin(G.time * 2 + p.phase) * 7 + windX * 0.5) * dt / aw;
      p.y += (-35 - p.life * 5) * dt / ah;
      p.size *= (1 - dt * 0.1);
    } else if (p.type === 'bubble') {
      p.x += (Math.sin(G.time * 2 + p.phase) * 3.5 + windX * 0.1) * dt / aw;
      p.y += (-18 - p.size * 2.5) * dt / ah;
      p.smokeSize += dt * 0.3;
      if (p.y < -0.05) p.popFrame = 5;
    } else if (p.type === 'spore') {
      p.x += (p.vx * 0.2 + Math.sin(G.time * 1.2 + p.phase) * 7 + windX * 0.4) * dt / aw;
      p.y += (-8 + Math.sin(G.time + p.phase * 2) * 5) * dt / ah;
    } else if (p.type === 'crystal_shard') {
      p.x += (Math.sin(G.time * 0.8 + p.phase) * 3.5 + windX * 0.2) * dt / aw;
      p.y += (Math.cos(G.time * 0.6 + p.phase * 1.5) * 2.5) * dt / ah;
      p.rot += dt * 3;
    } else if (p.type === 'dandelion_seed') {
      p.x += (p.vx * 0.2 + Math.sin(G.time * 0.4 + p.phase) * 5 + windX * 1.8) * dt / aw;
      p.y += (-5 + Math.sin(G.time * 0.6 + p.phase * 2) * 3) * dt / ah;
    } else if (p.type === 'butterfly') {
      const flutter = Math.sin(G.time * 3 + p.phase) * 0.5;
      p.x += (p.vx * 0.3 + Math.sin(G.time * 0.5 + p.phase) * 6 + windX) * dt / aw;
      p.y += (p.vy * 0.15 + flutter * 7 + windY * 0.5) * dt / ah;
      p.landTimer -= dt;
      if (p.landTimer > 0) { p.vx *= 0.92; p.vy *= 0.92; }
      if (Math.random() < 0.001) p.landTimer = rand(2, 6);
    } else if (p.type === 'dragonfly') {
      p.hoverTimer -= dt;
      if (p.hoverTimer <= 0) {
        p.vx = rand(-35, 35);
        p.vy = rand(-25, 25);
        p.hoverTimer = rand(0.3, 2.5);
      }
      p.x += (p.vx + windX * 0.2) * dt / aw;
      p.y += (p.vy + windY * 0.1) * dt / ah;
    } else if (p.type === 'moth') {
      const lightX = 0.5, lightY = 0.5;
      const dx = lightX - p.x, dy = lightY - p.y;
      const dLen = Math.sqrt(dx * dx + dy * dy) + 0.001;
      const circleSpeed = 18 / (dLen * aw + 50);
      p.spiralAngle += circleSpeed * dt;
      p.x += (Math.cos(p.spiralAngle) * 10 + dx * 2.5) * dt / aw;
      p.y += (Math.sin(p.spiralAngle) * 10 + dy * 2.5 + Math.sin(G.time * 8 + p.phase) * 4) * dt / ah;
    } else if (p.type === 'rain_drop') {
      p.x += (25 + windX * 6) * dt / aw;
      p.y += 180 * dt / ah;
      if (p.y > 1.0) {
        _rainSplashes.push({ x: p.x, y: 1.0, life: 1, size: rand(2, 5) });
        p.splashFrame = 5;
      }
    } else if (p.type === 'fog_wisp') {
      p.x += (p.vx * 0.015 + windX * 0.06) * dt / aw;
      p.y += (p.vy * 0.008 + windY * 0.02) * dt / ah;
    } else if (p.type === 'mist_ground') {
      p.x += (p.vx * 0.02 + windX * 0.1) * dt / aw;
      p.y += Math.sin(G.time * 0.2 + p.phase) * 0.002 * dt;
      if (p.y < 0.7) p.y = 0.7 + Math.random() * 0.3;
    } else if (p.type === 'light_mote') {
      p.x += (Math.sin(G.time * 0.5 + p.phase) * 2.5 + windX * 0.15) * dt / aw;
      p.y += (-6 + Math.sin(G.time * 0.8 + p.phase * 2) * 2) * dt / ah;
    } else if (p.type === 'shadow_wisp') {
      p.x += (Math.sin(G.time * 0.7 + p.phase) * 8 + rand(-2, 2) + windX * 0.1) * dt / aw;
      p.y += (Math.cos(G.time * 0.5 + p.phase * 1.3) * 6 - 4) * dt / ah;
    } else if (p.type === 'ash_flake') {
      p.x += (p.vx * 0.3 + windX * 0.8 + Math.sin(G.time * 1.5 + p.phase) * 4) * dt / aw;
      p.y += (6 + Math.sin(G.time * 0.4 + p.phase) * 3.5) * dt / ah;
      p.rot += dt * 1.5;
    } else if (p.type === 'petal_fall') {
      const spin = Math.sin(G.time * 1.5 + p.phase);
      p.x += (p.vx * 0.2 + windX * 1.3 + spin * 5) * dt / aw;
      p.y += (9 + Math.abs(spin) * 6 + windY) * dt / ah;
      p.rot += dt * spin * 2.5;
    } else if (p.type === 'seed_spin') {
      p.rot += dt * 8;
      p.x += (windX * 0.9 + Math.sin(G.time * 0.6 + p.phase) * 4) * dt / aw;
      p.y += (14 + Math.sin(G.time * 2 + p.phase) * 5) * dt / ah;
    } else if (p.type === 'sparkle_flash') {
      p.flashTimer -= dt;
      if (p.flashTimer <= 0) {
        p.flashOn = !p.flashOn;
        p.flashTimer = p.flashOn ? rand(0.04, 0.18) : rand(0.8, 4);
        if (p.flashOn) { p.x = Math.random(); p.y = Math.random(); }
      }
    } else if (p.type === 'water_droplet') {
      p.gravity += 60 * dt;
      p.y += p.gravity * dt / ah;
      if (p.y > 1.05) {
        p.y = rand(-0.1, 0.3);
        p.gravity = 0;
        p.splashFrame = 4;
      }
    } else if (p.type === 'lightning_bug') {
      p.dirChangeTimer -= dt;
      if (p.dirChangeTimer <= 0) {
        p.vx = rand(-10, 10);
        p.vy = rand(-10, 10);
        p.dirChangeTimer = rand(2, 5);
      }
      p.x += (p.vx + windX * 0.2) * dt / aw;
      p.y += (p.vy + windY * 0.1) * dt / ah;
      const groupSync = Math.sin(G.time * 2 + p.groupId * PI2 / 8);
      p.flashOn = groupSync > 0.25;
    } else if (p.type === 'cosmic_dust') {
      p.x += (Math.sin(G.time * 0.3 + p.phase) * 2.5) * dt / aw;
      p.y += (Math.cos(G.time * 0.2 + p.phase * 1.5) * 2) * dt / ah;
    } else if (p.type === 'smoke_particle') {
      p.x += (p.vx * 0.1 + windX * 0.5 + rand(-1, 1)) * dt / aw;
      p.y += (-20 - p.life * 3) * dt / ah;
      p.smokeSize += dt * 2;
      p.opacity = Math.max(0, 1 - p.life / p.maxLife);
    } else if (p.type === 'steam_vent') {
      p.burstTimer -= dt;
      if (p.burstTimer <= 0) {
        p.burstPhase = 1;
        p.burstTimer = rand(3, 10);
        p.y = 0.95;
        p.x = Math.random();
      }
      if (p.burstPhase > 0) {
        p.y += (-40) * dt / ah;
        p.smokeSize += dt * 5;
        p.burstPhase -= dt * 0.5;
        p.opacity = clamp(p.burstPhase, 0, 1);
      } else {
        p.opacity = 0;
      }
    } else if (p.type === 'magic_orb') {
      p.orbAngle += dt * 1.5;
      const centerX = 0.5 + Math.sin(G.time * 0.3 + p.phase) * 0.2;
      const centerY = 0.5 + Math.cos(G.time * 0.2 + p.phase) * 0.15;
      p.x = centerX + Math.cos(p.orbAngle) * p.orbRadius / aw;
      p.y = centerY + Math.sin(p.orbAngle) * p.orbRadius / ah;
    } else if (p.type === 'feather') {
      const tumble = Math.sin(G.time * 1.2 + p.phase);
      p.x += (p.vx * 0.1 + windX * 1.0 + tumble * 3) * dt / aw;
      p.y += (5 + Math.abs(tumble) * 4) * dt / ah;
      p.rot += tumble * 1.5 * dt;
    } else if (p.type === 'sand_grain') {
      p.x += (windX * 2.5 + rand(-2, 2)) * dt / aw;
      p.y += (1 + rand(-1, 1)) * dt / ah;
      if (p.y > 0.98) p.y = 0.98;
    } else {
      p.x += (p.vx + windX * 0.5) * dt / aw;
      p.y += (p.vy + windY * 0.3) * dt / ah;
    }

    if (p.splashFrame > 0) p.splashFrame -= dt * 10;
    if (p.popFrame > 0) p.popFrame -= dt * 10;

    if (p.life > p.maxLife || p.y < -0.15 || p.y > 1.25) {
      p.x = Math.random();
      if (p.type === 'rain_drop' || p.type === 'snowflake' || p.type === 'dust_mote' || p.type === 'ash_flake' || p.type === 'petal_fall' || p.type === 'seed_spin' || p.type === 'feather' || p.type === 'sand_grain') {
        p.y = -0.03;
      } else if (p.type === 'ember' || p.type === 'smoke_particle') {
        p.y = 1.08;
      } else if (p.type === 'bubble' || p.type === 'light_mote' || p.type === 'spore') {
        p.y = 1.1;
      } else {
        p.y = Math.random();
      }
      p.life = 0;
      p.maxLife = rand(6, 22);
      p.dirChangeTimer = rand(0.5, 4);
      p.gravity = 0;
      p.splashFrame = 0;
      p.popFrame = 0;
      p.settled = false;
      p.smokeSize = rand(3, 12);
      p.opacity = 1;
    }
    if (p.x < -0.12) p.x = 1.12;
    if (p.x > 1.12) p.x = -0.12;
  }

  for (const fp of _fogPatches) {
    fp.x += (fp.vx * 0.005 + Math.cos(_windAngle) * _windStrength * 0.002) * dt;
    fp.y += (fp.vy * 0.003 + Math.sin(_windAngle) * _windStrength * 0.001) * dt;
    fp.alpha += Math.sin(G.time * fp.waveFreq + fp.phase) * 0.001 * dt;
    fp.alpha = clamp(fp.alpha, 0.01, 0.12);
    if (fp.x < -0.5) fp.x = 1.5;
    if (fp.x > 1.5) fp.x = -0.5;
    if (fp.y < -0.4) fp.y = 1.4;
    if (fp.y > 1.4) fp.y = -0.4;
  }

  for (const lp of _groundLightPools) {
    lp.x += Math.sin(G.time * 0.2 + lp.phase) * 0.001 * dt;
    lp.y += Math.cos(G.time * 0.15 + lp.phase * 1.3) * 0.0005 * dt;
    lp.intensity = 0.04 + Math.sin(G.time * lp.flicker + lp.phase) * 0.02;
  }
}

// ============================================================
// MEGA AMBIENT RENDERING (30 particle types + environmental FX)
// ============================================================

function renderTiles() {
  if (!G.area) return;
  const th = G.area.theme;
  const t = THEMES[th] || THEMES.forest;
  const startX = Math.max(0, Math.floor(G.camera.x / TILE) - 1);
  const startY = Math.max(0, Math.floor(G.camera.y / TILE) - 1);
  const endX = Math.min(startX + Math.ceil(canvas.width / TILE) + 3, G.area.w);
  const endY = Math.min(startY + Math.ceil(canvas.height / TILE) + 3, G.area.h);

  const pathR = parseInt(t.path.slice(1, 3), 16), pathG = parseInt(t.path.slice(3, 5), 16), pathB = parseInt(t.path.slice(5, 7), 16);
  const gndR = parseInt(t.ground.slice(1, 3), 16), gndG = parseInt(t.ground.slice(3, 5), 16), gndB = parseInt(t.ground.slice(5, 7), 16);
  const gnd2R = parseInt(t.ground2.slice(1, 3), 16), gnd2G = parseInt(t.ground2.slice(3, 5), 16), gnd2B = parseInt(t.ground2.slice(5, 7), 16);
  const wr = parseInt(t.wall.slice(1, 3), 16), wg = parseInt(t.wall.slice(3, 5), 16), wb = parseInt(t.wall.slice(5, 7), 16);
  const tr2 = parseInt(t.wallTop.slice(1, 3), 16), tg2 = parseInt(t.wallTop.slice(3, 5), 16), tb2 = parseInt(t.wallTop.slice(5, 7), 16);
  const acR = parseInt(t.accent.slice(1, 3), 16), acG = parseInt(t.accent.slice(3, 5), 16), acB = parseInt(t.accent.slice(5, 7), 16);

  const windBase = G.time * 1.8;
  const windGust = Math.sin(G.time * 0.4) * 0.5 + 0.5;
  const windStrength = 1 + windGust * 0.6;
  const globalLight = 0.85 + Math.sin(G.time * 0.1) * 0.08;
  const camCX = G.camera.x + canvas.width * 0.5;
  const camCY = G.camera.y + canvas.height * 0.5;

  // --- Pass 1: ground, water, paths, tall grass, doors ---
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const tile = G.area.tiles[y]?.[x] ?? 1;
      if (tile === 1) continue;
      const sx = Math.floor(x * TILE - G.camera.x);
      const sy = Math.floor(y * TILE - G.camera.y);
      const n = noiseAt(x, y);
      const n2 = noiseAt(x + 100, y + 100);
      const n3 = noiseAt(x + 200, y + 200);
      const n4 = noiseAt(x + 300, y + 300);
      const wallAbove = (G.area.tiles[y - 1]?.[x] === 1);
      const wallBelow = (G.area.tiles[y + 1]?.[x] === 1);
      const wallLeft = (G.area.tiles[y]?.[x - 1] === 1);
      const wallRight = (G.area.tiles[y]?.[x + 1] === 1);
      const h1 = hash(x, y);
      const h2 = hashf(x * 7, y * 11);
      const h3 = hashf(x * 13, y * 17);

      // Atmospheric distance haze
      const tileCX = x * TILE + TILE * 0.5;
      const tileCY = y * TILE + TILE * 0.5;
      const distFromCam = Math.sqrt((tileCX - camCX) ** 2 + (tileCY - camCY) ** 2);
      const hazeFactor = Math.min(distFromCam / 500, 0.35);

      // ========== WATER TILES ==========
      if (tile === 2) {
        const w1 = Math.sin(G.time * 1.5 + x * 0.8 + y * 0.6) * 0.12;
        const w2 = Math.sin(G.time * 2.1 + x * 1.2 - y * 0.4) * 0.08;
        const w3 = Math.sin(G.time * 0.8 + x * 0.3 + y * 1.1) * 0.06;
        const w4 = Math.sin(G.time * 3.2 + x * 2.0 + y * 0.2) * 0.04;
        const w5 = Math.sin(G.time * 0.5 - x * 0.5 + y * 1.5) * 0.03;
        const w6 = Math.sin(G.time * 4.1 + x * 3.1 - y * 1.2) * 0.02;
        const w7 = Math.sin(G.time * 0.3 + x * 0.1 + y * 2.0) * 0.015;
        const wave = w1 + w2 + w3 + w4 + w5 + w6 + w7;
        const depth = 0.5 + n * 0.5;

        const adjLeft = G.area.tiles[y]?.[x - 1]; const adjRight = G.area.tiles[y]?.[x + 1];
        const adjUp = G.area.tiles[y - 1]?.[x]; const adjDown = G.area.tiles[y + 1]?.[x];
        const adjUL = G.area.tiles[y - 1]?.[x - 1]; const adjUR = G.area.tiles[y - 1]?.[x + 1];
        const adjDL = G.area.tiles[y + 1]?.[x - 1]; const adjDR = G.area.tiles[y + 1]?.[x + 1];
        const edgeDist = Math.min(
          adjLeft === 2 ? 1 : 0.2, adjRight === 2 ? 1 : 0.2,
          adjUp === 2 ? 1 : 0.2, adjDown === 2 ? 1 : 0.2
        );
        const depthMul = 0.5 + edgeDist * 0.5;

        // Deep water gradient base with multi-layer depth
        const waterBase = th === 'underwater' ? [15, 55, 100] :
                          th === 'mushroom' ? [25, 20, 55] :
                          th === 'crystal' ? [10, 35, 70] :
                          th === 'shadow' ? [8, 12, 30] : [12, 40, 85];
        const bR = Math.floor(clamp(waterBase[0] + wave * 25 * depth * depthMul, 0, 60));
        const bG = Math.floor(clamp(waterBase[1] + n * 20 + wave * 40 * depth * depthMul, 15, 110));
        const bB = Math.floor(clamp(waterBase[2] + n * 35 + w2 * 25 + (1 - depthMul) * 30, 40, 170));
        ctx.fillStyle = `rgb(${bR},${bG},${bB})`;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

        // 3D sky reflection gradient (lighter at top, darker at bottom for depth)
        const skyGrad = ctx.createLinearGradient(sx, sy, sx, sy + TILE);
        skyGrad.addColorStop(0, `rgba(${clamp(bR + 45, 0, 255)},${clamp(bG + 55, 0, 255)},${clamp(bB + 65, 0, 255)},0.35)`);
        skyGrad.addColorStop(0.4, `rgba(${clamp(bR + 15, 0, 255)},${clamp(bG + 20, 0, 255)},${clamp(bB + 30, 0, 255)},0.15)`);
        skyGrad.addColorStop(1, `rgba(0,5,20,0.25)`);
        ctx.fillStyle = skyGrad;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

        // Directional specular highlights on wave peaks (sun reflection)
        const waveHeight = w1 + w2 + w3;
        if (waveHeight > 0.08) {
          const specIntensity = clamp((waveHeight - 0.08) * 5, 0, 0.45);
          const wNdx = (noiseAt(x + 1, y) - noiseAt(x - 1, y)) * 0.5;
          const wNdy = (noiseAt(x, y + 1) - noiseAt(x, y - 1)) * 0.5;
          const specDotX = LIGHT_DIR_X * 0.6 + wNdx * 0.4;
          const specDotY = LIGHT_DIR_Y * 0.6 + wNdy * 0.4;
          const specDot = clamp(specDotX + specDotY, 0, 1);
          const specAlpha = specIntensity * specDot;
          if (specAlpha > 0.02) {
            const specGrad = ctx.createRadialGradient(
              sx + TILE * (0.3 + LIGHT_DIR_X * 0.4), sy + TILE * (0.2 + LIGHT_DIR_Y * 0.3), 0,
              sx + TILE * 0.5, sy + TILE * 0.5, TILE * 0.6
            );
            specGrad.addColorStop(0, `rgba(255,255,240,${specAlpha})`);
            specGrad.addColorStop(0.4, `rgba(220,240,255,${specAlpha * 0.4})`);
            specGrad.addColorStop(1, 'rgba(200,230,255,0)');
            ctx.fillStyle = specGrad;
            ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
          }
        }
        // Wave trough shadows (darken between wave peaks for 3D volume)
        if (waveHeight < -0.06) {
          const troughAlpha = clamp((-waveHeight - 0.06) * 4, 0, 0.3);
          ctx.fillStyle = `rgba(0,5,20,${troughAlpha})`;
          ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
        }

        // Underwater parallax - faint rocks/sand shifted by refraction
        if (depthMul > 0.6) {
          const refractX = Math.sin(G.time * 0.8 + x * 1.5) * 2;
          const refractY = Math.cos(G.time * 0.6 + y * 1.3) * 1.5;
          const parCount = 2 + (hash(x * 401, y * 409) % 3);
          for (let pi = 0; pi < parCount; pi++) {
            const prX = sx + (hash(x * 419 + pi * 23, y * 421) % (TILE - 4)) + 2 + refractX;
            const prY = sy + (hash(x * 431 + pi * 17, y * 433) % (TILE - 4)) + 2 + refractY;
            const prR = 1.5 + (hash(x * 439 + pi, y * 443) % 3);
            const prAlpha = clamp(0.08 * depthMul, 0, 0.12);
            ctx.fillStyle = `rgba(60,50,35,${prAlpha})`;
            ctx.beginPath(); ctx.ellipse(prX, prY, prR, prR * 0.5, hashf(x + pi, y) * 3.14, 0, PI2); ctx.fill();
            ctx.fillStyle = `rgba(80,70,50,${prAlpha * 0.5})`;
            ctx.beginPath(); ctx.ellipse(prX - 0.5, prY - 0.3, prR * 0.4, prR * 0.2, 0, 0, PI2); ctx.fill();
          }
        }

        // Depth gradient overlay (darker center, lighter edges)
        const depthGrad = ctx.createRadialGradient(sx + TILE * 0.5, sy + TILE * 0.5, 2, sx + TILE * 0.5, sy + TILE * 0.5, TILE * 0.7);
        depthGrad.addColorStop(0, `rgba(0,10,30,${0.15 * depthMul})`);
        depthGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = depthGrad;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

        // Rocky riverbed showing through
        if (edgeDist < 0.5) {
          const stoneCount = 2 + (h1 % 3);
          for (let si = 0; si < stoneCount; si++) {
            const stX = sx + (hash(x * 173 + si, y * 179) % (TILE - 6)) + 3;
            const stY = sy + (hash(x * 181 + si, y * 191) % (TILE - 6)) + 3;
            const stR = 2 + (hash(x * 193 + si, y * 197) % 3);
            const wobble = Math.sin(G.time * 0.5 + si + x) * 0.3;
            ctx.fillStyle = `rgba(${bR + 20},${bG + 15},${bB - 5},${0.2 + wobble * 0.05})`;
            ctx.beginPath(); ctx.ellipse(stX, stY, stR, stR * 0.55, hashf(x + si, y) * 0.01, 0, PI2); ctx.fill();
            ctx.fillStyle = `rgba(${bR + 35},${bG + 25},${bB + 5},0.1)`;
            ctx.beginPath(); ctx.ellipse(stX - 0.8, stY - 0.5, stR * 0.4, stR * 0.25, 0, 0, PI2); ctx.fill();
          }
        }

        // Multi-frequency caustic network
        for (let ci = 0; ci < 5; ci++) {
          const phase = ci * 1.26 + G.time * (0.7 + ci * 0.25);
          const causticAlpha = 0.04 + wave * 0.08 + Math.sin(G.time * 0.5 + ci) * 0.02;
          ctx.strokeStyle = th === 'mushroom' ? `rgba(180,120,220,${causticAlpha})` :
                            th === 'crystal' ? `rgba(100,200,255,${causticAlpha + 0.02})` :
                            `rgba(140,220,255,${causticAlpha})`;
          ctx.lineWidth = 0.6 + ci * 0.1;
          ctx.beginPath();
          for (let step = 0; step < 8; step++) {
            const t2 = step / 7;
            const cx2 = sx + t2 * TILE + Math.sin(phase + t2 * 4.5 + y * 0.5) * 5;
            const cy2 = sy + (ci / 5) * TILE + Math.cos(phase + t2 * 3.5 + x * 0.5) * 4.5;
            if (step === 0) ctx.moveTo(cx2, cy2); else ctx.lineTo(cx2, cy2);
          }
          ctx.stroke();
        }

        // Bright specular caustic spots
        for (let sp = 0; sp < 3; sp++) {
          const specPhase = G.time * (2.2 + sp * 0.8) + x * (3 + sp * 1.5) + y * (2 - sp * 0.5);
          const specX = sx + 5 + sp * 10 + Math.sin(specPhase) * 7;
          const specY = sy + 6 + sp * 9 + Math.cos(specPhase * 0.7) * 7;
          const specA = Math.max(0, Math.sin(specPhase * 1.3)) * 0.22 * depth;
          if (specA > 0.03) {
            ctx.fillStyle = `rgba(220,245,255,${specA})`;
            ctx.beginPath(); ctx.arc(specX, specY, 2.2 - sp * 0.3, 0, PI2); ctx.fill();
            ctx.fillStyle = `rgba(255,255,255,${specA * 0.5})`;
            ctx.beginPath(); ctx.arc(specX - 0.5, specY - 0.5, 0.8, 0, PI2); ctx.fill();
          }
        }

        // Shore foam with individual bubbles and animated wash
        const foamBase = 0.28 + Math.sin(G.time * 2 + x + y) * 0.12;
        const drawShore = (edgeX, edgeY, edgeW, edgeH, adj, dir) => {
          if (adj !== undefined && adj !== 2) {
            const fg = ctx.createLinearGradient(
              dir === 'h' ? edgeX : edgeX,
              dir === 'h' ? edgeY : edgeY,
              dir === 'h' ? edgeX : edgeX + edgeW,
              dir === 'h' ? edgeY + edgeH : edgeY
            );
            fg.addColorStop(0, `rgba(200,235,250,${foamBase * 0.9})`);
            fg.addColorStop(0.3, `rgba(190,225,245,${foamBase * 0.6})`);
            fg.addColorStop(0.6, `rgba(180,220,240,${foamBase * 0.3})`);
            fg.addColorStop(1, `rgba(160,210,235,0)`);
            ctx.fillStyle = fg;
            ctx.fillRect(edgeX, edgeY, edgeW, edgeH);
            for (let fb = 0; fb < 5; fb++) {
              const fbx = edgeX + (hash(x * 199 + fb, y * 211) % Math.max(1, edgeW));
              const fby = edgeY + (hash(x * 211 + fb, y * 199) % Math.max(1, edgeH));
              const fbr = 0.6 + (hash(x + fb * 7, y + fb * 11) % 3) * 0.3;
              const fbAlpha = foamBase * (0.4 + Math.sin(G.time * 4.5 + fb * 2.3 + x) * 0.3);
              ctx.fillStyle = `rgba(235,248,255,${clamp(fbAlpha, 0, 1)})`;
              ctx.beginPath(); ctx.arc(fbx, fby, fbr, 0, PI2); ctx.fill();
            }
            // Animated foam line edge
            const foamLineAlpha = foamBase * 0.5 * (0.5 + Math.sin(G.time * 3 + x * 2 + y) * 0.5);
            ctx.strokeStyle = `rgba(240,250,255,${clamp(foamLineAlpha, 0, 0.5)})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            if (dir === 'h') {
              for (let i = 0; i < 6; i++) {
                const fx = edgeX + i * (edgeW / 5);
                const fy = edgeY + Math.sin(G.time * 3 + i * 1.5 + x) * 1.5;
                if (i === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
              }
            } else {
              for (let i = 0; i < 6; i++) {
                const fx = edgeX + Math.sin(G.time * 3 + i * 1.5 + y) * 1.5;
                const fy = edgeY + i * (edgeH / 5);
                if (i === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
              }
            }
            ctx.stroke();
          }
        };
        drawShore(sx, sy, 6, TILE, adjLeft, 'v');
        drawShore(sx + TILE - 6, sy, 6, TILE, adjRight, 'v');
        drawShore(sx, sy, TILE, 6, adjUp, 'h');
        drawShore(sx, sy + TILE - 6, TILE, 6, adjDown, 'h');

        // 3D water edge banks (visible depth where water meets land)
        if (adjUp !== undefined && adjUp !== 2) {
          const bankGrad = ctx.createLinearGradient(sx, sy, sx, sy + 5);
          bankGrad.addColorStop(0, 'rgba(60,45,30,0.3)');
          bankGrad.addColorStop(0.4, 'rgba(50,40,25,0.15)');
          bankGrad.addColorStop(1, `rgba(${bR},${bG},${bB},0)`);
          ctx.fillStyle = bankGrad;
          ctx.fillRect(sx, sy, TILE, 5);
        }
        if (adjDown !== undefined && adjDown !== 2) {
          const bankGrad = ctx.createLinearGradient(sx, sy + TILE - 4, sx, sy + TILE);
          bankGrad.addColorStop(0, `rgba(${bR},${bG},${bB},0)`);
          bankGrad.addColorStop(0.6, 'rgba(40,30,20,0.12)');
          bankGrad.addColorStop(1, 'rgba(60,45,30,0.25)');
          ctx.fillStyle = bankGrad;
          ctx.fillRect(sx, sy + TILE - 4, TILE, 4);
        }
        if (adjLeft !== undefined && adjLeft !== 2) {
          const bankGrad = ctx.createLinearGradient(sx, sy, sx + 4, sy);
          bankGrad.addColorStop(0, 'rgba(55,42,28,0.25)');
          bankGrad.addColorStop(1, `rgba(${bR},${bG},${bB},0)`);
          ctx.fillStyle = bankGrad;
          ctx.fillRect(sx, sy, 4, TILE);
        }
        if (adjRight !== undefined && adjRight !== 2) {
          const bankGrad = ctx.createLinearGradient(sx + TILE - 4, sy, sx + TILE, sy);
          bankGrad.addColorStop(0, `rgba(${bR},${bG},${bB},0)`);
          bankGrad.addColorStop(1, 'rgba(55,42,28,0.25)');
          ctx.fillStyle = bankGrad;
          ctx.fillRect(sx + TILE - 4, sy, 4, TILE);
        }

        // Animated spray particles along shore edges
        if (edgeDist < 0.5) {
          const sprayCount = 3 + (h1 % 3);
          for (let sp = 0; sp < sprayCount; sp++) {
            const spPhase = G.time * 3.5 + sp * 2.1 + hashf(x + sp, y) * 6.28;
            const spLife = (spPhase % 2.5) / 2.5;
            if (spLife < 0.8) {
              const spX = sx + (hash(x * 503 + sp * 7, y * 509) % TILE);
              const spY = sy + (hash(x * 521 + sp * 13, y * 523) % TILE) - spLife * 6;
              const spAlpha = clamp((0.8 - spLife) * 0.3, 0, 0.2);
              const spR = 0.5 + spLife * 1.5;
              ctx.fillStyle = `rgba(220,240,255,${spAlpha})`;
              ctx.beginPath(); ctx.arc(spX, spY, spR, 0, PI2); ctx.fill();
            }
          }
        }

        // Corner foam blobs (diagonal adjacency)
        if (adjUL !== undefined && adjUL !== 2) {
          ctx.fillStyle = `rgba(210,240,250,${foamBase * 0.5})`;
          ctx.beginPath(); ctx.arc(sx + 3, sy + 3, 4, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(55,42,28,0.15)';
          ctx.beginPath(); ctx.arc(sx + 2, sy + 2, 3, 0, PI2); ctx.fill();
        }
        if (adjUR !== undefined && adjUR !== 2) {
          ctx.fillStyle = `rgba(210,240,250,${foamBase * 0.5})`;
          ctx.beginPath(); ctx.arc(sx + TILE - 3, sy + 3, 4, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(55,42,28,0.15)';
          ctx.beginPath(); ctx.arc(sx + TILE - 2, sy + 2, 3, 0, PI2); ctx.fill();
        }

        // Animated reeds at water edges (more detailed)
        if ((adjLeft !== undefined && adjLeft !== 2) || (adjUp !== undefined && adjUp !== 2)) {
          const reedCount = 1 + (h1 % 3);
          for (let ri = 0; ri < reedCount; ri++) {
            const reedX = (adjLeft !== undefined && adjLeft !== 2) ? sx + 1 + ri * 3 : sx + (hash(x * 223 + ri, y * 227) % 20);
            const reedY = sy + TILE - 2;
            const reedH = 9 + (hash(x * 229 + ri, y * 233) % 7);
            const reedSway = Math.sin(G.time * 1.0 + reedX * 0.03 + ri * 0.7) * 2.5 * windStrength;
            const reedGreen = 50 + (hash(x + ri, y) % 30);
            ctx.strokeStyle = `rgba(35,${reedGreen},20,0.5)`;
            ctx.lineWidth = 1.8 - ri * 0.2;
            ctx.beginPath(); ctx.moveTo(reedX, reedY);
            ctx.bezierCurveTo(reedX + reedSway * 0.3, reedY - reedH * 0.33, reedX + reedSway * 0.7, reedY - reedH * 0.66, reedX + reedSway, reedY - reedH);
            ctx.stroke();
            // Cattail head
            ctx.fillStyle = `rgba(100,65,30,0.55)`;
            ctx.beginPath(); ctx.ellipse(reedX + reedSway, reedY - reedH - 2, 1.6, 3.5, reedSway * 0.05, 0, PI2); ctx.fill();
            // Pollen puff at top
            if (hash(x + ri * 251, y) % 4 === 0) {
              ctx.fillStyle = `rgba(200,180,100,${0.15 + Math.sin(G.time * 2 + ri) * 0.05})`;
              ctx.beginPath(); ctx.arc(reedX + reedSway, reedY - reedH - 5.5, 1.5, 0, PI2); ctx.fill();
            }
          }
        }

        // Lily pads with detailed veins, water droplets, and rare frog
        if ((th === 'forest' || th === 'hill' || th === 'treetop' || th === 'mushroom') && h1 % 5 === 0) {
          const padCount = 1 + (hash(x * 71, y * 73) % 2);
          for (let pi = 0; pi < padCount; pi++) {
            const lpx = sx + 6 + (hash(x * 79 + pi * 3, y * 83) % 18);
            const lpy = sy + 6 + (hash(x * 83 + pi * 5, y * 79) % 18);
            const lpBob = Math.sin(G.time * 1.0 + x * 2 + y + pi) * 1.8;
            const lpAng = (hash(x + pi, y) % 100) * 0.0628;
            const lpR = 4.5 + (hash(x * 237 + pi, y * 241) % 3);
            const lpNotch = (hash(x * 243 + pi, y * 247) % 100) * 0.0628;
            // Pad shadow on water
            ctx.fillStyle = `rgba(5,20,15,0.22)`;
            ctx.beginPath(); ctx.ellipse(lpx + 1.2, lpy + lpBob + 1.5, lpR + 0.5, lpR * 0.65, lpAng, 0, PI2); ctx.fill();
            // Pad body gradient
            const lpCol = th === 'mushroom' ? [60, 90, 70] : [55, 120, 40];
            const lpGrad = ctx.createRadialGradient(lpx - 1, lpy + lpBob - 1, 0.5, lpx, lpy + lpBob, lpR);
            lpGrad.addColorStop(0, `rgba(${lpCol[0] + 25},${lpCol[1] + 30},${lpCol[2] + 15},0.8)`);
            lpGrad.addColorStop(0.5, `rgba(${lpCol[0]},${lpCol[1]},${lpCol[2]},0.75)`);
            lpGrad.addColorStop(1, `rgba(${lpCol[0] - 15},${lpCol[1] - 20},${lpCol[2] - 10},0.65)`);
            ctx.fillStyle = lpGrad;
            ctx.beginPath(); ctx.ellipse(lpx, lpy + lpBob, lpR, lpR * 0.65, lpAng, lpNotch + 0.15, lpNotch + PI2 - 0.15); ctx.lineTo(lpx, lpy + lpBob); ctx.fill();
            // Vein lines (radial + bifurcating)
            ctx.strokeStyle = `rgba(${lpCol[0] - 20},${lpCol[1] - 30},${lpCol[2] - 15},0.4)`;
            ctx.lineWidth = 0.35;
            for (let v = 0; v < 6; v++) {
              const va = lpAng + v * 1.05 - 2.6;
              const vEndX = lpx + Math.cos(va) * lpR * 0.85;
              const vEndY = lpy + lpBob + Math.sin(va) * lpR * 0.55;
              ctx.beginPath(); ctx.moveTo(lpx, lpy + lpBob);
              ctx.lineTo(vEndX, vEndY);
              ctx.stroke();
              // Bifurcation at tip
              if (v % 2 === 0) {
                ctx.beginPath(); ctx.moveTo(vEndX * 0.7 + lpx * 0.3, (lpy + lpBob) * 0.3 + vEndY * 0.7);
                ctx.lineTo(vEndX + Math.cos(va + 0.4) * 1.5, vEndY + Math.sin(va + 0.4) * 1);
                ctx.stroke();
              }
            }
            // Rim highlight
            ctx.strokeStyle = `rgba(${lpCol[0] + 40},${lpCol[1] + 50},${lpCol[2] + 30},0.2)`;
            ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.ellipse(lpx, lpy + lpBob, lpR - 0.5, lpR * 0.6, lpAng, lpNotch + 0.3, lpNotch + 2.5); ctx.stroke();
            // Specular highlight
            ctx.fillStyle = `rgba(180,230,160,0.22)`;
            ctx.beginPath(); ctx.ellipse(lpx - 1.5, lpy + lpBob - 1, lpR * 0.3, lpR * 0.18, lpAng - 0.3, 0, PI2); ctx.fill();
            // Water droplets sitting on pad
            if (hash(x * 253 + pi, y * 257) % 3 === 0) {
              for (let dr = 0; dr < 2; dr++) {
                const drX = lpx + (hash(x + dr * 11 + pi, y) % 5) - 2;
                const drY = lpy + lpBob + (hash(x, y + dr * 7 + pi) % 3) - 1;
                ctx.fillStyle = 'rgba(170,220,240,0.35)';
                ctx.beginPath(); ctx.arc(drX, drY, 0.7, 0, PI2); ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.5)';
                ctx.beginPath(); ctx.arc(drX - 0.2, drY - 0.2, 0.25, 0, PI2); ctx.fill();
              }
            }
            // Rare frog sitting on pad
            if (pi === 0 && hash(x * 259, y * 263) % 12 === 0) {
              const frogBob = Math.sin(G.time * 0.5 + x * 3) * 0.5;
              const frogDir = (hash(x * 269, y * 271) % 2) ? 1 : -1;
              // Frog body
              ctx.fillStyle = th === 'mushroom' ? 'rgba(80,50,100,0.75)' : 'rgba(50,110,35,0.8)';
              ctx.beginPath(); ctx.ellipse(lpx, lpy + lpBob - 1.5 + frogBob, 2.8, 2, 0, 0, PI2); ctx.fill();
              // Head
              ctx.fillStyle = th === 'mushroom' ? 'rgba(90,60,110,0.7)' : 'rgba(60,130,45,0.75)';
              ctx.beginPath(); ctx.arc(lpx + frogDir * 1, lpy + lpBob - 3.5 + frogBob, 1.8, 0, PI2); ctx.fill();
              // Eye bumps
              ctx.fillStyle = th === 'mushroom' ? 'rgba(120,80,140,0.8)' : 'rgba(80,150,55,0.8)';
              ctx.beginPath(); ctx.arc(lpx + frogDir * 0.3, lpy + lpBob - 4.5 + frogBob, 0.9, 0, PI2); ctx.fill();
              ctx.beginPath(); ctx.arc(lpx + frogDir * 1.8, lpy + lpBob - 4.5 + frogBob, 0.9, 0, PI2); ctx.fill();
              // Pupils
              ctx.fillStyle = '#181818';
              ctx.beginPath(); ctx.arc(lpx + frogDir * 0.3, lpy + lpBob - 4.5 + frogBob, 0.4, 0, PI2); ctx.fill();
              ctx.beginPath(); ctx.arc(lpx + frogDir * 1.8, lpy + lpBob - 4.5 + frogBob, 0.4, 0, PI2); ctx.fill();
              // Hind legs
              ctx.strokeStyle = th === 'mushroom' ? 'rgba(70,45,90,0.5)' : 'rgba(45,100,30,0.5)';
              ctx.lineWidth = 1;
              ctx.beginPath(); ctx.moveTo(lpx - 2, lpy + lpBob - 0.5 + frogBob);
              ctx.quadraticCurveTo(lpx - 3.5, lpy + lpBob + 1 + frogBob, lpx - 2.5, lpy + lpBob + 2 + frogBob);
              ctx.stroke();
            }
          }
        }

        // Animated fish with detailed bodies
        if (h2 % 8 === 0) {
          const fishCount = 1 + (hash(x * 89, y * 97) % 2);
          for (let fi = 0; fi < fishCount; fi++) {
            const fishT = G.time * (0.5 + fi * 0.2) + hashf(x + fi, y) * 0.01;
            const fishX = sx + ((fishT * 20 + hashf(x * 101 + fi, y) * 0.1) % (TILE + 10)) - 5;
            const fishY = sy + 6 + (hash(x * 103 + fi, y * 107) % 16);
            const fishDir = (hash(x * 109 + fi, y * 113) % 2) ? 1 : -1;
            const fishLen = 4 + (hash(x * 127 + fi, y * 131) % 4);
            const tailWag = Math.sin(G.time * 7 + hashf(x, y) + fi * 2) * 2.5;
            // Shadow underneath
            ctx.fillStyle = `rgba(3,10,25,0.12)`;
            ctx.beginPath(); ctx.ellipse(fishX, fishY + 2, fishLen, fishLen * 0.3, 0, 0, PI2); ctx.fill();
            // Fish body with theme-dependent color
            const fishPalette = th === 'underwater' ? [[200,160,80], [80,180,130], [220,100,70]] :
                                th === 'mushroom' ? [[160,80,180], [120,100,160], [180,120,200]] :
                                th === 'crystal' ? [[80,160,200], [100,200,180], [150,180,220]] :
                                [[180,140,60], [120,160,80], [200,120,60]];
            const fCol = fishPalette[hash(x * 137 + fi, y * 139) % fishPalette.length];
            // Body gradient
            const fishGrad = ctx.createLinearGradient(fishX - fishLen * fishDir, fishY - fishLen * 0.3, fishX - fishLen * fishDir, fishY + fishLen * 0.3);
            fishGrad.addColorStop(0, `rgba(${fCol[0] + 30},${fCol[1] + 20},${fCol[2] + 15},0.45)`);
            fishGrad.addColorStop(0.5, `rgba(${fCol[0]},${fCol[1]},${fCol[2]},0.4)`);
            fishGrad.addColorStop(1, `rgba(${fCol[0] - 20},${fCol[1] - 15},${fCol[2] - 10},0.35)`);
            ctx.fillStyle = fishGrad;
            ctx.beginPath();
            ctx.moveTo(fishX + fishLen * fishDir, fishY);
            ctx.quadraticCurveTo(fishX, fishY - fishLen * 0.4, fishX - fishLen * fishDir, fishY);
            ctx.quadraticCurveTo(fishX, fishY + fishLen * 0.4, fishX + fishLen * fishDir, fishY);
            ctx.fill();
            // Tail fin (animated)
            ctx.fillStyle = `rgba(${fCol[0] - 10},${fCol[1] - 5},${fCol[2]},0.35)`;
            ctx.beginPath();
            ctx.moveTo(fishX - fishLen * fishDir, fishY);
            ctx.lineTo(fishX - (fishLen + 3) * fishDir, fishY - 2.5 + tailWag);
            ctx.lineTo(fishX - (fishLen + 3) * fishDir, fishY + 2.5 + tailWag);
            ctx.closePath(); ctx.fill();
            // Dorsal fin
            ctx.fillStyle = `rgba(${fCol[0] + 10},${fCol[1]},${fCol[2] - 10},0.25)`;
            ctx.beginPath();
            ctx.moveTo(fishX + fishLen * 0.3 * fishDir, fishY);
            ctx.lineTo(fishX, fishY - fishLen * 0.5);
            ctx.lineTo(fishX - fishLen * 0.3 * fishDir, fishY);
            ctx.fill();
            // Eye
            ctx.fillStyle = 'rgba(10,20,30,0.35)';
            ctx.beginPath(); ctx.arc(fishX + (fishLen * 0.5) * fishDir, fishY - 0.5, 0.9, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.15)';
            ctx.beginPath(); ctx.arc(fishX + (fishLen * 0.5 + 0.3) * fishDir, fishY - 0.8, 0.3, 0, PI2); ctx.fill();
            // Scales (subtle cross-hatch pattern)
            ctx.strokeStyle = `rgba(${fCol[0] + 15},${fCol[1] + 10},${fCol[2] + 5},0.1)`;
            ctx.lineWidth = 0.3;
            for (let sc = 0; sc < 3; sc++) {
              const scX = fishX + (sc - 1) * fishLen * 0.3 * fishDir;
              ctx.beginPath(); ctx.arc(scX, fishY, fishLen * 0.2, 0, PI2); ctx.stroke();
            }
          }
        }

        // Water bugs with ripple rings
        if (h3 % 18 === 0) {
          const bugT = G.time * 1.5 + h1 * 0.02;
          const bugX = sx + 16 + Math.sin(bugT) * 10;
          const bugY = sy + 16 + Math.cos(bugT * 0.7) * 8;
          ctx.fillStyle = 'rgba(40,40,30,0.35)';
          ctx.beginPath(); ctx.ellipse(bugX, bugY, 2.2, 1.2, bugT * 0.1, 0, PI2); ctx.fill();
          // Leg ripples (6 legs)
          for (let leg = 0; leg < 6; leg++) {
            const la = leg * 1.047;
            const lx = bugX + Math.cos(la) * 3.5;
            const ly = bugY + Math.sin(la) * 2.5;
            const rippleR = 1.2 + Math.sin(G.time * 3.5 + leg * 1.5) * 0.6;
            ctx.strokeStyle = `rgba(180,220,250,${0.1 + Math.sin(G.time * 4 + leg) * 0.05})`;
            ctx.lineWidth = 0.4;
            ctx.beginPath(); ctx.arc(lx, ly, rippleR, 0, PI2); ctx.stroke();
            ctx.beginPath(); ctx.arc(lx, ly, rippleR + 1.5, 0, PI2); ctx.stroke();
          }
        }

        // Dragonfly hovering above water
        if (hash(x * 277, y * 281) % 25 === 0) {
          const dfT = G.time * 2 + hashf(x * 283, y * 293);
          const dfX = sx + 16 + Math.sin(dfT * 0.5) * 10;
          const dfY = sy + 8 + Math.cos(dfT * 0.3) * 4 + Math.sin(dfT * 1.5) * 2;
          const dfShadowY = sy + 20 + Math.cos(dfT * 0.3) * 2;
          // Shadow on water
          ctx.fillStyle = 'rgba(0,0,0,0.08)';
          ctx.beginPath(); ctx.ellipse(dfX, dfShadowY, 3, 1, 0, 0, PI2); ctx.fill();
          // Body
          ctx.fillStyle = th === 'mushroom' ? 'rgba(120,60,180,0.6)' : 'rgba(30,80,120,0.6)';
          ctx.beginPath(); ctx.ellipse(dfX, dfY, 3.5, 0.8, Math.sin(dfT * 0.5) * 0.2, 0, PI2); ctx.fill();
          // Wings (flapping fast)
          const wingPhase = G.time * 25;
          const wingAngle = Math.sin(wingPhase) * 0.4;
          ctx.fillStyle = 'rgba(180,220,240,0.2)';
          ctx.beginPath(); ctx.ellipse(dfX - 1, dfY - 1 + wingAngle, 4, 1.5, -0.3 + wingAngle, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(dfX - 1, dfY + 1 - wingAngle, 4, 1.5, 0.3 - wingAngle, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(dfX + 1, dfY - 0.5 + wingAngle * 0.5, 3, 1.2, -0.2 + wingAngle * 0.5, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(dfX + 1, dfY + 0.5 - wingAngle * 0.5, 3, 1.2, 0.2 - wingAngle * 0.5, 0, PI2); ctx.fill();
          // Eyes
          ctx.fillStyle = 'rgba(40,120,180,0.5)';
          ctx.beginPath(); ctx.arc(dfX + 3, dfY - 0.5, 0.8, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.arc(dfX + 3, dfY + 0.5, 0.8, 0, PI2); ctx.fill();
        }

        // Floating debris with detail
        if (h2 % 7 === 0) {
          const dbT = G.time * 0.25 + hashf(x * 281, y * 283) * 0.01;
          const dbX = sx + ((dbT * 14) % TILE);
          const dbY = sy + 10 + (hash(x * 293, y * 307) % 14) + Math.sin(G.time * 1.0 + x) * 1.8;
          const dbRot = G.time * 0.3 + hashf(x * 311, y * 313) * 0.01;
          const dbType = hash(x * 317, y * 319) % 4;
          if (dbType === 0) {
            ctx.strokeStyle = 'rgba(90,65,25,0.35)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(dbX - 3.5, dbY + Math.sin(dbRot) * 0.5);
            ctx.lineTo(dbX + 3.5, dbY - Math.sin(dbRot) * 0.5); ctx.stroke();
            // Branch stub
            ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(dbX + 1, dbY);
            ctx.lineTo(dbX + 2, dbY - 1.5); ctx.stroke();
          } else if (dbType === 1) {
            ctx.fillStyle = 'rgba(55,95,28,0.3)';
            ctx.beginPath(); ctx.ellipse(dbX, dbY, 2.5, 1.2, dbRot, 0, PI2); ctx.fill();
            ctx.strokeStyle = 'rgba(40,70,20,0.2)';
            ctx.lineWidth = 0.3;
            ctx.beginPath(); ctx.moveTo(dbX - 1.5, dbY); ctx.lineTo(dbX + 1.5, dbY); ctx.stroke();
          } else if (dbType === 2) {
            const petalCol = th === 'mushroom' ? [200, 130, 220] : [220, 160, 180];
            ctx.fillStyle = `rgba(${petalCol[0]},${petalCol[1]},${petalCol[2]},0.25)`;
            ctx.beginPath(); ctx.ellipse(dbX, dbY, 1.8, 0.9, dbRot, 0, PI2); ctx.fill();
          } else {
            // Seed pod
            ctx.fillStyle = 'rgba(140,100,50,0.25)';
            ctx.beginPath(); ctx.arc(dbX, dbY, 1, 0, PI2); ctx.fill();
          }
        }

        // Underwater vegetation
        if (h3 % 3 === 0) {
          const strandCount = 3 + (hash(x * 127, y * 131) % 4);
          for (let s = 0; s < strandCount; s++) {
            const stX = sx + 2 + s * 6 + (hash(x + s * 137, y) % 7);
            const stSway = Math.sin(G.time * 1.3 + stX * 0.04 + s * 0.8) * 4 * windStrength;
            const stH = 7 + (hash(x + s, y + s * 3) % 7);
            const stGreen = th === 'mushroom' ? 40 + (hash(x * 3 + s, y * 5) % 30) : 55 + (hash(x * 3 + s, y * 5) % 40);
            const stBlue = th === 'mushroom' ? stGreen + 20 : 30;
            ctx.strokeStyle = `rgba(20,${stGreen},${stBlue},0.35)`;
            ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.moveTo(stX, sy + TILE - 1);
            ctx.bezierCurveTo(stX + stSway * 0.3, sy + TILE - stH * 0.3, stX + stSway * 0.7, sy + TILE - stH * 0.65, stX + stSway, sy + TILE - 1 - stH);
            ctx.stroke();
            if (hash(x + s * 317, y + s) % 2 === 0) {
              ctx.fillStyle = `rgba(25,${stGreen + 15},${stBlue + 5},0.22)`;
              ctx.beginPath(); ctx.ellipse(stX + stSway, sy + TILE - 1 - stH, 2.2, 1, stSway * 0.08, 0, PI2); ctx.fill();
            }
          }
        }

        // Surface sparkles
        for (let sk = 0; sk < 3; sk++) {
          const sparkle = Math.sin(G.time * (5 + sk * 1.7) + x * (17 + sk * 2.5) + y * (13 - sk * 1.8));
          if (sparkle > 0.88) {
            const spx = sx + (hashf(x * (139 + sk * 10), y * (149 + sk * 10)) % TILE);
            const spy = sy + (hashf(x * (149 + sk * 10), y * (139 + sk * 10)) % TILE);
            const spAlpha = (sparkle - 0.88) * 6;
            ctx.fillStyle = `rgba(255,255,255,${clamp(spAlpha, 0, 0.65)})`;
            ctx.beginPath(); ctx.arc(spx, spy, 1.3, 0, PI2); ctx.fill();
            ctx.strokeStyle = `rgba(255,255,255,${clamp(spAlpha * 0.4, 0, 0.3)})`;
            ctx.lineWidth = 0.4;
            ctx.beginPath(); ctx.moveTo(spx - 2.5, spy); ctx.lineTo(spx + 2.5, spy); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(spx, spy - 2.5); ctx.lineTo(spx, spy + 2.5); ctx.stroke();
          }
        }

        // Bubbles rising from deep spots
        if (hash(x * 331, y * 337) % 10 === 0) {
          for (let bi = 0; bi < 3; bi++) {
            const bubPhase = G.time * (1.5 + bi * 0.5) + hashf(x + bi * 7, y) * 0.01;
            const bubY2 = sy + TILE - ((bubPhase * 12) % (TILE + 5));
            const bubX = sx + (hash(x * 341 + bi, y * 347) % TILE) + Math.sin(bubPhase * 2) * 2;
            const bubR = 0.8 + bi * 0.3;
            if (bubY2 > sy) {
              ctx.strokeStyle = `rgba(180,220,245,${0.2 - bi * 0.05})`;
              ctx.lineWidth = 0.4;
              ctx.beginPath(); ctx.arc(bubX, bubY2, bubR, 0, PI2); ctx.stroke();
              ctx.fillStyle = `rgba(220,240,255,${0.1 - bi * 0.02})`;
              ctx.beginPath(); ctx.arc(bubX - bubR * 0.3, bubY2 - bubR * 0.3, bubR * 0.3, 0, PI2); ctx.fill();
            }
          }
        }

        // Water-door glow reflection
        if (adjLeft === 4 || adjRight === 4 || adjUp === 4 || adjDown === 4) {
          const refAlpha = 0.07 + Math.sin(G.time * 1.5) * 0.03;
          ctx.fillStyle = `rgba(255,200,100,${refAlpha})`;
          ctx.fillRect(sx, sy, TILE, TILE);
        }

        // Lily pad with flower (rare)
        if (hash(x * 2003, y * 2011) % 18 === 0) {
          const lpX = sx + (hash(x * 2017, y * 2027) % (TILE - 10)) + 5;
          const lpY = sy + (hash(x * 2029, y * 2039) % (TILE - 10)) + 5;
          const lpR = 3.5 + hash(x * 2041, y * 2053) % 2;
          const lpBob = Math.sin(G.time * 0.6 + x * 0.5 + y * 0.3) * 0.5;
          const lpRot = G.time * 0.05 + hashf(x, y) * 0.01;
          ctx.fillStyle = 'rgba(0,0,0,0.06)';
          ctx.beginPath(); ctx.ellipse(lpX + 0.5, lpY + lpBob + 0.5, lpR + 0.5, lpR * 0.7 + 0.3, 0, 0, PI2); ctx.fill();
          const lpGrad = ctx.createRadialGradient(lpX - 1, lpY + lpBob - 1, 0, lpX, lpY + lpBob, lpR);
          lpGrad.addColorStop(0, 'rgba(50,130,40,0.65)');
          lpGrad.addColorStop(0.7, 'rgba(35,110,30,0.6)');
          lpGrad.addColorStop(1, 'rgba(30,90,25,0.5)');
          ctx.fillStyle = lpGrad;
          ctx.beginPath(); ctx.ellipse(lpX, lpY + lpBob, lpR, lpR * 0.7, lpRot, 0.15, PI2 - 0.15); ctx.lineTo(lpX, lpY + lpBob); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(25,70,20,0.3)';
          ctx.lineWidth = 0.3;
          for (let vn = 0; vn < 5; vn++) {
            const va = vn * 1.1 + 0.3;
            ctx.beginPath(); ctx.moveTo(lpX, lpY + lpBob);
            ctx.lineTo(lpX + Math.cos(va + lpRot) * lpR * 0.9, lpY + lpBob + Math.sin(va + lpRot) * lpR * 0.6);
            ctx.stroke();
          }
          if (hash(x * 2063, y * 2069) % 3 === 0) {
            const flX = lpX + Math.cos(lpRot + 0.5) * lpR * 0.3;
            const flY = lpY + lpBob - 1.5 + Math.sin(lpRot + 0.5) * lpR * 0.2;
            const flCol = hash(x * 2071, y * 2083) % 3;
            const flColors = [[255, 180, 200], [255, 255, 150], [255, 200, 100]];
            const fc = flColors[flCol];
            for (let pt2 = 0; pt2 < 5; pt2++) {
              const pa = pt2 * 1.2566 + G.time * 0.1;
              ctx.fillStyle = `rgba(${fc[0]},${fc[1]},${fc[2]},0.5)`;
              ctx.beginPath(); ctx.ellipse(flX + Math.cos(pa) * 1.5, flY + Math.sin(pa) * 1.2, 1.2, 0.5, pa, 0, PI2); ctx.fill();
            }
            ctx.fillStyle = 'rgba(255,220,80,0.6)';
            ctx.beginPath(); ctx.arc(flX, flY, 0.8, 0, PI2); ctx.fill();
          }
        }

        // Dragonfly hovering over water (animated)
        if (hash(x * 2087, y * 2089) % 35 === 0) {
          const dfTime = G.time * 4 + hashf(x * 2099, y * 2111) * 0.01;
          const dfX = sx + 16 + Math.sin(dfTime * 0.6) * 12;
          const dfY = sy + 8 + Math.cos(dfTime * 0.4) * 5 + Math.sin(dfTime * 2) * 1;
          const dfWing = Math.sin(G.time * 35 + x * 3) * 0.4;
          ctx.fillStyle = 'rgba(0,0,0,0.04)';
          ctx.beginPath(); ctx.ellipse(dfX, sy + TILE - 3, 1.5, 0.4, 0, 0, PI2); ctx.fill();
          const dfCols = [[60,120,180], [120,60,180], [60,180,120]];
          const dfc = dfCols[hash(x * 2113, y * 2129) % 3];
          ctx.fillStyle = `rgba(${dfc[0]},${dfc[1]},${dfc[2]},0.5)`;
          ctx.beginPath(); ctx.ellipse(dfX, dfY, 3.5, 0.6, Math.sin(dfTime * 0.6) * 0.2, 0, PI2); ctx.fill();
          ctx.fillStyle = `rgba(${dfc[0] + 30},${dfc[1] + 30},${dfc[2] + 30},0.3)`;
          ctx.beginPath(); ctx.arc(dfX + 2.5 * Math.cos(Math.sin(dfTime * 0.6) * 0.2), dfY + 2.5 * Math.sin(Math.sin(dfTime * 0.6) * 0.2), 0.9, 0, PI2); ctx.fill();
          ctx.fillStyle = `rgba(180,200,220,${0.2 + dfWing * 0.08})`;
          ctx.beginPath(); ctx.ellipse(dfX - 0.5, dfY - 1 + dfWing, 3.5, 0.8, -0.2 + dfWing * 0.3, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(dfX + 0.5, dfY - 1 + dfWing, 3.5, 0.8, 0.2 - dfWing * 0.3, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(dfX - 0.5, dfY + 0.5 - dfWing * 0.5, 2.5, 0.6, -0.15, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(dfX + 0.5, dfY + 0.5 - dfWing * 0.5, 2.5, 0.6, 0.15, 0, PI2); ctx.fill();
        }

        // Koi fish swimming (animated, rare)
        if (hash(x * 2131, y * 2137) % 25 === 0) {
          const fishT = G.time * 1.5 + hashf(x * 2141, y * 2143) * 0.01;
          const fishPath = (fishT % 8) / 8;
          const fishX = sx + fishPath * TILE;
          const fishY = sy + TILE * 0.5 + Math.sin(fishPath * 6.28) * 6;
          const fishDir = Math.cos(fishPath * 6.28) > 0 ? 1 : -1;
          const fishWag = Math.sin(G.time * 8 + hashf(x, y)) * 0.3;
          const koiCol = hash(x * 2153, y * 2161) % 3;
          const koiColors = [[220,120,40], [220,60,40], [200,200,200]];
          const kc = koiColors[koiCol];
          ctx.fillStyle = `rgba(${kc[0]},${kc[1]},${kc[2]},0.3)`;
          ctx.beginPath();
          ctx.ellipse(fishX, fishY, 3, 1.3, fishWag, 0, PI2);
          ctx.fill();
          ctx.fillStyle = `rgba(${kc[0]},${kc[1]},${kc[2]},0.2)`;
          ctx.beginPath();
          ctx.moveTo(fishX - 2.5 * fishDir, fishY);
          ctx.lineTo(fishX - 4.5 * fishDir, fishY - 1.5 + fishWag);
          ctx.lineTo(fishX - 4.5 * fishDir, fishY + 1.5 + fishWag);
          ctx.closePath(); ctx.fill();
          if (koiCol < 2) {
            ctx.fillStyle = `rgba(255,255,255,0.15)`;
            ctx.beginPath(); ctx.ellipse(fishX + 0.5 * fishDir, fishY, 1.2, 0.8, fishWag, 0, PI2); ctx.fill();
          }
        }

        // Water strider (insect on surface)
        if (hash(x * 2179, y * 2203) % 40 === 0) {
          const wsX = sx + (hash(x * 2207, y * 2213) % (TILE - 8)) + 4;
          const wsY = sy + (hash(x * 2221, y * 2237) % (TILE - 8)) + 4;
          const wsSlide = Math.sin(G.time * 1.2 + hashf(x, y) * 0.5) * 2;
          ctx.fillStyle = 'rgba(40,30,20,0.2)';
          ctx.beginPath(); ctx.ellipse(wsX + wsSlide, wsY, 1.5, 0.6, 0, 0, PI2); ctx.fill();
          ctx.strokeStyle = 'rgba(40,30,20,0.12)';
          ctx.lineWidth = 0.3;
          for (let leg = 0; leg < 3; leg++) {
            const lAngle = leg * 0.8 - 0.8;
            ctx.beginPath(); ctx.moveTo(wsX + wsSlide, wsY);
            ctx.lineTo(wsX + wsSlide + Math.cos(lAngle) * 4, wsY + Math.sin(lAngle) * 3); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(wsX + wsSlide, wsY);
            ctx.lineTo(wsX + wsSlide - Math.cos(lAngle) * 4, wsY + Math.sin(lAngle) * 3); ctx.stroke();
          }
          for (let dimple = 0; dimple < 6; dimple++) {
            const dAng = dimple * 1.047;
            const dR = 3 + dimple * 0.3;
            ctx.strokeStyle = `rgba(180,210,230,0.06)`;
            ctx.lineWidth = 0.3;
            ctx.beginPath(); ctx.arc(wsX + wsSlide + Math.cos(dAng) * dR, wsY + Math.sin(dAng) * dR, 1, 0, PI2); ctx.stroke();
          }
        }

        // Underwater seaweed swaying
        if (hash(x * 2239, y * 2243) % 10 === 0) {
          const seaX = sx + (hash(x * 2251, y * 2267) % (TILE - 4)) + 2;
          const seaY = sy + TILE;
          const seaLen = 5 + hash(x * 2269, y * 2273) % 5;
          const seaSway = Math.sin(G.time * 1.5 + seaX * 0.1) * 2;
          const seaCol = th === 'underwater' ? [20, 80, 60] : [30, 90, 40];
          ctx.strokeStyle = `rgba(${seaCol[0]},${seaCol[1]},${seaCol[2]},0.2)`;
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(seaX, seaY);
          ctx.quadraticCurveTo(seaX + seaSway, seaY - seaLen * 0.5, seaX + seaSway * 1.3, seaY - seaLen);
          ctx.stroke();
          for (let leaf2 = 0; leaf2 < 3; leaf2++) {
            const lY = seaY - seaLen * (0.3 + leaf2 * 0.25);
            const lSway = seaSway * (0.3 + leaf2 * 0.25);
            ctx.fillStyle = `rgba(${seaCol[0] + 10},${seaCol[1] + 15},${seaCol[2] + 5},0.15)`;
            ctx.beginPath(); ctx.ellipse(seaX + lSway + 1.5, lY, 2.5, 0.8, 0.3 + seaSway * 0.05, 0, PI2); ctx.fill();
          }
        }

        // Pebbles on water bed (visible through shallow water)
        if (hash(x * 2281, y * 2287) % 5 === 0) {
          const pebCount = 2 + hash(x * 2293, y * 2297) % 3;
          for (let pb = 0; pb < pebCount; pb++) {
            const pbX = sx + (hash(x * 2309 + pb * 11, y * 2311) % (TILE - 2)) + 1;
            const pbY = sy + (hash(x * 2333 + pb * 7, y * 2339) % (TILE - 2)) + 1;
            const pbR = 0.6 + hash(x + pb, y + pb * 3) % 2 * 0.3;
            ctx.fillStyle = `rgba(80,70,55,0.1)`;
            ctx.beginPath(); ctx.arc(pbX, pbY, pbR, 0, PI2); ctx.fill();
          }
        }

        // Distance haze
        if (hazeFactor > 0.01) {
          ctx.fillStyle = `rgba(${bR + 20},${bG + 15},${bB + 20},${hazeFactor})`;
          ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
        }

        continue;
      }

      // ========== GROUND & PATH BASE ==========
      const checker = (x + y) % 2;
      let baseR, baseG, baseB;
      if (tile === 3) {
        baseR = pathR; baseG = pathG; baseB = pathB;
      } else if (tile === 5) {
        baseR = checker ? acR : gndR;
        baseG = checker ? acG : gndG;
        baseB = checker ? acB : gndB;
      } else {
        baseR = checker ? gndR : gnd2R;
        baseG = checker ? gndG : gnd2G;
        baseB = checker ? gndB : gnd2B;
      }

      // Terrain normal-map simulation with elevation
      const vary = (n - 0.5) * 10;
      const nLeft = terrainHeight(x - 1, y), nRight = terrainHeight(x + 1, y);
      const nUp = terrainHeight(x, y - 1), nDown = terrainHeight(x, y + 1);
      const nDx = (nRight - nLeft) * 0.5;
      const nDy = (nDown - nUp) * 0.5;
      const normalLight = clamp(0.85 + nDx * LIGHT_DIR_X * 3 + nDy * LIGHT_DIR_Y * 3, 0.5, 1.2) * globalLight;
      const elevation = terrainHeight(x, y);
      const elevBright = clamp(elevation * 18 - 4, -8, 12);
      const litR = clamp((baseR + vary + elevBright) * normalLight, 0, 255) | 0;
      const litG = clamp((baseG + vary + elevBright) * normalLight, 0, 255) | 0;
      const litB = clamp((baseB + vary + elevBright) * normalLight, 0, 255) | 0;
      ctx.fillStyle = `rgb(${litR},${litG},${litB})`;
      ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

      // Micro-texture noise overlay (3 layers)
      for (let bn = 0; bn < 3; bn++) {
        const bx = sx + (hashf(x * (41 + bn * 7), y * (43 + bn * 11)) % TILE);
        const by = sy + (hashf(x * (47 + bn * 11), y * (53 + bn * 7)) % TILE);
        const bumpN = noiseAt(x * 3 + bn, y * 3 + bn);
        const bumpAlpha = bumpN > 0.5 ? (bumpN - 0.5) * 0.16 : 0;
        if (bumpAlpha > 0.01) {
          ctx.fillStyle = `rgba(255,255,220,${bumpAlpha})`;
          ctx.beginPath(); ctx.arc(bx, by, 2 + bn, 0, PI2); ctx.fill();
        }
      }

      // Pixel-level grain texture
      if (h1 % 3 === 0) {
        const grainCount = 4 + (h2 % 4);
        for (let gi = 0; gi < grainCount; gi++) {
          const gx = sx + (hash(x * 51 + gi, y * 53) % TILE);
          const gy = sy + (hash(x * 59 + gi, y * 61) % TILE);
          const bright = (hash(x + gi * 67, y + gi * 71) % 2) === 0;
          ctx.fillStyle = bright ? `rgba(255,255,255,0.03)` : `rgba(0,0,0,0.03)`;
          ctx.fillRect(gx, gy, 1, 1);
        }
      }

      // Ground cracks with shadow depth
      if (hash(x * 331, y * 337) % 10 === 0 && tile !== 3) {
        const crX = sx + (hash(x * 347, y * 349) % (TILE - 8)) + 4;
        const crY = sy + (hash(x * 353, y * 359) % (TILE - 8)) + 4;
        const crLen = 5 + (hash(x * 367, y * 373) % 7);
        const crAng = hashf(x * 379, y * 383) * 0.001;
        // Shadow (wider)
        ctx.strokeStyle = `rgba(0,0,0,0.06)`;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(crX, crY);
        ctx.bezierCurveTo(
          crX + Math.cos(crAng) * crLen * 0.3, crY + Math.sin(crAng) * crLen * 0.3 + 1,
          crX + Math.cos(crAng) * crLen * 0.7, crY + Math.sin(crAng) * crLen * 0.7 - 0.5,
          crX + Math.cos(crAng) * crLen, crY + Math.sin(crAng) * crLen
        );
        ctx.stroke();
        // Crack line
        ctx.strokeStyle = `rgba(0,0,0,0.13)`;
        ctx.lineWidth = 0.7;
        ctx.stroke();
        // Branch crack
        if (crLen > 7) {
          const brAng = crAng + 0.5 + (hash(x * 389, y * 397) % 100) * 0.01;
          const brStart = 0.4 + (hash(x * 401, y * 409) % 40) * 0.01;
          const brX = crX + Math.cos(crAng) * crLen * brStart;
          const brY = crY + Math.sin(crAng) * crLen * brStart;
          ctx.strokeStyle = `rgba(0,0,0,0.08)`;
          ctx.lineWidth = 0.5;
          ctx.beginPath(); ctx.moveTo(brX, brY);
          ctx.lineTo(brX + Math.cos(brAng) * 3, brY + Math.sin(brAng) * 3);
          ctx.stroke();
        }
      }

      // ========== GROUND DETAIL (type 0 & 5) ==========
      if (tile === 0 || tile === 5) {
        // Dense grass blades with multi-segment curves
        const grassCount = tile === 5 ? (18 + (h1 % 10)) : (10 + (h1 % 7));
        const grassH = tile === 5 ? 1.5 : 1.0;
        for (let g = 0; g < grassCount; g++) {
          const gx = sx + (hash(x * 7 + g, y * 13) % TILE);
          const gy = sy + (hash(x * 11 + g, y * 7) % (TILE - 2)) + 2;
          const windPhase = windBase + gx * 0.03 + g * 0.5;
          const sway = (Math.sin(windPhase) * 3 + Math.sin(windPhase * 2.3 + 1.2) * 1.4) * windStrength * grassH;
          const h = (4 + (hash(x + g, y + g) % 9)) * grassH;
          const gShade = (hash(x * 3 + g, y * 5 + g) % 40) - 20;
          const thickness = 0.7 + (hash(x + g * 3, y + g * 5) % 3) * 0.4;

          const gR2 = clamp(baseR - 15 + gShade, 0, 255);
          const gG3 = clamp(baseG + 25 + gShade, 0, 255);
          const gB3 = clamp(baseB - 10 + (hash(x + g * 11, y + g * 13) % 12), 0, 255);

          // Wind parallax: blades further from camera center lean more
          const camDistX = (gx - canvas.width * 0.5) * 0.003;
          const parallaxSway = sway + camDistX * h * 0.15;

          const midX1 = gx + parallaxSway * 0.15;
          const midY1 = gy - h * 0.33;
          const midX2 = gx + parallaxSway * 0.5;
          const midY2 = gy - h * 0.66;
          const tipX = gx + parallaxSway * 1.3;
          const tipY = gy - h;

          // Ground shadow at blade base
          ctx.fillStyle = 'rgba(0,0,0,0.1)';
          ctx.beginPath();
          ctx.ellipse(gx + LIGHT_DIR_X * 2, gy + 1, thickness + 1.2, 0.7, 0, 0, PI2);
          ctx.fill();

          // Dark side stroke (shadow edge away from light)
          ctx.strokeStyle = `rgba(${clamp(gR2 - 30, 0, 255)},${clamp(gG3 - 15, 0, 255)},${clamp(gB3 - 20, 0, 255)},${tile === 5 ? 0.35 : 0.4})`;
          ctx.lineWidth = thickness + 0.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(gx - LIGHT_DIR_X * 0.4, gy);
          ctx.bezierCurveTo(midX1 - LIGHT_DIR_X * 0.3, midY1, midX2 - LIGHT_DIR_X * 0.2, midY2, tipX, tipY);
          ctx.stroke();

          // Main blade stroke - thicker at base, thinner at tip (two segments)
          ctx.strokeStyle = `rgba(${gR2},${gG3},${gB3},${tile === 5 ? 0.65 : 0.7})`;
          ctx.lineWidth = thickness + 0.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.quadraticCurveTo(midX1, midY1, (midX1 + midX2) * 0.5, (midY1 + midY2) * 0.5);
          ctx.stroke();
          ctx.lineWidth = thickness * 0.5;
          ctx.beginPath();
          ctx.moveTo((midX1 + midX2) * 0.5, (midY1 + midY2) * 0.5);
          ctx.quadraticCurveTo(midX2, midY2, tipX, tipY);
          ctx.stroke();

          // Highlight edge (lit side facing LIGHT_DIR)
          ctx.strokeStyle = `rgba(${clamp(gR2 + 40, 0, 255)},${clamp(gG3 + 50, 0, 255)},${clamp(gB3 + 25, 0, 255)},${tile === 5 ? 0.3 : 0.35})`;
          ctx.lineWidth = thickness * 0.35;
          ctx.beginPath();
          ctx.moveTo(gx + LIGHT_DIR_X * 0.5, gy);
          ctx.bezierCurveTo(midX1 + LIGHT_DIR_X * 0.4, midY1, midX2 + LIGHT_DIR_X * 0.3, midY2, tipX, tipY);
          ctx.stroke();

          // Drooping tip on tall blades
          if (h > 8) {
            ctx.strokeStyle = `rgba(${gR2},${gG3 + 12},${gB3},0.45)`;
            ctx.lineWidth = thickness * 0.4;
            ctx.beginPath(); ctx.moveTo(tipX, tipY);
            ctx.quadraticCurveTo(tipX + parallaxSway * 0.3, tipY + 0.5, tipX + parallaxSway * 0.5, tipY + 2.5);
            ctx.stroke();
          }

          // Tip highlight (catching light)
          if (g % 3 === 0) {
            ctx.fillStyle = `rgba(${clamp(gG3 + 60, 0, 255)},${clamp(gG3 + 80, 0, 255)},${clamp(gB3 + 30, 0, 255)},0.25)`;
            ctx.beginPath(); ctx.arc(tipX, tipY, 0.8, 0, PI2); ctx.fill();
          }

          // Dew drop
          if (g % 6 === 0 && hash(x * 389 + g, y * 397) % 4 === 0) {
            const dewX = gx + sway * 0.35;
            const dewY = gy - h * 0.45;
            ctx.fillStyle = 'rgba(190,225,250,0.4)';
            ctx.beginPath(); ctx.arc(dewX, dewY, 0.85, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            ctx.beginPath(); ctx.arc(dewX - 0.3, dewY - 0.3, 0.3, 0, PI2); ctx.fill();
          }

          // Seed head on tall grass (type 5)
          if (tile === 5 && g % 4 === 0 && h > 10) {
            ctx.fillStyle = `rgba(${gR2 + 40},${gG3 - 10},${gB3 + 20},0.35)`;
            for (let sd = 0; sd < 3; sd++) {
              const sdAng = tipX * 0.01 + sd * 0.8;
              ctx.beginPath(); ctx.ellipse(tipX + Math.cos(sdAng) * 1.5, tipY + Math.sin(sdAng) * 0.8 - 1, 0.6, 1.2, sdAng, 0, PI2); ctx.fill();
            }
          }
        }

        // Pebbles/rocks with 3D sphere shading
        const rockCount = 3 + (h2 % 3);
        for (let r = 0; r < rockCount; r++) {
          const rx = sx + (hash(x * 19 + r, y * 29) % (TILE - 4)) + 2;
          const ry = sy + (hash(x * 29 + r, y * 19) % (TILE - 4)) + 2;
          const rr = 1 + (hash(x + r * 7, y + r * 11) % 2) * 0.8;
          const rAng = hashf(x + r, y) * 0.01;
          const rockShade = (hash(x * 37 + r, y * 41) % 20) - 10;
          // Shadow
          ctx.fillStyle = `rgba(0,0,0,0.12)`;
          ctx.beginPath(); ctx.ellipse(rx + 0.6, ry + 0.6, rr, rr * 0.55, rAng, 0, PI2); ctx.fill();
          // Rock body with gradient
          const rockGrad = ctx.createRadialGradient(rx - rr * 0.3, ry - rr * 0.2, rr * 0.1, rx, ry, rr);
          rockGrad.addColorStop(0, `rgba(${clamp(baseR + 50 + rockShade, 0, 255)},${clamp(baseG + 40 + rockShade, 0, 255)},${clamp(baseB + 35, 0, 255)},0.5)`);
          rockGrad.addColorStop(1, `rgba(${clamp(baseR + 20 + rockShade, 0, 255)},${clamp(baseG + 15 + rockShade, 0, 255)},${clamp(baseB + 10, 0, 255)},0.4)`);
          ctx.fillStyle = rockGrad;
          ctx.beginPath(); ctx.ellipse(rx, ry, rr, rr * 0.55, rAng, 0, PI2); ctx.fill();
          // Specular highlight
          ctx.fillStyle = `rgba(255,255,255,0.12)`;
          ctx.beginPath(); ctx.arc(rx - rr * 0.25, ry - rr * 0.2, rr * 0.3, 0, PI2); ctx.fill();
        }

        // Clover patches
        if (hash(x * 401, y * 409) % 10 === 0 && th !== 'shadow' && th !== 'crystal') {
          const clX = sx + (hash(x * 419, y * 421) % (TILE - 8)) + 4;
          const clY = sy + (hash(x * 431, y * 433) % (TILE - 8)) + 4;
          const clGreen = th === 'mushroom' ? 50 : (80 + (h1 % 20));
          ctx.fillStyle = `rgba(30,${clGreen},22,0.5)`;
          for (let cl = 0; cl < 3; cl++) {
            const ca = cl * 2.09 - 0.5;
            ctx.beginPath(); ctx.ellipse(clX + Math.cos(ca) * 2, clY + Math.sin(ca) * 2, 1.9, 1.3, ca, 0, PI2); ctx.fill();
          }
          if (hash(x * 439, y * 443) % 50 === 0) {
            ctx.beginPath(); ctx.ellipse(clX + Math.cos(3.6) * 2, clY + Math.sin(3.6) * 2, 1.9, 1.3, 3.6, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,100,0.12)';
            ctx.beginPath(); ctx.arc(clX, clY, 4.5, 0, PI2); ctx.fill();
          }
        }

        // Dandelions with animated seed dispersal
        if (hash(x * 449, y * 457) % 15 === 0 && th !== 'underwater' && th !== 'shadow') {
          const dnX = sx + (hash(x * 461, y * 463) % (TILE - 6)) + 3;
          const dnY = sy + (hash(x * 467, y * 479) % (TILE - 6)) + 3;
          const dnH = 5 + (hash(x * 487, y * 491) % 4);
          const dnSway = Math.sin(G.time * 1.3 + dnX * 0.05) * 1.8 * windStrength;
          ctx.strokeStyle = 'rgba(70,100,35,0.5)';
          ctx.lineWidth = 0.75;
          ctx.beginPath(); ctx.moveTo(dnX, dnY);
          ctx.quadraticCurveTo(dnX + dnSway * 0.5, dnY - dnH * 0.5, dnX + dnSway, dnY - dnH);
          ctx.stroke();
          const headX = dnX + dnSway, headY = dnY - dnH;
          ctx.fillStyle = 'rgba(230,230,215,0.4)';
          ctx.beginPath(); ctx.arc(headX, headY, 2.8, 0, PI2); ctx.fill();
          ctx.strokeStyle = 'rgba(240,240,225,0.2)';
          ctx.lineWidth = 0.25;
          for (let sd = 0; sd < 8; sd++) {
            const sa = sd * 0.785;
            ctx.beginPath(); ctx.moveTo(headX, headY);
            ctx.lineTo(headX + Math.cos(sa) * 3.5, headY + Math.sin(sa) * 3.5);
            ctx.stroke();
            // Tiny seed tuft at end
            ctx.fillStyle = 'rgba(245,245,235,0.15)';
            ctx.beginPath(); ctx.arc(headX + Math.cos(sa) * 3.5, headY + Math.sin(sa) * 3.5, 0.4, 0, PI2); ctx.fill();
          }
          // Floating seeds in wind
          if (windGust > 0.6) {
            for (let fs = 0; fs < 2; fs++) {
              const fsPhase = G.time * 2 + fs * 3 + hashf(x + fs, y) * 0.01;
              const fsX = headX + Math.sin(fsPhase) * 8 + (G.time * 3 + fs * 5) % 20;
              const fsY = headY - 3 + Math.cos(fsPhase * 0.6) * 4;
              ctx.fillStyle = 'rgba(240,240,230,0.15)';
              ctx.beginPath(); ctx.arc(fsX, fsY, 0.5, 0, PI2); ctx.fill();
              ctx.strokeStyle = 'rgba(240,240,230,0.08)';
              ctx.lineWidth = 0.2;
              ctx.beginPath(); ctx.moveTo(fsX, fsY);
              ctx.lineTo(fsX - 1.5, fsY - 1); ctx.stroke();
            }
          }
        }

        // Wild berries with better shading
        if (hash(x * 499, y * 503) % 16 === 0) {
          const brX = sx + (hash(x * 509, y * 521) % (TILE - 6)) + 3;
          const brY = sy + (hash(x * 523, y * 541) % (TILE - 6)) + 3;
          const berryCols = th === 'mushroom' ? [[140, 40, 120], [160, 50, 140]] :
                            th === 'shadow' ? [[50, 30, 70], [60, 20, 80]] :
                            th === 'crystal' ? [[60, 100, 160], [80, 120, 180]] :
                            [[180, 30, 30], [140, 25, 25]];
          // Tiny leaf
          ctx.fillStyle = `rgba(40,80,25,0.4)`;
          ctx.beginPath(); ctx.ellipse(brX - 1, brY - 2.5, 1.5, 0.8, -0.5, 0, PI2); ctx.fill();
          for (let br = 0; br < 2 + (hash(x * 547, y * 557) % 2); br++) {
            const bOff = (br - 1) * 2.8;
            const bc = berryCols[br % berryCols.length];
            // Berry shadow
            ctx.fillStyle = `rgba(0,0,0,0.1)`;
            ctx.beginPath(); ctx.arc(brX + bOff + 0.3, brY + 0.4, 1.6, 0, PI2); ctx.fill();
            // Berry with gradient
            const berryGrad = ctx.createRadialGradient(brX + bOff - 0.4, brY - 0.5, 0.2, brX + bOff, brY, 1.5);
            berryGrad.addColorStop(0, `rgba(${bc[0] + 40},${bc[1] + 30},${bc[2] + 20},0.65)`);
            berryGrad.addColorStop(1, `rgba(${bc[0]},${bc[1]},${bc[2]},0.55)`);
            ctx.fillStyle = berryGrad;
            ctx.beginPath(); ctx.arc(brX + bOff, brY, 1.5, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.beginPath(); ctx.arc(brX + bOff - 0.5, brY - 0.5, 0.45, 0, PI2); ctx.fill();
          }
        }

        // Ant trail
        if (hash(x * 563, y * 569) % 22 === 0) {
          const atY = sy + (hash(x * 571, y * 577) % (TILE - 4)) + 2;
          ctx.fillStyle = 'rgba(30,20,10,0.28)';
          const antOffset = (G.time * 8 + h1 * 0.5) % 4;
          for (let a = 0; a < 9; a++) {
            const ax = sx + (a * 3.5 + antOffset) % TILE;
            const ay = atY + Math.sin(a * 0.8 + G.time * 2) * 1;
            ctx.beginPath(); ctx.arc(ax, ay, 0.55, 0, PI2); ctx.fill();
            // Ant body (head+abdomen)
            ctx.beginPath(); ctx.arc(ax + 0.6, ay, 0.4, 0, PI2); ctx.fill();
          }
        }

        // Theme-specific ground detail
        if (th === 'forest' || th === 'treetop') {
          // Fallen acorns with cap
          if (hash(x * 587, y * 593) % 12 === 0) {
            const acX = sx + (hash(x * 599, y * 601) % (TILE - 4)) + 2;
            const acY = sy + (hash(x * 607, y * 613) % (TILE - 4)) + 2;
            ctx.fillStyle = 'rgba(140,90,30,0.55)';
            ctx.beginPath(); ctx.ellipse(acX, acY, 1.6, 2.2, 0.3, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(100,70,25,0.55)';
            ctx.beginPath(); ctx.ellipse(acX, acY - 1.5, 2.1, 1.1, 0, 0, Math.PI); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.beginPath(); ctx.arc(acX - 0.5, acY - 0.5, 0.6, 0, PI2); ctx.fill();
          }
          // Pine needles
          if (hash(x * 617, y * 619) % 5 === 0) {
            ctx.strokeStyle = 'rgba(90,70,30,0.3)';
            ctx.lineWidth = 0.45;
            for (let pn = 0; pn < 4; pn++) {
              const pnx = sx + (hash(x * 631 + pn, y * 641) % TILE);
              const pny = sy + (hash(x * 643 + pn, y * 647) % TILE);
              const pna = (hash(x + pn * 653, y + pn * 659) % 100) * 0.0628;
              ctx.beginPath(); ctx.moveTo(pnx, pny);
              ctx.lineTo(pnx + Math.cos(pna) * 3.5, pny + Math.sin(pna) * 3.5);
              ctx.stroke();
            }
          }
          // Dappled light from canopy
          if (hash(x * 663, y * 667) % 4 === 0) {
            const dapX = sx + (hash(x * 673, y * 677) % TILE);
            const dapY = sy + (hash(x * 683, y * 691) % TILE);
            const dapR = 4 + (hash(x * 701, y * 709) % 5);
            const dapAlpha = 0.04 + Math.sin(G.time * 0.8 + x * 2 + y) * 0.015;
            const dapGrad = ctx.createRadialGradient(dapX, dapY, 0, dapX, dapY, dapR);
            dapGrad.addColorStop(0, `rgba(255,240,180,${dapAlpha})`);
            dapGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = dapGrad;
            ctx.fillRect(dapX - dapR, dapY - dapR, dapR * 2, dapR * 2);
          }
        }

        if (th === 'mushroom') {
          // Glowing spores
          if (hash(x * 661, y * 673) % 6 === 0) {
            const spCount = 2 + (h1 % 3);
            for (let sp = 0; sp < spCount; sp++) {
              const spx = sx + (hash(x * 691 + sp, y * 701) % TILE);
              const spy = sy + (hash(x * 709 + sp, y * 719) % TILE);
              const spPulse = 0.2 + Math.sin(G.time * 3 + sp * 2.3 + x) * 0.15;
              const spGrad = ctx.createRadialGradient(spx, spy, 0, spx, spy, 4.5);
              spGrad.addColorStop(0, `rgba(200,100,255,${spPulse})`);
              spGrad.addColorStop(1, `rgba(200,100,255,0)`);
              ctx.fillStyle = spGrad;
              ctx.fillRect(spx - 4.5, spy - 4.5, 9, 9);
              ctx.fillStyle = `rgba(220,140,255,${spPulse * 1.5})`;
              ctx.beginPath(); ctx.arc(spx, spy, 0.8, 0, PI2); ctx.fill();
            }
          }
          // Mycelium threads on ground
          if (hash(x * 721, y * 727) % 7 === 0) {
            ctx.strokeStyle = 'rgba(160,120,180,0.1)';
            ctx.lineWidth = 0.5;
            const myX = sx + (hash(x * 733, y * 739) % TILE);
            const myY = sy + (hash(x * 743, y * 751) % TILE);
            ctx.beginPath(); ctx.moveTo(myX, myY);
            ctx.bezierCurveTo(myX + 8, myY + 3, myX + 4, myY + 10, myX + 12, myY + 8);
            ctx.stroke();
          }
        }

        if (th === 'crystal') {
          // Ice crystals and gem shards
          if (hash(x * 727, y * 733) % 8 === 0) {
            const icX = sx + (hash(x * 739, y * 743) % (TILE - 6)) + 3;
            const icY = sy + (hash(x * 751, y * 757) % (TILE - 6)) + 3;
            const shimmer = 0.15 + Math.sin(G.time * 2.5 + x * 3 + y) * 0.1;
            // Crystal shard (triangular)
            ctx.fillStyle = `rgba(100,190,240,${shimmer})`;
            const shardH = 3 + (hash(x * 761, y * 769) % 3);
            ctx.beginPath();
            ctx.moveTo(icX, icY - shardH);
            ctx.lineTo(icX - 1.5, icY);
            ctx.lineTo(icX + 1.5, icY);
            ctx.closePath(); ctx.fill();
            // Facet highlight
            ctx.fillStyle = `rgba(200,235,255,${shimmer * 0.6})`;
            ctx.beginPath();
            ctx.moveTo(icX, icY - shardH);
            ctx.lineTo(icX - 0.5, icY - shardH * 0.4);
            ctx.lineTo(icX + 1, icY);
            ctx.closePath(); ctx.fill();
            // Sparkle
            ctx.fillStyle = `rgba(255,255,255,${shimmer * 0.8})`;
            ctx.beginPath(); ctx.arc(icX - 0.3, icY - shardH * 0.7, 0.5, 0, PI2); ctx.fill();
          }
          // Frost patterns
          if (hash(x * 773, y * 787) % 10 === 0) {
            ctx.strokeStyle = 'rgba(150,210,240,0.08)';
            ctx.lineWidth = 0.4;
            const frX = sx + TILE * 0.5;
            const frY = sy + TILE * 0.5;
            for (let fb = 0; fb < 6; fb++) {
              const fbAng = fb * 1.047;
              ctx.beginPath(); ctx.moveTo(frX, frY);
              const fbLen = 4 + (hash(x + fb, y) % 4);
              ctx.lineTo(frX + Math.cos(fbAng) * fbLen, frY + Math.sin(fbAng) * fbLen);
              ctx.stroke();
              // Side branches
              ctx.beginPath();
              ctx.moveTo(frX + Math.cos(fbAng) * fbLen * 0.5, frY + Math.sin(fbAng) * fbLen * 0.5);
              ctx.lineTo(frX + Math.cos(fbAng + 0.5) * fbLen * 0.3 + Math.cos(fbAng) * fbLen * 0.5,
                         frY + Math.sin(fbAng + 0.5) * fbLen * 0.3 + Math.sin(fbAng) * fbLen * 0.5);
              ctx.stroke();
            }
          }
        }

        if (th === 'shadow') {
          // Dead leaves with curled edges
          if (hash(x * 797, y * 809) % 7 === 0) {
            const dlX = sx + (hash(x * 811, y * 821) % (TILE - 4)) + 2;
            const dlY = sy + (hash(x * 823, y * 827) % (TILE - 4)) + 2;
            const dlAng = hashf(x * 829, y * 839) * 0.001;
            ctx.fillStyle = 'rgba(55,40,28,0.4)';
            ctx.beginPath(); ctx.ellipse(dlX, dlY, 2.8, 1.6, dlAng, 0, PI2); ctx.fill();
            ctx.strokeStyle = 'rgba(40,28,18,0.3)';
            ctx.lineWidth = 0.3;
            ctx.beginPath(); ctx.moveTo(dlX - 2, dlY); ctx.lineTo(dlX + 2, dlY); ctx.stroke();
            // Curl at edge
            ctx.fillStyle = 'rgba(70,50,35,0.3)';
            ctx.beginPath(); ctx.ellipse(dlX + 2.2, dlY - 0.3, 0.8, 0.5, dlAng + 0.5, 0, PI2); ctx.fill();
          }
          // Dark mist wisps
          if (hash(x * 841, y * 853) % 12 === 0) {
            const mwX = sx + (hash(x * 857, y * 859) % TILE);
            const mwY = sy + (hash(x * 863, y * 877) % TILE);
            const mwAlpha = 0.04 + Math.sin(G.time * 1.2 + x * 3 + y * 2) * 0.02;
            ctx.fillStyle = `rgba(30,20,45,${mwAlpha})`;
            ctx.beginPath(); ctx.ellipse(mwX, mwY, 6, 2.5, G.time * 0.1 + x * 0.5, 0, PI2); ctx.fill();
          }
        }

        if (th === 'hill') {
          // Wildflower patches (more colorful)
          if (hash(x * 881, y * 883) % 6 === 0) {
            const fwCount = 2 + (h1 % 3);
            for (let fw = 0; fw < fwCount; fw++) {
              const fwX = sx + (hash(x * 887 + fw, y * 907) % (TILE - 4)) + 2;
              const fwY = sy + (hash(x * 911 + fw, y * 919) % (TILE - 4)) + 2;
              const fwCols = ['rgba(230,160,80,0.5)', 'rgba(200,100,150,0.5)', 'rgba(140,180,80,0.5)', 'rgba(180,130,220,0.5)'];
              ctx.fillStyle = fwCols[hash(x + fw, y + fw) % fwCols.length];
              ctx.beginPath(); ctx.arc(fwX, fwY, 1.3, 0, PI2); ctx.fill();
              ctx.fillStyle = 'rgba(255,230,100,0.4)';
              ctx.beginPath(); ctx.arc(fwX, fwY, 0.5, 0, PI2); ctx.fill();
            }
          }
        }

        if (th === 'underwater') {
          // Coral fragments
          if (hash(x * 929, y * 937) % 8 === 0) {
            const coX = sx + (hash(x * 941, y * 947) % (TILE - 6)) + 3;
            const coY = sy + (hash(x * 953, y * 967) % (TILE - 6)) + 3;
            const coCol = [[200, 80, 100], [120, 180, 80], [180, 120, 200]][hash(x, y) % 3];
            ctx.fillStyle = `rgba(${coCol[0]},${coCol[1]},${coCol[2]},0.35)`;
            for (let cb = 0; cb < 3; cb++) {
              const cbAng = cb * 1.2 - 0.6;
              ctx.beginPath(); ctx.moveTo(coX, coY);
              ctx.lineTo(coX + Math.cos(cbAng) * 3, coY + Math.sin(cbAng) * 3 - 2);
              ctx.lineTo(coX + Math.cos(cbAng + 0.3) * 2, coY + Math.sin(cbAng + 0.3) * 2 - 1);
              ctx.closePath(); ctx.fill();
            }
          }
          // Sand ripples
          if (hash(x * 971, y * 977) % 5 === 0) {
            ctx.strokeStyle = 'rgba(60,90,120,0.08)';
            ctx.lineWidth = 0.6;
            for (let sr = 0; sr < 3; sr++) {
              const srY = sy + 8 + sr * 8;
              ctx.beginPath();
              for (let si = 0; si <= 6; si++) {
                const srX2 = sx + si * (TILE / 6);
                const srOff = Math.sin(si * 0.8 + sr * 1.5) * 1.5;
                if (si === 0) ctx.moveTo(srX2, srY + srOff); else ctx.lineTo(srX2, srY + srOff);
              }
              ctx.stroke();
            }
          }
        }

        if (th === 'greattree') {
          // Bark fragments
          if (hash(x * 983, y * 991) % 6 === 0) {
            const bfX = sx + (hash(x * 997, y * 1009) % (TILE - 4)) + 2;
            const bfY = sy + (hash(x * 1013, y * 1019) % (TILE - 4)) + 2;
            ctx.fillStyle = 'rgba(60,40,20,0.35)';
            ctx.beginPath();
            ctx.moveTo(bfX, bfY);
            ctx.lineTo(bfX + 3, bfY + 1);
            ctx.lineTo(bfX + 2, bfY + 3);
            ctx.lineTo(bfX - 1, bfY + 2);
            ctx.closePath(); ctx.fill();
          }
        }

        // Earthworm holes
        if (hash(x * 829, y * 839) % 18 === 0) {
          const ewX = sx + (hash(x * 853, y * 857) % (TILE - 6)) + 3;
          const ewY = sy + (hash(x * 859, y * 863) % (TILE - 6)) + 3;
          ctx.fillStyle = `rgba(${baseR + 15},${baseG + 10},${baseB + 5},0.4)`;
          ctx.beginPath(); ctx.arc(ewX, ewY, 2.5, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath(); ctx.arc(ewX, ewY, 1.5, 0, PI2); ctx.fill();
        }

        // Root systems
        if (hash(x * 877, y * 881) % 14 === 0 && (th === 'forest' || th === 'treetop' || th === 'greattree')) {
          const rtX1 = sx + (hash(x * 883, y * 887) % 8);
          const rtY1 = sy + (hash(x * 907, y * 911) % TILE);
          const rtX2 = sx + TILE - (hash(x * 919, y * 929) % 8);
          const rtY2 = sy + (hash(x * 937, y * 941) % TILE);
          ctx.strokeStyle = `rgba(${baseR + 25},${baseG - 5},${baseB - 5},0.3)`;
          ctx.lineWidth = 2.8;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(rtX1, rtY1);
          ctx.bezierCurveTo(sx + TILE * 0.3, rtY1 + 3, sx + TILE * 0.7, rtY2 - 3, rtX2, rtY2);
          ctx.stroke();
          // Root texture
          ctx.strokeStyle = `rgba(0,0,0,0.07)`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
          // Root bump highlight
          ctx.strokeStyle = `rgba(${baseR + 40},${baseG + 10},${baseB},0.1)`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(rtX1, rtY1 - 0.5);
          ctx.bezierCurveTo(sx + TILE * 0.3, rtY1 + 2.5, sx + TILE * 0.7, rtY2 - 3.5, rtX2, rtY2 - 0.5);
          ctx.stroke();
        }

        // Flower clusters with petals
        if (n > 0.6) {
          const fx = sx + (hash(x * 3, y * 5) % (TILE - 6)) + 3;
          const fy = sy + (hash(x * 5, y * 3) % (TILE - 6)) + 3;
          const flowerColors = th === 'mushroom' ? ['#cc66cc', '#aa44aa', '#bb88dd'] :
                               th === 'shadow' ? ['#8866aa', '#665588', '#9977bb'] :
                               th === 'crystal' ? ['#88ccdd', '#66aacc', '#aaddee'] :
                               ['#dd88aa', '#bbcc55', '#eecc44', '#88ccdd', '#cc77cc', '#ff9988'];
          const fc = flowerColors[h1 % flowerColors.length];
          const petalCount = 4 + (hash(x * 2, y * 2) % 3);
          // Stem
          ctx.strokeStyle = 'rgba(55,85,28,0.45)';
          ctx.lineWidth = 0.65;
          const stemSway = Math.sin(G.time * 1.0 + fx * 0.05) * 0.8;
          ctx.beginPath(); ctx.moveTo(fx, fy + 3);
          ctx.quadraticCurveTo(fx + stemSway, fy + 1.5, fx + stemSway * 0.5, fy);
          ctx.stroke();
          // Small leaf on stem
          ctx.fillStyle = 'rgba(50,90,25,0.35)';
          ctx.beginPath(); ctx.ellipse(fx + stemSway * 0.5 + 1.5, fy + 1.5, 1.2, 0.5, 0.3, 0, PI2); ctx.fill();
          // Petals
          for (let p = 0; p < petalCount; p++) {
            const pa = (p / petalCount) * PI2 + Math.sin(G.time * 0.4) * 0.04;
            const pr = 2.3;
            ctx.fillStyle = fc;
            ctx.globalAlpha = 0.7;
            ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * pr + stemSway * 0.5, fy + Math.sin(pa) * pr, 1.5, 0.85, pa, 0, PI2); ctx.fill();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#ffee88';
          ctx.beginPath(); ctx.arc(fx + stemSway * 0.5, fy, 1.3, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.beginPath(); ctx.arc(fx + stemSway * 0.5 - 0.3, fy - 0.3, 0.5, 0, PI2); ctx.fill();
        }

        // Mushroom clusters with 3D caps
        if ((th === 'forest' || th === 'mushroom' || th === 'underground' || th === 'greattree') && hash(x * 61, y * 67) % 7 === 0) {
          const mx = sx + (hash(x * 67, y * 71) % (TILE - 8)) + 4;
          const my = sy + (hash(x * 71, y * 67) % (TILE - 8)) + 4;
          const mCount = 2 + (hash(x + 73, y + 79) % 3);
          for (let m = 0; m < mCount; m++) {
            const mox = mx + (m - 1) * 3.8;
            const mh = 3 + (hash(x + m * 83, y) % 5);
            const capR = 2.5 + (hash(x + m * 89, y * 97) % 2) * 0.6;
            // Stem
            ctx.strokeStyle = 'rgba(210,195,170,0.55)';
            ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.moveTo(mox, my); ctx.lineTo(mox, my - mh); ctx.stroke();
            // Cap shadow
            ctx.fillStyle = 'rgba(0,0,0,0.12)';
            ctx.beginPath(); ctx.ellipse(mox + 0.5, my - mh + 0.5, capR + 0.3, capR * 0.4 + 0.3, 0, 0, PI2); ctx.fill();
            // Cap with gradient
            const mCols = th === 'mushroom' ? [[140, 50, 100], [180, 70, 130]] :
                          th === 'underground' ? [[120, 100, 70], [150, 125, 85]] :
                          [[130, 100, 65], [160, 120, 80]];
            const mcg = ctx.createRadialGradient(mox - 0.5, my - mh - 0.5, 0.5, mox, my - mh, capR);
            mcg.addColorStop(0, `rgba(${mCols[1][0]},${mCols[1][1]},${mCols[1][2]},0.7)`);
            mcg.addColorStop(1, `rgba(${mCols[0][0]},${mCols[0][1]},${mCols[0][2]},0.6)`);
            ctx.fillStyle = mcg;
            ctx.beginPath(); ctx.ellipse(mox, my - mh, capR, capR * 0.45, 0, 0, PI2); ctx.fill();
            // Cap spots
            if (th === 'mushroom' && hash(x + m * 101, y + m) % 3 === 0) {
              ctx.fillStyle = 'rgba(255,220,255,0.3)';
              ctx.beginPath(); ctx.arc(mox - 0.5, my - mh - 0.3, 0.6, 0, PI2); ctx.fill();
              ctx.beginPath(); ctx.arc(mox + 0.8, my - mh + 0.2, 0.4, 0, PI2); ctx.fill();
            }
            // Gills under cap
            ctx.strokeStyle = `rgba(${mCols[0][0] - 20},${mCols[0][1] - 10},${mCols[0][2]},0.15)`;
            ctx.lineWidth = 0.3;
            for (let gi = 0; gi < 3; gi++) {
              const giX = mox - capR * 0.5 + gi * capR * 0.5;
              ctx.beginPath(); ctx.moveTo(giX, my - mh + capR * 0.3); ctx.lineTo(giX, my - mh + capR * 0.1); ctx.stroke();
            }
          }
        }

        // Multi-layer moss near walls
        if (wallAbove || wallLeft || wallRight || wallBelow) {
          for (let ml = 0; ml < 4; ml++) {
            const mossDir = wallAbove ? 'top' : wallLeft ? 'left' : wallRight ? 'right' : 'bottom';
            let mossCx, mossCy, mossRx, mossRy;
            if (mossDir === 'top') { mossCx = sx + (hash(x * (103 + ml * 7), y * 109) % TILE); mossCy = sy + ml * 2 + 1; mossRx = 4 + ml * 1.5 + (hash(x + ml, y) % 3); mossRy = 2 + ml * 0.5; }
            else if (mossDir === 'left') { mossCx = sx + ml * 2 + 1; mossCy = sy + (hash(x * 113, y * (107 + ml * 5)) % TILE); mossRx = 2 + ml * 0.5; mossRy = 3 + ml * 1.5 + (hash(x, y + ml) % 3); }
            else if (mossDir === 'right') { mossCx = sx + TILE - ml * 2 - 1; mossCy = sy + (hashf(x * 127, y * (131 + ml * 3)) % TILE); mossRx = 2 + ml * 0.5; mossRy = 3 + ml * 1.5; }
            else { mossCx = sx + (hashf(x * (137 + ml * 11), y * 139) % TILE); mossCy = sy + TILE - ml * 2 - 1; mossRx = 4 + ml * 1.5; mossRy = 2 + ml * 0.5; }
            const mossAlpha = 0.18 - ml * 0.035;
            const mossGreen = th === 'shadow' ? 30 + (hash(x + ml * 3, y + ml * 5) % 15) :
                              th === 'crystal' ? 50 + (hash(x + ml * 3, y + ml * 5) % 15) :
                              55 + (hash(x + ml * 3, y + ml * 5) % 25);
            ctx.fillStyle = `rgba(25,${mossGreen},18,${clamp(mossAlpha, 0, 0.3)})`;
            ctx.beginPath(); ctx.ellipse(mossCx, mossCy, mossRx, mossRy, (hash(x + ml, y + ml) % 100) * 0.03, 0, PI2); ctx.fill();
          }
        }

        // Puddles with reflections
        if (hash(x * 107, y * 109) % 8 === 0) {
          const pdx = sx + (hash(x * 113, y * 127) % (TILE - 10)) + 5;
          const pdy = sy + (hash(x * 127, y * 113) % (TILE - 10)) + 5;
          const pdr = 3 + (hash(x * 131, y * 137) % 3);
          const pg = ctx.createRadialGradient(pdx, pdy, 0, pdx, pdy, pdr);
          pg.addColorStop(0, 'rgba(50,90,130,0.22)');
          pg.addColorStop(0.7, 'rgba(60,100,140,0.15)');
          pg.addColorStop(1, 'rgba(70,110,150,0.04)');
          ctx.fillStyle = pg;
          ctx.beginPath(); ctx.ellipse(pdx, pdy, pdr, pdr * 0.55, 0, 0, PI2); ctx.fill();
          // Ripple ring animation
          const rippleR = pdr * (0.5 + ((G.time * 0.5 + hashf(x, y) * 0.01) % 1) * 0.5);
          const rippleAlpha = 0.08 * (1 - ((G.time * 0.5 + hashf(x, y) * 0.01) % 1));
          ctx.strokeStyle = `rgba(140,190,230,${rippleAlpha})`;
          ctx.lineWidth = 0.4;
          ctx.beginPath(); ctx.ellipse(pdx, pdy, rippleR, rippleR * 0.5, 0, 0, PI2); ctx.stroke();
          // Specular
          ctx.fillStyle = 'rgba(140,190,230,0.12)';
          ctx.beginPath(); ctx.ellipse(pdx - 1, pdy - 0.5, pdr * 0.35, pdr * 0.18, -0.3, 0, PI2); ctx.fill();
        }

        // Fallen twigs
        if (hash(x * 37, y * 41) % 5 === 0) {
          const twX = sx + (hash(x * 43, y * 47) % (TILE - 10)) + 5;
          const twY = sy + (hash(x * 47, y * 43) % (TILE - 10)) + 5;
          const twAng = (hash(x * 53, y * 59) % 100) * 0.0628;
          const twLen = 5 + (hash(x * 59, y * 53) % 5);
          ctx.strokeStyle = `rgba(${clamp(baseR + 40, 0, 255)},${clamp(baseG + 10, 0, 255)},${baseB},0.4)`;
          ctx.lineWidth = 1.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(twX, twY);
          ctx.lineTo(twX + Math.cos(twAng) * twLen, twY + Math.sin(twAng) * twLen);
          ctx.stroke();
          ctx.lineWidth = 0.6;
          const brAng = twAng + 0.7;
          ctx.beginPath();
          ctx.moveTo(twX + Math.cos(twAng) * twLen * 0.5, twY + Math.sin(twAng) * twLen * 0.5);
          ctx.lineTo(twX + Math.cos(twAng) * twLen * 0.5 + Math.cos(brAng) * 3, twY + Math.sin(twAng) * twLen * 0.5 + Math.sin(brAng) * 3);
          ctx.stroke();
        }
      }

        // Spider webs between tall grass blades
        if (tile === 5 && hash(x * 1097, y * 1103) % 35 === 0) {
          const swCx = sx + (hash(x * 1109, y * 1117) % (TILE - 10)) + 5;
          const swCy = sy + (hash(x * 1123, y * 1129) % (TILE - 10)) + 5;
          const swR = 5 + (hash(x * 1151, y * 1153) % 3);
          const webAlpha = 0.08 + Math.sin(G.time * 0.3 + x * 2) * 0.03;
          ctx.strokeStyle = `rgba(200,200,210,${webAlpha})`;
          ctx.lineWidth = 0.2;
          for (let spoke = 0; spoke < 8; spoke++) {
            const sa = spoke * 0.785;
            ctx.beginPath(); ctx.moveTo(swCx, swCy);
            ctx.lineTo(swCx + Math.cos(sa) * swR, swCy + Math.sin(sa) * swR); ctx.stroke();
          }
          for (let ring = 1; ring <= 3; ring++) {
            const rr = swR * ring / 3.5;
            ctx.beginPath();
            for (let sp = 0; sp <= 8; sp++) {
              const sa = sp * 0.785;
              const wobble = Math.sin(G.time * 0.5 + sp + ring) * 0.3;
              const px = swCx + Math.cos(sa) * (rr + wobble);
              const py = swCy + Math.sin(sa) * (rr + wobble);
              if (sp === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          if (hash(x * 1163, y * 1171) % 3 === 0) {
            ctx.fillStyle = `rgba(80,70,60,${webAlpha * 3})`;
            ctx.beginPath(); ctx.arc(swCx + 1, swCy - 1, 0.6, 0, PI2); ctx.fill();
          }
          if (hash(x * 1181, y * 1187) % 2 === 0) {
            const dewPos = hash(x * 1193, y * 1201) % 8;
            const dewA = dewPos * 0.785;
            const dewR2 = swR * 0.6;
            ctx.fillStyle = `rgba(200,230,255,${webAlpha * 2.5})`;
            ctx.beginPath(); ctx.arc(swCx + Math.cos(dewA) * dewR2, swCy + Math.sin(dewA) * dewR2, 0.4, 0, PI2); ctx.fill();
          }
        }

        // Bees visiting flowers (animated)
        if ((th === 'hill' || th === 'forest' || th === 'treetop') && hash(x * 1213, y * 1217) % 40 === 0) {
          const beeT = G.time * 3 + hashf(x * 1223, y * 1229) * 0.01;
          const beeX = sx + 16 + Math.sin(beeT * 0.8) * 10;
          const beeY = sy + 10 + Math.cos(beeT * 0.5) * 6 + Math.sin(beeT * 3) * 1.5;
          const beeWing = Math.sin(G.time * 30 + x) * 0.5;
          ctx.fillStyle = 'rgba(0,0,0,0.06)';
          ctx.beginPath(); ctx.ellipse(beeX, sy + TILE - 4, 2, 0.6, 0, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(220,180,30,0.6)';
          ctx.beginPath(); ctx.ellipse(beeX, beeY, 2.5, 1.5, Math.sin(beeT * 0.8) * 0.2, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(40,30,10,0.5)';
          ctx.fillRect(beeX - 2.2, beeY - 0.5, 1, 1);
          ctx.fillRect(beeX + 0.5, beeY - 0.5, 1, 1);
          ctx.fillStyle = `rgba(200,210,220,${0.25 + beeWing * 0.1})`;
          ctx.beginPath(); ctx.ellipse(beeX - 0.5, beeY - 1.5 + beeWing, 2, 1, -0.3 + beeWing * 0.3, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(beeX + 0.5, beeY - 1.5 + beeWing, 2, 1, 0.3 - beeWing * 0.3, 0, PI2); ctx.fill();
        }

        // Footstep impressions near paths
        if (tile === 0 && (G.area.tiles[y]?.[x - 1] === 3 || G.area.tiles[y]?.[x + 1] === 3 || G.area.tiles[y - 1]?.[x] === 3 || G.area.tiles[y + 1]?.[x] === 3)) {
          if (hash(x * 1237, y * 1249) % 5 === 0) {
            const fpCount = 1 + hash(x * 1259, y * 1277) % 2;
            for (let fp = 0; fp < fpCount; fp++) {
              const fpX = sx + (hash(x * 1283 + fp * 7, y * 1289) % (TILE - 6)) + 3;
              const fpY = sy + (hash(x * 1291 + fp * 11, y * 1297) % (TILE - 6)) + 3;
              const fpAng = (hash(x * 1301 + fp, y * 1303) % 100) * 0.0628;
              ctx.fillStyle = `rgba(0,0,0,0.04)`;
              ctx.beginPath(); ctx.ellipse(fpX, fpY, 2.2, 1.3, fpAng, 0, PI2); ctx.fill();
              ctx.fillStyle = `rgba(${baseR - 8},${baseG - 8},${baseB - 5},0.08)`;
              ctx.beginPath(); ctx.ellipse(fpX, fpY, 1.8, 1, fpAng, 0, PI2); ctx.fill();
            }
          }
        }

        // Ladybugs on leaves/ground (rare)
        if (hash(x * 1307, y * 1319) % 60 === 0 && th !== 'underwater' && th !== 'shadow') {
          const lbX = sx + (hash(x * 1321, y * 1327) % (TILE - 4)) + 2;
          const lbY = sy + (hash(x * 1361, y * 1367) % (TILE - 4)) + 2;
          const lbAng = G.time * 0.4 + hashf(x * 1373, y * 1381) * 0.01;
          const lbDir = Math.sin(lbAng) * 0.3;
          ctx.fillStyle = 'rgba(200,30,20,0.6)';
          ctx.beginPath(); ctx.ellipse(lbX, lbY, 2.2, 1.6, lbDir, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(30,20,15,0.5)';
          ctx.beginPath(); ctx.arc(lbX + Math.cos(lbDir) * 1.5, lbY + Math.sin(lbDir) * 1.5, 0.9, 0, PI2); ctx.fill();
          ctx.strokeStyle = 'rgba(30,20,15,0.4)';
          ctx.lineWidth = 0.3;
          ctx.beginPath(); ctx.moveTo(lbX - Math.sin(lbDir) * 0.1, lbY - 1.5); ctx.lineTo(lbX - Math.sin(lbDir) * 0.1, lbY + 1.5); ctx.stroke();
          ctx.fillStyle = 'rgba(30,20,15,0.4)';
          for (let dot = 0; dot < 4; dot++) {
            const dAng = dot * 1.57 + 0.5;
            ctx.beginPath(); ctx.arc(lbX + Math.cos(dAng) * 0.9, lbY + Math.sin(dAng) * 0.7, 0.35, 0, PI2); ctx.fill();
          }
        }

        // Snail on damp tiles near water
        if (tile === 0 && (G.area.tiles[y]?.[x - 1] === 2 || G.area.tiles[y]?.[x + 1] === 2 || G.area.tiles[y - 1]?.[x] === 2 || G.area.tiles[y + 1]?.[x] === 2)) {
          if (hash(x * 1399, y * 1409) % 25 === 0) {
            const snX = sx + (hash(x * 1423, y * 1427) % (TILE - 8)) + 4;
            const snY = sy + (hash(x * 1429, y * 1433) % (TILE - 8)) + 4;
            const snDir = (hash(x * 1439, y * 1447) % 2) ? 1 : -1;
            const snSlide = Math.sin(G.time * 0.3 + hashf(x, y) * 0.01) * 0.5;
            ctx.strokeStyle = 'rgba(130,130,120,0.12)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(snX - 10 * snDir, snY);
            ctx.quadraticCurveTo(snX - 5 * snDir, snY + 0.5, snX, snY);
            ctx.stroke();
            ctx.fillStyle = 'rgba(140,120,80,0.45)';
            ctx.beginPath(); ctx.ellipse(snX + snSlide, snY, 2.5, 1.2, 0, 0, PI2); ctx.fill();
            const shellGrad = ctx.createRadialGradient(snX + snSlide - 0.5, snY - 2, 0.5, snX + snSlide, snY - 1.5, 2.8);
            shellGrad.addColorStop(0, 'rgba(180,150,80,0.5)');
            shellGrad.addColorStop(0.5, 'rgba(140,110,60,0.45)');
            shellGrad.addColorStop(1, 'rgba(100,80,40,0.4)');
            ctx.fillStyle = shellGrad;
            ctx.beginPath(); ctx.arc(snX + snSlide, snY - 1.5, 2.8, 0, PI2); ctx.fill();
            ctx.strokeStyle = 'rgba(90,70,30,0.2)';
            ctx.lineWidth = 0.3;
            ctx.beginPath(); ctx.arc(snX + snSlide + 0.3, snY - 1.5, 1.2, 0, PI2); ctx.stroke();
            ctx.beginPath(); ctx.arc(snX + snSlide + 0.5, snY - 1.5, 0.5, 0, PI2); ctx.stroke();
            ctx.strokeStyle = 'rgba(120,100,70,0.3)';
            ctx.lineWidth = 0.4;
            ctx.beginPath(); ctx.moveTo(snX + 2 * snDir + snSlide, snY - 0.5);
            ctx.quadraticCurveTo(snX + 3.5 * snDir + snSlide, snY - 2.5, snX + 3 * snDir + snSlide, snY - 3.5);
            ctx.stroke();
            ctx.beginPath(); ctx.moveTo(snX + 2.3 * snDir + snSlide, snY - 0.3);
            ctx.quadraticCurveTo(snX + 4 * snDir + snSlide, snY - 2, snX + 3.8 * snDir + snSlide, snY - 3);
            ctx.stroke();
            ctx.fillStyle = 'rgba(30,20,15,0.3)';
            ctx.beginPath(); ctx.arc(snX + 3 * snDir + snSlide, snY - 3.5, 0.3, 0, PI2); ctx.fill();
            ctx.beginPath(); ctx.arc(snX + 3.8 * snDir + snSlide, snY - 3, 0.3, 0, PI2); ctx.fill();
          }
        }

        // Fallen petals with translucency and rotation
        if ((th === 'forest' || th === 'treetop' || th === 'hill') && hash(x * 1451, y * 1453) % 8 === 0) {
          const ptCount = 1 + hash(x * 1459, y * 1471) % 3;
          for (let pt = 0; pt < ptCount; pt++) {
            const ptX = sx + (hash(x * 1481 + pt * 7, y * 1483) % (TILE - 2)) + 1;
            const ptY = sy + (hash(x * 1487 + pt * 11, y * 1489) % (TILE - 2)) + 1;
            const ptAng = (hash(x * 1493 + pt, y * 1499) % 100) * 0.0628;
            const ptCols = [
              [255, 180, 190, 0.22], [255, 200, 210, 0.18], [240, 160, 170, 0.2],
              [255, 220, 180, 0.17], [220, 180, 240, 0.19]
            ];
            const pc = ptCols[hash(x + pt * 3, y + pt * 7) % ptCols.length];
            ctx.fillStyle = `rgba(${pc[0]},${pc[1]},${pc[2]},${pc[3]})`;
            ctx.beginPath(); ctx.ellipse(ptX, ptY, 2.2, 1.0, ptAng, 0, PI2); ctx.fill();
            ctx.fillStyle = `rgba(${pc[0] + 20},${pc[1] + 15},${pc[2] + 10},${pc[3] * 0.5})`;
            ctx.beginPath(); ctx.ellipse(ptX - 0.3, ptY - 0.2, 1.0, 0.4, ptAng + 0.3, 0, PI2); ctx.fill();
            ctx.strokeStyle = `rgba(${pc[0] - 40},${pc[1] - 30},${pc[2] - 20},0.08)`;
            ctx.lineWidth = 0.2;
            ctx.beginPath(); ctx.moveTo(ptX - 1.5 * Math.cos(ptAng), ptY - 1.5 * Math.sin(ptAng));
            ctx.lineTo(ptX + 1.5 * Math.cos(ptAng), ptY + 1.5 * Math.sin(ptAng));
            ctx.stroke();
          }
        }

        // Tiny caterpillar crawling on leaf (rare)
        if (hash(x * 1511, y * 1523) % 80 === 0 && (th === 'forest' || th === 'treetop' || th === 'mushroom')) {
          const catX = sx + (hash(x * 1531, y * 1543) % (TILE - 10)) + 5;
          const catY = sy + (hash(x * 1549, y * 1553) % (TILE - 6)) + 3;
          const catDir = (hash(x * 1559, y * 1567) % 2) ? 1 : -1;
          const catWiggle = Math.sin(G.time * 4 + hashf(x, y) * 0.01);
          const segments = 5;
          for (let seg = 0; seg < segments; seg++) {
            const segX = catX + seg * 1.8 * catDir;
            const segY = catY + Math.sin(G.time * 3 + seg * 0.8) * 0.6;
            const segR = seg === 0 ? 1.3 : (seg === segments - 1 ? 0.9 : 1.1);
            const green = th === 'mushroom' ? [120, 80, 160] : [80, 160, 40];
            ctx.fillStyle = `rgba(${green[0]},${green[1]},${green[2]},0.5)`;
            ctx.beginPath(); ctx.arc(segX, segY, segR, 0, PI2); ctx.fill();
            if (seg === 0) {
              ctx.fillStyle = 'rgba(20,15,10,0.4)';
              ctx.beginPath(); ctx.arc(segX + 0.5 * catDir, segY - 0.3, 0.25, 0, PI2); ctx.fill();
              ctx.beginPath(); ctx.arc(segX + 0.5 * catDir, segY + 0.3, 0.25, 0, PI2); ctx.fill();
              ctx.strokeStyle = `rgba(${green[0]},${green[1]},${green[2]},0.3)`;
              ctx.lineWidth = 0.2;
              ctx.beginPath(); ctx.moveTo(segX + 1 * catDir, segY - 0.5);
              ctx.lineTo(segX + 2 * catDir, segY - 1.5); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(segX + 1 * catDir, segY + 0.5);
              ctx.lineTo(segX + 2 * catDir, segY - 1); ctx.stroke();
            }
          }
        }

        // Desert-specific: tumbleweeds, cacti hints
        if (th === 'desert' && tile === 0) {
          if (hash(x * 1571, y * 1579) % 12 === 0) {
            const twX2 = sx + (hash(x * 1583, y * 1597) % (TILE - 6)) + 3;
            const twY2 = sy + (hash(x * 1601, y * 1607) % (TILE - 6)) + 3;
            const heatShimmer = Math.sin(G.time * 2 + twX2 * 0.1) * 0.5;
            ctx.fillStyle = `rgba(${baseR + 30},${baseG + 15},${baseB},0.12)`;
            ctx.beginPath(); ctx.ellipse(twX2, twY2 + heatShimmer, 6, 2, 0, 0, PI2); ctx.fill();
          }
          if (hash(x * 1609, y * 1613) % 20 === 0) {
            const scrX = sx + (hash(x * 1619, y * 1621) % (TILE - 4)) + 2;
            const scrY = sy + (hash(x * 1627, y * 1637) % (TILE - 4)) + 2;
            ctx.fillStyle = `rgba(${baseR - 10},${baseG - 10},${baseB - 5},0.15)`;
            ctx.beginPath(); ctx.arc(scrX, scrY, 1.5, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,220,0.04)';
            ctx.beginPath(); ctx.arc(scrX, scrY - 0.5, 0.6, 0, PI2); ctx.fill();
          }
        }

      // ========== PATH TILES (type 3) ==========
      if (tile === 3) {
        // --- Sunken path edge darkening (carved into ground) ---
        const pUp = G.area.tiles[y - 1]?.[x], pDn = G.area.tiles[y + 1]?.[x];
        const pLt = G.area.tiles[y]?.[x - 1], pRt = G.area.tiles[y]?.[x + 1];
        if (pUp !== 3) {
          const eg = ctx.createLinearGradient(sx, sy, sx, sy + 5);
          eg.addColorStop(0, 'rgba(0,0,0,0.28)'); eg.addColorStop(0.5, 'rgba(0,0,0,0.1)'); eg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = eg; ctx.fillRect(sx, sy, TILE, 5);
          ctx.fillStyle = 'rgba(255,255,230,0.1)'; ctx.fillRect(sx, sy + TILE - 2, TILE, 2);
        }
        if (pDn !== 3) {
          const eg = ctx.createLinearGradient(sx, sy + TILE, sx, sy + TILE - 4);
          eg.addColorStop(0, 'rgba(255,255,230,0.12)'); eg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = eg; ctx.fillRect(sx, sy + TILE - 4, TILE, 4);
        }
        if (pLt !== 3) {
          const eg = ctx.createLinearGradient(sx, sy, sx + 5, sy);
          eg.addColorStop(0, 'rgba(0,0,0,0.22)'); eg.addColorStop(0.5, 'rgba(0,0,0,0.08)'); eg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = eg; ctx.fillRect(sx, sy, 5, TILE);
        }
        if (pRt !== 3) {
          const eg = ctx.createLinearGradient(sx + TILE, sy, sx + TILE - 4, sy);
          eg.addColorStop(0, 'rgba(0,0,0,0.15)'); eg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = eg; ctx.fillRect(sx + TILE - 4, sy, 4, TILE);
        }

        // --- Drainage grooves along path direction ---
        const isHoriz = (pLt === 3 || pRt === 3);
        const isVert = (pUp === 3 || pDn === 3);
        if (isHoriz && !isVert) {
          for (let dg = 0; dg < 3; dg++) {
            const dgY = sy + 6 + dg * (TILE - 12) / 2 + (hash(x * 2111 + dg, y * 2113) % 3) - 1;
            ctx.strokeStyle = `rgba(0,0,0,${0.04 + dg * 0.01})`;
            ctx.lineWidth = 0.4;
            ctx.beginPath(); ctx.moveTo(sx, dgY); ctx.lineTo(sx + TILE, dgY + (hash(x + dg, y * 2131) % 3) - 1); ctx.stroke();
          }
        } else if (isVert && !isHoriz) {
          for (let dg = 0; dg < 3; dg++) {
            const dgX = sx + 6 + dg * (TILE - 12) / 2 + (hash(x * 2137 + dg, y * 2141) % 3) - 1;
            ctx.strokeStyle = `rgba(0,0,0,${0.04 + dg * 0.01})`;
            ctx.lineWidth = 0.4;
            ctx.beginPath(); ctx.moveTo(dgX, sy); ctx.lineTo(dgX + (hash(x * 2143, y + dg) % 3) - 1, sy + TILE); ctx.stroke();
          }
        }

        const stoneCount = 9 + (h1 % 5);
        for (let s = 0; s < stoneCount; s++) {
          const stSeed = hashf(x * 9 + s * 967, y * 17 + s * 971);
          const stX = sx + (stSeed % (TILE - 4)) + 2;
          const stY = sy + ((stSeed >> 8) % (TILE - 4)) + 2;
          const stRx = 2.2 + (hash(x + s * 977, y + s * 983) % 3);
          const stRy = 1.5 + (hash(x + s * 991, y + s * 997) % 2);
          const stAng = (hash(x * 1009 + s, y * 1013) % 100) * 0.0628;
          const stShade = (hash(x + s * 3, y + s * 7) % 24) - 12;

          // Stone shadow (directional, using LIGHT_DIR)
          const shOX = LIGHT_DIR_X * 1.8, shOY = LIGHT_DIR_Y * 1.8;
          ctx.fillStyle = `rgba(0,0,0,0.22)`;
          ctx.beginPath(); ctx.ellipse(stX + shOX, stY + shOY, stRx + 0.3, stRy + 0.2, stAng, 0, PI2); ctx.fill();
          // Stone body with directional gradient
          const hlOX = -LIGHT_DIR_X * stRx * 0.5, hlOY = -LIGHT_DIR_Y * stRy * 0.5;
          const stoneGrad = ctx.createRadialGradient(stX + hlOX, stY + hlOY, stRx * 0.1, stX, stY, stRx);
          const stBright = s < stoneCount / 2 ? 22 : 8;
          stoneGrad.addColorStop(0, `rgb(${clamp(baseR + 38 + stShade + stBright, 0, 255)},${clamp(baseG + 32 + stShade + stBright, 0, 255)},${clamp(baseB + 26 + stShade, 0, 255)})`);
          stoneGrad.addColorStop(0.7, `rgb(${clamp(baseR + 12 + stShade, 0, 255)},${clamp(baseG + 10 + stShade, 0, 255)},${clamp(baseB + 6 + stShade, 0, 255)})`);
          stoneGrad.addColorStop(1, `rgb(${clamp(baseR - 5 + stShade, 0, 255)},${clamp(baseG - 5 + stShade, 0, 255)},${clamp(baseB - 3 + stShade, 0, 255)})`);
          ctx.fillStyle = stoneGrad;
          ctx.beginPath(); ctx.ellipse(stX, stY, stRx, stRy, stAng, 0, PI2); ctx.fill();
          // Directional highlight (opposite to light)
          ctx.fillStyle = `rgba(255,255,230,0.18)`;
          ctx.beginPath(); ctx.ellipse(stX + hlOX * 0.5, stY + hlOY * 0.5, stRx * 0.35, stRy * 0.3, stAng, 0, PI2); ctx.fill();
          // Bottom-right shadow crescent
          ctx.fillStyle = `rgba(0,0,0,0.08)`;
          ctx.beginPath(); ctx.ellipse(stX + shOX * 0.4, stY + shOY * 0.4, stRx * 0.5, stRy * 0.4, stAng, 0, PI2); ctx.fill();
        }

        // Mortar gap shadows (deeper for 3D)
        for (let m = 0; m < 6; m++) {
          const mx = sx + (hash(x * 1019 + m, y * 1021) % TILE);
          const my = sy + (hash(x * 1031 + m, y * 1033) % TILE);
          ctx.fillStyle = `rgba(0,0,0,0.1)`;
          ctx.beginPath(); ctx.arc(mx + LIGHT_DIR_X * 0.5, my + LIGHT_DIR_Y * 0.5, 1.2, 0, PI2); ctx.fill();
          ctx.fillStyle = `rgba(255,255,230,0.06)`;
          ctx.beginPath(); ctx.arc(mx - LIGHT_DIR_X * 0.3, my - LIGHT_DIR_Y * 0.3, 0.8, 0, PI2); ctx.fill();
        }

        // Worn center (polished, lighter from foot traffic)
        const wcGrad = ctx.createRadialGradient(sx + TILE / 2, sy + TILE / 2, 0, sx + TILE / 2, sy + TILE / 2, TILE * 0.4);
        wcGrad.addColorStop(0, `rgba(${clamp(baseR + 25, 0, 255)},${clamp(baseG + 22, 0, 255)},${clamp(baseB + 18, 0, 255)},0.16)`);
        wcGrad.addColorStop(0.6, `rgba(${clamp(baseR + 15, 0, 255)},${clamp(baseG + 12, 0, 255)},${clamp(baseB + 10, 0, 255)},0.08)`);
        wcGrad.addColorStop(1, `rgba(${baseR},${baseG},${baseB},0)`);
        ctx.fillStyle = wcGrad;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2, sy + TILE / 2, TILE * 0.4, TILE * 0.35, 0, 0, PI2); ctx.fill();

        // Cart wheel ruts
        if (hash(x * 1039, y * 1049) % 5 === 0) {
          ctx.strokeStyle = `rgba(0,0,0,0.05)`;
          ctx.lineWidth = 1.5;
          const rutY1 = sy + TILE * 0.35 + (hash(x, y * 1051) % 4) - 2;
          const rutY2 = sy + TILE * 0.65 + (hash(x * 1061, y) % 4) - 2;
          ctx.beginPath(); ctx.moveTo(sx, rutY1); ctx.lineTo(sx + TILE, rutY1 + (hash(x + 1, y) % 3) - 1); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(sx, rutY2); ctx.lineTo(sx + TILE, rutY2 + (hash(x + 2, y) % 3) - 1); ctx.stroke();
        }

        // Edge moss
        const pathLeft = G.area.tiles[y]?.[x - 1];
        const pathRight = G.area.tiles[y]?.[x + 1];
        if (pathLeft === 0 || pathLeft === 5) {
          ctx.fillStyle = `rgba(30,65,20,0.15)`;
          ctx.beginPath(); ctx.ellipse(sx + 2, sy + TILE / 2, 3.5, TILE * 0.3, 0, 0, PI2); ctx.fill();
        }
        if (pathRight === 0 || pathRight === 5) {
          ctx.fillStyle = `rgba(30,65,20,0.15)`;
          ctx.beginPath(); ctx.ellipse(sx + TILE - 2, sy + TILE / 2, 3.5, TILE * 0.3, 0, 0, PI2); ctx.fill();
        }

        // Dirt and debris
        if (hash(x * 1063, y * 1069) % 3 === 0) {
          ctx.fillStyle = `rgba(${baseR - 5},${baseG - 5},${baseB - 3},0.15)`;
          const dbx = sx + (hash(x * 1087, y * 1091) % (TILE - 4)) + 2;
          const dby = sy + (hash(x * 1093, y * 1097) % (TILE - 4)) + 2;
          ctx.beginPath(); ctx.arc(dbx, dby, 1 + (hash(x * 1103, y * 1109) % 2) * 0.5, 0, PI2); ctx.fill();
        }

        // Cobblestone crack detail with dirt filling
        if (hash(x * 1621, y * 1627) % 4 === 0) {
          const crackCount = 2 + hash(x * 1633, y * 1637) % 3;
          for (let ck = 0; ck < crackCount; ck++) {
            const ckX = sx + (hash(x * 1657 + ck * 13, y * 1663) % (TILE - 4)) + 2;
            const ckY = sy + (hash(x * 1667 + ck * 17, y * 1669) % (TILE - 4)) + 2;
            const ckLen = 3 + hash(x + ck, y * 1693) % 5;
            const ckAng = (hash(x * 1697 + ck, y * 1699) % 100) * 0.0628;
            ctx.strokeStyle = `rgba(${baseR - 20},${baseG - 18},${baseB - 15},0.12)`;
            ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(ckX, ckY);
            const midX = ckX + Math.cos(ckAng) * ckLen * 0.5 + (hash(x * ck + 1, y) % 3 - 1);
            const midY = ckY + Math.sin(ckAng) * ckLen * 0.5 + (hash(x, y * ck + 1) % 3 - 1);
            ctx.quadraticCurveTo(midX, midY, ckX + Math.cos(ckAng) * ckLen, ckY + Math.sin(ckAng) * ckLen);
            ctx.stroke();
            ctx.fillStyle = `rgba(${baseR - 15},${baseG - 12},${baseB - 8},0.06)`;
            ctx.beginPath(); ctx.arc(midX, midY, 0.8, 0, PI2); ctx.fill();
          }
        }

        // Puddle in worn depression (rain weather or always near water)
        if (hash(x * 1709, y * 1721) % 12 === 0) {
          const pudX = sx + TILE * 0.3 + (hash(x * 1723, y * 1733) % (TILE * 4)) * 0.1;
          const pudY = sy + TILE * 0.4 + (hash(x * 1741, y * 1747) % (TILE * 3)) * 0.1;
          const pudRx = 3 + hash(x * 1753, y * 1759) % 3;
          const pudRy = 2 + hash(x * 1777, y * 1783) % 2;
          const pudGrad = ctx.createRadialGradient(pudX, pudY, 0, pudX, pudY, pudRx);
          pudGrad.addColorStop(0, `rgba(100,120,140,0.15)`);
          pudGrad.addColorStop(0.6, `rgba(80,100,120,0.1)`);
          pudGrad.addColorStop(1, `rgba(80,100,120,0)`);
          ctx.fillStyle = pudGrad;
          ctx.beginPath(); ctx.ellipse(pudX, pudY, pudRx, pudRy, 0, 0, PI2); ctx.fill();
          ctx.fillStyle = `rgba(200,220,240,${0.06 + Math.sin(G.time * 2 + x) * 0.02})`;
          ctx.beginPath(); ctx.ellipse(pudX - 1, pudY - 0.5, pudRx * 0.4, pudRy * 0.3, -0.3, 0, PI2); ctx.fill();
        }

        // Embedded old coins (rare, glint effect)
        if (hash(x * 1787, y * 1789) % 50 === 0) {
          const coinX = sx + (hash(x * 1801, y * 1811) % (TILE - 6)) + 3;
          const coinY = sy + (hash(x * 1823, y * 1831) % (TILE - 6)) + 3;
          const coinGlint = Math.sin(G.time * 3 + coinX * 0.2) * 0.5 + 0.5;
          ctx.fillStyle = `rgba(180,160,60,${0.15 + coinGlint * 0.1})`;
          ctx.beginPath(); ctx.arc(coinX, coinY, 1.5, 0, PI2); ctx.fill();
          ctx.strokeStyle = `rgba(140,120,40,0.2)`;
          ctx.lineWidth = 0.3;
          ctx.beginPath(); ctx.arc(coinX, coinY, 1.5, 0, PI2); ctx.stroke();
          ctx.fillStyle = `rgba(255,240,150,${coinGlint * 0.2})`;
          ctx.beginPath(); ctx.arc(coinX - 0.3, coinY - 0.3, 0.5, 0, PI2); ctx.fill();
        }

        // Wagon wheel rut puddle splashes
        if (hash(x * 1847, y * 1861) % 8 === 0) {
          const spX = sx + TILE * 0.5 + (hash(x * 1867, y * 1871) % 10) - 5;
          const spY = sy + TILE * 0.65;
          ctx.fillStyle = `rgba(${baseR - 8},${baseG - 6},${baseB - 4},0.07)`;
          ctx.beginPath(); ctx.ellipse(spX, spY, 5, 1.5, 0.1, 0, PI2); ctx.fill();
        }

        // Ant trail across path (rare, animated)
        if (hash(x * 1873, y * 1877) % 30 === 0) {
          const antCount = 4 + hash(x * 1879, y * 1889) % 4;
          for (let ai = 0; ai < antCount; ai++) {
            const antPhase = G.time * 2 + ai * 2.5 + hashf(x + ai, y) * 0.01;
            const antT = (antPhase % 10) / 10;
            const antX2 = sx + antT * TILE;
            const antY2 = sy + TILE * 0.5 + Math.sin(antT * 6.28 + x) * 3;
            ctx.fillStyle = 'rgba(30,20,10,0.25)';
            ctx.beginPath(); ctx.arc(antX2, antY2, 0.5, 0, PI2); ctx.fill();
            ctx.beginPath(); ctx.arc(antX2 + 0.6, antY2, 0.35, 0, PI2); ctx.fill();
          }
        }

        // Inscribed rune on special path stones (crystal/shadow themes)
        if ((th === 'crystal' || th === 'shadow') && hash(x * 1901, y * 1907) % 15 === 0) {
          const runeX = sx + TILE / 2;
          const runeY = sy + TILE / 2;
          const runePulse = Math.sin(G.time * 1.5 + hashf(x, y) * 0.1) * 0.5 + 0.5;
          const runeCol = th === 'crystal' ? `rgba(100,180,255,${0.1 + runePulse * 0.08})` : `rgba(160,80,200,${0.08 + runePulse * 0.06})`;
          ctx.strokeStyle = runeCol;
          ctx.lineWidth = 0.5;
          const runeType = hash(x * 1913, y * 1931) % 4;
          ctx.beginPath();
          if (runeType === 0) {
            ctx.moveTo(runeX - 4, runeY); ctx.lineTo(runeX, runeY - 4); ctx.lineTo(runeX + 4, runeY); ctx.lineTo(runeX, runeY + 4); ctx.closePath();
          } else if (runeType === 1) {
            ctx.arc(runeX, runeY, 3.5, 0, PI2);
            ctx.moveTo(runeX - 3.5, runeY); ctx.lineTo(runeX + 3.5, runeY);
            ctx.moveTo(runeX, runeY - 3.5); ctx.lineTo(runeX, runeY + 3.5);
          } else if (runeType === 2) {
            for (let rs = 0; rs < 3; rs++) {
              const ra1 = rs * 2.094;
              ctx.moveTo(runeX + Math.cos(ra1) * 4, runeY + Math.sin(ra1) * 4);
              ctx.lineTo(runeX + Math.cos(ra1 + 2.094) * 4, runeY + Math.sin(ra1 + 2.094) * 4);
            }
          } else {
            ctx.moveTo(runeX, runeY - 4);
            for (let sp = 0; sp < 5; sp++) {
              const sa1 = sp * 1.2566 - 1.5708;
              const sa2 = sa1 + 0.6283;
              ctx.lineTo(runeX + Math.cos(sa2) * 2, runeY + Math.sin(sa2) * 2);
              ctx.lineTo(runeX + Math.cos(sa1 + 1.2566) * 4, runeY + Math.sin(sa1 + 1.2566) * 4);
            }
          }
          ctx.stroke();
          if (runePulse > 0.7) {
            ctx.fillStyle = runeCol;
            ctx.beginPath(); ctx.arc(runeX, runeY, 1.5 * runePulse, 0, PI2); ctx.fill();
          }
        }

        // Dried leaf stuck in stone gap
        if (hash(x * 1933, y * 1949) % 7 === 0) {
          const dlX = sx + (hash(x * 1951, y * 1973) % (TILE - 6)) + 3;
          const dlY = sy + (hash(x * 1979, y * 1987) % (TILE - 6)) + 3;
          const dlAng = (hash(x * 1993, y * 1997) % 100) * 0.0628;
          const dlCols = [[160, 120, 50], [140, 90, 30], [120, 100, 40]];
          const dlC = dlCols[hash(x + 1, y + 1) % 3];
          ctx.fillStyle = `rgba(${dlC[0]},${dlC[1]},${dlC[2]},0.2)`;
          ctx.beginPath(); ctx.ellipse(dlX, dlY, 2.5, 1.2, dlAng, 0, PI2); ctx.fill();
          ctx.strokeStyle = `rgba(${dlC[0] - 30},${dlC[1] - 20},${dlC[2] - 10},0.12)`;
          ctx.lineWidth = 0.2;
          ctx.beginPath(); ctx.moveTo(dlX - 2 * Math.cos(dlAng), dlY - 2 * Math.sin(dlAng));
          ctx.lineTo(dlX + 2 * Math.cos(dlAng), dlY + 2 * Math.sin(dlAng)); ctx.stroke();
        }
      }

      // ========== DOOR TILES (type 4) ==========
      if (tile === 4) {
        // Recessed doorway depth shadow
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(sx + 2, sy + 1, TILE - 4, TILE - 1);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(sx + 1, sy, TILE - 2, TILE);
        // Stone arch frame
        ctx.fillStyle = `rgb(${clamp(baseR - 10, 0, 255)},${clamp(baseG - 10, 0, 255)},${clamp(baseB - 10, 0, 255)})`;
        ctx.fillRect(sx, sy, TILE, TILE);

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

        // Wooden door body
        const doorGrad = ctx.createLinearGradient(sx + 5, sy, sx + TILE - 5, sy);
        doorGrad.addColorStop(0, '#4a2a10'); doorGrad.addColorStop(0.15, '#6a4a20');
        doorGrad.addColorStop(0.5, '#7a5a28'); doorGrad.addColorStop(0.85, '#6a4a20');
        doorGrad.addColorStop(1, '#4a2a10');
        ctx.fillStyle = doorGrad;
        ctx.fillRect(sx + 4, sy + 4, TILE - 8, TILE - 5);

        // Planks with grain
        const plankW = (TILE - 8) / 4;
        for (let pl = 0; pl < 4; pl++) {
          const plX = sx + 4 + pl * plankW;
          ctx.strokeStyle = 'rgba(30,15,5,0.3)';
          ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.moveTo(plX, sy + 5); ctx.lineTo(plX, sy + TILE - 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(60,30,10,0.1)';
          ctx.lineWidth = 0.4;
          for (let gl = 0; gl < 3; gl++) {
            const gy2 = sy + 7 + gl * 8;
            ctx.beginPath(); ctx.moveTo(plX + 1, gy2);
            ctx.quadraticCurveTo(plX + plankW / 2, gy2 + (hash(x + pl + gl, y) % 3) - 1, plX + plankW - 1, gy2 + 0.5);
            ctx.stroke();
          }
          if (hash(x * 1117 + pl, y * 1123) % 8 === 0) {
            const kx = plX + plankW / 2;
            const ky = sy + 10 + (hash(x + pl * 7, y) % 15);
            ctx.strokeStyle = 'rgba(50,25,8,0.2)';
            ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.ellipse(kx, ky, 1.5, 1, 0, 0, PI2); ctx.stroke();
          }
        }

        // Iron bands
        for (let ib = 0; ib < 2; ib++) {
          const ibY = sy + 10 + ib * 14;
          ctx.fillStyle = 'rgba(60,55,50,0.6)';
          ctx.fillRect(sx + 3, ibY, TILE - 6, 2.5);
          ctx.fillStyle = 'rgba(90,85,75,0.3)';
          ctx.fillRect(sx + 3, ibY, TILE - 6, 1);
          for (let rv = 0; rv < 3; rv++) {
            const rvX = sx + 7 + rv * 9;
            ctx.fillStyle = '#8a7a55';
            ctx.beginPath(); ctx.arc(rvX, ibY + 1.2, 1.5, 0, PI2); ctx.fill();
            ctx.fillStyle = 'rgba(255,220,150,0.3)';
            ctx.beginPath(); ctx.arc(rvX - 0.3, ibY + 0.8, 0.5, 0, PI2); ctx.fill();
          }
        }

        // Handle
        const hx = sx + TILE - 10, hy = sy + TILE / 2;
        ctx.strokeStyle = '#bb9944';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(hx, hy + 1, 3, 0, Math.PI); ctx.stroke();
        ctx.fillStyle = '#aa8833';
        ctx.beginPath(); ctx.ellipse(hx, hy - 2, 2.5, 3, 0, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,220,100,0.35)';
        ctx.beginPath(); ctx.ellipse(hx - 0.5, hy - 2.5, 1.2, 1.5, -0.2, 0, PI2); ctx.fill();

        // Keyhole with glow
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.arc(hx, hy - 2, 1, 0, PI2); ctx.fill();
        ctx.fillRect(hx - 0.5, hy - 2, 1, 2.5);
        const khGlow = ctx.createRadialGradient(hx, hy - 1, 0, hx, hy - 1, 5);
        khGlow.addColorStop(0, 'rgba(255,200,100,0.15)');
        khGlow.addColorStop(1, 'rgba(255,200,100,0)');
        ctx.fillStyle = khGlow; ctx.fillRect(hx - 5, hy - 6, 10, 10);

        // Light spilling from doorway
        const doorGlow = ctx.createRadialGradient(sx + TILE / 2, sy + TILE, 3, sx + TILE / 2, sy + TILE, 25);
        doorGlow.addColorStop(0, 'rgba(255,200,100,0.2)');
        doorGlow.addColorStop(0.5, 'rgba(255,190,80,0.08)');
        doorGlow.addColorStop(1, 'rgba(255,180,60,0)');
        ctx.fillStyle = doorGlow;
        ctx.fillRect(sx - 15, sy + TILE - 20, TILE + 30, 35);
        ctx.fillStyle = 'rgba(255,200,100,0.04)';
        ctx.fillRect(sx - 3, sy + 5, 3, TILE - 8);
        ctx.fillRect(sx + TILE, sy + 5, 3, TILE - 8);

        // Hanging lantern
        const lanY = sy - 6;
        const lanSwing = Math.sin(G.time * 1.2) * 1.5;
        ctx.strokeStyle = 'rgba(120,110,80,0.5)';
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(sx + TILE / 2, sy - 1); ctx.lineTo(sx + TILE / 2 + lanSwing, lanY + 3); ctx.stroke();
        ctx.fillStyle = 'rgba(80,70,50,0.6)';
        ctx.fillRect(sx + TILE / 2 - 2 + lanSwing, lanY, 4, 5);
        const lanGlow = ctx.createRadialGradient(sx + TILE / 2 + lanSwing, lanY + 2, 1, sx + TILE / 2 + lanSwing, lanY + 2, 12);
        const lanFlicker = 0.15 + Math.sin(G.time * 8 + x) * 0.04;
        lanGlow.addColorStop(0, `rgba(255,200,80,${lanFlicker})`);
        lanGlow.addColorStop(1, 'rgba(255,180,60,0)');
        ctx.fillStyle = lanGlow;
        ctx.fillRect(sx + TILE / 2 - 12 + lanSwing, lanY - 10, 24, 24);
        ctx.fillStyle = `rgba(255,200,80,${0.5 + Math.sin(G.time * 10) * 0.2})`;
        ctx.beginPath(); ctx.arc(sx + TILE / 2 + lanSwing, lanY + 2, 1.5, 0, PI2); ctx.fill();

        ctx.strokeStyle = '#2a1808';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 3, sy + 1, TILE - 6, TILE - 1);

        // Door knocker (lion head) on some doors
        if (hash(x * 2593, y * 2609) % 3 === 0) {
          const dkX = sx + TILE * 0.3;
          const dkY = sy + TILE * 0.35;
          ctx.fillStyle = 'rgba(170,140,60,0.5)';
          ctx.beginPath(); ctx.arc(dkX, dkY, 3, 0, PI2); ctx.fill();
          ctx.fillStyle = 'rgba(200,170,80,0.3)';
          ctx.beginPath(); ctx.arc(dkX - 0.5, dkY - 0.5, 1.5, 0, PI2); ctx.fill();
          ctx.strokeStyle = 'rgba(150,120,40,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(dkX, dkY + 3, 2.5, 0, Math.PI); ctx.stroke();
          ctx.fillStyle = 'rgba(100,80,30,0.4)';
          ctx.beginPath(); ctx.arc(dkX - 1, dkY - 0.5, 0.5, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.arc(dkX + 1, dkY - 0.5, 0.5, 0, PI2); ctx.fill();
        }

        // Peephole with eye glow
        if (hash(x * 2617, y * 2621) % 5 === 0) {
          const phX = sx + TILE * 0.6;
          const phY = sy + TILE * 0.3;
          ctx.fillStyle = 'rgba(10,8,5,0.7)';
          ctx.beginPath(); ctx.arc(phX, phY, 1.2, 0, PI2); ctx.fill();
          ctx.strokeStyle = 'rgba(120,100,60,0.4)';
          ctx.lineWidth = 0.5;
          ctx.beginPath(); ctx.arc(phX, phY, 1.8, 0, PI2); ctx.stroke();
          if (hash(x * 2633, y * 2647) % 4 === 0) {
            const eyeBlink = Math.sin(G.time * 0.5 + hashf(x, y));
            if (eyeBlink > 0.3) {
              ctx.fillStyle = `rgba(200,180,100,${eyeBlink * 0.15})`;
              ctx.beginPath(); ctx.arc(phX, phY, 0.8, 0, PI2); ctx.fill();
            }
          }
        }

        // Cobwebs on door hinges
        if (hash(x * 2657, y * 2659) % 4 === 0) {
          const cwSide = hash(x * 2663, y * 2671) % 2;
          const cwX = cwSide === 0 ? sx + 4 : sx + TILE - 4;
          const cwY = sy + 6;
          const cwAlpha = 0.06 + Math.sin(G.time * 0.2 + x) * 0.02;
          ctx.strokeStyle = `rgba(200,200,210,${cwAlpha})`;
          ctx.lineWidth = 0.2;
          for (let cws = 0; cws < 5; cws++) {
            const cwAng = cws * 0.5 - 0.5;
            ctx.beginPath(); ctx.moveTo(cwX, cwY);
            ctx.quadraticCurveTo(cwX + Math.cos(cwAng) * 4, cwY + Math.sin(cwAng) * 3, cwX + Math.cos(cwAng) * 6, cwY + Math.sin(cwAng) * 5);
            ctx.stroke();
          }
        }

        // Welcome mat / doorstep
        if (hash(x * 2677, y * 2683) % 3 === 0) {
          ctx.fillStyle = 'rgba(100,80,40,0.25)';
          ctx.fillRect(sx + 6, sy + TILE - 4, TILE - 12, 3);
          ctx.fillStyle = 'rgba(80,60,30,0.15)';
          for (let fm = 0; fm < 5; fm++) {
            ctx.fillRect(sx + 7 + fm * 3.5, sy + TILE - 4, 2, 3);
          }
        }

        // Theme-specific door decorations
        if (th === 'crystal') {
          const crystGlow = Math.sin(G.time * 2 + x * 3) * 0.5 + 0.5;
          ctx.fillStyle = `rgba(100,180,255,${0.08 + crystGlow * 0.06})`;
          ctx.beginPath(); ctx.moveTo(sx + TILE / 2, sy + 1);
          ctx.lineTo(sx + TILE / 2 + 5, sy + 6);
          ctx.lineTo(sx + TILE / 2 - 5, sy + 6);
          ctx.closePath(); ctx.fill();
        }
        if (th === 'mushroom') {
          for (let spot = 0; spot < 3; spot++) {
            const spX2 = sx + 6 + (hash(x * 2689 + spot, y * 2693) % (TILE - 12));
            const spY2 = sy + 6 + (hash(x * 2699 + spot * 3, y * 2707) % (TILE - 12));
            ctx.fillStyle = `rgba(200,100,180,${0.15 + Math.sin(G.time + spot) * 0.05})`;
            ctx.beginPath(); ctx.arc(spX2, spY2, 1 + hash(x + spot, y) % 2 * 0.5, 0, PI2); ctx.fill();
          }
        }
      }

      // ========== TALL GRASS (type 5) extra effects ==========
      if (tile === 5) {
        // Butterfly occasionally emerging from tall grass
        if (hash(x * 1051, y * 1061) % 30 === 0) {
          const btT = G.time * 1.5 + hashf(x * 1063, y * 1069) * 0.01;
          const btX = sx + 16 + Math.sin(btT * 0.7) * 8;
          const btY = sy + 4 + Math.cos(btT * 0.5) * 6 + Math.sin(btT * 2) * 2;
          const wingFlap = Math.sin(G.time * 8 + x * 3) * 0.5;
          const btCols = th === 'mushroom' ? [[180, 100, 220], [220, 140, 255]] :
                         th === 'shadow' ? [[100, 60, 140], [140, 80, 180]] :
                         [[220, 120, 60], [255, 180, 80]];
          // Wings
          ctx.fillStyle = `rgba(${btCols[0][0]},${btCols[0][1]},${btCols[0][2]},${0.35 + wingFlap * 0.1})`;
          ctx.beginPath(); ctx.ellipse(btX - 2, btY, 2.5, 1.5 + wingFlap, -0.3, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(btX + 2, btY, 2.5, 1.5 + wingFlap, 0.3, 0, PI2); ctx.fill();
          // Wing pattern (eye spot)
          ctx.fillStyle = `rgba(${btCols[1][0]},${btCols[1][1]},${btCols[1][2]},0.3)`;
          ctx.beginPath(); ctx.arc(btX - 2, btY, 0.8, 0, PI2); ctx.fill();
          ctx.beginPath(); ctx.arc(btX + 2, btY, 0.8, 0, PI2); ctx.fill();
          // Body
          ctx.fillStyle = 'rgba(40,30,20,0.4)';
          ctx.beginPath(); ctx.ellipse(btX, btY, 0.6, 1.5, 0, 0, PI2); ctx.fill();
        }

        // Rustling particles when player is near
        if (G.player) {
          const pDist = Math.sqrt((G.player.x - x * TILE) ** 2 + (G.player.y - y * TILE) ** 2);
          if (pDist < TILE * 2) {
            for (let rp = 0; rp < 2; rp++) {
              const rpPhase = G.time * 3 + rp * 2 + hashf(x + rp, y) * 0.01;
              const rpX = sx + (hash(x * 1073 + rp, y * 1079) % TILE);
              const rpY = sy + TILE * 0.3 - ((rpPhase * 5) % (TILE * 0.6));
              const rpAlpha = 0.15 * (1 - ((rpPhase * 5) % (TILE * 0.6)) / (TILE * 0.6));
              if (rpAlpha > 0.02) {
                ctx.fillStyle = `rgba(${baseR + 30},${baseG + 40},${baseB + 10},${rpAlpha})`;
                ctx.beginPath(); ctx.arc(rpX + Math.sin(rpPhase * 2) * 2, rpY, 0.8, 0, PI2); ctx.fill();
              }
            }
          }
        }
      }

      // ========== AMBIENT OCCLUSION FROM WALLS ==========
      if (wallAbove) {
        const shadow = ctx.createLinearGradient(sx, sy, sx, sy + SHADOW_LEN);
        shadow.addColorStop(0, 'rgba(0,0,0,0.42)');
        shadow.addColorStop(0.4, 'rgba(0,0,0,0.18)');
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(sx, sy, TILE, SHADOW_LEN);
      }
      if (wallLeft) {
        const shadow = ctx.createLinearGradient(sx, sy, sx + SHADOW_LEN * 0.7, sy);
        shadow.addColorStop(0, 'rgba(0,0,0,0.28)');
        shadow.addColorStop(0.5, 'rgba(0,0,0,0.08)');
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(sx, sy, SHADOW_LEN * 0.7, TILE);
      }
      if (wallRight) {
        const shadow = ctx.createLinearGradient(sx + TILE, sy, sx + TILE - SHADOW_LEN * 0.7, sy);
        shadow.addColorStop(0, 'rgba(0,0,0,0.22)');
        shadow.addColorStop(0.5, 'rgba(0,0,0,0.06)');
        shadow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(sx + TILE - SHADOW_LEN * 0.7, sy, SHADOW_LEN * 0.7, TILE);
      }
      if (wallAbove && wallLeft) {
        const cg = ctx.createRadialGradient(sx, sy, 0, sx, sy, SHADOW_LEN * 0.8);
        cg.addColorStop(0, 'rgba(0,0,0,0.22)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg; ctx.fillRect(sx, sy, SHADOW_LEN, SHADOW_LEN);
      }
      if (wallAbove && wallRight) {
        const cg = ctx.createRadialGradient(sx + TILE, sy, 0, sx + TILE, sy, SHADOW_LEN * 0.8);
        cg.addColorStop(0, 'rgba(0,0,0,0.16)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg; ctx.fillRect(sx + TILE - SHADOW_LEN, sy, SHADOW_LEN, SHADOW_LEN);
      }
      if (wallBelow && wallLeft) {
        const cg = ctx.createRadialGradient(sx, sy + TILE, 0, sx, sy + TILE, SHADOW_LEN * 0.6);
        cg.addColorStop(0, 'rgba(0,0,0,0.12)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg; ctx.fillRect(sx, sy + TILE - SHADOW_LEN * 0.6, SHADOW_LEN * 0.6, SHADOW_LEN * 0.6);
      }

      // Distance haze
      if (hazeFactor > 0.01) {
        ctx.fillStyle = `rgba(${litR + 20},${litG + 15},${litB + 20},${hazeFactor})`;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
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

      // Cast shadow on ground
      const shadowOffX = Math.floor(LIGHT_DIR_X * WALL_HEIGHT * 0.6);
      const shadowOffY = Math.floor(LIGHT_DIR_Y * WALL_HEIGHT * 0.6);
      if (showFront) {
        for (let ss = 0; ss < 6; ss++) {
          ctx.fillStyle = `rgba(0,0,0,${0.28 - ss * 0.04})`;
          ctx.fillRect(sx + shadowOffX - ss, sy + TILE + ss, TILE + ss * 2, shadowOffY - ss * 2);
        }
      }
      if (showRight) {
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(sx + TILE, sy + 2, shadowOffX, TILE - 2);
      }

      // ===== FRONT FACE =====
      if (showFront) {
        const faceGrad = ctx.createLinearGradient(sx, sy, sx, sy + TILE);
        faceGrad.addColorStop(0, `rgb(${clamp(wr + 30, 0, 255)},${clamp(wg + 30, 0, 255)},${clamp(wb + 30, 0, 255)})`);
        faceGrad.addColorStop(0.3, `rgb(${wr},${wg},${wb})`);
        faceGrad.addColorStop(0.8, `rgb(${clamp(wr - 35, 0, 255)},${clamp(wg - 35, 0, 255)},${clamp(wb - 35, 0, 255)})`);
        faceGrad.addColorStop(1, `rgb(${clamp(wr - 38, 0, 255)},${clamp(wg - 38, 0, 255)},${clamp(wb - 38, 0, 255)})`);
        ctx.fillStyle = faceGrad;
        ctx.fillRect(sx, sy, TILE, TILE);

        // Individual bricks with 3D shading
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
            ctx.fillStyle = `rgba(255,255,255,0.14)`;
            ctx.fillRect(bx + 1, by + 1, bw - 2, 1);
            ctx.fillStyle = `rgba(0,0,0,0.16)`;
            ctx.fillRect(bx + 1, by + brickH - 1, bw - 2, 1);
            ctx.fillStyle = `rgba(255,255,255,0.08)`;
            ctx.fillRect(bx + 1, by + 1, 1, brickH - 2);
            ctx.fillStyle = `rgba(0,0,0,0.1)`;
            ctx.fillRect(bx + bw - 2, by + 1, 1, brickH - 2);
            if (brickShade > 3) {
              ctx.fillStyle = `rgba(255,255,255,0.08)`;
              ctx.fillRect(bx + 1, by + 1, bw - 2, brickH - 2);
            } else if (brickShade < -3) {
              ctx.fillStyle = `rgba(0,0,0,0.08)`;
              ctx.fillRect(bx + 1, by + 1, bw - 2, brickH - 2);
            }
          }
          ctx.strokeStyle = 'rgba(0,0,0,0.22)';
          ctx.lineWidth = 1;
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

        // Crack patterns
        if (hash(x * 1129, y * 1151) % 6 === 0) {
          const crX = sx + (hash(x * 1153, y * 1163) % (TILE - 8)) + 4;
          const crY = sy + (hash(x * 1171, y * 1181) % (TILE - 6)) + 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.05)';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(crX, crY);
          ctx.bezierCurveTo(crX + 3, crY + 4, crX - 2, crY + 7, crX + 1, crY + 10);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(0,0,0,0.15)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }

        // Theme-specific wall textures
        if (th === 'forest' || th === 'greattree' || th === 'treetop') {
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
              for (let lf = 0; lf < 2; lf++) {
                const lfT = 0.3 + lf * 0.4;
                const lfX = mvX + mvSway * lfT * (lf % 2 ? 1 : -1);
                const lfY = mvY + mvLen * lfT;
                ctx.fillStyle = `rgba(40,${80 + (hash(x + lf, y + mv) % 15)},30,0.3)`;
                ctx.beginPath(); ctx.ellipse(lfX + (lf % 2 ? 2 : -2), lfY, 1.5, 1, lf * 0.5, 0, PI2); ctx.fill();
              }
            }
          }
          if (hash(x * 1231, y * 1237) % 5 === 0) {
            ctx.fillStyle = `rgba(30,50,20,0.08)`;
            ctx.beginPath(); ctx.ellipse(sx + TILE * 0.5, sy + TILE * 0.6, 6, 8, 0.2, 0, PI2); ctx.fill();
          }
        }
        if (th === 'crystal') {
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
          if (hash(x * 1301, y * 1303) % 4 === 0) {
            const runeAlpha = 0.08 + Math.sin(G.time * 1.2 + x * 5 + y * 3) * 0.06;
            ctx.strokeStyle = `rgba(140,80,200,${runeAlpha})`;
            ctx.lineWidth = 0.8;
            const runeX = sx + 8 + (hash(x * 1307, y * 1319) % 16);
            const runeY = sy + 5 + (hash(x * 1321, y * 1327) % 20);
            ctx.beginPath();
            ctx.moveTo(runeX, runeY); ctx.lineTo(runeX + 4, runeY + 6);
            ctx.lineTo(runeX - 2, runeY + 4); ctx.lineTo(runeX + 6, runeY + 4);
            ctx.lineTo(runeX + 2, runeY + 8);
            ctx.stroke();
            const rg = ctx.createRadialGradient(runeX + 2, runeY + 4, 0, runeX + 2, runeY + 4, 8);
            rg.addColorStop(0, `rgba(140,80,200,${runeAlpha * 0.5})`);
            rg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = rg; ctx.fillRect(runeX - 6, runeY - 4, 16, 16);
          }
        }
        if (th === 'underwater') {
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
          ctx.fillStyle = 'rgba(30,80,120,0.12)';
          ctx.fillRect(sx, sy + TILE * 0.25, TILE, TILE * 0.4);
        }

        // Torch sconces
        if ((x + y * 3) % 6 === 0 && showFront) {
          const torchX = sx + TILE / 2;
          const torchY = sy + TILE * 0.3;
          ctx.fillStyle = 'rgba(90,70,40,0.6)';
          ctx.fillRect(torchX - 1.5, torchY, 3, 6);
          ctx.fillRect(torchX - 3, torchY + 5, 6, 2);
          const flameH = 5 + Math.sin(G.time * 8 + x * 3) * 1.5;
          const flameW = 2 + Math.sin(G.time * 6 + y * 2) * 0.5;
          const flameGrad = ctx.createRadialGradient(torchX, torchY - flameH * 0.3, 0, torchX, torchY - flameH * 0.3, flameH);
          flameGrad.addColorStop(0, 'rgba(255,220,80,0.6)');
          flameGrad.addColorStop(0.3, 'rgba(255,160,40,0.4)');
          flameGrad.addColorStop(0.6, 'rgba(255,100,20,0.2)');
          flameGrad.addColorStop(1, 'rgba(255,60,10,0)');
          ctx.fillStyle = flameGrad;
          ctx.fillRect(torchX - flameH, torchY - flameH * 1.5, flameH * 2, flameH * 2);
          ctx.fillStyle = `rgba(255,240,180,${0.5 + Math.sin(G.time * 12) * 0.2})`;
          ctx.beginPath();
          ctx.moveTo(torchX, torchY - flameH);
          ctx.quadraticCurveTo(torchX + flameW, torchY - flameH * 0.3, torchX, torchY);
          ctx.quadraticCurveTo(torchX - flameW, torchY - flameH * 0.3, torchX, torchY - flameH);
          ctx.fill();
          // Smoke wisps
          for (let sw = 0; sw < 2; sw++) {
            const swPhase = G.time * 2 + sw * 1.5 + x;
            const swY2 = torchY - flameH - 3 - ((swPhase * 8) % 15);
            const swAlpha = 0.08 * (1 - ((swPhase * 8) % 15) / 15);
            if (swAlpha > 0.01) {
              ctx.fillStyle = `rgba(100,80,60,${swAlpha})`;
              ctx.beginPath(); ctx.arc(torchX + Math.sin(swPhase * 1.5) * 3, swY2, 1.5 + ((swPhase * 8) % 15) * 0.1, 0, PI2); ctx.fill();
            }
          }
          const lightR2 = ctx.createRadialGradient(torchX, torchY, 2, torchX, torchY, TILE * 1.2);
          lightR2.addColorStop(0, 'rgba(255,180,80,0.08)');
          lightR2.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = lightR2;
          ctx.fillRect(sx - TILE * 0.3, sy - TILE * 0.3, TILE * 1.6, TILE * 1.6);
        }
      }

      // ===== RIGHT-SIDE FACE =====
      if (showRight) {
        const rightW = Math.floor(WALL_HEIGHT * 0.38);
        const rTopY = showFront ? sy - WALL_HEIGHT : sy;
        const rH = showFront ? TILE + WALL_HEIGHT : TILE;
        const rightGrad = ctx.createLinearGradient(sx + TILE, sy, sx + TILE + rightW, sy);
        rightGrad.addColorStop(0, `rgb(${clamp(wr - 30, 0, 255)},${clamp(wg - 30, 0, 255)},${clamp(wb - 30, 0, 255)})`);
        rightGrad.addColorStop(1, `rgb(${clamp(wr - 65, 0, 255)},${clamp(wg - 65, 0, 255)},${clamp(wb - 65, 0, 255)})`);
        ctx.fillStyle = rightGrad;
        ctx.fillRect(sx + TILE, rTopY, rightW, rH);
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
        leftGrad.addColorStop(0, `rgb(${clamp(wr - 20, 0, 255)},${clamp(wg - 20, 0, 255)},${clamp(wb - 20, 0, 255)})`);
        leftGrad.addColorStop(1, `rgb(${clamp(wr - 50, 0, 255)},${clamp(wg - 50, 0, 255)},${clamp(wb - 50, 0, 255)})`);
        ctx.fillStyle = leftGrad;
        ctx.fillRect(sx - leftW, lTopY, leftW, lH);
      }

      // ===== CORNER BEVEL HIGHLIGHTS =====
      if (showFront) {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.moveTo(sx, sy - WALL_HEIGHT);
        ctx.lineTo(sx + 6, sy - WALL_HEIGHT + 3);
        ctx.lineTo(sx, sy - WALL_HEIGHT + 6);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(sx + TILE, sy - WALL_HEIGHT);
        ctx.lineTo(sx + TILE - 6, sy - WALL_HEIGHT + 3);
        ctx.lineTo(sx + TILE, sy - WALL_HEIGHT + 6);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(sx, sy + TILE - 2, TILE, 2);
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

      // Top face theme-specific vegetation
      if (th === 'forest' || th === 'treetop' || th === 'hill') {
        const canopySway = Math.sin(G.time * 0.8 + x * 2 + y) * 2;
        for (let cl = 0; cl < 3; cl++) {
          const clOff = (cl - 1) * 5;
          const clR = (12 + (hash(x * 3, y * 7) % 8)) * (1 - cl * 0.2);
          const clG = clamp(tg2 + 25 + cl * 8, 0, 255);
          ctx.fillStyle = `rgba(${clamp(tr2 - 10 + cl * 5, 0, 255)},${clG},${clamp(tb2 - 5 + cl * 3, 0, 255)},${0.5 - cl * 0.12})`;
          ctx.beginPath(); ctx.ellipse(sx + TILE / 2 + clOff + canopySway * (1 + cl * 0.3), topY + topH * (0.2 + cl * 0.15), clR * (0.9 - cl * 0.15), clR * (0.6 - cl * 0.08), cl * 0.3, 0, PI2); ctx.fill();
        }
        for (let lf = 0; lf < 4; lf++) {
          const lfX = sx + (hash(x * 1427 + lf * 3, y * 1429) % TILE);
          const lfY = topY + (hash(x * 1433 + lf * 7, y * 1439) % Math.max(1, topH));
          const lfSway = Math.sin(G.time * 1.5 + lf * 2 + x) * 1;
          ctx.fillStyle = `rgba(${clamp(tr2 + 5, 0, 255)},${clamp(tg2 + 35 + (hash(x + lf, y) % 10), 0, 255)},${clamp(tb2, 0, 255)},0.3)`;
          ctx.beginPath(); ctx.ellipse(lfX + lfSway, lfY, 2, 1, (hash(x + lf, y + lf) % 100) * 0.03, 0, PI2); ctx.fill();
        }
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
        ctx.fillStyle = `rgba(80,200,255,${shimmer})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE / 2, topY + 1);
        ctx.lineTo(sx + TILE - 3, topY + topH * 0.55);
        ctx.lineTo(sx + TILE / 2 + 2, topY + topH * 0.75);
        ctx.lineTo(sx + 3, topY + topH * 0.55);
        ctx.closePath(); ctx.fill();
        const shim2 = Math.sin(G.time * 3 + x * 7 + y) * 0.12 + 0.09;
        ctx.fillStyle = `rgba(120,180,255,${shim2})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE * 0.25, topY + topH * 0.15);
        ctx.lineTo(sx + TILE * 0.45, topY + topH * 0.6);
        ctx.lineTo(sx + TILE * 0.1, topY + topH * 0.5);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = `rgba(200,240,255,${shimmer * 0.4})`;
        ctx.beginPath();
        ctx.moveTo(sx + TILE / 2 - 2, topY + 3);
        ctx.lineTo(sx + TILE / 2 + 2, topY + topH * 0.3);
        ctx.lineTo(sx + TILE / 2 - 4, topY + topH * 0.25);
        ctx.closePath(); ctx.fill();
      }
      if (th === 'mushroom') {
        const capR = 9 + (hash(x, y) % 6);
        ctx.fillStyle = `rgba(0,0,0,0.1)`;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2 + 1, topY + topH * 0.35, capR, capR * 0.5, 0, 0, PI2); ctx.fill();
        const capGrad = ctx.createRadialGradient(sx + TILE / 2 - 2, topY + topH * 0.25, 2, sx + TILE / 2, topY + topH * 0.3, capR);
        capGrad.addColorStop(0, 'rgba(180,70,130,0.5)');
        capGrad.addColorStop(1, 'rgba(120,40,90,0.35)');
        ctx.fillStyle = capGrad;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2, topY + topH * 0.3, capR, capR * 0.5, 0, 0, PI2); ctx.fill();
        for (let d = 0; d < 4; d++) {
          const dx = (hash(x * 5 + d, y * 7) % 10) - 5;
          const dy = (hash(x * 7 + d, y * 5) % 5) - 2;
          ctx.fillStyle = 'rgba(220,120,180,0.25)';
          ctx.beginPath(); ctx.arc(sx + TILE / 2 + dx, topY + topH * 0.3 + dy, 1.5 + (hash(x + d, y + d) % 2) * 0.5, 0, PI2); ctx.fill();
        }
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
        if (hash(x * 1483, y * 1487) % 10 === 0) {
          const eyeAlpha = 0.15 + Math.sin(G.time * 2 + x * 7) * 0.1;
          ctx.fillStyle = `rgba(200,50,50,${eyeAlpha})`;
          ctx.beginPath(); ctx.ellipse(sx + TILE / 2, topY + topH * 0.4, 2, 1, 0, 0, PI2); ctx.fill();
        }
      }

      // Arrow slit / window on front face (rare)
      if (showFront && hash(x * 2341, y * 2347) % 12 === 0) {
        const asX = sx + TILE * 0.4 + (hash(x * 2351, y * 2357) % (TILE * 2)) * 0.1;
        const asY = sy + TILE * 0.2 + (hash(x * 2371, y * 2377) % (TILE * 3)) * 0.1;
        ctx.fillStyle = 'rgba(10,8,20,0.6)';
        ctx.beginPath(); ctx.moveTo(asX, asY - 4);
        ctx.lineTo(asX + 1.5, asY); ctx.lineTo(asX + 1.5, asY + 4);
        ctx.lineTo(asX - 1.5, asY + 4); ctx.lineTo(asX - 1.5, asY);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgb(${clamp(wr + 20, 0, 255)},${clamp(wg + 15, 0, 255)},${clamp(wb + 10, 0, 255)})`;
        ctx.lineWidth = 0.6;
        ctx.stroke();
        const asGlow = Math.sin(G.time + hashf(x, y) * 0.1) * 0.5 + 0.5;
        if (asGlow > 0.3) {
          ctx.fillStyle = `rgba(255,180,80,${asGlow * 0.08})`;
          ctx.beginPath(); ctx.arc(asX, asY, 3, 0, PI2); ctx.fill();
        }
      }

      // Gargoyle / grotesque on wall corner (very rare)
      if (showFront && hash(x * 2381, y * 2383) % 40 === 0 && (th === 'shadow' || th === 'crystal' || th === 'greattree')) {
        const gargX = sx + (hash(x * 2389, y * 2393) % 2 === 0 ? 4 : TILE - 4);
        const gargY = sy + 3;
        ctx.fillStyle = `rgba(${clamp(wr - 15, 0, 255)},${clamp(wg - 15, 0, 255)},${clamp(wb - 10, 0, 255)},0.7)`;
        ctx.beginPath();
        ctx.moveTo(gargX, gargY); ctx.lineTo(gargX + 3, gargY + 2);
        ctx.lineTo(gargX + 4, gargY + 6); ctx.lineTo(gargX + 2, gargY + 8);
        ctx.lineTo(gargX - 2, gargY + 8); ctx.lineTo(gargX - 4, gargY + 6);
        ctx.lineTo(gargX - 3, gargY + 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = `rgba(${clamp(wr + 10, 0, 255)},${clamp(wg + 10, 0, 255)},${clamp(wb + 10, 0, 255)},0.5)`;
        ctx.beginPath(); ctx.arc(gargX, gargY + 3, 2, 0, PI2); ctx.fill();
        const gEyeGlow = th === 'shadow' ? [200, 50, 50] : [100, 180, 255];
        const gEyeA = 0.3 + Math.sin(G.time * 2 + hashf(x, y)) * 0.15;
        ctx.fillStyle = `rgba(${gEyeGlow[0]},${gEyeGlow[1]},${gEyeGlow[2]},${gEyeA})`;
        ctx.beginPath(); ctx.arc(gargX - 1, gargY + 2.5, 0.5, 0, PI2); ctx.fill();
        ctx.beginPath(); ctx.arc(gargX + 1, gargY + 2.5, 0.5, 0, PI2); ctx.fill();
      }

      // Wall-mounted torch (semi-rare, animated)
      if (showFront && hash(x * 2399, y * 2411) % 10 === 0) {
        const torchSide = hash(x * 2417, y * 2423) % 2 === 0 ? 0.2 : 0.8;
        const torchX = sx + TILE * torchSide;
        const torchY = sy + TILE * 0.3;
        ctx.fillStyle = `rgba(60,40,20,0.6)`;
        ctx.beginPath();
        ctx.moveTo(torchX - 1, torchY + 6); ctx.lineTo(torchX, torchY);
        ctx.lineTo(torchX + 1, torchY + 6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(80,50,25,0.5)`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(torchX, torchY + 6);
        ctx.quadraticCurveTo(torchX + (torchSide < 0.5 ? -3 : 3), torchY + 4, torchX + (torchSide < 0.5 ? -4 : 4), torchY + 2);
        ctx.stroke();
        const fFlicker = Math.sin(G.time * 15 + hashf(x, y) * 10) * 0.3 + Math.sin(G.time * 7 + x) * 0.2;
        const flameR = 2.5 + fFlicker;
        const flameGrad = ctx.createRadialGradient(torchX, torchY - 1, 0, torchX, torchY, flameR * 2);
        flameGrad.addColorStop(0, `rgba(255,230,140,${0.6 + fFlicker * 0.1})`);
        flameGrad.addColorStop(0.3, `rgba(255,160,40,${0.4 + fFlicker * 0.08})`);
        flameGrad.addColorStop(0.7, `rgba(200,80,20,${0.2 + fFlicker * 0.05})`);
        flameGrad.addColorStop(1, 'rgba(100,30,10,0)');
        ctx.fillStyle = flameGrad;
        ctx.beginPath();
        ctx.moveTo(torchX - flameR * 0.6, torchY);
        ctx.quadraticCurveTo(torchX - flameR, torchY - flameR, torchX + fFlicker, torchY - flameR * 2);
        ctx.quadraticCurveTo(torchX + flameR, torchY - flameR, torchX + flameR * 0.6, torchY);
        ctx.closePath(); ctx.fill();
        const torchGlow = ctx.createRadialGradient(torchX, torchY, 0, torchX, torchY, 12);
        torchGlow.addColorStop(0, `rgba(255,180,60,${0.06 + fFlicker * 0.02})`);
        torchGlow.addColorStop(1, 'rgba(255,120,30,0)');
        ctx.fillStyle = torchGlow;
        ctx.fillRect(torchX - 12, torchY - 12, 24, 24);
      }

      // Crumbling mortar dust falling from old walls (animated)
      if (showFront && hash(x * 2437, y * 2441) % 15 === 0) {
        const dustCount = 2 + hash(x * 2447, y * 2459) % 3;
        for (let dz = 0; dz < dustCount; dz++) {
          const dzX = sx + (hash(x * 2461 + dz * 7, y * 2467) % (TILE - 2)) + 1;
          const dzPhase = G.time * 2 + dz * 1.5 + hashf(x + dz, y) * 0.01;
          const dzY = sy + ((dzPhase * 10) % (TILE + 8)) - 4;
          const dzDrift = Math.sin(dzPhase * 3 + dz) * 1;
          if (dzY > sy && dzY < sy + TILE) {
            ctx.fillStyle = `rgba(${clamp(wr + 20, 0, 255)},${clamp(wg + 18, 0, 255)},${clamp(wb + 15, 0, 255)},${0.15 - (dzY - sy) / TILE * 0.1})`;
            ctx.beginPath(); ctx.arc(dzX + dzDrift, dzY, 0.4, 0, PI2); ctx.fill();
          }
        }
      }

      // Banner / tapestry on wall face (very rare, forest/greattree/hill themes)
      if (showFront && hash(x * 2473, y * 2477) % 35 === 0 && (th === 'forest' || th === 'greattree' || th === 'hill')) {
        const banX = sx + TILE / 2;
        const banY = sy + 2;
        const banW = 8 + hash(x * 2503, y * 2521) % 4;
        const banH = TILE - 6;
        const banSway = Math.sin(G.time * 0.4 + hashf(x, y)) * 1;
        const banCols = [[120, 30, 30], [30, 70, 120], [30, 100, 40], [100, 70, 30]];
        const bc = banCols[hash(x * 2531, y * 2539) % banCols.length];
        ctx.fillStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},0.5)`;
        ctx.beginPath();
        ctx.moveTo(banX - banW / 2, banY);
        ctx.lineTo(banX + banW / 2, banY);
        ctx.quadraticCurveTo(banX + banW / 2 + banSway * 0.3, banY + banH * 0.5, banX + banW / 2 + banSway, banY + banH);
        ctx.lineTo(banX + banSway, banY + banH + 3);
        ctx.lineTo(banX - banW / 2 + banSway, banY + banH);
        ctx.quadraticCurveTo(banX - banW / 2 + banSway * 0.3, banY + banH * 0.5, banX - banW / 2, banY);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = `rgba(255,200,80,0.25)`;
        ctx.beginPath(); ctx.ellipse(banX + banSway * 0.5, banY + banH * 0.4, 2, 2, 0, 0, PI2); ctx.fill();
        ctx.fillStyle = `rgba(${bc[0] + 30},${bc[1] + 20},${bc[2] + 10},0.3)`;
        ctx.beginPath();
        ctx.moveTo(banX - banW / 2 + 1, banY);
        ctx.lineTo(banX - banW / 2 + 1 + banSway * 0.1, banY + banH);
        ctx.lineTo(banX - banW / 2 + 2.5 + banSway * 0.1, banY + banH);
        ctx.lineTo(banX - banW / 2 + 2.5, banY);
        ctx.closePath(); ctx.fill();
      }

      // Weathering stains / water marks running down wall
      if (showFront && hash(x * 2543, y * 2549) % 6 === 0) {
        const stainX = sx + (hash(x * 2551, y * 2557) % (TILE - 4)) + 2;
        const stainLen = 6 + hash(x * 2579, y * 2591) % 8;
        ctx.strokeStyle = `rgba(0,0,0,0.04)`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(stainX, sy);
        ctx.bezierCurveTo(stainX + 1, sy + stainLen * 0.3, stainX - 1, sy + stainLen * 0.6, stainX, sy + stainLen);
        ctx.stroke();
        ctx.strokeStyle = `rgba(40,60,30,0.03)`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(stainX - 0.5, sy);
        ctx.bezierCurveTo(stainX + 0.5, sy + stainLen * 0.3, stainX - 1.5, sy + stainLen * 0.6, stainX - 0.5, sy + stainLen);
        ctx.stroke();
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

  // Puzzle switches
  if (G.area.puzzleSwitches) {
    for (const sw of G.area.puzzleSwitches) {
      const sx = sw.x * TILE - G.camera.x + TILE / 2;
      const sy = sw.y * TILE - G.camera.y + TILE / 2;

      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(sx + 1, sy + 10, 14, 5, 0, 0, PI2); ctx.fill();

      const tiers = [[14, 4, '#3a3a3a'], [11, 5, '#4a4a4a'], [8, 4, '#555555']];
      let tierY = sy + 6;
      for (const [tw, th2, col] of tiers) {
        const [cR,cG,cB] = hexRGB(col);
        const tg3 = ctx.createLinearGradient(sx - tw, tierY, sx + tw, tierY);
        tg3.addColorStop(0, col); tg3.addColorStop(0.5, `rgb(${cR+20},${cG+20},${cB+20})`); tg3.addColorStop(1, col);
        ctx.fillStyle = tg3;
        ctx.fillRect(sx - tw, tierY - th2, tw * 2, th2);
        ctx.fillStyle = `rgb(${cR+15},${cG+15},${cB+15})`;
        ctx.fillRect(sx - tw, tierY - th2, tw * 2, 2);
        tierY -= th2;
      }

      ctx.strokeStyle = 'rgba(100,100,100,0.3)';
      ctx.lineWidth = 0.5;
      for (let r = 0; r < 3; r++) {
        const ry2 = sy + 2 - r * 4;
        ctx.beginPath(); ctx.moveTo(sx - 6, ry2); ctx.lineTo(sx - 3, ry2 - 2); ctx.lineTo(sx + 3, ry2 - 2); ctx.lineTo(sx + 6, ry2); ctx.stroke();
      }

      const col = sw.active ? [80, 255, 80] : [180, 60, 60];
      const pulse = sw.active ? Math.sin(G.time * 3) * 0.2 + 0.8 : 1;

      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath(); ctx.arc(sx + 1, tierY + 1, 7, 0, PI2); ctx.fill();

      const gemGrad = ctx.createRadialGradient(sx - 2, tierY - 3, 1, sx, tierY, 7);
      gemGrad.addColorStop(0, `rgba(${Math.min(255, col[0] + 60)},${Math.min(255, col[1] + 60)},${Math.min(255, col[2] + 60)},0.9)`);
      gemGrad.addColorStop(0.5, `rgb(${col[0]},${col[1]},${col[2]})`);
      gemGrad.addColorStop(1, `rgb(${Math.max(0, col[0] - 40)},${Math.max(0, col[1] - 40)},${Math.max(0, col[2] - 40)})`);
      ctx.fillStyle = gemGrad;
      ctx.beginPath(); ctx.arc(sx, tierY - 2, 6 * pulse, 0, PI2); ctx.fill();

      const glowAlpha = sw.active ? 0.5 + Math.sin(G.time * 3) * 0.2 : 0.1;
      const gg = ctx.createRadialGradient(sx, tierY - 2, 2, sx, tierY - 2, 22);
      gg.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${glowAlpha})`);
      gg.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${glowAlpha * 0.3})`);
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg; ctx.fillRect(sx - 22, tierY - 24, 44, 44);

      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(sx - 2, tierY - 4, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(sx + 1, tierY - 1, 1, 0, PI2); ctx.fill();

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

  // Orb pedestal
  if (G.area.orbPedestal) {
    const orb = G.area.orbPedestal;
    const ox = orb.x * TILE - G.camera.x + TILE / 2;
    const oy = orb.y * TILE - G.camera.y + TILE / 2;

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(ox + 2, oy + 12, 18, 7, 0, 0, PI2); ctx.fill();

    const altarTiers = [[18, 5, '#333333'], [15, 5, '#3e3e3e'], [12, 5, '#4a4a4a'], [9, 4, '#555555']];
    let altY = oy + 8;
    for (const [aw, ah, ac] of altarTiers) {
      const [aR,aG,aB] = hexRGB(ac);
      const atg = ctx.createLinearGradient(ox - aw, altY, ox + aw, altY);
      atg.addColorStop(0, ac); atg.addColorStop(0.5, `rgb(${aR+25},${aG+25},${aB+25})`); atg.addColorStop(1, ac);
      ctx.fillStyle = atg;
      ctx.fillRect(ox - aw, altY - ah, aw * 2, ah);
      ctx.fillStyle = `rgba(255,255,255,0.08)`;
      ctx.fillRect(ox - aw, altY - ah, aw * 2, 1);
      altY -= ah;
    }

    const runeAlpha = 0.15 + Math.sin(G.time * 1.5) * 0.08;
    ctx.strokeStyle = `rgba(200,180,100,${runeAlpha})`;
    ctx.lineWidth = 0.6;
    for (let r = 0; r < 3; r++) {
      const rx = ox - 10 + r * 10;
      const ry = oy + 2;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + 2, ry - 3); ctx.lineTo(rx + 4, ry); ctx.lineTo(rx + 2, ry + 2); ctx.closePath(); ctx.stroke();
    }

    if (!G.orbs.includes(orb.villageId)) {
      for (let sp = 0; sp < 6; sp++) {
        const spAngle = G.time * 1.5 + sp * 1.047;
        const spR = 18 + Math.sin(G.time * 2 + sp) * 4;
        const spX = ox + Math.cos(spAngle) * spR;
        const spY = altY - 8 + Math.sin(spAngle) * spR * 0.3;
        const spAlpha = 0.3 + Math.sin(G.time * 4 + sp * 3) * 0.2;
        ctx.fillStyle = `${orb.color}${Math.floor(spAlpha * 255).toString(16).padStart(2, '0')}`;
        ctx.beginPath(); ctx.arc(spX, spY, 1.5, 0, PI2); ctx.fill();
      }

      const pulse = Math.sin(G.time * 2) * 0.15 + 0.85;
      const g2 = ctx.createRadialGradient(ox, altY - 10, 3, ox, altY - 10, 40);
      g2.addColorStop(0, `${orb.color}55`);
      g2.addColorStop(0.4, `${orb.color}22`);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2; ctx.fillRect(ox - 40, altY - 50, 80, 80);
      const orbGrad = ctx.createRadialGradient(ox - 3, altY - 13, 1, ox, altY - 10, 11);
      orbGrad.addColorStop(0, '#fff');
      orbGrad.addColorStop(0.3, orb.color);
      orbGrad.addColorStop(1, `${orb.color}88`);
      ctx.fillStyle = orbGrad;
      ctx.beginPath(); ctx.arc(ox, altY - 10, 10 * pulse, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(ox, altY - 10, 12 * pulse, 0, PI2);
      ctx.strokeStyle = `${orb.color}88`; ctx.lineWidth = 2; ctx.stroke();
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
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(sx, sy, 10, 0, PI2); ctx.fill();
      ctx.fillStyle = '#2a2a2a';
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, PI2); ctx.fill();
      ctx.fillStyle = G.orbsPlaced ? orbColors[i] : '#151515';
      ctx.beginPath(); ctx.arc(sx, sy, 7, 0, PI2); ctx.fill();
      if (G.orbsPlaced) {
        const og = ctx.createRadialGradient(sx, sy, 1, sx, sy, 16);
        og.addColorStop(0, `${orbColors[i]}66`);
        og.addColorStop(0.5, `${orbColors[i]}22`);
        og.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = og; ctx.fillRect(sx - 16, sy - 16, 32, 32);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(sx - 2, sy - 2, 2, 0, PI2); ctx.fill();
      }
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, PI2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(sx, sy, 9, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    }
  }

  // Boss door
  if (G.area.bossDoor && !G.area.bossDoor.open) {
    const dx = G.area.bossDoor.x * TILE - G.camera.x;
    const dy = G.area.bossDoor.y * TILE - G.camera.y;

    for (let side = -1; side <= 1; side += 2) {
      const bx = dx + (side === -1 ? -8 : TILE + 4);
      const by = dy + TILE * 0.6;
      ctx.fillStyle = '#4a3a2a';
      ctx.beginPath(); ctx.moveTo(bx - 4, by); ctx.lineTo(bx - 3, by + 5); ctx.lineTo(bx + 3, by + 5); ctx.lineTo(bx + 4, by); ctx.closePath(); ctx.fill();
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

    const dg = ctx.createLinearGradient(dx, dy, dx + TILE, dy + TILE);
    dg.addColorStop(0, '#3a1818'); dg.addColorStop(0.3, '#5a2828');
    dg.addColorStop(0.7, '#5a2828'); dg.addColorStop(1, '#3a1818');
    ctx.fillStyle = dg; ctx.fillRect(dx, dy, TILE, TILE);

    ctx.fillStyle = 'rgba(60,50,40,0.5)';
    ctx.fillRect(dx, dy + 4, TILE, 3);
    ctx.fillRect(dx, dy + TILE - 7, TILE, 3);

    ctx.fillStyle = '#aa7733';
    const rivetPos = [[5, 5], [TILE - 5, 5], [5, TILE - 5], [TILE - 5, TILE - 5], [TILE / 2, 5], [TILE / 2, TILE - 5], [5, TILE / 2], [TILE - 5, TILE / 2]];
    for (const [rx, ry] of rivetPos) {
      ctx.beginPath(); ctx.arc(dx + rx, dy + ry, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,200,100,0.3)';
      ctx.beginPath(); ctx.arc(dx + rx - 0.5, dy + ry - 0.5, 0.8, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa7733';
    }

    const skX = dx + TILE / 2, skY = dy + TILE / 2 - 2;
    ctx.fillStyle = 'rgba(200,180,150,0.4)';
    ctx.beginPath(); ctx.ellipse(skX, skY, 5, 6, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(skX - 2, skY - 1, 1.5, 2, 0, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(skX + 2, skY - 1, 1.5, 2, 0, 0, PI2); ctx.fill();
    const eyeGlow = 0.15 + Math.sin(G.time * 2) * 0.1;
    ctx.fillStyle = `rgba(255,40,40,${eyeGlow})`;
    ctx.beginPath(); ctx.arc(skX - 2, skY - 1, 1, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(skX + 2, skY - 1, 1, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.moveTo(skX, skY + 1); ctx.lineTo(skX - 1, skY + 2.5); ctx.lineTo(skX + 1, skY + 2.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(200,180,150,0.3)';
    for (let t2 = -2; t2 <= 2; t2++) {
      ctx.fillRect(skX + t2 * 1.3 - 0.4, skY + 3, 0.8, 1.5);
    }

    const chainAlpha = 0.2 + Math.sin(G.time * 2.5) * 0.1;
    ctx.strokeStyle = `rgba(200,40,40,${chainAlpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(dx + 2, dy + TILE / 2); ctx.lineTo(dx + TILE - 2, dy + TILE / 2); ctx.stroke();
    for (let cl = 0; cl < 5; cl++) {
      const clx = dx + 4 + cl * 6;
      ctx.strokeStyle = `rgba(180,30,30,${chainAlpha * 0.7})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(clx, dy + TILE / 2, 2, 3, 0, 0, PI2); ctx.stroke();
    }

    ctx.fillStyle = '#ddaa33';
    ctx.fillRect(dx + TILE / 2 - 5, dy + TILE - 13, 10, 8);
    ctx.fillStyle = '#bb8822';
    ctx.fillRect(dx + TILE / 2 - 2, dy + TILE - 17, 4, 5);
    ctx.strokeStyle = '#bb8822'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(dx + TILE / 2, dy + TILE - 17, 3, Math.PI, 0); ctx.stroke();
    const lockGlow = ctx.createRadialGradient(dx + TILE / 2, dy + TILE - 10, 1, dx + TILE / 2, dy + TILE - 10, 10);
    lockGlow.addColorStop(0, `rgba(255,180,50,${0.1 + Math.sin(G.time * 3) * 0.05})`);
    lockGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lockGlow;
    ctx.fillRect(dx + TILE / 2 - 10, dy + TILE - 20, 20, 20);
  }
}


function renderAmbient() {
  if (!G.area) return;
  const th = G.area.theme;
  const t = THEMES[th] || THEMES.forest;
  const w = canvas.width, h = canvas.height;
  const camX = G.camera.x, camY = G.camera.y;
  const aw = G.area.w * TILE, ah = G.area.h * TILE;
  const time = G.time;

  // --- Ground light pools ---
  for (const lp of _groundLightPools) {
    const sx = lp.x * w, sy = lp.y * h;
    const r = lp.size + Math.sin(time * lp.flicker + lp.phase) * 5;
    const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    if (lp.warm) {
      grad.addColorStop(0, `rgba(255,230,180,${lp.intensity})`);
      grad.addColorStop(0.4, `rgba(255,210,140,${lp.intensity * 0.6})`);
      grad.addColorStop(1, 'rgba(255,200,100,0)');
    } else {
      grad.addColorStop(0, `rgba(180,200,255,${lp.intensity})`);
      grad.addColorStop(0.4, `rgba(160,190,240,${lp.intensity * 0.6})`);
      grad.addColorStop(1, 'rgba(140,180,220,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  }

  // --- Light shafts (god ray preparation in ambient layer) ---
  for (const ls of _lightShafts) {
    if (th === 'shadow' || th === 'underwater') continue;
    const shaftAlpha = ls.alpha * (0.7 + Math.sin(time * ls.speed + ls.phase) * 0.3);
    const sx = ls.x * w;
    ctx.save();
    ctx.translate(sx, 0);
    ctx.rotate(ls.angle);
    ctx.globalAlpha = shaftAlpha;
    const shaftGrad = ctx.createLinearGradient(0, 0, 0, h);
    shaftGrad.addColorStop(0, 'rgba(255,245,220,0.8)');
    shaftGrad.addColorStop(0.3, 'rgba(255,240,200,0.3)');
    shaftGrad.addColorStop(1, 'rgba(255,230,180,0)');
    ctx.fillStyle = shaftGrad;
    ctx.fillRect(-ls.width / 2, -20, ls.width, h + 40);
    for (let d = 0; d < ls.dustCount; d++) {
      const dy = ((time * 15 + d * 123.456) % (h + 40)) - 20;
      const dx = Math.sin(time * 0.5 + d * 2.7) * ls.width * 0.3;
      ctx.globalAlpha = shaftAlpha * 0.6;
      ctx.fillStyle = 'rgba(255,255,220,0.8)';
      ctx.beginPath();
      ctx.arc(dx, dy, 1 + Math.sin(time + d) * 0.5, 0, PI2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // --- Fog patches (3 layers with parallax) ---
  for (let layer = 0; layer < 3; layer++) {
    for (const fp of _fogPatches) {
      if (fp.layer !== layer) continue;
      const parallax = 1 - layer * 0.15;
      const fx = fp.x * w * parallax + Math.sin(time * 0.1 + fp.phase) * 10;
      const fy = fp.y * h * parallax + Math.cos(time * 0.08 + fp.phase) * 6;
      const r = fp.size * fp.density + Math.sin(time * fp.waveFreq + fp.phase) * 15;
      const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
      const fogR = _ambientLightColor[0] + fp.colorShift;
      const fogG = _ambientLightColor[1] + fp.colorShift * 0.7;
      const fogB = _ambientLightColor[2] + fp.colorShift * 0.5;
      const a = fp.alpha * _fogDensity;
      grad.addColorStop(0, `rgba(${fogR},${fogG},${fogB},${a})`);
      grad.addColorStop(0.3, `rgba(${fogR},${fogG},${fogB},${a * 0.7})`);
      grad.addColorStop(0.6, `rgba(${fogR},${fogG},${fogB},${a * 0.3})`);
      grad.addColorStop(1, `rgba(${fogR},${fogG},${fogB},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(fx - r, fy - r, r * 2, r * 2);
    }
  }

  // --- Rain splashes ---
  for (const sp of _rainSplashes) {
    const sx = sp.x * w, sy = sp.y * h;
    const progress = 1 - sp.life;
    ctx.strokeStyle = `rgba(200,210,230,${sp.life * 0.5})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(sx, sy, sp.size * (1 + progress * 3), 0, PI2);
    ctx.stroke();
    for (let d = 0; d < 4; d++) {
      const a = d * PI2 / 4 + progress * 2;
      const dr = sp.size * progress * 2;
      const dropY = sy - progress * 4 * sp.size + (progress * progress) * 6 * sp.size;
      ctx.fillStyle = `rgba(190,210,240,${sp.life * 0.6})`;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * dr, dropY + Math.sin(a) * dr * 0.5, 0.8, 0, PI2);
      ctx.fill();
    }
  }

  // --- Weather overlay (rain streaks across full screen) ---
  if (_weatherRain) {
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = 'rgba(180,200,220,0.6)';
    ctx.lineWidth = 0.5;
    const rainCount = 120;
    for (let i = 0; i < rainCount; i++) {
      const rx = ((hashf(i, 0) * 1000 + time * 80 + i * 37) % (w + 100)) - 50;
      const ry = ((hashf(0, i) * 1000 + time * 300 + i * 73) % (h + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + 3 + _windStrength, ry + 12);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // --- Render all 800 particles by type ---
  for (const p of ambientParts) {
    if (p.opacity <= 0) continue;
    const sx = p.x * w;
    const sy = p.y * h;
    const s = p.size * p.scale;

    // ===== FIREFLY =====
    if (p.type === 'firefly') {
      const brightness = 0.5 + Math.sin(time * 3 + p.phase) * 0.5;
      const glow = s * 4 * brightness;
      ctx.globalCompositeOperation = 'lighter';
      const g3 = ctx.createRadialGradient(sx, sy, 0, sx, sy, glow * 1.5);
      g3.addColorStop(0, `rgba(200,255,120,${0.03 * brightness})`);
      g3.addColorStop(1, 'rgba(180,230,80,0)');
      ctx.fillStyle = g3;
      ctx.fillRect(sx - glow * 1.5, sy - glow * 1.5, glow * 3, glow * 3);
      const g2 = ctx.createRadialGradient(sx, sy, 0, sx, sy, glow);
      g2.addColorStop(0, `rgba(220,255,140,${0.12 * brightness})`);
      g2.addColorStop(0.5, `rgba(200,240,100,${0.05 * brightness})`);
      g2.addColorStop(1, 'rgba(180,220,80,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(sx - glow, sy - glow, glow * 2, glow * 2);
      const g1 = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 1.5);
      g1.addColorStop(0, `rgba(255,255,200,${0.5 * brightness})`);
      g1.addColorStop(0.4, `rgba(240,255,160,${0.3 * brightness})`);
      g1.addColorStop(1, 'rgba(200,240,100,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(sx - s * 1.5, sy - s * 1.5, s * 3, s * 3);
      ctx.fillStyle = `rgba(255,255,230,${0.8 * brightness})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.4, 0, PI2);
      ctx.fill();
      // 5-position trail
      const tAlpha = brightness * 0.3;
      for (let ti = 0; ti < 4; ti++) {
        const tx = [p.trailX, p.trail2X, p.trail3X, p.trail4X][ti] * w;
        const ty = [p.trailY, p.trail2Y, p.trail3Y, p.trail4Y][ti] * h;
        const ta = tAlpha * (1 - ti * 0.25);
        ctx.fillStyle = `rgba(200,255,120,${ta})`;
        ctx.beginPath();
        ctx.arc(tx, ty, s * 0.3 * (1 - ti * 0.15), 0, PI2);
        ctx.fill();
      }
      // Ground light pool
      if (sy < h * 0.95) {
        const poolR = glow * 0.8;
        const pg = ctx.createRadialGradient(sx, h * 0.95, 0, sx, h * 0.95, poolR);
        pg.addColorStop(0, `rgba(200,255,120,${0.04 * brightness})`);
        pg.addColorStop(1, 'rgba(200,255,120,0)');
        ctx.fillStyle = pg;
        ctx.fillRect(sx - poolR, h * 0.95 - poolR, poolR * 2, poolR * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== DUST MOTE =====
    else if (p.type === 'dust_mote') {
      const alpha = 0.15 + Math.sin(time * 2 + p.phase) * 0.1;
      ctx.fillStyle = `rgba(220,210,190,${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.3, 0, PI2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,250,230,${alpha * 0.5})`;
      ctx.beginPath();
      ctx.arc(sx - s * 0.1, sy - s * 0.1, s * 0.15, 0, PI2);
      ctx.fill();
    }

    // ===== POLLEN =====
    else if (p.type === 'pollen') {
      const alpha = 0.3 + Math.sin(time * 1.5 + p.phase) * 0.15;
      ctx.fillStyle = `rgba(230,240,120,${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.4, 0, PI2);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,255,180,${alpha * 0.3})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.8, 0, PI2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== LEAF FALL =====
    else if (p.type === 'leaf_fall') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      const scaleX = Math.cos(p.tumbleX) * 0.8 + 0.5;
      ctx.scale(scaleX, 1);
      const leafLen = s * 1.5;
      const leafW = s * 0.7;
      const autumnColors = ['#c44', '#d84', '#da4', '#a63', '#974', '#8a5'];
      const leafCol = autumnColors[p.colorIdx % autumnColors.length];
      ctx.fillStyle = leafCol;
      ctx.beginPath();
      ctx.moveTo(0, -leafLen);
      ctx.bezierCurveTo(leafW, -leafLen * 0.5, leafW, leafLen * 0.3, 0, leafLen);
      ctx.bezierCurveTo(-leafW, leafLen * 0.3, -leafW, -leafLen * 0.5, 0, -leafLen);
      ctx.fill();
      ctx.strokeStyle = 'rgba(80,50,30,0.4)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(0, -leafLen * 0.9);
      ctx.lineTo(0, leafLen * 0.8);
      ctx.stroke();
      for (let v = 0; v < 3; v++) {
        const vy2 = -leafLen * 0.4 + v * leafLen * 0.4;
        ctx.beginPath();
        ctx.moveTo(0, vy2);
        ctx.lineTo(leafW * 0.6, vy2 + leafLen * 0.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, vy2);
        ctx.lineTo(-leafW * 0.6, vy2 + leafLen * 0.1);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = 'rgba(255,255,200,1)';
      ctx.beginPath();
      ctx.ellipse(leafW * 0.2, -leafLen * 0.2, leafW * 0.3, leafLen * 0.2, -0.3, 0, PI2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // ===== SNOWFLAKE =====
    else if (p.type === 'snowflake') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      const r2 = s * 1.2;
      ctx.strokeStyle = `rgba(230,240,255,${0.6 * p.scale})`;
      ctx.lineWidth = 0.5;
      for (let arm = 0; arm < 6; arm++) {
        const a = arm * PI2 / 6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.stroke();
        for (let branch = 1; branch <= 2; branch++) {
          const bDist = r2 * branch / 3;
          const bLen = r2 * 0.3 / branch;
          const bx = Math.cos(a) * bDist;
          const by = Math.sin(a) * bDist;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a + 0.5) * bLen, by + Math.sin(a + 0.5) * bLen);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a - 0.5) * bLen, by + Math.sin(a - 0.5) * bLen);
          ctx.stroke();
        }
      }
      ctx.fillStyle = `rgba(255,255,255,${0.3 * p.scale})`;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.3, 0, PI2);
      ctx.fill();
      ctx.restore();
    }

    // ===== EMBER =====
    else if (p.type === 'ember') {
      const lifeRatio = p.life / p.maxLife;
      const brightness = 1 - lifeRatio;
      ctx.globalCompositeOperation = 'lighter';
      const eR = s * brightness;
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, eR * 3);
      grad.addColorStop(0, `rgba(255,180,50,${0.4 * brightness})`);
      grad.addColorStop(0.4, `rgba(255,120,30,${0.15 * brightness})`);
      grad.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - eR * 3, sy - eR * 3, eR * 6, eR * 6);
      ctx.fillStyle = `rgba(255,240,200,${0.8 * brightness})`;
      ctx.beginPath();
      ctx.arc(sx, sy, eR * 0.4, 0, PI2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,200,100,${0.5 * brightness})`;
      ctx.beginPath();
      ctx.arc(sx, sy, eR * 0.7, 0, PI2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== BUBBLE =====
    else if (p.type === 'bubble') {
      if (p.popFrame > 0) {
        const popProgress = 1 - p.popFrame / 5;
        ctx.strokeStyle = `rgba(180,220,255,${(1 - popProgress) * 0.5})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, s * (1 + popProgress * 3), 0, PI2);
        ctx.stroke();
        for (let d = 0; d < 5; d++) {
          const a = d * PI2 / 5 + popProgress * 3;
          ctx.fillStyle = `rgba(200,230,255,${(1 - popProgress) * 0.3})`;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(a) * s * popProgress * 2, sy + Math.sin(a) * s * popProgress * 2, 0.5, 0, PI2);
          ctx.fill();
        }
      } else {
        const grad = ctx.createRadialGradient(sx - s * 0.2, sy - s * 0.3, s * 0.1, sx, sy, s);
        grad.addColorStop(0, 'rgba(255,255,255,0.15)');
        grad.addColorStop(0.3, 'rgba(200,230,255,0.08)');
        grad.addColorStop(0.7, 'rgba(180,210,240,0.04)');
        grad.addColorStop(0.95, 'rgba(160,200,255,0.12)');
        grad.addColorStop(1, 'rgba(140,180,230,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, s, 0, PI2);
        ctx.fill();
        const rainbow = ctx.createLinearGradient(sx - s, sy, sx + s, sy);
        const hue = (time * 30 + p.phase * 60) % 360;
        rainbow.addColorStop(0, `hsla(${hue},80%,70%,0.1)`);
        rainbow.addColorStop(0.5, `hsla(${(hue + 120) % 360},80%,70%,0.08)`);
        rainbow.addColorStop(1, `hsla(${(hue + 240) % 360},80%,70%,0.1)`);
        ctx.strokeStyle = rainbow;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.arc(sx, sy, s * 0.95, 0, PI2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath();
        ctx.arc(sx - s * 0.3, sy - s * 0.3, s * 0.2, 0, PI2);
        ctx.fill();
      }
    }

    // ===== SPORE =====
    else if (p.type === 'spore') {
      const pulse = 0.6 + Math.sin(time * 2 + p.phase) * 0.3;
      ctx.globalCompositeOperation = 'lighter';
      const sporeGlow = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 3);
      sporeGlow.addColorStop(0, `rgba(100,255,120,${0.08 * pulse})`);
      sporeGlow.addColorStop(0.5, `rgba(60,200,80,${0.03 * pulse})`);
      sporeGlow.addColorStop(1, 'rgba(40,150,60,0)');
      ctx.fillStyle = sporeGlow;
      ctx.fillRect(sx - s * 3, sy - s * 3, s * 6, s * 6);
      ctx.fillStyle = `rgba(150,255,160,${0.5 * pulse})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.5, 0, PI2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== CRYSTAL SHARD =====
    else if (p.type === 'crystal_shard') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      const hue = (time * 40 + p.phase * 100) % 360;
      ctx.fillStyle = `hsla(${hue},70%,75%,0.6)`;
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.2);
      ctx.lineTo(s * 0.4, 0);
      ctx.lineTo(0, s * 0.6);
      ctx.lineTo(-s * 0.4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `hsla(${hue},60%,85%,0.3)`;
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.2);
      ctx.lineTo(s * 0.4, 0);
      ctx.lineTo(0, -s * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,255,255,${0.3 + Math.sin(time * 5 + p.phase) * 0.2})`;
      ctx.beginPath();
      ctx.arc(s * 0.1, -s * 0.3, s * 0.15, 0, PI2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }

    // ===== DANDELION SEED =====
    else if (p.type === 'dandelion_seed') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.strokeStyle = 'rgba(240,240,230,0.5)';
      ctx.lineWidth = 0.3;
      const parachuteR = s * 1.5;
      for (let arm = 0; arm < 12; arm++) {
        const a = arm * PI2 / 12 + Math.sin(time * 0.5 + p.phase) * 0.1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * parachuteR, Math.sin(a) * parachuteR - parachuteR * 0.3);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,245,0.2)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * parachuteR, Math.sin(a) * parachuteR - parachuteR * 0.3, 0.5, 0, PI2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(180,160,120,0.6)';
      ctx.beginPath();
      ctx.arc(0, s * 0.5, s * 0.2, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,130,100,0.4)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(0, s * 1.5);
      ctx.stroke();
      ctx.restore();
    }

    // ===== BUTTERFLY =====
    else if (p.type === 'butterfly') {
      if (p.landTimer > 0 && p.landTimer < 1) continue;
      ctx.save();
      ctx.translate(sx, sy);
      const wingAngle = Math.sin(p.wingPhase) * 0.7;
      const wingColors = ['#e44', '#48e', '#e8e', '#ea4', '#4e8', '#e84'];
      const wCol = wingColors[p.colorIdx % wingColors.length];
      const wSize = s * 1.8;
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.scale(side * Math.cos(wingAngle), 1);
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = wCol;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(wSize * 0.8, -wSize * 0.6, wSize * 1.2, -wSize * 0.2, wSize * 0.6, wSize * 0.3);
        ctx.bezierCurveTo(wSize * 0.3, wSize * 0.5, 0, wSize * 0.3, 0, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath();
        ctx.arc(wSize * 0.5, -wSize * 0.1, wSize * 0.15, 0, PI2);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(wSize * 0.5, -wSize * 0.1, wSize * 0.08, 0, PI2);
        ctx.fill();
        ctx.fillStyle = wCol;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(0, wSize * 0.1);
        ctx.bezierCurveTo(wSize * 0.4, wSize * 0.3, wSize * 0.5, wSize * 0.6, wSize * 0.2, wSize * 0.5);
        ctx.bezierCurveTo(0, wSize * 0.5, 0, wSize * 0.3, 0, wSize * 0.1);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      ctx.fillStyle = '#333';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.15, s * 0.5, 0, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.5);
      ctx.bezierCurveTo(s * 0.4, -s * 1.2, s * 0.6, -s * 1.3, s * 0.5, -s * 1.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.5);
      ctx.bezierCurveTo(-s * 0.4, -s * 1.2, -s * 0.6, -s * 1.3, -s * 0.5, -s * 1.1);
      ctx.stroke();
      ctx.restore();
    }

    // ===== DRAGONFLY =====
    else if (p.type === 'dragonfly') {
      ctx.save();
      ctx.translate(sx, sy);
      const facing = Math.atan2(p.vy, p.vx);
      ctx.rotate(facing);
      const dLen = s * 2.5;
      ctx.fillStyle = 'rgba(60,120,200,0.6)';
      ctx.beginPath();
      ctx.ellipse(0, 0, dLen * 0.12, dLen * 0.5, 0, 0, PI2);
      ctx.fill();
      for (let seg = 0; seg < 5; seg++) {
        const segY = dLen * 0.15 + seg * dLen * 0.12;
        ctx.strokeStyle = 'rgba(40,80,160,0.5)';
        ctx.lineWidth = 0.3;
        ctx.beginPath();
        ctx.moveTo(-dLen * 0.1, segY);
        ctx.lineTo(dLen * 0.1, segY);
        ctx.stroke();
      }
      const wingBuzz = Math.sin(p.wingPhase * 3) * 0.3;
      for (let side = -1; side <= 1; side += 2) {
        ctx.globalAlpha = 0.25;
        const iridHue = (time * 60 + p.phase * 100) % 360;
        ctx.fillStyle = `hsla(${iridHue},60%,70%,0.3)`;
        ctx.beginPath();
        ctx.ellipse(side * dLen * 0.5, -dLen * 0.15 + wingBuzz * side, dLen * 0.5, dLen * 0.12, side * 0.2, 0, PI2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(side * dLen * 0.4, dLen * 0.1 - wingBuzz * side, dLen * 0.4, dLen * 0.1, side * 0.3, 0, PI2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = 'rgba(100,180,255,0.7)';
      ctx.beginPath();
      ctx.arc(-dLen * 0.08, -dLen * 0.45, dLen * 0.07, 0, PI2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dLen * 0.08, -dLen * 0.45, dLen * 0.07, 0, PI2);
      ctx.fill();
      ctx.restore();
    }

    // ===== MOTH =====
    else if (p.type === 'moth') {
      ctx.save();
      ctx.translate(sx, sy);
      const mWing = Math.sin(p.wingPhase * 2) * 0.6;
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.scale(side * Math.cos(mWing), 1);
        ctx.fillStyle = 'rgba(160,140,120,0.5)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(s, -s * 0.8, s * 1.5, -s * 0.3, s * 0.8, s * 0.4);
        ctx.bezierCurveTo(s * 0.3, s * 0.5, 0, s * 0.2, 0, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(100,80,60,0.3)';
        ctx.beginPath();
        ctx.arc(s * 0.6, -s * 0.2, s * 0.15, 0, PI2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(140,120,100,0.7)';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.12, s * 0.35, 0, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130,110,90,0.5)';
      ctx.lineWidth = 0.3;
      for (let ant = -1; ant <= 1; ant += 2) {
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.35);
        ctx.bezierCurveTo(ant * s * 0.5, -s * 0.8, ant * s * 0.8, -s * 0.9, ant * s * 0.6, -s * 0.7);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ===== RAIN DROP =====
    else if (p.type === 'rain_drop') {
      if (p.splashFrame > 0) continue;
      ctx.globalAlpha = 0.3;
      const rGrad = ctx.createLinearGradient(sx, sy - 8, sx + 2, sy);
      rGrad.addColorStop(0, 'rgba(180,200,230,0)');
      rGrad.addColorStop(0.5, 'rgba(190,210,240,0.5)');
      rGrad.addColorStop(1, 'rgba(200,220,250,0.7)');
      ctx.strokeStyle = rGrad;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(sx - 2, sy - 10);
      ctx.lineTo(sx + 2, sy);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // ===== FOG WISP =====
    else if (p.type === 'fog_wisp') {
      const fogR = s * 8;
      const alpha = 0.03 + Math.sin(time * 0.5 + p.phase) * 0.015;
      const grad = ctx.createRadialGradient(sx, sy, fogR * 0.1, sx, sy, fogR);
      const fc = _ambientLightColor;
      grad.addColorStop(0, `rgba(${fc[0]},${fc[1]},${fc[2]},${alpha})`);
      grad.addColorStop(0.4, `rgba(${fc[0]},${fc[1]},${fc[2]},${alpha * 0.6})`);
      grad.addColorStop(1, `rgba(${fc[0]},${fc[1]},${fc[2]},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(sx - fogR, sy - fogR, fogR * 2, fogR * 2);
    }

    // ===== MIST GROUND =====
    else if (p.type === 'mist_ground') {
      const mistW = s * 12;
      const mistH = s * 4;
      const alpha = 0.04 + Math.sin(time * 0.3 + p.phase) * 0.02;
      const grad = ctx.createRadialGradient(sx, sy, mistW * 0.1, sx, sy, mistW);
      grad.addColorStop(0, `rgba(${_ambientLightColor[0]},${_ambientLightColor[1]},${_ambientLightColor[2]},${alpha})`);
      grad.addColorStop(1, `rgba(${_ambientLightColor[0]},${_ambientLightColor[1]},${_ambientLightColor[2]},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(sx - mistW, sy - mistH, mistW * 2, mistH * 2);
    }

    // ===== LIGHT MOTE =====
    else if (p.type === 'light_mote') {
      const alpha = 0.3 + Math.sin(time * 2 + p.phase) * 0.25;
      if (alpha < 0.05) continue;
      ctx.globalCompositeOperation = 'lighter';
      const mGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 2);
      mGrad.addColorStop(0, `rgba(255,255,240,${alpha})`);
      mGrad.addColorStop(0.5, `rgba(255,250,220,${alpha * 0.4})`);
      mGrad.addColorStop(1, 'rgba(255,245,200,0)');
      ctx.fillStyle = mGrad;
      ctx.fillRect(sx - s * 2, sy - s * 2, s * 4, s * 4);
      ctx.fillStyle = `rgba(255,255,250,${alpha * 0.8})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.3, 0, PI2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== SHADOW WISP =====
    else if (p.type === 'shadow_wisp') {
      const alpha = 0.2 + Math.sin(time * 1.5 + p.phase) * 0.1;
      ctx.globalCompositeOperation = 'multiply';
      const sGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 3);
      sGrad.addColorStop(0, `rgba(20,10,30,${alpha})`);
      sGrad.addColorStop(0.5, `rgba(30,15,40,${alpha * 0.5})`);
      sGrad.addColorStop(1, 'rgba(40,20,50,0)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(sx - s * 3, sy - s * 3, s * 6, s * 6);
      ctx.globalCompositeOperation = 'source-over';
      for (let t2 = 0; t2 < 3; t2++) {
        const tx = p.trailX * w + (p.trailX - p.trail2X) * w * t2 * 0.5;
        const ty = p.trailY * h + (p.trailY - p.trail2Y) * h * t2 * 0.5;
        ctx.fillStyle = `rgba(20,10,30,${alpha * 0.3 * (1 - t2 * 0.3)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, s * 0.5 * (1 - t2 * 0.2), 0, PI2);
        ctx.fill();
      }
    }

    // ===== ASH FLAKE =====
    else if (p.type === 'ash_flake') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      ctx.fillStyle = `rgba(160,150,140,${0.4 * p.scale})`;
      ctx.fillRect(-s * 0.4, -s * 0.3, s * 0.8, s * 0.6);
      ctx.fillStyle = `rgba(180,170,160,${0.2 * p.scale})`;
      ctx.fillRect(-s * 0.3, -s * 0.2, s * 0.4, s * 0.3);
      ctx.restore();
    }

    // ===== PETAL FALL =====
    else if (p.type === 'petal_fall') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      const scaleX = Math.cos(p.tumbleX) * 0.6 + 0.5;
      ctx.scale(scaleX, 1);
      const petalColors = ['#fad', '#fce', '#fbb', '#ebc', '#fdf', '#fcf'];
      ctx.fillStyle = petalColors[p.colorIdx % petalColors.length];
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.8, -s * 0.5, s * 0.6, s * 0.5, 0, s);
      ctx.bezierCurveTo(-s * 0.6, s * 0.5, -s * 0.8, -s * 0.5, 0, -s);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.ellipse(s * 0.1, -s * 0.2, s * 0.15, s * 0.3, 0.2, 0, PI2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // ===== SEED SPIN =====
    else if (p.type === 'seed_spin') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      ctx.fillStyle = 'rgba(140,120,80,0.5)';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.25, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,100,60,0.4)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(s, -s * 0.5, s * 1.5, -s, s * 1.2, -s * 1.5);
      ctx.stroke();
      ctx.restore();
    }

    // ===== SPARKLE FLASH =====
    else if (p.type === 'sparkle_flash') {
      if (!p.flashOn) continue;
      const alpha = 0.6 + Math.sin(time * 15) * 0.3;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      const sparkR = s * 0.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sparkR);
      ctx.lineTo(sx + sparkR * 0.2, sy - sparkR * 0.2);
      ctx.lineTo(sx + sparkR, sy);
      ctx.lineTo(sx + sparkR * 0.2, sy + sparkR * 0.2);
      ctx.lineTo(sx, sy + sparkR);
      ctx.lineTo(sx - sparkR * 0.2, sy + sparkR * 0.2);
      ctx.lineTo(sx - sparkR, sy);
      ctx.lineTo(sx - sparkR * 0.2, sy - sparkR * 0.2);
      ctx.closePath();
      ctx.fill();
      const sGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, sparkR * 2);
      sGrad.addColorStop(0, `rgba(255,255,240,${alpha * 0.3})`);
      sGrad.addColorStop(1, 'rgba(255,255,220,0)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(sx - sparkR * 2, sy - sparkR * 2, sparkR * 4, sparkR * 4);
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== WATER DROPLET =====
    else if (p.type === 'water_droplet') {
      if (p.splashFrame > 0) {
        const splProg = 1 - p.splashFrame / 4;
        ctx.strokeStyle = `rgba(170,200,230,${(1 - splProg) * 0.4})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, s * splProg * 3, 0, PI2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(180,210,240,0.5)';
        ctx.beginPath();
        ctx.moveTo(sx, sy - s * 0.6);
        ctx.bezierCurveTo(sx + s * 0.4, sy, sx + s * 0.3, sy + s * 0.4, sx, sy + s * 0.5);
        ctx.bezierCurveTo(sx - s * 0.3, sy + s * 0.4, sx - s * 0.4, sy, sx, sy - s * 0.6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(sx - s * 0.1, sy - s * 0.1, s * 0.1, 0, PI2);
        ctx.fill();
      }
    }

    // ===== LIGHTNING BUG =====
    else if (p.type === 'lightning_bug') {
      const baseAlpha = p.flashOn ? 0.8 : 0.1;
      if (p.flashOn) {
        ctx.globalCompositeOperation = 'lighter';
        const lbGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 5);
        lbGrad.addColorStop(0, `rgba(200,255,100,${0.08})`);
        lbGrad.addColorStop(1, 'rgba(180,230,80,0)');
        ctx.fillStyle = lbGrad;
        ctx.fillRect(sx - s * 5, sy - s * 5, s * 10, s * 10);
        const lbGrad2 = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 2);
        lbGrad2.addColorStop(0, `rgba(230,255,150,0.3)`);
        lbGrad2.addColorStop(1, 'rgba(200,240,100,0)');
        ctx.fillStyle = lbGrad2;
        ctx.fillRect(sx - s * 2, sy - s * 2, s * 4, s * 4);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = `rgba(255,255,200,${baseAlpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.4, 0, PI2);
      ctx.fill();
    }

    // ===== COSMIC DUST =====
    else if (p.type === 'cosmic_dust') {
      const twinkle = 0.3 + Math.sin(time * 4 + p.phase) * 0.3;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,250,220,${twinkle})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.25, 0, PI2);
      ctx.fill();
      if (twinkle > 0.4) {
        ctx.strokeStyle = `rgba(255,250,220,${twinkle * 0.3})`;
        ctx.lineWidth = 0.3;
        ctx.beginPath();
        ctx.moveTo(sx - s * 0.6, sy);
        ctx.lineTo(sx + s * 0.6, sy);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, sy - s * 0.6);
        ctx.lineTo(sx, sy + s * 0.6);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== SMOKE PARTICLE =====
    else if (p.type === 'smoke_particle') {
      if (p.opacity <= 0) continue;
      const smokeR = p.smokeSize + p.life * 1.5;
      const alpha = p.opacity * 0.08;
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, smokeR);
      grad.addColorStop(0, `rgba(140,140,140,${alpha})`);
      grad.addColorStop(0.5, `rgba(160,155,150,${alpha * 0.5})`);
      grad.addColorStop(1, 'rgba(180,175,170,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - smokeR, sy - smokeR, smokeR * 2, smokeR * 2);
    }

    // ===== STEAM VENT =====
    else if (p.type === 'steam_vent') {
      if (p.opacity <= 0) continue;
      const steamR = p.smokeSize;
      const alpha = p.opacity * 0.1;
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, steamR);
      grad.addColorStop(0, `rgba(240,240,250,${alpha})`);
      grad.addColorStop(0.4, `rgba(230,235,245,${alpha * 0.5})`);
      grad.addColorStop(1, 'rgba(220,230,240,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - steamR, sy - steamR, steamR * 2, steamR * 2);
    }

    // ===== MAGIC ORB =====
    else if (p.type === 'magic_orb') {
      const hue = (p.colorHue + time * 30) % 360;
      ctx.globalCompositeOperation = 'lighter';
      const orbGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 2.5);
      orbGrad.addColorStop(0, `hsla(${hue},80%,70%,0.2)`);
      orbGrad.addColorStop(0.5, `hsla(${hue},70%,60%,0.08)`);
      orbGrad.addColorStop(1, `hsla(${hue},60%,50%,0)`);
      ctx.fillStyle = orbGrad;
      ctx.fillRect(sx - s * 2.5, sy - s * 2.5, s * 5, s * 5);
      ctx.fillStyle = `hsla(${hue},90%,80%,0.6)`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.5, 0, PI2);
      ctx.fill();
      // Trail
      for (let ti = 0; ti < 4; ti++) {
        const tx = [p.trailX, p.trail2X, p.trail3X, p.trail4X][ti] * w;
        const ty = [p.trailY, p.trail2Y, p.trail3Y, p.trail4Y][ti] * h;
        ctx.fillStyle = `hsla(${hue},80%,70%,${0.15 * (1 - ti * 0.25)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, s * 0.3 * (1 - ti * 0.2), 0, PI2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // ===== FEATHER =====
    else if (p.type === 'feather') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      const fLen = p.featherLen;
      ctx.strokeStyle = 'rgba(200,190,170,0.4)';
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(0, -fLen);
      ctx.bezierCurveTo(fLen * 0.1, -fLen * 0.3, fLen * 0.05, fLen * 0.3, 0, fLen);
      ctx.stroke();
      ctx.fillStyle = 'rgba(220,210,195,0.3)';
      for (let b = 0; b < 6; b++) {
        const by2 = -fLen + b * fLen * 0.3;
        const bw = fLen * 0.3 * (1 - Math.abs(b - 3) / 4);
        ctx.beginPath();
        ctx.moveTo(0, by2);
        ctx.lineTo(bw, by2 + fLen * 0.1);
        ctx.lineTo(0, by2 + fLen * 0.15);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, by2);
        ctx.lineTo(-bw * 0.8, by2 + fLen * 0.1);
        ctx.lineTo(0, by2 + fLen * 0.15);
        ctx.fill();
      }
      ctx.restore();
    }

    // ===== SAND GRAIN =====
    else if (p.type === 'sand_grain') {
      ctx.fillStyle = `rgba(210,190,150,${0.3 * p.scale})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.2, 0, PI2);
      ctx.fill();
    }
  }
}

// ============================================================
// MEGA POST-PROCESSING (25 cinematic passes)
// ============================================================

function renderPostFX() {
  const w = canvas.width, h = canvas.height;
  const cx = w / 2, cy = h / 2;
  const th = G.area ? G.area.theme : 'forest';
  const time = G.time;

  // --- Pass 1: Distance-based depth fog with per-theme coloring ---
  if (G.area && G.player) {
    const px = G.player.x - G.camera.x, py = G.player.y - G.camera.y;
    const fogColors = {
      forest: [80, 110, 70], treetop: [90, 120, 80], underwater: [30, 70, 120],
      mushroom: [80, 50, 100], crystal: [60, 90, 130], shadow: [30, 20, 50],
      hill: [100, 120, 90], desert: [140, 120, 80], greattree: [70, 60, 50],
    };
    const fc = fogColors[th] || [80, 100, 70];
    const grad = ctx.createRadialGradient(px, py, h * 0.3, px, py, h * 0.9);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, `rgba(${fc[0]},${fc[1]},${fc[2]},${0.1 * _fogDensity})`);
    grad.addColorStop(0.8, `rgba(${fc[0]},${fc[1]},${fc[2]},${0.25 * _fogDensity})`);
    grad.addColorStop(1, `rgba(${fc[0]},${fc[1]},${fc[2]},${0.4 * _fogDensity})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 2: Atmospheric Rayleigh scattering ---
  {
    const scatterAlpha = th === 'underwater' ? 0.1 : th === 'shadow' ? 0.07 : 0.04;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgba(100,140,200,${scatterAlpha})`);
    grad.addColorStop(0.5, 'rgba(100,140,200,0)');
    grad.addColorStop(1, `rgba(200,160,100,${scatterAlpha * 0.5})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 3: Vignette ---
  {
    const grad = ctx.createRadialGradient(cx, cy, h * 0.35, cx, cy, h * 0.85);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0)');
    grad.addColorStop(0.75, 'rgba(0,0,0,0.2)');
    grad.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 4: Corner shadow intensification ---
  {
    const corners = [[0, 0], [w, 0], [0, h], [w, h]];
    for (const [cx2, cy2] of corners) {
      const g = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, h * 0.5);
      g.addColorStop(0, 'rgba(0,0,0,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx2 - h * 0.4, cy2 - h * 0.4, h * 0.8, h * 0.8);
    }
  }

  // --- Pass 5: 12 Volumetric god rays with dust ---
  if (th !== 'underwater' && th !== 'shadow') {
    const sunX = w * 0.3 + Math.sin(time * 0.1) * w * 0.05;
    const sunY = -h * 0.1;
    ctx.globalCompositeOperation = 'lighter';
    for (let r = 0; r < 12; r++) {
      const angle = (r / 12) * PI2 + Math.sin(time * 0.15 + r) * 0.1;
      const len = h * 1.3;
      const rayW = 15 + Math.sin(time * 0.3 + r * 2) * 8;
      const rayAlpha = 0.025 + Math.sin(time * 0.2 + r * 1.5) * 0.012;
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.rotate(angle);
      const rGrad = ctx.createLinearGradient(0, 0, 0, len);
      rGrad.addColorStop(0, `rgba(255,240,200,${rayAlpha * 2})`);
      rGrad.addColorStop(0.3, `rgba(255,235,180,${rayAlpha})`);
      rGrad.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = rGrad;
      ctx.fillRect(-rayW / 2, 0, rayW, len);
      for (let d = 0; d < 4; d++) {
        const dy = ((time * 20 + d * 97 + r * 53) % len);
        const dx = Math.sin(time * 0.5 + d + r) * rayW * 0.3;
        ctx.fillStyle = `rgba(255,250,220,${rayAlpha * 3})`;
        ctx.beginPath();
        ctx.arc(dx, dy, 1, 0, PI2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- Pass 6: Underwater caustics ---
  if (th === 'underwater') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.04;
    for (let i = 0; i < 20; i++) {
      const cx2 = ((hashf(i, 3) * 1000 + time * 15) % (w + 60)) - 30;
      const cy2 = ((hashf(3, i) * 1000 + time * 10) % (h + 60)) - 30;
      const cr = 15 + Math.sin(time * 2 + i) * 8;
      ctx.strokeStyle = 'rgba(100,200,255,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let a = 0; a < PI2; a += 0.3) {
        const r2 = cr + Math.sin(a * 3 + time * 3 + i) * cr * 0.3;
        const px = cx2 + Math.cos(a) * r2;
        const py = cy2 + Math.sin(a) * r2;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- Pass 7: Bloom (bright area glow) ---
  {
    ctx.globalCompositeOperation = 'lighter';
    const bloomAlpha = th === 'crystal' ? 0.03 : th === 'mushroom' ? 0.02 : 0.01;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.6);
    grad.addColorStop(0, `rgba(255,255,240,${bloomAlpha})`);
    grad.addColorStop(1, 'rgba(255,255,240,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- Pass 8: Heat shimmer ---
  if (th === 'desert') {
    ctx.save();
    const shimmerY = h * 0.7;
    const shimmerH = h * 0.3;
    ctx.globalAlpha = 0.015;
    for (let i = 0; i < 8; i++) {
      const offset = Math.sin(time * 1.5 + i * 0.8) * 3;
      ctx.drawImage(canvas, 0, shimmerY + offset, w, shimmerH / 8, 0, shimmerY + i * shimmerH / 8, w, shimmerH / 8);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // --- Pass 9: Per-theme color grading ---
  {
    const grading = {
      forest: 'rgba(40,60,20,0.03)', treetop: 'rgba(50,70,30,0.03)', underwater: 'rgba(20,40,80,0.05)',
      mushroom: 'rgba(60,30,70,0.04)', crystal: 'rgba(30,50,80,0.03)', shadow: 'rgba(20,10,40,0.06)',
      hill: 'rgba(50,55,35,0.02)', desert: 'rgba(70,50,20,0.04)', greattree: 'rgba(50,40,20,0.04)',
    };
    ctx.fillStyle = grading[th] || 'rgba(40,50,30,0.02)';
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 10: Film grain ---
  {
    ctx.globalAlpha = 0.015;
    for (let i = 0; i < 100; i++) {
      const gx = (hashf(i, Math.floor(time * 10)) * w * 3) % w;
      const gy = (hashf(Math.floor(time * 10), i) * h * 3) % h;
      const gb = Math.random() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgb(${gb},${gb},${gb})`;
      ctx.fillRect(gx, gy, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  // --- Pass 11: CRT scanlines ---
  {
    ctx.fillStyle = 'rgba(0,0,0,0.02)';
    for (let y = 0; y < h; y += 3) {
      ctx.fillRect(0, y, w, 1);
    }
  }

  // --- Pass 12: Lens flare ---
  if (th !== 'underground' && th !== 'shadow') {
    const sunX = w * 0.25;
    const sunY = h * 0.1;
    ctx.globalCompositeOperation = 'lighter';
    const flareAlpha = 0.03 + Math.sin(time * 0.5) * 0.01;
    // Main flare
    const fg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 40);
    fg.addColorStop(0, `rgba(255,250,220,${flareAlpha * 3})`);
    fg.addColorStop(0.5, `rgba(255,240,180,${flareAlpha})`);
    fg.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(sunX - 40, sunY - 40, 80, 80);
    // Anamorphic horizontal streak
    ctx.globalAlpha = flareAlpha * 0.5;
    const streakGrad = ctx.createLinearGradient(sunX - w * 0.3, sunY, sunX + w * 0.3, sunY);
    streakGrad.addColorStop(0, 'rgba(255,240,200,0)');
    streakGrad.addColorStop(0.4, 'rgba(255,245,210,0.5)');
    streakGrad.addColorStop(0.5, 'rgba(255,250,220,0.8)');
    streakGrad.addColorStop(0.6, 'rgba(255,245,210,0.5)');
    streakGrad.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = streakGrad;
    ctx.fillRect(sunX - w * 0.3, sunY - 2, w * 0.6, 4);
    ctx.globalAlpha = 1;
    // Hexagonal bokeh ghosts
    const ghostCount = 5;
    for (let g = 1; g <= ghostCount; g++) {
      const gx = sunX + (cx - sunX) * g * 0.4;
      const gy = sunY + (cy - sunY) * g * 0.4;
      const gr = 8 + g * 3;
      const ga = flareAlpha * 0.3 / g;
      const hue = (g * 60 + 180) % 360;
      ctx.strokeStyle = `hsla(${hue},60%,70%,${ga})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const va = v * PI2 / 6;
        const vx = gx + Math.cos(va) * gr;
        const vy = gy + Math.sin(va) * gr;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- Pass 13: Chromatic aberration at edges ---
  {
    const abAmount = 1.5;
    ctx.globalAlpha = 0.02;
    ctx.drawImage(canvas, -abAmount, 0, w + abAmount, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgb(255,0,0)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // --- Pass 14: Rain mist overlay ---
  if (_weatherRain) {
    ctx.fillStyle = `rgba(160,180,200,${0.04 * _fogDensity})`;
    ctx.fillRect(0, 0, w, h);
    const mistGrad = ctx.createLinearGradient(0, h * 0.6, 0, h);
    mistGrad.addColorStop(0, 'rgba(160,180,200,0)');
    mistGrad.addColorStop(1, `rgba(160,180,200,${0.06 * _fogDensity})`);
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 15: Screen shake ---
  if (Math.abs(_screenShakeX) > 0.1 || Math.abs(_screenShakeY) > 0.1) {
    ctx.save();
    ctx.translate(_screenShakeX, _screenShakeY);
    ctx.restore();
  }

  // --- Pass 16: Anamorphic light streaks ---
  if (th === 'crystal' || th === 'greattree') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.015;
    for (let i = 0; i < 5; i++) {
      const ly = (hashf(i, 7) * h * 2 + time * 8) % h;
      const lGrad = ctx.createLinearGradient(0, ly, w, ly);
      lGrad.addColorStop(0, 'rgba(255,250,230,0)');
      lGrad.addColorStop(0.3, 'rgba(255,250,230,0.3)');
      lGrad.addColorStop(0.5, 'rgba(255,255,240,0.5)');
      lGrad.addColorStop(0.7, 'rgba(255,250,230,0.3)');
      lGrad.addColorStop(1, 'rgba(255,250,230,0)');
      ctx.fillStyle = lGrad;
      ctx.fillRect(0, ly - 1, w, 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- Pass 17: Edge depth-of-field ---
  {
    const dofAlpha = 0.025;
    ctx.globalAlpha = dofAlpha;
    ctx.drawImage(canvas, -1, -1, w + 2, h + 2);
    ctx.drawImage(canvas, 1, 1, w - 2, h - 2);
    ctx.globalAlpha = 1;
  }

  // --- Pass 18: Screen-space ambient occlusion ---
  {
    const edgeG1 = ctx.createLinearGradient(0, 0, 0, 8);
    edgeG1.addColorStop(0, 'rgba(0,0,0,0.06)'); edgeG1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edgeG1; ctx.fillRect(0, 0, w, 8);
    const edgeG2 = ctx.createLinearGradient(0, 0, 8, 0);
    edgeG2.addColorStop(0, 'rgba(0,0,0,0.04)'); edgeG2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edgeG2; ctx.fillRect(0, 0, 8, h);
    const edgeG3 = ctx.createLinearGradient(w, 0, w - 8, 0);
    edgeG3.addColorStop(0, 'rgba(0,0,0,0.04)'); edgeG3.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edgeG3; ctx.fillRect(w - 8, 0, 8, h);
    const edgeG4 = ctx.createLinearGradient(0, h, 0, h - 8);
    edgeG4.addColorStop(0, 'rgba(0,0,0,0.06)'); edgeG4.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edgeG4; ctx.fillRect(0, h - 8, w, 8);
  }

  // --- Pass 19: Tone mapping with per-theme curves ---
  {
    const toneColors = {
      forest: 'rgba(255,250,230,0.01)', underwater: 'rgba(200,220,255,0.02)',
      shadow: 'rgba(150,130,180,0.02)', mushroom: 'rgba(220,200,240,0.015)',
      crystal: 'rgba(200,220,255,0.015)', desert: 'rgba(255,230,200,0.02)',
    };
    if (toneColors[th]) {
      ctx.fillStyle = toneColors[th];
      ctx.fillRect(0, 0, w, h);
    }
  }

  // --- Pass 20: Day/night tint ---
  {
    const nightThemes = ['shadow', 'mushroom'];
    const underThemes = ['underwater', 'crystal'];
    if (nightThemes.includes(th)) {
      ctx.fillStyle = 'rgba(10,5,30,0.04)';
      ctx.fillRect(0, 0, w, h);
    } else if (underThemes.includes(th)) {
      ctx.fillStyle = 'rgba(10,30,50,0.03)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  // --- Pass 21: Particle glow compositing ---
  if (th === 'mushroom' || th === 'crystal' || th === 'greattree') {
    ctx.globalCompositeOperation = 'lighter';
    const glowAlpha = 0.01;
    const grad = ctx.createRadialGradient(cx, cy, h * 0.1, cx, cy, h * 0.5);
    const gc = th === 'mushroom' ? '100,255,120' : th === 'crystal' ? '150,200,255' : '255,220,150';
    grad.addColorStop(0, `rgba(${gc},${glowAlpha})`);
    grad.addColorStop(1, `rgba(${gc},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- Pass 22: Damage flash ---
  if (_damageFlash > 0) {
    if (_damageFlash > 0.7) {
      ctx.fillStyle = `rgba(255,255,255,${(_damageFlash - 0.7) * 1.5})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = `rgba(255,30,30,${_damageFlash * 0.15})`;
    ctx.fillRect(0, 0, w, h);
    const dGrad = ctx.createRadialGradient(cx, cy, h * 0.3, cx, cy, h * 0.8);
    dGrad.addColorStop(0, 'rgba(0,0,0,0)');
    dGrad.addColorStop(1, `rgba(180,0,0,${_damageFlash * 0.2})`);
    ctx.fillStyle = dGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 23: Low-HP desaturation with heartbeat ---
  if (G.player && G.player.hp <= G.player.maxHp * 0.25) {
    const hpRatio = G.player.hp / G.player.maxHp;
    const desatAmount = (0.25 - hpRatio) * 4;
    const heartbeat = Math.sin(time * 6) * 0.5 + 0.5;
    ctx.fillStyle = `rgba(80,70,70,${desatAmount * 0.08})`;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = `rgba(180,0,0,${desatAmount * heartbeat * 0.06})`;
    ctx.fillRect(0, 0, w, h);
    const hGrad = ctx.createRadialGradient(cx, cy, h * 0.2, cx, cy, h * 0.7);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(1, `rgba(100,0,0,${desatAmount * heartbeat * 0.1})`);
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 24: Boss phase transition flash ---
  if (_bossPhaseFlash > 0) {
    const flash = _bossPhaseFlash;
    if (flash > 0.5) {
      ctx.fillStyle = `rgba(255,255,255,${(flash - 0.5) * 1.2})`;
      ctx.fillRect(0, 0, w, h);
    }
    const orbCol = G.boss ? G.boss.orbColor : '#fff';
    ctx.fillStyle = `rgba(255,200,100,${flash * 0.1})`;
    ctx.fillRect(0, 0, w, h);
    const pGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * flash);
    pGrad.addColorStop(0, `rgba(255,220,150,${flash * 0.15})`);
    pGrad.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = pGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 25: Speed lines during charge ---
  if (_speedLineTimer > 0 && G.player) {
    const px = G.player.x - G.camera.x, py = G.player.y - G.camera.y;
    const alpha = _speedLineTimer * 0.3;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 20; i++) {
      const angle = hashf(i, 42) * PI2;
      const startR = 40 + hashf(42, i) * 60;
      const endR = startR + 30 + hashf(i, 43) * 40;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(angle) * startR, py + Math.sin(angle) * startR);
      ctx.lineTo(px + Math.cos(angle) * endR, py + Math.sin(angle) * endR);
      ctx.stroke();
    }
  }
}


function renderPlayer() {
  const p = G.player;
  if (!p) return;
  const sx = p.x - G.camera.x, sy = p.y - G.camera.y;
  if (p.invincible > 0 && Math.floor(p.invincible * 10) % 2 === 0) return;

  const moving = Math.abs(p.walkFrame) > 0.1;
  const breath = Math.sin(G.time * 2.5) * 0.8;
  const speedRatio = clamp(p.speed / 120, 0.5, 2.5);
  const time = G.time;
  const hpRatio = p.hp / p.maxHp;
  const facing = { down: 0, up: 1, left: 2, right: 3 }[p.facing];
  const bodyTilt = moving ? Math.sin(time * 3) * 0.03 : 0;
  const PI2 = Math.PI * 2;
  const PI = Math.PI;

  let orbR = 0, orbG = 0, orbB = 0;
  if (p.orbs && p.orbs.length > 0) {
    for (const orb of p.orbs) {
      const c = orb.replace('#', '');
      orbR += parseInt(c.substring(0, 2), 16) || 0;
      orbG += parseInt(c.substring(2, 4), 16) || 0;
      orbB += parseInt(c.substring(4, 6), 16) || 0;
    }
    const n = p.orbs.length;
    orbR = Math.floor(orbR / n * 0.15);
    orbG = Math.floor(orbG / n * 0.15);
    orbB = Math.floor(orbB / n * 0.15);
  }
  const baseR = clamp(170 + orbR, 100, 230);
  const baseG = clamp(140 + orbG, 80, 200);
  const baseB = clamp(60 + orbB, 30, 150);

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(bodyTilt);

  // ==========================================
  // 1. SHADOW SYSTEM (3 layers + contact patches)
  // ==========================================
  const shadowScale = 1 + (moving ? Math.sin(time * 6) * 0.08 : 0);
  // Outer penumbra (deep)
  const shDirX = LIGHT_DIR_X * 10;
  const shDirY = LIGHT_DIR_Y * 8;
  const outerShadow = ctx.createRadialGradient(shDirX + 4, shDirY + 15, 2, shDirX + 4, shDirY + 15, 34 * shadowScale);
  outerShadow.addColorStop(0, 'rgba(0,0,0,0.2)');
  outerShadow.addColorStop(0.5, 'rgba(0,0,0,0.1)');
  outerShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = outerShadow;
  ctx.beginPath(); ctx.ellipse(shDirX + 4, shDirY + 16, 34 * shadowScale, 13, 0.12, 0, PI2); ctx.fill();
  // Mid shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(shDirX * 0.5 + 2.5, shDirY * 0.5 + 13, 22 * shadowScale, 9, 0.06, 0, PI2); ctx.fill();
  // Core contact shadow
  const coreShadow = ctx.createRadialGradient(1, 11, 1, 1, 11, 15);
  coreShadow.addColorStop(0, 'rgba(0,0,0,0.55)');
  coreShadow.addColorStop(0.7, 'rgba(0,0,0,0.3)');
  coreShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = coreShadow;
  ctx.beginPath(); ctx.ellipse(1, 11, 13, 5, 0, 0, PI2); ctx.fill();
  // Per-leg contact shadows
  for (let lsi = 0; lsi < 6; lsi++) {
    const lsa = lsi * PI2 / 6 + time * 0.3;
    const lsx = Math.cos(lsa) * 14;
    const lsy = 12 + Math.sin(lsa) * 4;
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.beginPath(); ctx.arc(lsx, lsy, 3, 0, PI2); ctx.fill();
  }

  const damaged = hpRatio < 0.4;
  const critical = hpRatio < 0.2;

  // ==========================================
  // 2. CHARGE ATTACK GROUND EFFECTS
  // ==========================================
  if (p.chargePower > 0.3) {
    const chargePct = clamp(p.chargePower, 0, 1);
    // Pulsing ground aura
    const auraR = 25 + chargePct * 30 + Math.sin(time * 5) * 5;
    const auraGrad = ctx.createRadialGradient(0, 8, 2, 0, 8, auraR);
    auraGrad.addColorStop(0, `rgba(${200 + orbR},${180 + orbG},${80 + orbB},${chargePct * 0.15})`);
    auraGrad.addColorStop(0.5, `rgba(${200 + orbR},${180 + orbG},${80 + orbB},${chargePct * 0.06})`);
    auraGrad.addColorStop(1, 'rgba(200,180,80,0)');
    ctx.fillStyle = auraGrad;
    ctx.fillRect(-auraR, 8 - auraR, auraR * 2, auraR * 2);

    // Energy ring
    const ringR = 20 + chargePct * 25 + Math.sin(time * 8) * 3;
    ctx.strokeStyle = `rgba(${200 + orbR},${180 + orbG},${80 + orbB},${chargePct * 0.5})`;
    ctx.lineWidth = 1.5 + chargePct * 1.5;
    ctx.setLineDash([3, 2]);
    ctx.beginPath(); ctx.arc(0, 8, ringR, 0, PI2); ctx.stroke();
    ctx.setLineDash([]);
    // Secondary ring
    ctx.strokeStyle = `rgba(255,220,120,${chargePct * 0.25})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(0, 8, ringR * 0.7, time * 2, time * 2 + PI * 1.5); ctx.stroke();

    // Ground cracks radiating outward
    if (chargePct > 0.5) {
      ctx.lineWidth = 1;
      for (let ci = 0; ci < 12; ci++) {
        const ca = ci * PI2 / 12 + time * 0.3;
        const crLen = 8 + chargePct * 25;
        const brightness = 180 + Math.sin(time * 4 + ci) * 40;
        ctx.strokeStyle = `rgba(${brightness},${brightness - 40},50,${(chargePct - 0.5) * 0.7})`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ca) * 8, 8 + Math.sin(ca) * 3);
        // Jagged crack line
        const mid1X = Math.cos(ca) * crLen * 0.4 + Math.sin(ci * 7) * 3;
        const mid1Y = 8 + Math.sin(ca) * crLen * 0.12 + Math.cos(ci * 5) * 2;
        const mid2X = Math.cos(ca) * crLen * 0.7 + Math.cos(ci * 11) * 2;
        const mid2Y = 8 + Math.sin(ca) * crLen * 0.21;
        ctx.lineTo(mid1X, mid1Y);
        ctx.lineTo(mid2X, mid2Y);
        ctx.lineTo(Math.cos(ca) * crLen, 8 + Math.sin(ca) * crLen * 0.3);
        ctx.stroke();
        // Branch cracks
        if (chargePct > 0.75 && ci % 2 === 0) {
          const branchA = ca + 0.4;
          ctx.beginPath();
          ctx.moveTo(mid1X, mid1Y);
          ctx.lineTo(mid1X + Math.cos(branchA) * 8, mid1Y + Math.sin(branchA) * 3);
          ctx.stroke();
        }
      }
      // Rune symbols on ground
      if (chargePct > 0.8) {
        ctx.strokeStyle = `rgba(255,200,80,${(chargePct - 0.8) * 1.5})`;
        ctx.lineWidth = 0.8;
        for (let ri = 0; ri < 6; ri++) {
          const ra = ri * PI2 / 6 + time * 0.5;
          const rx = Math.cos(ra) * (ringR * 0.85);
          const ry = 8 + Math.sin(ra) * (ringR * 0.3);
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(ra);
          ctx.beginPath();
          ctx.moveTo(-3, -3); ctx.lineTo(0, -5); ctx.lineTo(3, -3);
          ctx.lineTo(2, 0); ctx.lineTo(3, 3); ctx.lineTo(0, 5); ctx.lineTo(-3, 3);
          ctx.closePath(); ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Orbiting charge particles
    const cpCount = Math.floor(chargePct * 12);
    for (let ci = 0; ci < cpCount; ci++) {
      const ca = time * (3 + chargePct * 5) + ci * PI2 / cpCount;
      const cr = 15 + chargePct * 18 + Math.sin(time * 6 + ci) * 4;
      const cpx = Math.cos(ca) * cr;
      const cpy = Math.sin(ca) * cr * 0.4;
      const cpSize = 1.5 + chargePct * 2;
      // Particle trail
      for (let ti = 0; ti < 5; ti++) {
        const tca = ca - ti * 0.15;
        const tcr = cr - ti * 0.5;
        const tcx = Math.cos(tca) * tcr;
        const tcy = Math.sin(tca) * tcr * 0.4;
        ctx.fillStyle = `rgba(255,${200 + ci * 4},${80 + ci * 8},${(0.4 - ti * 0.07) * chargePct})`;
        ctx.beginPath(); ctx.arc(tcx, tcy, cpSize * (1 - ti * 0.15), 0, PI2); ctx.fill();
      }
      // Core particle
      ctx.fillStyle = `rgba(255,${220 + ci * 3},${120 + ci * 5},${0.8})`;
      ctx.beginPath(); ctx.arc(cpx, cpy, cpSize, 0, PI2); ctx.fill();
      // Particle glow
      const cpGlow = ctx.createRadialGradient(cpx, cpy, 0, cpx, cpy, cpSize * 5);
      cpGlow.addColorStop(0, `rgba(255,230,120,0.3)`);
      cpGlow.addColorStop(1, 'rgba(255,220,100,0)');
      ctx.fillStyle = cpGlow;
      ctx.fillRect(cpx - cpSize * 5, cpy - cpSize * 5, cpSize * 10, cpSize * 10);
    }
  }

  // ==========================================
  // 3. LEGS (6 legs, 3 segments each, tripod gait with IK)
  // ==========================================
  const legPhase = p.walkFrame;
  const legPositions = [
    { side: -1, yOff: -7, group: 0, len: 1.0, name: 'FL' },
    { side: 1,  yOff: -7, group: 1, len: 1.0, name: 'FR' },
    { side: -1, yOff: 0,  group: 1, len: 1.15, name: 'ML' },
    { side: 1,  yOff: 0,  group: 0, len: 1.15, name: 'MR' },
    { side: -1, yOff: 7,  group: 0, len: 0.95, name: 'RL' },
    { side: 1,  yOff: 7,  group: 1, len: 0.95, name: 'RR' },
  ];

  for (let li = 0; li < legPositions.length; li++) {
    const leg = legPositions[li];
    const phase = leg.group === 0 ? Math.sin(legPhase) : Math.sin(legPhase + PI);
    const liftAmt = moving ? Math.max(0, phase) * 4.5 : 0;
    const strideAmt = moving ? phase * 5.5 * leg.len : 0;
    const baseX = leg.side * 9;
    const baseY = leg.yOff;
    const targetX = baseX + leg.side * 18 * leg.len + strideAmt * 0.4;
    const targetY = baseY + 10 - liftAmt;

    // Coxa (first segment)
    const coxaLen = 6 * leg.len;
    const coxaAngle = Math.atan2(targetY - baseY, targetX - baseX);
    const coxaEndX = baseX + Math.cos(coxaAngle) * coxaLen;
    const coxaEndY = baseY + Math.sin(coxaAngle) * coxaLen * 0.5;

    // Femur (second segment)
    const femurLen = 8.5 * leg.len;
    const femurAngle = Math.atan2(targetY - coxaEndY, targetX - coxaEndX);
    const femurEndX = coxaEndX + Math.cos(femurAngle) * femurLen;
    const femurEndY = coxaEndY + Math.sin(femurAngle) * femurLen * 0.6 - liftAmt * 0.3;

    // Tarsus (third segment)
    const tarsusEndX = targetX;
    const tarsusEndY = targetY;

    // Leg tip shadow on ground
    ctx.fillStyle = `rgba(0,0,0,${0.08 + liftAmt * 0.005})`;
    ctx.beginPath(); ctx.arc(tarsusEndX + 1, tarsusEndY + 10 - liftAmt * 0.3, 2.5 - liftAmt * 0.15, 0, PI2); ctx.fill();

    ctx.lineCap = 'round';

    // Coxa segment (thickest) with gradient
    const coxaGrad = ctx.createLinearGradient(baseX, baseY, coxaEndX, coxaEndY);
    coxaGrad.addColorStop(0, damaged ? '#3a2510' : '#4a3018');
    coxaGrad.addColorStop(1, damaged ? '#4a2a18' : '#5a3820');
    ctx.strokeStyle = coxaGrad;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(baseX + leg.side * 3, baseY - 1.5, coxaEndX, coxaEndY);
    ctx.stroke();
    // Coxa highlight (top edge)
    ctx.strokeStyle = `rgba(${baseR + 40},${baseG + 20},${baseB + 10},0.15)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY - 1.5);
    ctx.quadraticCurveTo(baseX + leg.side * 3, baseY - 3, coxaEndX, coxaEndY - 1.5);
    ctx.stroke();

    // Femur segment (medium) with gradient
    const femGrad = ctx.createLinearGradient(coxaEndX, coxaEndY, femurEndX, femurEndY);
    femGrad.addColorStop(0, damaged ? '#4a2a18' : '#5a3a20');
    femGrad.addColorStop(1, damaged ? '#5a3220' : '#6a4228');
    ctx.strokeStyle = femGrad;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(coxaEndX, coxaEndY);
    ctx.quadraticCurveTo(
      (coxaEndX + femurEndX) / 2 + leg.side * 2.5,
      (coxaEndY + femurEndY) / 2 - 2.5,
      femurEndX, femurEndY
    );
    ctx.stroke();
    // Femur highlight
    ctx.strokeStyle = `rgba(${baseR + 30},${baseG + 15},${baseB + 5},0.12)`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(coxaEndX, coxaEndY - 1);
    ctx.quadraticCurveTo(
      (coxaEndX + femurEndX) / 2 + leg.side * 2,
      (coxaEndY + femurEndY) / 2 - 3.5,
      femurEndX, femurEndY - 1
    );
    ctx.stroke();

    // Tibia/Tarsus segment (thinnest) with gradient
    const tibGrad = ctx.createLinearGradient(femurEndX, femurEndY, tarsusEndX, tarsusEndY);
    tibGrad.addColorStop(0, damaged ? '#5a3a20' : '#6a4a28');
    tibGrad.addColorStop(1, damaged ? '#4a3018' : '#5a3a20');
    ctx.strokeStyle = tibGrad;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(femurEndX, femurEndY);
    ctx.quadraticCurveTo(
      (femurEndX + tarsusEndX) / 2,
      (femurEndY + tarsusEndY) / 2 + 1.5,
      tarsusEndX, tarsusEndY
    );
    ctx.stroke();

    // Hair-like spines on femur and tibia (5-7 tiny lines)
    ctx.strokeStyle = `rgba(90,60,30,${damaged ? 0.15 : 0.25})`;
    ctx.lineWidth = 0.4;
    for (let si = 0; si < 5; si++) {
      const st = 0.15 + si * 0.18;
      const spx = lerp(coxaEndX, femurEndX, st);
      const spy = lerp(coxaEndY, femurEndY, st);
      const spLen = 2 + Math.sin(si * 1.3) * 0.8;
      ctx.beginPath();
      ctx.moveTo(spx, spy);
      ctx.lineTo(spx + leg.side * spLen, spy - spLen);
      ctx.stroke();
    }
    for (let si = 0; si < 3; si++) {
      const st = 0.2 + si * 0.3;
      const spx = lerp(femurEndX, tarsusEndX, st);
      const spy = lerp(femurEndY, tarsusEndY, st);
      ctx.beginPath();
      ctx.moveTo(spx, spy);
      ctx.lineTo(spx + leg.side * 1.5, spy - 2);
      ctx.stroke();
    }

    // Joint spheres (ball-and-socket appearance)
    // Coxa-femur joint
    const jGrad1 = ctx.createRadialGradient(coxaEndX - 0.5, coxaEndY - 0.5, 0, coxaEndX, coxaEndY, 2.5);
    jGrad1.addColorStop(0, '#7a5a35');
    jGrad1.addColorStop(0.5, '#5a4025');
    jGrad1.addColorStop(1, '#3a2a15');
    ctx.fillStyle = jGrad1;
    ctx.beginPath(); ctx.arc(coxaEndX, coxaEndY, 2.5, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.arc(coxaEndX - 0.6, coxaEndY - 0.6, 0.9, 0, PI2); ctx.fill();

    // Femur-tarsus joint
    const jGrad2 = ctx.createRadialGradient(femurEndX - 0.3, femurEndY - 0.3, 0, femurEndX, femurEndY, 2);
    jGrad2.addColorStop(0, '#7a5a35');
    jGrad2.addColorStop(0.5, '#6a5030');
    jGrad2.addColorStop(1, '#4a3520');
    ctx.fillStyle = jGrad2;
    ctx.beginPath(); ctx.arc(femurEndX, femurEndY, 2, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath(); ctx.arc(femurEndX - 0.3, femurEndY - 0.3, 0.7, 0, PI2); ctx.fill();

    // Tiny claws at tip (2 curved hooks with metallic shading)
    for (let ci = 0; ci < 2; ci++) {
      const clawDir = ci === 0 ? leg.side : -leg.side * 0.5;
      const clawGrad = ctx.createLinearGradient(tarsusEndX, tarsusEndY, tarsusEndX + clawDir * 2, tarsusEndY + 3);
      clawGrad.addColorStop(0, '#2a1808');
      clawGrad.addColorStop(0.5, '#4a3018');
      clawGrad.addColorStop(1, '#1a0a04');
      ctx.strokeStyle = clawGrad;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(tarsusEndX, tarsusEndY);
      ctx.quadraticCurveTo(tarsusEndX + clawDir * 1.8, tarsusEndY + 1.2, tarsusEndX + clawDir * 2.2, tarsusEndY + 3);
      ctx.stroke();
      // Claw tip highlight
      ctx.fillStyle = 'rgba(200,180,140,0.2)';
      ctx.beginPath(); ctx.arc(tarsusEndX + clawDir * 2.2, tarsusEndY + 3, 0.5, 0, PI2); ctx.fill();
    }

    // Footstep dust when leg strikes ground
    if (moving && liftAmt < 0.3 && phase < -0.85) {
      for (let di = 0; di < 4; di++) {
        const dx = tarsusEndX + (Math.random() - 0.5) * 8;
        const dy = tarsusEndY + 1 + Math.random() * 4;
        const ds = 1 + Math.random() * 2.5;
        const dustAlpha = 0.08 + Math.random() * 0.06;
        ctx.fillStyle = `rgba(140,120,80,${dustAlpha})`;
        ctx.beginPath(); ctx.arc(dx, dy, ds, 0, PI2); ctx.fill();
      }
    }
  }

  // ==========================================
  // 4. ABDOMEN (rear body section)
  // ==========================================
  const abdBreath = 1 + breath * 0.025;
  const abdW = 12.5 * abdBreath;
  const abdH = 14.5 * abdBreath;

  // Abdomen base gradient (deep 3D shading)
  const abdGrad = ctx.createRadialGradient(-4, -1, 1, 3, 7, abdH + 3);
  abdGrad.addColorStop(0, `rgb(${baseR + 35},${baseG + 25},${baseB + 12})`);
  abdGrad.addColorStop(0.15, `rgb(${baseR + 15},${baseG + 8},${baseB + 3})`);
  abdGrad.addColorStop(0.4, `rgb(${baseR},${baseG},${baseB})`);
  abdGrad.addColorStop(0.65, `rgb(${baseR - 25},${baseG - 20},${baseB - 12})`);
  abdGrad.addColorStop(0.85, `rgb(${baseR - 55},${baseG - 45},${baseB - 22})`);
  abdGrad.addColorStop(1, `rgb(${baseR - 85},${baseG - 65},${baseB - 30})`);
  ctx.fillStyle = abdGrad;
  ctx.beginPath(); ctx.ellipse(0, 3, abdW, abdH, 0, 0, PI2); ctx.fill();

  // Abdomen outline
  ctx.strokeStyle = 'rgba(40,25,10,0.45)';
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(0, 3, abdW, abdH, 0, 0, PI2); ctx.stroke();

  // Segment lines (6 horizontal bands with curvature and alternating shading)
  for (let i = 0; i < 6; i++) {
    const segY = -6 + i * 3.5;
    const segProgress = (i + 1) / 7;
    const segW = abdW * Math.sin(segProgress * PI) * 0.95;

    // Alternating segment shading
    if (i % 2 === 0) {
      ctx.fillStyle = `rgba(${baseR - 10},${baseG - 8},${baseB - 5},0.08)`;
      ctx.beginPath();
      ctx.moveTo(-segW, segY);
      ctx.quadraticCurveTo(0, segY + 1.5, segW, segY);
      ctx.lineTo(segW, segY + 3);
      ctx.quadraticCurveTo(0, segY + 4.5, -segW, segY + 3);
      ctx.closePath(); ctx.fill();
    }

    // Segment line
    ctx.strokeStyle = `rgba(50,35,15,${0.22 + i * 0.03})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-segW, segY);
    ctx.quadraticCurveTo(-segW * 0.3, segY + 1.3, 0, segY + 1);
    ctx.quadraticCurveTo(segW * 0.3, segY + 0.6, segW, segY);
    ctx.stroke();
  }

  // Surface texture dots (chitin microstructure)
  ctx.fillStyle = 'rgba(60,40,20,0.06)';
  for (let dy = -10; dy < 12; dy += 2.5) {
    for (let dx = -9; dx < 9; dx += 2.5) {
      const off = (Math.floor(dy / 2.5) % 2) * 1.25;
      const ddx = dx + off;
      const distFromCenter = Math.hypot(ddx, dy - 3) / Math.max(abdW, abdH);
      if (distFromCenter < 0.85) {
        ctx.beginPath(); ctx.arc(ddx, dy, 0.4, 0, PI2); ctx.fill();
      }
    }
  }

  // Spiracle marks (breathing holes along sides)
  for (let si = 0; si < 4; si++) {
    const spY = -4 + si * 3.5;
    for (let ss = -1; ss <= 1; ss += 2) {
      const spX = ss * (abdW * 0.8 * Math.sin((si + 1) / 5 * PI));
      ctx.fillStyle = `rgba(30,15,5,${0.2 + Math.sin(time * 2 + si) * 0.05})`;
      ctx.beginPath(); ctx.ellipse(spX, spY, 1.2, 0.6, ss * 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(60,40,20,0.1)';
      ctx.beginPath(); ctx.ellipse(spX, spY, 0.6, 0.3, ss * 0.3, 0, PI2); ctx.fill();
    }
  }

  // Subsurface scattering hint (warm edge glow)
  ctx.fillStyle = `rgba(${baseR + 60},${baseG + 40},${baseB + 25},0.06)`;
  ctx.beginPath(); ctx.ellipse(0, 3, abdW + 2.5, abdH + 2.5, 0, 0, PI2); ctx.fill();

  // Iridescent sheen (multi-band rainbow shift)
  const iriAngle = facing * PI / 2;
  for (let band = 0; band < 4; band++) {
    const bandShift = Math.sin(iriAngle + time * 0.3 + band * 0.8);
    const bandY = -6 + band * 5;
    const bandW = abdW * Math.sin((band + 1) / 5 * PI) * 0.9;
    const bandAlpha = 0.04 + Math.abs(bandShift) * 0.03;
    const r = clamp(130 + bandShift * 50 + band * 15, 60, 240);
    const g = clamp(160 + bandShift * 25 - band * 5, 60, 240);
    const b = clamp(200 - bandShift * 35 + band * 10, 60, 240);
    ctx.fillStyle = `rgba(${r},${g},${b},${bandAlpha})`;
    ctx.beginPath(); ctx.ellipse(0, bandY, bandW, 3, 0, 0, PI2); ctx.fill();
  }

  // Damage cracks on carapace
  if (damaged) {
    ctx.strokeStyle = `rgba(60,30,10,${0.4 + (critical ? 0.3 : 0)})`;
    ctx.lineWidth = critical ? 1.3 : 0.9;
    // Main crack
    ctx.beginPath();
    ctx.moveTo(-3, -7); ctx.lineTo(-1, -3); ctx.lineTo(-4, 1); ctx.lineTo(-2, 5); ctx.lineTo(-3, 8);
    ctx.stroke();
    // Branch crack
    ctx.beginPath(); ctx.moveTo(-1, -3); ctx.lineTo(2, -1); ctx.lineTo(5, 1); ctx.stroke();
    // Second branch
    ctx.beginPath(); ctx.moveTo(-4, 1); ctx.lineTo(-6, 3); ctx.lineTo(-5, 6); ctx.stroke();
    if (critical) {
      ctx.strokeStyle = 'rgba(255,100,50,0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-3, -7); ctx.lineTo(-1, -3); ctx.lineTo(-4, 1); ctx.stroke();
      // Glowing inner damage
      ctx.fillStyle = 'rgba(255,120,40,0.08)';
      ctx.beginPath(); ctx.ellipse(-2, -1, 5, 4, 0, 0, PI2); ctx.fill();
    }
  }

  // ==========================================
  // 5. THORAX (middle section)
  // ==========================================
  const thoraxGrad = ctx.createRadialGradient(-2, -11, 1, 2, -7, 9);
  thoraxGrad.addColorStop(0, `rgb(${baseR + 20},${baseG + 12},${baseB + 6})`);
  thoraxGrad.addColorStop(0.4, `rgb(${baseR - 5},${baseG - 8},${baseB - 3})`);
  thoraxGrad.addColorStop(0.8, `rgb(${baseR - 35},${baseG - 28},${baseB - 14})`);
  thoraxGrad.addColorStop(1, `rgb(${baseR - 55},${baseG - 42},${baseB - 20})`);
  ctx.fillStyle = thoraxGrad;
  ctx.beginPath(); ctx.ellipse(0, -9, 8.5, 6.5, 0, 0, PI2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,25,10,0.35)';
  ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.ellipse(0, -9, 8.5, 6.5, 0, 0, PI2); ctx.stroke();

  // Thorax cross-hatch texture
  ctx.strokeStyle = `rgba(60,40,20,0.1)`;
  ctx.lineWidth = 0.35;
  for (let tx = -6; tx <= 6; tx += 2.5) {
    ctx.beginPath(); ctx.moveTo(tx, -14); ctx.lineTo(tx + 2, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tx + 5, -14); ctx.lineTo(tx - 1, -4); ctx.stroke();
  }

  // Wing attachment points
  for (let ws = -1; ws <= 1; ws += 2) {
    ctx.fillStyle = `rgba(${baseR - 20},${baseG - 15},${baseB - 8},0.4)`;
    ctx.beginPath(); ctx.arc(ws * 7, -9, 1.8, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.arc(ws * 7 - 0.3, -9.3, 0.7, 0, PI2); ctx.fill();
  }

  // ==========================================
  // 6. ELYTRA (wing covers with hexagonal texture)
  // ==========================================
  const elytraOpen = moving ? Math.sin(time * 8) * 2.5 * speedRatio : 0;
  const elytraBreath = 1 + breath * 0.012;
  const iriShiftE = Math.sin(facing * 1.57 + time * 0.5) * 25;

  for (let side = -1; side <= 1; side += 2) {
    ctx.save();
    ctx.translate(side * (-1 - elytraOpen * 0.6), -4);

    // Wing case shape (bezier curves)
    const eGrad = ctx.createRadialGradient(side * -3, -4, 0.5, side * 2, 3, 14);
    const eR = clamp(baseR + 25 + iriShiftE * side, 55, 235);
    const eG = clamp(baseG + 12 - iriShiftE * 0.3 * side, 35, 185);
    const eB = clamp(baseB + iriShiftE * 0.5 * side, 15, 135);
    eGrad.addColorStop(0, `rgb(${eR + 10},${eG + 5},${eB + 3})`);
    eGrad.addColorStop(0.2, `rgb(${eR},${eG},${eB})`);
    eGrad.addColorStop(0.5, `rgb(${eR - 25},${eG - 20},${eB - 10})`);
    eGrad.addColorStop(0.8, `rgb(${eR - 50},${eG - 40},${eB - 20})`);
    eGrad.addColorStop(1, `rgb(${eR - 75},${eG - 55},${eB - 28})`);
    ctx.fillStyle = eGrad;

    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.bezierCurveTo(side * -12, -10, side * -13, 5, side * -5.5, 9.5);
    ctx.bezierCurveTo(side * -2, 10.5, 0, 9.5, 0, 9.5);
    ctx.lineTo(0, -11);
    ctx.fill();

    ctx.strokeStyle = 'rgba(40,25,10,0.35)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Hexagonal chitin microstructure
    ctx.strokeStyle = `rgba(80,55,20,0.1)`;
    ctx.lineWidth = 0.25;
    for (let hy = -10; hy < 9; hy += 2.2) {
      for (let hx = side === -1 ? -12 : 0; side === -1 ? hx < 0 : hx < 12; hx += 2.2) {
        const off = (Math.floor(hy / 2.2) % 2) * 1.1;
        const hcx = hx + off;
        const distFromCenter = Math.hypot(hcx - side * -3, hy) / 11;
        if (distFromCenter < 1.05) {
          ctx.beginPath();
          for (let hi = 0; hi < 6; hi++) {
            const ha = hi * PI2 / 6;
            const px = hcx + Math.cos(ha) * 1.0;
            const py = hy + Math.sin(ha) * 1.0;
            if (hi === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
          // Per-facet iridescent tint
          const facetHue = Math.sin(time * 0.4 + hcx * 0.5 + hy * 0.3) * 20;
          const facetAlpha = 0.03 + Math.sin(time * 0.6 + hcx + hy) * 0.015;
          ctx.fillStyle = `rgba(${clamp(140 + facetHue, 80, 220)},${clamp(160 - facetHue * 0.5, 80, 220)},${clamp(180 + facetHue * 0.8, 80, 220)},${facetAlpha})`;
          ctx.fill();
        }
      }
    }

    // Main specular highlight streak
    const specAlpha = 0.22 + Math.sin(time * 0.8 + side) * 0.06;
    const specGrad = ctx.createLinearGradient(side * -8, -7, side * -2, -2);
    specGrad.addColorStop(0, `rgba(255,245,210,0)`);
    specGrad.addColorStop(0.3, `rgba(255,245,210,${specAlpha})`);
    specGrad.addColorStop(0.7, `rgba(255,245,210,${specAlpha * 0.6})`);
    specGrad.addColorStop(1, `rgba(255,245,210,0)`);
    ctx.fillStyle = specGrad;
    ctx.beginPath(); ctx.ellipse(side * -5, -4.5, 5, 2.5, side * -0.4, 0, PI2); ctx.fill();

    // Secondary smaller highlight
    ctx.fillStyle = `rgba(255,250,230,${specAlpha * 0.35})`;
    ctx.beginPath(); ctx.ellipse(side * -3, 1, 2.2, 1.3, side * -0.2, 0, PI2); ctx.fill();

    // Edge trim highlight
    ctx.strokeStyle = `rgba(255,240,200,0.12)`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.bezierCurveTo(side * -11, -9, side * -12, 4, side * -5, 9);
    ctx.stroke();

    ctx.restore();
  }

  // ==========================================
  // 7. GOSSAMER WINGS (underneath elytra)
  // ==========================================
  if (moving && elytraOpen > 0.5) {
    const wingBuzz = Math.sin(time * 45) * 0.5;
    const wingAlpha = clamp(elytraOpen / 3, 0, 0.3);
    for (let ws = -1; ws <= 1; ws += 2) {
      ctx.save();
      ctx.translate(ws * -2, -6);
      ctx.scale(1, 0.7 + wingBuzz * 0.1);

      // Wing membrane
      const wingGrad = ctx.createLinearGradient(0, -4, ws * -18, 6);
      wingGrad.addColorStop(0, `rgba(200,220,240,${wingAlpha})`);
      wingGrad.addColorStop(0.5, `rgba(180,210,235,${wingAlpha * 0.7})`);
      wingGrad.addColorStop(1, `rgba(160,200,230,${wingAlpha * 0.3})`);
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.bezierCurveTo(ws * -16, -9, ws * -19, 7, ws * -6, 11);
      ctx.bezierCurveTo(ws * -2, 12, 0, 8, 0, 4);
      ctx.fill();

      // Iridescent shimmer on wings
      const wingIri = ctx.createLinearGradient(0, -4, ws * -15, 5);
      wingIri.addColorStop(0, `rgba(${200 + Math.sin(time) * 30},${150 + Math.cos(time * 0.7) * 30},${220 + Math.sin(time * 1.3) * 30},${wingAlpha * 0.3})`);
      wingIri.addColorStop(1, `rgba(180,220,255,0)`);
      ctx.fillStyle = wingIri;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.bezierCurveTo(ws * -16, -9, ws * -19, 7, ws * -6, 11);
      ctx.bezierCurveTo(ws * -2, 12, 0, 8, 0, 4);
      ctx.fill();

      // Vein network (main + cross veins)
      ctx.strokeStyle = `rgba(140,160,180,${wingAlpha * 0.9})`;
      ctx.lineWidth = 0.35;
      // Main vein
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.quadraticCurveTo(ws * -8, -5, ws * -15, 1);
      ctx.stroke();
      // Secondary vein
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.quadraticCurveTo(ws * -7, -1, ws * -14, 5);
      ctx.stroke();
      // Tertiary vein
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(ws * -5, 3, ws * -10, 8);
      ctx.stroke();
      // Cross veins
      for (let vi = 0; vi < 6; vi++) {
        const vt = 0.15 + vi * 0.14;
        const vx = lerp(0, ws * -15, vt);
        const vy = lerp(-2, 1, vt);
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.lineTo(vx + ws * -1.5, vy + 5 + vi * 0.5);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  // ==========================================
  // 8. HEAD (compound eyes, mandibles, antennae)
  // ==========================================
  const headBob = moving ? Math.sin(time * 5) * 0.6 : 0;
  const headY = -16 + headBob;

  // Head shape (gradient)
  const headGrad = ctx.createRadialGradient(-2, headY - 2, 0.5, 1, headY + 2, 10);
  headGrad.addColorStop(0, `rgb(${baseR + 25},${baseG + 18},${baseB + 10})`);
  headGrad.addColorStop(0.3, `rgb(${baseR + 5},${baseG + 2},${baseB})`);
  headGrad.addColorStop(0.7, `rgb(${baseR - 20},${baseG - 15},${baseB - 8})`);
  headGrad.addColorStop(1, `rgb(${baseR - 50},${baseG - 40},${baseB - 20})`);
  ctx.fillStyle = headGrad;
  ctx.beginPath(); ctx.ellipse(0, headY, 7.5, 6.5, 0, 0, PI2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,25,10,0.4)';
  ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.ellipse(0, headY, 7.5, 6.5, 0, 0, PI2); ctx.stroke();

  // Head texture dots
  ctx.fillStyle = 'rgba(60,40,20,0.05)';
  for (let dy = -5; dy < 5; dy += 2) {
    for (let dx = -5; dx < 5; dx += 2) {
      if (Math.hypot(dx, dy) < 5.5) {
        ctx.beginPath(); ctx.arc(dx, headY + dy, 0.3, 0, PI2); ctx.fill();
      }
    }
  }

  // Palps (small mouth appendages)
  for (let ps = -1; ps <= 1; ps += 2) {
    ctx.strokeStyle = '#4a3018';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ps * 1.5, headY + 5);
    ctx.quadraticCurveTo(ps * 2.5, headY + 6.5, ps * 2, headY + 7.5);
    ctx.stroke();
    ctx.fillStyle = '#5a3a20';
    ctx.beginPath(); ctx.arc(ps * 2, headY + 7.5, 0.6, 0, PI2); ctx.fill();
  }

  // ==========================================
  // 8a. COMPOUND EYES (many hexagonal facets)
  // ==========================================
  for (let eyeSide = -1; eyeSide <= 1; eyeSide += 2) {
    const eyeX = eyeSide * 4.8;
    const eyeY = headY - 1.5;
    const eyeR = 3.8;

    // Eye base
    const eyeBase = ctx.createRadialGradient(eyeX, eyeY, 0, eyeX, eyeY, eyeR);
    eyeBase.addColorStop(0, '#1a1005');
    eyeBase.addColorStop(0.5, '#120a03');
    eyeBase.addColorStop(1, '#0a0502');
    ctx.fillStyle = eyeBase;
    ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR, 0, PI2); ctx.fill();

    // Individual hexagonal facets
    const facetR = 0.72;
    for (let fy = -3; fy <= 3; fy += 1.2) {
      for (let fx = -3; fx <= 3; fx += 1.2) {
        const off = (Math.floor(fy / 1.2) % 2) * 0.6;
        const fcx = fx + off;
        const fDist = Math.hypot(fcx, fy);
        if (fDist < eyeR - 0.4) {
          const facetBright = 35 + hashf(Math.floor(fx * 10), Math.floor(fy * 10)) * 65;
          const facetGreen = facetBright + 25 + Math.sin(time * 2.2 + fx * 0.8 + fy * 0.6) * 12;
          const facetBlue = facetBright * 0.3 + Math.sin(time * 1.5 + fx + fy * 2) * 8;
          ctx.fillStyle = `rgb(${clamp(facetBright, 20, 120)},${clamp(facetGreen, 40, 160)},${clamp(facetBlue, 10, 80)})`;
          ctx.beginPath();
          for (let hi = 0; hi < 6; hi++) {
            const ha = hi * PI2 / 6;
            const hpx = eyeX + fcx + Math.cos(ha) * facetR;
            const hpy = eyeY + fy + Math.sin(ha) * facetR;
            if (hi === 0) ctx.moveTo(hpx, hpy); else ctx.lineTo(hpx, hpy);
          }
          ctx.closePath(); ctx.fill();
          // Facet border
          ctx.strokeStyle = 'rgba(10,5,0,0.15)';
          ctx.lineWidth = 0.15;
          ctx.stroke();
        }
      }
    }

    // Eye specular highlight (main)
    const eyeSpec = ctx.createRadialGradient(eyeX - eyeSide * 0.8, eyeY - 1.2, 0, eyeX - eyeSide * 0.8, eyeY - 1.2, 2);
    eyeSpec.addColorStop(0, 'rgba(255,255,255,0.35)');
    eyeSpec.addColorStop(0.5, 'rgba(255,255,255,0.1)');
    eyeSpec.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = eyeSpec;
    ctx.fillRect(eyeX - 3, eyeY - 3.5, 6, 5);

    // Eye rim light
    ctx.strokeStyle = `rgba(${100 + orbR},${180 + orbG},${80 + orbB},0.18)`;
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR, 0, PI2); ctx.stroke();

    // Eye glow (subtle ambient)
    const eyeGlow = ctx.createRadialGradient(eyeX, eyeY, eyeR, eyeX, eyeY, eyeR + 3);
    eyeGlow.addColorStop(0, `rgba(80,160,60,0.06)`);
    eyeGlow.addColorStop(1, 'rgba(80,160,60,0)');
    ctx.fillStyle = eyeGlow;
    ctx.fillRect(eyeX - eyeR - 3, eyeY - eyeR - 3, (eyeR + 3) * 2, (eyeR + 3) * 2);

    // Damaged eye
    if (critical && eyeSide === 1) {
      ctx.strokeStyle = 'rgba(200,50,30,0.6)';
      ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(eyeX - 2.5, eyeY - 2.5); ctx.lineTo(eyeX + 2.5, eyeY + 2.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(eyeX + 2, eyeY - 2); ctx.lineTo(eyeX - 1, eyeY + 2); ctx.stroke();
    }
  }

  // ==========================================
  // 8b. ANTENNAE (segmented, curling)
  // ==========================================
  const antSway = Math.sin(time * 2.5) * 3;
  const dirOffset = facing === 2 ? -3 : facing === 3 ? 3 : 0;
  const antUp = facing === 1 ? -4 : facing === 0 ? 2 : 0;

  for (let as = -1; as <= 1; as += 2) {
    const antBaseX = as * 3.5;
    const antBaseY = headY - 5.5;

    // 8 segments along the antenna
    let prevX = antBaseX, prevY = antBaseY;
    const segCount = 8;
    for (let si = 0; si < segCount; si++) {
      const t = (si + 1) / segCount;
      const sway = antSway * t * t;
      const segX = antBaseX + as * (t * 10 + sway * 0.5) + dirOffset * t;
      const segY = antBaseY - t * 14 + antUp * t + Math.sin(time * 3 + as + si * 0.5) * t * 2;

      // Segment line with thickness gradient
      const segThick = 1.6 - t * 1.1;
      const segColor = damaged ? `rgba(58,37,16,${0.8 - t * 0.3})` : `rgba(90,58,32,${0.9 - t * 0.3})`;
      ctx.strokeStyle = segColor;
      ctx.lineWidth = segThick;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(segX, segY);
      ctx.stroke();

      // Segment joint
      if (si > 0 && si < segCount - 1) {
        ctx.fillStyle = `rgba(106,74,40,${0.6 - t * 0.2})`;
        ctx.beginPath(); ctx.arc(segX, segY, segThick * 0.5 + 0.3, 0, PI2); ctx.fill();
      }

      prevX = segX;
      prevY = segY;
    }

    // Tip glow (sensory organ)
    const tipGlow = ctx.createRadialGradient(prevX, prevY, 0, prevX, prevY, 6);
    tipGlow.addColorStop(0, `rgba(${180 + orbR},${200 + orbG},${100 + orbB},0.4)`);
    tipGlow.addColorStop(0.4, `rgba(${180 + orbR},${200 + orbG},${100 + orbB},0.12)`);
    tipGlow.addColorStop(1, 'rgba(180,200,100,0)');
    ctx.fillStyle = tipGlow;
    ctx.fillRect(prevX - 6, prevY - 6, 12, 12);
    ctx.fillStyle = `rgba(${210 + orbR},${230 + orbG},${130 + orbB},0.7)`;
    ctx.beginPath(); ctx.arc(prevX, prevY, 1.4, 0, PI2); ctx.fill();

    // Bent antenna (low HP)
    if (damaged && as === -1) {
      const bendX = antBaseX + as * 5 + dirOffset * 0.5;
      const bendY = antBaseY - 7 + antUp * 0.5;
      ctx.strokeStyle = 'rgba(90,60,30,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bendX, bendY);
      ctx.lineTo(bendX + as * 2, bendY + 5);
      ctx.stroke();
    }
  }

  // ==========================================
  // 8c. MANDIBLES (serrated, animated)
  // ==========================================
  const mandibleOpen = p.attacking ? Math.sin(time * 15) * 4.5 + 4.5 : 1 + Math.sin(time * 1.5) * 0.5;
  const mandY = headY + 4.5;

  for (let ms = -1; ms <= 1; ms += 2) {
    // Main mandible shape
    const mandGrad = ctx.createLinearGradient(ms * 2, mandY, ms * (3 + mandibleOpen), mandY + 5);
    mandGrad.addColorStop(0, '#3a2010');
    mandGrad.addColorStop(0.5, '#4a2818');
    mandGrad.addColorStop(1, '#2a1508');
    ctx.strokeStyle = mandGrad;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ms * 2, mandY);
    ctx.quadraticCurveTo(ms * (3.5 + mandibleOpen * 0.5), mandY + 2.5, ms * (2.5 + mandibleOpen), mandY + 5);
    ctx.stroke();

    // Inner mandible fill (thicker, darker)
    ctx.strokeStyle = '#1a0a04';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ms * 2.2, mandY + 0.3);
    ctx.quadraticCurveTo(ms * (3.3 + mandibleOpen * 0.4), mandY + 2.3, ms * (2.3 + mandibleOpen * 0.9), mandY + 4.5);
    ctx.stroke();

    // Serrated inner edge (3-4 tiny teeth)
    ctx.strokeStyle = 'rgba(60,30,10,0.4)';
    ctx.lineWidth = 0.5;
    for (let ti = 0; ti < 4; ti++) {
      const tt = 0.2 + ti * 0.2;
      const tx = lerp(ms * 2.2, ms * (2.5 + mandibleOpen), tt);
      const ty = lerp(mandY + 0.5, mandY + 5, tt);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - ms * 1.2, ty + 0.8);
      ctx.stroke();
    }

    // Mandible tip
    ctx.fillStyle = '#2a1808';
    ctx.beginPath(); ctx.arc(ms * (2.5 + mandibleOpen), mandY + 5, 1.2, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(200,180,140,0.15)';
    ctx.beginPath(); ctx.arc(ms * (2.5 + mandibleOpen) - ms * 0.3, mandY + 4.5, 0.4, 0, PI2); ctx.fill();
  }

  // ==========================================
  // 9. RIM LIGHT + SPECULAR + EFFECTS
  // ==========================================
  // Rim light (bright edge highlight)
  ctx.strokeStyle = 'rgba(255,240,200,0.14)';
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.ellipse(0, 3, abdW + 0.5, abdH + 0.5, 0, -0.9, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, headY, 8, 7, 0, -1.3, -0.1); ctx.stroke();

  // Main specular highlight
  const mainSpec = ctx.createRadialGradient(-3, -2, 0, -3, -2, 6);
  mainSpec.addColorStop(0, 'rgba(255,248,225,0.14)');
  mainSpec.addColorStop(0.5, 'rgba(255,248,225,0.05)');
  mainSpec.addColorStop(1, 'rgba(255,248,225,0)');
  ctx.fillStyle = mainSpec;
  ctx.beginPath(); ctx.ellipse(-3, -1, 6, 3.5, -0.3, 0, PI2); ctx.fill();

  // Attack effects
  if (p.attacking) {
    const atkProgress = p.attackTimer;
    if (atkProgress < 0.18) {
      // Impact spark shower
      const sparkCount = 12;
      for (let si = 0; si < sparkCount; si++) {
        const sa = time * 20 + si * PI2 / sparkCount;
        const sr = 8 + atkProgress * 55;
        const spx = Math.cos(sa) * sr;
        const spy = headY + 5 + Math.sin(sa) * sr * 0.6;
        const sparkSize = 1.8 - atkProgress * 8;
        if (sparkSize > 0.2) {
          ctx.fillStyle = `rgba(255,${200 + si * 5},${80 + si * 12},${0.7 - atkProgress * 3})`;
          ctx.beginPath(); ctx.arc(spx, spy, sparkSize, 0, PI2); ctx.fill();
          // Spark glow
          ctx.fillStyle = `rgba(255,220,100,${(0.3 - atkProgress * 1.2) * 0.5})`;
          ctx.beginPath(); ctx.arc(spx, spy, sparkSize * 2.5, 0, PI2); ctx.fill();
        }
      }
      // Motion lines
      ctx.strokeStyle = `rgba(255,220,150,${0.35 - atkProgress * 1.5})`;
      ctx.lineWidth = 1.2;
      for (let mi = 0; mi < 5; mi++) {
        const mx = (mi - 2) * 5;
        ctx.beginPath(); ctx.moveTo(mx, headY - 2); ctx.lineTo(mx, headY - 12 - atkProgress * 35); ctx.stroke();
      }
    }
  }

  // Charge energy sphere
  if (p.chargePower > 0) {
    const cp = clamp(p.chargePower, 0, 1);
    const sphereR = 5 + cp * 16;
    const sphereY = headY - 9 - cp * 6;
    // Outer glow
    const sGlow = ctx.createRadialGradient(0, sphereY, 0, 0, sphereY, sphereR * 2.5);
    sGlow.addColorStop(0, `rgba(${200 + orbR},${180 + orbG},${100 + orbB},${cp * 0.35})`);
    sGlow.addColorStop(0.3, `rgba(${200 + orbR},${180 + orbG},${100 + orbB},${cp * 0.15})`);
    sGlow.addColorStop(0.7, `rgba(200,180,100,${cp * 0.04})`);
    sGlow.addColorStop(1, 'rgba(200,180,100,0)');
    ctx.fillStyle = sGlow;
    ctx.fillRect(-sphereR * 2.5, sphereY - sphereR * 2.5, sphereR * 5, sphereR * 5);
    // Core sphere gradient
    const coreGrad = ctx.createRadialGradient(0, sphereY, 0, 0, sphereY, sphereR);
    coreGrad.addColorStop(0, `rgba(255,255,245,${cp * 0.85})`);
    coreGrad.addColorStop(0.3, `rgba(255,${210 + orbG},${110 + orbB},${cp * 0.65})`);
    coreGrad.addColorStop(0.7, `rgba(220,${170 + orbG},${70 + orbB},${cp * 0.3})`);
    coreGrad.addColorStop(1, 'rgba(200,150,60,0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath(); ctx.arc(0, sphereY, sphereR, 0, PI2); ctx.fill();
    // Inner swirl pattern
    if (cp > 0.3) {
      ctx.strokeStyle = `rgba(255,255,220,${(cp - 0.3) * 0.3})`;
      ctx.lineWidth = 0.6;
      for (let swi = 0; swi < 3; swi++) {
        const swa = time * 4 + swi * PI2 / 3;
        ctx.beginPath();
        for (let swt = 0; swt < 20; swt++) {
          const t = swt / 20;
          const angle = swa + t * PI * 2;
          const r = t * sphereR * 0.8;
          const px = Math.cos(angle) * r;
          const py = sphereY + Math.sin(angle) * r * 0.5;
          if (swt === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
    // Electric arcs
    if (cp > 0.5) {
      ctx.strokeStyle = `rgba(255,255,210,${(cp - 0.5) * 0.65})`;
      ctx.lineWidth = 0.9;
      for (let ai = 0; ai < 6; ai++) {
        const aa = time * 8 + ai * PI2 / 6;
        const ar = sphereR * 0.85;
        ctx.beginPath();
        ctx.moveTo(Math.cos(aa) * ar * 0.3, sphereY + Math.sin(aa) * ar * 0.3);
        const midA = aa + 0.5;
        const jitterX = Math.sin(time * 18 + ai * 3) * 4;
        const jitterY = Math.cos(time * 15 + ai * 2) * 2;
        ctx.lineTo(Math.cos(midA) * ar * 0.6 + jitterX, sphereY + Math.sin(midA) * ar * 0.6 + jitterY);
        ctx.lineTo(Math.cos(aa + 1) * ar, sphereY + Math.sin(aa + 1) * ar);
        ctx.stroke();
      }
    }
  }

  // Damage flash
  if (p.invincible > 0 && p.invincible < 0.5) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,100,80,${p.invincible * 0.35})`;
    ctx.beginPath(); ctx.ellipse(0, 0, 18, 20, 0, 0, PI2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // Critical HP warning particles
  if (critical) {
    for (let ci = 0; ci < 5; ci++) {
      const ca = time * 2 + ci * 1.3;
      const cx = Math.sin(ca) * 14;
      const cy = -5 + Math.cos(ca * 0.7) * 10;
      const cSize = 1.5 + Math.sin(time * 5 + ci) * 0.8;
      ctx.fillStyle = `rgba(255,60,30,${0.25 + Math.sin(time * 4 + ci) * 0.12})`;
      ctx.beginPath(); ctx.arc(cx, cy, cSize, 0, PI2); ctx.fill();
      // Particle glow
      ctx.fillStyle = `rgba(255,40,20,0.08)`;
      ctx.beginPath(); ctx.arc(cx, cy, cSize * 3, 0, PI2); ctx.fill();
    }
  }

  // Speed lines when moving fast
  if (moving && speedRatio > 1.5) {
    ctx.strokeStyle = `rgba(255,255,255,${(speedRatio - 1.5) * 0.08})`;
    ctx.lineWidth = 0.5;
    const moveDir = facing === 0 ? 1 : facing === 1 ? -1 : 0;
    const moveDirX = facing === 2 ? -1 : facing === 3 ? 1 : 0;
    for (let sli = 0; sli < 4; sli++) {
      const slx = (sli - 1.5) * 7 - moveDirX * 15;
      const sly = (sli - 1.5) * 3 - moveDir * 15;
      ctx.beginPath();
      ctx.moveTo(slx, sly);
      ctx.lineTo(slx - moveDirX * 12, sly - moveDir * 12);
      ctx.stroke();
    }
  }

  ctx.restore();
}

// ============================================================
// MEGA-DETAILED ENEMY RENDERING
// ============================================================

function renderNPCs() {
  for (const npc of G.entities) {
    if (npc.type !== 'npc') continue;
    const sx = npc.x - G.camera.x, sy = npc.y - G.camera.y;
    const bob = Math.sin(G.time * 2 + npc.x * 0.1) * 1.5;

    ctx.save();
    ctx.translate(sx, sy + bob);

    // 3-layer directional shadow
    const nShX = LIGHT_DIR_X * 8;
    const nShY = LIGHT_DIR_Y * 6;
    const nShGrad = ctx.createRadialGradient(nShX, 12 - bob + nShY, 1, nShX, 12 - bob + nShY, 22);
    nShGrad.addColorStop(0, 'rgba(0,0,0,0.18)');
    nShGrad.addColorStop(0.6, 'rgba(0,0,0,0.06)');
    nShGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nShGrad;
    ctx.beginPath(); ctx.ellipse(nShX, 12 - bob + nShY, 22, 7, 0.1, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(1, 11 - bob, 13, 5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(0, 10 - bob, 7, 2.5, 0, 0, PI2); ctx.fill();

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
  const PI2 = Math.PI * 2;
  const PI = Math.PI;
  for (const e of G.enemies) {
    const sx = e.x - G.camera.x, sy = e.y - G.camera.y;
    if (sx < -90 || sx > canvas.width + 90 || sy < -90 || sy > canvas.height + 90) continue;

    const flash = e.flashTimer > 0;
    const hpRatio = e.hp / e.maxHp;
    const bob = Math.sin(G.time * 2.5 + e.x * 0.1) * 1.5;
    const breath = 1 + Math.sin(G.time * 3 + e.y * 0.1) * 0.04;
    const sz = e.size * breath;
    const isLarge = e.size >= 13;
    const time = G.time;
    const enraged = hpRatio < 0.3;

    // Type classification
    const tn = (e.type || '').toLowerCase();
    const isSpider = tn.includes('spider') || tn.includes('scorpion') || tn.includes('tick') || tn.includes('mite');
    const isBeetle = tn.includes('beetle') || tn.includes('scarab') || tn.includes('weevil');
    const isFlying = tn.includes('fly') || tn.includes('moth') || tn.includes('butterfly') || tn.includes('bee') || tn.includes('wasp') || tn.includes('dragonfly');
    const isWorm = tn.includes('worm') || tn.includes('caterpillar') || tn.includes('centipede') || tn.includes('millipede');
    const isArmored = isBeetle || tn.includes('shell') || tn.includes('armor');
    const isFast = e.speed > 80;

    ctx.save();
    ctx.translate(sx, sy + bob);
    if (enraged) {
      ctx.translate(Math.sin(time * 15 + e.x) * 2, Math.cos(time * 12 + e.y) * 1);
    }

    // 3-layer directional shadow
    const shadowPulse = enraged ? 1 + Math.sin(time * 6) * 0.12 : 1;
    const eShadowX = LIGHT_DIR_X * sz * 0.5;
    const eShadowY = LIGHT_DIR_Y * sz * 0.3;
    const eShadowGrad = ctx.createRadialGradient(eShadowX + 2, sz + 5 - bob + eShadowY, 1, eShadowX + 2, sz + 5 - bob + eShadowY, sz * 1.6 * shadowPulse);
    eShadowGrad.addColorStop(0, 'rgba(0,0,0,0.22)');
    eShadowGrad.addColorStop(0.6, 'rgba(0,0,0,0.08)');
    eShadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = eShadowGrad;
    ctx.beginPath(); ctx.ellipse(eShadowX + 2, sz + 5 - bob + eShadowY, sz * 1.6 * shadowPulse, sz * 0.5, 0.08, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(1, sz + 2 - bob, sz * 0.9, sz * 0.3, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(0, sz + 1 - bob, sz * 0.5, sz * 0.15, 0, 0, PI2); ctx.fill();

    // Threat aura
    if (enraged) {
      const auraR = sz * 2.5 + Math.sin(time * 4) * 5;
      const auraGrad = ctx.createRadialGradient(0, 0, sz * 0.5, 0, 0, auraR);
      auraGrad.addColorStop(0, 'rgba(255,30,10,0.08)');
      auraGrad.addColorStop(0.5, 'rgba(255,30,10,0.03)');
      auraGrad.addColorStop(1, 'rgba(255,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.fillRect(-auraR, -auraR, auraR * 2, auraR * 2);
      // Pulsing rings
      for (let ri = 0; ri < 3; ri++) {
        const rr = sz * 1.5 + ri * 6 + Math.sin(time * 5 + ri) * 3;
        ctx.strokeStyle = `rgba(255,40,20,${0.08 - ri * 0.02})`;
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.arc(0, 0, rr, 0, PI2); ctx.stroke();
      }
    }

    // Legs
    const legCount = isSpider ? 8 : isWorm ? 0 : 6;
    const legPhaseE = time * 3 + e.x;
    for (let li = 0; li < legCount; li++) {
      const side = li % 2 === 0 ? -1 : 1;
      const yIdx = Math.floor(li / 2);
      const yOff = -sz * 0.5 + yIdx * (sz / Math.max(1, Math.floor(legCount / 2) - 1));
      const group = li % 2;
      const phase = group === 0 ? Math.sin(legPhaseE + li) : Math.sin(legPhaseE + li + PI);
      const liftAmt = e.moving ? Math.max(0, phase) * 3 : 0;
      const baseX = side * sz * 0.6;
      const baseY = yOff;
      const targetX = baseX + side * sz * 1.2;
      const targetY = baseY + sz * 0.5 - liftAmt;
      const midX = (baseX + targetX) / 2 + side * 2;
      const midY = (baseY + targetY) / 2 - 3;

      // Leg with 2 segments
      ctx.strokeStyle = e.color || '#4a3a2a';
      ctx.lineWidth = isLarge ? 2 : 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.quadraticCurveTo(midX, midY - 1, midX, midY); ctx.stroke();
      ctx.lineWidth = isLarge ? 1.5 : 1;
      ctx.beginPath(); ctx.moveTo(midX, midY); ctx.lineTo(targetX, targetY); ctx.stroke();

      // Joint
      ctx.fillStyle = e.color || '#5a4a3a';
      ctx.beginPath(); ctx.arc(midX, midY, isLarge ? 1.5 : 1, 0, PI2); ctx.fill();
      // Claw
      ctx.strokeStyle = '#2a1a0a';
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(targetX, targetY); ctx.lineTo(targetX + side * 1.5, targetY + 1.5); ctx.stroke();
    }

    // Body segments for worms
    if (isWorm) {
      for (let si = 0; si < 5; si++) {
        const segY = -sz + si * sz * 0.5;
        const segSz = sz * (0.8 + Math.sin(si * 0.5) * 0.15);
        const segColor = e.color || '#6a5a4a';
        ctx.fillStyle = segColor;
        ctx.beginPath(); ctx.ellipse(Math.sin(time * 2 + si) * 2, segY, segSz * 0.8, segSz * 0.5, 0, 0, PI2); ctx.fill();
      }
    }

    // Main body (non-worm)
    if (!isWorm) {
      // Parse color
      let cr = 100, cg = 80, cb = 60;
      if (e.color) {
        const c = (e.color || '').replace('#', '');
        if (c.length >= 6) {
          cr = parseInt(c.substring(0, 2), 16) || 100;
          cg = parseInt(c.substring(2, 4), 16) || 80;
          cb = parseInt(c.substring(4, 6), 16) || 60;
        }
      }

      // Body shape varies by type
      if (isArmored) {
        // Armored: plates
        const bodyGrad = ctx.createRadialGradient(-2, -sz * 0.1, 1, 2, sz * 0.2, sz);
        bodyGrad.addColorStop(0, `rgb(${cr + 30},${cg + 20},${cb + 10})`);
        bodyGrad.addColorStop(0.4, `rgb(${cr},${cg},${cb})`);
        bodyGrad.addColorStop(0.8, `rgb(${cr - 30},${cg - 25},${cb - 15})`);
        bodyGrad.addColorStop(1, `rgb(${cr - 50},${cg - 40},${cb - 20})`);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.9, sz, 0, 0, PI2); ctx.fill();
        // Armor plates
        ctx.strokeStyle = `rgba(${cr - 30},${cg - 25},${cb - 15},0.4)`;
        ctx.lineWidth = 0.6;
        for (let pi = 0; pi < 4; pi++) {
          const py = -sz * 0.5 + pi * sz * 0.35;
          const pw = sz * 0.8 * Math.sin((pi + 1) / 5 * PI);
          ctx.beginPath(); ctx.moveTo(-pw, py); ctx.quadraticCurveTo(0, py + 1.5, pw, py); ctx.stroke();
        }
      } else if (isFast) {
        // Sleek teardrop
        const bodyGrad = ctx.createRadialGradient(-1, -sz * 0.2, 1, 1, sz * 0.1, sz);
        bodyGrad.addColorStop(0, `rgb(${cr + 25},${cg + 15},${cb + 8})`);
        bodyGrad.addColorStop(0.5, `rgb(${cr},${cg},${cb})`);
        bodyGrad.addColorStop(1, `rgb(${cr - 40},${cg - 30},${cb - 15})`);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.moveTo(0, -sz * 1.1);
        ctx.bezierCurveTo(-sz * 0.6, -sz * 0.3, -sz * 0.7, sz * 0.5, 0, sz);
        ctx.bezierCurveTo(sz * 0.7, sz * 0.5, sz * 0.6, -sz * 0.3, 0, -sz * 1.1);
        ctx.fill();
      } else {
        // Default organic body
        const bodyGrad = ctx.createRadialGradient(-2, -sz * 0.15, 1, 2, sz * 0.15, sz + 2);
        bodyGrad.addColorStop(0, `rgb(${cr + 25},${cg + 15},${cb + 8})`);
        bodyGrad.addColorStop(0.3, `rgb(${cr},${cg},${cb})`);
        bodyGrad.addColorStop(0.7, `rgb(${cr - 25},${cg - 20},${cb - 10})`);
        bodyGrad.addColorStop(1, `rgb(${cr - 45},${cg - 35},${cb - 18})`);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.75, sz, 0, 0, PI2); ctx.fill();
      }

      // Body outline
      ctx.strokeStyle = `rgba(${cr - 50},${cg - 40},${cb - 25},0.35)`;
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.75, sz, 0, 0, PI2); ctx.stroke();

      // Rim light
      ctx.strokeStyle = `rgba(${cr + 50},${cg + 40},${cb + 25},0.1)`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.76, sz + 0.5, 0, -1, 0.5); ctx.stroke();

      // Specular
      ctx.fillStyle = `rgba(255,250,230,0.1)`;
      ctx.beginPath(); ctx.ellipse(-sz * 0.2, -sz * 0.3, sz * 0.3, sz * 0.2, -0.3, 0, PI2); ctx.fill();

      // Segment texture
      ctx.strokeStyle = `rgba(${cr - 20},${cg - 15},${cb - 10},0.15)`;
      ctx.lineWidth = 0.4;
      for (let si = 0; si < 3; si++) {
        const sy2 = -sz * 0.4 + si * sz * 0.4;
        const sw = sz * 0.65 * Math.sin((si + 1) / 4 * PI);
        ctx.beginPath(); ctx.moveTo(-sw, sy2); ctx.quadraticCurveTo(0, sy2 + 1, sw, sy2); ctx.stroke();
      }

      // Eyes tracking player
      const dirToPlayer = G.player ? Math.atan2(G.player.y - e.y, G.player.x - e.x) : 0;
      for (let eSide = -1; eSide <= 1; eSide += 2) {
        const eyeBaseX = eSide * sz * 0.4;
        const eyeBaseY = -sz * 0.6;
        const eyeTrackX = Math.cos(dirToPlayer) * 1;
        const eyeTrackY = Math.sin(dirToPlayer) * 0.5;
        const eyeSize = isLarge ? 2.5 : 1.8;

        // Eye socket
        ctx.fillStyle = '#0a0505';
        ctx.beginPath(); ctx.arc(eyeBaseX, eyeBaseY, eyeSize, 0, PI2); ctx.fill();
        // Iris
        const irisColor = enraged ? `rgb(255,60,30)` : `rgb(${cr + 50},${cg + 80},${cb})`;
        ctx.fillStyle = irisColor;
        ctx.beginPath(); ctx.arc(eyeBaseX + eyeTrackX, eyeBaseY + eyeTrackY, eyeSize * 0.65, 0, PI2); ctx.fill();
        // Pupil
        const pupilW = isSpider || enraged ? eyeSize * 0.15 : eyeSize * 0.3;
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.ellipse(eyeBaseX + eyeTrackX, eyeBaseY + eyeTrackY, pupilW, eyeSize * 0.4, 0, 0, PI2); ctx.fill();
        // Highlight
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath(); ctx.arc(eyeBaseX - 0.5, eyeBaseY - 0.5, eyeSize * 0.25, 0, PI2); ctx.fill();
        // Eye glow
        const eyeGlow = ctx.createRadialGradient(eyeBaseX, eyeBaseY, eyeSize, eyeBaseX, eyeBaseY, eyeSize * 2.5);
        eyeGlow.addColorStop(0, enraged ? 'rgba(255,40,20,0.12)' : `rgba(${cr + 50},${cg + 80},${cb},0.06)`);
        eyeGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = eyeGlow;
        ctx.fillRect(eyeBaseX - eyeSize * 3, eyeBaseY - eyeSize * 3, eyeSize * 6, eyeSize * 6);
      }

      // Mouth / mandibles (large enemies)
      if (isLarge || isSpider) {
        const mandOpen = e.attacking ? 3 + Math.sin(time * 12) * 2 : 1;
        for (let ms = -1; ms <= 1; ms += 2) {
          ctx.strokeStyle = `rgb(${cr - 40},${cg - 30},${cb - 20})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(ms * 1, -sz * 0.3);
          ctx.quadraticCurveTo(ms * (2 + mandOpen), -sz * 0.15, ms * (1.5 + mandOpen), -sz * 0.05 + 2);
          ctx.stroke();
        }
      }

      // Wings for flying types
      if (isFlying) {
        const wingBuzz = Math.sin(time * 30 + e.x) * 3;
        for (let ws = -1; ws <= 1; ws += 2) {
          ctx.fillStyle = `rgba(${cr + 60},${cg + 60},${cb + 80},0.15)`;
          ctx.beginPath();
          ctx.moveTo(ws * 2, -sz * 0.3);
          ctx.bezierCurveTo(ws * sz * 1.5, -sz * 0.8 + wingBuzz, ws * sz * 1.2, -sz * 0.1, ws * 3, sz * 0.2);
          ctx.fill();
          // Wing veins
          ctx.strokeStyle = `rgba(${cr + 40},${cg + 40},${cb + 60},0.08)`;
          ctx.lineWidth = 0.3;
          ctx.beginPath(); ctx.moveTo(ws * 2, -sz * 0.3); ctx.lineTo(ws * sz, -sz * 0.5 + wingBuzz * 0.5); ctx.stroke();
        }
      }

      // Spines for spiky types
      if (tn.includes('thorn') || tn.includes('spike') || tn.includes('hornet') || tn.includes('wasp')) {
        for (let spi = 0; spi < 6; spi++) {
          const spa = spi * PI2 / 6 + 0.3;
          const spx = Math.cos(spa) * sz * 0.7;
          const spy = Math.sin(spa) * sz * 0.7;
          const spLen = sz * 0.4;
          ctx.strokeStyle = `rgb(${cr - 20},${cg - 15},${cb - 10})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(spx, spy);
          ctx.lineTo(spx + Math.cos(spa) * spLen, spy + Math.sin(spa) * spLen);
          ctx.stroke();
        }
      }

      // Stinger for bee/wasp/scorpion
      if (tn.includes('bee') || tn.includes('wasp') || tn.includes('scorpion')) {
        ctx.strokeStyle = '#2a1a0a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, sz * 0.9);
        ctx.quadraticCurveTo(2, sz * 1.3, 0, sz * 1.5);
        ctx.stroke();
        ctx.fillStyle = '#1a0a04';
        ctx.beginPath(); ctx.arc(0, sz * 1.5, 1, 0, PI2); ctx.fill();
      }
    }

    // Enraged flames
    if (enraged) {
      for (let fi = 0; fi < 10; fi++) {
        const fa = time * 5 + fi * 0.6;
        const fx = Math.sin(fa + fi) * sz * 0.6;
        const fy = -sz * 0.5 - fi * 1.5 - Math.abs(Math.sin(fa * 2)) * 5;
        const fSize = 2 + Math.sin(fa * 3) * 1.5;
        const flameGrad = ctx.createRadialGradient(fx, fy, 0, fx, fy, fSize);
        flameGrad.addColorStop(0, `rgba(255,${200 - fi * 15},${50 - fi * 5},0.5)`);
        flameGrad.addColorStop(1, 'rgba(255,100,0,0)');
        ctx.fillStyle = flameGrad;
        ctx.fillRect(fx - fSize, fy - fSize, fSize * 2, fSize * 2);
      }
    }

    // Attack telegraph
    if (e.attacking) {
      ctx.strokeStyle = `rgba(255,100,50,${0.15 + Math.sin(time * 10) * 0.1})`;
      ctx.lineWidth = 0.8;
      for (let mi = 0; mi < 3; mi++) {
        const mx = (mi - 1) * 5;
        const my = -sz - 3 - mi * 3;
        ctx.beginPath(); ctx.moveTo(mx, -sz); ctx.lineTo(mx, my); ctx.stroke();
      }
    }

    // Flash damage
    if (flash) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.ellipse(0, 0, sz, sz, 0, 0, PI2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // 3D beveled health bar (shown when damaged)
    if (hpRatio < 1) {
      const barW = sz * 2.5;
      const barH = 4;
      const barX = -barW / 2;
      const barY = -sz - 12;

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(barX + 1, barY + 1, barW, barH);
      // Background
      ctx.fillStyle = '#1a0a05';
      ctx.fillRect(barX, barY, barW, barH);
      // Fill gradient
      const fillW = barW * hpRatio;
      const fillGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
      const hpR = enraged ? 255 : clamp(255 - hpRatio * 200, 0, 255);
      const hpG = clamp(hpRatio * 255, 0, 255);
      fillGrad.addColorStop(0, `rgb(${hpR + 30},${hpG + 30},20)`);
      fillGrad.addColorStop(0.5, `rgb(${hpR},${hpG},10)`);
      fillGrad.addColorStop(1, `rgb(${hpR - 30},${hpG - 20},5)`);
      ctx.fillStyle = fillGrad;
      ctx.fillRect(barX, barY, fillW, barH);
      // Shine sweep
      const shineX = barX + ((time * 30) % (barW + 10)) - 5;
      const shineGrad = ctx.createLinearGradient(shineX - 3, 0, shineX + 3, 0);
      shineGrad.addColorStop(0, 'rgba(255,255,255,0)');
      shineGrad.addColorStop(0.5, 'rgba(255,255,255,0.15)');
      shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shineGrad;
      ctx.fillRect(barX, barY, fillW, barH);
      // Border
      ctx.strokeStyle = '#3a2a1a';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(barX, barY, barW, barH);
      // Top bevel
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath(); ctx.moveTo(barX + 1, barY + 1); ctx.lineTo(barX + barW - 1, barY + 1); ctx.stroke();
      // Tick marks
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 0.5;
      for (let ti = 1; ti < 4; ti++) {
        const tx = barX + barW * ti / 4;
        ctx.beginPath(); ctx.moveTo(tx, barY); ctx.lineTo(tx, barY + barH); ctx.stroke();
      }
    }

    ctx.restore();
  }
}

// ============================================================
// UTILITY
// ============================================================
function lightenColor(hex, amt) {
  let c = (hex || '#888888').replace('#', '');
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  const r = clamp((parseInt(c.substring(0, 2), 16) || 0) + amt, 0, 255);
  const g = clamp((parseInt(c.substring(2, 4), 16) || 0) + amt, 0, 255);
  const b = clamp((parseInt(c.substring(4, 6), 16) || 0) + amt, 0, 255);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// ============================================================
// MEGA-DETAILED BOSS RENDERING (cinematic presence)
// ============================================================
function renderBoss() {
  const b = G.boss;
  if (!b) return;
  const sx = b.x - G.camera.x, sy = b.y - G.camera.y;
  if (sx < -160 || sx > canvas.width + 160 || sy < -160 || sy > canvas.height + 160) return;

  const PI2 = Math.PI * 2;
  const PI = Math.PI;
  const flash = b.flashTimer > 0;
  const hpRatio = b.hp / b.maxHp;
  const stunned = b.phase === 'stunned';
  const phase2 = hpRatio < 0.5;
  const phase3 = hpRatio < 0.25;
  const breath = 1 + Math.sin(G.time * 1.8) * (phase3 ? 0.12 : 0.045);
  const sz = b.size * breath;
  const time = G.time;

  // Parse orb color
  let oc = (b.orbColor || '#ffaa00').replace('#', '');
  if (oc.length === 3) oc = oc[0] + oc[0] + oc[1] + oc[1] + oc[2] + oc[2];
  const ocR = parseInt(oc.substring(0, 2), 16) || 200;
  const ocG = parseInt(oc.substring(2, 4), 16) || 150;
  const ocB = parseInt(oc.substring(4, 6), 16) || 50;

  ctx.save();
  ctx.translate(sx, sy);
  if (phase3 && !stunned) {
    ctx.translate(Math.sin(time * 12) * 2.5, Math.cos(time * 10) * 2);
  }

  // ==========================================
  // 1. 3-LAYER SHADOW WITH GROUND CRACKS
  // ==========================================
  // Outer (directional)
  const bShX = LIGHT_DIR_X * sz * 0.6;
  const bShY = LIGHT_DIR_Y * sz * 0.4;
  const outerS = ctx.createRadialGradient(bShX + 6, sz + 12 + bShY, 2, bShX + 6, sz + 12 + bShY, sz * 2.2);
  outerS.addColorStop(0, 'rgba(0,0,0,0.22)');
  outerS.addColorStop(0.5, 'rgba(0,0,0,0.08)');
  outerS.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = outerS;
  ctx.beginPath(); ctx.ellipse(bShX + 6, sz + 12 + bShY, sz * 2.2, sz * 0.7, 0.1, 0, PI2); ctx.fill();
  // Mid
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(3, sz + 7, sz * 1.5, sz * 0.5, 0.05, 0, PI2); ctx.fill();
  // Core
  const coreS = ctx.createRadialGradient(1, sz + 3, 1, 1, sz + 3, sz * 1.1);
  coreS.addColorStop(0, 'rgba(0,0,0,0.6)');
  coreS.addColorStop(0.7, 'rgba(0,0,0,0.3)');
  coreS.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = coreS;
  ctx.beginPath(); ctx.ellipse(1, sz + 3, sz, sz * 0.35, 0, 0, PI2); ctx.fill();

  // Ground crack network
  if (phase2) {
    const crackIntensity = phase3 ? 0.6 : 0.3;
    ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},${crackIntensity})`;
    ctx.lineWidth = phase3 ? 1.5 : 0.8;
    for (let ci = 0; ci < 14; ci++) {
      const ca = ci * PI2 / 14 + hashf(ci, 0) * 0.4;
      const crLen = sz * 1.2 + hashf(ci, 1) * sz * 0.8;
      ctx.beginPath();
      let cx = 0, cy = sz + 3;
      ctx.moveTo(cx, cy);
      for (let seg = 0; seg < 5; seg++) {
        const t = (seg + 1) / 5;
        cx = Math.cos(ca) * crLen * t + (hashf(ci, seg + 2) - 0.5) * 6;
        cy = sz + 3 + Math.sin(ca) * crLen * t * 0.3 + (hashf(ci, seg + 7) - 0.5) * 4;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      // Branch cracks
      if (ci % 2 === 0) {
        const branchA = ca + (hashf(ci, 20) - 0.5) * 1.2;
        const branchLen = crLen * 0.4;
        const bx = Math.cos(ca) * crLen * 0.5;
        const by = sz + 3 + Math.sin(ca) * crLen * 0.15;
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(branchA) * branchLen, by + Math.sin(branchA) * branchLen * 0.3);
        ctx.stroke();
      }
    }
    // Crack glow
    if (phase3) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},0.15)`;
      ctx.lineWidth = 4;
      for (let ci = 0; ci < 8; ci++) {
        const ca = ci * PI2 / 8;
        const crLen = sz * 0.8;
        ctx.beginPath();
        ctx.moveTo(0, sz + 3);
        ctx.lineTo(Math.cos(ca) * crLen, sz + 3 + Math.sin(ca) * crLen * 0.3);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // Ground pulse rings (phase 2+)
  if (phase2) {
    const ringCount = phase3 ? 4 : 2;
    for (let ri = 0; ri < ringCount; ri++) {
      const rPhase = (time * 2 + ri * 1.5) % 4;
      const rr = sz + rPhase * sz * 0.8;
      const rAlpha = clamp(0.2 - rPhase * 0.05, 0, 0.2);
      ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},${rAlpha})`;
      ctx.lineWidth = 1.5 - rPhase * 0.3;
      ctx.beginPath(); ctx.ellipse(0, sz * 0.5, rr, rr * 0.35, 0, 0, PI2); ctx.stroke();
    }
  }

  // ==========================================
  // 2. BOSS BODY WITH ARMOR PLATES
  // ==========================================
  // Legs (8 for boss)
  const bossLegPhase = time * 1.5;
  for (let li = 0; li < 8; li++) {
    const side = li % 2 === 0 ? -1 : 1;
    const yIdx = Math.floor(li / 2);
    const yOff = -sz * 0.6 + yIdx * (sz * 0.4);
    const phase = li % 2 === 0 ? Math.sin(bossLegPhase + li * 0.8) : Math.sin(bossLegPhase + li * 0.8 + PI);
    const liftAmt = stunned ? 0 : Math.max(0, phase) * 4;
    const baseX = side * sz * 0.6;
    const baseY = yOff;
    const targetX = baseX + side * sz * 1.5;
    const targetY = baseY + sz * 0.4 - liftAmt;
    const midX = (baseX + targetX) / 2 + side * 3;
    const midY = (baseY + targetY) / 2 - 4;

    ctx.strokeStyle = `rgb(${ocR - 60},${ocG - 40},${ocB - 30})`;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.quadraticCurveTo(midX, midY - 2, midX, midY); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(midX, midY); ctx.lineTo(targetX, targetY); ctx.stroke();
    // Joint sphere
    const jGrad = ctx.createRadialGradient(midX - 0.5, midY - 0.5, 0, midX, midY, 2.5);
    jGrad.addColorStop(0, `rgb(${ocR},${ocG},${ocB})`);
    jGrad.addColorStop(1, `rgb(${ocR - 50},${ocG - 40},${ocB - 30})`);
    ctx.fillStyle = jGrad;
    ctx.beginPath(); ctx.arc(midX, midY, 2.5, 0, PI2); ctx.fill();
    // Claws
    ctx.strokeStyle = '#1a0a04';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(targetX, targetY);
    ctx.quadraticCurveTo(targetX + side * 2, targetY + 1, targetX + side * 3, targetY + 3);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(targetX, targetY);
    ctx.lineTo(targetX + side * 1, targetY + 3);
    ctx.stroke();
  }

  // Main body
  const bodyGrad = ctx.createRadialGradient(-3, -sz * 0.1, 2, 3, sz * 0.2, sz + 5);
  bodyGrad.addColorStop(0, `rgb(${ocR + 40},${ocG + 25},${ocB + 15})`);
  bodyGrad.addColorStop(0.2, `rgb(${ocR + 10},${ocG + 5},${ocB})`);
  bodyGrad.addColorStop(0.5, `rgb(${ocR - 20},${ocG - 15},${ocB - 10})`);
  bodyGrad.addColorStop(0.8, `rgb(${ocR - 50},${ocG - 40},${ocB - 25})`);
  bodyGrad.addColorStop(1, `rgb(${ocR - 80},${ocG - 60},${ocB - 35})`);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.9, sz * 1.1, 0, 0, PI2); ctx.fill();

  // Body outline
  ctx.strokeStyle = `rgba(${ocR - 60},${ocG - 50},${ocB - 30},0.5)`;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.9, sz * 1.1, 0, 0, PI2); ctx.stroke();

  // Armor plates (10 around the body)
  for (let pi = 0; pi < 10; pi++) {
    const pa = pi * PI2 / 10 + 0.15;
    const plateX = Math.cos(pa) * sz * 0.65;
    const plateY = Math.sin(pa) * sz * 0.8;
    const plateW = sz * 0.35;
    const plateH = sz * 0.25;
    const plateAngle = pa + PI / 2;

    ctx.save();
    ctx.translate(plateX, plateY);
    ctx.rotate(plateAngle);

    // Plate gradient
    const pGrad = ctx.createLinearGradient(-plateW / 2, -plateH / 2, plateW / 2, plateH / 2);
    pGrad.addColorStop(0, `rgb(${ocR + 20},${ocG + 12},${ocB + 8})`);
    pGrad.addColorStop(0.3, `rgb(${ocR},${ocG},${ocB})`);
    pGrad.addColorStop(0.7, `rgb(${ocR - 25},${ocG - 20},${ocB - 12})`);
    pGrad.addColorStop(1, `rgb(${ocR - 45},${ocG - 35},${ocB - 20})`);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, plateW, plateH, 0, 0, PI2);
    ctx.fill();

    // Plate edge highlight
    ctx.strokeStyle = `rgba(${ocR + 40},${ocG + 30},${ocB + 20},0.2)`;
    ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.ellipse(0, 0, plateW, plateH, 0, -PI, 0); ctx.stroke();
    // Edge shadow
    ctx.strokeStyle = `rgba(${ocR - 60},${ocG - 50},${ocB - 30},0.25)`;
    ctx.beginPath(); ctx.ellipse(0, 0, plateW, plateH, 0, 0, PI); ctx.stroke();

    // Crack damage (more cracks as HP decreases)
    const crackCount = Math.floor((1 - hpRatio) * 4);
    for (let ci = 0; ci < crackCount && ci < 3; ci++) {
      const cx1 = -plateW * 0.3 + hashf(pi, ci) * plateW * 0.6;
      const cy1 = -plateH * 0.3 + hashf(pi, ci + 10) * plateH * 0.6;
      ctx.strokeStyle = `rgba(20,10,5,${0.3 + ci * 0.1})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(cx1, cy1);
      ctx.lineTo(cx1 + (hashf(pi, ci + 20) - 0.5) * plateW * 0.5, cy1 + (hashf(pi, ci + 30) - 0.5) * plateH * 0.5);
      ctx.stroke();
      // Glow through cracks
      if (phase2) {
        ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},${phase3 ? 0.4 : 0.15})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx1, cy1);
        ctx.lineTo(cx1 + (hashf(pi, ci + 20) - 0.5) * plateW * 0.4, cy1 + (hashf(pi, ci + 30) - 0.5) * plateH * 0.4);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // Inner magma/energy glow through body (phase 2+)
  if (phase2) {
    const glowIntensity = phase3 ? 0.25 : 0.1;
    const innerGlow = ctx.createRadialGradient(0, 0, sz * 0.1, 0, 0, sz * 0.9);
    innerGlow.addColorStop(0, `rgba(${ocR},${ocG},${ocB},${glowIntensity + Math.sin(time * 3) * 0.05})`);
    innerGlow.addColorStop(0.5, `rgba(${ocR},${ocG},${ocB},${glowIntensity * 0.4})`);
    innerGlow.addColorStop(1, `rgba(${ocR},${ocG},${ocB},0)`);
    ctx.fillStyle = innerGlow;
    ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.85, sz, 0, 0, PI2); ctx.fill();
  }

  // Orbiting energy particles
  const orbCount = phase3 ? 16 : phase2 ? 12 : 8;
  const orbSpeed = phase3 ? 3.5 : phase2 ? 2.5 : 1.5;
  for (let oi = 0; oi < orbCount; oi++) {
    const oa = time * orbSpeed + oi * PI2 / orbCount;
    const orR = sz * 1.1 + Math.sin(time * 2 + oi) * 5 + oi * 0.5;
    const ox = Math.cos(oa) * orR;
    const oy = Math.sin(oa) * orR * 0.4;
    const oSize = 2.5 + Math.sin(time * 4 + oi) * 1;

    // Trail
    for (let ti = 0; ti < 6; ti++) {
      const toa = oa - ti * 0.12;
      const tor = orR - ti * 0.3;
      const tox = Math.cos(toa) * tor;
      const toy = Math.sin(toa) * tor * 0.4;
      ctx.fillStyle = `rgba(${ocR},${ocG},${ocB},${(0.35 - ti * 0.05)})`;
      ctx.beginPath(); ctx.arc(tox, toy, oSize * (1 - ti * 0.12), 0, PI2); ctx.fill();
    }
    // Core
    ctx.fillStyle = `rgba(${clamp(ocR + 50, 0, 255)},${clamp(ocG + 40, 0, 255)},${clamp(ocB + 30, 0, 255)},0.8)`;
    ctx.beginPath(); ctx.arc(ox, oy, oSize, 0, PI2); ctx.fill();
    // Particle glow
    const pGlow = ctx.createRadialGradient(ox, oy, 0, ox, oy, oSize * 4);
    pGlow.addColorStop(0, `rgba(${ocR},${ocG},${ocB},0.2)`);
    pGlow.addColorStop(1, `rgba(${ocR},${ocG},${ocB},0)`);
    ctx.fillStyle = pGlow;
    ctx.fillRect(ox - oSize * 4, oy - oSize * 4, oSize * 8, oSize * 8);
  }

  // Eyes (large, glowing)
  for (let eSide = -1; eSide <= 1; eSide += 2) {
    const eyeX = eSide * sz * 0.35;
    const eyeY = -sz * 0.65;
    const eyeR = sz * 0.14;

    // Eye socket
    ctx.fillStyle = '#0a0505';
    ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR + 1, 0, PI2); ctx.fill();

    // Eye glow
    const eyeGrad = ctx.createRadialGradient(eyeX, eyeY, 0, eyeX, eyeY, eyeR);
    const eyeBright = phase3 ? 1 : phase2 ? 0.7 : 0.5;
    eyeGrad.addColorStop(0, `rgba(${clamp(ocR + 80, 0, 255)},${clamp(ocG + 60, 0, 255)},${clamp(ocB + 40, 0, 255)},${eyeBright})`);
    eyeGrad.addColorStop(0.5, `rgba(${ocR},${ocG},${ocB},${eyeBright * 0.6})`);
    eyeGrad.addColorStop(1, `rgba(${ocR - 30},${ocG - 20},${ocB - 10},0.1)`);
    ctx.fillStyle = eyeGrad;
    ctx.beginPath(); ctx.arc(eyeX, eyeY, eyeR, 0, PI2); ctx.fill();

    // Pupil (slit)
    ctx.fillStyle = '#000';
    const pupilW = phase3 ? eyeR * 0.1 : eyeR * 0.25;
    ctx.beginPath(); ctx.ellipse(eyeX, eyeY, pupilW, eyeR * 0.7, 0, 0, PI2); ctx.fill();

    // Specular
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.arc(eyeX - eyeR * 0.3, eyeY - eyeR * 0.3, eyeR * 0.2, 0, PI2); ctx.fill();

    // Eye glow aura
    const eGlow = ctx.createRadialGradient(eyeX, eyeY, eyeR, eyeX, eyeY, eyeR * 4);
    eGlow.addColorStop(0, `rgba(${ocR},${ocG},${ocB},${phase3 ? 0.2 : 0.08})`);
    eGlow.addColorStop(1, `rgba(${ocR},${ocG},${ocB},0)`);
    ctx.fillStyle = eGlow;
    ctx.fillRect(eyeX - eyeR * 4, eyeY - eyeR * 4, eyeR * 8, eyeR * 8);

    // Phase 3 eye beams
    if (phase3 && !stunned) {
      const beamDir = G.player ? Math.atan2(G.player.y - b.y, G.player.x - b.x) : 0;
      const beamLen = sz * 2;
      ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},${0.15 + Math.sin(time * 6) * 0.08})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + Math.cos(beamDir) * beamLen, eyeY + Math.sin(beamDir) * beamLen);
      ctx.stroke();
    }
  }

  // ==========================================
  // 3. BOSS-SPECIFIC DETAILS
  // ==========================================
  const bossType = (b.type || '').toLowerCase();

  if (bossType === 'thornclaw') {
    // 4 massive claws
    for (let ci = 0; ci < 4; ci++) {
      const ca = [-0.8, 0.8, -2.3, 2.3][ci];
      const clawX = Math.cos(ca) * sz * 0.9;
      const clawY = Math.sin(ca) * sz * 0.9;
      const clawLen = sz * 0.8;
      ctx.strokeStyle = '#2a4a0a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(clawX, clawY);
      ctx.quadraticCurveTo(clawX + Math.cos(ca) * clawLen * 0.5, clawY + Math.sin(ca) * clawLen * 0.5 - 5,
        clawX + Math.cos(ca) * clawLen, clawY + Math.sin(ca) * clawLen);
      ctx.stroke();
      // Thorns on claw
      for (let ti = 0; ti < 4; ti++) {
        const t = 0.2 + ti * 0.2;
        const tx = lerp(clawX, clawX + Math.cos(ca) * clawLen, t);
        const ty = lerp(clawY, clawY + Math.sin(ca) * clawLen, t);
        ctx.strokeStyle = '#1a3a05';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + 3, ty - 4); ctx.stroke();
      }
      // Poison drip
      const dripPhase = (time * 2 + ci) % 3;
      if (dripPhase < 1.5) {
        const dx = clawX + Math.cos(ca) * clawLen;
        const dy = clawY + Math.sin(ca) * clawLen + dripPhase * 8;
        ctx.fillStyle = `rgba(80,200,30,${0.5 - dripPhase * 0.3})`;
        ctx.beginPath(); ctx.ellipse(dx, dy, 1.5, 2 + dripPhase, 0, 0, PI2); ctx.fill();
      }
    }
    // Vine tendrils from ground
    for (let vi = 0; vi < 8; vi++) {
      const va = vi * PI2 / 8 + time * 0.2;
      const vr = sz * 1.2 + Math.sin(time + vi) * 5;
      ctx.strokeStyle = `rgba(60,140,20,${0.3 + Math.sin(time * 2 + vi) * 0.1})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const vx = Math.cos(va) * vr;
      const vy = sz + Math.sin(va) * vr * 0.3;
      ctx.moveTo(vx, vy);
      ctx.quadraticCurveTo(vx * 0.5, vy - 10 - Math.sin(time + vi) * 5, vx * 0.3, -sz * 0.3);
      ctx.stroke();
      // Leaf on vine
      ctx.fillStyle = 'rgba(80,160,30,0.3)';
      const lx = vx * 0.6, ly = vy * 0.4 - 5;
      ctx.beginPath(); ctx.ellipse(lx, ly, 3, 1.5, va, 0, PI2); ctx.fill();
    }
  } else if (bossType === 'stoneshell') {
    // Rocky texture overlay
    for (let ri = 0; ri < 15; ri++) {
      const rx = (hashf(ri, 50) - 0.5) * sz * 1.4;
      const ry = (hashf(ri, 51) - 0.5) * sz * 1.8;
      if (Math.hypot(rx, ry) < sz * 0.85) {
        ctx.fillStyle = `rgba(120,110,90,${0.1 + hashf(ri, 52) * 0.1})`;
        ctx.beginPath(); ctx.arc(rx, ry, 2 + hashf(ri, 53) * 3, 0, PI2); ctx.fill();
      }
    }
    // Gem deposits
    const gemColors = ['#ff4040', '#40ff40', '#4040ff', '#ffff40', '#ff40ff', '#40ffff'];
    for (let gi = 0; gi < 6; gi++) {
      const ga = gi * PI2 / 6 + 0.5;
      const gx = Math.cos(ga) * sz * 0.5;
      const gy = Math.sin(ga) * sz * 0.6;
      const gSize = 3 + hashf(gi, 60) * 2;
      const gGrad = ctx.createRadialGradient(gx - 0.5, gy - 0.5, 0, gx, gy, gSize);
      gGrad.addColorStop(0, 'rgba(255,255,255,0.6)');
      gGrad.addColorStop(0.3, gemColors[gi]);
      gGrad.addColorStop(1, `rgba(0,0,0,0.3)`);
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.moveTo(gx, gy - gSize); ctx.lineTo(gx + gSize, gy); ctx.lineTo(gx, gy + gSize);
      ctx.lineTo(gx - gSize, gy); ctx.closePath(); ctx.fill();
    }
  } else if (bossType === 'tidejaw') {
    // Bioluminescent markings
    ctx.strokeStyle = `rgba(80,180,255,${0.3 + Math.sin(time * 2) * 0.1})`;
    ctx.lineWidth = 1.5;
    for (let mi = 0; mi < 6; mi++) {
      const my = -sz * 0.6 + mi * sz * 0.25;
      const mw = sz * 0.6 * Math.sin((mi + 1) / 7 * PI);
      ctx.beginPath(); ctx.moveTo(-mw, my); ctx.quadraticCurveTo(0, my + 2, mw, my); ctx.stroke();
    }
    // Water tendrils
    for (let ti = 0; ti < 10; ti++) {
      const ta = ti * PI2 / 10 + time * 0.5;
      const tr = sz * 1.3 + Math.sin(time * 2 + ti) * 5;
      ctx.strokeStyle = `rgba(60,160,220,${0.2 + Math.sin(time + ti) * 0.08})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ta) * sz * 0.8, Math.sin(ta) * sz * 0.8);
      ctx.quadraticCurveTo(Math.cos(ta + 0.3) * tr * 0.7, Math.sin(ta + 0.3) * tr * 0.7,
        Math.cos(ta + 0.5) * tr, Math.sin(ta + 0.5) * tr * 0.4);
      ctx.stroke();
    }
    // Dripping water
    for (let di = 0; di < 5; di++) {
      const dripY = sz * 0.8 + ((time * 30 + di * 7) % 20);
      const dripX = -sz * 0.4 + di * sz * 0.2;
      ctx.fillStyle = `rgba(100,180,240,${0.3 - (dripY - sz * 0.8) * 0.015})`;
      ctx.beginPath(); ctx.ellipse(dripX, dripY, 1, 2, 0, 0, PI2); ctx.fill();
    }
  } else if (bossType === 'sporeblight') {
    // Mushroom cap crown
    const capGrad = ctx.createRadialGradient(0, -sz * 0.7, 2, 0, -sz * 0.7, sz * 0.5);
    capGrad.addColorStop(0, 'rgba(180,60,180,0.4)');
    capGrad.addColorStop(0.5, 'rgba(140,40,140,0.3)');
    capGrad.addColorStop(1, 'rgba(100,20,100,0)');
    ctx.fillStyle = capGrad;
    ctx.beginPath(); ctx.ellipse(0, -sz * 0.7, sz * 0.5, sz * 0.3, 0, 0, PI2); ctx.fill();
    // Spots on cap
    for (let si = 0; si < 8; si++) {
      const sx2 = (hashf(si, 70) - 0.5) * sz * 0.6;
      const sy2 = -sz * 0.7 + (hashf(si, 71) - 0.5) * sz * 0.3;
      ctx.fillStyle = `rgba(255,200,255,${0.15 + Math.sin(time * 3 + si) * 0.05})`;
      ctx.beginPath(); ctx.arc(sx2, sy2, 2 + hashf(si, 72), 0, PI2); ctx.fill();
    }
    // Toxic spore clouds
    for (let spi = 0; spi < 20; spi++) {
      const spa = time * 0.5 + spi * 0.3;
      const spr = sz * 0.8 + spi * 2 + Math.sin(time + spi) * 5;
      const spx = Math.cos(spa) * spr + Math.sin(time * 0.3 + spi) * 8;
      const spy = -sz * 0.3 + Math.sin(spa * 0.5) * sz * 0.5 - spi * 1.5;
      ctx.fillStyle = `rgba(160,80,180,${0.08 + Math.sin(time * 2 + spi) * 0.03})`;
      ctx.beginPath(); ctx.arc(spx, spy, 4 + Math.sin(time + spi) * 2, 0, PI2); ctx.fill();
    }
  } else if (bossType === 'prismfang') {
    // Crystal formations
    for (let ci = 0; ci < 8; ci++) {
      const ca = ci * PI2 / 8 + 0.2;
      const cx = Math.cos(ca) * sz * 0.7;
      const cy = Math.sin(ca) * sz * 0.8;
      const cLen = sz * 0.5 + hashf(ci, 80) * sz * 0.3;
      const cAngle = ca + PI / 4;

      // Crystal body
      const cGrad = ctx.createLinearGradient(cx, cy, cx + Math.cos(cAngle) * cLen, cy + Math.sin(cAngle) * cLen);
      const hue = (ci * 45 + time * 20) % 360;
      cGrad.addColorStop(0, `hsla(${hue},80%,70%,0.5)`);
      cGrad.addColorStop(0.5, `hsla(${hue + 30},80%,50%,0.4)`);
      cGrad.addColorStop(1, `hsla(${hue + 60},80%,30%,0.2)`);
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy);
      ctx.lineTo(cx + Math.cos(cAngle) * cLen, cy + Math.sin(cAngle) * cLen);
      ctx.lineTo(cx + 2, cy);
      ctx.closePath(); ctx.fill();
      // Facet highlight
      ctx.strokeStyle = `hsla(${hue},80%,80%,0.3)`;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    // Prismatic refraction beams
    if (phase2) {
      for (let bi = 0; bi < 5; bi++) {
        const ba = time * 1.5 + bi * PI2 / 5;
        const bLen = sz * 2;
        const hue = (bi * 72 + time * 50) % 360;
        ctx.strokeStyle = `hsla(${hue},90%,60%,${phase3 ? 0.15 : 0.06})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ba) * bLen, Math.sin(ba) * bLen * 0.5);
        ctx.stroke();
      }
    }
  } else if (bossType === 'duskwing') {
    // Massive shadow wings
    const wingFlap = Math.sin(time * 2) * 0.3;
    for (let ws = -1; ws <= 1; ws += 2) {
      ctx.save();
      ctx.translate(ws * sz * 0.3, -sz * 0.3);
      ctx.scale(ws, 1);
      // Wing membrane
      const wingGrad = ctx.createLinearGradient(0, 0, sz * 2, 0);
      wingGrad.addColorStop(0, 'rgba(40,20,60,0.5)');
      wingGrad.addColorStop(0.5, 'rgba(30,10,50,0.35)');
      wingGrad.addColorStop(1, 'rgba(20,5,40,0)');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(sz * 0.5, -sz * 0.8 + wingFlap * sz, sz * 1.5, -sz * 0.4 + wingFlap * sz * 0.5, sz * 2, 0);
      ctx.bezierCurveTo(sz * 1.5, sz * 0.4, sz * 0.5, sz * 0.6, 0, sz * 0.3);
      ctx.fill();
      // Bone structure
      ctx.strokeStyle = 'rgba(60,30,80,0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sz * 0.8, -sz * 0.5 + wingFlap * sz * 0.5, sz * 1.8, -sz * 0.1); ctx.stroke();
      for (let bi = 0; bi < 4; bi++) {
        const t = 0.2 + bi * 0.2;
        const bx = t * sz * 1.8;
        const by = -sz * 0.4 * Math.sin(t * PI) + wingFlap * sz * t * 0.3;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + sz * 0.4); ctx.stroke();
      }
      ctx.restore();
    }
    // Shadow particles dripping
    for (let di = 0; di < 12; di++) {
      const dx = (hashf(di, 90) - 0.5) * sz * 2;
      const dy = -sz * 0.5 + ((time * 15 + di * 5) % (sz * 2));
      ctx.fillStyle = `rgba(30,10,50,${0.3 - dy / (sz * 4)})`;
      ctx.beginPath(); ctx.ellipse(dx, dy, 1.5, 3, 0, 0, PI2); ctx.fill();
    }
    // Dark flame aura
    ctx.globalCompositeOperation = 'multiply';
    const darkAura = ctx.createRadialGradient(0, 0, sz * 0.5, 0, 0, sz * 2);
    darkAura.addColorStop(0, 'rgba(40,20,60,0)');
    darkAura.addColorStop(0.5, `rgba(30,10,50,${phase3 ? 0.15 : 0.05})`);
    darkAura.addColorStop(1, 'rgba(20,5,40,0)');
    ctx.fillStyle = darkAura;
    ctx.fillRect(-sz * 2, -sz * 2, sz * 4, sz * 4);
    ctx.globalCompositeOperation = 'source-over';
  }

  // Stunned stars
  if (stunned) {
    for (let si = 0; si < 6; si++) {
      const sa = time * 3 + si * PI2 / 6;
      const sr = sz * 0.8;
      const starX = Math.cos(sa) * sr;
      const starY = -sz - 8 + Math.sin(sa * 1.5) * 3;
      ctx.fillStyle = `rgba(255,255,100,${0.5 + Math.sin(time * 5 + si) * 0.2})`;
      ctx.beginPath();
      for (let pi = 0; pi < 5; pi++) {
        const a = pi * PI2 / 5 - PI / 2 + time * 2;
        const r1 = 3, r2 = 1.5;
        ctx.lineTo(starX + Math.cos(a) * r1, starY + Math.sin(a) * r1);
        ctx.lineTo(starX + Math.cos(a + PI2 / 10) * r2, starY + Math.sin(a + PI2 / 10) * r2);
      }
      ctx.closePath(); ctx.fill();
    }
  }

  // Flash damage
  if (flash) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 0, sz * 1.1, sz * 1.3, 0, 0, PI2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ==========================================
  // 4. CINEMATIC HEALTH BAR
  // ==========================================
  const barW = Math.min(canvas.width * 0.6, 300);
  const barH = 14;
  const barX = -barW / 2;
  const barY = sz + 25;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(barX + 2, barY + 2, barW, barH + 4);

  // Outer frame (dark)
  ctx.fillStyle = '#1a0a05';
  ctx.fillRect(barX - 3, barY - 3, barW + 6, barH + 10);

  // Inner gold border
  const goldGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
  goldGrad.addColorStop(0, '#c8a040');
  goldGrad.addColorStop(0.5, '#8a6020');
  goldGrad.addColorStop(1, '#c8a040');
  ctx.fillStyle = goldGrad;
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 6);

  // Background
  ctx.fillStyle = '#0a0505';
  ctx.fillRect(barX, barY, barW, barH);

  // Fill
  const fillW = barW * hpRatio;
  const fillGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
  if (phase3) {
    fillGrad.addColorStop(0, `rgb(${clamp(ocR + 60, 0, 255)},${clamp(ocG - 20, 0, 255)},${clamp(ocB - 20, 0, 255)})`);
    fillGrad.addColorStop(0.5, `rgb(${ocR},${clamp(ocG - 40, 0, 255)},${clamp(ocB - 30, 0, 255)})`);
    fillGrad.addColorStop(1, `rgb(${clamp(ocR - 30, 0, 255)},${clamp(ocG - 60, 0, 255)},${clamp(ocB - 40, 0, 255)})`);
  } else if (phase2) {
    fillGrad.addColorStop(0, `rgb(${clamp(ocR + 40, 0, 255)},${clamp(ocG + 20, 0, 255)},${clamp(ocB + 10, 0, 255)})`);
    fillGrad.addColorStop(0.5, `rgb(${ocR},${ocG},${ocB})`);
    fillGrad.addColorStop(1, `rgb(${clamp(ocR - 20, 0, 255)},${clamp(ocG - 15, 0, 255)},${clamp(ocB - 10, 0, 255)})`);
  } else {
    fillGrad.addColorStop(0, `rgb(${clamp(ocR + 50, 0, 255)},${clamp(ocG + 40, 0, 255)},${clamp(ocB + 30, 0, 255)})`);
    fillGrad.addColorStop(0.5, `rgb(${ocR},${ocG},${ocB})`);
    fillGrad.addColorStop(1, `rgb(${clamp(ocR - 30, 0, 255)},${clamp(ocG - 25, 0, 255)},${clamp(ocB - 15, 0, 255)})`);
  }
  ctx.fillStyle = fillGrad;
  ctx.fillRect(barX, barY, fillW, barH);

  // Shine sweep
  const shineX = barX + ((time * 40) % (barW + 20)) - 10;
  const shineGrad = ctx.createLinearGradient(shineX - 5, 0, shineX + 5, 0);
  shineGrad.addColorStop(0, 'rgba(255,255,255,0)');
  shineGrad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shineGrad;
  ctx.fillRect(barX, barY, fillW, barH);

  // Phase markers (diamonds at 50% and 25%)
  for (const pm of [0.5, 0.25]) {
    const pmx = barX + barW * pm;
    ctx.fillStyle = '#c8a040';
    ctx.beginPath();
    ctx.moveTo(pmx, barY - 4); ctx.lineTo(pmx + 3, barY + barH / 2 + 1);
    ctx.lineTo(pmx, barY + barH + 5); ctx.lineTo(pmx - 3, barY + barH / 2 + 1);
    ctx.closePath(); ctx.fill();
  }

  // Boss name
  ctx.fillStyle = `rgb(${ocR},${ocG},${ocB})`;
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText((b.name || 'BOSS').toUpperCase(), 0, barY - 6);
  // Name shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText((b.name || 'BOSS').toUpperCase(), 1, barY - 5);
  // Re-draw over shadow
  ctx.fillStyle = `rgb(${ocR},${ocG},${ocB})`;
  ctx.fillText((b.name || 'BOSS').toUpperCase(), 0, barY - 6);

  // Corner spikes on health bar
  for (let cs = -1; cs <= 1; cs += 2) {
    const csx = cs === -1 ? barX - 3 : barX + barW + 3;
    ctx.fillStyle = '#c8a040';
    ctx.beginPath();
    ctx.moveTo(csx, barY - 3); ctx.lineTo(csx + cs * 5, barY + barH / 2 + 1);
    ctx.lineTo(csx, barY + barH + 5); ctx.closePath(); ctx.fill();
  }

  // Enraged border pulse
  if (phase3) {
    const pulseAlpha = 0.2 + Math.sin(time * 6) * 0.1;
    ctx.strokeStyle = `rgba(255,40,20,${pulseAlpha})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(barX - 4, barY - 4, barW + 8, barH + 12);
  }

  ctx.restore();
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
// Persistent HUD state for animations
// MEGA-DETAILED HUD / UI RENDERING

// MEGA-DETAILED HUD / UI RENDERING

// MEGA-DETAILED HUD / UI RENDERING

// MEGA-ENHANCED HUD / UI RENDERING — Full drop-in replacement
// All original function signatures preserved. Enhancements added after existing draws.

let _hudLastCoins = 0;
let _hudCoinSparkle = 0;
let _hudAreaNameTimer = 0;
let _hudLastAreaId = null;
let _hudDamageFlash = 0;
let _hudLastHp = -1;
let _hudHealGlow = 0;
let _victoryFireworks = [];
// === MEGA enhancement state ===
let _hudTrailDots = [];
let _hudHeartbeatPhase = 0;
let _hudXpSparkles = [];
let _hudLeafParticles = [];
let _hudCoinFaceAngle = 0;
let _hudStatusPulse = 0;
let _hudDialogueInkBlots = null;
let _hudDialogueFibers = null;
let _hudQuillBob = 0;
let _hudMapClouds = null;
let _hudShopCandleFlicker = 0;
let _hudShopHerbSwing = 0;
let _hudInvBookmarkY = 0;
let _gameOverGhostWisps = [];
let _gameOverShards = [];
let _victoryGodRayAngle = 0;
let _victoryTrailSparks = [];
let _victoryTrophyGlow = 0;

// ============================================================
// drawPanel — Multi-layer 3D panel with bevels, inner shadow,
//             ornaments, texture, and mega micro-engraving
// ============================================================
function drawPanel(x, y, w, h, borderColor, bgColor) {
  // Outer drop shadow (3 layers for soft edge)
  for (let si = 3; si >= 1; si--) {
    ctx.fillStyle = `rgba(0,0,0,${0.12 * si})`;
    ctx.fillRect(x + si + 1, y + si + 1, w + (3 - si), h + (3 - si));
  }
  // Main background
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  if (bgColor) {
    ctx.fillStyle = bgColor;
  } else {
    bg.addColorStop(0, 'rgba(18,14,8,0.92)');
    bg.addColorStop(0.3, 'rgba(12,10,6,0.95)');
    bg.addColorStop(0.7, 'rgba(10,8,5,0.95)');
    bg.addColorStop(1, 'rgba(14,11,7,0.92)');
    ctx.fillStyle = bg;
  }
  ctx.fillRect(x, y, w, h);
  // Subtle diagonal crosshatch texture
  ctx.strokeStyle = 'rgba(80,60,30,0.03)';
  ctx.lineWidth = 0.5;
  for (let tx = x; tx < x + w + h; tx += 8) {
    ctx.beginPath();
    ctx.moveTo(tx, y);
    ctx.lineTo(tx - h, y + h);
    ctx.stroke();
  }
  // Outer dark frame
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  // Mid bevel (raised edge)
  ctx.strokeStyle = borderColor || '#8a7a5a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  // Inner light bevel (top + left = light, bottom + right = dark)
  ctx.strokeStyle = 'rgba(255,240,200,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 3, y + h - 3);
  ctx.lineTo(x + 3, y + 3);
  ctx.lineTo(x + w - 3, y + 3);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath();
  ctx.moveTo(x + w - 3, y + 3);
  ctx.lineTo(x + w - 3, y + h - 3);
  ctx.lineTo(x + 3, y + h - 3);
  ctx.stroke();
  // Inner shadow (top)
  const innerShadow = ctx.createLinearGradient(x, y, x, y + 6);
  innerShadow.addColorStop(0, 'rgba(0,0,0,0.12)');
  innerShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerShadow;
  ctx.fillRect(x + 3, y + 3, w - 6, 6);
  // Corner ornament dots (gold rivets)
  const corners = [[x + 4, y + 4], [x + w - 4, y + 4], [x + 4, y + h - 4], [x + w - 4, y + h - 4]];
  for (const [cx2, cy2] of corners) {
    ctx.fillStyle = '#5a4a2a';
    ctx.beginPath(); ctx.arc(cx2, cy2, 2.5, 0, PI2); ctx.fill();
    const rg = ctx.createRadialGradient(cx2 - 0.5, cy2 - 0.5, 0, cx2, cy2, 2);
    rg.addColorStop(0, '#c8b060');
    rg.addColorStop(1, '#6a5a2a');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(cx2, cy2, 1.8, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,180,0.6)';
    ctx.beginPath(); ctx.arc(cx2 - 0.5, cy2 - 0.5, 0.6, 0, PI2); ctx.fill();
  }

  // === MEGA: Micro-engraving pattern on panel surface ===
  ctx.strokeStyle = 'rgba(120,100,60,0.015)';
  ctx.lineWidth = 0.3;
  for (let ey = y + 6; ey < y + h - 6; ey += 5) {
    ctx.beginPath();
    for (let ex = x + 6; ex < x + w - 6; ex += 3) {
      const eOff = Math.sin(ex * 0.4 + ey * 0.3) * 0.6;
      if (ex === x + 6) ctx.moveTo(ex, ey + eOff);
      else ctx.lineTo(ex, ey + eOff);
    }
    ctx.stroke();
  }

  // === MEGA: Dust mote particles floating above panel ===
  const panelT = G.time;
  for (let di = 0; di < 3; di++) {
    const dx = x + w * (0.2 + di * 0.3) + Math.sin(panelT * 0.5 + di * 2.1) * 8;
    const dy = y - 3 + Math.sin(panelT * 0.7 + di * 1.5) * 2;
    const dAlpha = 0.04 + Math.sin(panelT * 1.5 + di) * 0.02;
    ctx.fillStyle = `rgba(200,180,120,${dAlpha})`;
    ctx.beginPath(); ctx.arc(dx, dy, 0.8, 0, PI2); ctx.fill();
  }
}

// ============================================================
// drawOrnateFrame — 5-layer frame with wood grain, golden
//   brackets, theme-colored vines, mega leaves & berries
// ============================================================
function drawOrnateFrame(x, y, w, h, theme) {
  const t = G.time;
  // Layer 1: Deep outer shadow
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x + 4, y + 4, w, h);
  // Layer 2: Main panel background with aged parchment
  const bg = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  bg.addColorStop(0, 'rgba(32,24,14,0.97)');
  bg.addColorStop(0.2, 'rgba(26,19,11,0.98)');
  bg.addColorStop(0.5, 'rgba(22,16,9,0.98)');
  bg.addColorStop(0.8, 'rgba(26,19,11,0.98)');
  bg.addColorStop(1, 'rgba(30,22,13,0.97)');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  // Parchment texture lines (wavy)
  ctx.strokeStyle = 'rgba(100,80,50,0.04)';
  ctx.lineWidth = 0.8;
  for (let yy = y + 10; yy < y + h - 8; yy += 4) {
    ctx.beginPath();
    ctx.moveTo(x + 8, yy);
    for (let xx = x + 8; xx < x + w - 8; xx += 10) {
      ctx.lineTo(xx, yy + Math.sin(xx * 0.2 + yy * 0.1) * 0.8);
    }
    ctx.stroke();
  }
  // Age spots/stains
  ctx.fillStyle = 'rgba(60,45,25,0.05)';
  for (let si = 0; si < 12; si++) {
    const sx = x + 15 + ((si * 83 + 17) % (w - 30));
    const sy = y + 15 + ((si * 59 + 31) % (h - 30));
    ctx.beginPath();
    ctx.ellipse(sx, sy, 4 + (si % 3) * 2, 3 + (si % 2), si * 0.7, 0, PI2);
    ctx.fill();
  }

  // Layer 3: Five-layer border system
  ctx.strokeStyle = '#120a04'; ctx.lineWidth = 5;
  ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
  ctx.strokeStyle = '#2a1a0c'; ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = '#5a4020'; ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  ctx.strokeStyle = '#a89060'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(200,180,120,0.1)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);

  // Wood grain on frame edges
  ctx.strokeStyle = 'rgba(70,50,25,0.15)'; ctx.lineWidth = 0.5;
  for (let wx = x; wx < x + w; wx += 6) {
    ctx.beginPath(); ctx.moveTo(wx, y - 1); ctx.lineTo(wx + 2, y + 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, y + h - 3); ctx.lineTo(wx + 2, y + h + 1); ctx.stroke();
  }
  for (let wy = y; wy < y + h; wy += 6) {
    ctx.beginPath(); ctx.moveTo(x - 1, wy); ctx.lineTo(x + 3, wy + 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + w - 3, wy); ctx.lineTo(x + w + 1, wy + 2); ctx.stroke();
  }

  // Top highlight edge
  const topGlow = ctx.createLinearGradient(x, y, x, y + 12);
  topGlow.addColorStop(0, 'rgba(255,240,200,0.06)');
  topGlow.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(x + 6, y + 6, w - 12, 12);

  // Layer 4: Golden corner brackets (L-shaped)
  const bracketLen = Math.min(20, w * 0.08, h * 0.08);
  ctx.strokeStyle = '#c8a860'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x + 4, y + 4 + bracketLen); ctx.lineTo(x + 4, y + 4); ctx.lineTo(x + 4 + bracketLen, y + 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w - 4 - bracketLen, y + 4); ctx.lineTo(x + w - 4, y + 4); ctx.lineTo(x + w - 4, y + 4 + bracketLen); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 4, y + h - 4 - bracketLen); ctx.lineTo(x + 4, y + h - 4); ctx.lineTo(x + 4 + bracketLen, y + h - 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w - 4 - bracketLen, y + h - 4); ctx.lineTo(x + w - 4, y + h - 4); ctx.lineTo(x + w - 4, y + h - 4 - bracketLen); ctx.stroke();

  // Corner ornament jewels
  const fCorners = [[x + 5, y + 5], [x + w - 5, y + 5], [x + 5, y + h - 5], [x + w - 5, y + h - 5]];
  for (const [cx2, cy2] of fCorners) {
    ctx.strokeStyle = '#8a7040'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx2, cy2, 5.5, 0, PI2); ctx.stroke();
    const og = ctx.createRadialGradient(cx2 - 1, cy2 - 1, 0, cx2, cy2, 4.5);
    og.addColorStop(0, '#d8c880'); og.addColorStop(0.5, '#b89850'); og.addColorStop(1, '#6a5020');
    ctx.fillStyle = og;
    ctx.beginPath(); ctx.arc(cx2, cy2, 4, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,200,0.55)';
    ctx.beginPath(); ctx.arc(cx2 - 1, cy2 - 1.5, 1.4, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(cx2 + 0.5, cy2 + 5, 2.5, 0.8, 0, 0, PI2); ctx.fill();
  }

  // Rivet/nail details along edges
  ctx.fillStyle = '#5a4a2a';
  for (let nx = x + 20; nx < x + w - 20; nx += 25) {
    ctx.beginPath(); ctx.arc(nx, y + 2, 1.2, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(nx, y + h - 2, 1.2, 0, PI2); ctx.fill();
  }
  for (let ny = y + 20; ny < y + h - 20; ny += 25) {
    ctx.beginPath(); ctx.arc(x + 2, ny, 1.2, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + w - 2, ny, 1.2, 0, PI2); ctx.fill();
  }

  // Layer 5: Theme-colored vine tendrils with leaves and flowers
  const themeAccent = theme === 'mushroom' ? [140, 60, 120] :
                      theme === 'crystal' ? [70, 160, 200] :
                      theme === 'underwater' ? [50, 120, 160] :
                      theme === 'shadow' ? [90, 70, 120] :
                      theme === 'treetop' ? [80, 130, 50] :
                      theme === 'hill' ? [100, 120, 60] : [60, 100, 45];
  const [vr, vg, vb] = themeAccent;
  // Top vine
  ctx.strokeStyle = `rgba(${vr},${vg},${vb},0.3)`; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(x + 18, y + 3);
  for (let vx = x + 18; vx < x + w - 18; vx += 8) {
    ctx.lineTo(vx, y + 3 + Math.sin(vx * 0.08 + t * 0.4) * 2.5);
  }
  ctx.stroke();
  // Bottom vine
  ctx.beginPath(); ctx.moveTo(x + 18, y + h - 3);
  for (let vx = x + 18; vx < x + w - 18; vx += 8) {
    ctx.lineTo(vx, y + h - 3 + Math.sin(vx * 0.08 + t * 0.4 + 2) * 2.5);
  }
  ctx.stroke();
  // Left vine
  ctx.beginPath(); ctx.moveTo(x + 3, y + 18);
  for (let vy = y + 18; vy < y + h - 18; vy += 8) {
    ctx.lineTo(x + 3 + Math.sin(vy * 0.08 + t * 0.3) * 2, vy);
  }
  ctx.stroke();
  // Right vine
  ctx.beginPath(); ctx.moveTo(x + w - 3, y + 18);
  for (let vy = y + 18; vy < y + h - 18; vy += 8) {
    ctx.lineTo(x + w - 3 + Math.sin(vy * 0.08 + t * 0.3 + 1.5) * 2, vy);
  }
  ctx.stroke();

  // Leaves on vines (top + bottom)
  ctx.fillStyle = `rgba(${vr},${vg},${vb},0.22)`;
  for (let lx = x + 24; lx < x + w - 24; lx += 18) {
    const ly1 = y + 3 + Math.sin(lx * 0.08 + t * 0.4) * 2.5;
    const ly2 = y + h - 3 + Math.sin(lx * 0.08 + t * 0.4 + 2) * 2.5;
    const leafAngle = Math.sin(lx * 0.12 + t * 0.6) * 0.4;
    ctx.save(); ctx.translate(lx, ly1); ctx.rotate(leafAngle);
    ctx.beginPath(); ctx.ellipse(0, 0, 4, 2, 0, 0, PI2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(lx, ly2); ctx.rotate(-leafAngle);
    ctx.beginPath(); ctx.ellipse(0, 0, 4, 2, 0, 0, PI2); ctx.fill();
    ctx.restore();
  }
  // Leaves on side vines
  for (let ly = y + 24; ly < y + h - 24; ly += 18) {
    const lx1 = x + 3 + Math.sin(ly * 0.08 + t * 0.3) * 2;
    const lx2 = x + w - 3 + Math.sin(ly * 0.08 + t * 0.3 + 1.5) * 2;
    ctx.save(); ctx.translate(lx1, ly);
    ctx.rotate(Math.PI / 2 + Math.sin(ly * 0.1 + t * 0.5) * 0.3);
    ctx.beginPath(); ctx.ellipse(0, 0, 4, 2, 0, 0, PI2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(lx2, ly);
    ctx.rotate(-Math.PI / 2 + Math.sin(ly * 0.1 + t * 0.5) * 0.3);
    ctx.beginPath(); ctx.ellipse(0, 0, 4, 2, 0, 0, PI2); ctx.fill();
    ctx.restore();
  }
  // Tiny flowers at corners
  const flowerPos = [[x + 12, y + 12], [x + w - 12, y + 12], [x + 12, y + h - 12], [x + w - 12, y + h - 12]];
  for (let fi = 0; fi < flowerPos.length; fi++) {
    const [fx, fy] = flowerPos[fi];
    const fPulse = 0.6 + Math.sin(t * 2 + fi * 1.5) * 0.4;
    ctx.fillStyle = `rgba(${Math.min(255, vr + 60)},${Math.min(255, vg + 40)},${Math.min(255, vb + 60)},${0.2 * fPulse})`;
    for (let pi = 0; pi < 5; pi++) {
      const pa = pi * PI2 / 5 + t * 0.3 + fi;
      const ppx = fx + Math.cos(pa) * 3;
      const ppy = fy + Math.sin(pa) * 3;
      ctx.beginPath(); ctx.ellipse(ppx, ppy, 2, 1.2, pa, 0, PI2); ctx.fill();
    }
    ctx.fillStyle = `rgba(255,220,100,${0.3 * fPulse})`;
    ctx.beginPath(); ctx.arc(fx, fy, 1.2, 0, PI2); ctx.fill();
  }
  // Inner glow
  const innerGlow = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) * 0.5);
  innerGlow.addColorStop(0, `rgba(${vr},${vg},${vb},0.02)`);
  innerGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerGlow;
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12);

  // === MEGA: Individual animated leaves with veins and sway ===
  for (let lIdx = 0; lIdx < 12; lIdx++) {
    const leafPhase = t * 0.8 + lIdx * 0.95;
    const leafSway = Math.sin(leafPhase) * 0.5;
    const edgeIdx = lIdx % 4;
    let leafCX, leafCY;
    if (edgeIdx === 0) { leafCX = x + 20 + (lIdx * 19) % (w - 40); leafCY = y + 4 + Math.sin(leafPhase * 0.6) * 1.5; }
    else if (edgeIdx === 1) { leafCX = x + 25 + (lIdx * 23) % (w - 50); leafCY = y + h - 4 + Math.sin(leafPhase * 0.6) * 1.5; }
    else if (edgeIdx === 2) { leafCX = x + 4 + Math.sin(leafPhase * 0.5) * 1.5; leafCY = y + 20 + (lIdx * 17) % (h - 40); }
    else { leafCX = x + w - 4 + Math.sin(leafPhase * 0.5) * 1.5; leafCY = y + 25 + (lIdx * 19) % (h - 50); }
    ctx.save();
    ctx.translate(leafCX, leafCY);
    ctx.rotate(leafSway + lIdx * 0.7);
    // Leaf body with gradient
    ctx.fillStyle = `rgba(${vr + 20},${vg + 15},${vb},${0.18 + Math.sin(t + lIdx) * 0.05})`;
    ctx.beginPath();
    ctx.moveTo(0, -5); ctx.quadraticCurveTo(4, -2, 3, 2);
    ctx.quadraticCurveTo(0, 5, -1, 2); ctx.quadraticCurveTo(-4, -1, 0, -5);
    ctx.fill();
    // Leaf vein (center line)
    ctx.strokeStyle = `rgba(${vr + 40},${vg + 30},${vb + 10},0.12)`;
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0.5, 3); ctx.stroke();
    // Side veins
    ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(2, -0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2, 1.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.2, 1); ctx.lineTo(1.5, 2.5); ctx.stroke();
    ctx.restore();
  }

  // === MEGA: Animated berries on vine intersections ===
  const berryPositions = [
    [x + w * 0.2, y + 4], [x + w * 0.45, y + 4], [x + w * 0.7, y + 4],
    [x + w * 0.3, y + h - 4], [x + w * 0.65, y + h - 4],
    [x + 4, y + h * 0.35], [x + w - 4, y + h * 0.55],
    [x + 4, y + h * 0.7], [x + w - 4, y + h * 0.3],
  ];
  for (let bi = 0; bi < berryPositions.length; bi++) {
    const [bpx, bpy] = berryPositions[bi];
    const berryPulse = 0.7 + Math.sin(t * 2.5 + bi * 1.1) * 0.3;
    const berryR = 1.8 + Math.sin(t * 1.5 + bi * 0.8) * 0.3;
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.beginPath(); ctx.arc(bpx + 0.5, bpy + 0.5, berryR, 0, PI2); ctx.fill();
    const berryGrad = ctx.createRadialGradient(bpx - 0.4, bpy - 0.4, 0, bpx, bpy, berryR);
    berryGrad.addColorStop(0, `rgba(${180 + bi * 7},${50 + bi * 4},${45},${berryPulse})`);
    berryGrad.addColorStop(1, `rgba(${120},${25},${30},${berryPulse * 0.7})`);
    ctx.fillStyle = berryGrad;
    ctx.beginPath(); ctx.arc(bpx, bpy, berryR, 0, PI2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${berryPulse * 0.35})`;
    ctx.beginPath(); ctx.arc(bpx - 0.4, bpy - 0.5, 0.5, 0, PI2); ctx.fill();
  }

  // === MEGA: Carved rune symbols along frame edges ===
  const runeAlpha = 0.035 + Math.sin(t * 0.8) * 0.015;
  ctx.strokeStyle = `rgba(${vr + 60},${vg + 50},${vb + 40},${runeAlpha})`;
  ctx.lineWidth = 0.5;
  for (let ri = 0; ri < 4; ri++) {
    const rx = x + 18 + ri * (w - 36) / 3;
    ctx.beginPath();
    ctx.moveTo(rx, y + 10); ctx.lineTo(rx + 3, y + 14); ctx.lineTo(rx, y + 18);
    ctx.moveTo(rx + 1, y + 12); ctx.lineTo(rx + 4, y + 14);
    ctx.stroke();
  }
}

// ============================================================
// drawGemIcon — Full 3D faceted gem with diamond cuts
// ============================================================
function drawGemIcon(x, y, r, color, t) {
  const shimmer = Math.sin(t * 3 + x * 0.1) * 0.15 + 0.85;
  // Soft glow behind
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 3);
  glow.addColorStop(0, `${color}55`); glow.addColorStop(0.5, `${color}22`); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x + 1, y + r * 0.7, r * 0.8, r * 0.25, 0, 0, PI2); ctx.fill();
  // Main gem gradient
  const ig = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.08, x, y, r);
  ig.addColorStop(0, '#fff'); ig.addColorStop(0.15, lightenColor(color, 60));
  ig.addColorStop(0.4, lightenColor(color, 20)); ig.addColorStop(0.7, color);
  ig.addColorStop(1, lightenColor(color, -50));
  ctx.fillStyle = ig;
  // Diamond shape
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.6, y - r * 0.5);
  ctx.lineTo(x + r * 0.9, y); ctx.lineTo(x + r * 0.5, y + r);
  ctx.lineTo(x - r * 0.5, y + r); ctx.lineTo(x - r * 0.9, y);
  ctx.lineTo(x - r * 0.6, y - r * 0.5); ctx.closePath(); ctx.fill();
  // Facet lines
  ctx.strokeStyle = `rgba(255,255,255,${0.12 * shimmer})`; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x - r * 0.5, y + r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.5, y + r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r * 0.9, y); ctx.lineTo(x + r * 0.9, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r * 0.6, y - r * 0.5); ctx.lineTo(x + r * 0.5, y + r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + r * 0.6, y - r * 0.5); ctx.lineTo(x - r * 0.5, y + r); ctx.stroke();
  // Top specular
  ctx.fillStyle = `rgba(255,255,255,${0.55 * shimmer})`;
  ctx.beginPath(); ctx.moveTo(x - r * 0.35, y - r * 0.65); ctx.lineTo(x + r * 0.05, y - r * 0.65);
  ctx.lineTo(x - r * 0.1, y - r * 0.2); ctx.closePath(); ctx.fill();
  // Secondary specular
  ctx.fillStyle = `rgba(255,255,255,${0.2 * shimmer})`;
  ctx.beginPath(); ctx.moveTo(x + r * 0.3, y); ctx.lineTo(x + r * 0.7, y - r * 0.1);
  ctx.lineTo(x + r * 0.4, y + r * 0.3); ctx.closePath(); ctx.fill();
  // Color refraction at edges
  const refractionAlpha = 0.15 * shimmer;
  ctx.strokeStyle = `rgba(255,100,100,${refractionAlpha})`; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(x - r * 0.9, y); ctx.lineTo(x - r * 0.6, y - r * 0.5); ctx.stroke();
  ctx.strokeStyle = `rgba(100,100,255,${refractionAlpha})`;
  ctx.beginPath(); ctx.moveTo(x + r * 0.9, y); ctx.lineTo(x + r * 0.6, y - r * 0.5); ctx.stroke();
  ctx.strokeStyle = `rgba(100,255,100,${refractionAlpha})`;
  ctx.beginPath(); ctx.moveTo(x + r * 0.5, y + r); ctx.lineTo(x + r * 0.9, y); ctx.stroke();
  // Gem border
  ctx.strokeStyle = `rgba(255,255,255,${0.18 * shimmer})`; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.6, y - r * 0.5);
  ctx.lineTo(x + r * 0.9, y); ctx.lineTo(x + r * 0.5, y + r);
  ctx.lineTo(x - r * 0.5, y + r); ctx.lineTo(x - r * 0.9, y);
  ctx.lineTo(x - r * 0.6, y - r * 0.5); ctx.closePath(); ctx.stroke();
  // Inner glow pulsation
  const igGlow = ctx.createRadialGradient(x, y, 0, x, y, r * 0.6);
  igGlow.addColorStop(0, `${color}${Math.floor(0.15 * shimmer * 255).toString(16).padStart(2, '0')}`);
  igGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = igGlow;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.9, y);
  ctx.lineTo(x + r * 0.5, y + r); ctx.lineTo(x - r * 0.5, y + r);
  ctx.lineTo(x - r * 0.9, y); ctx.lineTo(x - r * 0.6, y - r * 0.5);
  ctx.closePath(); ctx.fill();
  // Orbiting sparkle
  const sparkAngle = t * 2.5 + x * 0.05;
  const sparkR = r * 1.6;
  const spx = x + Math.cos(sparkAngle) * sparkR;
  const spy = y + Math.sin(sparkAngle) * sparkR * 0.6;
  const sparkAlpha = 0.3 + Math.sin(t * 8 + x) * 0.3;
  ctx.fillStyle = `rgba(255,255,220,${sparkAlpha})`;
  ctx.beginPath(); ctx.arc(spx, spy, 1.2, 0, PI2); ctx.fill();
  ctx.strokeStyle = `rgba(255,255,220,${sparkAlpha * 0.5})`; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(spx - 2, spy); ctx.lineTo(spx + 2, spy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(spx, spy - 2); ctx.lineTo(spx, spy + 2); ctx.stroke();

  // === MEGA: Prismatic light scatter ===
  for (let pi = 0; pi < 5; pi++) {
    const pAngle = t * 1.2 + pi * PI2 / 5 + x * 0.02;
    const pDist = r * 2.2 + Math.sin(t * 2 + pi) * r * 0.5;
    const ppx = x + Math.cos(pAngle) * pDist;
    const ppy = y + Math.sin(pAngle) * pDist * 0.5;
    const prismColors = ['255,100,100', '100,255,100', '100,100,255', '255,255,100', '255,100,255'];
    const pAlpha = 0.08 + Math.sin(t * 4 + pi * 1.5) * 0.05;
    ctx.fillStyle = `rgba(${prismColors[pi]},${pAlpha})`;
    ctx.beginPath(); ctx.arc(ppx, ppy, 0.6, 0, PI2); ctx.fill();
  }

  // === MEGA: Counter-rotating secondary sparkle ===
  const sp2Angle = -t * 1.8 + x * 0.03 + 1.5;
  const sp2x = x + Math.cos(sp2Angle) * sparkR * 1.1;
  const sp2y = y + Math.sin(sp2Angle) * sparkR * 0.4;
  ctx.fillStyle = `rgba(255,240,200,${0.15 + Math.sin(t * 6) * 0.1})`;
  ctx.beginPath(); ctx.arc(sp2x, sp2y, 0.7, 0, PI2); ctx.fill();
}

// ============================================================
// renderHUD — The main in-game heads-up display
// ============================================================
function renderHUD() {
  if (!G.player) return;
  const t = G.time;

  // Track coin changes for sparkle effect
  if (G.coins !== _hudLastCoins) {
    _hudCoinSparkle = 1.0;
    _hudLastCoins = G.coins;
  }
  if (_hudCoinSparkle > 0) _hudCoinSparkle -= 0.016;

  // Track area changes for name display
  if (G.areaId !== _hudLastAreaId) {
    _hudAreaNameTimer = 3.5;
    _hudLastAreaId = G.areaId;
  }
  if (_hudAreaNameTimer > 0) _hudAreaNameTimer -= 0.016;

  // Track HP changes for damage/heal flash
  if (_hudLastHp >= 0 && G.player.hp < _hudLastHp) _hudDamageFlash = 1.0;
  if (_hudLastHp >= 0 && G.player.hp > _hudLastHp) _hudHealGlow = 0.6;
  _hudLastHp = G.player.hp;
  if (_hudDamageFlash > 0) _hudDamageFlash -= 0.03;
  if (_hudHealGlow > 0) _hudHealGlow -= 0.02;

  // === MEGA: Update heartbeat phase ===
  _hudHeartbeatPhase += 0.016 * (G.player.hp / G.player.maxHp < 0.3 ? 8 : 2);

  // === MEGA: Update player trail dots for mini-map ===
  if (G.player && G.area) {
    const trailX = G.player.x / (G.area.w * TILE);
    const trailY = G.player.y / (G.area.h * TILE);
    if (_hudTrailDots.length === 0 || Math.abs(_hudTrailDots[_hudTrailDots.length - 1].x - trailX) > 0.005 ||
        Math.abs(_hudTrailDots[_hudTrailDots.length - 1].y - trailY) > 0.005) {
      _hudTrailDots.push({ x: trailX, y: trailY, age: 0 });
      if (_hudTrailDots.length > 30) _hudTrailDots.shift();
    }
    for (const dot of _hudTrailDots) dot.age += 0.016;
  }

  // === MEGA: Update XP sparkle particles ===
  if (Math.random() < 0.15) {
    _hudXpSparkles.push({
      x: 14 + Math.random() * 160,
      y: 82 + Math.random() * 10,
      vx: (Math.random() - 0.5) * 0.3,
      vy: -0.3 - Math.random() * 0.5,
      life: 1.0,
      size: 0.5 + Math.random() * 1.5,
    });
  }
  for (let si = _hudXpSparkles.length - 1; si >= 0; si--) {
    const sp = _hudXpSparkles[si];
    sp.x += sp.vx; sp.y += sp.vy;
    sp.life -= 0.02;
    if (sp.life <= 0) _hudXpSparkles.splice(si, 1);
  }

  // Top bar gradient
  const topBar = ctx.createLinearGradient(0, 0, 0, 65);
  topBar.addColorStop(0, 'rgba(0,0,0,0.65)');
  topBar.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  topBar.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, canvas.width, 65);
  // Bottom bar gradient
  const botBar = ctx.createLinearGradient(0, canvas.height - 50, 0, canvas.height);
  botBar.addColorStop(0, 'rgba(0,0,0,0)');
  botBar.addColorStop(0.4, 'rgba(0,0,0,0.15)');
  botBar.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = botBar;
  ctx.fillRect(0, canvas.height - 50, canvas.width, 50);

  // ===== HEALTH BAR (ornate vine-wrapped frame) =====
  const hpX = 14, hpY = 10, hpW = 220, hpH = 32;
  const hpPct = G.player.hp / G.player.maxHp;
  const lowHp = hpPct < 0.3;
  const hpPulse = lowHp ? 0.5 + Math.sin(t * 8) * 0.5 : 1;
  const hpShake = lowHp ? Math.sin(t * 20) * 2 : (_hudDamageFlash > 0.5 ? Math.sin(t * 30) * 3 * _hudDamageFlash : 0);

  ctx.save();
  ctx.translate(hpShake, lowHp ? Math.cos(t * 24) * 0.6 : 0);

  // Damage flash overlay
  if (_hudDamageFlash > 0) {
    ctx.fillStyle = `rgba(255,0,0,${_hudDamageFlash * 0.08})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (_hudHealGlow > 0) {
    ctx.fillStyle = `rgba(80,255,80,${_hudHealGlow * 0.06})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // HP bar frame shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(hpX + 3, hpY + 3, hpW, hpH);
  // HP bar frame bg
  const frameBg = ctx.createLinearGradient(hpX, hpY, hpX, hpY + hpH);
  frameBg.addColorStop(0, 'rgba(45,18,10,0.94)');
  frameBg.addColorStop(0.3, 'rgba(30,12,6,0.96)');
  frameBg.addColorStop(0.7, 'rgba(25,10,5,0.96)');
  frameBg.addColorStop(1, 'rgba(40,15,8,0.94)');
  ctx.fillStyle = frameBg;
  ctx.fillRect(hpX, hpY, hpW, hpH);

  // HP frame ornate triple border
  ctx.strokeStyle = '#2a0e04'; ctx.lineWidth = 3.5;
  ctx.strokeRect(hpX - 1, hpY - 1, hpW + 2, hpH + 2);
  ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = 2;
  ctx.strokeRect(hpX + 1, hpY + 1, hpW - 2, hpH - 2);
  ctx.strokeStyle = '#c8a060'; ctx.lineWidth = 0.8;
  ctx.strokeRect(hpX + 3, hpY + 3, hpW - 6, hpH - 6);

  // Vine decoration along top of HP bar
  ctx.strokeStyle = 'rgba(60,110,30,0.4)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(hpX, hpY - 1);
  for (let vx = hpX; vx < hpX + hpW; vx += 6) {
    ctx.lineTo(vx, hpY - 1 + Math.sin(vx * 0.15 + t * 0.5) * 1.8);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(60,110,30,0.25)';
  for (let lx = hpX + 15; lx < hpX + hpW - 15; lx += 20) {
    const ly = hpY - 1 + Math.sin(lx * 0.15 + t * 0.5) * 1.8;
    ctx.beginPath(); ctx.ellipse(lx, ly - 2, 3, 1.5, Math.sin(lx * 0.1) * 0.4, 0, PI2); ctx.fill();
  }

  // === MEGA: Vine leaves with veins on HP bar ===
  for (let lx = hpX + 12; lx < hpX + hpW - 12; lx += 28) {
    const ly = hpY - 1 + Math.sin(lx * 0.15 + t * 0.5) * 1.8;
    const lSway = Math.sin(t * 0.9 + lx * 0.1) * 0.3;
    ctx.save();
    ctx.translate(lx, ly - 3);
    ctx.rotate(lSway);
    ctx.fillStyle = 'rgba(50,100,25,0.2)';
    ctx.beginPath();
    ctx.moveTo(0, -4); ctx.quadraticCurveTo(3.5, -1.5, 2.5, 1.5);
    ctx.quadraticCurveTo(0, 4, -0.5, 1.5); ctx.quadraticCurveTo(-3.5, -0.5, 0, -4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,120,35,0.12)'; ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.lineTo(0.3, 2.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -1.5); ctx.lineTo(1.8, -0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.1, 0.5); ctx.lineTo(-1.5, 1.5); ctx.stroke();
    ctx.restore();
  }

  // === MEGA: Animated berries on HP vine ===
  for (let bx = hpX + 25; bx < hpX + hpW - 25; bx += 40) {
    const by = hpY - 1 + Math.sin(bx * 0.15 + t * 0.5) * 1.8 + 2;
    const bPulse = 0.6 + Math.sin(t * 2.5 + bx * 0.1) * 0.3;
    const bGrad = ctx.createRadialGradient(bx - 0.3, by - 0.3, 0, bx, by, 2);
    bGrad.addColorStop(0, `rgba(200,60,50,${bPulse})`);
    bGrad.addColorStop(1, `rgba(130,30,25,${bPulse * 0.6})`);
    ctx.fillStyle = bGrad;
    ctx.beginPath(); ctx.arc(bx, by, 1.8, 0, PI2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${bPulse * 0.3})`;
    ctx.beginPath(); ctx.arc(bx - 0.4, by - 0.5, 0.4, 0, PI2); ctx.fill();
  }

  // Heart icon (pulsing, detailed)
  const heartX = hpX + 13, heartY = hpY + hpH / 2;
  const heartPulse = 1 + Math.sin(t * (lowHp ? 8 : 2)) * (lowHp ? 0.18 : 0.06);
  ctx.save();
  ctx.translate(heartX, heartY);
  ctx.scale(heartPulse, heartPulse);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.moveTo(1, 3); ctx.bezierCurveTo(-4, -2, -8, -2, -8, 1);
  ctx.bezierCurveTo(-8, 4, -4, 7, 1, 10); ctx.bezierCurveTo(6, 7, 10, 4, 10, 1);
  ctx.bezierCurveTo(10, -2, 6, -2, 1, 3); ctx.fill();
  const heartGrad = ctx.createRadialGradient(-2, 0, 1, 0, 3, 10);
  heartGrad.addColorStop(0, lowHp ? '#ff5555' : '#ee4466');
  heartGrad.addColorStop(0.5, lowHp ? `rgba(200,30,30,${hpPulse})` : '#cc3344');
  heartGrad.addColorStop(1, lowHp ? '#661010' : '#882233');
  ctx.fillStyle = heartGrad;
  ctx.beginPath();
  ctx.moveTo(0, 2); ctx.bezierCurveTo(-5, -3, -9, -3, -9, 0);
  ctx.bezierCurveTo(-9, 3, -5, 6, 0, 9); ctx.bezierCurveTo(5, 6, 9, 3, 9, 0);
  ctx.bezierCurveTo(9, -3, 5, -3, 0, 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,180,180,0.5)';
  ctx.beginPath(); ctx.ellipse(-3, -1, 3, 1.8, -0.3, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath(); ctx.arc(-3.5, -1.5, 1, 0, PI2); ctx.fill();
  if (lowHp) {
    const hg = ctx.createRadialGradient(0, 2, 2, 0, 2, 16);
    hg.addColorStop(0, `rgba(255,50,50,${hpPulse * 0.35})`);
    hg.addColorStop(1, 'rgba(255,50,50,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(-16, -14, 32, 32);
  }
  if (_hudDamageFlash > 0.3) {
    ctx.fillStyle = `rgba(255,255,255,${_hudDamageFlash * 0.5})`;
    ctx.beginPath();
    ctx.moveTo(0, 2); ctx.bezierCurveTo(-5, -3, -9, -3, -9, 0);
    ctx.bezierCurveTo(-9, 3, -5, 6, 0, 9); ctx.bezierCurveTo(5, 6, 9, 3, 9, 0);
    ctx.bezierCurveTo(9, -3, 5, -3, 0, 2); ctx.fill();
  }
  ctx.restore();

  // HP fill bar
  const barX = hpX + 26, barY = hpY + 5, barW = hpW - 34, barH = hpH - 10;
  ctx.fillStyle = '#080404';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(barX, barY, barW, 2);
  const hpFillW = barW * hpPct;
  if (hpFillW > 0) {
    const hpGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
    if (hpPct > 0.6) {
      hpGrad.addColorStop(0, '#5ecc5e'); hpGrad.addColorStop(0.3, '#3eae3e');
      hpGrad.addColorStop(0.7, '#2e9e2e'); hpGrad.addColorStop(1, '#1e8e1e');
    } else if (hpPct > 0.3) {
      hpGrad.addColorStop(0, '#ddcc44'); hpGrad.addColorStop(0.3, '#ccaa33');
      hpGrad.addColorStop(0.7, '#bb9922'); hpGrad.addColorStop(1, '#aa8811');
    } else {
      hpGrad.addColorStop(0, `rgba(240,55,55,${hpPulse})`); hpGrad.addColorStop(0.3, `rgba(210,40,40,${hpPulse})`);
      hpGrad.addColorStop(0.7, `rgba(180,30,30,${hpPulse})`); hpGrad.addColorStop(1, `rgba(150,20,20,${hpPulse})`);
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(barX, barY, hpFillW, barH);
    // Animated shine sweep
    const shinePos = ((t * 50) % (barW + 50)) - 25;
    if (shinePos >= 0 && shinePos < hpFillW) {
      const shine = ctx.createLinearGradient(barX + shinePos - 12, 0, barX + shinePos + 12, 0);
      shine.addColorStop(0, 'rgba(255,255,255,0)');
      shine.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.fillRect(barX, barY, hpFillW, barH);
    }
    // Top specular band
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(barX, barY, hpFillW, barH * 0.3);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(barX, barY + barH * 0.78, hpFillW, barH * 0.22);
    // Segment markers
    for (let seg = 1; seg < 10; seg++) {
      const segX = barX + (barW / 10) * seg;
      if (segX < barX + hpFillW) {
        ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(segX, barY); ctx.lineTo(segX, barY + barH); ctx.stroke();
      }
    }
    if (_hudHealGlow > 0) {
      ctx.fillStyle = `rgba(100,255,100,${_hudHealGlow * 0.3})`;
      ctx.fillRect(barX, barY, hpFillW, barH);
    }
  }

  // === MEGA: HP bar heartbeat pulse (ECG-style line) ===
  ctx.strokeStyle = lowHp ? `rgba(255,80,80,${0.3 + Math.sin(t * 6) * 0.2})` : 'rgba(100,255,100,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const ecgLen = hpFillW > 0 ? hpFillW : barW;
  for (let ex = 0; ex < ecgLen; ex += 2) {
    const ecgX = barX + ex;
    const ecgPhase = (ex * 0.08 - _hudHeartbeatPhase) % (Math.PI * 4);
    let ecgY = barY + barH / 2;
    // Create ECG-style spikes
    const absPhase = Math.abs(ecgPhase % (Math.PI * 4));
    if (absPhase < 0.3) ecgY -= 2;
    else if (absPhase > 0.8 && absPhase < 1.0) ecgY -= barH * 0.35;
    else if (absPhase > 1.0 && absPhase < 1.2) ecgY += barH * 0.15;
    else if (absPhase > 1.4 && absPhase < 1.7) ecgY -= barH * 0.12;
    if (ex === 0) ctx.moveTo(ecgX, ecgY);
    else ctx.lineTo(ecgX, ecgY);
  }
  ctx.stroke();

  // HP text with shadow
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillText(`${Math.ceil(G.player.hp)}/${G.player.maxHp}`, barX + barW / 2 + 1, barY + barH - 2);
  ctx.fillStyle = '#fff';
  ctx.fillText(`${Math.ceil(G.player.hp)}/${G.player.maxHp}`, barX + barW / 2, barY + barH - 3);

  // Gold accent rivets at bar corners
  for (const [rx, ry] of [[hpX + 3, hpY + 3], [hpX + hpW - 3, hpY + 3], [hpX + 3, hpY + hpH - 3], [hpX + hpW - 3, hpY + hpH - 3]]) {
    ctx.fillStyle = '#8a6a30';
    ctx.beginPath(); ctx.arc(rx, ry, 2, 0, PI2); ctx.fill();
    ctx.fillStyle = '#c8a860';
    ctx.beginPath(); ctx.arc(rx - 0.3, ry - 0.3, 1, 0, PI2); ctx.fill();
  }

  ctx.restore();

  // ===== ORB DISPLAY =====
  const orbColors = ['#d4aa40', '#7a9a5a', '#3a8aba', '#8a3a8a', '#4ac8e8', '#6a4a8a'];
  const orbIds = ['treetop_village', 'hill_village', 'underwater_village', 'mushroom_village', 'crystal_village', 'shadow_village'];
  const orbFrameX = 14, orbFrameY = 48, orbFrameW = 160, orbFrameH = 30;
  drawPanel(orbFrameX, orbFrameY, orbFrameW, orbFrameH, '#5a5a3a');
  ctx.strokeStyle = 'rgba(120,100,60,0.1)'; ctx.lineWidth = 0.5;
  for (let rx = orbFrameX + 10; rx < orbFrameX + orbFrameW - 10; rx += 6) {
    const ry = orbFrameY + orbFrameH / 2;
    ctx.beginPath(); ctx.moveTo(rx, ry - 3); ctx.lineTo(rx + 1.5, ry); ctx.lineTo(rx, ry + 3); ctx.stroke();
  }
  ctx.textAlign = 'left'; ctx.fillStyle = '#8a7a5a'; ctx.font = 'bold 9px monospace';
  ctx.fillText('ORBS', orbFrameX + 8, orbFrameY + 19);
  for (let i = 0; i < 6; i++) {
    const ox = orbFrameX + 52 + i * 17, oy = orbFrameY + 15;
    const hasOrb = G.orbs.includes(orbIds[i]);
    ctx.strokeStyle = hasOrb ? `${orbColors[i]}aa` : '#2a2a2a'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(ox, oy, 7.5, 0, PI2); ctx.stroke();
    ctx.strokeStyle = hasOrb ? `${orbColors[i]}55` : '#1a1a1a'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(ox, oy, 9, 0, PI2); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox, oy, 6, 0, PI2);
    if (hasOrb) {
      const orbGrad = ctx.createRadialGradient(ox - 1.5, oy - 1.5, 0, ox, oy, 6);
      orbGrad.addColorStop(0, '#fff'); orbGrad.addColorStop(0.2, lightenColor(orbColors[i], 40));
      orbGrad.addColorStop(0.6, orbColors[i]); orbGrad.addColorStop(1, lightenColor(orbColors[i], -40));
      ctx.fillStyle = orbGrad; ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${0.1 + Math.sin(t * 3 + i * 0.8) * 0.08})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(ox, oy, 3, t * 2 + i, t * 2 + i + Math.PI * 1.2); ctx.stroke();
      const orbGlow = ctx.createRadialGradient(ox, oy, 2, ox, oy, 15);
      orbGlow.addColorStop(0, `${orbColors[i]}44`); orbGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orbGlow; ctx.fillRect(ox - 15, oy - 15, 30, 30);
      for (let sp = 0; sp < 2; sp++) {
        const sparkAngle2 = t * 2.5 + i * 1.05 + sp * Math.PI;
        const spx2 = ox + Math.cos(sparkAngle2) * 9;
        const spy2 = oy + Math.sin(sparkAngle2) * 9;
        ctx.fillStyle = `rgba(255,255,200,${0.3 + Math.sin(t * 6 + i + sp * 2) * 0.25})`;
        ctx.beginPath(); ctx.arc(spx2, spy2, 0.8, 0, PI2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(ox - 2, oy - 2.5, 1.8, 0, PI2); ctx.fill();
    } else {
      ctx.fillStyle = '#0a0a0a'; ctx.fill();
      ctx.fillStyle = 'rgba(60,50,40,0.1)';
      ctx.beginPath(); ctx.arc(ox, oy, 3.5, 0, PI2); ctx.fill();
    }
  }

  // ===== COIN DISPLAY (3D spinning coin with engraved face) =====
  const coinText = `${G.coins}`;
  ctx.font = 'bold 13px monospace';
  const coinTW = ctx.measureText(coinText).width + 55;
  const coinPanelX = canvas.width - coinTW - 14, coinPanelY = 10;
  drawPanel(coinPanelX, coinPanelY, coinTW, 30, '#6a5a2a');

  const coinX = coinPanelX + 16, coinY = coinPanelY + 15;
  const coinScale = Math.cos(t * 3);
  const coinAbsScale = Math.abs(coinScale);
  ctx.save();
  ctx.translate(coinX, coinY);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(1, 9, 7 * coinAbsScale, 1.8, 0, 0, PI2); ctx.fill();
  if (coinAbsScale > 0.08) {
    const edgeGrad = ctx.createLinearGradient(-2, 0, 2, 0);
    edgeGrad.addColorStop(0, '#886610'); edgeGrad.addColorStop(0.5, '#bb9920'); edgeGrad.addColorStop(1, '#886610');
    ctx.fillStyle = edgeGrad;
    ctx.beginPath(); ctx.ellipse(0, 0, 8 * coinAbsScale, 8, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#aa7710';
    ctx.beginPath(); ctx.ellipse(0, 1.5, 8 * coinAbsScale, 8, 0, 0, PI2); ctx.fill();
  }
  ctx.save();
  ctx.scale(coinAbsScale, 1);
  const coinFaceGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
  coinFaceGrad.addColorStop(0, '#ffe888'); coinFaceGrad.addColorStop(0.3, '#eecc44');
  coinFaceGrad.addColorStop(0.6, '#ddbb33'); coinFaceGrad.addColorStop(0.85, '#ccaa22');
  coinFaceGrad.addColorStop(1, '#aa8810');
  ctx.fillStyle = coinFaceGrad;
  ctx.beginPath(); ctx.arc(0, 0, 8, 0, PI2); ctx.fill();
  ctx.strokeStyle = 'rgba(180,140,40,0.5)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, PI2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,80,0.3)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, PI2); ctx.stroke();

  // === MEGA: Engraved face profile on coin instead of $ ===
  if (coinScale > 0.1) {
    // Face profile (left-facing)
    ctx.strokeStyle = '#886810'; ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-1, -4);       // top of head
    ctx.quadraticCurveTo(2, -4.5, 2.5, -2);  // forehead
    ctx.lineTo(3, -1);        // brow
    ctx.lineTo(2, 0);         // nose bridge
    ctx.lineTo(3.5, 1);       // nose tip
    ctx.lineTo(2, 1.5);       // upper lip
    ctx.quadraticCurveTo(2.5, 2.5, 1.5, 3);  // chin
    ctx.quadraticCurveTo(0, 4, -2, 3);        // jawline
    ctx.stroke();
    // Laurel wreath crown (small dots)
    ctx.fillStyle = 'rgba(200,180,80,0.4)';
    for (let li = 0; li < 5; li++) {
      const la = -0.6 + li * 0.3;
      const lx = -1 + Math.cos(la) * 4;
      const ly = -3 + Math.sin(la) * 1.5 - li * 0.3;
      ctx.beginPath(); ctx.ellipse(lx, ly, 1, 0.5, la, 0, PI2); ctx.fill();
    }
  } else {
    // Show reverse side -- $
    ctx.fillStyle = '#886810'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
    ctx.fillText('$', 0.5, 4.5);
    ctx.fillStyle = '#ddbb44';
    ctx.fillText('$', 0, 4);
  }

  ctx.fillStyle = 'rgba(255,255,220,0.5)';
  ctx.beginPath(); ctx.arc(-2, -3, 3, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.arc(-2.5, -3.5, 1.2, 0, PI2); ctx.fill();
  ctx.restore();
  ctx.restore();

  // Coin sparkle trail
  for (let sp = 0; sp < 3; sp++) {
    const spAngle = t * 3 - sp * 0.4;
    const spScale = Math.abs(Math.cos(spAngle));
    if (spScale < 0.3) {
      const sparkX2 = coinX + Math.sin(spAngle * 2) * 2;
      const sparkY2 = coinY - 4 + sp * 3;
      ctx.fillStyle = `rgba(255,230,100,${0.2 * (1 - sp * 0.3)})`;
      ctx.beginPath(); ctx.arc(sparkX2, sparkY2, 1, 0, PI2); ctx.fill();
    }
  }
  // Coin sparkle burst when count changes
  if (_hudCoinSparkle > 0) {
    for (let sp = 0; sp < 8; sp++) {
      const spAngle = sp * PI2 / 8 + t * 4;
      const spR = (1 - _hudCoinSparkle) * 25;
      const spx2 = coinX + Math.cos(spAngle) * spR;
      const spy2 = coinY + Math.sin(spAngle) * spR;
      ctx.fillStyle = `rgba(255,230,100,${_hudCoinSparkle * 0.8})`;
      ctx.beginPath(); ctx.arc(spx2, spy2, 1.5 * _hudCoinSparkle, 0, PI2); ctx.fill();
    }
    ctx.fillStyle = `rgba(255,255,200,${_hudCoinSparkle * 0.4})`;
    ctx.beginPath(); ctx.arc(coinX, coinY, 12 * _hudCoinSparkle, 0, PI2); ctx.fill();
  }
  // Gold metallic text
  ctx.textAlign = 'right'; ctx.font = 'bold 13px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText(coinText, coinPanelX + coinTW - 10 + 1, coinPanelY + 21 + 1);
  const goldGrad = ctx.createLinearGradient(0, coinPanelY + 8, 0, coinPanelY + 24);
  goldGrad.addColorStop(0, '#ffe888'); goldGrad.addColorStop(0.4, '#ffdd44'); goldGrad.addColorStop(1, '#ccaa20');
  ctx.fillStyle = goldGrad;
  ctx.fillText(coinText, coinPanelX + coinTW - 10, coinPanelY + 21);

  // ===== CHARGE BAR =====
  if (G.player.charging && hasChargedAttack()) {
    const chargePct = Math.min(1, G.player.chargeTimer / 0.6);
    const chX = 14, chY = 84, chW = 130, chH = 14;
    drawPanel(chX, chY, chW, chH, chargePct >= 1 ? '#ccaa30' : '#554422');
    const chGrad = ctx.createLinearGradient(chX + 2, chY, chX + 2, chY + chH);
    if (chargePct >= 1) {
      chGrad.addColorStop(0, '#ffee66'); chGrad.addColorStop(0.4, '#ffdd44'); chGrad.addColorStop(1, '#ddaa22');
    } else {
      chGrad.addColorStop(0, '#bb9933'); chGrad.addColorStop(0.5, '#997722'); chGrad.addColorStop(1, '#775520');
    }
    ctx.fillStyle = chGrad;
    ctx.fillRect(chX + 3, chY + 3, (chW - 6) * chargePct, chH - 6);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(chX + 3, chY + 3, (chW - 6) * chargePct, (chH - 6) * 0.3);
    if (chargePct >= 1) {
      const chGlow = ctx.createLinearGradient(chX, chY - 6, chX, chY + chH + 6);
      chGlow.addColorStop(0, 'rgba(255,238,85,0)');
      chGlow.addColorStop(0.5, `rgba(255,238,85,${0.12 + Math.sin(t * 6) * 0.1})`);
      chGlow.addColorStop(1, 'rgba(255,238,85,0)');
      ctx.fillStyle = chGlow;
      ctx.fillRect(chX - 4, chY - 6, chW + 8, chH + 12);
      ctx.strokeStyle = `rgba(255,238,100,${0.3 + Math.sin(t * 10) * 0.2})`; ctx.lineWidth = 1;
      for (let li = 0; li < 3; li++) {
        const lx1 = chX + chW * (0.2 + li * 0.3); const ly1 = chY - 2;
        ctx.beginPath(); ctx.moveTo(lx1, ly1); ctx.lineTo(lx1 + 2, ly1 - 3);
        ctx.lineTo(lx1 - 1, ly1 - 5); ctx.lineTo(lx1 + 1, ly1 - 8); ctx.stroke();
      }
      ctx.fillStyle = `rgba(255,238,85,${0.6 + Math.sin(t * 4) * 0.4})`;
      ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
      ctx.fillText('READY', chX + chW / 2, chY + chH - 2);
    } else {
      ctx.fillStyle = 'rgba(180,160,100,0.5)'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
      ctx.fillText('CHARGE', chX + chW / 2, chY + chH - 2);
    }
  }

  // === MEGA: XP sparkle particles ===
  for (const sp of _hudXpSparkles) {
    const alpha = sp.life * 0.6;
    ctx.fillStyle = `rgba(255,230,100,${alpha})`;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.size, 0, PI2); ctx.fill();
    // Cross sparkle shape
    if (sp.size > 1) {
      ctx.strokeStyle = `rgba(255,240,150,${alpha * 0.5})`; ctx.lineWidth = 0.4;
      ctx.beginPath(); ctx.moveTo(sp.x - sp.size, sp.y); ctx.lineTo(sp.x + sp.size, sp.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sp.x, sp.y - sp.size); ctx.lineTo(sp.x, sp.y + sp.size); ctx.stroke();
    }
  }

  // === MEGA: Status effect icons ===
  const statusX = hpX + hpW + 10;
  const statusY = hpY + 4;
  const statusEffects = [];
  // Check for speed boost
  if (G.player.speed > 150) statusEffects.push({ type: 'speed', color: '60,160,255' });
  // Check for extra damage
  if (G.player.damage > 5) statusEffects.push({ type: 'strength', color: '255,80,60' });
  // If low hp, show warning
  if (hpPct < 0.3) statusEffects.push({ type: 'danger', color: '255,50,50' });

  for (let si = 0; si < statusEffects.length; si++) {
    const se = statusEffects[si];
    const seX = statusX + si * 24;
    const seY = statusY;
    const sePulse = 0.6 + Math.sin(t * 3 + si) * 0.4;
    // Icon background
    ctx.fillStyle = `rgba(${se.color},${0.15 * sePulse})`;
    ctx.beginPath(); ctx.arc(seX + 8, seY + 10, 10, 0, PI2); ctx.fill();
    // Icon border
    ctx.strokeStyle = `rgba(${se.color},${0.3 * sePulse})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(seX + 8, seY + 10, 9, 0, PI2); ctx.stroke();

    if (se.type === 'speed') {
      // Blue wing icon
      ctx.fillStyle = `rgba(${se.color},${0.5 * sePulse})`;
      ctx.beginPath();
      ctx.moveTo(seX + 4, seY + 13);
      ctx.quadraticCurveTo(seX + 8, seY + 3, seX + 14, seY + 6);
      ctx.quadraticCurveTo(seX + 10, seY + 10, seX + 14, seY + 14);
      ctx.quadraticCurveTo(seX + 8, seY + 12, seX + 4, seY + 13);
      ctx.fill();
    } else if (se.type === 'strength') {
      // Red fist icon
      ctx.fillStyle = `rgba(${se.color},${0.5 * sePulse})`;
      ctx.beginPath(); ctx.arc(seX + 8, seY + 8, 4, 0, PI2); ctx.fill();
      ctx.fillRect(seX + 5, seY + 10, 6, 5);
    } else if (se.type === 'danger') {
      // Warning triangle
      ctx.strokeStyle = `rgba(${se.color},${0.6 * sePulse})`; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(seX + 8, seY + 3); ctx.lineTo(seX + 14, seY + 16);
      ctx.lineTo(seX + 2, seY + 16); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = `rgba(${se.color},${0.5 * sePulse})`;
      ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText('!', seX + 8, seY + 14);
    }
  }

  // ===== AREA NAME =====
  if (G.area) {
    ctx.font = 'bold 12px monospace';
    const nameW = ctx.measureText(G.area.name).width + 36;
    const nameX = canvas.width / 2 - nameW / 2, nameY = 8;
    drawPanel(nameX, nameY, nameW, 25, '#6a6a5a');
    ctx.fillStyle = '#8a7a5a';
    ctx.beginPath(); ctx.arc(nameX + 7, nameY + 12, 1.5, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(nameX + nameW - 7, nameY + 12, 1.5, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(200,180,120,0.15)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(nameX + 12, nameY + 12); ctx.lineTo(nameX + 20, nameY + 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(nameX + nameW - 20, nameY + 12); ctx.lineTo(nameX + nameW - 12, nameY + 12); ctx.stroke();
    ctx.fillStyle = '#ddd'; ctx.textAlign = 'center';
    ctx.fillText(G.area.name, canvas.width / 2, nameY + 17);

    // Large fade-in area name on transition
    if (_hudAreaNameTimer > 0) {
      const fadeAlpha = _hudAreaNameTimer > 3.0 ? (_hudAreaNameTimer - 3.0) * 2 :
                        _hudAreaNameTimer < 0.5 ? _hudAreaNameTimer * 2 : 1;
      ctx.globalAlpha = fadeAlpha * 0.95;
      ctx.font = 'bold 30px monospace';
      const bigNameW = ctx.measureText(G.area.name).width + 60;
      const bigNameX = canvas.width / 2 - bigNameW / 2;
      const bigNameY = canvas.height * 0.24 - 20;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(bigNameX, bigNameY, bigNameW, 50);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.textAlign = 'center';
      ctx.fillText(G.area.name, canvas.width / 2 + 2, canvas.height * 0.24 + 12);
      const bigGrad = ctx.createLinearGradient(0, bigNameY, 0, bigNameY + 40);
      bigGrad.addColorStop(0, '#ffe888'); bigGrad.addColorStop(0.4, '#ddcc44'); bigGrad.addColorStop(1, '#aa8820');
      ctx.fillStyle = bigGrad;
      ctx.fillText(G.area.name, canvas.width / 2, canvas.height * 0.24 + 10);
      const shineX2 = ((t * 80) % (bigNameW + 60)) - 30 + bigNameX;
      const shineGrad = ctx.createLinearGradient(shineX2 - 15, 0, shineX2 + 15, 0);
      shineGrad.addColorStop(0, 'rgba(255,255,255,0)');
      shineGrad.addColorStop(0.5, 'rgba(255,255,255,0.3)');
      shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shineGrad;
      ctx.fillText(G.area.name, canvas.width / 2, canvas.height * 0.24 + 10);
      const lineW = ctx.measureText(G.area.name).width + 24;
      const lineY = canvas.height * 0.24 + 22;
      ctx.strokeStyle = `rgba(200,180,100,${fadeAlpha * 0.5})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(canvas.width / 2 - lineW / 2, lineY);
      ctx.lineTo(canvas.width / 2 + lineW / 2, lineY); ctx.stroke();
      for (const dx of [-lineW / 2, lineW / 2]) {
        ctx.fillStyle = `rgba(200,180,100,${fadeAlpha * 0.6})`;
        ctx.save(); ctx.translate(canvas.width / 2 + dx, lineY);
        ctx.rotate(Math.PI / 4); ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore();
      }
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
    const questW = ctx.measureText(questText).width + 44;
    const qx = 10, qy = canvas.height - 42;
    drawPanel(qx, qy, questW, 30, '#8a7a4a');
    const starX = qx + 13, starY = qy + 15;
    const starPulse = 0.5 + Math.sin(t * 3) * 0.5;
    const starGlow = ctx.createRadialGradient(starX, starY, 1, starX, starY, 10);
    starGlow.addColorStop(0, `rgba(255,220,80,${starPulse * 0.3})`);
    starGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = starGlow; ctx.fillRect(starX - 10, starY - 10, 20, 20);
    ctx.fillStyle = `rgba(255,220,80,${0.5 + starPulse * 0.5})`;
    ctx.beginPath();
    for (let si = 0; si < 5; si++) {
      const a = si * PI2 / 5 - Math.PI / 2;
      ctx.lineTo(starX + Math.cos(a) * 5, starY + Math.sin(a) * 5);
      const a2 = a + PI2 / 10;
      ctx.lineTo(starX + Math.cos(a2) * 2.5, starY + Math.sin(a2) * 2.5);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffdd88';
    ctx.fillText(questText, qx + 26, qy + 19);
  }

  // ===== CONTROLS HINT =====
  ctx.font = '9px monospace';
  const ctrlText = 'Arrows:Move  SPACE:Attack  E:Talk  Q:Map  R:Items';
  const ctrlW = ctx.measureText(ctrlText).width + 16;
  ctx.fillStyle = 'rgba(5,5,5,0.5)';
  ctx.fillRect(canvas.width - ctrlW - 10, canvas.height - 28, ctrlW, 18);
  ctx.fillStyle = '#555'; ctx.textAlign = 'right';
  ctx.fillText(ctrlText, canvas.width - 14, canvas.height - 15);

  // ===== MINI-MAP (top right corner) =====
  if (G.area && G.area.w > 10) {
    const mmW = 95, mmH = 72;
    const mmX = canvas.width - mmW - 14, mmY = 48;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(mmX + 2, mmY + 2, mmW, mmH);
    ctx.fillStyle = 'rgba(8,10,14,0.8)';
    ctx.fillRect(mmX, mmY, mmW, mmH);
    const th2 = THEMES[G.area.theme] || THEMES.forest;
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
        ctx.fillRect(px2, py2, Math.max(1, Math.ceil(mmW / G.area.w)), Math.max(1, Math.ceil(mmH / G.area.h)));
      }
    }
    // NPC dots
    if (G.area.npcs) {
      for (const npc of G.area.npcs) {
        const nMX = mmX + (npc.x * TILE / (G.area.w * TILE)) * mmW;
        const nMY = mmY + (npc.y * TILE / (G.area.h * TILE)) * mmH;
        ctx.fillStyle = 'rgba(80,140,255,0.5)';
        ctx.fillRect(nMX - 0.5, nMY - 0.5, 1.5, 1.5);
      }
    }
    // Enemy dots
    for (const e of G.enemies) {
      const eMX = mmX + (e.x / (G.area.w * TILE)) * mmW;
      const eMY = mmY + (e.y / (G.area.h * TILE)) * mmH;
      ctx.fillStyle = `rgba(220,60,60,${0.3 + Math.sin(t * 2 + e.x * 0.01) * 0.2})`;
      ctx.fillRect(eMX - 0.5, eMY - 0.5, 1.5, 1.5);
    }
    // Door markers
    if (G.area.transitions) {
      for (const tr of G.area.transitions) {
        const dMX = mmX + (tr.x * TILE / (G.area.w * TILE)) * mmW;
        const dMY = mmY + (tr.y * TILE / (G.area.h * TILE)) * mmH;
        ctx.fillStyle = 'rgba(200,180,80,0.6)';
        ctx.fillRect(dMX - 1, dMY - 1, 2, 2);
      }
    }

    // === MEGA: Player trail dots on mini-map ===
    for (let ti = 0; ti < _hudTrailDots.length; ti++) {
      const td = _hudTrailDots[ti];
      const tdX = mmX + td.x * mmW;
      const tdY = mmY + td.y * mmH;
      const trailAlpha = Math.max(0.05, 0.4 - td.age * 0.03);
      const trailSize = Math.max(0.3, 1.2 - td.age * 0.02);
      ctx.fillStyle = `rgba(255,200,60,${trailAlpha})`;
      ctx.beginPath(); ctx.arc(tdX, tdY, trailSize, 0, PI2); ctx.fill();
    }

    // Player dot (pulsing)
    const plrMX = mmX + (G.player.x / (G.area.w * TILE)) * mmW;
    const plrMY = mmY + (G.player.y / (G.area.h * TILE)) * mmH;
    const plrPulse = 2.5 + Math.sin(t * 4) * 0.8;
    ctx.fillStyle = `rgba(255,220,80,${0.25 + Math.sin(t * 3) * 0.15})`;
    ctx.beginPath(); ctx.arc(plrMX, plrMY, plrPulse + 2, 0, PI2); ctx.fill();
    ctx.fillStyle = '#ffe040';
    ctx.beginPath(); ctx.arc(plrMX, plrMY, 2, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(150,140,100,0.3)'; ctx.font = '6px monospace'; ctx.textAlign = 'center';
    ctx.fillText('N', mmX + mmW / 2, mmY - 2);
    ctx.strokeStyle = '#5a5a4a'; ctx.lineWidth = 1.5;
    ctx.strokeRect(mmX, mmY, mmW, mmH);
    ctx.strokeStyle = 'rgba(200,180,120,0.1)'; ctx.lineWidth = 0.5;
    ctx.strokeRect(mmX + 1, mmY + 1, mmW - 2, mmH - 2);
  }

  // ===== BOSS HP BAR =====
  if (G.boss) {
    const bw = Math.min(400, canvas.width * 0.52);
    const bx = canvas.width / 2 - bw / 2;
    const bossBarY = 50;
    const bossBarH = 24;
    const bossHpPct = G.boss.hp / G.boss.maxHp;
    const bossLow = bossHpPct < 0.25;
    const bossMid = bossHpPct < 0.5 && !bossLow;

    ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center';
    if (bossLow) {
      const nGlow = ctx.createRadialGradient(canvas.width / 2, bossBarY - 8, 2, canvas.width / 2, bossBarY - 8, 60);
      nGlow.addColorStop(0, 'rgba(255,50,30,0.1)'); nGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = nGlow; ctx.fillRect(canvas.width / 2 - 60, bossBarY - 25, 120, 30);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(G.boss.name, canvas.width / 2 + 1, bossBarY - 5 + 1);
    ctx.fillStyle = bossLow ? `rgba(255,80,80,${0.6 + Math.sin(t * 6) * 0.4})` : bossMid ? '#eebb66' : '#eee';
    ctx.fillText(G.boss.name, canvas.width / 2, bossBarY - 5);

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx + 2, bossBarY + 2, bw, bossBarH);
    const ironBg = ctx.createLinearGradient(bx, bossBarY, bx, bossBarY + bossBarH);
    ironBg.addColorStop(0, '#2e1515'); ironBg.addColorStop(0.3, '#1e0a0a');
    ironBg.addColorStop(0.7, '#1e0a0a'); ironBg.addColorStop(1, '#2e1515');
    ctx.fillStyle = ironBg;
    ctx.fillRect(bx, bossBarY, bw, bossBarH);
    // Spikes
    for (let sp = 0; sp < 2; sp++) {
      const spX = sp === 0 ? bx - 5 : bx + bw + 5;
      const dir = sp === 0 ? -1 : 1;
      ctx.fillStyle = '#4a2a2a';
      ctx.beginPath();
      ctx.moveTo(spX, bossBarY + bossBarH / 2 - 7);
      ctx.lineTo(spX + dir * 8, bossBarY + bossBarH / 2);
      ctx.lineTo(spX, bossBarY + bossBarH / 2 + 7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6a4040';
      ctx.beginPath(); ctx.arc(spX, bossBarY + bossBarH / 2, 3.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#8a5050';
      ctx.beginPath(); ctx.arc(spX - 0.5 * dir, bossBarY + bossBarH / 2 - 1, 1.5, 0, PI2); ctx.fill();
    }
    // Skull
    const skX = canvas.width / 2, skY = bossBarY - 1;
    ctx.fillStyle = '#5a4040';
    ctx.beginPath(); ctx.arc(skX, skY, 5, 0, PI2); ctx.fill();
    ctx.fillStyle = '#1a0808';
    ctx.beginPath(); ctx.arc(skX - 1.5, skY - 0.5, 1, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(skX + 1.5, skY - 0.5, 1, 0, PI2); ctx.fill();
    ctx.fillRect(skX - 1, skY + 2, 2, 2);
    // Frame
    ctx.strokeStyle = '#5a2a2a'; ctx.lineWidth = 2.5;
    ctx.strokeRect(bx, bossBarY, bw, bossBarH);
    ctx.strokeStyle = '#8a5050'; ctx.lineWidth = 1;
    ctx.strokeRect(bx + 2, bossBarY + 2, bw - 4, bossBarH - 4);
    if (bossLow) {
      ctx.strokeStyle = `rgba(255,60,30,${0.2 + Math.sin(t * 8) * 0.15})`; ctx.lineWidth = 1.5;
      ctx.strokeRect(bx - 1, bossBarY - 1, bw + 2, bossBarH + 2);
    }
    // HP fill
    const bossFillW = (bw - 6) * bossHpPct;
    if (bossFillW > 0) {
      const bossGrad = ctx.createLinearGradient(bx + 3, bossBarY + 3, bx + 3, bossBarY + bossBarH - 3);
      if (bossLow) {
        const enrage = 0.5 + Math.sin(t * 8) * 0.5;
        bossGrad.addColorStop(0, `rgba(255,55,55,${enrage})`);
        bossGrad.addColorStop(0.4, `rgba(220,30,30,${enrage})`);
        bossGrad.addColorStop(1, `rgba(170,15,15,${enrage})`);
      } else if (bossMid) {
        bossGrad.addColorStop(0, '#ee8844'); bossGrad.addColorStop(0.4, '#cc6633'); bossGrad.addColorStop(1, '#aa4422');
      } else {
        bossGrad.addColorStop(0, '#dd3355'); bossGrad.addColorStop(0.4, '#cc2244'); bossGrad.addColorStop(1, '#aa1133');
      }
      ctx.fillStyle = bossGrad;
      ctx.fillRect(bx + 3, bossBarY + 3, bossFillW, bossBarH - 6);
      const shimmerX = ((t * 70) % (bw + 50)) - 25;
      if (shimmerX > 0 && shimmerX < bossFillW) {
        const shimmer = ctx.createLinearGradient(bx + shimmerX - 12, 0, bx + shimmerX + 12, 0);
        shimmer.addColorStop(0, 'rgba(255,255,255,0)'); shimmer.addColorStop(0.5, 'rgba(255,255,255,0.2)');
        shimmer.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = shimmer;
        ctx.fillRect(bx + 3, bossBarY + 3, bossFillW, bossBarH - 6);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(bx + 3, bossBarY + 3, bossFillW, (bossBarH - 6) * 0.3);
    }
    for (const pMark of [0.5, 0.25]) {
      const pmX = bx + 3 + (bw - 6) * pMark;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pmX, bossBarY + 3); ctx.lineTo(pmX, bossBarY + bossBarH - 3); ctx.stroke();
      ctx.fillStyle = 'rgba(255,200,100,0.3)';
      ctx.beginPath(); ctx.arc(pmX, bossBarY + bossBarH + 2, 1.5, 0, PI2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(G.boss.hp)} / ${G.boss.maxHp}`, canvas.width / 2, bossBarY + bossBarH - 5);
  }

  // ===== NOTIFICATIONS =====
  ctx.textAlign = 'center';
  for (let i = 0; i < G.notifications.length; i++) {
    const n = G.notifications[i];
    const alpha = Math.min(1, n.timer);
    const slideIn = Math.min(1, (3 - n.timer) * 4);
    const slideX = (1 - slideIn) * 100;
    ctx.font = 'bold 12px monospace';
    const nw = ctx.measureText(n.text).width + 48;
    const nx = canvas.width / 2 - nw / 2 + slideX;
    const ny = (G.boss ? 84 : 44) + i * 36;
    ctx.save(); ctx.globalAlpha = alpha;
    const nGlow = ctx.createLinearGradient(nx - 10, ny, nx + nw + 10, ny);
    nGlow.addColorStop(0, 'rgba(200,180,100,0)');
    nGlow.addColorStop(0.5, 'rgba(200,180,100,0.1)');
    nGlow.addColorStop(1, 'rgba(200,180,100,0)');
    ctx.fillStyle = nGlow; ctx.fillRect(nx - 10, ny - 2, nw + 20, 32);
    drawPanel(nx, ny, nw, 28, '#8a7a4a');
    ctx.fillStyle = '#ffe880'; ctx.font = '14px monospace'; ctx.textAlign = 'left';
    ctx.fillText('★', nx + 8, ny + 20);
    ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillText(n.text, nx + nw / 2 + 7, ny + 20);
    ctx.fillStyle = '#ffe880';
    ctx.fillText(n.text, nx + nw / 2 + 6, ny + 19);
    ctx.globalAlpha = 1; ctx.restore();
  }
}

// ============================================================
// renderDialogue — Parchment dialogue box with NPC portrait
// ============================================================
function renderDialogue() {
  if (!G.dialogueState) return;
  const d = G.dialogueState;
  const t = G.time;
  const th = G.area?.theme || 'forest';
  const bx = 20, by = canvas.height - 180, bw = canvas.width - 40, bh = 160;

  // Dim background
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx + 5, by + 5, bw, bh);
  // Main parchment bg
  const parchGrad = ctx.createLinearGradient(bx, by, bx + bw * 0.3, by + bh);
  parchGrad.addColorStop(0, 'rgba(35,26,16,0.97)');
  parchGrad.addColorStop(0.15, 'rgba(28,20,12,0.98)');
  parchGrad.addColorStop(0.5, 'rgba(24,17,10,0.98)');
  parchGrad.addColorStop(0.85, 'rgba(28,20,12,0.98)');
  parchGrad.addColorStop(1, 'rgba(32,24,14,0.97)');
  ctx.fillStyle = parchGrad;
  ctx.fillRect(bx, by, bw, bh);

  // === MEGA: Visible parchment fiber texture ===
  ctx.strokeStyle = 'rgba(90,70,40,0.035)';
  ctx.lineWidth = 0.4;
  for (let fy = by + 8; fy < by + bh - 8; fy += 2.5) {
    ctx.beginPath();
    ctx.moveTo(bx + 8, fy);
    for (let fx = bx + 8; fx < bx + bw - 8; fx += 6) {
      const fOff = Math.sin(fx * 0.3 + fy * 0.15 + 42) * 0.4 + Math.sin(fx * 0.7 + fy * 0.05) * 0.2;
      ctx.lineTo(fx, fy + fOff);
    }
    ctx.stroke();
  }
  // Vertical fibers (fewer, crossing the horizontal ones)
  ctx.strokeStyle = 'rgba(80,60,35,0.02)';
  for (let fx = bx + 15; fx < bx + bw - 15; fx += 7) {
    ctx.beginPath();
    ctx.moveTo(fx, by + 10);
    for (let fy = by + 10; fy < by + bh - 10; fy += 8) {
      ctx.lineTo(fx + Math.sin(fy * 0.2 + fx * 0.1) * 0.3, fy);
    }
    ctx.stroke();
  }

  // Age spots (original)
  ctx.fillStyle = 'rgba(60,45,25,0.06)';
  for (let i = 0; i < 20; i++) {
    const sx2 = bx + ((i * 97 + 31) % (bw - 20)) + 10;
    const sy2 = by + ((i * 71 + 53) % (bh - 20)) + 10;
    ctx.beginPath(); ctx.ellipse(sx2, sy2, 4 + (i % 4) * 2, 2.5 + (i % 3), i * 0.5, 0, PI2); ctx.fill();
  }

  // === MEGA: Additional age spots with varying opacity and shape ===
  for (let i = 0; i < 15; i++) {
    const spotX = bx + 20 + ((i * 127 + 47) % (bw - 40));
    const spotY = by + 15 + ((i * 89 + 23) % (bh - 30));
    const spotAlpha = 0.02 + (i % 5) * 0.008;
    const spotRX = 3 + (i % 6) * 1.5;
    const spotRY = 2 + (i % 4) * 1.2;
    ctx.fillStyle = `rgba(50,35,18,${spotAlpha})`;
    ctx.beginPath(); ctx.ellipse(spotX, spotY, spotRX, spotRY, i * 0.9, 0, PI2); ctx.fill();
    // Ring stain effect for some
    if (i % 4 === 0) {
      ctx.strokeStyle = `rgba(55,40,20,${spotAlpha * 0.6})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.ellipse(spotX, spotY, spotRX + 2, spotRY + 1.5, i * 0.9, 0, PI2); ctx.stroke();
    }
  }

  // === MEGA: Ink blots (3 dark splotches with irregular edges) ===
  if (!_hudDialogueInkBlots) {
    _hudDialogueInkBlots = [];
    for (let ib = 0; ib < 3; ib++) {
      _hudDialogueInkBlots.push({
        x: bx + bw * (0.6 + ib * 0.12),
        y: by + bh * (0.3 + ib * 0.2),
        r: 3 + ib * 1.5,
        blobs: [],
      });
      for (let bb = 0; bb < 5; bb++) {
        _hudDialogueInkBlots[ib].blobs.push({
          dx: (Math.sin(ib * 3.7 + bb * 2.1) * 0.6) * _hudDialogueInkBlots[ib].r,
          dy: (Math.cos(ib * 2.3 + bb * 1.7) * 0.5) * _hudDialogueInkBlots[ib].r,
          r: 1 + Math.sin(ib + bb) * 0.8,
        });
      }
    }
  }
  for (const blot of _hudDialogueInkBlots) {
    // Main ink body
    ctx.fillStyle = 'rgba(15,10,5,0.04)';
    ctx.beginPath(); ctx.arc(blot.x, blot.y, blot.r, 0, PI2); ctx.fill();
    // Irregular sub-blobs
    for (const bb of blot.blobs) {
      ctx.fillStyle = 'rgba(10,8,3,0.03)';
      ctx.beginPath(); ctx.arc(blot.x + bb.dx, blot.y + bb.dy, bb.r, 0, PI2); ctx.fill();
    }
    // Feathered edge
    const inkGrad = ctx.createRadialGradient(blot.x, blot.y, blot.r * 0.3, blot.x, blot.y, blot.r * 1.5);
    inkGrad.addColorStop(0, 'rgba(10,5,2,0.03)');
    inkGrad.addColorStop(1, 'rgba(10,5,2,0)');
    ctx.fillStyle = inkGrad;
    ctx.fillRect(blot.x - blot.r * 2, blot.y - blot.r * 2, blot.r * 4, blot.r * 4);
  }

  // Parchment rule lines
  ctx.strokeStyle = 'rgba(100,80,50,0.04)'; ctx.lineWidth = 0.8;
  for (let yy = by + 12; yy < by + bh - 10; yy += 4) {
    ctx.beginPath(); ctx.moveTo(bx + 10, yy);
    for (let xx = bx + 10; xx < bx + bw - 10; xx += 12) {
      ctx.lineTo(xx, yy + Math.sin(xx * 0.15 + yy * 0.08) * 0.5);
    }
    ctx.stroke();
  }
  // Torn edge effect
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (let tx = bx + 5; tx < bx + bw - 5; tx += 3) {
    const th2 = 1 + Math.sin(tx * 0.3 + 42) * 1.5;
    ctx.fillRect(tx, by, 2, Math.max(0, th2));
  }

  // Ornate wooden frame
  drawOrnateFrame(bx, by, bw, bh, th);

  // ===== NPC PORTRAIT AREA =====
  const portCX = bx + 42, portCY = by + 42, portR = 24;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.arc(portCX + 2, portCY + 2, portR + 3, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(15,10,5,0.85)';
  ctx.beginPath(); ctx.arc(portCX, portCY, portR + 2, 0, PI2); ctx.fill();
  const spriteColors = {
    eishka: '#7a3a9a', beetle: '#8a6a30', ant: '#6a3020', beetle_elder: '#5a7a3a',
    moth: '#aa88cc', firefly: '#ccdd44', caterpillar: '#6aaa40', ladybug: '#cc3333',
    dragonfly: '#30a0d0', stag_beetle: '#5a3020', honeybee: '#e8c030',
    mantis: '#4a8a4a', cricket: '#6a5a30', weevil: '#5a4a3a',
    atlas_moth: '#aa7788', luna_moth: '#88ccaa', pill_bug: '#7a7a8a',
    cave_spider: '#4a4a5a', lantern_bug: '#ddcc44',
  };
  const portColor = spriteColors[d.npc?.sprite] || '#8a8a6a';
  const pg = ctx.createRadialGradient(portCX - 4, portCY - 4, 2, portCX, portCY, portR);
  pg.addColorStop(0, lightenColor(portColor, 50)); pg.addColorStop(0.4, lightenColor(portColor, 15));
  pg.addColorStop(0.8, portColor); pg.addColorStop(1, lightenColor(portColor, -35));
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(portCX, portCY, portR, 0, PI2); ctx.fill();
  // Eyes
  const eyeSpacing = 5;
  for (const side of [-1, 1]) {
    const ex = portCX + side * eyeSpacing, ey = portCY - 5;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(ex, ey, 3.5, 4, 0, 0, PI2); ctx.fill();
    const irisGrad = ctx.createRadialGradient(ex, ey, 0, ex, ey, 2.5);
    irisGrad.addColorStop(0, '#222'); irisGrad.addColorStop(0.5, lightenColor(portColor, -20)); irisGrad.addColorStop(1, '#111');
    ctx.fillStyle = irisGrad;
    ctx.beginPath(); ctx.arc(ex, ey, 2, 0, PI2); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(ex, ey, 1, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(ex - 0.8, ey - 1, 0.8, 0, PI2); ctx.fill();
  }
  ctx.strokeStyle = lightenColor(portColor, -30); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(portCX, portCY + 6, 4, 0.2, Math.PI - 0.2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath(); ctx.ellipse(portCX - 6, portCY - 10, 8, 5, -0.3, 0, PI2); ctx.fill();
  // Portrait frame ring
  ctx.strokeStyle = '#8a7040'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(portCX, portCY, portR + 1, 0, PI2); ctx.stroke();
  ctx.strokeStyle = '#c8a860'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(portCX, portCY, portR + 3, 0, PI2); ctx.stroke();

  // === MEGA: Gem corners on portrait frame ===
  const gemCorners = [
    [portCX - portR - 1, portCY - portR - 1],
    [portCX + portR + 1, portCY - portR - 1],
    [portCX - portR - 1, portCY + portR + 1],
    [portCX + portR + 1, portCY + portR + 1],
  ];
  const gemColors = ['#dd4444', '#44dd44', '#4444dd', '#dddd44'];
  for (let gi = 0; gi < gemCorners.length; gi++) {
    const [gx, gy] = gemCorners[gi];
    const gShimmer = 0.6 + Math.sin(t * 3 + gi * 1.5) * 0.4;
    // Gem setting (gold circle)
    ctx.strokeStyle = '#a89060'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(gx, gy, 4, 0, PI2); ctx.stroke();
    // Gem body
    const gGrad = ctx.createRadialGradient(gx - 1, gy - 1, 0, gx, gy, 3);
    gGrad.addColorStop(0, '#fff');
    gGrad.addColorStop(0.3, lightenColor(gemColors[gi], 30));
    gGrad.addColorStop(1, gemColors[gi]);
    ctx.fillStyle = gGrad;
    ctx.beginPath(); ctx.arc(gx, gy, 3, 0, PI2); ctx.fill();
    // Specular
    ctx.fillStyle = `rgba(255,255,255,${0.5 * gShimmer})`;
    ctx.beginPath(); ctx.arc(gx - 0.8, gy - 0.8, 1, 0, PI2); ctx.fill();
    // Glow
    const gGlow = ctx.createRadialGradient(gx, gy, 1, gx, gy, 8);
    gGlow.addColorStop(0, `${gemColors[gi]}${Math.floor(gShimmer * 40).toString(16).padStart(2, '0')}`);
    gGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gGlow;
    ctx.fillRect(gx - 8, gy - 8, 16, 16);
  }

  // ===== FLOATING NAME PLATE =====
  ctx.font = 'bold 14px monospace';
  const nameW = ctx.measureText(d.name).width + 30;
  const npX = bx + 72, npY = by - 14;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(npX + 2, npY + 2, nameW, 26);
  const npGrad = ctx.createLinearGradient(npX, npY, npX, npY + 26);
  npGrad.addColorStop(0, 'rgba(50,38,20,0.96)'); npGrad.addColorStop(1, 'rgba(35,25,14,0.96)');
  ctx.fillStyle = npGrad;
  ctx.fillRect(npX, npY, nameW, 26);
  ctx.strokeStyle = '#a89060'; ctx.lineWidth = 1.5;
  ctx.strokeRect(npX, npY, nameW, 26);
  ctx.strokeStyle = '#c8a860'; ctx.lineWidth = 0.5;
  ctx.strokeRect(npX + 2, npY + 2, nameW - 4, 22);
  ctx.fillStyle = '#c8a860';
  for (const [dx, dy] of [[4, 4], [nameW - 4, 4], [4, 22], [nameW - 4, 22]]) {
    ctx.beginPath(); ctx.arc(npX + dx, npY + dy, 1.5, 0, PI2); ctx.fill();
  }
  ctx.fillStyle = '#e8d8a0'; ctx.textAlign = 'left';
  ctx.fillText(d.name, npX + 15, npY + 18);

  // ===== DIALOGUE TEXT (typewriter) =====
  ctx.fillStyle = '#d8d0c0'; ctx.font = '13px monospace';
  const textLine = d.lines[d.lineIndex].substring(0, d.charIndex);
  const words = textLine.split(' ');
  let line = '', ly = by + 28;
  const textStartX = bx + 76;
  const maxW = bw - 100;
  for (const word of words) {
    const test = line + (line ? ' ' : '') + word;
    if (ctx.measureText(test).width > maxW) {
      ctx.fillText(line, textStartX, ly);
      line = word; ly += 18;
    } else line = test;
  }
  ctx.fillText(line, textStartX, ly);

  // === MEGA: Animated quill pen cursor instead of block cursor ===
  if (d.charIndex < d.lines[d.lineIndex].length) {
    const cursorX = textStartX + ctx.measureText(line).width + 4;
    _hudQuillBob += 0.05;
    const quillBob = Math.sin(_hudQuillBob * 4) * 2;
    const quillAngle = Math.sin(_hudQuillBob * 2) * 0.15;
    const qAlpha = 0.4 + Math.sin(t * 6) * 0.3;

    ctx.save();
    ctx.translate(cursorX, ly - 5 + quillBob);
    ctx.rotate(quillAngle - 0.3);
    // Quill feather (plume)
    ctx.fillStyle = `rgba(180,160,120,${qAlpha})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-3, -8, -1, -16);
    ctx.quadraticCurveTo(1, -14, 2, -8);
    ctx.quadraticCurveTo(4, -12, 3, -18);
    ctx.quadraticCurveTo(1, -10, 0, 0);
    ctx.fill();
    // Feather spine
    ctx.strokeStyle = `rgba(120,100,60,${qAlpha})`; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1, -16); ctx.stroke();
    // Quill tip (nib)
    ctx.fillStyle = `rgba(60,40,20,${qAlpha})`;
    ctx.beginPath();
    ctx.moveTo(-0.5, 0); ctx.lineTo(0, 4); ctx.lineTo(0.5, 0);
    ctx.closePath(); ctx.fill();
    // Ink drop at tip
    ctx.fillStyle = `rgba(20,15,10,${qAlpha * 0.5})`;
    ctx.beginPath(); ctx.arc(0, 4, 0.8, 0, PI2); ctx.fill();
    ctx.restore();
  }

  // ===== CONTINUE / CLOSE PROMPT =====
  if (d.charIndex >= d.lines[d.lineIndex].length) {
    const isLast = d.lineIndex >= d.lines.length - 1;
    const promptText = isLast ? '[E] Close' : '[E] Continue';
    const bounce = Math.sin(t * 5) * 3;
    const promptX = bx + bw - 22;
    const promptY = by + bh - 18 + bounce;
    ctx.textAlign = 'right'; ctx.font = 'bold 12px monospace';
    ctx.fillStyle = `rgba(200,180,100,${0.08 + Math.sin(t * 3) * 0.04})`;
    const pW = ctx.measureText(promptText).width + 24;
    ctx.fillRect(promptX - pW, promptY - 14, pW + 4, 22);
    ctx.fillStyle = '#a89060';
    ctx.fillText(promptText, promptX, promptY);
    if (!isLast) {
      const arrowX = promptX + 6;
      for (let tr = 0; tr < 3; tr++) {
        ctx.fillStyle = `rgba(168,144,96,${0.1 * (3 - tr)})`;
        ctx.beginPath();
        ctx.moveTo(arrowX + tr * 2, promptY - 8);
        ctx.lineTo(arrowX + 7 + tr * 2, promptY - 4);
        ctx.lineTo(arrowX + tr * 2, promptY); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#c8a860';
      ctx.beginPath();
      ctx.moveTo(arrowX, promptY - 8); ctx.lineTo(arrowX + 7, promptY - 4);
      ctx.lineTo(arrowX, promptY); ctx.closePath(); ctx.fill();
    }
  }

  // ===== EMOTION INDICATORS =====
  const currentText = d.lines[d.lineIndex];
  if (currentText.includes('!') && d.charIndex > currentText.indexOf('!')) {
    const eX = bx + bw - 50, eY = by + 18;
    const ePulse = 0.8 + Math.sin(t * 5) * 0.2;
    ctx.fillStyle = `rgba(255,200,80,${0.25 * ePulse})`;
    ctx.beginPath(); ctx.arc(eX, eY - 2, 10, 0, PI2); ctx.fill();
    ctx.fillStyle = `rgba(255,200,80,${0.5 * ePulse})`;
    ctx.font = 'bold 22px monospace'; ctx.textAlign = 'center';
    ctx.fillText('!', eX, eY + 4);
  }
  if (currentText.includes('?') && d.charIndex > currentText.indexOf('?')) {
    const eX = bx + bw - 32, eY = by + 18;
    const ePulse = 0.8 + Math.sin(t * 4) * 0.2;
    ctx.fillStyle = `rgba(100,180,255,${0.25 * ePulse})`;
    ctx.beginPath(); ctx.arc(eX, eY - 2, 10, 0, PI2); ctx.fill();
    ctx.fillStyle = `rgba(100,180,255,${0.5 * ePulse})`;
    ctx.font = 'bold 20px monospace'; ctx.textAlign = 'center';
    ctx.fillText('?', eX, eY + 4);
  }
  if (currentText.includes('...') && d.charIndex > currentText.indexOf('...') + 2) {
    const eX = bx + bw - 55, eY = by + 20;
    for (let di = 0; di < 3; di++) {
      const dPulse = 0.3 + Math.sin(t * 3 + di * 0.5) * 0.3;
      ctx.fillStyle = `rgba(160,160,140,${dPulse})`;
      ctx.beginPath(); ctx.arc(eX + di * 5, eY, 2, 0, PI2); ctx.fill();
    }
  }

  // ===== DIALOGUE PROGRESS DOTS =====
  const dotY = by + bh - 12;
  const totalLines = d.lines.length;
  for (let di = 0; di < totalLines; di++) {
    const dx2 = bx + 18 + di * 10;
    const isCurrent = di === d.lineIndex;
    if (di <= d.lineIndex) ctx.fillStyle = isCurrent ? '#c8a860' : '#a89060';
    else ctx.fillStyle = '#3a3028';
    ctx.beginPath(); ctx.arc(dx2, dotY, isCurrent ? 2.5 : 2, 0, PI2); ctx.fill();
    if (isCurrent) {
      ctx.strokeStyle = 'rgba(200,180,100,0.3)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(dx2, dotY, 4, 0, PI2); ctx.stroke();
    }
  }
}

// ============================================================
// renderMap — World map with sea creatures, clouds, mountains
// ============================================================
function renderMap() {
  const t = G.time;
  ctx.fillStyle = 'rgba(5,5,10,0.96)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const mcx = canvas.width / 2, mcy = canvas.height / 2;
  const mapW = Math.min(canvas.width - 36, 720), mapH = Math.min(canvas.height - 36, 540);
  const mx = mcx - mapW / 2, my = mcy - mapH / 2;

  // Parchment background
  const parchGrad = ctx.createRadialGradient(mcx, mcy, 20, mcx, mcy, mapW * 0.6);
  parchGrad.addColorStop(0, '#dccca4'); parchGrad.addColorStop(0.4, '#ccbb8e');
  parchGrad.addColorStop(0.7, '#bbaa7e'); parchGrad.addColorStop(1, '#aa9668');
  ctx.fillStyle = parchGrad;
  ctx.fillRect(mx, my, mapW, mapH);

  // Parchment texture noise
  for (let i = 0; i < 250; i++) {
    const px = mx + ((i * 97 + 31) % mapW);
    const py = my + ((i * 71 + 53) % mapH);
    ctx.fillStyle = `rgba(80,60,30,${0.015 + (i % 7) * 0.005})`;
    ctx.fillRect(px, py, 1 + (i % 4), 1 + (i % 2));
  }
  // Fold lines
  ctx.strokeStyle = 'rgba(70,50,25,0.04)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(mcx, my + 10); ctx.lineTo(mcx, my + mapH - 10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx + 10, mcy); ctx.lineTo(mx + mapW - 10, mcy); ctx.stroke();
  // Coffee stain
  ctx.strokeStyle = 'rgba(100,70,30,0.06)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(mx + mapW * 0.72, my + mapH * 0.28, 28, 0, PI2); ctx.stroke();

  // Burn/age edges
  for (const [gx1, gy1, gx2, gy2, rx, ry, rw, rh] of [
    [mx, my, mx, my + 15, mx, my, mapW, 15],
    [mx, my + mapH - 15, mx, my + mapH, mx, my + mapH - 15, mapW, 15],
    [mx, my, mx + 15, my, mx, my, 15, mapH],
    [mx + mapW - 15, my, mx + mapW, my, mx + mapW - 15, my, 15, mapH],
  ]) {
    const eg = ctx.createLinearGradient(gx1, gy1, gx2, gy2);
    eg.addColorStop(0, 'rgba(80,50,20,0.25)'); eg.addColorStop(1, 'rgba(80,50,20,0)');
    ctx.fillStyle = eg; ctx.fillRect(rx, ry, rw, rh);
  }

  // === MEGA: Mountain shading near hill/crystal areas ===
  const mtPositions = [
    { x: mcx + 140, y: mcy - 80, s: 1.2 },
    { x: mcx + 170, y: mcy - 70, s: 0.9 },
    { x: mcx + 155, y: mcy + 50, s: 1.0 },
    { x: mcx + 185, y: mcy + 60, s: 0.7 },
    { x: mcx - 60, y: mcy - 90, s: 0.8 },
  ];
  for (const mt of mtPositions) {
    const mSize = 15 * mt.s;
    // Shadow side
    ctx.fillStyle = 'rgba(90,70,40,0.08)';
    ctx.beginPath();
    ctx.moveTo(mt.x - mSize, mt.y + mSize * 0.6);
    ctx.lineTo(mt.x, mt.y - mSize);
    ctx.lineTo(mt.x + mSize * 0.3, mt.y + mSize * 0.6);
    ctx.closePath(); ctx.fill();
    // Light side
    ctx.fillStyle = 'rgba(140,120,80,0.06)';
    ctx.beginPath();
    ctx.moveTo(mt.x, mt.y - mSize);
    ctx.lineTo(mt.x + mSize, mt.y + mSize * 0.6);
    ctx.lineTo(mt.x + mSize * 0.3, mt.y + mSize * 0.6);
    ctx.closePath(); ctx.fill();
    // Snow cap
    ctx.fillStyle = 'rgba(220,210,180,0.1)';
    ctx.beginPath();
    ctx.moveTo(mt.x - mSize * 0.2, mt.y - mSize * 0.4);
    ctx.lineTo(mt.x, mt.y - mSize);
    ctx.lineTo(mt.x + mSize * 0.2, mt.y - mSize * 0.4);
    ctx.closePath(); ctx.fill();
  }

  // Vine border with leaves and berries
  ctx.strokeStyle = 'rgba(50,80,30,0.22)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(mx + 10, my + 6);
  for (let vx = mx + 10; vx < mx + mapW - 10; vx += 12) {
    ctx.lineTo(vx, my + 6 + Math.sin(vx * 0.06 + t * 0.3) * 3);
  }
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx + 10, my + mapH - 6);
  for (let vx = mx + 10; vx < mx + mapW - 10; vx += 12) {
    ctx.lineTo(vx, my + mapH - 6 + Math.sin(vx * 0.06 + t * 0.3 + 2) * 3);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(50,80,30,0.16)';
  for (let lx = mx + 22; lx < mx + mapW - 22; lx += 24) {
    const ly1 = my + 6 + Math.sin(lx * 0.06 + t * 0.3) * 3;
    const ly2 = my + mapH - 6 + Math.sin(lx * 0.06 + t * 0.3 + 2) * 3;
    ctx.beginPath(); ctx.ellipse(lx, ly1, 4, 2, Math.sin(lx * 0.1) * 0.4, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(lx, ly2, 4, 2, Math.sin(lx * 0.1) * 0.4, 0, PI2); ctx.fill();
  }
  for (let bx2 = mx + 35; bx2 < mx + mapW - 35; bx2 += 48) {
    const berry1Y = my + 6 + Math.sin(bx2 * 0.06 + t * 0.3) * 3;
    ctx.fillStyle = 'rgba(140,40,40,0.15)';
    ctx.beginPath(); ctx.arc(bx2, berry1Y + 3, 2, 0, PI2); ctx.fill();
  }

  // Triple-layer frame
  ctx.strokeStyle = '#3a2a14'; ctx.lineWidth = 5;
  ctx.strokeRect(mx - 2, my - 2, mapW + 4, mapH + 4);
  ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 2.5;
  ctx.strokeRect(mx + 2, my + 2, mapW - 4, mapH - 4);
  ctx.strokeStyle = '#8a7a50'; ctx.lineWidth = 1;
  ctx.strokeRect(mx + 5, my + 5, mapW - 10, mapH - 10);

  // Title
  ctx.fillStyle = '#3a2a10'; ctx.font = 'bold 22px monospace'; ctx.textAlign = 'center';
  ctx.fillText('~ World of Wildborne ~', mcx, my + 32);
  ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(mcx - 140, my + 38); ctx.lineTo(mcx + 140, my + 38); ctx.stroke();
  for (const dx of [-140, 140]) {
    ctx.save(); ctx.translate(mcx + dx, my + 38);
    ctx.rotate(Math.PI / 4); ctx.fillStyle = '#5a4a30';
    ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore();
  }

  // === MEGA: Drifting cloud patches ===
  if (!_hudMapClouds) {
    _hudMapClouds = [];
    for (let ci = 0; ci < 5; ci++) {
      _hudMapClouds.push({
        x: mx + mapW * (0.1 + ci * 0.2),
        y: my + mapH * (0.2 + (ci % 3) * 0.25),
        w: 30 + ci * 8,
        h: 12 + ci * 3,
        speed: 0.1 + ci * 0.03,
      });
    }
  }
  for (const cloud of _hudMapClouds) {
    const cx = cloud.x + Math.sin(t * cloud.speed) * 15;
    const cy = cloud.y + Math.cos(t * cloud.speed * 0.7) * 5;
    ctx.fillStyle = 'rgba(220,210,180,0.04)';
    ctx.beginPath(); ctx.ellipse(cx, cy, cloud.w, cloud.h, 0, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - cloud.w * 0.3, cy - cloud.h * 0.3, cloud.w * 0.6, cloud.h * 0.7, 0, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + cloud.w * 0.4, cy - cloud.h * 0.2, cloud.w * 0.5, cloud.h * 0.6, 0, 0, PI2); ctx.fill();
  }

  // ===== COMPASS ROSE =====
  const compX = mx + mapW - 44, compY = my + 48;
  ctx.fillStyle = 'rgba(200,180,120,0.1)';
  ctx.beginPath(); ctx.arc(compX, compY, 20, 0, PI2); ctx.fill();
  ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(compX, compY, 20, 0, PI2); ctx.stroke();
  ctx.strokeStyle = '#7a6a40'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.arc(compX, compY, 17, 0, PI2); ctx.stroke();
  ctx.strokeStyle = '#6a5a3a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(compX, compY - 17); ctx.lineTo(compX, compY + 17); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(compX - 17, compY); ctx.lineTo(compX + 17, compY); ctx.stroke();
  ctx.strokeStyle = 'rgba(100,80,50,0.4)'; ctx.lineWidth = 0.5;
  for (let di = 0; di < 4; di++) {
    const da = di * PI2 / 4 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(compX + Math.cos(da) * 12, compY + Math.sin(da) * 12);
    ctx.lineTo(compX - Math.cos(da) * 12, compY - Math.sin(da) * 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#3a2a10'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
  ctx.fillText('N', compX, compY - 22);
  ctx.fillText('S', compX, compY + 27);
  ctx.fillText('W', compX - 24, compY + 3);
  ctx.fillText('E', compX + 24, compY + 3);

  // === MEGA: Enhanced compass needle wobble (damped oscillation) ===
  const needleWobble = Math.sin(t * 1.2) * 0.12 * Math.exp(-Math.sin(t * 0.3) * 0.3);
  ctx.save(); ctx.translate(compX, compY); ctx.rotate(needleWobble);
  ctx.fillStyle = '#aa3030';
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.closePath(); ctx.fill();
  // Needle specular
  ctx.fillStyle = 'rgba(255,100,100,0.2)';
  ctx.beginPath(); ctx.moveTo(-0.5, -12); ctx.lineTo(0, -2); ctx.lineTo(2, -1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ddd';
  ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.closePath(); ctx.fill();
  const pinGrad = ctx.createRadialGradient(-0.5, -0.5, 0, 0, 0, 3);
  pinGrad.addColorStop(0, '#c8a860'); pinGrad.addColorStop(1, '#6a5020');
  ctx.fillStyle = pinGrad;
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, PI2); ctx.fill();
  ctx.restore();

  // === MEGA: Animated sea creatures (kraken tentacles at map edges) ===
  // Kraken tentacle (bottom-left)
  ctx.strokeStyle = 'rgba(60,80,50,0.1)'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let sx2 = mx + 12; sx2 < mx + 90; sx2 += 2) {
    const tentPhase = sx2 * 0.08 + t * 0.6;
    const ty = my + mapH - 22 + Math.sin(tentPhase) * 8 + Math.sin(tentPhase * 2.3) * 3;
    if (sx2 === mx + 12) ctx.moveTo(sx2, ty);
    else ctx.lineTo(sx2, ty);
  }
  ctx.stroke();
  // Suction cups on tentacle
  for (let sc = 0; sc < 5; sc++) {
    const scX = mx + 20 + sc * 14;
    const scY = my + mapH - 22 + Math.sin(scX * 0.08 + t * 0.6) * 8;
    ctx.fillStyle = 'rgba(70,90,55,0.07)';
    ctx.beginPath(); ctx.arc(scX, scY + 2, 1.5, 0, PI2); ctx.fill();
  }

  // Second tentacle (top-right, curling)
  ctx.strokeStyle = 'rgba(55,75,45,0.08)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let angle = 0; angle < Math.PI * 1.5; angle += 0.1) {
    const tentR = 15 + angle * 6;
    const tx = mx + mapW - 30 + Math.cos(angle + t * 0.3) * tentR * 0.15;
    const ty = my + 25 + Math.sin(angle + t * 0.3) * tentR * 0.12 + angle * 4;
    if (angle === 0) ctx.moveTo(tx, ty);
    else ctx.lineTo(tx, ty);
  }
  ctx.stroke();

  // Swimming fish (bottom-right)
  for (let fi = 0; fi < 3; fi++) {
    const fishPhase = t * 0.4 + fi * 2;
    const fishX2 = mx + mapW - 70 + Math.sin(fishPhase) * 25 + fi * 15;
    const fishY2 = my + mapH - 30 + Math.cos(fishPhase * 1.3) * 5 + fi * 4;
    const fishDir = Math.cos(fishPhase) > 0 ? 1 : -1;
    ctx.save();
    ctx.translate(fishX2, fishY2);
    ctx.scale(fishDir, 1);
    ctx.strokeStyle = `rgba(60,70,50,${0.06 + fi * 0.02})`; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(0, 0, 5 - fi, 2.5 - fi * 0.3, 0, 0, PI2); ctx.stroke();
    // Tail
    ctx.beginPath();
    ctx.moveTo(5 - fi, 0);
    ctx.lineTo(8 - fi, -2 + Math.sin(t * 3 + fi) * 0.5);
    ctx.lineTo(8 - fi, 2 + Math.sin(t * 3 + fi) * 0.5);
    ctx.closePath(); ctx.stroke();
    // Eye
    ctx.fillStyle = `rgba(50,50,40,${0.08 + fi * 0.02})`;
    ctx.beginPath(); ctx.arc(-2, -0.5, 0.5, 0, PI2); ctx.fill();
    ctx.restore();
  }

  // "Here be dragons" text
  ctx.fillStyle = 'rgba(80,60,30,0.08)'; ctx.font = 'italic 8px monospace'; ctx.textAlign = 'left';
  ctx.fillText('Here be dragons', mx + 15, my + mapH - 15);

  // === MEGA: Ship routes with dotted lines ===
  // Route between underwater village area and other coastal spots
  const shipRoutes = [
    { x1: mcx + 230, y1: mcy, x2: mcx + 165, y2: mcy + 75 }, // underwater to crystal
    { x1: mcx + 230, y1: mcy, x2: mcx + 165, y2: mcy - 115 }, // underwater to hill
  ];
  ctx.strokeStyle = 'rgba(50,80,120,0.1)'; ctx.lineWidth = 0.8;
  ctx.setLineDash([3, 5]);
  for (const route of shipRoutes) {
    ctx.beginPath(); ctx.moveTo(route.x1, route.y1);
    // Curved route
    const midX = (route.x1 + route.x2) / 2 + 20;
    const midY = (route.y1 + route.y2) / 2;
    ctx.quadraticCurveTo(midX, midY, route.x2, route.y2);
    ctx.stroke();
    // Tiny ship icon at midpoint
    const shipX = midX - 5;
    const shipY = midY;
    ctx.fillStyle = 'rgba(60,50,30,0.06)';
    ctx.beginPath();
    ctx.moveTo(shipX - 4, shipY); ctx.lineTo(shipX + 4, shipY);
    ctx.lineTo(shipX + 3, shipY + 2); ctx.lineTo(shipX - 3, shipY + 2);
    ctx.closePath(); ctx.fill();
    // Mast
    ctx.strokeStyle = 'rgba(60,50,30,0.06)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(shipX, shipY); ctx.lineTo(shipX, shipY - 4); ctx.stroke();
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = 'rgba(50,80,120,0.1)'; ctx.lineWidth = 0.8;
  }
  ctx.setLineDash([]);

  // Locations
  const cx2 = mcx, cy2 = mcy + 15;
  const locations = [
    { name: 'Starting Glade', x: cx2 - 210, y: cy2 - 20, id: 'starting_glade', icon: 'glade' },
    { name: 'Whispering Woods', x: cx2 - 95, y: cy2 - 20, id: 'whispering_woods', icon: 'tree' },
    { name: 'Deep Forest', x: cx2 - 95, y: cy2 + 48, id: 'deep_forest', icon: 'tree' },
    { name: 'Underground Grove', x: cx2 - 95, y: cy2 + 115, id: 'underground_grove', icon: 'cave' },
    { name: 'Forest Crossroads', x: cx2 + 75, y: cy2 - 20, id: 'forest_crossroads', icon: 'cross' },
    { name: 'Treetop Village', x: cx2 - 20, y: cy2 - 115, id: 'treetop_village', orb: '#d4aa40', icon: 'village' },
    { name: 'Hill Village', x: cx2 + 165, y: cy2 - 115, id: 'hill_village', orb: '#7a9a5a', icon: 'village' },
    { name: 'Underwater Village', x: cx2 + 230, y: cy2 - 20, id: 'underwater_village', orb: '#3a8aba', icon: 'village' },
    { name: 'Mushroom Hollow', x: cx2 - 20, y: cy2 + 75, id: 'mushroom_village', orb: '#8a3a8a', icon: 'village' },
    { name: 'Crystal Caverns', x: cx2 + 165, y: cy2 + 75, id: 'crystal_village', orb: '#4ac8e8', icon: 'village' },
    { name: 'Shadow Thicket', x: cx2 + 75, y: cy2 + 135, id: 'shadow_village', orb: '#6a4a8a', icon: 'village' },
    { name: 'The Great Tree', x: cx2 + 75, y: cy2 - 140, id: 'great_tree_entrance', icon: 'bigtree' },
  ];

  // Dotted road connections
  const connections = [
    [0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [4, 6], [4, 7], [4, 8], [4, 9], [4, 10], [4, 11],
  ];
  for (const [a, b] of connections) {
    const la = locations[a], lb = locations[b];
    const rdx = lb.x - la.x, rdy = lb.y - la.y;
    const dist2 = Math.sqrt(rdx * rdx + rdy * rdy);
    const steps = Math.floor(dist2 / 4);
    for (let s = 0; s < steps; s++) {
      const tVal = s / steps;
      const dotSize = (s % 3 === 0) ? 1.5 : 0.8;
      ctx.fillStyle = (s % 3 === 0) ? '#6a5a3a' : '#8a7a5a';
      ctx.beginPath(); ctx.arc(la.x + rdx * tVal, la.y + rdy * tVal, dotSize, 0, PI2); ctx.fill();
    }
  }

  // Location icons (original code preserved)
  for (const loc of locations) {
    const isCurrent = G.areaId === loc.id || G.areaId?.startsWith(loc.id);
    const hasOrb = loc.orb && G.orbs.includes(loc.id);
    const bossDefeated = G.bossesDefeated.includes(loc.id + '_arena');
    if (isCurrent) {
      const pulse = 0.25 + Math.sin(t * 3) * 0.15;
      const pg2 = ctx.createRadialGradient(loc.x, loc.y, 2, loc.x, loc.y, 25);
      pg2.addColorStop(0, `rgba(255,220,80,${pulse})`);
      pg2.addColorStop(0.5, `rgba(255,220,80,${pulse * 0.3})`);
      pg2.addColorStop(1, 'rgba(255,220,80,0)');
      ctx.fillStyle = pg2; ctx.fillRect(loc.x - 25, loc.y - 25, 50, 50);
      ctx.strokeStyle = `rgba(255,220,80,${0.25 + Math.sin(t * 3) * 0.2})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 16 + Math.sin(t * 2) * 2, 0, PI2); ctx.stroke();
    }
    const ic = loc.icon;
    if (ic === 'village') {
      ctx.fillStyle = isCurrent ? '#5a3a1a' : '#6a5a3a';
      ctx.fillRect(loc.x - 6, loc.y - 2, 12, 9);
      ctx.beginPath(); ctx.moveTo(loc.x - 8, loc.y - 2); ctx.lineTo(loc.x, loc.y - 10);
      ctx.lineTo(loc.x + 8, loc.y - 2); ctx.closePath();
      ctx.fillStyle = '#8a4a2a'; ctx.fill();
      ctx.fillStyle = '#5a4a3a'; ctx.fillRect(loc.x + 3, loc.y - 13, 3, 7);
      ctx.fillStyle = 'rgba(100,100,100,0.15)';
      for (let si = 0; si < 3; si++) {
        ctx.beginPath();
        ctx.arc(loc.x + 4.5 + Math.sin(t * 0.8 + loc.x + si * 0.5) * 1.5, loc.y - 16 - si * 3, 2 - si * 0.5, 0, PI2);
        ctx.fill();
      }
      ctx.fillStyle = '#3a2a1a'; ctx.fillRect(loc.x - 1, loc.y + 2, 3, 5);
      ctx.fillStyle = '#aa9a60'; ctx.fillRect(loc.x + 2, loc.y, 2, 2);
    } else if (ic === 'bigtree') {
      ctx.fillStyle = '#4a3a1a'; ctx.fillRect(loc.x - 3, loc.y - 2, 6, 14);
      ctx.fillStyle = '#3a6a2a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y - 8, 11, 0, PI2); ctx.fill();
      ctx.fillStyle = '#4a7a3a';
      ctx.beginPath(); ctx.arc(loc.x - 3, loc.y - 11, 7, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a8a4a';
      ctx.beginPath(); ctx.arc(loc.x + 4, loc.y - 9, 6, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,200,${0.3 + Math.sin(t * 2 + 1) * 0.2})`;
      ctx.beginPath(); ctx.arc(loc.x, loc.y - 15, 1.5, 0, PI2); ctx.fill();
    } else if (ic === 'cave') {
      ctx.fillStyle = '#5a5a5a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 10, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(loc.x, loc.y, 7, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#4a4a4a';
      for (let si = 0; si < 3; si++) {
        ctx.beginPath();
        ctx.moveTo(loc.x - 4 + si * 3, loc.y - 4); ctx.lineTo(loc.x - 3.5 + si * 3, loc.y + 1);
        ctx.lineTo(loc.x - 4.5 + si * 3, loc.y - 4); ctx.fill();
      }
    } else if (ic === 'cross') {
      ctx.strokeStyle = '#6a5a3a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(loc.x - 7, loc.y); ctx.lineTo(loc.x + 7, loc.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(loc.x, loc.y - 7); ctx.lineTo(loc.x, loc.y + 7); ctx.stroke();
      ctx.fillStyle = '#8a7a5a'; ctx.beginPath(); ctx.arc(loc.x, loc.y, 3.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#aa9a6a'; ctx.beginPath(); ctx.arc(loc.x, loc.y, 1.5, 0, PI2); ctx.fill();
    } else {
      ctx.fillStyle = '#4a7a3a'; ctx.beginPath(); ctx.arc(loc.x, loc.y - 3, 7, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a8a4a'; ctx.beginPath(); ctx.arc(loc.x + 2, loc.y - 5, 4, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a3a1a'; ctx.fillRect(loc.x - 1, loc.y + 3, 2, 5);
    }
    // Orb indicator
    if (loc.orb) {
      const orbX = loc.x + 15, orbY = loc.y - 13;
      ctx.beginPath(); ctx.arc(orbX, orbY, 5.5, 0, PI2);
      if (hasOrb) {
        const orbGrad = ctx.createRadialGradient(orbX - 1.5, orbY - 1.5, 0, orbX, orbY, 5.5);
        orbGrad.addColorStop(0, '#fff'); orbGrad.addColorStop(0.3, lightenColor(loc.orb, 25)); orbGrad.addColorStop(1, loc.orb);
        ctx.fillStyle = orbGrad;
      } else ctx.fillStyle = 'rgba(50,50,50,0.5)';
      ctx.fill();
      ctx.strokeStyle = hasOrb ? loc.orb : '#555'; ctx.lineWidth = 1; ctx.stroke();
      if (hasOrb) {
        const og2 = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 12);
        og2.addColorStop(0, `${loc.orb}44`); og2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = og2; ctx.fillRect(orbX - 12, orbY - 12, 24, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath(); ctx.arc(orbX - 1.5, orbY - 2, 1.5, 0, PI2); ctx.fill();
      }
    }

    // === MEGA: Labels with better typography (drop shadow + emboss) ===
    ctx.font = isCurrent ? 'bold 10px monospace' : '9px monospace'; ctx.textAlign = 'center';
    // Drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillText(loc.name, loc.x + 1, loc.y + 23);
    // Light emboss (above)
    ctx.fillStyle = 'rgba(220,200,150,0.06)';
    ctx.fillText(loc.name, loc.x, loc.y + 20);
    // Main text
    ctx.fillStyle = isCurrent ? '#2a1a0a' : '#4a3a20';
    ctx.fillText(loc.name, loc.x, loc.y + 21);
    if (bossDefeated) {
      ctx.fillStyle = '#2a6a2a'; ctx.font = 'bold 11px monospace';
      ctx.fillText('✓', loc.x + ctx.measureText(loc.name).width / 2 + 6, loc.y + 21);
    }
  }

  // ===== LEGEND =====
  const legX = mx + 12, legY = my + mapH - 65;
  ctx.fillStyle = 'rgba(200,180,120,0.2)';
  ctx.fillRect(legX, legY, 95, 55);
  ctx.strokeStyle = 'rgba(90,70,40,0.3)'; ctx.lineWidth = 0.5;
  ctx.strokeRect(legX, legY, 95, 55);
  ctx.fillStyle = '#5a4a30'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'left';
  ctx.fillText('LEGEND', legX + 4, legY + 10);
  ctx.fillStyle = '#6a5a3a'; ctx.fillRect(legX + 6, legY + 15, 5, 4);
  ctx.fillText('Village', legX + 16, legY + 19);
  ctx.fillStyle = '#4a7a3a'; ctx.beginPath(); ctx.arc(legX + 8, legY + 28, 3, 0, PI2); ctx.fill();
  ctx.fillText('Forest', legX + 16, legY + 30);
  ctx.fillStyle = '#d4aa40'; ctx.beginPath(); ctx.arc(legX + 8, legY + 40, 2.5, 0, PI2); ctx.fill();
  ctx.fillText('Orb', legX + 16, legY + 42);
  ctx.fillStyle = '#ffe040'; ctx.beginPath(); ctx.arc(legX + 8, legY + 50, 2, 0, PI2); ctx.fill();
  ctx.fillText('You', legX + 16, legY + 52);

  // Quest bar
  const questObjs = {
    explore: 'Explore the forest', find_eishka: 'Find Eishka underground',
    collect_orbs: `Collect Orbs (${G.orbs.length}/6)`, return_eishka: 'Return to Eishka',
    enter_tree: 'Go to the Great Tree', climb_tree: 'Ascend the Great Tree',
    final_boss: 'Defeat the Hollow King',
  };
  if (questObjs[G.questState]) {
    const qpW = 360, qpH = 30;
    const qpX = mcx - qpW / 2, qpY = my + mapH - 40;
    ctx.fillStyle = 'rgba(30,22,14,0.93)'; ctx.fillRect(qpX, qpY, qpW, qpH);
    ctx.strokeStyle = '#8a7a4a'; ctx.lineWidth = 1; ctx.strokeRect(qpX, qpY, qpW, qpH);
    ctx.fillStyle = '#e8d8a0'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
    ctx.fillText(`Quest: ${questObjs[G.questState]}`, mcx, qpY + 20);
  }
  ctx.fillStyle = '#5a4a30'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
  ctx.fillText('Press Q to close', mcx, my + mapH + 20);
}

// ============================================================
// renderShop — Shop UI with wood details, candle, herbs
// ============================================================
function renderShop() {
  if (!G.shopItems) return;
  const t = G.time;
  const th = G.area?.theme || 'forest';

  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const shopW = Math.min(canvas.width - 40, 600), shopH = Math.min(canvas.height - 40, 440);
  const sx = (canvas.width - shopW) / 2, sy = (canvas.height - shopH) / 2;

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(sx + 6, sy + 6, shopW, shopH);

  // Main wood background
  const woodGrad = ctx.createLinearGradient(sx, sy, sx, sy + shopH);
  woodGrad.addColorStop(0, '#3a2a16');
  woodGrad.addColorStop(0.3, '#2e2010');
  woodGrad.addColorStop(0.6, '#3a2a16');
  woodGrad.addColorStop(1, '#2a1c0e');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(sx, sy, shopW, shopH);

  // Wood grain pattern
  ctx.strokeStyle = 'rgba(60,45,25,0.08)'; ctx.lineWidth = 1;
  for (let gy = sy + 5; gy < sy + shopH - 5; gy += 3) {
    ctx.beginPath(); ctx.moveTo(sx + 5, gy);
    for (let gx = sx + 5; gx < sx + shopW - 5; gx += 8) {
      ctx.lineTo(gx, gy + Math.sin(gx * 0.04 + gy * 0.02) * 1.5);
    }
    ctx.stroke();
  }

  // === MEGA: Wood knot details (3 knots with concentric rings) ===
  const knotPositions = [
    { x: sx + shopW * 0.15, y: sy + shopH * 0.3, r: 12 },
    { x: sx + shopW * 0.75, y: sy + shopH * 0.6, r: 9 },
    { x: sx + shopW * 0.5, y: sy + shopH * 0.85, r: 10 },
  ];
  for (const knot of knotPositions) {
    // Dark center
    const kGrad = ctx.createRadialGradient(knot.x, knot.y, 0, knot.x, knot.y, knot.r);
    kGrad.addColorStop(0, 'rgba(20,12,5,0.15)');
    kGrad.addColorStop(0.4, 'rgba(30,18,8,0.1)');
    kGrad.addColorStop(0.8, 'rgba(50,35,18,0.06)');
    kGrad.addColorStop(1, 'rgba(60,45,25,0)');
    ctx.fillStyle = kGrad;
    ctx.beginPath(); ctx.arc(knot.x, knot.y, knot.r, 0, PI2); ctx.fill();
    // Concentric rings
    for (let ri = 2; ri < knot.r; ri += 2) {
      ctx.strokeStyle = `rgba(45,30,15,${0.06 - ri * 0.005})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.ellipse(knot.x, knot.y, ri, ri * 0.8, 0.3, 0, PI2);
      ctx.stroke();
    }
  }

  // Panel shelf / divider
  ctx.fillStyle = '#4a3820';
  ctx.fillRect(sx + 10, sy + 36, shopW - 20, 2);
  ctx.fillStyle = 'rgba(100,80,50,0.15)';
  ctx.fillRect(sx + 10, sy + 35, shopW - 20, 1);

  // Frame
  drawOrnateFrame(sx, sy, shopW, shopH, th);

  // Title banner
  const bannerGrad = ctx.createLinearGradient(sx, sy + 4, sx, sy + 32);
  bannerGrad.addColorStop(0, 'rgba(50,38,20,0.9)');
  bannerGrad.addColorStop(1, 'rgba(35,25,14,0.9)');
  ctx.fillStyle = bannerGrad;
  ctx.fillRect(sx + 10, sy + 4, shopW - 20, 28);
  ctx.strokeStyle = '#a89060'; ctx.lineWidth = 0.8;
  ctx.strokeRect(sx + 10, sy + 4, shopW - 20, 28);
  ctx.fillStyle = '#e8d8a0'; ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center';
  ctx.fillText('~ Merchant\'s Wares ~', sx + shopW / 2, sy + 24);

  // Coins display
  ctx.textAlign = 'right'; ctx.font = 'bold 13px monospace';
  ctx.fillStyle = '#c8a860';
  ctx.fillText(`${G.coins} coins`, sx + shopW - 20, sy + 24);
  // Mini coin icon
  const mcX = sx + shopW - ctx.measureText(`${G.coins} coins`).width - 30;
  ctx.fillStyle = '#d4a830';
  ctx.beginPath(); ctx.arc(mcX, sy + 20, 5, 0, PI2); ctx.fill();
  ctx.strokeStyle = '#a08020'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(mcX, sy + 20, 5, 0, PI2); ctx.stroke();

  // === MEGA: Stacked coins beside total ===
  for (let ci = 0; ci < Math.min(G.coins, 5); ci++) {
    const coinStackX = mcX - 12;
    const coinStackY = sy + 24 - ci * 2.5;
    ctx.fillStyle = `rgba(212,168,48,${0.3 - ci * 0.04})`;
    ctx.beginPath(); ctx.ellipse(coinStackX, coinStackY, 4, 1.5, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,128,32,0.2)'; ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.ellipse(coinStackX, coinStackY, 4, 1.5, 0, 0, PI2); ctx.stroke();
  }

  // === MEGA: Candle flicker (top-left corner) ===
  _hudShopCandleFlicker += 0.08;
  const candleX = sx + 24, candleY = sy + shopH - 30;
  // Candle body
  ctx.fillStyle = '#c8b888';
  ctx.fillRect(candleX - 3, candleY, 6, 18);
  // Wax drips
  ctx.fillStyle = '#d8c898';
  ctx.beginPath();
  ctx.moveTo(candleX - 4, candleY + 2);
  ctx.quadraticCurveTo(candleX - 5, candleY + 8, candleX - 3, candleY + 12);
  ctx.lineTo(candleX - 3, candleY + 2);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(candleX + 4, candleY + 4);
  ctx.quadraticCurveTo(candleX + 5, candleY + 10, candleX + 3, candleY + 14);
  ctx.lineTo(candleX + 3, candleY + 4);
  ctx.closePath(); ctx.fill();
  // Wick
  ctx.strokeStyle = '#3a3020'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(candleX, candleY); ctx.lineTo(candleX, candleY - 5); ctx.stroke();
  // Flame
  const flameFlicker = Math.sin(_hudShopCandleFlicker * 5) * 1.5 + Math.sin(_hudShopCandleFlicker * 11) * 0.5;
  const flameH = 8 + Math.sin(_hudShopCandleFlicker * 3) * 1.5;
  // Outer flame (orange)
  const fGrad1 = ctx.createRadialGradient(candleX + flameFlicker * 0.3, candleY - 5 - flameH * 0.4, 0, candleX, candleY - 3, flameH);
  fGrad1.addColorStop(0, 'rgba(255,220,100,0.9)');
  fGrad1.addColorStop(0.4, 'rgba(255,160,40,0.6)');
  fGrad1.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = fGrad1;
  ctx.beginPath();
  ctx.moveTo(candleX - 3, candleY - 3);
  ctx.quadraticCurveTo(candleX + flameFlicker, candleY - 5 - flameH, candleX + 3, candleY - 3);
  ctx.closePath(); ctx.fill();
  // Inner flame (white-yellow)
  ctx.fillStyle = 'rgba(255,255,220,0.5)';
  ctx.beginPath();
  ctx.moveTo(candleX - 1.5, candleY - 3);
  ctx.quadraticCurveTo(candleX + flameFlicker * 0.5, candleY - 3 - flameH * 0.5, candleX + 1.5, candleY - 3);
  ctx.closePath(); ctx.fill();
  // Light glow on surrounding area
  const candleGlow = ctx.createRadialGradient(candleX, candleY - 8, 2, candleX, candleY - 5, 60);
  candleGlow.addColorStop(0, `rgba(255,200,80,${0.06 + Math.sin(_hudShopCandleFlicker * 7) * 0.02})`);
  candleGlow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = candleGlow;
  ctx.fillRect(candleX - 60, candleY - 65, 120, 120);

  // === MEGA: Hanging dried herbs (top-right corner) ===
  _hudShopHerbSwing += 0.03;
  const herbBaseX = sx + shopW - 35, herbBaseY = sy + 10;
  for (let hi = 0; hi < 3; hi++) {
    const hx = herbBaseX - hi * 14;
    const swing = Math.sin(_hudShopHerbSwing * 2 + hi * 0.8) * 3;
    // String
    ctx.strokeStyle = 'rgba(120,100,60,0.3)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(hx, herbBaseY); ctx.lineTo(hx + swing, herbBaseY + 18); ctx.stroke();
    // Herb bundle
    const herbColors = ['rgba(70,100,40,0.2)', 'rgba(90,80,50,0.2)', 'rgba(60,90,55,0.2)'];
    ctx.fillStyle = herbColors[hi];
    // Leaves
    for (let li = 0; li < 4; li++) {
      const leafAngle = (li / 4) * Math.PI - Math.PI / 2 + swing * 0.03;
      const lx = hx + swing + Math.cos(leafAngle) * 4;
      const ly = herbBaseY + 18 + Math.sin(leafAngle) * 2 + li * 2;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(leafAngle);
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 1.5, 0, 0, PI2); ctx.fill();
      ctx.restore();
    }
    // Tie point
    ctx.fillStyle = 'rgba(140,100,50,0.2)';
    ctx.fillRect(hx + swing - 2, herbBaseY + 16, 4, 3);
  }

  // === MEGA: Merchant shadow (subtle silhouette behind counter) ===
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  const merchX = sx + shopW / 2;
  const merchY = sy + 46;
  // Head
  ctx.beginPath(); ctx.arc(merchX, merchY - 15, 10, 0, PI2); ctx.fill();
  // Body
  ctx.beginPath();
  ctx.moveTo(merchX - 12, merchY - 5);
  ctx.lineTo(merchX - 18, merchY + 25);
  ctx.lineTo(merchX + 18, merchY + 25);
  ctx.lineTo(merchX + 12, merchY - 5);
  ctx.closePath(); ctx.fill();
  // Arms (gesturing)
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.03)';
  ctx.beginPath(); ctx.moveTo(merchX - 12, merchY); ctx.lineTo(merchX - 22, merchY + 10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(merchX + 12, merchY); ctx.lineTo(merchX + 22, merchY + 10); ctx.stroke();

  // ===== SHOP ITEMS =====
  const cols = Math.min(3, G.shopItems.length);
  const itemW = Math.min(160, (shopW - 40) / cols);
  const startX = sx + (shopW - cols * itemW) / 2;
  const startY = sy + 60;

  for (let i = 0; i < G.shopItems.length; i++) {
    const item = G.shopItems[i];
    const itemDef = ITEMS[item.id];
    if (!itemDef) continue;
    const col = i % cols, row = Math.floor(i / cols);
    const ix = startX + col * itemW, iy = startY + row * 85;
    const isSelected = i === G.shopCursor;
    const owned = G.inventory.includes(item.id) || G.equipped === item.id;
    const canAfford = G.coins >= item.cost;

    // Item slot background
    if (isSelected) {
      const selGrad = ctx.createLinearGradient(ix, iy, ix, iy + 72);
      selGrad.addColorStop(0, 'rgba(100,80,40,0.35)');
      selGrad.addColorStop(1, 'rgba(80,60,30,0.2)');
      ctx.fillStyle = selGrad;
    } else {
      ctx.fillStyle = 'rgba(30,22,14,0.5)';
    }
    ctx.fillRect(ix + 4, iy, itemW - 8, 72);

    // Item slot border
    ctx.strokeStyle = isSelected ? '#c8a860' : '#5a4a30'; ctx.lineWidth = isSelected ? 1.5 : 0.8;
    ctx.strokeRect(ix + 4, iy, itemW - 8, 72);

    if (isSelected) {
      ctx.strokeStyle = 'rgba(200,180,100,0.15)'; ctx.lineWidth = 0.5;
      ctx.strokeRect(ix + 6, iy + 2, itemW - 12, 68);
      // Glow
      const selGlow = ctx.createRadialGradient(ix + itemW / 2, iy + 36, 5, ix + itemW / 2, iy + 36, 50);
      selGlow.addColorStop(0, 'rgba(200,180,100,0.08)');
      selGlow.addColorStop(1, 'rgba(200,180,100,0)');
      ctx.fillStyle = selGlow;
      ctx.fillRect(ix, iy - 5, itemW, 82);
    }

    // Item icon area
    const iconCX = ix + 24, iconCY = iy + 22;
    const iGrad = ctx.createRadialGradient(iconCX, iconCY, 2, iconCX, iconCY, 14);
    iGrad.addColorStop(0, 'rgba(50,40,25,0.6)');
    iGrad.addColorStop(1, 'rgba(30,22,14,0.3)');
    ctx.fillStyle = iGrad;
    ctx.beginPath(); ctx.arc(iconCX, iconCY, 14, 0, PI2); ctx.fill();

    // Item type icon (sword/shield/potion)
    const type = itemDef.type;
    if (type === 'weapon') {
      ctx.strokeStyle = owned ? '#888' : (canAfford ? '#c0c0c0' : '#666');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(iconCX, iconCY - 10); ctx.lineTo(iconCX, iconCY + 6);
      ctx.moveTo(iconCX - 5, iconCY - 4); ctx.lineTo(iconCX + 5, iconCY - 4);
      ctx.stroke();
      // Pommel
      ctx.fillStyle = '#a89060';
      ctx.beginPath(); ctx.arc(iconCX, iconCY + 8, 2, 0, PI2); ctx.fill();
    } else if (type === 'armor') {
      ctx.strokeStyle = owned ? '#888' : (canAfford ? '#8ab8d8' : '#666');
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(iconCX, iconCY, 8, Math.PI * 0.8, Math.PI * 0.2);
      ctx.lineTo(iconCX + 5, iconCY + 10);
      ctx.lineTo(iconCX - 5, iconCY + 10); ctx.closePath(); ctx.stroke();
    } else {
      ctx.fillStyle = owned ? '#888' : (canAfford ? '#a060c0' : '#666');
      ctx.beginPath();
      ctx.moveTo(iconCX - 4, iconCY - 8); ctx.lineTo(iconCX + 4, iconCY - 8);
      ctx.lineTo(iconCX + 3, iconCY + 4); ctx.lineTo(iconCX - 3, iconCY + 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c0a080';
      ctx.fillRect(iconCX - 5, iconCY - 10, 10, 3);
    }

    // Item name
    ctx.fillStyle = owned ? '#888' : (canAfford ? '#e8d8a0' : '#886040');
    ctx.font = 'bold 10px monospace'; ctx.textAlign = 'left';
    const nameText = itemDef.name || item.id;
    ctx.fillText(nameText.length > 14 ? nameText.substring(0, 13) + '..' : nameText, ix + 42, iy + 18);

    // Stats
    ctx.fillStyle = owned ? '#666' : '#a0a080'; ctx.font = '9px monospace';
    if (itemDef.damage) ctx.fillText(`ATK +${itemDef.damage}`, ix + 42, iy + 32);
    if (itemDef.defense) ctx.fillText(`DEF +${itemDef.defense}`, ix + 42, iy + 32);
    if (itemDef.hp) ctx.fillText(`HP +${itemDef.hp}`, ix + 42, iy + 32);
    if (itemDef.speed) ctx.fillText(`SPD +${itemDef.speed}`, ix + 42, iy + 44);

    // === MEGA: Swaying price tag ===
    if (!owned) {
      const tagSwing = Math.sin(t * 2 + i * 1.2) * 4;
      const tagX = ix + itemW - 28 + tagSwing * 0.5;
      const tagY = iy + 54;
      // Tag string
      ctx.strokeStyle = 'rgba(120,100,60,0.3)'; ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(ix + itemW - 28, iy + 48);
      ctx.quadraticCurveTo(tagX + tagSwing * 0.3, tagY - 3, tagX, tagY);
      ctx.stroke();
      // Tag body
      ctx.fillStyle = canAfford ? 'rgba(60,50,30,0.6)' : 'rgba(80,30,30,0.4)';
      ctx.save();
      ctx.translate(tagX, tagY);
      ctx.rotate(tagSwing * 0.02);
      ctx.fillRect(-14, -6, 28, 14);
      ctx.strokeStyle = canAfford ? '#a89060' : '#8a4040'; ctx.lineWidth = 0.5;
      ctx.strokeRect(-14, -6, 28, 14);
      // Price text
      ctx.fillStyle = canAfford ? '#e8d060' : '#aa5050';
      ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`${item.cost}g`, 0, 3);
      ctx.restore();
    } else {
      ctx.fillStyle = '#5a8a5a'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText('OWNED', ix + itemW - 24, iy + 58);
    }
  }

  // ===== SELECTED ITEM DESCRIPTION =====
  if (G.shopItems[G.shopCursor]) {
    const selItem = G.shopItems[G.shopCursor];
    const selDef = ITEMS[selItem.id];
    if (selDef) {
      const descY = sy + shopH - 60;
      ctx.fillStyle = 'rgba(30,22,14,0.8)';
      ctx.fillRect(sx + 15, descY, shopW - 30, 45);
      ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 0.5;
      ctx.strokeRect(sx + 15, descY, shopW - 30, 45);
      ctx.fillStyle = '#c8b888'; ctx.font = '11px monospace'; ctx.textAlign = 'center';
      const desc = selDef.desc;
      ctx.fillText(desc.length > 65 ? desc.substring(0, 64) + '...' : desc, sx + shopW / 2, descY + 20);
      ctx.fillStyle = '#8a7a5a'; ctx.font = '10px monospace';
      const owned2 = G.inventory.includes(selItem.id) || G.equipped === selItem.id;
      if (owned2) {
        ctx.fillText('Already owned', sx + shopW / 2, descY + 36);
      } else if (G.coins >= selItem.cost) {
        ctx.fillText('[E] Purchase', sx + shopW / 2, descY + 36);
      } else {
        ctx.fillStyle = '#8a4040';
        ctx.fillText('Not enough coins', sx + shopW / 2, descY + 36);
      }
    }
  }

  // Controls
  ctx.fillStyle = '#5a4a30'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
  ctx.fillText('Arrow Keys: Browse  |  E: Buy  |  ESC: Close', sx + shopW / 2, sy + shopH + 18);
}

// ============================================================
// renderInventory — Leather-bound inventory book
// ============================================================
function renderInventory() {
  const t = G.time;
  const th = G.area?.theme || 'forest';

  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const invW = Math.min(canvas.width - 40, 560), invH = Math.min(canvas.height - 40, 400);
  const ix = (canvas.width - invW) / 2, iy = (canvas.height - invH) / 2;

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(ix + 6, iy + 6, invW, invH);

  // Leather book cover
  const leatherGrad = ctx.createLinearGradient(ix, iy, ix + invW, iy + invH);
  leatherGrad.addColorStop(0, '#4a3020');
  leatherGrad.addColorStop(0.3, '#3a2416');
  leatherGrad.addColorStop(0.7, '#4a3020');
  leatherGrad.addColorStop(1, '#3a2416');
  ctx.fillStyle = leatherGrad;
  ctx.fillRect(ix, iy, invW, invH);

  // Leather texture (small dots)
  for (let li = 0; li < 300; li++) {
    const lx = ix + ((li * 97 + 31) % invW);
    const ly = iy + ((li * 71 + 53) % invH);
    ctx.fillStyle = `rgba(70,50,30,${0.03 + (li % 5) * 0.005})`;
    ctx.beginPath(); ctx.arc(lx, ly, 0.5 + (li % 3) * 0.3, 0, PI2); ctx.fill();
  }

  // === MEGA: Leather stitching along edges ===
  ctx.strokeStyle = 'rgba(120,90,50,0.15)'; ctx.lineWidth = 0.8;
  // Top stitch
  for (let sx2 = ix + 12; sx2 < ix + invW - 12; sx2 += 8) {
    ctx.beginPath();
    ctx.moveTo(sx2, iy + 6);
    ctx.lineTo(sx2 + 4, iy + 10);
    ctx.stroke();
  }
  // Bottom stitch
  for (let sx2 = ix + 12; sx2 < ix + invW - 12; sx2 += 8) {
    ctx.beginPath();
    ctx.moveTo(sx2, iy + invH - 6);
    ctx.lineTo(sx2 + 4, iy + invH - 10);
    ctx.stroke();
  }
  // Left stitch
  for (let sy2 = iy + 12; sy2 < iy + invH - 12; sy2 += 8) {
    ctx.beginPath();
    ctx.moveTo(ix + 6, sy2);
    ctx.lineTo(ix + 10, sy2 + 4);
    ctx.stroke();
  }
  // Right stitch
  for (let sy2 = iy + 12; sy2 < iy + invH - 12; sy2 += 8) {
    ctx.beginPath();
    ctx.moveTo(ix + invW - 6, sy2);
    ctx.lineTo(ix + invW - 10, sy2 + 4);
    ctx.stroke();
  }
  // Stitch holes (small dark dots at each stitch point)
  ctx.fillStyle = 'rgba(20,12,6,0.08)';
  for (let sx2 = ix + 12; sx2 < ix + invW - 12; sx2 += 8) {
    ctx.beginPath(); ctx.arc(sx2, iy + 6, 0.5, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx2 + 4, iy + 10, 0.5, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx2, iy + invH - 6, 0.5, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx2 + 4, iy + invH - 10, 0.5, 0, PI2); ctx.fill();
  }

  // === MEGA: Page gilding (gold edge on right side, like a book) ===
  const gildGrad = ctx.createLinearGradient(ix + invW - 8, iy, ix + invW, iy);
  gildGrad.addColorStop(0, 'rgba(200,170,80,0)');
  gildGrad.addColorStop(0.5, 'rgba(200,170,80,0.08)');
  gildGrad.addColorStop(1, 'rgba(180,150,60,0.12)');
  ctx.fillStyle = gildGrad;
  ctx.fillRect(ix + invW - 8, iy + 8, 8, invH - 16);
  // Page edge lines
  ctx.strokeStyle = 'rgba(200,170,80,0.04)'; ctx.lineWidth = 0.3;
  for (let py = iy + 12; py < iy + invH - 12; py += 1.5) {
    ctx.beginPath(); ctx.moveTo(ix + invW - 6, py); ctx.lineTo(ix + invW - 1, py); ctx.stroke();
  }

  // Inner parchment
  const innerGrad = ctx.createRadialGradient(ix + invW / 2, iy + invH / 2, 10, ix + invW / 2, iy + invH / 2, invW * 0.5);
  innerGrad.addColorStop(0, 'rgba(35,26,16,0.95)');
  innerGrad.addColorStop(1, 'rgba(28,20,12,0.95)');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(ix + 14, iy + 14, invW - 28, invH - 28);

  // === MEGA: Paper fiber texture on inner parchment ===
  ctx.strokeStyle = 'rgba(70,55,35,0.025)'; ctx.lineWidth = 0.3;
  for (let fy = iy + 20; fy < iy + invH - 20; fy += 3) {
    ctx.beginPath();
    ctx.moveTo(ix + 20, fy);
    for (let fx = ix + 20; fx < ix + invW - 20; fx += 8) {
      ctx.lineTo(fx, fy + Math.sin(fx * 0.4 + fy * 0.2) * 0.3);
    }
    ctx.stroke();
  }

  drawOrnateFrame(ix, iy, invW, invH, th);

  // === MEGA: Bookmark ribbon (hanging from top) ===
  _hudInvBookmarkY = iy + invH * 0.6 + Math.sin(t * 0.5) * 3;
  const bmX = ix + invW - 30;
  // Ribbon body
  ctx.fillStyle = 'rgba(140,30,30,0.15)';
  ctx.beginPath();
  ctx.moveTo(bmX - 4, iy);
  ctx.lineTo(bmX + 4, iy);
  ctx.lineTo(bmX + 4, _hudInvBookmarkY);
  ctx.lineTo(bmX, _hudInvBookmarkY - 6);
  ctx.lineTo(bmX - 4, _hudInvBookmarkY);
  ctx.closePath(); ctx.fill();
  // Ribbon highlight
  ctx.fillStyle = 'rgba(180,50,50,0.06)';
  ctx.fillRect(bmX - 2, iy, 2, _hudInvBookmarkY - iy - 6);
  // Ribbon shadow
  ctx.fillStyle = 'rgba(80,10,10,0.04)';
  ctx.fillRect(bmX + 1, iy, 2, _hudInvBookmarkY - iy - 6);

  // Title
  ctx.fillStyle = '#c8a860'; ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center';
  ctx.fillText('~ Inventory ~', ix + invW / 2, iy + 36);
  ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(ix + invW / 2 - 80, iy + 42); ctx.lineTo(ix + invW / 2 + 80, iy + 42); ctx.stroke();

  // ===== INVENTORY GRID =====
  const items = inventoryItems();
  const slotSize = 52, slotPad = 6;
  const gridCols = inventoryColumns();
  const gridX = ix + (invW - gridCols * (slotSize + slotPad)) / 2;
  const gridY = iy + 55;

  for (let si = 0; si < Math.max(items.length, gridCols * 3); si++) {
    const col = si % gridCols, row = Math.floor(si / gridCols);
    const slotX = gridX + col * (slotSize + slotPad);
    const slotY = gridY + row * (slotSize + slotPad);
    const isSelected = si === G.invCursor;
    const hasItem = si < items.length && items[si];
    const isEquipped = hasItem && items[si] === G.equipped;

    // Slot background
    ctx.fillStyle = isSelected ? 'rgba(100,80,40,0.35)' : 'rgba(25,18,10,0.6)';
    ctx.fillRect(slotX, slotY, slotSize, slotSize);

    // === MEGA: Embossed item slot borders (double-line inset) ===
    // Outer border
    ctx.strokeStyle = isSelected ? '#c8a860' : '#4a3a24'; ctx.lineWidth = isSelected ? 1.5 : 1;
    ctx.strokeRect(slotX, slotY, slotSize, slotSize);
    // Inner emboss (light top-left, dark bottom-right)
    ctx.strokeStyle = 'rgba(80,60,35,0.12)'; ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(slotX + 2, slotY + slotSize - 2);
    ctx.lineTo(slotX + 2, slotY + 2);
    ctx.lineTo(slotX + slotSize - 2, slotY + 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(15,10,5,0.15)'; ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(slotX + slotSize - 2, slotY + 2);
    ctx.lineTo(slotX + slotSize - 2, slotY + slotSize - 2);
    ctx.lineTo(slotX + 2, slotY + slotSize - 2);
    ctx.stroke();

    if (isSelected) {
      ctx.strokeStyle = 'rgba(200,180,100,0.12)'; ctx.lineWidth = 0.4;
      ctx.strokeRect(slotX + 3, slotY + 3, slotSize - 6, slotSize - 6);
      const selGlow = ctx.createRadialGradient(slotX + slotSize / 2, slotY + slotSize / 2, 3, slotX + slotSize / 2, slotY + slotSize / 2, 35);
      selGlow.addColorStop(0, 'rgba(200,180,100,0.06)');
      selGlow.addColorStop(1, 'rgba(200,180,100,0)');
      ctx.fillStyle = selGlow;
      ctx.fillRect(slotX - 5, slotY - 5, slotSize + 10, slotSize + 10);
    }

    if (hasItem) {
      const def = ITEMS[items[si]];
      if (def) {
        // Item icon
        const icx = slotX + slotSize / 2, icy = slotY + slotSize / 2 - 4;
        const type = def.type;
        if (type === 'weapon') {
          ctx.strokeStyle = isEquipped ? '#e8d8a0' : '#c0b888'; ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(icx, icy - 12); ctx.lineTo(icx, icy + 8);
          ctx.moveTo(icx - 6, icy - 5); ctx.lineTo(icx + 6, icy - 5);
          ctx.stroke();
          ctx.fillStyle = isEquipped ? '#c8a860' : '#8a7a50';
          ctx.beginPath(); ctx.arc(icx, icy + 10, 2.5, 0, PI2); ctx.fill();
        } else if (type === 'armor') {
          ctx.strokeStyle = isEquipped ? '#a0d0e8' : '#7898a8'; ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(icx, icy, 10, Math.PI * 0.75, Math.PI * 0.25);
          ctx.lineTo(icx + 6, icy + 12); ctx.lineTo(icx - 6, icy + 12); ctx.closePath(); ctx.stroke();
        } else {
          ctx.fillStyle = isEquipped ? '#c080e0' : '#9060a0';
          ctx.beginPath();
          ctx.moveTo(icx - 5, icy - 10); ctx.lineTo(icx + 5, icy - 10);
          ctx.lineTo(icx + 4, icy + 6); ctx.lineTo(icx - 4, icy + 6);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#c0a080'; ctx.fillRect(icx - 6, icy - 12, 12, 3);
        }
        // Name
        ctx.fillStyle = isEquipped ? '#e8d8a0' : '#a0a080';
        ctx.font = '7px monospace'; ctx.textAlign = 'center';
        const shortName = (def.name || items[si]).substring(0, 8);
        ctx.fillText(shortName, slotX + slotSize / 2, slotY + slotSize - 4);
        // Equipped badge
        if (isEquipped) {
          ctx.fillStyle = '#e8d060';
          ctx.beginPath(); ctx.arc(slotX + slotSize - 7, slotY + 7, 5, 0, PI2); ctx.fill();
          ctx.fillStyle = '#3a2a10'; ctx.font = 'bold 7px monospace';
          ctx.fillText('E', slotX + slotSize - 7, slotY + 10);
        }
      }
    }
  }

  // ===== SELECTED ITEM DETAILS =====
  if (G.invCursor < items.length && items[G.invCursor]) {
    const selId = items[G.invCursor];
    const selDef = ITEMS[selId];
    if (selDef) {
      const detY = iy + invH - 65;
      ctx.fillStyle = 'rgba(25,18,10,0.8)';
      ctx.fillRect(ix + 20, detY, invW - 40, 50);
      ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 0.5;
      ctx.strokeRect(ix + 20, detY, invW - 40, 50);
      ctx.fillStyle = '#e8d8a0'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
      ctx.fillText(selDef.name || selId, ix + 30, detY + 16);
      ctx.fillStyle = '#a0a080'; ctx.font = '10px monospace';
      ctx.fillText(selDef.desc, ix + 30, detY + 32);
      const isEq = selId === G.equipped;
      ctx.fillStyle = '#8a7a5a'; ctx.textAlign = 'right';
      ctx.fillText(isEq ? 'Equipped' : '[E] Equip', ix + invW - 30, detY + 42);
    }
  }

  // Controls
  ctx.fillStyle = '#5a4a30'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
  ctx.fillText('Arrow Keys: Browse  |  E: Equip  |  ESC: Close', ix + invW / 2, iy + invH + 18);
}

// ============================================================
// renderGameOver — Death screen with cracks, embers, wisps
// ============================================================
function renderGameOver(dt) {
  G.deathTimer += dt;
  const t = G.time;
  const cx = canvas.width / 2, cy = canvas.height / 2;

  // Dramatic red-tinted fade (phased with deathTimer)
  const fadeAlpha = Math.min(0.88, G.deathTimer * 0.4);
  const redTint = ctx.createRadialGradient(cx, cy, 40, cx, cy, canvas.width * 0.6);
  redTint.addColorStop(0, `rgba(35,0,0,${fadeAlpha * 0.6})`);
  redTint.addColorStop(0.4, `rgba(20,0,0,${fadeAlpha * 0.8})`);
  redTint.addColorStop(1, `rgba(5,0,0,${fadeAlpha})`);
  ctx.fillStyle = redTint;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Dramatic vignette
  const vig = ctx.createRadialGradient(cx, cy, canvas.width * 0.15, cx, cy, canvas.width * 0.6);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, `rgba(0,0,0,${fadeAlpha * 0.5})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // === MEGA: Deeper 3D cracks across the screen (phased with deathTimer) ===
  if (G.deathTimer < 0.3) return; // nothing visible yet
  const crackAlpha = Math.min(1, (G.deathTimer - 0.3) * 2);
  ctx.globalAlpha = crackAlpha;
  const cracks = [
    { startX: cx - 20, startY: cy - 60, segments: [
      { dx: -40, dy: -55 }, { dx: -25, dy: -30 }, { dx: -60, dy: -20 },
      { dx: -15, dy: -45 }, { dx: -35, dy: 10 },
    ]},
    { startX: cx + 15, startY: cy - 50, segments: [
      { dx: 50, dy: -40 }, { dx: 30, dy: -55 }, { dx: 45, dy: -15 },
      { dx: 20, dy: -60 }, { dx: 55, dy: -30 },
    ]},
    { startX: cx - 5, startY: cy + 20, segments: [
      { dx: -30, dy: 50 }, { dx: -50, dy: 35 }, { dx: -20, dy: 65 },
      { dx: 15, dy: 55 }, { dx: 40, dy: 40 },
    ]},
    { startX: cx + 10, startY: cy + 30, segments: [
      { dx: 35, dy: 45 }, { dx: 60, dy: 25 }, { dx: 25, dy: 60 },
      { dx: 50, dy: 50 }, { dx: 15, dy: 35 },
    ]},
  ];

  for (const crack of cracks) {
    let px = crack.startX, py = crack.startY;
    for (let si = 0; si < crack.segments.length; si++) {
      const seg = crack.segments[si];
      const nx = px + seg.dx, ny = py + seg.dy;
      const crackWidth = 3 - si * 0.4;

      // Deep shadow (darkest layer, offset)
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = crackWidth + 2;
      ctx.beginPath(); ctx.moveTo(px + 1, py + 1); ctx.lineTo(nx + 1, ny + 1); ctx.stroke();

      // Mid crack body (dark red interior)
      ctx.strokeStyle = 'rgba(40,5,0,0.5)'; ctx.lineWidth = crackWidth + 0.5;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();

      // Bright edge (lava/heat glow along crack edge)
      ctx.strokeStyle = `rgba(180,40,10,${0.15 - si * 0.02})`; ctx.lineWidth = crackWidth * 0.5;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();

      // Crack-edge glow
      const crackGlow = ctx.createLinearGradient(px, py, nx, ny);
      crackGlow.addColorStop(0, `rgba(200,60,20,${0.08 - si * 0.01})`);
      crackGlow.addColorStop(0.5, `rgba(200,60,20,${0.12 - si * 0.015})`);
      crackGlow.addColorStop(1, `rgba(200,60,20,${0.04})`);
      ctx.strokeStyle = crackGlow; ctx.lineWidth = crackWidth + 4;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();

      // Branch cracks (smaller forks off main crack)
      if (si % 2 === 0) {
        const branchAngle = Math.atan2(seg.dy, seg.dx) + (si % 2 === 0 ? 0.6 : -0.6);
        const branchLen = 10 + si * 3;
        const bx = px + seg.dx * 0.5 + Math.cos(branchAngle) * branchLen;
        const by = py + seg.dy * 0.5 + Math.sin(branchAngle) * branchLen;
        ctx.strokeStyle = 'rgba(30,5,0,0.3)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + seg.dx * 0.5, py + seg.dy * 0.5); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = 'rgba(150,30,10,0.08)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(px + seg.dx * 0.5, py + seg.dy * 0.5); ctx.lineTo(bx, by); ctx.stroke();
      }

      px = nx; py = ny;
    }
  }

  // Central impact point glow
  const impactGrad = ctx.createRadialGradient(cx, cy - 20, 0, cx, cy - 20, 40);
  impactGrad.addColorStop(0, 'rgba(200,80,20,0.15)');
  impactGrad.addColorStop(0.5, 'rgba(150,30,10,0.08)');
  impactGrad.addColorStop(1, 'rgba(100,10,0,0)');
  ctx.fillStyle = impactGrad;
  ctx.fillRect(cx - 40, cy - 60, 80, 80);

  ctx.globalAlpha = 1;

  // === MEGA: Smoldering embers floating upward with heat distortion ===
  if (G.deathTimer > 0.5 && _gameOverGhostWisps.length === 0) {
    for (let i = 0; i < 20; i++) {
      _gameOverGhostWisps.push({
        x: cx + (Math.sin(i * 2.3) * 120),
        y: cy + 100 - i * 15,
        vx: (Math.sin(i * 1.7) - 0.5) * 0.3,
        vy: -0.3 - Math.random() * 0.5,
        size: 1 + Math.sin(i) * 1.5,
        life: Math.random(),
        type: i < 12 ? 'ember' : 'wisp',
      });
    }
  }

  for (let i = 0; i < _gameOverGhostWisps.length; i++) {
    const p = _gameOverGhostWisps[i];
    p.x += p.vx + Math.sin(t * 2 + i) * 0.3;
    p.y += p.vy;
    p.life -= 0.003;
    if (p.life <= 0) {
      p.x = cx + (Math.sin(i * 2.3 + t) * 100);
      p.y = cy + 60;
      p.life = 0.8 + Math.random() * 0.2;
    }

    if (p.type === 'ember') {
      // Ember glow
      const eAlpha = p.life * 0.5;
      const emberGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 3);
      emberGrad.addColorStop(0, `rgba(255,180,50,${eAlpha})`);
      emberGrad.addColorStop(0.5, `rgba(255,100,20,${eAlpha * 0.4})`);
      emberGrad.addColorStop(1, 'rgba(255,50,10,0)');
      ctx.fillStyle = emberGrad;
      ctx.fillRect(p.x - p.size * 3, p.y - p.size * 3, p.size * 6, p.size * 6);
      // Bright core
      ctx.fillStyle = `rgba(255,220,100,${eAlpha * 0.8})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.5, 0, PI2); ctx.fill();

      // === MEGA: Heat distortion (wavy line above ember) ===
      ctx.strokeStyle = `rgba(255,200,100,${eAlpha * 0.08})`; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let hx = p.x - 6; hx < p.x + 6; hx += 2) {
        const hy = p.y - p.size * 2 + Math.sin(hx * 0.5 + t * 5) * 1.5;
        if (hx === p.x - 6) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.stroke();
    } else {
      // === MEGA: Ghostly wisps (translucent drifting shapes) ===
      const wAlpha = p.life * 0.15;
      const wispSize = p.size * 4 + Math.sin(t * 2 + i) * 2;
      ctx.fillStyle = `rgba(150,180,200,${wAlpha})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - wispSize);
      ctx.bezierCurveTo(
        p.x + wispSize, p.y - wispSize * 0.5,
        p.x + wispSize * 0.5, p.y + wispSize * 0.5,
        p.x, p.y + wispSize * 0.3
      );
      ctx.bezierCurveTo(
        p.x - wispSize * 0.5, p.y + wispSize * 0.5,
        p.x - wispSize, p.y - wispSize * 0.5,
        p.x, p.y - wispSize
      );
      ctx.fill();
      // Wisp eyes (faint)
      ctx.fillStyle = `rgba(200,220,255,${wAlpha * 0.5})`;
      ctx.beginPath(); ctx.arc(p.x - 2, p.y - wispSize * 0.3, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x + 2, p.y - wispSize * 0.3, 1, 0, PI2); ctx.fill();
    }
  }

  // === MEGA: Shattered glass shards (falling/spinning) ===
  if (_gameOverShards.length === 0) {
    for (let i = 0; i < 15; i++) {
      _gameOverShards.push({
        x: cx + (Math.sin(i * 3.1) * 150),
        y: cy - 80 + (Math.cos(i * 2.7) * 100),
        rot: i * 0.7,
        rotSpeed: (Math.sin(i) - 0.5) * 0.03,
        w: 8 + (i % 5) * 4,
        h: 5 + (i % 3) * 3,
        alpha: 0.03 + (i % 4) * 0.01,
        vy: 0.1 + Math.random() * 0.15,
      });
    }
  }

  for (const shard of _gameOverShards) {
    shard.rot += shard.rotSpeed;
    shard.y += shard.vy;
    if (shard.y > canvas.height + 20) shard.y = -20;

    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(shard.rot);
    // Shard body (irregular quadrilateral)
    ctx.fillStyle = `rgba(180,200,220,${shard.alpha})`;
    ctx.beginPath();
    ctx.moveTo(-shard.w / 2, -shard.h / 2);
    ctx.lineTo(shard.w / 3, -shard.h / 2 - 2);
    ctx.lineTo(shard.w / 2, shard.h / 3);
    ctx.lineTo(-shard.w / 4, shard.h / 2);
    ctx.closePath(); ctx.fill();
    // Edge highlight (refraction)
    ctx.strokeStyle = `rgba(220,240,255,${shard.alpha * 0.8})`; ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-shard.w / 2, -shard.h / 2);
    ctx.lineTo(shard.w / 3, -shard.h / 2 - 2);
    ctx.stroke();
    // Specular line across shard
    ctx.strokeStyle = `rgba(255,255,255,${shard.alpha * 0.4})`; ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(-shard.w / 4, -shard.h / 4);
    ctx.lineTo(shard.w / 4, shard.h / 4);
    ctx.stroke();
    ctx.restore();
  }

  // ===== YOU DIED TEXT (phased reveal) =====
  if (G.deathTimer > 0.8) {
    const textAlpha = Math.min(1, (G.deathTimer - 0.8) * 1.5);
    ctx.globalAlpha = textAlpha;

    const cy2 = cy - 30;
    // Skull icon above text
    if (G.deathTimer > 1.2) {
      const skullAlpha = Math.min(1, (G.deathTimer - 1.2) * 2);
      ctx.globalAlpha = textAlpha * skullAlpha;
      ctx.fillStyle = '#4a2020';
      ctx.beginPath(); ctx.arc(cx, cy2 - 50, 14, 0, PI2); ctx.fill();
      ctx.fillStyle = '#1a0505';
      ctx.beginPath(); ctx.arc(cx - 4, cy2 - 53, 3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 4, cy2 - 53, 3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#1a0505';
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy2 - 44); ctx.lineTo(cx, cy2 - 42); ctx.lineTo(cx + 2, cy2 - 44);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a0505';
      ctx.fillRect(cx - 5, cy2 - 40, 10, 2);
      ctx.globalAlpha = textAlpha;
    }

    // Blood drip effect
    ctx.fillStyle = 'rgba(120,0,0,0.25)';
    for (let di = 0; di < 8; di++) {
      const dripX = cx - 90 + di * 25 + Math.sin(di * 1.5) * 5;
      const dripH = 15 + Math.sin(di * 2.1 + t * 0.5) * 5;
      ctx.fillRect(dripX, cy2 - 10, 2, dripH);
      ctx.beginPath(); ctx.arc(dripX + 1, cy2 - 10 + dripH, 2, 0, PI2); ctx.fill();
    }

    // Glow behind text
    const textGlow = ctx.createRadialGradient(cx, cy2, 10, cx, cy2, 140);
    textGlow.addColorStop(0, 'rgba(180,30,30,0.35)');
    textGlow.addColorStop(1, 'rgba(180,30,30,0)');
    ctx.fillStyle = textGlow;
    ctx.fillRect(cx - 140, cy2 - 50, 280, 100);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.font = 'bold 46px monospace'; ctx.textAlign = 'center';
    ctx.fillText('YOU DIED', cx + 3, cy2 + 3);
    // Main text gradient
    const deathGrad = ctx.createLinearGradient(cx - 120, cy2 - 25, cx + 120, cy2 + 10);
    deathGrad.addColorStop(0, '#cc2222');
    deathGrad.addColorStop(0.3, '#ee4444');
    deathGrad.addColorStop(0.6, '#ff5555');
    deathGrad.addColorStop(1, '#aa1111');
    ctx.fillStyle = deathGrad;
    ctx.fillText('YOU DIED', cx, cy2);

    // Pulsing respawn prompt
    if (G.deathTimer > 2) {
      const promptAlpha = 0.4 + Math.sin(t * 3) * 0.35;
      ctx.fillStyle = `rgba(150,140,120,${promptAlpha})`;
      ctx.font = '14px monospace';
      ctx.fillText('Press ENTER to respawn', cx, cy2 + 55);
      ctx.strokeStyle = `rgba(150,140,120,${promptAlpha * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx - 110, cy2 + 65); ctx.lineTo(cx + 110, cy2 + 65); ctx.stroke();
    }

    ctx.globalAlpha = 1;

    // Respawn logic
    if (consumePress('Enter')) {
      G.player.hp = G.player.maxHp;
      G.state = 'playing';
      _gameOverGhostWisps = [];
      _gameOverShards = [];
      const firstTr = G.area.transitions[G.area.transitions.length - 1];
      if (firstTr) loadArea(G.areaId, firstTr.x, firstTr.y);
      else { G.player.x = G.area.w / 2 * TILE; G.player.y = G.area.h / 2 * TILE; }
    }
  }
}

// ============================================================
// renderVictory — Celebration with god rays, fireworks, trophy
// ============================================================
function renderVictory(dt) {
  G.victoryTimer += dt;
  const t = G.time;
  const vt = G.victoryTimer;
  const cx = canvas.width / 2, cy = canvas.height / 2;

  // Fade to black
  const fadeAlpha = Math.min(1, vt * 0.3);
  ctx.fillStyle = `rgba(0,0,0,${fadeAlpha})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Golden light from center
  if (vt > 0.5) {
    const lightAlpha = Math.min(0.35, (vt - 0.5) * 0.1);
    const lightGrad = ctx.createRadialGradient(cx, cy, 15, cx, cy, canvas.width * 0.5);
    lightGrad.addColorStop(0, `rgba(255,220,100,${lightAlpha})`);
    lightGrad.addColorStop(0.4, `rgba(220,190,80,${lightAlpha * 0.4})`);
    lightGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // === MEGA: God rays emanating from center-top ===
  _victoryGodRayAngle += 0.003;
  const rayCount = 12;
  for (let ri = 0; ri < rayCount; ri++) {
    const rayAngle = (ri / rayCount) * PI2 + _victoryGodRayAngle;
    const rayLen = canvas.height * 0.9;
    const rayWidth = 0.08 + Math.sin(t * 0.5 + ri * 1.3) * 0.03;
    const rayAlpha = 0.03 + Math.sin(t * 0.7 + ri * 0.9) * 0.015;

    ctx.fillStyle = `rgba(255,220,100,${rayAlpha})`;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 80);
    ctx.lineTo(
      cx + Math.cos(rayAngle - rayWidth) * rayLen,
      cy - 80 + Math.sin(rayAngle - rayWidth) * rayLen
    );
    ctx.lineTo(
      cx + Math.cos(rayAngle + rayWidth) * rayLen,
      cy - 80 + Math.sin(rayAngle + rayWidth) * rayLen
    );
    ctx.closePath(); ctx.fill();
  }
  // Central radial glow behind rays
  const rayGlow = ctx.createRadialGradient(cx, cy - 80, 5, cx, cy - 80, 100);
  rayGlow.addColorStop(0, 'rgba(255,230,120,0.15)');
  rayGlow.addColorStop(0.5, 'rgba(255,200,80,0.06)');
  rayGlow.addColorStop(1, 'rgba(255,180,50,0)');
  ctx.fillStyle = rayGlow;
  ctx.fillRect(cx - 100, cy - 180, 200, 200);

  // === MEGA: Elaborate fireworks with trail sparks ===
  const fireworks = [
    { x: cx - 120, y: cy - 100, hue: 0, phase: 0 },
    { x: cx + 130, y: cy - 80, hue: 120, phase: 1.5 },
    { x: cx - 60, y: cy - 140, hue: 240, phase: 3.0 },
    { x: cx + 60, y: cy - 120, hue: 60, phase: 4.5 },
    { x: cx, y: cy - 160, hue: 300, phase: 2.0 },
  ];

  for (const fw of fireworks) {
    const fwTime = (t * 0.8 + fw.phase) % 6;
    if (fwTime < 3) {
      const explodeT = fwTime;
      const numSparks = 24;
      for (let si = 0; si < numSparks; si++) {
        const sparkAngle = (si / numSparks) * PI2;
        const sparkDist = explodeT * 25 * (0.8 + Math.sin(si * 1.3) * 0.3);
        const sparkX = fw.x + Math.cos(sparkAngle) * sparkDist;
        const sparkY = fw.y + Math.sin(sparkAngle) * sparkDist + explodeT * explodeT * 3;
        const sparkAlpha = Math.max(0, 0.4 - explodeT * 0.12);
        const sparkSize = Math.max(0.5, 2 - explodeT * 0.5);

        // Spark color based on hue
        const r = Math.floor(128 + 127 * Math.sin(fw.hue * 0.017));
        const g = Math.floor(128 + 127 * Math.sin(fw.hue * 0.017 + 2.09));
        const b = Math.floor(128 + 127 * Math.sin(fw.hue * 0.017 + 4.19));

        // Main spark
        ctx.fillStyle = `rgba(${r},${g},${b},${sparkAlpha})`;
        ctx.beginPath(); ctx.arc(sparkX, sparkY, sparkSize, 0, PI2); ctx.fill();

        // Spark glow
        const spGlow = ctx.createRadialGradient(sparkX, sparkY, 0, sparkX, sparkY, sparkSize * 4);
        spGlow.addColorStop(0, `rgba(${r},${g},${b},${sparkAlpha * 0.3})`);
        spGlow.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = spGlow;
        ctx.fillRect(sparkX - sparkSize * 4, sparkY - sparkSize * 4, sparkSize * 8, sparkSize * 8);

        // === MEGA: Trail sparks (dots left behind each spark) ===
        for (let tr = 1; tr <= 3; tr++) {
          const trailT = explodeT - tr * 0.15;
          if (trailT > 0) {
            const trailDist = trailT * 25 * (0.8 + Math.sin(si * 1.3) * 0.3);
            const trailX = fw.x + Math.cos(sparkAngle) * trailDist;
            const trailY = fw.y + Math.sin(sparkAngle) * trailDist + trailT * trailT * 3;
            const trailAlpha = sparkAlpha * (0.3 / tr);
            ctx.fillStyle = `rgba(${r},${g},${b},${trailAlpha})`;
            ctx.beginPath(); ctx.arc(trailX, trailY, sparkSize * 0.5, 0, PI2); ctx.fill();
          }
        }
      }

      // Central flash
      if (explodeT < 0.3) {
        const flashAlpha = 0.3 - explodeT;
        const flashGrad = ctx.createRadialGradient(fw.x, fw.y, 0, fw.x, fw.y, 20);
        flashGrad.addColorStop(0, `rgba(255,255,255,${flashAlpha})`);
        flashGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = flashGrad;
        ctx.fillRect(fw.x - 20, fw.y - 20, 40, 40);
      }
    }
  }

  // === MEGA: Enhanced confetti (ribbons with twist animation) ===
  for (let ci = 0; ci < 40; ci++) {
    const confettiX = ((ci * 97 + t * 30 + ci * ci * 3) % (canvas.width + 40)) - 20;
    const confettiY = ((ci * 71 + t * 20 + ci * 13) % (canvas.height + 40)) - 20;
    const confettiW = 3 + (ci % 4) * 2;
    const confettiH = 6 + (ci % 3) * 3;
    const confettiRot = Math.sin(t * 2 + ci * 0.7) * Math.PI;
    const twist = Math.sin(t * 3 + ci * 1.1);
    const confettiColors = ['#ff4444', '#44ff44', '#4444ff', '#ffff44', '#ff44ff', '#44ffff', '#ff8800', '#88ff00'];
    const color = confettiColors[ci % confettiColors.length];
    const alpha = 0.3 + Math.sin(ci * 0.5) * 0.15;

    ctx.save();
    ctx.translate(confettiX, confettiY);
    ctx.rotate(confettiRot);
    ctx.scale(1, twist); // Twist effect
    const [cr,cg2,cb] = hexRGB(color);
    ctx.fillStyle = `rgba(${cr},${cg2},${cb},${alpha})`;
    ctx.fillRect(-confettiW / 2, -confettiH / 2, confettiW, confettiH);
    // Highlight stripe on ribbon
    ctx.fillStyle = `rgba(255,255,255,${alpha * 0.3})`;
    ctx.fillRect(-confettiW / 2, -confettiH / 2, confettiW * 0.3, confettiH);
    ctx.restore();
  }

  // ===== TROPHY =====
  const trophyX = cx, trophyY = cy - 20;
  _victoryTrophyGlow += 0.02;

  // Trophy glow
  const trGlow = ctx.createRadialGradient(trophyX, trophyY, 5, trophyX, trophyY, 60);
  trGlow.addColorStop(0, `rgba(255,220,80,${0.15 + Math.sin(_victoryTrophyGlow * 3) * 0.05})`);
  trGlow.addColorStop(0.5, 'rgba(255,200,60,0.05)');
  trGlow.addColorStop(1, 'rgba(255,180,40,0)');
  ctx.fillStyle = trGlow;
  ctx.fillRect(trophyX - 60, trophyY - 60, 120, 120);

  // Trophy base
  const baseGrad = ctx.createLinearGradient(trophyX - 20, trophyY + 25, trophyX + 20, trophyY + 25);
  baseGrad.addColorStop(0, '#6a5020'); baseGrad.addColorStop(0.3, '#c8a040');
  baseGrad.addColorStop(0.5, '#e8c860'); baseGrad.addColorStop(0.7, '#c8a040');
  baseGrad.addColorStop(1, '#6a5020');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(trophyX - 20, trophyY + 25, 40, 10);
  ctx.fillRect(trophyX - 15, trophyY + 20, 30, 7);
  // Base plaque
  ctx.fillStyle = 'rgba(100,80,40,0.3)';
  ctx.fillRect(trophyX - 12, trophyY + 27, 24, 5);

  // Trophy stem
  const stemGrad = ctx.createLinearGradient(trophyX - 5, trophyY + 10, trophyX + 5, trophyY + 10);
  stemGrad.addColorStop(0, '#8a6a30'); stemGrad.addColorStop(0.5, '#d4aa50');
  stemGrad.addColorStop(1, '#8a6a30');
  ctx.fillStyle = stemGrad;
  ctx.fillRect(trophyX - 4, trophyY + 8, 8, 14);

  // Trophy cup
  const cupGrad = ctx.createLinearGradient(trophyX - 22, trophyY - 25, trophyX + 22, trophyY - 25);
  cupGrad.addColorStop(0, '#8a6a20'); cupGrad.addColorStop(0.2, '#d4aa40');
  cupGrad.addColorStop(0.4, '#f0cc60'); cupGrad.addColorStop(0.5, '#ffe880');
  cupGrad.addColorStop(0.6, '#f0cc60'); cupGrad.addColorStop(0.8, '#d4aa40');
  cupGrad.addColorStop(1, '#8a6a20');
  ctx.fillStyle = cupGrad;
  ctx.beginPath();
  ctx.moveTo(trophyX - 22, trophyY - 25);
  ctx.quadraticCurveTo(trophyX - 24, trophyY + 5, trophyX - 8, trophyY + 10);
  ctx.lineTo(trophyX + 8, trophyY + 10);
  ctx.quadraticCurveTo(trophyX + 24, trophyY + 5, trophyX + 22, trophyY - 25);
  ctx.closePath(); ctx.fill();

  // Cup rim highlight
  ctx.strokeStyle = '#ffe880'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(trophyX - 22, trophyY - 25);
  ctx.lineTo(trophyX + 22, trophyY - 25);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,200,0.3)'; ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(trophyX - 20, trophyY - 23);
  ctx.lineTo(trophyX + 20, trophyY - 23);
  ctx.stroke();

  // Trophy handles
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#c8a040'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(trophyX + side * 28, trophyY - 10, 8, side === -1 ? -0.5 : Math.PI + 0.5, side === -1 ? Math.PI + 0.5 : -0.5);
    ctx.stroke();
    ctx.strokeStyle = '#ffe880'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(trophyX + side * 28, trophyY - 10, 7, side === -1 ? -0.3 : Math.PI + 0.3, side === -1 ? Math.PI + 0.3 : -0.3);
    ctx.stroke();
  }

  // === MEGA: Trophy engraving detail (star + text) ===
  // Engraved star
  ctx.strokeStyle = 'rgba(100,80,30,0.3)'; ctx.lineWidth = 1;
  const starX = trophyX, starY = trophyY - 8;
  ctx.beginPath();
  for (let si = 0; si < 5; si++) {
    const outerAngle = (si / 5) * PI2 - Math.PI / 2;
    const innerAngle = outerAngle + PI2 / 10;
    const ox = starX + Math.cos(outerAngle) * 7;
    const oy = starY + Math.sin(outerAngle) * 7;
    const inx = starX + Math.cos(innerAngle) * 3;
    const iny = starY + Math.sin(innerAngle) * 3;
    if (si === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
    ctx.lineTo(inx, iny);
  }
  ctx.closePath(); ctx.stroke();
  // Fill with subtle gold
  ctx.fillStyle = 'rgba(200,170,60,0.08)';
  ctx.fill();

  // Engraved text
  ctx.fillStyle = 'rgba(100,80,30,0.2)'; ctx.font = 'bold 5px monospace'; ctx.textAlign = 'center';
  ctx.fillText('CHAMPION', trophyX, trophyY + 4);

  // Specular highlight on cup
  ctx.fillStyle = 'rgba(255,255,220,0.1)';
  ctx.beginPath();
  ctx.ellipse(trophyX - 8, trophyY - 15, 4, 12, -0.2, 0, PI2);
  ctx.fill();

  // ===== VICTORY TEXT (phased reveal) =====
  if (vt > 2) {
    const textAlpha = Math.min(1, (vt - 2) * 0.5);
    ctx.globalAlpha = textAlpha;
    let y = cy - 95;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.font = 'bold 36px monospace'; ctx.textAlign = 'center';
    ctx.fillText('All darkness is vanquished.', cx + 2, y + 2);
    // Golden gradient text
    const vicGrad = ctx.createLinearGradient(cx - 220, y - 20, cx + 220, y + 5);
    vicGrad.addColorStop(0, '#ffe888');
    vicGrad.addColorStop(0.3, '#ccbb88');
    vicGrad.addColorStop(0.7, '#ccbb88');
    vicGrad.addColorStop(1, '#ffe888');
    ctx.fillStyle = vicGrad;
    ctx.fillText('All darkness is vanquished.', cx, y);

    // Animated shine sweep
    const shineX = ((t * 60) % 550) - 275;
    const shine = ctx.createLinearGradient(cx + shineX - 25, 0, cx + shineX + 25, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0)');
    shine.addColorStop(0.5, 'rgba(255,255,255,0.3)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fillText('All darkness is vanquished.', cx, y);

    if (vt > 4) {
      ctx.fillStyle = '#8a9a7b';
      ctx.font = '18px monospace';
      ctx.fillText('You have saved many lives.', cx, y + 55);
      ctx.fillText('The world is at peace once more.', cx, y + 81);
      ctx.strokeStyle = 'rgba(200,180,120,0.3)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx - 90, y + 100); ctx.lineTo(cx + 90, y + 100); ctx.stroke();
    }

    if (vt > 7) {
      ctx.font = 'bold 24px monospace';
      const wbGrad = ctx.createLinearGradient(cx - 70, y + 120, cx + 70, y + 150);
      wbGrad.addColorStop(0, '#ffe888');
      wbGrad.addColorStop(0.5, '#ddcc66');
      wbGrad.addColorStop(1, '#ffe888');
      ctx.fillStyle = wbGrad;
      ctx.fillText('WILDBORNE', cx, y + 135);
      // Vine border around title
      ctx.strokeStyle = 'rgba(60,100,40,0.2)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let vx = cx - 80; vx < cx + 80; vx += 6) {
        ctx.lineTo(vx, y + 145 + Math.sin(vx * 0.1 + t * 0.5) * 2);
      }
      ctx.stroke();

      const promptPulse = 0.5 + Math.sin(t * 3) * 0.3;
      ctx.fillStyle = `rgba(200,180,120,${promptPulse})`;
      ctx.font = '14px monospace';
      ctx.fillText('Press ENTER for New Game', cx, y + 170);

      if (consumePress('Enter')) {
        newGame();
      }
    }

    ctx.globalAlpha = 1;
  }

  // Star burst particles around text
  for (let si = 0; si < 8; si++) {
    const sAngle = (si / 8) * PI2 + t * 0.5;
    const sDist = 160 + Math.sin(t * 2 + si) * 10;
    const ssx = cx + Math.cos(sAngle) * sDist;
    const ssy = cy + 50 + Math.sin(sAngle) * 30;
    const sAlpha = 0.15 + Math.sin(t * 3 + si * 1.5) * 0.1;
    ctx.fillStyle = `rgba(255,220,100,${sAlpha})`;
    ctx.beginPath(); ctx.arc(ssx, ssy, 2, 0, PI2); ctx.fill();
    const sparkGrad = ctx.createRadialGradient(ssx, ssy, 0, ssx, ssy, 8);
    sparkGrad.addColorStop(0, `rgba(255,220,100,${sAlpha * 0.3})`);
    sparkGrad.addColorStop(1, 'rgba(255,220,100,0)');
    ctx.fillStyle = sparkGrad;
    ctx.fillRect(ssx - 8, ssy - 8, 16, 16);
  }
}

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

function openShop(shopId) {
  const ids = SHOP_INVENTORIES[shopId] || SHOP_INVENTORIES.treetop_village;
  G.shopItems = ids.map(id => ({ id, ...ITEMS[id] }));
  G.shopCursor = 0;
  G.state = 'shop';
}

function moveCursor(cursor, count, cols) {
  let next = cursor;
  if (consumePress('ArrowLeft') || consumePress('a') || consumePress('A')) next -= 1;
  if (consumePress('ArrowRight') || consumePress('d') || consumePress('D')) next += 1;
  if (consumePress('ArrowUp') || consumePress('w') || consumePress('W')) next -= cols;
  if (consumePress('ArrowDown') || consumePress('s') || consumePress('S')) next += cols;
  return next >= 0 && next < count ? next : cursor;
}

function updateShop() {
  if (consumePress('Escape')) {
    G.state = 'playing';
    return;
  }
  G.shopCursor = moveCursor(G.shopCursor, G.shopItems.length, 3);
  const buy = [' ', 'Enter', 'e', 'E'].filter(consumePress).length > 0;
  const item = G.shopItems[G.shopCursor];
  if (buy && item && !G.inventory.includes(item.id) && G.coins >= item.cost) {
    G.coins -= item.cost;
    G.inventory.push(item.id);
    addNotification(`Bought ${item.name}!`);
  }
}

function inventoryColumns() {
  const invW = Math.min(canvas.width - 40, 560);
  return Math.min(6, Math.floor((invW - 40) / 58));
}

function inventoryItems() {
  return [G.equipped, ...G.inventory.filter(id => id !== G.equipped)].filter(Boolean);
}

function updateInventory() {
  if (['Escape', 'r', 'R', 'i', 'I'].filter(consumePress).length > 0) {
    G.state = 'playing';
    return;
  }
  const items = inventoryItems();
  G.invCursor = moveCursor(G.invCursor, items.length, inventoryColumns());
  const equip = [' ', 'Enter', 'e', 'E'].filter(consumePress).length > 0;
  const id = items[G.invCursor];
  if (equip && id) {
    G.equipped = id;
    G.invCursor = 0;
    addNotification(`Equipped ${ITEMS[id].name}`);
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
