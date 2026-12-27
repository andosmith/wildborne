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
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = ((h ^ (h >> 13)) * 1274126177) | 0; return ((h ^ (h >> 16)) >>> 0); }
function noiseAt(x, y) { const h = hash(x, y); return (h & 0xffff) / 65536; }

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
      const n3 = hash(x * 61, y * 71);
      if (a.tiles[y - 1]?.[x] === 1 || a.tiles[y + 1]?.[x] === 1) continue;

      const nearWater = (a.tiles[y]?.[x - 1] === 2 || a.tiles[y]?.[x + 1] === 2 || a.tiles[y - 1]?.[x] === 2 || a.tiles[y + 1]?.[x] === 2);
      const onPath = tile === 3 || (a.tiles[y]?.[x - 1] === 3 || a.tiles[y]?.[x + 1] === 3);

      const chance = (th === 'forest' || th === 'treetop' || th === 'hill') ? 0.16 :
                     (th === 'mushroom') ? 0.14 : (th === 'crystal') ? 0.12 :
                     (th === 'underwater') ? 0.13 : (th === 'shadow') ? 0.11 :
                     (th === 'greattree') ? 0.15 : 0.12;
      if ((n & 0xff) / 255 > chance) continue;

      let kind;
      const roll = (n >> 8) & 0xff;

      if (nearWater && th !== 'underwater') {
        kind = roll < 60 ? 'cattails' : roll < 100 ? 'lily_cluster' : roll < 140 ? 'puddle' :
               roll < 170 ? 'fern_cluster' : roll < 200 ? 'willow' : roll < 230 ? 'rock' : 'bird_bath';
      } else if (th === 'mushroom') {
        kind = roll < 50 ? 'mushroom_tree' : roll < 80 ? 'mushroom_patch' : roll < 100 ? 'bioluminescent_patch' :
               roll < 120 ? 'mycelium_network' : roll < 140 ? 'bush' : roll < 160 ? 'flower_cluster' :
               roll < 175 ? 'moss_boulder' : roll < 190 ? 'fallen_log' : roll < 205 ? 'lantern_post' :
               roll < 215 ? 'spore_cloud' : roll < 225 ? 'barrel_stack' : roll < 235 ? 'bench' :
               roll < 245 ? 'campfire' : 'statue';
      } else if (th === 'crystal') {
        kind = roll < 55 ? 'crystal_spire' : roll < 85 ? 'crystal_tree' : roll < 105 ? 'floating_shard' :
               roll < 125 ? 'gem_deposit' : roll < 145 ? 'rock' : roll < 160 ? 'moss_boulder' :
               roll < 175 ? 'standing_stone' : roll < 190 ? 'statue' : roll < 205 ? 'flower_cluster' :
               roll < 215 ? 'lantern_post' : roll < 225 ? 'campfire' : roll < 240 ? 'stalagmite' : 'barrel_stack';
      } else if (th === 'underwater') {
        kind = roll < 60 ? 'coral' : roll < 90 ? 'seaweed' : roll < 110 ? 'fish_school' :
               roll < 130 ? 'rock' : roll < 150 ? 'flower_cluster' : roll < 165 ? 'moss_boulder' :
               roll < 180 ? 'lily_cluster' : roll < 195 ? 'bubble_vent' : roll < 210 ? 'barrel_stack' :
               roll < 225 ? 'treasure_chest' : roll < 240 ? 'fallen_log' : 'statue';
      } else if (th === 'shadow') {
        kind = roll < 50 ? 'dead_tree' : roll < 80 ? 'twisted_root' : roll < 100 ? 'will_o_wisp' :
               roll < 120 ? 'dark_mist' : roll < 140 ? 'rock' : roll < 155 ? 'moss_boulder' :
               roll < 170 ? 'fallen_log' : roll < 185 ? 'bone_pile' : roll < 200 ? 'campfire' :
               roll < 210 ? 'grave_marker' : roll < 220 ? 'lantern_post' : roll < 230 ? 'statue' :
               roll < 240 ? 'fence' : 'spiderweb';
      } else if (th === 'underground' || th === 'greattree') {
        kind = roll < 45 ? 'massive_root' : roll < 70 ? 'rock' : roll < 90 ? 'moss_boulder' :
               roll < 110 ? 'mushroom_patch' : roll < 130 ? 'glowing_sap' : roll < 150 ? 'ancient_carving' :
               roll < 165 ? 'campfire' : roll < 180 ? 'barrel_stack' : roll < 195 ? 'fallen_log' :
               roll < 210 ? 'lantern_post' : roll < 225 ? 'stalagmite' : roll < 240 ? 'fern_cluster' : 'statue';
      } else if (th === 'treetop') {
        kind = roll < 40 ? 'tree' : roll < 60 ? 'hanging_lantern' : roll < 80 ? 'rope_bridge' :
               roll < 100 ? 'bush' : roll < 120 ? 'flower_cluster' : roll < 135 ? 'bird_nest' :
               roll < 150 ? 'bamboo' : roll < 165 ? 'fern_cluster' : roll < 180 ? 'vine_trellis' :
               roll < 195 ? 'bench' : roll < 210 ? 'barrel_stack' : roll < 225 ? 'market_stall' :
               roll < 240 ? 'campfire' : 'signpost';
      } else if (th === 'hill') {
        kind = roll < 35 ? 'tree' : roll < 55 ? 'fruit_tree' : roll < 75 ? 'bush' :
               roll < 90 ? 'flower_cluster' : roll < 105 ? 'lavender_field' : roll < 120 ? 'sunflower' :
               roll < 130 ? 'rock' : roll < 142 ? 'beehive' : roll < 155 ? 'berry_bush' :
               roll < 168 ? 'fence' : roll < 180 ? 'cart' : roll < 192 ? 'well' :
               roll < 204 ? 'bench' : roll < 216 ? 'signpost' : roll < 228 ? 'campfire' :
               roll < 240 ? 'lantern_post' : 'barrel_stack';
      } else {
        kind = roll < 35 ? 'tree' : roll < 50 ? 'oak' : roll < 60 ? 'pine' :
               roll < 72 ? 'bush' : roll < 84 ? 'rock' : roll < 96 ? 'flower_cluster' :
               roll < 106 ? 'fallen_log' : roll < 115 ? 'tree_stump' : roll < 124 ? 'moss_boulder' :
               roll < 132 ? 'fern_cluster' : roll < 140 ? 'campfire' : roll < 148 ? 'bench' :
               roll < 155 ? 'lantern_post' : roll < 162 ? 'barrel_stack' : roll < 168 ? 'signpost' :
               roll < 174 ? 'well' : roll < 180 ? 'statue' : roll < 186 ? 'bird_bath' :
               roll < 192 ? 'berry_bush' : roll < 198 ? 'leaf_pile' : roll < 204 ? 'puddle' :
               roll < 210 ? 'vine_trellis' : roll < 218 ? 'crate' : roll < 226 ? 'tent' :
               roll < 234 ? 'standing_stone' : roll < 242 ? 'cart' : roll < 250 ? 'grave_marker' : 'treasure_chest';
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
        extra: n3,
      });
    }
  }
}

function renderDecoration(d) {
  const sx = d.x - G.camera.x, sy = d.y - G.camera.y;
  if (sx < -100 || sx > canvas.width + 100 || sy < -140 || sy > canvas.height + 100) return;
  const th = G.area?.theme || 'forest';
  const t = G.time;
  const sway = Math.sin(t * 1.2 + d.seed * 0.1) * 2;
  const sway2 = Math.sin(t * 0.8 + d.seed * 0.07) * 1.5;

  // ==================== OAK TREE ====================
  if (d.kind === 'oak' || d.kind === 'tree') {
    const tH = d.height * 1.3;
    const cr = d.size * 1.2;
    const trunkW = 4 + (d.seed % 3);

    // Dappled sunlight on ground
    for (let dl = 0; dl < 6; dl++) {
      const dlx = sx + (hash(d.seed + dl * 7, dl * 13) % 24) - 12;
      const dly = sy + (hash(d.seed + dl * 3, dl * 17) % 10) - 3;
      const dlA = 0.04 + Math.sin(t * 1.5 + dl * 2 + d.seed) * 0.02;
      ctx.fillStyle = `rgba(255,240,180,${dlA})`;
      ctx.beginPath(); ctx.ellipse(dlx, dly, 5 + dl, 2.5, 0.3 * dl, 0, PI2); ctx.fill();
    }

    // Ground shadow (organic layered)
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.moveTo(sx - cr * 0.8, sy + 5);
    ctx.bezierCurveTo(sx - cr * 0.4, sy + 2, sx + 2, sy + 7, sx + cr * 0.6, sy + 5);
    ctx.bezierCurveTo(sx + cr * 0.3, sy + 9, sx - cr * 0.5, sy + 8, sx - cr * 0.8, sy + 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.beginPath(); ctx.ellipse(sx + LIGHT_DIR_X * 10, sy + LIGHT_DIR_Y * 6, cr * 0.5, cr * 0.2, 0.3, 0, PI2); ctx.fill();

    // Gnarled roots spreading at base
    ctx.lineCap = 'round';
    for (let r = 0; r < 5; r++) {
      const rDir = (r - 2) * 0.6;
      const rLen = 6 + (hash(d.seed, r + 100) % 7);
      const rThick = 2.5 - r * 0.3;
      const rootGrad = ctx.createLinearGradient(sx, sy, sx + rDir * rLen, sy + 3);
      rootGrad.addColorStop(0, '#4a3018');
      rootGrad.addColorStop(1, '#3a2510');
      ctx.strokeStyle = rootGrad;
      ctx.lineWidth = rThick;
      ctx.beginPath();
      ctx.moveTo(sx + rDir * 2, sy);
      ctx.bezierCurveTo(sx + rDir * rLen * 0.4, sy + 1, sx + rDir * rLen * 0.7, sy + 2, sx + rDir * rLen, sy + 3);
      ctx.stroke();
      // Root bark detail
      ctx.strokeStyle = 'rgba(20,10,0,0.15)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(sx + rDir * rLen * 0.3, sy + 0.5);
      ctx.lineTo(sx + rDir * rLen * 0.6, sy + 1.5);
      ctx.stroke();
    }

    // Trunk with bark texture and 3D cylinder shading
    const trunkGrad = ctx.createLinearGradient(sx - trunkW, sy, sx + trunkW, sy);
    trunkGrad.addColorStop(0, '#1a0c04');
    trunkGrad.addColorStop(0.2, '#3a2210');
    trunkGrad.addColorStop(0.45, '#4a3018');
    trunkGrad.addColorStop(0.55, '#4a3018');
    trunkGrad.addColorStop(0.8, '#3a2210');
    trunkGrad.addColorStop(1, '#1a0c04');
    ctx.fillStyle = trunkGrad;
    // Slightly tapered trunk
    ctx.beginPath();
    ctx.moveTo(sx - trunkW, sy);
    ctx.lineTo(sx - trunkW * 0.7, sy - tH * 0.5);
    ctx.lineTo(sx + trunkW * 0.7, sy - tH * 0.5);
    ctx.lineTo(sx + trunkW, sy);
    ctx.closePath();
    ctx.fill();

    // Bark texture - vertical ridges
    ctx.strokeStyle = 'rgba(20,10,0,0.25)';
    ctx.lineWidth = 0.6;
    for (let bl = 0; bl < 7; bl++) {
      const bx = sx - trunkW + 1 + bl * (trunkW * 2 - 2) / 6;
      const bWobble = Math.sin(bl * 2.3 + d.seed) * 0.5;
      ctx.beginPath();
      ctx.moveTo(bx, sy);
      ctx.bezierCurveTo(bx + bWobble, sy - tH * 0.15, bx - bWobble, sy - tH * 0.35, bx + bWobble * 0.5, sy - tH * 0.5);
      ctx.stroke();
    }
    // Horizontal bark lines
    ctx.strokeStyle = 'rgba(20,10,0,0.15)';
    ctx.lineWidth = 0.4;
    for (let hl = 0; hl < 5; hl++) {
      const hly = sy - tH * 0.08 * (hl + 1) - (d.seed % 3);
      ctx.beginPath();
      ctx.moveTo(sx - trunkW + 1, hly);
      ctx.quadraticCurveTo(sx, hly + (hash(d.seed, hl) % 3) - 1, sx + trunkW - 1, hly + 1);
      ctx.stroke();
    }

    // Knotholes
    if (d.variant === 0 || d.variant === 2) {
      const ky = sy - tH * 0.22;
      ctx.fillStyle = '#0a0400';
      ctx.beginPath(); ctx.ellipse(sx + 1, ky, 2.5, 2, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,15,0.5)';
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.ellipse(sx + 1, ky, 3, 2.5, 0, 0, PI2); ctx.stroke();
      // Squirrel peeking out (rare)
      if (d.seed % 7 === 0) {
        ctx.fillStyle = '#6a4a2a';
        ctx.beginPath(); ctx.arc(sx + 1, ky - 1.5, 1.8, 0, PI2); ctx.fill();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(sx + 0.5, ky - 2, 0.4, 0, PI2); ctx.fill();
        ctx.beginPath(); ctx.arc(sx + 1.5, ky - 2, 0.4, 0, PI2); ctx.fill();
      }
    }

    // 5-layer canopy with individual leaf clusters
    const layers = 5 + (d.seed % 2);
    const baseG = th === 'treetop' ? [60, 90, 30] : th === 'hill' ? [50, 100, 40] : th === 'greattree' ? [40, 65, 25] : th === 'shadow' ? [30, 45, 25] : [30, 70, 20];
    for (let i = layers - 1; i >= 0; i--) {
      const ly = sy - tH * 0.5 - i * cr * 0.28 + sway * (i * 0.35);
      const lx = sx + sway * (1 + i * 0.2) + sway2 * i * 0.15;
      const layerR = cr * (1.15 - i * 0.1);

      // Self-shadow on lower layers
      if (i < layers - 1) {
        ctx.fillStyle = `rgba(0,0,0,${0.06 - i * 0.01})`;
        ctx.beginPath(); ctx.ellipse(lx + 2, ly + 2, layerR * 0.9, layerR * 0.65, 0, 0, PI2); ctx.fill();
      }

      // Main canopy mass with radial gradient
      const cg = ctx.createRadialGradient(lx - 4, ly - 4, 2, lx, ly, layerR);
      cg.addColorStop(0, `rgb(${baseG[0] + 30 + i * 8},${baseG[1] + 30 + i * 8},${baseG[2] + 15})`);
      cg.addColorStop(0.5, `rgb(${baseG[0] + 8},${baseG[1] + 8},${baseG[2] + 2})`);
      cg.addColorStop(1, `rgb(${clamp(baseG[0] - 15, 0, 255)},${clamp(baseG[1] - 10, 0, 255)},${clamp(baseG[2] - 8, 0, 255)})`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(lx, ly, layerR, layerR * 0.72, 0, 0, PI2); ctx.fill();

      // Individual leaf clusters on each layer
      const leafCount = 6 + d.leafDensity + (hash(d.seed, i + 50) % 4);
      for (let lc = 0; lc < leafCount; lc++) {
        const la = (lc / leafCount) * PI2 + i * 0.4;
        const lr = layerR * (0.5 + (hash(d.seed + lc * 7, i * 13) % 30) / 100);
        const lcx = lx + Math.cos(la) * lr * 0.7 + sway * (hash(d.seed, lc) % 3) * 0.15;
        const lcy = ly + Math.sin(la) * lr * 0.5;
        const lcr = 3 + (hash(d.seed + lc, i) % 4);
        const shade = (hash(d.seed + lc * 3, i * 7) % 25) - 12;
        ctx.fillStyle = `rgb(${clamp(baseG[0] + 12 + shade, 0, 255)},${clamp(baseG[1] + 18 + shade, 0, 255)},${clamp(baseG[2] + 6, 0, 255)})`;
        ctx.beginPath(); ctx.ellipse(lcx, lcy, lcr, lcr * 0.6, la * 0.3, 0, PI2); ctx.fill();
        // Vein lines on larger clusters
        if (lcr > 4) {
          ctx.strokeStyle = `rgba(${clamp(baseG[0] - 10, 0, 255)},${clamp(baseG[1] - 5, 0, 255)},${baseG[2]},0.12)`;
          ctx.lineWidth = 0.3;
          ctx.beginPath(); ctx.moveTo(lcx - lcr * 0.5, lcy); ctx.lineTo(lcx + lcr * 0.5, lcy); ctx.stroke();
        }
      }
    }

    // Canopy rim light from above
    ctx.fillStyle = 'rgba(255,255,220,0.08)';
    ctx.beginPath(); ctx.ellipse(sx - 5 + sway, sy - tH * 0.65, cr * 0.5, cr * 0.3, -0.3, 0, PI2); ctx.fill();

    // Hanging moss/vines
    if (th === 'forest' || th === 'greattree' || th === 'shadow') {
      for (let v = 0; v < 3 + (d.seed % 2); v++) {
        const vx = sx + (hash(d.seed, v + 200) % 16) - 8 + sway;
        const vy = sy - tH * 0.35 + (hash(d.seed + v, 201) % 8);
        const vLen = 7 + (hash(d.seed, v + 202) % 10);
        const vSway = Math.sin(t * 1.5 + d.seed + v * 2) * 1.5;
        ctx.strokeStyle = th === 'shadow' ? 'rgba(30,30,40,0.35)' : 'rgba(40,70,30,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(vx, vy);
        ctx.bezierCurveTo(vx + vSway * 0.5, vy + vLen * 0.3, vx + vSway, vy + vLen * 0.6, vx + vSway * 0.8, vy + vLen);
        ctx.stroke();
        // Tiny leaves along vine
        for (let vl = 0; vl < 3; vl++) {
          const vlT = (vl + 1) / 4;
          const vlx = vx + vSway * vlT;
          const vly = vy + vLen * vlT;
          ctx.fillStyle = th === 'shadow' ? 'rgba(30,40,35,0.3)' : 'rgba(50,80,35,0.3)';
          ctx.beginPath(); ctx.ellipse(vlx + 1.5, vly, 1.5, 0.8, 0.5, 0, PI2); ctx.fill();
        }
      }
    }

    // Fruit/flowers on some trees
    if (d.variant === 1 && (th === 'forest' || th === 'hill')) {
      for (let f = 0; f < 4; f++) {
        const fx = sx + (hash(d.seed + f, 300) % 18) - 9 + sway;
        const fy = sy - tH * 0.4 - (hash(d.seed, f + 301) % 15);
        const fruitCol = (d.seed + f) % 3 === 0 ? '#cc4444' : (d.seed + f) % 3 === 1 ? '#ddaa22' : '#dd7755';
        ctx.fillStyle = fruitCol;
        ctx.beginPath(); ctx.arc(fx, fy, 2.5, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(fx - 0.7, fy - 0.7, 0.8, 0, PI2); ctx.fill();
        // Stem
        ctx.strokeStyle = '#3a2510';
        ctx.lineWidth = 0.4;
        ctx.beginPath(); ctx.moveTo(fx, fy - 2.5); ctx.lineTo(fx + 0.5, fy - 4); ctx.stroke();
      }
    }

    // Small birds perched (rare)
    if (d.seed % 11 === 0) {
      const bx = sx + (hash(d.seed, 350) % 12) - 6 + sway;
      const by = sy - tH * 0.35;
      ctx.fillStyle = d.seed % 3 === 0 ? '#cc4444' : d.seed % 3 === 1 ? '#4488cc' : '#888844';
      ctx.beginPath(); ctx.ellipse(bx, by, 2.5, 1.8, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(bx + 2, by - 1, 1.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#ffaa22';
      ctx.beginPath(); ctx.moveTo(bx + 3, by - 1); ctx.lineTo(bx + 4.5, by - 0.5); ctx.lineTo(bx + 3, by - 0.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(bx + 2.3, by - 1.3, 0.3, 0, PI2); ctx.fill();
    }

    // Butterfly near tree (animated)
    if (d.variant === 2 && Math.sin(t * 0.3 + d.seed) > 0.6) {
      const bfx = sx + Math.sin(t * 2 + d.seed) * 14;
      const bfy = sy - tH * 0.3 + Math.cos(t * 1.7 + d.seed) * 8;
      const wingFlap = Math.sin(t * 8 + d.seed) * 0.7;
      const bCol = d.seed % 3 === 0 ? '#dd88cc' : d.seed % 3 === 1 ? '#88ccdd' : '#ddcc44';
      ctx.fillStyle = bCol;
      ctx.beginPath(); ctx.ellipse(bfx - 2, bfy, 2.5, 1.2 + wingFlap, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bfx + 2, bfy, 2.5, 1.2 + wingFlap, 0.3, 0, PI2); ctx.fill();
      // Wing eye spots
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.arc(bfx - 2, bfy, 0.8, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(bfx + 2, bfy, 0.8, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(bfx, bfy, 0.5, 0, PI2); ctx.fill();
    }

    // Falling leaves
    if (th !== 'shadow' && th !== 'underwater') {
      for (let fl = 0; fl < 2; fl++) {
        const flPhase = t * 0.4 + fl * 3.1 + d.seed * 0.01;
        const flY = sy - tH * 0.5 + (flPhase % 5) * 12;
        const flX = sx + Math.sin(flPhase * 2 + fl) * 10 + (flPhase % 5) * 3;
        const flAlpha = clamp(0.4 - (flPhase % 5) * 0.08, 0, 0.4);
        const flRot = flPhase * 2;
        if (flY < sy + 5) {
          ctx.fillStyle = `rgba(${baseG[0] + 40},${baseG[1] + 20},${baseG[2]},${flAlpha})`;
          ctx.beginPath(); ctx.ellipse(flX, flY, 2, 1, flRot, 0, PI2); ctx.fill();
        }
      }
    }

    // Bird perched on branch (rare)
    if (hash(d.seed * 2371, d.seed * 2377) % 8 === 0) {
      const birdBranch = hash(d.seed * 2381, d.seed * 2383) % 3;
      const brdX = sx + (birdBranch - 1) * cr * 0.4 + sway * 0.3;
      const brdY = sy - tH * 0.4 - birdBranch * 5;
      const birdCol = [[60, 40, 30], [100, 50, 30], [40, 60, 90], [120, 80, 30]][hash(d.seed * 2389, 0) % 4];
      const birdBob = Math.sin(t * 2 + d.seed) * 0.5;
      ctx.fillStyle = `rgba(${birdCol[0]},${birdCol[1]},${birdCol[2]},0.5)`;
      ctx.beginPath(); ctx.ellipse(brdX, brdY + birdBob, 3, 2, 0.1, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(${birdCol[0] - 20},${birdCol[1] - 15},${birdCol[2] - 10},0.5)`;
      ctx.beginPath(); ctx.arc(brdX + 2.5, brdY - 0.5 + birdBob, 1.5, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(220,180,60,0.5)';
      ctx.beginPath();
      ctx.moveTo(brdX + 3.5, brdY - 0.5 + birdBob);
      ctx.lineTo(brdX + 5, brdY - 0.3 + birdBob);
      ctx.lineTo(brdX + 3.5, brdY + 0.2 + birdBob);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(10,10,10,0.5)';
      ctx.beginPath(); ctx.arc(brdX + 3, brdY - 0.8 + birdBob, 0.3, 0, PI2); ctx.fill();
      ctx.strokeStyle = `rgba(${birdCol[0] + 20},${birdCol[1] + 10},${birdCol[2]},0.3)`;
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(brdX - 2, brdY + 1 + birdBob);
      ctx.lineTo(brdX - 3, brdY + 3 + birdBob); ctx.stroke();
    }

    // Squirrel on trunk (rare, animated)
    if (hash(d.seed * 2393, d.seed * 2399) % 12 === 0) {
      const sqY2 = sy - tH * (0.2 + (hash(d.seed * 2411, 0) % 30) * 0.01);
      const sqSide = hash(d.seed * 2417, 0) % 2 === 0 ? -1 : 1;
      const sqX = sx + sqSide * (trunkW + 1);
      const sqBounce = Math.sin(t * 3 + d.seed * 0.1) * 0.5;
      ctx.fillStyle = 'rgba(140,90,40,0.5)';
      ctx.beginPath(); ctx.ellipse(sqX, sqY2 + sqBounce, 2, 1.5, sqSide * 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(120,80,35,0.4)';
      ctx.beginPath(); ctx.arc(sqX + sqSide * 1.5, sqY2 - 1 + sqBounce, 1.2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(10,10,10,0.4)';
      ctx.beginPath(); ctx.arc(sqX + sqSide * 2, sqY2 - 1.2 + sqBounce, 0.2, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(130,85,38,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sqX - sqSide * 1.5, sqY2 + 1 + sqBounce);
      ctx.quadraticCurveTo(sqX - sqSide * 3, sqY2 - 2 + sqBounce, sqX - sqSide * 2, sqY2 - 4 + sqBounce);
      ctx.stroke();
    }

  // ==================== PINE TREE ====================
  } else if (d.kind === 'pine') {
    const tH = d.height * 1.4;
    const trunkW = 2.5;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy + 4);
    ctx.lineTo(sx + 15, sy + 7);
    ctx.lineTo(sx + 12, sy + 5);
    ctx.lineTo(sx - 3, sy + 4);
    ctx.fill();

    // Trunk
    const trunkGrad = ctx.createLinearGradient(sx - trunkW, sy, sx + trunkW, sy);
    trunkGrad.addColorStop(0, '#2a1808');
    trunkGrad.addColorStop(0.5, '#4a3220');
    trunkGrad.addColorStop(1, '#1a1004');
    ctx.fillStyle = trunkGrad;
    ctx.fillRect(sx - trunkW, sy - tH * 0.3, trunkW * 2, tH * 0.3);

    // Triangular layered branches (6 tiers)
    const tiers = 6;
    for (let i = tiers - 1; i >= 0; i--) {
      const tierY = sy - tH * 0.3 - i * tH * 0.11;
      const tierW = (tiers - i) * cr * 0.12 + 3;
      const tierSway = sway * (1 + i * 0.15);

      // Branch shadow on layer below
      if (i > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.05)';
        ctx.beginPath();
        ctx.moveTo(sx + tierSway, tierY + 1);
        ctx.lineTo(sx - tierW + tierSway, tierY + tH * 0.08);
        ctx.lineTo(sx + tierW + tierSway, tierY + tH * 0.08);
        ctx.closePath(); ctx.fill();
      }

      // Branch triangle
      const bg = ctx.createLinearGradient(sx - tierW + tierSway, tierY, sx + tierW + tierSway, tierY);
      bg.addColorStop(0, `rgb(${15 + i * 3},${45 + i * 5},${15 + i * 2})`);
      bg.addColorStop(0.4, `rgb(${25 + i * 4},${65 + i * 6},${20 + i * 2})`);
      bg.addColorStop(1, `rgb(${10 + i * 2},${35 + i * 4},${10 + i * 1})`);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(sx + tierSway, tierY - tH * 0.06);
      ctx.lineTo(sx - tierW + tierSway, tierY + tH * 0.06);
      ctx.lineTo(sx + tierW + tierSway, tierY + tH * 0.06);
      ctx.closePath(); ctx.fill();

      // Individual needle tufts along edges
      ctx.fillStyle = `rgb(${20 + i * 3},${55 + i * 5},${15 + i * 2})`;
      for (let nf = 0; nf < 4; nf++) {
        const nfx = sx - tierW * 0.7 + nf * tierW * 0.5 + tierSway;
        const nfy = tierY + tH * 0.03;
        ctx.beginPath(); ctx.ellipse(nfx, nfy, 2, 1.2, 0, 0, PI2); ctx.fill();
      }
    }

    // Snow on tips (hill theme or crystal)
    if (th === 'hill' || th === 'crystal') {
      for (let s = 0; s < 3; s++) {
        const snowY = sy - tH * 0.3 - s * tH * 0.11 - tH * 0.04;
        const snowW = (tiers - s) * cr * 0.08;
        ctx.fillStyle = 'rgba(230,240,255,0.4)';
        ctx.beginPath(); ctx.ellipse(sx + sway * (1 + s * 0.15), snowY, snowW, 2, 0, 0, PI2); ctx.fill();
      }
    }

    // Pine cones
    for (let pc = 0; pc < 2; pc++) {
      const pcx = sx + (hash(d.seed, pc + 390) % 8) - 4;
      const pcy = sy - tH * 0.15 - pc * 6;
      ctx.fillStyle = '#5a3a1a';
      ctx.beginPath(); ctx.ellipse(pcx, pcy, 1.5, 2.5, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,5,0.3)';
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(pcx - 1, pcy); ctx.lineTo(pcx + 1, pcy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pcx, pcy - 1); ctx.lineTo(pcx, pcy + 1); ctx.stroke();
    }

  // ==================== WILLOW TREE ====================
  } else if (d.kind === 'willow') {
    const tH = d.height * 1.1;
    const cr = d.size * 1.0;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 4, cr * 0.9, cr * 0.25, 0.1, 0, PI2); ctx.fill();

    // Trunk with slight curve
    const trunkGrad = ctx.createLinearGradient(sx - 3, sy, sx + 3, sy);
    trunkGrad.addColorStop(0, '#2a1808');
    trunkGrad.addColorStop(0.5, '#4a3220');
    trunkGrad.addColorStop(1, '#1a0c04');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy);
    ctx.quadraticCurveTo(sx - 4, sy - tH * 0.25, sx - 2, sy - tH * 0.5);
    ctx.lineTo(sx + 2, sy - tH * 0.5);
    ctx.quadraticCurveTo(sx + 4, sy - tH * 0.25, sx + 3, sy);
    ctx.closePath(); ctx.fill();

    // Small canopy mass
    ctx.fillStyle = `rgb(40,70,30)`;
    ctx.beginPath(); ctx.ellipse(sx, sy - tH * 0.5, cr * 0.5, cr * 0.35, 0, 0, PI2); ctx.fill();

    // Drooping branches with flowing leaves (12-15 strands)
    const strands = 12 + (d.seed % 4);
    for (let s = 0; s < strands; s++) {
      const sa = (s / strands) * PI2;
      const sBaseX = sx + Math.cos(sa) * cr * 0.35;
      const sBaseY = sy - tH * 0.45 + Math.sin(sa) * cr * 0.2;
      const sLen = 15 + (hash(d.seed, s + 400) % 15);
      const sSway = Math.sin(t * 1.0 + s * 0.5 + d.seed * 0.01) * 3;
      const sSway2 = Math.sin(t * 0.7 + s * 0.3 + d.seed * 0.02) * 2;

      // Main strand
      ctx.strokeStyle = `rgba(50,80,35,0.5)`;
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(sBaseX, sBaseY);
      ctx.bezierCurveTo(
        sBaseX + sSway * 0.3, sBaseY + sLen * 0.3,
        sBaseX + sSway, sBaseY + sLen * 0.6,
        sBaseX + sSway + sSway2, sBaseY + sLen
      );
      ctx.stroke();

      // Leaves along strand
      for (let l = 0; l < 5; l++) {
        const lT = (l + 1) / 6;
        const lx = sBaseX + sSway * lT + sSway2 * lT * 0.5;
        const ly = sBaseY + sLen * lT;
        const leafSway = Math.sin(t * 2 + s + l * 0.5) * 0.3;
        ctx.fillStyle = `rgba(${45 + l * 5},${75 + l * 8},${30 + l * 3},0.5)`;
        ctx.beginPath(); ctx.ellipse(lx, ly, 2, 1, leafSway + sa * 0.3, 0, PI2); ctx.fill();
      }
    }

  // ==================== FRUIT TREE ====================
  } else if (d.kind === 'fruit_tree') {
    const tH = d.height * 1.0;
    const cr = d.size * 0.9;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, cr * 0.7, cr * 0.2, 0.2, 0, PI2); ctx.fill();

    // Trunk
    ctx.fillStyle = '#4a3018';
    ctx.fillRect(sx - 2.5, sy - tH * 0.4, 5, tH * 0.4);

    // Canopy (rounder, more lush)
    for (let i = 2; i >= 0; i--) {
      const ly = sy - tH * 0.42 - i * cr * 0.25 + sway * (i * 0.3);
      const layerR = cr * (1.0 - i * 0.15);
      const cg = ctx.createRadialGradient(sx - 3, ly - 3, 2, sx, ly, layerR);
      cg.addColorStop(0, `rgb(60,110,45)`);
      cg.addColorStop(0.6, `rgb(40,80,30)`);
      cg.addColorStop(1, `rgb(25,55,18)`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(sx + sway, ly, layerR, layerR * 0.7, 0, 0, PI2); ctx.fill();
    }

    // Blossoms (spring) or fruit (summer)
    const isBlossom = d.seed % 3 === 0;
    for (let f = 0; f < 8; f++) {
      const fx = sx + (hash(d.seed + f, 450) % 20) - 10 + sway;
      const fy = sy - tH * 0.4 - (hash(d.seed, f + 451) % 16);
      if (isBlossom) {
        // Cherry blossom
        ctx.fillStyle = `rgba(255,${180 + (hash(d.seed, f) % 40)},${200 + (hash(d.seed, f) % 30)},0.6)`;
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * PI2 + d.seed * 0.01;
          ctx.beginPath(); ctx.ellipse(fx + Math.cos(pa) * 2, fy + Math.sin(pa) * 1.5, 1.2, 0.7, pa, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#ffee88';
        ctx.beginPath(); ctx.arc(fx, fy, 0.6, 0, PI2); ctx.fill();
      } else {
        // Apple/fruit
        const fruitCol = d.seed % 2 === 0 ? '#cc3333' : '#ddaa22';
        ctx.fillStyle = fruitCol;
        ctx.beginPath(); ctx.arc(fx, fy, 2.5, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(fx - 0.8, fy - 0.8, 0.8, 0, PI2); ctx.fill();
      }
    }

    // Falling petals/leaves
    if (isBlossom) {
      for (let fp = 0; fp < 3; fp++) {
        const fpPhase = t * 0.3 + fp * 2.5 + d.seed * 0.01;
        const fpY = sy - tH * 0.3 + (fpPhase % 4) * 10;
        const fpX = sx + Math.sin(fpPhase * 1.5 + fp) * 8 + (fpPhase % 4) * 2;
        const fpAlpha = clamp(0.5 - (fpPhase % 4) * 0.12, 0, 0.5);
        if (fpY < sy + 5) {
          ctx.fillStyle = `rgba(255,200,210,${fpAlpha})`;
          ctx.beginPath(); ctx.ellipse(fpX, fpY, 1.5, 0.8, fpPhase * 2, 0, PI2); ctx.fill();
        }
      }
    }

    // Pinecone hanging from branch (rare)
    if (hash(d.seed * 2423, d.seed * 2437) % 6 === 0) {
      const pcBranch = hash(d.seed * 2441, d.seed) % 3;
      const pcX = sx + (pcBranch - 1) * 6 + sway * 0.2;
      const pcY = sy - tH * 0.3 - pcBranch * 4;
      const pcSwing = Math.sin(t * 0.8 + d.seed * 0.05) * 0.5;
      ctx.strokeStyle = 'rgba(80,60,30,0.3)';
      ctx.lineWidth = 0.4;
      ctx.beginPath(); ctx.moveTo(pcX, pcY - 3); ctx.lineTo(pcX + pcSwing, pcY); ctx.stroke();
      ctx.fillStyle = 'rgba(100,70,30,0.45)';
      ctx.beginPath(); ctx.ellipse(pcX + pcSwing, pcY + 2, 2, 3.5, pcSwing * 0.1, 0, PI2); ctx.fill();
      for (let sc = 0; sc < 4; sc++) {
        const scY2 = pcY + 0.5 + sc * 1.3;
        ctx.strokeStyle = 'rgba(70,50,20,0.2)';
        ctx.lineWidth = 0.3;
        ctx.beginPath();
        ctx.moveTo(pcX + pcSwing - 1.5, scY2);
        ctx.quadraticCurveTo(pcX + pcSwing, scY2 + 0.5, pcX + pcSwing + 1.5, scY2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(140,100,50,0.15)';
      ctx.beginPath(); ctx.ellipse(pcX + pcSwing - 0.5, pcY + 1, 1, 2, pcSwing * 0.1, 0, PI2); ctx.fill();
    }

    // Owl hiding in dark foliage (very rare, shadow theme only)
    if (th === 'shadow' && hash(d.seed * 2447, d.seed * 2459) % 20 === 0) {
      const owlY = sy - tH * 0.5;
      const owlBlink = Math.sin(t * 0.3 + d.seed) > 0.95 ? 0.3 : 1;
      ctx.fillStyle = 'rgba(80,70,60,0.4)';
      ctx.beginPath(); ctx.ellipse(sx, owlY, 3, 4, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(220,200,80,${0.3 * owlBlink})`;
      ctx.beginPath(); ctx.ellipse(sx - 1.2, owlY - 1, 1, 0.8 * owlBlink, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx + 1.2, owlY - 1, 1, 0.8 * owlBlink, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(10,10,10,0.4)';
      ctx.beginPath(); ctx.arc(sx - 1.2, owlY - 1, 0.4, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 1.2, owlY - 1, 0.4, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(60,50,40,0.25)';
      ctx.beginPath();
      ctx.moveTo(sx - 3, owlY - 3); ctx.lineTo(sx - 1.5, owlY - 2); ctx.lineTo(sx, owlY - 3.5);
      ctx.lineTo(sx + 1.5, owlY - 2); ctx.lineTo(sx + 3, owlY - 3);
      ctx.stroke();
    }

  // ==================== BAMBOO ====================
  } else if (d.kind === 'bamboo') {
    const stalks = 3 + (d.seed % 3);
    for (let s = 0; s < stalks; s++) {
      const bx = sx + (s - stalks / 2) * 5;
      const bH = d.height * (0.7 + (hash(d.seed, s + 500) % 30) / 100);
      const bSway = Math.sin(t * 1.0 + s * 0.7 + d.seed) * 2;
      const segments = 5 + (hash(d.seed, s) % 3);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.beginPath(); ctx.ellipse(bx + 3, sy + 2, 2, 1, 0, 0, PI2); ctx.fill();

      // Stalk segments
      for (let seg = 0; seg < segments; seg++) {
        const segY = sy - (seg / segments) * bH;
        const segY2 = sy - ((seg + 1) / segments) * bH;
        const segSway = bSway * (seg / segments);
        const segGrad = ctx.createLinearGradient(bx - 2 + segSway, segY, bx + 2 + segSway, segY);
        segGrad.addColorStop(0, '#3a6a2a');
        segGrad.addColorStop(0.3, '#5a9a4a');
        segGrad.addColorStop(0.7, '#5a9a4a');
        segGrad.addColorStop(1, '#2a5a1a');
        ctx.fillStyle = segGrad;
        ctx.fillRect(bx - 1.5 + segSway, segY2, 3, segY - segY2);

        // Segment joint ring
        ctx.strokeStyle = 'rgba(30,50,20,0.4)';
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(bx - 2 + segSway, segY); ctx.lineTo(bx + 2 + segSway, segY); ctx.stroke();
      }

      // Leaves at top
      const topSway = bSway * 1.2;
      for (let l = 0; l < 3; l++) {
        const la = (l - 1) * 0.8 + Math.sin(t * 1.5 + s + l) * 0.2;
        const lLen = 6 + (hash(d.seed + s, l + 510) % 4);
        ctx.fillStyle = `rgba(60,100,40,0.5)`;
        ctx.beginPath();
        ctx.moveTo(bx + topSway, sy - bH);
        ctx.quadraticCurveTo(bx + topSway + Math.cos(la) * lLen * 0.5, sy - bH + Math.sin(la) * lLen * 0.3,
                              bx + topSway + Math.cos(la) * lLen, sy - bH + Math.sin(la) * lLen * 0.5);
        ctx.quadraticCurveTo(bx + topSway + Math.cos(la) * lLen * 0.5, sy - bH + Math.sin(la) * lLen * 0.3 + 1,
                              bx + topSway, sy - bH);
        ctx.fill();
      }
    }

  // ==================== BUSH ====================
  } else if (d.kind === 'bush') {
    const cr = d.size * 0.7;
    const baseG = th === 'hill' ? [50, 90, 35] : th === 'treetop' ? [55, 85, 30] : [35, 65, 25];

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, cr * 0.8, cr * 0.25, 0.2, 0, PI2); ctx.fill();

    for (let lc = 0; lc < 6; lc++) {
      const lcx = sx + (hash(d.seed, lc + 400) % 12) - 6 + sway * 0.5;
      const lcy = sy - cr * 0.2 - (hash(d.seed + lc, 401) % 7);
      const lcr = cr * (0.45 + (hash(d.seed, lc + 402) % 20) / 55);
      const shade = (hash(d.seed + lc, 403) % 25) - 12;
      const cg = ctx.createRadialGradient(lcx - 1, lcy - 1, 0.5, lcx, lcy, lcr);
      cg.addColorStop(0, `rgb(${baseG[0] + 30 + shade},${baseG[1] + 30 + shade},${baseG[2] + 15})`);
      cg.addColorStop(1, `rgb(${baseG[0] + shade},${baseG[1] + shade},${baseG[2]})`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(lcx, lcy, lcr, lcr * 0.65, lc * 0.4, 0, PI2); ctx.fill();
    }

    if (d.variant < 2) {
      for (let fl = 0; fl < 4; fl++) {
        const flx = sx + (hash(d.seed, fl + 410) % 14) - 7 + sway * 0.3;
        const fly = sy - cr * 0.2 - (hash(d.seed + fl, 411) % 5);
        const flCol = ['#dd88aa', '#eecc44', '#88bbdd', '#ddaa66'][fl % 4];
        ctx.fillStyle = flCol;
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * PI2 + d.seed * 0.01;
          ctx.beginPath(); ctx.arc(flx + Math.cos(pa) * 1.5, fly + Math.sin(pa) * 1.5, 0.8, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#ffee88';
        ctx.beginPath(); ctx.arc(flx, fly, 0.6, 0, PI2); ctx.fill();
      }
    }

    if (d.variant >= 2) {
      const berryCol = d.seed % 2 ? '#cc3344' : '#5544aa';
      for (let b = 0; b < 5; b++) {
        const bx = sx + (hash(d.seed, b + 420) % 12) - 6 + sway * 0.3;
        const by = sy - (hash(d.seed + b, 421) % 7) - 1;
        ctx.fillStyle = berryCol;
        ctx.beginPath(); ctx.arc(bx, by, 1.8, 0, PI2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(bx - 0.5, by - 0.5, 0.5, 0, PI2); ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.ellipse(sx - 2 + sway, sy - cr * 0.5, cr * 0.3, cr * 0.2, -0.3, 0, PI2); ctx.fill();

  // ==================== BERRY BUSH ====================
  } else if (d.kind === 'berry_bush') {
    const cr = d.size * 0.6;

    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, cr * 0.7, cr * 0.2, 0.2, 0, PI2); ctx.fill();

    // Dense rounded bush
    const bg = ctx.createRadialGradient(sx - 2, sy - cr * 0.3, 1, sx, sy, cr);
    bg.addColorStop(0, 'rgb(55,95,40)');
    bg.addColorStop(0.7, 'rgb(35,65,25)');
    bg.addColorStop(1, 'rgb(20,45,15)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.ellipse(sx, sy - cr * 0.2, cr, cr * 0.65, 0, 0, PI2); ctx.fill();

    // Clusters of berries (3D spheres)
    const berryColors = ['#cc2244', '#dd3355', '#bb1133'];
    for (let b = 0; b < 10; b++) {
      const bx = sx + (hash(d.seed, b + 430) % (cr * 1.6)) - cr * 0.8;
      const by = sy - cr * 0.2 - (hash(d.seed + b, 431) % (cr * 0.8)) + cr * 0.2;
      const br = 1.5 + (hash(d.seed, b + 432) % 10) / 10;
      ctx.fillStyle = berryColors[b % 3];
      ctx.beginPath(); ctx.arc(bx, by, br, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.3, 0, PI2); ctx.fill();
    }

  // ==================== ROCK ====================
  } else if (d.kind === 'rock') {
    const rw = d.size * 0.6, rh = d.size * 0.4;

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(sx + LIGHT_DIR_X * 8, sy + LIGHT_DIR_Y * 4, rw * 0.9, rh * 0.35, 0.2, 0, PI2); ctx.fill();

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

    // Sediment lines
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.5;
    for (let sl = 0; sl < 3; sl++) {
      const sly = sy - rh * 0.3 + sl * rh * 0.3;
      ctx.beginPath();
      ctx.moveTo(sx - rw * 0.7, sly);
      ctx.quadraticCurveTo(sx, sly + (hash(d.seed, sl + 500) % 3) - 1, sx + rw * 0.7, sly + 1);
      ctx.stroke();
    }

    if (d.age < 2) {
      ctx.fillStyle = `rgba(40,80,30,${0.2 + d.age * 0.1})`;
      ctx.beginPath(); ctx.ellipse(sx - rw * 0.2, sy - rh * 1.0, rw * 0.5, rh * 0.3, -0.2, 0, PI2); ctx.fill();
    }

    if (d.variant > 0) {
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(sx - rw * 0.3, sy - rh * 0.5);
      ctx.lineTo(sx + rw * 0.1, sy - rh * 0.2);
      ctx.lineTo(sx + rw * 0.3, sy + rh * 0.1);
      ctx.stroke();
    }

    if (d.age > 0) {
      ctx.fillStyle = 'rgba(140,150,60,0.2)';
      ctx.beginPath(); ctx.arc(sx + rw * 0.3, sy - rh * 0.6, 2, 0, PI2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.ellipse(sx - rw * 0.3, sy - rh * 0.8, rw * 0.25, rh * 0.2, -0.4, 0, PI2); ctx.fill();

    if (d.variant === 2) {
      const px = sx + rw * 0.1, py = sy - rh * 0.3;
      ctx.strokeStyle = 'rgba(40,80,30,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + sway * 0.5, py - 6); ctx.stroke();
      ctx.fillStyle = 'rgba(50,100,35,0.6)';
      ctx.beginPath(); ctx.ellipse(px + sway * 0.5, py - 6, 2.5, 1.2, 0, 0, PI2); ctx.fill();
    }

    // Lizard basking on rock (rare, desert/hill themes)
    if ((th === 'desert' || th === 'hill' || th === 'crystal') && hash(d.seed * 2467, d.seed * 2473) % 10 === 0) {
      const lizX = sx + (hash(d.seed * 2477, 0) % 2 === 0 ? -2 : 2);
      const lizY = sy - rh * 0.6;
      const lizDir = hash(d.seed * 2503, 0) % 2 === 0 ? 1 : -1;
      const lizCol = th === 'desert' ? [160, 140, 80] : th === 'crystal' ? [80, 140, 160] : [60, 120, 50];
      const lizBreath = Math.sin(t * 2 + d.seed) * 0.15;
      ctx.fillStyle = `rgba(${lizCol[0]},${lizCol[1]},${lizCol[2]},0.4)`;
      ctx.beginPath(); ctx.ellipse(lizX, lizY, 3, 1 + lizBreath, lizDir * 0.2, 0, PI2); ctx.fill();
      ctx.fillStyle = `rgba(${lizCol[0] + 20},${lizCol[1] + 10},${lizCol[2]},0.35)`;
      ctx.beginPath(); ctx.arc(lizX + 2.5 * lizDir, lizY - 0.3, 1.2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(10,10,10,0.3)';
      ctx.beginPath(); ctx.arc(lizX + 3 * lizDir, lizY - 0.5, 0.2, 0, PI2); ctx.fill();
      ctx.strokeStyle = `rgba(${lizCol[0]},${lizCol[1]},${lizCol[2]},0.25)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(lizX - 2.5 * lizDir, lizY);
      ctx.quadraticCurveTo(lizX - 4 * lizDir, lizY + 0.5, lizX - 5 * lizDir, lizY - 0.5);
      ctx.stroke();
      for (let leg = 0; leg < 4; leg++) {
        const lx = lizX + (leg < 2 ? 1 : -1) * lizDir;
        const ly = lizY + (leg % 2 === 0 ? 0.8 : -0.5);
        ctx.strokeStyle = `rgba(${lizCol[0]},${lizCol[1]},${lizCol[2]},0.2)`;
        ctx.lineWidth = 0.3;
        ctx.beginPath(); ctx.moveTo(lx, lizY);
        ctx.lineTo(lx + (leg < 2 ? 1 : -1) * 2, ly); ctx.stroke();
      }
    }

  // ==================== MUSHROOM TREE ====================
  } else if (d.kind === 'mushroom_tree') {
    const tH = d.height * 0.9;
    const capR = d.size * 0.8;
    const capColors = ['#8a3a6a', '#6a2a5a', '#aa4a7a', '#7a3a5a'];
    const capCol = capColors[d.seed % capColors.length];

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

    // Thick stalk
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

    // Bioluminescent veins
    const veinGlow = Math.sin(t * 2 + d.seed) * 0.15 + 0.2;
    ctx.strokeStyle = `rgba(180,100,220,${veinGlow})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(sx - 1, sy); ctx.quadraticCurveTo(sx - 2, sy - tH * 0.2, sx, sy - tH * 0.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 1, sy); ctx.quadraticCurveTo(sx + 2, sy - tH * 0.2, sx, sy - tH * 0.4); ctx.stroke();

    // Huge cap
    const capGrad = ctx.createRadialGradient(sx - 3 + sway, sy - tH * 0.5, 2, sx + sway, sy - tH * 0.4, capR);
    capGrad.addColorStop(0, capCol);
    capGrad.addColorStop(0.7, `rgb(${clamp(parseInt(capCol.slice(1, 3), 16) - 30, 0, 255)},${clamp(parseInt(capCol.slice(3, 5), 16) - 20, 0, 255)},${clamp(parseInt(capCol.slice(5, 7), 16) - 20, 0, 255)})`);
    capGrad.addColorStop(1, '#2a0a1a');
    ctx.fillStyle = capGrad;
    ctx.beginPath(); ctx.ellipse(sx + sway, sy - tH * 0.4, capR, capR * 0.45, 0, Math.PI, PI2); ctx.fill();

    // Cap underside gills
    const glowAlpha = 0.1 + Math.sin(t * 1.5 + d.seed) * 0.05;
    ctx.fillStyle = `rgba(200,120,255,${glowAlpha})`;
    ctx.beginPath(); ctx.ellipse(sx + sway, sy - tH * 0.35, capR * 0.85, capR * 0.15, 0, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = `rgba(140,80,180,${glowAlpha + 0.1})`;
    ctx.lineWidth = 0.3;
    for (let gl = 0; gl < 7; gl++) {
      const glx = sx + sway - capR * 0.6 + gl * capR * 0.2;
      ctx.beginPath(); ctx.moveTo(glx, sy - tH * 0.37); ctx.lineTo(glx, sy - tH * 0.32); ctx.stroke();
    }

    // Spots
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let sp = 0; sp < 5; sp++) {
      const spx = sx + sway + (hash(d.seed, sp + 610) % 14) - 7;
      const spy = sy - tH * 0.42 - (hash(d.seed + sp, 611) % 6);
      const spr = 1 + (hash(d.seed, sp + 612) % 2);
      ctx.beginPath(); ctx.arc(spx, spy, spr, 0, PI2); ctx.fill();
    }

    // Spore particles
    for (let sp = 0; sp < 4; sp++) {
      const spPhase = t * 0.5 + sp * 2.1 + d.seed * 0.01;
      const spY = sy - tH * 0.5 - (spPhase % 3) * 10;
      const spX = sx + Math.sin(spPhase * 2 + sp) * 7;
      const spAlpha = clamp(0.3 - (spPhase % 3) * 0.1, 0, 0.3);
      ctx.fillStyle = `rgba(200,140,255,${spAlpha})`;
      ctx.beginPath(); ctx.arc(spX, spY, 1.2, 0, PI2); ctx.fill();
    }

  // ==================== CRYSTAL SPIRE ====================
  } else if (d.kind === 'crystal_spire') {
    const h = d.height * 0.8;

    // Rainbow refraction
    for (let rf = 0; rf < 4; rf++) {
      const rfx = sx + 8 + Math.sin(t * 0.5 + d.seed + rf * 2) * 7;
      const rfy = sy + 2 + Math.cos(t * 0.5 + d.seed + rf * 1.5) * 4;
      const hue = ((d.seed + rf * 60 + t * 20) % 360);
      ctx.fillStyle = `hsla(${hue},70%,60%,${0.08 + Math.sin(t * 2 + rf) * 0.04})`;
      ctx.beginPath(); ctx.ellipse(rfx, rfy, 3.5, 1.8, t * 0.3, 0, PI2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, d.size * 0.5, d.size * 0.15, 0.3, 0, PI2); ctx.fill();

    // Small crystals at base
    for (let sc = 0; sc < 4; sc++) {
      const scx = sx + (hash(d.seed, sc + 700) % 12) - 6;
      const scH = 4 + (hash(d.seed + sc, 701) % 5);
      const scShimmer = Math.sin(t * 3 + sc * 2 + d.seed) * 0.1 + 0.25;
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
      const shimmer = Math.sin(t * 2.5 + c * 1.7 + d.seed) * 0.12 + 0.35;

      ctx.fillStyle = `hsla(${190 + (hash(d.seed, c) % 30)},60%,55%,${shimmer + 0.2})`;
      ctx.beginPath();
      ctx.moveTo(cx, sy);
      ctx.lineTo(cx - cW, sy - cH * 0.3);
      ctx.lineTo(cx - cW * 0.5, sy - cH);
      ctx.lineTo(cx + cW * 0.5, sy - cH * 0.9);
      ctx.lineTo(cx + cW, sy - cH * 0.25);
      ctx.closePath(); ctx.fill();

      ctx.fillStyle = `rgba(180,230,255,${shimmer})`;
      ctx.beginPath();
      ctx.moveTo(cx - cW * 0.5, sy - cH);
      ctx.lineTo(cx - cW * 0.3, sy - cH * 0.5);
      ctx.lineTo(cx + cW * 0.2, sy - cH * 0.7);
      ctx.closePath(); ctx.fill();

      ctx.fillStyle = `rgba(255,255,255,${shimmer * 0.8})`;
      ctx.beginPath(); ctx.arc(cx - cW * 0.3, sy - cH * 0.7, 1, 0, PI2); ctx.fill();
    }

    // Central glow
    const gg = ctx.createRadialGradient(sx, sy - h * 0.4, 2, sx, sy - h * 0.4, d.size * 1.5);
    gg.addColorStop(0, `rgba(100,200,255,${Math.sin(t * 1.5 + d.seed) * 0.08 + 0.15})`);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(sx - d.size * 1.5, sy - h, d.size * 3, h + d.size);

  // ==================== CRYSTAL TREE ====================
  } else if (d.kind === 'crystal_tree') {
    const tH = d.height * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, d.size * 0.6, d.size * 0.15, 0.2, 0, PI2); ctx.fill();

    // Geometric crystal trunk
    const trunkHue = 200 + (d.seed % 40);
    ctx.fillStyle = `hsla(${trunkHue},40%,35%,0.7)`;
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy); ctx.lineTo(sx - 2, sy - tH * 0.5); ctx.lineTo(sx + 2, sy - tH * 0.5); ctx.lineTo(sx + 3, sy);
    ctx.closePath(); ctx.fill();

    // Crystal branch growths
    for (let br = 0; br < 5; br++) {
      const brY = sy - tH * (0.2 + br * 0.07);
      const brDir = br % 2 === 0 ? 1 : -1;
      const brLen = 5 + (hash(d.seed, br + 750) % 6);
      const brHue = trunkHue + (hash(d.seed, br) % 40) - 20;
      const shimmer = Math.sin(t * 2 + br * 1.3 + d.seed) * 0.1 + 0.4;
      ctx.fillStyle = `hsla(${brHue},50%,55%,${shimmer})`;
      ctx.beginPath();
      ctx.moveTo(sx, brY);
      ctx.lineTo(sx + brDir * brLen, brY - brLen * 0.5);
      ctx.lineTo(sx + brDir * brLen * 0.7, brY + 1);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgba(200,230,255,${shimmer * 0.6})`;
      ctx.beginPath(); ctx.arc(sx + brDir * brLen * 0.7, brY - brLen * 0.3, 0.8, 0, PI2); ctx.fill();
    }

    // Top crystal cluster
    for (let tc = 0; tc < 3; tc++) {
      const tcx = sx + (tc - 1) * 3;
      const tcH = tH * (0.2 + (hash(d.seed, tc + 760) % 15) / 100);
      const tcHue = trunkHue + (hash(d.seed + tc, 761) % 30);
      const shimmer = Math.sin(t * 2 + tc * 2 + d.seed) * 0.15 + 0.4;
      ctx.fillStyle = `hsla(${tcHue},55%,60%,${shimmer})`;
      ctx.beginPath();
      ctx.moveTo(tcx - 2, sy - tH * 0.5);
      ctx.lineTo(tcx, sy - tH * 0.5 - tcH);
      ctx.lineTo(tcx + 2, sy - tH * 0.5);
      ctx.closePath(); ctx.fill();
    }

    // Inner glow
    const ig = ctx.createRadialGradient(sx, sy - tH * 0.4, 1, sx, sy - tH * 0.4, d.size);
    ig.addColorStop(0, `hsla(${trunkHue},60%,70%,${Math.sin(t + d.seed) * 0.06 + 0.1})`);
    ig.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ig;
    ctx.fillRect(sx - d.size, sy - tH, d.size * 2, tH + 5);

  // ==================== CORAL ====================
  } else if (d.kind === 'coral') {
    const coralTypes = ['branch', 'brain', 'fan'];
    const cType = coralTypes[d.variant % 3];
    const coralColors = ['#cc6060', '#e08050', '#cc80a0', '#d0a060', '#cc5080'];
    const cCol = coralColors[d.seed % coralColors.length];

    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, d.size * 0.5, d.size * 0.15, 0, 0, PI2); ctx.fill();

    if (cType === 'branch') {
      const branches = 5 + (d.seed % 3);
      ctx.lineCap = 'round';
      for (let i = 0; i < branches; i++) {
        const angle = -Math.PI / 2 + (i - branches / 2) * 0.35;
        const len = d.height * 0.35 + (hash(d.seed, i + 800) % 10);
        const sw2 = Math.sin(t * 1.2 + i + d.seed) * 2;
        const tipX = sx + Math.cos(angle) * len + sw2;
        const tipY = sy + Math.sin(angle) * len;
        ctx.strokeStyle = cCol;
        ctx.lineWidth = 3 - i * 0.25;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + Math.cos(angle) * len * 0.5 + sw2 * 0.5, sy + Math.sin(angle) * len * 0.5, tipX, tipY);
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(angle) * len * 0.5 + sw2 * 0.5, sy + Math.sin(angle) * len * 0.5);
          ctx.lineTo(tipX + 4 * (i % 2 ? 1 : -1), tipY - 3);
          ctx.stroke();
        }
        ctx.fillStyle = `rgba(255,200,200,0.4)`;
        ctx.beginPath(); ctx.arc(tipX, tipY, 1.5, 0, PI2); ctx.fill();
      }
    } else if (cType === 'brain') {
      const bcr = d.size * 0.5;
      const bcg = ctx.createRadialGradient(sx - 2, sy - bcr * 0.3, 1, sx, sy, bcr);
      bcg.addColorStop(0, cCol);
      bcg.addColorStop(1, `rgb(${clamp(parseInt(cCol.slice(1, 3), 16) - 40, 0, 255)},${clamp(parseInt(cCol.slice(3, 5), 16) - 30, 0, 255)},${clamp(parseInt(cCol.slice(5, 7), 16) - 30, 0, 255)})`);
      ctx.fillStyle = bcg;
      ctx.beginPath(); ctx.ellipse(sx, sy - bcr * 0.3, bcr, bcr * 0.7, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.15)';
      ctx.lineWidth = 0.5;
      for (let gr = 0; gr < 5; gr++) {
        const gry = sy - bcr * 0.5 + gr * bcr * 0.2;
        ctx.beginPath();
        ctx.moveTo(sx - bcr * 0.5, gry);
        ctx.quadraticCurveTo(sx + Math.sin(gr * 1.5 + d.seed) * 3, gry + 2, sx + bcr * 0.5, gry - 1);
        ctx.stroke();
      }
    } else {
      const fanH = d.height * 0.4;
      const fanW = d.size * 0.6;
      const fanSway = Math.sin(t * 1.0 + d.seed) * 2;
      ctx.fillStyle = cCol;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx - fanW + fanSway, sy - fanH * 0.5, sx - fanW * 0.8 + fanSway, sy - fanH);
      ctx.quadraticCurveTo(sx + fanSway, sy - fanH * 1.2, sx + fanW * 0.8 + fanSway, sy - fanH);
      ctx.quadraticCurveTo(sx + fanW + fanSway, sy - fanH * 0.5, sx, sy);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.1)';
      ctx.lineWidth = 0.3;
      for (let fr = 0; fr < 6; fr++) {
        const fra = -Math.PI * 0.3 + fr * Math.PI * 0.6 / 5;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(fra) * fanW * 0.8 + fanSway, sy + Math.sin(fra) * fanH * 0.8 - fanH * 0.3);
        ctx.stroke();
      }
    }

    // Bubble stream
    for (let bu = 0; bu < 3; bu++) {
      const buPhase = t * 0.8 + bu * 1.5 + d.seed * 0.01;
      const buY = sy - (buPhase % 4) * 6 - 5;
      const buX = sx + Math.sin(buPhase * 3 + bu) * 2;
      const buAlpha = clamp(0.3 - (buPhase % 4) * 0.08, 0, 0.3);
      ctx.strokeStyle = `rgba(150,220,255,${buAlpha})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(buX, buY, 1.5, 0, PI2); ctx.stroke();
    }

  // ==================== SEAWEED ====================
  } else if (d.kind === 'seaweed') {
    const strands = 3 + (d.seed % 3);
    for (let s = 0; s < strands; s++) {
      const bx = sx + (s - strands / 2) * 4;
      const sH = d.height * (0.4 + (hash(d.seed, s + 850) % 20) / 100);
      const sSway = Math.sin(t * 0.8 + s * 0.6 + d.seed) * 4;
      const col = d.seed % 2 === 0 ? [30, 80, 40] : [40, 70, 50];
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.6)`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, sy);
      ctx.bezierCurveTo(bx + sSway * 0.3, sy - sH * 0.3, bx + sSway * 0.7, sy - sH * 0.6, bx + sSway, sy - sH);
      ctx.stroke();
      // Leaf blades
      for (let l = 0; l < 4; l++) {
        const lT = (l + 1) / 5;
        const lx = bx + sSway * lT;
        const ly = sy - sH * lT;
        const lDir = l % 2 === 0 ? 1 : -1;
        ctx.fillStyle = `rgba(${col[0] + 10},${col[1] + 15},${col[2] + 5},0.4)`;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(lx + lDir * 4, ly - 2, lx + lDir * 6, ly + 1);
        ctx.quadraticCurveTo(lx + lDir * 3, ly + 1, lx, ly);
        ctx.fill();
      }
    }

  // ==================== FISH SCHOOL ====================
  } else if (d.kind === 'fish_school') {
    const fishCount = 5 + (d.seed % 4);
    const schoolX = sx + Math.sin(t * 0.5 + d.seed) * 20;
    const schoolY = sy + Math.cos(t * 0.4 + d.seed) * 10;
    const fishCol = d.seed % 3 === 0 ? '#ddaa44' : d.seed % 3 === 1 ? '#88aadd' : '#dd8888';
    for (let f = 0; f < fishCount; f++) {
      const fx = schoolX + (hash(d.seed, f + 860) % 16) - 8;
      const fy = schoolY + (hash(d.seed + f, 861) % 10) - 5;
      const fDir = Math.sin(t * 0.5 + d.seed) > 0 ? 1 : -1;
      const tailWag = Math.sin(t * 6 + f * 1.3) * 0.4;
      // Body
      ctx.fillStyle = fishCol;
      ctx.beginPath(); ctx.ellipse(fx, fy, 3, 1.5, 0, 0, PI2); ctx.fill();
      // Tail
      ctx.beginPath();
      ctx.moveTo(fx - fDir * 3, fy);
      ctx.lineTo(fx - fDir * 5, fy - 2 + tailWag);
      ctx.lineTo(fx - fDir * 5, fy + 2 + tailWag);
      ctx.closePath(); ctx.fill();
      // Eye
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(fx + fDir * 1.5, fy - 0.5, 0.4, 0, PI2); ctx.fill();
    }

  // ==================== DEAD TREE ====================
  } else if (d.kind === 'dead_tree') {
    const tH = d.height * 0.9;

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, d.size * 0.5, d.size * 0.15, 0.2, 0, PI2); ctx.fill();

    // Dead leaves at base
    for (let dl = 0; dl < 5; dl++) {
      const dlx = sx + (hash(d.seed, dl + 900) % 16) - 8;
      const dly = sy + (hash(d.seed + dl, 901) % 4) - 1;
      ctx.fillStyle = `rgba(60,45,35,${0.2 + (hash(d.seed, dl) % 10) / 50})`;
      ctx.beginPath(); ctx.ellipse(dlx, dly, 2, 1, hash(d.seed, dl) * 0.01, 0, PI2); ctx.fill();
    }

    // Gnarled trunk
    ctx.strokeStyle = '#3a3040';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(sx - 1 + sway * 0.1, sy - tH * 0.15, sx + sway * 0.2, sy - tH * 0.3, sx + sway * 0.3, sy - tH * 0.5);
    ctx.stroke();

    // Peeling bark
    ctx.strokeStyle = 'rgba(70,55,50,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx + 2, sy - tH * 0.1); ctx.lineTo(sx + 3, sy - tH * 0.22); ctx.stroke();

    // Bare branches
    ctx.strokeStyle = '#3a3040';
    ctx.lineWidth = 2;
    const branchAngles = [-0.8, -0.3, 0.4, 0.9, -0.6];
    for (let br = 0; br < branchAngles.length; br++) {
      const brY = sy - tH * (0.25 + br * 0.055);
      const brLen = 7 + (hash(d.seed, br + 910) % 7);
      const brAng = branchAngles[br];
      const brSw = Math.sin(t * 0.8 + br + d.seed) * 1.2;
      ctx.beginPath();
      ctx.moveTo(sx + sway * 0.2, brY);
      ctx.lineTo(sx + sway * 0.4 + Math.cos(brAng) * brLen + brSw, brY + Math.sin(brAng) * brLen - 3);
      ctx.stroke();
      // Sub-branch
      if (br % 2 === 0) {
        ctx.lineWidth = 1;
        const subLen = brLen * 0.5;
        ctx.beginPath();
        ctx.moveTo(sx + sway * 0.4 + Math.cos(brAng) * brLen * 0.6 + brSw * 0.6, brY + Math.sin(brAng) * brLen * 0.6 - 2);
        ctx.lineTo(sx + sway * 0.4 + Math.cos(brAng + 0.3) * (brLen + subLen) + brSw, brY + Math.sin(brAng + 0.3) * (brLen + subLen) - 4);
        ctx.stroke();
        ctx.lineWidth = 2;
      }
    }

    // Spiderweb
    if (d.variant === 0) {
      ctx.strokeStyle = 'rgba(200,200,200,0.1)';
      ctx.lineWidth = 0.3;
      const web1x = sx + sway * 0.4 + Math.cos(branchAngles[0]) * 6;
      const web1y = sy - tH * 0.25 + Math.sin(branchAngles[0]) * 6 - 3;
      const web2x = sx + sway * 0.4 + Math.cos(branchAngles[1]) * 6;
      const web2y = sy - tH * 0.305 + Math.sin(branchAngles[1]) * 6 - 3;
      ctx.beginPath(); ctx.moveTo(web1x, web1y);
      ctx.quadraticCurveTo((web1x + web2x) / 2, (web1y + web2y) / 2 + 4, web2x, web2y);
      ctx.stroke();
      // Web radials
      const midX = (web1x + web2x) / 2, midY = (web1y + web2y) / 2 + 2;
      for (let wr = 0; wr < 4; wr++) {
        const wra = wr * Math.PI / 3;
        ctx.beginPath(); ctx.moveTo(midX, midY);
        ctx.lineTo(midX + Math.cos(wra) * 4, midY + Math.sin(wra) * 3);
        ctx.stroke();
      }
    }

    // Fungal shelf growths
    if (d.variant === 1) {
      for (let fg = 0; fg < 3; fg++) {
        const fgy = sy - tH * (0.1 + fg * 0.1);
        ctx.fillStyle = '#7a6a5a';
        ctx.beginPath(); ctx.ellipse(sx + 2.5, fgy, 3, 1.5, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = 'rgba(100,80,60,0.3)';
        ctx.beginPath(); ctx.ellipse(sx + 2.5, fgy - 0.5, 2, 0.8, 0, Math.PI, 0); ctx.fill();
      }
    }

    // Raven perched
    if (d.seed % 7 === 0 || d.variant === 3) {
      const rvx = sx + sway * 0.4 + 5;
      const rvy = sy - tH * 0.42;
      ctx.fillStyle = '#1a1a2a';
      ctx.beginPath(); ctx.ellipse(rvx, rvy, 3.5, 2.2, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(rvx + 2.5, rvy - 1.5, 1.5, 0, PI2); ctx.fill();
      ctx.fillStyle = '#4a3a20';
      ctx.beginPath(); ctx.moveTo(rvx + 3.8, rvy - 1.5); ctx.lineTo(rvx + 5.5, rvy - 1); ctx.lineTo(rvx + 3.8, rvy - 0.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#444';
      ctx.beginPath(); ctx.arc(rvx + 2.8, rvy - 1.8, 0.4, 0, PI2); ctx.fill();
    }

  // ==================== FLOWER CLUSTER ====================
  } else if (d.kind === 'flower_cluster') {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, d.size * 0.5, d.size * 0.15, 0, 0, PI2); ctx.fill();

    const flowerCount = 10 + (d.seed % 8);
    const colorSets = [
      ['#dd6688', '#ee88aa', '#cc5577'],
      ['#ddaa44', '#eecc66', '#cc8822'],
      ['#8888dd', '#aaaaee', '#6666bb'],
      ['#dd8844', '#eeaa66', '#cc6622'],
    ];
    const colors = colorSets[d.variant % colorSets.length];

    for (let f = 0; f < flowerCount; f++) {
      const fx = sx + (hash(d.seed, f + 1000) % 20) - 10;
      const fy = sy - (hash(d.seed + f, 1001) % 9) - 1;
      const stemH = 4 + (hash(d.seed, f + 1002) % 6);
      const fSway = Math.sin(t * 1.5 + f * 0.7 + d.seed * 0.01) * 1.5;

      ctx.strokeStyle = `rgba(40,80,30,0.5)`;
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + fSway * 0.5, fy - stemH * 0.5, fx + fSway, fy - stemH);
      ctx.stroke();

      if (f % 3 === 0) {
        ctx.fillStyle = 'rgba(50,90,35,0.5)';
        ctx.beginPath(); ctx.ellipse(fx + fSway * 0.3 + 2, fy - stemH * 0.4, 2, 1, 0.5, 0, PI2); ctx.fill();
      }

      const petalCount = 4 + (hash(d.seed + f, 1003) % 3);
      const fCol = colors[f % colors.length];
      const topX = fx + fSway, topY = fy - stemH;
      for (let p = 0; p < petalCount; p++) {
        const pa = (p / petalCount) * PI2 + d.seed * 0.01;
        const pr = 1.5 + (hash(d.seed + f, p + 1004) % 2) * 0.5;
        ctx.fillStyle = fCol;
        ctx.beginPath(); ctx.ellipse(topX + Math.cos(pa) * pr, topY + Math.sin(pa) * pr * 0.7, 1.3, 0.7, pa, 0, PI2); ctx.fill();
      }
      ctx.fillStyle = '#ffee77';
      ctx.beginPath(); ctx.arc(topX, topY, 0.8, 0, PI2); ctx.fill();
    }

    // Butterfly
    if (Math.sin(t * 0.5 + d.seed) > 0.6) {
      const bfx = sx + Math.sin(t * 2.5 + d.seed) * 10;
      const bfy = sy - 8 + Math.cos(t * 2 + d.seed) * 4;
      const wingF = Math.abs(Math.sin(t * 7 + d.seed)) * 1.5;
      ctx.fillStyle = colors[0];
      ctx.beginPath(); ctx.ellipse(bfx - 1.5, bfy, 2, wingF, -0.3, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bfx + 1.5, bfy, 2, wingF, 0.3, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(bfx, bfy, 0.4, 0, PI2); ctx.fill();
    }

  // ==================== FERN CLUSTER ====================
  } else if (d.kind === 'fern_cluster') {
    const fernCount = 3 + (d.seed % 3);
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, d.size * 0.4, d.size * 0.12, 0, 0, PI2); ctx.fill();

    for (let f = 0; f < fernCount; f++) {
      const fAngle = (f / fernCount) * Math.PI - Math.PI / 2 + (hash(d.seed, f + 1050) % 10 - 5) * 0.1;
      const fLen = d.height * 0.4 + (hash(d.seed, f + 1051) % 8);
      const fSway = Math.sin(t * 1.0 + f * 0.8 + d.seed) * 2;
      const isCurled = hash(d.seed, f + 1052) % 5 === 0;

      // Main frond spine
      ctx.strokeStyle = 'rgba(40,80,30,0.5)';
      ctx.lineWidth = 0.8;
      const tipX = sx + Math.cos(fAngle) * fLen + fSway;
      const tipY = sy + Math.sin(fAngle) * fLen;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      if (isCurled) {
        // Fiddlehead curl
        ctx.bezierCurveTo(sx + Math.cos(fAngle) * fLen * 0.3 + fSway * 0.3, sy + Math.sin(fAngle) * fLen * 0.3,
                           tipX + 3, tipY + 3, tipX + 2, tipY + 5);
      } else {
        ctx.quadraticCurveTo(sx + Math.cos(fAngle) * fLen * 0.5 + fSway * 0.5, sy + Math.sin(fAngle) * fLen * 0.5, tipX, tipY);
      }
      ctx.stroke();

      // Pinnae (leaflets) along the frond
      if (!isCurled) {
        const pinnaeCount = 6;
        for (let p = 0; p < pinnaeCount; p++) {
          const pT = (p + 1) / (pinnaeCount + 1);
          const px = sx + (tipX - sx) * pT;
          const py = sy + (tipY - sy) * pT;
          const pDir = p % 2 === 0 ? 1 : -1;
          const perpAngle = fAngle + pDir * Math.PI / 2;
          const pLen = 3 + (hash(d.seed + f, p + 1055) % 2);
          ctx.fillStyle = `rgba(${45 + p * 3},${80 + p * 5},${30 + p * 2},0.45)`;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.quadraticCurveTo(px + Math.cos(perpAngle) * pLen * 0.5, py + Math.sin(perpAngle) * pLen * 0.5 - 1,
                                px + Math.cos(perpAngle) * pLen, py + Math.sin(perpAngle) * pLen);
          ctx.quadraticCurveTo(px + Math.cos(perpAngle) * pLen * 0.5, py + Math.sin(perpAngle) * pLen * 0.5 + 1, px, py);
          ctx.fill();
        }
      }
    }

  // ==================== CATTAILS ====================
  } else if (d.kind === 'cattails') {
    const stalks = 3 + (d.seed % 3);
    for (let s = 0; s < stalks; s++) {
      const bx = sx + (s - stalks / 2) * 4;
      const sH = d.height * (0.5 + (hash(d.seed, s + 1100) % 20) / 100);
      const sSway = Math.sin(t * 0.7 + s * 0.5 + d.seed) * 2;

      // Thin stalk
      ctx.strokeStyle = '#5a7a3a';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(bx, sy);
      ctx.quadraticCurveTo(bx + sSway * 0.5, sy - sH * 0.5, bx + sSway, sy - sH);
      ctx.stroke();

      // Fuzzy brown head
      const headY = sy - sH + sSway * 0.1;
      const headX = bx + sSway;
      ctx.fillStyle = '#6a4a2a';
      ctx.beginPath(); ctx.ellipse(headX, headY, 2, 5, 0, 0, PI2); ctx.fill();
      // Fuzzy texture
      ctx.fillStyle = 'rgba(90,65,40,0.4)';
      for (let fz = 0; fz < 4; fz++) {
        const fzx = headX + (hash(d.seed + s, fz + 1110) % 3) - 1;
        const fzy = headY + (hash(d.seed, fz + s + 1111) % 6) - 3;
        ctx.beginPath(); ctx.arc(fzx, fzy, 0.6, 0, PI2); ctx.fill();
      }

      // Long leaves at base
      for (let l = 0; l < 2; l++) {
        const lDir = l === 0 ? -1 : 1;
        const lSway = Math.sin(t * 0.9 + s + l * 2 + d.seed) * 3;
        ctx.strokeStyle = 'rgba(60,90,35,0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(bx, sy - 2);
        ctx.quadraticCurveTo(bx + lDir * 6 + lSway, sy - sH * 0.3, bx + lDir * 8 + lSway, sy - sH * 0.6);
        ctx.stroke();
      }
    }

  // ==================== LILY CLUSTER ====================
  } else if (d.kind === 'lily_cluster') {
    const pads = 3 + (d.seed % 3);
    for (let p = 0; p < pads; p++) {
      const px = sx + (hash(d.seed, p + 1150) % 16) - 8;
      const py = sy + (hash(d.seed + p, 1151) % 8) - 4;
      const pr = 4 + (hash(d.seed, p + 1152) % 3);

      // Lily pad
      ctx.fillStyle = `rgba(30,80,35,0.5)`;
      ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.5, 0, 0.1, PI2 - 0.1); ctx.fill();
      // Pad veins
      ctx.strokeStyle = 'rgba(20,60,25,0.3)';
      ctx.lineWidth = 0.3;
      for (let v = 0; v < 4; v++) {
        const va = (v / 4) * PI2;
        ctx.beginPath(); ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(va) * pr * 0.8, py + Math.sin(va) * pr * 0.3);
        ctx.stroke();
      }

      // Flower on first pad
      if (p === 0) {
        const flCol = d.seed % 2 === 0 ? '#ee88bb' : '#eeee88';
        for (let pt = 0; pt < 6; pt++) {
          const pa = (pt / 6) * PI2;
          ctx.fillStyle = flCol;
          ctx.beginPath(); ctx.ellipse(px + Math.cos(pa) * 2, py - 2 + Math.sin(pa) * 1, 1.5, 0.8, pa, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#ffdd44';
        ctx.beginPath(); ctx.arc(px, py - 2, 1, 0, PI2); ctx.fill();
      }
    }

    // Frog sitting on a pad
    if (d.variant === 0) {
      const frogX = sx + (hash(d.seed, 1160) % 8) - 4;
      const frogY = sy + (hash(d.seed, 1161) % 4) - 3;
      ctx.fillStyle = '#4a8a3a';
      ctx.beginPath(); ctx.ellipse(frogX, frogY, 3, 2, 0, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(frogX + 1.5, frogY - 1.5, 1.2, 0, PI2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(frogX + 2, frogY - 1.8, 0.4, 0, PI2); ctx.fill();
      // Throat bob
      const bob = Math.sin(t * 3 + d.seed) * 0.3;
      ctx.fillStyle = 'rgba(100,180,80,0.4)';
      ctx.beginPath(); ctx.ellipse(frogX + 1, frogY + 0.5, 1 + bob, 0.8 + bob, 0, 0, PI2); ctx.fill();
    }

  // ==================== MUSHROOM PATCH ====================
  } else if (d.kind === 'mushroom_patch') {
    const count = 5 + (d.seed % 4);
    const cols = ['#cc6644', '#dd8866', '#aa5533', '#886644', '#cc8855'];
    for (let m = 0; m < count; m++) {
      const mx = sx + (hash(d.seed, m + 1200) % 16) - 8;
      const my = sy - (hash(d.seed + m, 1201) % 4);
      const mH = 3 + (hash(d.seed, m + 1202) % 4);
      const mR = 2 + (hash(d.seed + m, 1203) % 2);
      const col = cols[m % cols.length];

      // Stalk
      ctx.fillStyle = '#c0b0a0';
      ctx.fillRect(mx - 0.5, my - mH, 1, mH);
      // Cap with 3D shading
      const cg = ctx.createRadialGradient(mx - 1, my - mH - 1, 0.5, mx, my - mH, mR);
      cg.addColorStop(0, col);
      cg.addColorStop(1, `rgb(${clamp(parseInt(col.slice(1, 3), 16) - 40, 0, 255)},${clamp(parseInt(col.slice(3, 5), 16) - 30, 0, 255)},${clamp(parseInt(col.slice(5, 7), 16) - 30, 0, 255)})`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(mx, my - mH, mR, mR * 0.5, 0, Math.PI, 0); ctx.fill();
      // Spot
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(mx - 0.5, my - mH - mR * 0.2, 0.6, 0, PI2); ctx.fill();

      // Glow for mushroom theme
      if (th === 'mushroom') {
        const gAlpha = Math.sin(t * 2 + m * 1.5 + d.seed) * 0.05 + 0.08;
        ctx.fillStyle = `rgba(180,120,220,${gAlpha})`;
        ctx.beginPath(); ctx.arc(mx, my - mH, mR + 2, 0, PI2); ctx.fill();
      }
    }

  // ==================== SUNFLOWER ====================
  } else if (d.kind === 'sunflower') {
    const sH = d.height * 0.7;
    const fSway = Math.sin(t * 0.6 + d.seed) * 2;

    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 3, 1.5, 0, 0, PI2); ctx.fill();

    // Thick stem
    ctx.strokeStyle = '#4a7a2a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + fSway * 0.5, sy - sH * 0.5, sx + fSway, sy - sH);
    ctx.stroke();

    // Leaves along stem
    for (let l = 0; l < 3; l++) {
      const ly = sy - sH * (0.2 + l * 0.2);
      const lDir = l % 2 === 0 ? 1 : -1;
      const lSway = fSway * (0.2 + l * 0.2);
      ctx.fillStyle = 'rgba(50,90,30,0.5)';
      ctx.beginPath();
      ctx.moveTo(sx + lSway, ly);
      ctx.quadraticCurveTo(sx + lSway + lDir * 5, ly - 2, sx + lSway + lDir * 8, ly + 1);
      ctx.quadraticCurveTo(sx + lSway + lDir * 4, ly + 2, sx + lSway, ly);
      ctx.fill();
    }

    // Flower head (tracks "sun" direction slightly)
    const headX = sx + fSway;
    const headY = sy - sH;
    // Petals
    const petalCount = 12;
    for (let p = 0; p < petalCount; p++) {
      const pa = (p / petalCount) * PI2;
      const pSway = Math.sin(t * 0.5 + p * 0.3 + d.seed) * 0.5;
      ctx.fillStyle = p % 3 === 0 ? '#ddaa22' : '#eecc44';
      ctx.beginPath();
      ctx.ellipse(headX + Math.cos(pa + pSway) * 5, headY + Math.sin(pa + pSway) * 3, 3, 1.2, pa + pSway, 0, PI2);
      ctx.fill();
    }
    // Center with seeds
    const cg = ctx.createRadialGradient(headX - 1, headY - 1, 0.5, headX, headY, 3.5);
    cg.addColorStop(0, '#6a4a1a');
    cg.addColorStop(0.7, '#4a3010');
    cg.addColorStop(1, '#2a1a05');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(headX, headY, 3.5, 0, PI2); ctx.fill();
    // Seed pattern
    ctx.fillStyle = 'rgba(80,60,20,0.3)';
    for (let sd = 0; sd < 6; sd++) {
      const sda = (sd / 6) * PI2 + 0.3;
      ctx.beginPath(); ctx.arc(headX + Math.cos(sda) * 1.5, headY + Math.sin(sda) * 1.5, 0.5, 0, PI2); ctx.fill();
    }

  // ==================== LAVENDER FIELD ====================
  } else if (d.kind === 'lavender_field') {
    const stalks = 8 + (d.seed % 5);
    for (let s = 0; s < stalks; s++) {
      const bx = sx + (hash(d.seed, s + 1300) % 18) - 9;
      const sH = 8 + (hash(d.seed + s, 1301) % 6);
      const sSway = Math.sin(t * 1.2 + s * 0.4 + d.seed) * 1.5;

      // Thin stem
      ctx.strokeStyle = 'rgba(60,80,40,0.5)';
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(bx, sy);
      ctx.lineTo(bx + sSway, sy - sH);
      ctx.stroke();

      // Purple flower spike at top
      for (let f = 0; f < 4; f++) {
        const fy = sy - sH + f * 1.5;
        const fx = bx + sSway;
        ctx.fillStyle = `rgba(${120 + (hash(d.seed + s, f) % 40)},${60 + (hash(d.seed, f + s) % 30)},${160 + (hash(d.seed + f, s) % 40)},0.6)`;
        ctx.beginPath(); ctx.ellipse(fx, fy, 1.5, 1, 0, 0, PI2); ctx.fill();
      }
    }

  // ==================== FALLEN LOG ====================
  } else if (d.kind === 'fallen_log') {
    const logLen = d.size * 1.5;
    const logR = 3 + (d.seed % 2);
    const logAngle = (d.seed % 100) * 0.03;

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + logR + 1, logLen * 0.55, logR * 0.4, logAngle, 0, PI2); ctx.fill();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(logAngle);

    const lbg = ctx.createLinearGradient(0, -logR, 0, logR);
    lbg.addColorStop(0, '#5a4030');
    lbg.addColorStop(0.5, '#4a3020');
    lbg.addColorStop(1, '#3a2010');
    ctx.fillStyle = lbg;
    ctx.beginPath(); ctx.ellipse(0, 0, logLen * 0.5, logR, 0, 0, PI2); ctx.fill();

    ctx.strokeStyle = 'rgba(30,15,5,0.25)';
    ctx.lineWidth = 0.4;
    for (let bt = 0; bt < 6; bt++) {
      const btx = -logLen * 0.4 + bt * logLen * 0.16;
      ctx.beginPath(); ctx.moveTo(btx, -logR + 1); ctx.lineTo(btx + (hash(d.seed, bt) % 3) - 1, logR - 1); ctx.stroke();
    }

    // Cut end with rings
    ctx.fillStyle = '#6a5540';
    ctx.beginPath(); ctx.ellipse(logLen * 0.5, 0, logR * 0.4, logR, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(80,60,40,0.3)';
    ctx.lineWidth = 0.3;
    for (let ring = 1; ring <= 3; ring++) {
      ctx.beginPath(); ctx.ellipse(logLen * 0.5, 0, logR * 0.12 * ring, logR * 0.3 * ring, 0, 0, PI2); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(40,80,30,0.3)';
    ctx.beginPath(); ctx.ellipse(-logLen * 0.1, -logR + 1, logLen * 0.3, 2, 0, 0, PI2); ctx.fill();

    for (let sm = 0; sm < 2; sm++) {
      const smx = -logLen * 0.2 + sm * logLen * 0.3;
      ctx.fillStyle = '#8a6a4a';
      ctx.beginPath(); ctx.ellipse(smx, logR - 1, 3, 1.5, 0, Math.PI, 0); ctx.fill();
    }

    // Small plants emerging from cracks
    for (let pl = 0; pl < 2; pl++) {
      const plx = -logLen * 0.15 + pl * logLen * 0.25;
      const plSway = Math.sin(t * 1.5 + d.seed + pl) * 1;
      ctx.strokeStyle = 'rgba(50,90,35,0.5)';
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(plx, -logR); ctx.lineTo(plx + plSway, -logR - 5); ctx.stroke();
      ctx.fillStyle = 'rgba(55,100,40,0.5)';
      ctx.beginPath(); ctx.ellipse(plx + plSway, -logR - 5, 2, 1, 0, 0, PI2); ctx.fill();
    }

    ctx.restore();

  // ==================== TREE STUMP ====================
  } else if (d.kind === 'tree_stump') {
    const stR = 4 + (d.seed % 3);
    const stH = 5 + (d.seed % 4);

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, stR + 2, stR * 0.3, 0, 0, PI2); ctx.fill();

    const stg = ctx.createLinearGradient(sx - stR, sy, sx + stR, sy);
    stg.addColorStop(0, '#3a2515');
    stg.addColorStop(0.5, '#5a4025');
    stg.addColorStop(1, '#2a1a0a');
    ctx.fillStyle = stg;
    ctx.fillRect(sx - stR, sy - stH, stR * 2, stH);

    ctx.fillStyle = '#6a5a40';
    ctx.beginPath(); ctx.ellipse(sx, sy - stH, stR, stR * 0.4, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(80,60,35,0.4)';
    ctx.lineWidth = 0.3;
    for (let ring = 1; ring <= 4; ring++) {
      ctx.beginPath(); ctx.ellipse(sx, sy - stH, stR * 0.2 * ring, stR * 0.08 * ring, 0, 0, PI2); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(40,80,30,0.3)';
    ctx.beginPath(); ctx.ellipse(sx + 2, sy - stH - 1, stR * 0.4, 2, 0.3, 0, PI2); ctx.fill();

    if (d.variant === 0) {
      ctx.fillStyle = '#aa7a5a';
      ctx.fillRect(sx - 0.5, sy - stH - 3, 1, 2);
      ctx.fillStyle = '#cc8866';
      ctx.beginPath(); ctx.ellipse(sx, sy - stH - 3, 2, 1, 0, Math.PI, 0); ctx.fill();
    }

  // ==================== CAMPFIRE ====================
  } else if (d.kind === 'campfire') {
    const glowPulse = 0.1 + Math.sin(t * 3 + d.seed) * 0.03;
    const fireGlow = ctx.createRadialGradient(sx, sy - 3, 2, sx, sy - 3, 28);
    fireGlow.addColorStop(0, `rgba(255,120,30,${glowPulse})`);
    fireGlow.addColorStop(0.4, `rgba(255,80,10,${glowPulse * 0.4})`);
    fireGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fireGlow;
    ctx.fillRect(sx - 28, sy - 31, 56, 56);

    // Stone ring
    for (let sr = 0; sr < 8; sr++) {
      const sra = (sr / 8) * PI2;
      const srx = sx + Math.cos(sra) * 7;
      const sry = sy + Math.sin(sra) * 3.5;
      ctx.fillStyle = '#5a5a4a';
      ctx.beginPath(); ctx.ellipse(srx, sry, 2, 1.5, sra, 0, PI2); ctx.fill();
    }

    // Log arrangement (3 logs in triangle)
    ctx.fillStyle = '#4a3018';
    for (let lg = 0; lg < 3; lg++) {
      const la = lg * PI2 / 3 + 0.3;
      ctx.save();
      ctx.translate(sx + Math.cos(la) * 4, sy + Math.sin(la) * 2);
      ctx.rotate(la);
      ctx.fillRect(-6, -1.5, 12, 3);
      // Charring on inner end
      ctx.fillStyle = '#1a0a00';
      ctx.fillRect(-6, -1.5, 3, 3);
      ctx.fillStyle = '#4a3018';
      ctx.restore();
    }

    // Flame layers (8 layers, animated)
    for (let fl = 0; fl < 8; fl++) {
      const flH = 9 + fl * 2;
      const flW = 4.5 - fl * 0.4;
      const flY = sy - 2 - fl * 1.3;
      const flSway = Math.sin(t * (5 + fl) + fl * 1.3 + d.seed) * (2 + fl * 0.5);
      const flAlpha = 0.65 - fl * 0.07;
      const r = 255;
      const g = clamp(210 - fl * 28, 0, 255);
      const b = clamp(50 - fl * 12, 0, 255);
      ctx.fillStyle = `rgba(${r},${g},${b},${flAlpha})`;
      ctx.beginPath();
      ctx.moveTo(sx - flW + flSway * 0.3, sy - 1);
      ctx.quadraticCurveTo(sx - flW * 0.5 + flSway * 0.6, flY - flH * 0.5, sx + flSway, flY - flH);
      ctx.quadraticCurveTo(sx + flW * 0.5 + flSway * 0.6, flY - flH * 0.5, sx + flW + flSway * 0.3, sy - 1);
      ctx.fill();
    }

    // Core white-hot center
    ctx.fillStyle = 'rgba(255,255,200,0.6)';
    ctx.beginPath(); ctx.ellipse(sx, sy - 4, 2.5, 3.5, 0, 0, PI2); ctx.fill();

    // Spark particles
    for (let sp = 0; sp < 5; sp++) {
      const spPhase = t * 2 + sp * 1.5 + d.seed * 0.01;
      const spY = sy - 5 - (spPhase % 3) * 10;
      const spX = sx + Math.sin(spPhase * 3 + sp * 2) * 6;
      const spAlpha = clamp(0.7 - (spPhase % 3) * 0.23, 0, 0.7);
      ctx.fillStyle = `rgba(255,${150 + (sp * 20)},80,${spAlpha})`;
      ctx.beginPath(); ctx.arc(spX, spY, 0.8, 0, PI2); ctx.fill();
    }

    // Smoke rising
    for (let sm = 0; sm < 4; sm++) {
      const smPhase = t * 0.4 + sm * 2 + d.seed * 0.01;
      const smY = sy - 22 - (smPhase % 5) * 10;
      const smX = sx + Math.sin(smPhase * 1.5 + sm) * 8;
      const smAlpha = clamp(0.1 - (smPhase % 5) * 0.02, 0, 0.1);
      const smR = 3 + (smPhase % 5) * 2.5;
      ctx.fillStyle = `rgba(100,100,100,${smAlpha})`;
      ctx.beginPath(); ctx.arc(smX, smY, smR, 0, PI2); ctx.fill();
    }

  // ==================== LANTERN POST ====================
  } else if (d.kind === 'lantern_post') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 2, 5, 2, 0.3, 0, PI2); ctx.fill();

    const lightPulse = 0.08 + Math.sin(t * 4 + d.seed) * 0.02;
    const lGlow = ctx.createRadialGradient(sx, sy - 18, 2, sx, sy - 18, 24);
    lGlow.addColorStop(0, `rgba(255,200,100,${lightPulse})`);
    lGlow.addColorStop(0.6, `rgba(255,160,60,${lightPulse * 0.3})`);
    lGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lGlow;
    ctx.fillRect(sx - 24, sy - 42, 48, 48);

    // Iron post with detail
    const postGrad = ctx.createLinearGradient(sx - 1.5, sy, sx + 1.5, sy);
    postGrad.addColorStop(0, '#3a3a3a');
    postGrad.addColorStop(0.5, '#5a5a5a');
    postGrad.addColorStop(1, '#2a2a2a');
    ctx.fillStyle = postGrad;
    ctx.fillRect(sx - 1.5, sy - 20, 3, 20);

    // Decorative base
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(sx - 3, sy - 2, 6, 2);

    // Hanging arm with chain
    ctx.strokeStyle = '#5a5a5a';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(sx, sy - 19); ctx.lineTo(sx + 5, sy - 20); ctx.lineTo(sx + 5, sy - 18); ctx.stroke();

    // Glass lantern with 3D shading
    const lanternGrad = ctx.createLinearGradient(sx + 2, sy - 20, sx + 6, sy - 16);
    lanternGrad.addColorStop(0, 'rgba(255,220,120,0.4)');
    lanternGrad.addColorStop(1, 'rgba(255,180,80,0.2)');
    ctx.fillStyle = lanternGrad;
    ctx.fillRect(sx + 2, sy - 20, 4, 4);
    ctx.strokeStyle = '#5a4a2a';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(sx + 2, sy - 20, 4, 4);
    // Top cap
    ctx.fillStyle = '#5a5a5a';
    ctx.beginPath();
    ctx.moveTo(sx + 1.5, sy - 20);
    ctx.lineTo(sx + 4, sy - 21.5);
    ctx.lineTo(sx + 6.5, sy - 20);
    ctx.closePath(); ctx.fill();

    // Flame inside
    const flameSway = Math.sin(t * 6 + d.seed) * 0.5;
    ctx.fillStyle = 'rgba(255,180,60,0.7)';
    ctx.beginPath(); ctx.ellipse(sx + 4 + flameSway, sy - 18.5, 1, 1.5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,200,0.6)';
    ctx.beginPath(); ctx.arc(sx + 4 + flameSway, sy - 18.5, 0.5, 0, PI2); ctx.fill();

    // Moths circling
    for (let m = 0; m < 2; m++) {
      const mothAngle = t * (3 + m * 0.5) + d.seed + m * Math.PI;
      const mothR = 6 + Math.sin(t * 1.5 + d.seed + m) * 2;
      const mothX = sx + 4 + Math.cos(mothAngle) * mothR;
      const mothY = sy - 18 + Math.sin(mothAngle) * mothR * 0.5;
      const mothWing = Math.abs(Math.sin(t * 10 + d.seed + m * 3));
      ctx.fillStyle = 'rgba(180,170,150,0.4)';
      ctx.beginPath(); ctx.ellipse(mothX, mothY, 1.5, mothWing * 1.5, mothAngle, 0, PI2); ctx.fill();
    }

  // ==================== WELL ====================
  } else if (d.kind === 'well') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, 10, 4, 0, 0, PI2); ctx.fill();

    // Stone circular wall with individual stones
    ctx.fillStyle = '#6a6a5a';
    ctx.beginPath(); ctx.ellipse(sx, sy, 8, 5, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#5a5a4a';
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, 8, 5, 0, 0, PI2); ctx.fill();
    // Individual stone lines
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.4;
    for (let st = 0; st < 6; st++) {
      const sta = (st / 6) * PI2;
      const stx1 = sx + Math.cos(sta) * 8;
      const sty1 = sy - 1.5 + Math.sin(sta) * 5;
      ctx.beginPath(); ctx.moveTo(stx1, sty1 - 2); ctx.lineTo(stx1, sty1 + 2); ctx.stroke();
    }
    // Dark water inside
    ctx.fillStyle = '#0a1a2a';
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, 5, 3, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(60,100,140,0.2)';
    ctx.beginPath(); ctx.ellipse(sx - 1, sy - 3.5, 2, 1, 0, 0, PI2); ctx.fill();
    // Occasional ripple
    if (Math.sin(t * 0.5 + d.seed) > 0.8) {
      const ripR = 1 + (t * 2 % 3);
      ctx.strokeStyle = `rgba(80,120,160,${0.15 - ripR * 0.04})`;
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.ellipse(sx, sy - 3, ripR, ripR * 0.5, 0, 0, PI2); ctx.stroke();
    }

    // Wooden frame
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 7, sy - 15, 2, 12);
    ctx.fillRect(sx + 5, sy - 15, 2, 12);
    ctx.fillRect(sx - 7, sy - 16, 14, 2);

    // Rope and bucket
    const ropeSwing = Math.sin(t * 0.5 + d.seed) * 1;
    ctx.strokeStyle = '#8a7a5a';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 15);
    ctx.quadraticCurveTo(sx + ropeSwing, sy - 8, sx + ropeSwing * 0.5, sy - 4);
    ctx.stroke();
    ctx.fillStyle = '#6a5a3a';
    ctx.fillRect(sx + ropeSwing * 0.5 - 2, sy - 5, 4, 3);

    // Moss on stones
    ctx.fillStyle = 'rgba(40,80,30,0.2)';
    ctx.beginPath(); ctx.ellipse(sx - 5, sy - 1, 3, 1.5, 0, 0, PI2); ctx.fill();

  // ==================== BARREL STACK ====================
  } else if (d.kind === 'barrel_stack') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 8, 3, 0, 0, PI2); ctx.fill();

    const barrelCount = 2 + (d.variant % 2);
    for (let b = 0; b < barrelCount; b++) {
      const bx = sx + (b - 1) * 8;
      const by = sy;
      const bh = 10;
      const bw = 5;
      const bg = ctx.createLinearGradient(bx - bw, by, bx + bw, by);
      bg.addColorStop(0, '#4a3018');
      bg.addColorStop(0.3, '#6a4a28');
      bg.addColorStop(0.7, '#6a4a28');
      bg.addColorStop(1, '#3a2010');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(bx, by - bh / 2, bw, bh / 2, 0, 0, PI2); ctx.fill();
      ctx.fillStyle = '#5a4020';
      ctx.beginPath(); ctx.ellipse(bx, by - bh, bw, bw * 0.35, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8a8a7a';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(bx, by - bh * 0.25, bw + 0.5, bh * 0.08, 0, 0, PI2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(bx, by - bh * 0.75, bw + 0.5, bh * 0.08, 0, 0, PI2); ctx.stroke();
      ctx.strokeStyle = 'rgba(30,15,5,0.15)';
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(bx - 2, by); ctx.lineTo(bx - 2, by - bh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx + 2, by); ctx.lineTo(bx + 2, by - bh); ctx.stroke();
    }

  // ==================== CRATE ====================
  } else if (d.kind === 'crate') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 7, 2.5, 0, 0, PI2); ctx.fill();

    const cw = 8, ch = 7;
    // Front face
    ctx.fillStyle = '#6a5030';
    ctx.fillRect(sx - cw / 2, sy - ch, cw, ch);
    // Top face (perspective)
    ctx.fillStyle = '#7a6040';
    ctx.beginPath();
    ctx.moveTo(sx - cw / 2, sy - ch);
    ctx.lineTo(sx - cw / 2 + 3, sy - ch - 3);
    ctx.lineTo(sx + cw / 2 + 3, sy - ch - 3);
    ctx.lineTo(sx + cw / 2, sy - ch);
    ctx.closePath(); ctx.fill();
    // Side face
    ctx.fillStyle = '#5a4020';
    ctx.beginPath();
    ctx.moveTo(sx + cw / 2, sy - ch);
    ctx.lineTo(sx + cw / 2 + 3, sy - ch - 3);
    ctx.lineTo(sx + cw / 2 + 3, sy - 3);
    ctx.lineTo(sx + cw / 2, sy);
    ctx.closePath(); ctx.fill();
    // Plank lines
    ctx.strokeStyle = 'rgba(30,15,5,0.2)';
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.moveTo(sx - cw / 2 + 2, sy - ch); ctx.lineTo(sx - cw / 2 + 2, sy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + cw / 2 - 2, sy - ch); ctx.lineTo(sx + cw / 2 - 2, sy); ctx.stroke();
    // Nails
    ctx.fillStyle = '#8a8a7a';
    ctx.beginPath(); ctx.arc(sx - cw / 2 + 1, sy - ch + 1, 0.5, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + cw / 2 - 1, sy - ch + 1, 0.5, 0, PI2); ctx.fill();

  // ==================== SIGNPOST ====================
  } else if (d.kind === 'signpost') {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 4, 1.5, 0, 0, PI2); ctx.fill();

    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 1.5, sy - 18, 3, 18);

    const signDir = d.seed % 2 ? 1 : -1;
    ctx.fillStyle = '#6a5030';
    ctx.beginPath();
    ctx.moveTo(sx + signDir * 2, sy - 16);
    ctx.lineTo(sx + signDir * 14, sy - 16);
    ctx.lineTo(sx + signDir * 17, sy - 14);
    ctx.lineTo(sx + signDir * 14, sy - 12);
    ctx.lineTo(sx + signDir * 2, sy - 12);
    ctx.closePath(); ctx.fill();

    // Second sign (different direction)
    if (d.variant > 0) {
      ctx.fillStyle = '#5a4525';
      ctx.beginPath();
      ctx.moveTo(sx - signDir * 2, sy - 10);
      ctx.lineTo(sx - signDir * 12, sy - 10);
      ctx.lineTo(sx - signDir * 14, sy - 8.5);
      ctx.lineTo(sx - signDir * 12, sy - 7);
      ctx.lineTo(sx - signDir * 2, sy - 7);
      ctx.closePath(); ctx.fill();
    }

    ctx.strokeStyle = 'rgba(200,180,140,0.3)';
    ctx.lineWidth = 0.4;
    for (let txt = 0; txt < 3; txt++) {
      ctx.beginPath();
      ctx.moveTo(sx + signDir * (4 + txt * 3), sy - 15);
      ctx.lineTo(sx + signDir * (5 + txt * 3), sy - 13);
      ctx.stroke();
    }

  // ==================== BENCH ====================
  } else if (d.kind === 'bench') {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 10, 2, 0, 0, PI2); ctx.fill();

    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 8, sy - 4, 2, 6);
    ctx.fillRect(sx + 6, sy - 4, 2, 6);

    ctx.fillStyle = '#6a5030';
    ctx.fillRect(sx - 9, sy - 6, 18, 2);
    ctx.fillRect(sx - 9, sy - 4, 18, 1.5);
    ctx.strokeStyle = 'rgba(40,20,5,0.2)';
    ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.moveTo(sx - 3, sy - 6); ctx.lineTo(sx - 3, sy - 2.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 3, sy - 6); ctx.lineTo(sx + 3, sy - 2.5); ctx.stroke();

    ctx.fillStyle = '#5a4025';
    ctx.fillRect(sx - 8, sy - 11, 1.5, 7);
    ctx.fillRect(sx + 6.5, sy - 11, 1.5, 7);
    ctx.fillRect(sx - 8, sy - 12, 16, 2);

    if (d.variant < 2) {
      ctx.fillStyle = 'rgba(100,70,30,0.4)';
      ctx.beginPath(); ctx.ellipse(sx + 1, sy - 5, 2, 1, 0.3, 0, PI2); ctx.fill();
    }

  // ==================== MOSS BOULDER ====================
  } else if (d.kind === 'moss_boulder') {
    const rw = d.size * 0.7, rh = d.size * 0.5;

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, rw, rh * 0.3, 0.2, 0, PI2); ctx.fill();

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

    ctx.fillStyle = `rgba(35,75,25,0.45)`;
    ctx.beginPath(); ctx.ellipse(sx - rw * 0.1, sy - rh * 1.1, rw * 0.7, rh * 0.5, -0.1, 0, PI2); ctx.fill();
    ctx.fillStyle = `rgba(45,90,30,0.3)`;
    ctx.beginPath(); ctx.ellipse(sx + rw * 0.3, sy - rh * 0.8, rw * 0.4, rh * 0.3, 0.2, 0, PI2); ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.ellipse(sx - rw * 0.3, sy - rh * 1.0, rw * 0.2, rh * 0.15, -0.3, 0, PI2); ctx.fill();

  // ==================== STATUE ====================
  } else if (d.kind === 'statue') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, 7, 3, 0, 0, PI2); ctx.fill();

    ctx.fillStyle = '#6a6a5a';
    ctx.fillRect(sx - 6, sy - 4, 12, 4);
    ctx.fillStyle = '#7a7a6a';
    ctx.fillRect(sx - 5, sy - 6, 10, 3);

    const fg = ctx.createLinearGradient(sx - 3, sy - 20, sx + 3, sy - 6);
    fg.addColorStop(0, '#8a8a7a');
    fg.addColorStop(1, '#5a5a4a');
    ctx.fillStyle = fg;
    ctx.fillRect(sx - 3, sy - 16, 6, 10);
    ctx.beginPath(); ctx.arc(sx, sy - 18, 3, 0, PI2); ctx.fill();
    ctx.fillRect(sx - 5, sy - 14, 2, 6);
    ctx.fillRect(sx + 3, sy - 14, 2, 6);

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

    ctx.fillStyle = 'rgba(40,80,30,0.2)';
    ctx.beginPath(); ctx.ellipse(sx, sy - 7, 4, 2, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.moveTo(sx - 1, sy - 13); ctx.lineTo(sx + 1, sy - 10); ctx.stroke();

  // ==================== STANDING STONE ====================
  } else if (d.kind === 'standing_stone') {
    const sH = d.height * 0.8;
    const sW = 4 + (d.seed % 3);

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 4, sy + 3, sW + 2, sW * 0.3, 0, 0, PI2); ctx.fill();

    const sg = ctx.createLinearGradient(sx - sW, sy - sH, sx + sW, sy);
    sg.addColorStop(0, '#8a8a7a');
    sg.addColorStop(0.5, '#6a6a5a');
    sg.addColorStop(1, '#4a4a3a');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(sx - sW, sy);
    ctx.lineTo(sx - sW * 0.7, sy - sH * 0.9);
    ctx.quadraticCurveTo(sx, sy - sH * 1.1, sx + sW * 0.7, sy - sH * 0.85);
    ctx.lineTo(sx + sW, sy);
    ctx.closePath(); ctx.fill();

    // Ancient carvings
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 0.6;
    for (let c = 0; c < 3; c++) {
      const cy = sy - sH * (0.3 + c * 0.2);
      const cW2 = sW * (0.4 + c * 0.1);
      ctx.beginPath();
      ctx.moveTo(sx - cW2, cy);
      ctx.quadraticCurveTo(sx, cy + (hash(d.seed, c + 1400) % 4) - 2, sx + cW2, cy);
      ctx.stroke();
    }

    // Slight glow (mystical)
    const glowA = Math.sin(t * 0.8 + d.seed) * 0.03 + 0.05;
    const gg = ctx.createRadialGradient(sx, sy - sH * 0.5, 1, sx, sy - sH * 0.5, sW * 2);
    gg.addColorStop(0, `rgba(150,180,255,${glowA})`);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(sx - sW * 2, sy - sH, sW * 4, sH + 5);

    ctx.fillStyle = 'rgba(40,80,30,0.2)';
    ctx.beginPath(); ctx.ellipse(sx - sW * 0.3, sy - 2, sW * 0.5, 2, 0, 0, PI2); ctx.fill();

  // ==================== STALAGMITE ====================
  } else if (d.kind === 'stalagmite') {
    const sH = d.height * 0.6;
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 4, 1.5, 0, 0, PI2); ctx.fill();

    const count = 3 + (d.seed % 2);
    for (let s = 0; s < count; s++) {
      const stx = sx + (s - count / 2) * 5;
      const stH = sH * (0.5 + (hash(d.seed, s + 1450) % 30) / 100);
      const stW = 2 + (hash(d.seed + s, 1451) % 2);
      const sg = ctx.createLinearGradient(stx - stW, sy, stx + stW, sy);
      sg.addColorStop(0, '#5a5a4a');
      sg.addColorStop(0.5, '#7a7a6a');
      sg.addColorStop(1, '#4a4a3a');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(stx - stW, sy);
      ctx.quadraticCurveTo(stx - stW * 0.5, sy - stH * 0.5, stx, sy - stH);
      ctx.quadraticCurveTo(stx + stW * 0.5, sy - stH * 0.5, stx + stW, sy);
      ctx.closePath(); ctx.fill();
      // Drip
      if (hash(d.seed, s + 1452) % 3 === 0) {
        const dripY = sy - stH + Math.abs(Math.sin(t + d.seed + s)) * 3;
        ctx.fillStyle = 'rgba(100,120,140,0.3)';
        ctx.beginPath(); ctx.ellipse(stx, dripY, 0.8, 1.2, 0, 0, PI2); ctx.fill();
      }
    }

  // ==================== PUDDLE ====================
  } else if (d.kind === 'puddle') {
    const pw = d.size * 0.7, ph = d.size * 0.3;
    ctx.fillStyle = 'rgba(40,60,80,0.25)';
    ctx.beginPath(); ctx.ellipse(sx, sy, pw, ph, (d.seed % 10) * 0.3, 0, PI2); ctx.fill();
    // Reflection highlight
    ctx.fillStyle = 'rgba(100,140,180,0.15)';
    ctx.beginPath(); ctx.ellipse(sx - pw * 0.2, sy - ph * 0.2, pw * 0.4, ph * 0.3, 0, 0, PI2); ctx.fill();
    // Occasional ripple
    if (Math.sin(t * 0.3 + d.seed) > 0.7) {
      const ripR = 1 + (t * 1.5 % 3);
      ctx.strokeStyle = `rgba(80,110,140,${0.15 - ripR * 0.04})`;
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.ellipse(sx, sy, ripR, ripR * 0.4, 0, 0, PI2); ctx.stroke();
    }

  // ==================== LEAF PILE ====================
  } else if (d.kind === 'leaf_pile') {
    const leafCount = 12 + (d.seed % 8);
    const leafColors = ['#8a5a2a', '#7a4a1a', '#9a6a3a', '#6a3a0a', '#aa7a4a'];
    for (let l = 0; l < leafCount; l++) {
      const lx = sx + (hash(d.seed, l + 1500) % 14) - 7;
      const ly = sy + (hash(d.seed + l, 1501) % 6) - 3;
      const lr = 1.5 + (hash(d.seed, l + 1502) % 10) / 10;
      const lAngle = (hash(d.seed + l, 1503) % 100) * 0.063;
      ctx.fillStyle = leafColors[l % leafColors.length];
      ctx.beginPath(); ctx.ellipse(lx, ly, lr, lr * 0.5, lAngle, 0, PI2); ctx.fill();
    }
    // Occasional flutter
    if (Math.sin(t * 0.4 + d.seed) > 0.85) {
      const fx = sx + Math.sin(t * 2 + d.seed) * 5;
      const fy = sy - 3 - (t * 2 % 4) * 3;
      ctx.fillStyle = 'rgba(140,90,40,0.4)';
      ctx.beginPath(); ctx.ellipse(fx, fy, 2, 1, t * 3, 0, PI2); ctx.fill();
    }

  // ==================== BONE PILE ====================
  } else if (d.kind === 'bone_pile') {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.ellipse(sx + 2, sy + 2, 6, 2, 0, 0, PI2); ctx.fill();

    const boneCount = 6 + (d.seed % 4);
    for (let b = 0; b < boneCount; b++) {
      const bx = sx + (hash(d.seed, b + 1550) % 12) - 6;
      const by = sy + (hash(d.seed + b, 1551) % 4) - 2;
      const bAngle = (hash(d.seed, b + 1552) % 100) * 0.063;
      const bLen = 3 + (hash(d.seed + b, 1553) % 3);
      ctx.strokeStyle = `rgba(200,190,170,${0.4 + (hash(d.seed, b) % 20) / 100})`;
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(bAngle) * bLen, by + Math.sin(bAngle) * bLen);
      ctx.stroke();
      // Knobby ends
      ctx.fillStyle = 'rgba(200,190,170,0.4)';
      ctx.beginPath(); ctx.arc(bx, by, 1, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(bx + Math.cos(bAngle) * bLen, by + Math.sin(bAngle) * bLen, 1, 0, PI2); ctx.fill();
    }

  // ==================== GRAVE MARKER ====================
  } else if (d.kind === 'grave_marker') {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 5, 2, 0, 0, PI2); ctx.fill();

    // Cross or stone
    if (d.variant < 2) {
      ctx.fillStyle = '#6a6a5a';
      ctx.fillRect(sx - 1.5, sy - 12, 3, 12);
      ctx.fillRect(sx - 4, sy - 10, 8, 2);
    } else {
      ctx.fillStyle = '#6a6a5a';
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy);
      ctx.lineTo(sx - 3, sy - 10);
      ctx.quadraticCurveTo(sx, sy - 12, sx + 3, sy - 10);
      ctx.lineTo(sx + 4, sy);
      ctx.closePath(); ctx.fill();
    }

    // Small flowers at base
    for (let f = 0; f < 2; f++) {
      const fx = sx + (f === 0 ? -3 : 3);
      ctx.fillStyle = '#dd88aa';
      for (let p = 0; p < 4; p++) {
        const pa = (p / 4) * PI2;
        ctx.beginPath(); ctx.arc(fx + Math.cos(pa) * 1.2, sy - 1 + Math.sin(pa) * 0.8, 0.6, 0, PI2); ctx.fill();
      }
      ctx.fillStyle = '#ffee77';
      ctx.beginPath(); ctx.arc(fx, sy - 1, 0.4, 0, PI2); ctx.fill();
    }

  // ==================== CART ====================
  } else if (d.kind === 'cart') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 3, 10, 3, 0, 0, PI2); ctx.fill();

    // Cart bed
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 8, sy - 6, 16, 5);
    // Side panels
    ctx.fillStyle = '#6a5030';
    ctx.fillRect(sx - 8, sy - 10, 16, 4);
    ctx.fillRect(sx - 9, sy - 10, 1, 9);
    ctx.fillRect(sx + 8, sy - 10, 1, 9);

    // Wheel
    ctx.strokeStyle = '#5a4020';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(sx - 5, sy + 1, 3.5, 0, PI2); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx + 5, sy + 1, 3.5, 0, PI2); ctx.stroke();
    // Spokes
    for (let sp = 0; sp < 4; sp++) {
      const spa = (sp / 4) * PI2 + t * 0.1;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(sx - 5, sy + 1); ctx.lineTo(sx - 5 + Math.cos(spa) * 3.5, sy + 1 + Math.sin(spa) * 3.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + 5, sy + 1); ctx.lineTo(sx + 5 + Math.cos(spa) * 3.5, sy + 1 + Math.sin(spa) * 3.5); ctx.stroke();
    }

    // Handle
    ctx.strokeStyle = '#5a4020';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx - 9, sy - 4); ctx.lineTo(sx - 15, sy - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx - 9, sy - 2); ctx.lineTo(sx - 15, sy - 2); ctx.stroke();

    // Cargo (hay/pumpkins)
    if (d.variant === 0) {
      ctx.fillStyle = '#aa8844';
      ctx.beginPath(); ctx.ellipse(sx, sy - 10, 6, 3, 0, 0, PI2); ctx.fill();
    } else {
      for (let p = 0; p < 2; p++) {
        ctx.fillStyle = '#cc7722';
        ctx.beginPath(); ctx.arc(sx + p * 5 - 3, sy - 9, 3, 0, PI2); ctx.fill();
        ctx.strokeStyle = '#885511';
        ctx.lineWidth = 0.4;
        ctx.beginPath(); ctx.moveTo(sx + p * 5 - 3, sy - 12); ctx.lineTo(sx + p * 5 - 3, sy - 6); ctx.stroke();
      }
    }

  // ==================== FENCE ====================
  } else if (d.kind === 'fence') {
    const posts = 3 + (d.seed % 2);
    for (let p = 0; p < posts; p++) {
      const px = sx - 8 + p * 8;
      ctx.fillStyle = '#5a4020';
      ctx.fillRect(px - 1, sy - 12, 2, 12);
      // Pointed top
      ctx.beginPath(); ctx.moveTo(px - 1.5, sy - 12); ctx.lineTo(px, sy - 14); ctx.lineTo(px + 1.5, sy - 12); ctx.closePath(); ctx.fill();
    }
    // Horizontal rails
    ctx.fillStyle = '#6a5030';
    ctx.fillRect(sx - 9, sy - 9, posts * 8, 1.5);
    ctx.fillRect(sx - 9, sy - 5, posts * 8, 1.5);

  // ==================== TENT ====================
  } else if (d.kind === 'tent') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 3, 10, 3, 0, 0, PI2); ctx.fill();

    const tentCol = d.seed % 3 === 0 ? '#8a6a4a' : d.seed % 3 === 1 ? '#6a4a3a' : '#7a5a3a';
    // Tent body
    ctx.fillStyle = tentCol;
    ctx.beginPath();
    ctx.moveTo(sx - 10, sy);
    ctx.lineTo(sx, sy - 16);
    ctx.lineTo(sx + 10, sy);
    ctx.closePath(); ctx.fill();

    // Shading
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 16);
    ctx.lineTo(sx + 10, sy);
    ctx.lineTo(sx, sy);
    ctx.closePath(); ctx.fill();

    // Entrance
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy);
    ctx.lineTo(sx, sy - 8);
    ctx.lineTo(sx + 3, sy);
    ctx.closePath(); ctx.fill();

    // Pole tip
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 0.5, sy - 18, 1, 3);

    // Flapping edge
    const flapSway = Math.sin(t * 2 + d.seed) * 1;
    ctx.strokeStyle = tentCol;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx - 10 + flapSway, sy); ctx.lineTo(sx - 11 + flapSway, sy - 2); ctx.stroke();

  // ==================== TREASURE CHEST ====================
  } else if (d.kind === 'treasure_chest') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 6, 2, 0, 0, PI2); ctx.fill();

    // Chest body
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(sx - 5, sy - 5, 10, 5);
    // Lid (rounded top)
    ctx.fillStyle = '#6a4a2a';
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy - 5);
    ctx.quadraticCurveTo(sx, sy - 9, sx + 5, sy - 5);
    ctx.closePath(); ctx.fill();
    // Iron bands
    ctx.strokeStyle = '#8a8a6a';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(sx - 5, sy - 2); ctx.lineTo(sx + 5, sy - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx, sy - 8); ctx.lineTo(sx, sy); ctx.stroke();
    // Lock
    ctx.fillStyle = '#aa9a4a';
    ctx.beginPath(); ctx.arc(sx, sy - 3, 1.5, 0, PI2); ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(sx, sy - 3, 0.5, 0, PI2); ctx.fill();

    // Slight golden glow
    const chestGlow = Math.sin(t * 1.5 + d.seed) * 0.03 + 0.05;
    ctx.fillStyle = `rgba(255,200,80,${chestGlow})`;
    ctx.beginPath(); ctx.ellipse(sx, sy - 4, 8, 5, 0, 0, PI2); ctx.fill();

  // ==================== BIRD BATH ====================
  } else if (d.kind === 'bird_bath') {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 5, 2, 0, 0, PI2); ctx.fill();

    // Pillar
    ctx.fillStyle = '#7a7a6a';
    ctx.fillRect(sx - 2, sy - 10, 4, 10);
    // Bowl
    ctx.fillStyle = '#8a8a7a';
    ctx.beginPath(); ctx.ellipse(sx, sy - 10, 6, 3, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#6a6a5a';
    ctx.beginPath(); ctx.ellipse(sx, sy - 11, 6, 3, 0, 0, PI2); ctx.fill();
    // Water
    ctx.fillStyle = 'rgba(60,100,140,0.3)';
    ctx.beginPath(); ctx.ellipse(sx, sy - 11, 4.5, 2, 0, 0, PI2); ctx.fill();
    // Reflection
    ctx.fillStyle = 'rgba(100,150,200,0.15)';
    ctx.beginPath(); ctx.ellipse(sx - 1, sy - 11.5, 1.5, 0.8, 0, 0, PI2); ctx.fill();

    // Bird on rim
    if (d.variant < 2) {
      const birdCol = d.seed % 2 === 0 ? '#cc8844' : '#6688cc';
      ctx.fillStyle = birdCol;
      ctx.beginPath(); ctx.ellipse(sx + 3, sy - 12.5, 2, 1.5, -0.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 4.5, sy - 13.5, 1.2, 0, PI2); ctx.fill();
      ctx.fillStyle = '#ff8822';
      ctx.beginPath(); ctx.moveTo(sx + 5.5, sy - 13.5); ctx.lineTo(sx + 6.5, sy - 13); ctx.lineTo(sx + 5.5, sy - 13); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(sx + 4.8, sy - 13.8, 0.3, 0, PI2); ctx.fill();
    }

  // ==================== VINE TRELLIS ====================
  } else if (d.kind === 'vine_trellis') {
    // Frame
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 6, sy - 18, 1.5, 18);
    ctx.fillRect(sx + 4.5, sy - 18, 1.5, 18);
    ctx.fillRect(sx - 6, sy - 18, 12, 1.5);
    ctx.fillRect(sx - 6, sy - 10, 12, 1);

    // Climbing vines
    for (let v = 0; v < 6; v++) {
      const vx = sx - 4 + (hash(d.seed, v + 1600) % 10);
      const vLen = 10 + (hash(d.seed + v, 1601) % 8);
      const vSway = Math.sin(t * 1.0 + v * 0.5 + d.seed) * 1;
      ctx.strokeStyle = 'rgba(40,80,30,0.4)';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(vx, sy);
      ctx.bezierCurveTo(vx + vSway, sy - vLen * 0.3, vx - vSway, sy - vLen * 0.6, vx + vSway * 0.5, sy - vLen);
      ctx.stroke();
      // Leaves
      for (let l = 0; l < 3; l++) {
        const ly = sy - vLen * (l + 1) / 4;
        const lDir = l % 2 === 0 ? 1 : -1;
        ctx.fillStyle = `rgba(50,90,35,${0.3 + l * 0.05})`;
        ctx.beginPath(); ctx.ellipse(vx + lDir * 2 + vSway * l / 3, ly, 2.5, 1.2, lDir * 0.5, 0, PI2); ctx.fill();
      }
    }

    // Flowers on vines
    if (d.variant < 2) {
      for (let f = 0; f < 3; f++) {
        const fx = sx - 3 + (hash(d.seed, f + 1610) % 8);
        const fy = sy - 5 - (hash(d.seed + f, 1611) % 10);
        const fCol = d.seed % 2 === 0 ? '#dd88bb' : '#ddaa44';
        ctx.fillStyle = fCol;
        for (let p = 0; p < 4; p++) {
          const pa = (p / 4) * PI2;
          ctx.beginPath(); ctx.arc(fx + Math.cos(pa) * 1.2, fy + Math.sin(pa) * 1.2, 0.8, 0, PI2); ctx.fill();
        }
        ctx.fillStyle = '#ffee77';
        ctx.beginPath(); ctx.arc(fx, fy, 0.5, 0, PI2); ctx.fill();
      }
    }

  // ==================== MARKET STALL ====================
  } else if (d.kind === 'market_stall') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 3, 12, 3.5, 0, 0, PI2); ctx.fill();

    // Counter
    ctx.fillStyle = '#6a5030';
    ctx.fillRect(sx - 10, sy - 5, 20, 5);

    // Posts
    ctx.fillStyle = '#5a4020';
    ctx.fillRect(sx - 10, sy - 18, 2, 18);
    ctx.fillRect(sx + 8, sy - 18, 2, 18);

    // Awning (colorful)
    const awningCol = d.seed % 3 === 0 ? '#cc4444' : d.seed % 3 === 1 ? '#4488cc' : '#44aa44';
    ctx.fillStyle = awningCol;
    ctx.beginPath();
    ctx.moveTo(sx - 11, sy - 17);
    ctx.lineTo(sx + 11, sy - 17);
    ctx.lineTo(sx + 13, sy - 13);
    ctx.lineTo(sx - 13, sy - 13);
    ctx.closePath(); ctx.fill();
    // Stripe
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(sx - 11, sy - 16, 22, 1);

    // Scalloped edge
    for (let sc = 0; sc < 5; sc++) {
      const scx = sx - 10 + sc * 5;
      ctx.fillStyle = awningCol;
      ctx.beginPath(); ctx.arc(scx, sy - 13, 2.5, 0, Math.PI); ctx.fill();
    }

    // Goods on counter
    for (let g = 0; g < 4; g++) {
      const gx = sx - 7 + g * 5;
      const gCol = ['#cc8844', '#44aa88', '#dd6688', '#88aadd'][g];
      ctx.fillStyle = gCol;
      ctx.beginPath(); ctx.arc(gx, sy - 6, 2, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(gx - 0.5, sy - 6.5, 0.6, 0, PI2); ctx.fill();
    }

  // ==================== THEME-SPECIFIC DECORATIONS ====================

  // Bioluminescent patch (mushroom)
  } else if (d.kind === 'bioluminescent_patch') {
    const count = 5 + (d.seed % 4);
    for (let p = 0; p < count; p++) {
      const px = sx + (hash(d.seed, p + 1700) % 14) - 7;
      const py = sy + (hash(d.seed + p, 1701) % 6) - 3;
      const pr = 2 + (hash(d.seed, p + 1702) % 3);
      const hue = 260 + (hash(d.seed + p, 1703) % 40);
      const glow = Math.sin(t * 1.5 + p * 0.8 + d.seed) * 0.1 + 0.2;
      ctx.fillStyle = `hsla(${hue},60%,50%,${glow})`;
      ctx.beginPath(); ctx.arc(px, py, pr, 0, PI2); ctx.fill();
      ctx.fillStyle = `hsla(${hue},70%,70%,${glow * 0.5})`;
      ctx.beginPath(); ctx.arc(px, py, pr + 3, 0, PI2); ctx.fill();
    }

  // Mycelium network (mushroom)
  } else if (d.kind === 'mycelium_network') {
    const nodes = 6 + (d.seed % 4);
    const nodePositions = [];
    for (let n = 0; n < nodes; n++) {
      nodePositions.push({
        x: sx + (hash(d.seed, n + 1750) % 20) - 10,
        y: sy + (hash(d.seed + n, 1751) % 10) - 5
      });
    }
    // Connecting threads
    ctx.strokeStyle = 'rgba(200,180,255,0.15)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < nodes - 1; i++) {
      ctx.beginPath();
      ctx.moveTo(nodePositions[i].x, nodePositions[i].y);
      ctx.lineTo(nodePositions[i + 1].x, nodePositions[i + 1].y);
      ctx.stroke();
    }
    // Glowing nodes
    for (let n = 0; n < nodes; n++) {
      const glow = Math.sin(t * 2 + n * 1.2 + d.seed) * 0.1 + 0.15;
      ctx.fillStyle = `rgba(180,140,220,${glow})`;
      ctx.beginPath(); ctx.arc(nodePositions[n].x, nodePositions[n].y, 1.5, 0, PI2); ctx.fill();
    }

  // Spore cloud (mushroom)
  } else if (d.kind === 'spore_cloud') {
    for (let s = 0; s < 8; s++) {
      const spPhase = t * 0.3 + s * 1.2 + d.seed * 0.01;
      const spY = sy - (spPhase % 5) * 6;
      const spX = sx + Math.sin(spPhase * 1.5 + s) * 8;
      const spAlpha = clamp(0.2 - (spPhase % 5) * 0.04, 0, 0.2);
      const spR = 1 + (spPhase % 5) * 0.5;
      ctx.fillStyle = `rgba(200,160,255,${spAlpha})`;
      ctx.beginPath(); ctx.arc(spX, spY, spR, 0, PI2); ctx.fill();
    }

  // Floating crystal shard
  } else if (d.kind === 'floating_shard') {
    const floatY = sy - 8 + Math.sin(t * 1.2 + d.seed) * 4;
    const floatRot = t * 0.5 + d.seed;
    const shimmer = Math.sin(t * 2 + d.seed) * 0.15 + 0.4;
    // Shadow on ground
    ctx.fillStyle = `rgba(0,0,0,${0.1 + Math.sin(t * 1.2 + d.seed) * 0.03})`;
    ctx.beginPath(); ctx.ellipse(sx, sy, 3, 1.5, 0, 0, PI2); ctx.fill();
    // Crystal
    ctx.fillStyle = `hsla(${200 + (d.seed % 40)},60%,60%,${shimmer})`;
    ctx.save();
    ctx.translate(sx, floatY);
    ctx.rotate(floatRot);
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(-3, 0); ctx.lineTo(0, 6); ctx.lineTo(3, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(200,230,255,${shimmer * 0.6})`;
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(-3, 0); ctx.lineTo(0, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // Sparkle trail
    for (let sp = 0; sp < 3; sp++) {
      const spPhase = t * 0.5 + sp * 2 + d.seed;
      const spx = sx + Math.sin(spPhase) * 4;
      const spy = floatY + (spPhase % 3) * 3;
      ctx.fillStyle = `rgba(180,220,255,${0.2 - (spPhase % 3) * 0.06})`;
      ctx.beginPath(); ctx.arc(spx, spy, 0.5, 0, PI2); ctx.fill();
    }

  // Gem deposit
  } else if (d.kind === 'gem_deposit') {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 2, 6, 2, 0, 0, PI2); ctx.fill();
    // Rock base
    ctx.fillStyle = '#5a5a4a';
    ctx.beginPath();
    ctx.moveTo(sx - 6, sy); ctx.quadraticCurveTo(sx - 5, sy - 4, sx, sy - 3);
    ctx.quadraticCurveTo(sx + 5, sy - 4, sx + 6, sy);
    ctx.closePath(); ctx.fill();
    // Gem crystals poking out
    const gemColors = ['#cc4444', '#44cc44', '#4488dd', '#ddaa44', '#cc44cc'];
    for (let g = 0; g < 4; g++) {
      const gx = sx - 3 + g * 2.5;
      const gH = 3 + (hash(d.seed, g + 1800) % 3);
      const gCol = gemColors[(d.seed + g) % gemColors.length];
      const shimmer = Math.sin(t * 2 + g * 1.5 + d.seed) * 0.1 + 0.5;
      ctx.fillStyle = gCol;
      ctx.globalAlpha = shimmer;
      ctx.beginPath();
      ctx.moveTo(gx, sy - 3);
      ctx.lineTo(gx - 1, sy - 3 - gH * 0.4);
      ctx.lineTo(gx, sy - 3 - gH);
      ctx.lineTo(gx + 1, sy - 3 - gH * 0.4);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(255,255,255,${shimmer * 0.4})`;
      ctx.beginPath(); ctx.arc(gx - 0.3, sy - 3 - gH * 0.6, 0.5, 0, PI2); ctx.fill();
    }

  // Bubble vent (underwater)
  } else if (d.kind === 'bubble_vent') {
    // Vent opening
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(sx, sy, 3, 1.5, 0, 0, PI2); ctx.fill();
    // Stream of bubbles
    for (let b = 0; b < 6; b++) {
      const bPhase = t * 0.6 + b * 1.1 + d.seed * 0.01;
      const bY = sy - (bPhase % 5) * 8;
      const bX = sx + Math.sin(bPhase * 2 + b) * 3;
      const bR = 1 + (bPhase % 5) * 0.3;
      const bAlpha = clamp(0.3 - (bPhase % 5) * 0.06, 0, 0.3);
      ctx.strokeStyle = `rgba(150,220,255,${bAlpha})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.arc(bX, bY, bR, 0, PI2); ctx.stroke();
      ctx.fillStyle = `rgba(200,240,255,${bAlpha * 0.3})`;
      ctx.beginPath(); ctx.arc(bX - bR * 0.3, bY - bR * 0.3, bR * 0.3, 0, PI2); ctx.fill();
    }

  // Will-o-wisps (shadow)
  } else if (d.kind === 'will_o_wisp') {
    const orbX = sx + Math.sin(t * 0.8 + d.seed) * 12;
    const orbY = sy - 6 + Math.cos(t * 0.6 + d.seed) * 6;
    const hue = 200 + (d.seed % 60);
    const glow = Math.sin(t * 2 + d.seed) * 0.1 + 0.25;
    const gg = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, 10);
    gg.addColorStop(0, `hsla(${hue},60%,70%,${glow})`);
    gg.addColorStop(0.5, `hsla(${hue},50%,50%,${glow * 0.3})`);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(orbX - 10, orbY - 10, 20, 20);
    ctx.fillStyle = `hsla(${hue},70%,80%,${glow * 1.5})`;
    ctx.beginPath(); ctx.arc(orbX, orbY, 2, 0, PI2); ctx.fill();
    // Trail
    for (let tr = 0; tr < 4; tr++) {
      const trPhase = t * 0.8 + d.seed - tr * 0.3;
      const trX = sx + Math.sin(trPhase) * 12;
      const trY = sy - 6 + Math.cos(trPhase * 0.75) * 6;
      ctx.fillStyle = `hsla(${hue},50%,60%,${glow * 0.3 - tr * 0.05})`;
      ctx.beginPath(); ctx.arc(trX, trY, 1.5 - tr * 0.3, 0, PI2); ctx.fill();
    }

  // Dark mist (shadow)
  } else if (d.kind === 'dark_mist') {
    for (let m = 0; m < 4; m++) {
      const mx = sx + Math.sin(t * 0.3 + m * 1.5 + d.seed) * 8;
      const my = sy + Math.cos(t * 0.2 + m + d.seed) * 4;
      const mR = 6 + (hash(d.seed, m + 1900) % 5);
      const mAlpha = 0.06 + Math.sin(t * 0.5 + m * 2 + d.seed) * 0.02;
      ctx.fillStyle = `rgba(20,10,30,${mAlpha})`;
      ctx.beginPath(); ctx.arc(mx, my, mR, 0, PI2); ctx.fill();
    }

  // Twisted roots (shadow)
  } else if (d.kind === 'twisted_root') {
    const roots = 4 + (d.seed % 3);
    for (let r = 0; r < roots; r++) {
      const rAngle = (r / roots) * PI2 + d.seed * 0.01;
      const rLen = 8 + (hash(d.seed, r + 1950) % 8);
      ctx.strokeStyle = `rgba(40,30,25,0.4)`;
      ctx.lineWidth = 2 - r * 0.2;
      ctx.lineCap = 'round';
      const tipX = sx + Math.cos(rAngle) * rLen;
      const tipY = sy + Math.sin(rAngle) * rLen * 0.4;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + Math.cos(rAngle) * rLen * 0.3, sy + Math.sin(rAngle) * rLen * 0.2 + 2,
                          tipX - 2, tipY + 1, tipX, tipY);
      ctx.stroke();
    }
    // Central knot
    ctx.fillStyle = 'rgba(30,20,15,0.4)';
    ctx.beginPath(); ctx.arc(sx, sy, 3, 0, PI2); ctx.fill();

  // Spiderweb
  } else if (d.kind === 'spiderweb') {
    const webR = d.size * 0.5;
    ctx.strokeStyle = 'rgba(200,200,200,0.1)';
    ctx.lineWidth = 0.3;
    // Radials
    for (let r = 0; r < 8; r++) {
      const ra = (r / 8) * PI2;
      ctx.beginPath(); ctx.moveTo(sx, sy - 5);
      ctx.lineTo(sx + Math.cos(ra) * webR, sy - 5 + Math.sin(ra) * webR * 0.6);
      ctx.stroke();
    }
    // Spiral
    for (let s = 1; s <= 4; s++) {
      const sr = webR * s / 5;
      ctx.beginPath();
      for (let a = 0; a <= PI2; a += 0.3) {
        const wx = sx + Math.cos(a) * sr;
        const wy = sy - 5 + Math.sin(a) * sr * 0.6;
        a === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy);
      }
      ctx.stroke();
    }
    // Spider in center
    if (d.variant === 0) {
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(sx, sy - 5, 1.5, 0, PI2); ctx.fill();
      for (let leg = 0; leg < 4; leg++) {
        const la = (leg / 4) * Math.PI + 0.3;
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 0.4;
        ctx.beginPath(); ctx.moveTo(sx, sy - 5);
        ctx.lineTo(sx + Math.cos(la) * 3, sy - 5 + Math.sin(la) * 2);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx, sy - 5);
        ctx.lineTo(sx - Math.cos(la) * 3, sy - 5 + Math.sin(la) * 2);
        ctx.stroke();
      }
    }

  // Hanging lantern (treetop)
  } else if (d.kind === 'hanging_lantern') {
    const lY = sy - 10 + Math.sin(t * 0.5 + d.seed) * 1;
    // Chain
    ctx.strokeStyle = '#6a6a6a';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(sx, sy - 18); ctx.lineTo(sx, lY - 2); ctx.stroke();
    // Lantern glow
    const glow = 0.08 + Math.sin(t * 3 + d.seed) * 0.03;
    const lg = ctx.createRadialGradient(sx, lY, 1, sx, lY, 15);
    lg.addColorStop(0, `rgba(255,200,100,${glow})`);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(sx - 15, lY - 15, 30, 30);
    // Lantern body
    ctx.fillStyle = 'rgba(255,200,100,0.3)';
    ctx.beginPath(); ctx.ellipse(sx, lY, 3, 4, 0, 0, PI2); ctx.fill();
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.ellipse(sx, lY, 3, 4, 0, 0, PI2); ctx.stroke();
    // Flame
    ctx.fillStyle = 'rgba(255,180,60,0.6)';
    ctx.beginPath(); ctx.arc(sx, lY, 1, 0, PI2); ctx.fill();

  // Rope bridge (treetop)
  } else if (d.kind === 'rope_bridge') {
    const bridgeLen = 16;
    // Rope rails
    for (let r = 0; r < 2; r++) {
      const ry = r === 0 ? -8 : -2;
      ctx.strokeStyle = '#8a7a5a';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx - bridgeLen / 2, sy + ry);
      ctx.quadraticCurveTo(sx, sy + ry + 3 + Math.sin(t * 0.5 + d.seed) * 0.5, sx + bridgeLen / 2, sy + ry);
      ctx.stroke();
    }
    // Planks
    for (let p = 0; p < 6; p++) {
      const px = sx - bridgeLen / 2 + 2 + p * 2.5;
      const py = sy - 2 + Math.sin((px - sx) * 0.1) * 1.5 + Math.sin(t * 0.5 + d.seed) * 0.3;
      ctx.fillStyle = '#6a5030';
      ctx.fillRect(px - 1, py, 2, 1);
    }

  // Bird nest (treetop)
  } else if (d.kind === 'bird_nest') {
    // Nest bowl
    ctx.fillStyle = '#6a5030';
    ctx.beginPath(); ctx.ellipse(sx, sy - 1, 5, 3, 0, 0, PI2); ctx.fill();
    ctx.fillStyle = '#5a4020';
    ctx.beginPath(); ctx.ellipse(sx, sy - 2, 4, 2, 0, 0, PI2); ctx.fill();
    // Twigs sticking out
    ctx.strokeStyle = '#5a4020';
    ctx.lineWidth = 0.5;
    for (let tw = 0; tw < 4; tw++) {
      const twa = (tw / 4) * PI2;
      ctx.beginPath(); ctx.moveTo(sx + Math.cos(twa) * 4, sy - 1 + Math.sin(twa) * 2);
      ctx.lineTo(sx + Math.cos(twa) * 6, sy - 1 + Math.sin(twa) * 3 - 1);
      ctx.stroke();
    }
    // Eggs
    if (d.variant < 2) {
      for (let e = 0; e < 2 + (d.seed % 2); e++) {
        const ex = sx + (e - 1) * 2;
        ctx.fillStyle = '#ddeedd';
        ctx.beginPath(); ctx.ellipse(ex, sy - 2, 1.5, 2, 0, 0, PI2); ctx.fill();
        // Speckles
        ctx.fillStyle = 'rgba(100,80,60,0.3)';
        ctx.beginPath(); ctx.arc(ex + 0.5, sy - 2.5, 0.3, 0, PI2); ctx.fill();
      }
    }

  // Beehive (hill)
  } else if (d.kind === 'beehive') {
    // Hive hanging from invisible tree limb
    ctx.strokeStyle = '#5a4020';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy - 18); ctx.lineTo(sx, sy - 10); ctx.stroke();
    // Hive body
    ctx.fillStyle = '#aa8844';
    ctx.beginPath(); ctx.ellipse(sx, sy - 7, 5, 6, 0, 0, PI2); ctx.fill();
    // Striped texture
    ctx.strokeStyle = 'rgba(80,60,20,0.3)';
    ctx.lineWidth = 0.5;
    for (let s = 0; s < 4; s++) {
      const sy2 = sy - 10 + s * 2;
      ctx.beginPath(); ctx.moveTo(sx - 4, sy2); ctx.lineTo(sx + 4, sy2); ctx.stroke();
    }
    // Entrance hole
    ctx.fillStyle = '#3a2510';
    ctx.beginPath(); ctx.ellipse(sx, sy - 4, 1.5, 1, 0, 0, PI2); ctx.fill();
    // Buzzing bees
    for (let b = 0; b < 3; b++) {
      const bAngle = t * 3 + b * PI2 / 3 + d.seed;
      const bR = 5 + Math.sin(t * 2 + b) * 2;
      const bx = sx + Math.cos(bAngle) * bR;
      const by = sy - 7 + Math.sin(bAngle) * bR * 0.5;
      ctx.fillStyle = '#ddaa22';
      ctx.beginPath(); ctx.ellipse(bx, by, 1.2, 0.8, bAngle, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 0.2;
      ctx.beginPath(); ctx.moveTo(bx - 0.5, by); ctx.lineTo(bx + 0.5, by); ctx.stroke();
      // Wings
      ctx.fillStyle = 'rgba(200,200,255,0.3)';
      const wFlap = Math.sin(t * 20 + b) * 0.5;
      ctx.beginPath(); ctx.ellipse(bx, by - 1, 1, 0.5 + wFlap, 0, 0, PI2); ctx.fill();
    }

  // Massive root (greattree/underground)
  } else if (d.kind === 'massive_root') {
    const rLen = d.size * 1.5;
    const rAngle = (d.seed % 100) * 0.03;

    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(sx + 3, sy + 3, rLen * 0.4, 3, rAngle, 0, PI2); ctx.fill();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rAngle);

    const rg = ctx.createLinearGradient(0, -5, 0, 5);
    rg.addColorStop(0, '#4a3520');
    rg.addColorStop(0.5, '#3a2510');
    rg.addColorStop(1, '#2a1a0a');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(0, 0, rLen * 0.5, 5, 0, 0, PI2); ctx.fill();

    // Bark ridges
    ctx.strokeStyle = 'rgba(20,10,0,0.2)';
    ctx.lineWidth = 0.5;
    for (let r = 0; r < 5; r++) {
      const rx = -rLen * 0.3 + r * rLen * 0.15;
      ctx.beginPath(); ctx.moveTo(rx, -4); ctx.lineTo(rx + 1, 4); ctx.stroke();
    }

    // Moss patches
    ctx.fillStyle = 'rgba(40,80,30,0.25)';
    ctx.beginPath(); ctx.ellipse(-rLen * 0.1, -4, rLen * 0.2, 2, 0, 0, PI2); ctx.fill();

    ctx.restore();

  // Glowing sap (greattree)
  } else if (d.kind === 'glowing_sap') {
    const glow = Math.sin(t * 1.5 + d.seed) * 0.1 + 0.25;
    ctx.fillStyle = `rgba(200,180,80,${glow})`;
    ctx.beginPath(); ctx.ellipse(sx, sy - 3, 2, 3, 0, 0, PI2); ctx.fill();
    // Drip
    const dripY = sy + (t * 0.5 + d.seed) % 3 * 3;
    ctx.fillStyle = `rgba(200,180,80,${glow * 0.5})`;
    ctx.beginPath(); ctx.ellipse(sx, dripY, 1, 1.5, 0, 0, PI2); ctx.fill();
    // Glow aura
    const gg = ctx.createRadialGradient(sx, sy - 2, 1, sx, sy - 2, 8);
    gg.addColorStop(0, `rgba(200,180,80,${glow * 0.4})`);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(sx - 8, sy - 10, 16, 16);

  // Ancient carving (greattree)
  } else if (d.kind === 'ancient_carving') {
    // Stone slab
    ctx.fillStyle = '#5a5a4a';
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy); ctx.lineTo(sx - 4, sy - 10); ctx.lineTo(sx + 4, sy - 10); ctx.lineTo(sx + 5, sy);
    ctx.closePath(); ctx.fill();
    // Carved runes
    ctx.strokeStyle = 'rgba(200,180,80,0.2)';
    ctx.lineWidth = 0.6;
    for (let r = 0; r < 3; r++) {
      const ry = sy - 3 - r * 2.5;
      const rw = 3 - r * 0.5;
      ctx.beginPath();
      ctx.moveTo(sx - rw, ry);
      ctx.lineTo(sx, ry + (hash(d.seed, r + 2000) % 3) - 1);
      ctx.lineTo(sx + rw, ry);
      ctx.stroke();
    }
    // Faint glow on runes
    const glow = Math.sin(t * 0.5 + d.seed) * 0.03 + 0.05;
    ctx.fillStyle = `rgba(200,180,80,${glow})`;
    ctx.beginPath(); ctx.ellipse(sx, sy - 5, 4, 5, 0, 0, PI2); ctx.fill();
  }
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
  const py = G.player?.y || 0;
  for (const d of envDecorations) {
    if (d.y < py) renderDecoration(d);
  }
}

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
// ============================================================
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

  _fogDensity = th === 'shadow' ? 0.85 : th === 'mushroom' ? 0.65 : th === 'underwater' ? 0.75 : th === 'crystal' ? 0.45 : 0.3;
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
      const h2 = hash(x * 7, y * 11);
      const h3 = hash(x * 13, y * 17);

      // Atmospheric distance haze
      const tileCX = x * TILE + TILE * 0.5;
      const tileCY = y * TILE + TILE * 0.5;
      const distFromCam = Math.sqrt((tileCX - camCX) ** 2 + (tileCY - camCY) ** 2);
      const hazeFactor = Math.min(distFromCam / 800, 0.15);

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
            ctx.beginPath(); ctx.ellipse(stX, stY, stR, stR * 0.55, hash(x + si, y) * 0.01, 0, PI2); ctx.fill();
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

        // Corner foam blobs (diagonal adjacency)
        if (adjUL !== undefined && adjUL !== 2) {
          ctx.fillStyle = `rgba(210,240,250,${foamBase * 0.4})`;
          ctx.beginPath(); ctx.arc(sx + 3, sy + 3, 3, 0, PI2); ctx.fill();
        }
        if (adjUR !== undefined && adjUR !== 2) {
          ctx.fillStyle = `rgba(210,240,250,${foamBase * 0.4})`;
          ctx.beginPath(); ctx.arc(sx + TILE - 3, sy + 3, 3, 0, PI2); ctx.fill();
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
            const fishT = G.time * (0.5 + fi * 0.2) + hash(x + fi, y) * 0.01;
            const fishX = sx + ((fishT * 20 + hash(x * 101 + fi, y) * 0.1) % (TILE + 10)) - 5;
            const fishY = sy + 6 + (hash(x * 103 + fi, y * 107) % 16);
            const fishDir = (hash(x * 109 + fi, y * 113) % 2) ? 1 : -1;
            const fishLen = 4 + (hash(x * 127 + fi, y * 131) % 4);
            const tailWag = Math.sin(G.time * 7 + hash(x, y) + fi * 2) * 2.5;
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
          const dfT = G.time * 2 + hash(x * 283, y * 293);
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
          const dbT = G.time * 0.25 + hash(x * 281, y * 283) * 0.01;
          const dbX = sx + ((dbT * 14) % TILE);
          const dbY = sy + 10 + (hash(x * 293, y * 307) % 14) + Math.sin(G.time * 1.0 + x) * 1.8;
          const dbRot = G.time * 0.3 + hash(x * 311, y * 313) * 0.01;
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
            const spx = sx + (hash(x * (139 + sk * 10), y * (149 + sk * 10)) % TILE);
            const spy = sy + (hash(x * (149 + sk * 10), y * (139 + sk * 10)) % TILE);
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
            const bubPhase = G.time * (1.5 + bi * 0.5) + hash(x + bi * 7, y) * 0.01;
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
          const lpRot = G.time * 0.05 + hash(x, y) * 0.01;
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
          const dfTime = G.time * 4 + hash(x * 2099, y * 2111) * 0.01;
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
          const fishT = G.time * 1.5 + hash(x * 2141, y * 2143) * 0.01;
          const fishPath = (fishT % 8) / 8;
          const fishX = sx + fishPath * TILE;
          const fishY = sy + TILE * 0.5 + Math.sin(fishPath * 6.28) * 6;
          const fishDir = Math.cos(fishPath * 6.28) > 0 ? 1 : -1;
          const fishWag = Math.sin(G.time * 8 + hash(x, y)) * 0.3;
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
          const wsSlide = Math.sin(G.time * 1.2 + hash(x, y) * 0.5) * 2;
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

      // Terrain normal-map simulation
      const vary = (n - 0.5) * 14;
      const nLeft = noiseAt(x - 1, y), nRight = noiseAt(x + 1, y);
      const nUp = noiseAt(x, y - 1), nDown = noiseAt(x, y + 1);
      const nDx = (nRight - nLeft) * 0.5;
      const nDy = (nDown - nUp) * 0.5;
      const normalLight = clamp(0.5 + nDx * LIGHT_DIR_X * 16 + nDy * LIGHT_DIR_Y * 16, 0.25, 1.0) * globalLight;
      const litR = clamp((baseR + vary) * normalLight, 0, 255) | 0;
      const litG = clamp((baseG + vary) * normalLight, 0, 255) | 0;
      const litB = clamp((baseB + vary) * normalLight, 0, 255) | 0;
      ctx.fillStyle = `rgb(${litR},${litG},${litB})`;
      ctx.fillRect(sx, sy, TILE + 1, TILE + 1);

      // Micro-texture noise overlay (3 layers)
      for (let bn = 0; bn < 3; bn++) {
        const bx = sx + (hash(x * (41 + bn * 7), y * (43 + bn * 11)) % TILE);
        const by = sy + (hash(x * (47 + bn * 11), y * (53 + bn * 7)) % TILE);
        const bumpN = noiseAt(x * 3 + bn, y * 3 + bn);
        const bumpAlpha = bumpN > 0.5 ? (bumpN - 0.5) * 0.09 : 0;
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
        const crAng = hash(x * 379, y * 383) * 0.001;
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

          ctx.strokeStyle = `rgba(${gR2},${gG3},${gB3},${tile === 5 ? 0.65 : 0.7})`;
          ctx.lineWidth = thickness;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          const midX1 = gx + sway * 0.15;
          const midY1 = gy - h * 0.33;
          const midX2 = gx + sway * 0.5;
          const midY2 = gy - h * 0.66;
          const tipX = gx + sway * 1.3;
          const tipY = gy - h;
          ctx.bezierCurveTo(midX1, midY1, midX2, midY2, tipX, tipY);
          ctx.stroke();

          // Drooping tip on tall blades
          if (h > 8) {
            ctx.strokeStyle = `rgba(${gR2},${gG3 + 12},${gB3},0.45)`;
            ctx.lineWidth = thickness * 0.45;
            ctx.beginPath(); ctx.moveTo(tipX, tipY);
            ctx.quadraticCurveTo(tipX + sway * 0.3, tipY + 0.5, tipX + sway * 0.5, tipY + 2.5);
            ctx.stroke();
          }

          // Tip highlight (catching light)
          if (g % 3 === 0) {
            ctx.fillStyle = `rgba(${gG3 + 60},${gG3 + 80},${gB3 + 30},0.2)`;
            ctx.beginPath(); ctx.arc(tipX, tipY, 0.6, 0, PI2); ctx.fill();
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
          const rAng = hash(x + r, y) * 0.01;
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
              const fsPhase = G.time * 2 + fs * 3 + hash(x + fs, y) * 0.01;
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
            const dlAng = hash(x * 829, y * 839) * 0.001;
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
            else if (mossDir === 'right') { mossCx = sx + TILE - ml * 2 - 1; mossCy = sy + (hash(x * 127, y * (131 + ml * 3)) % TILE); mossRx = 2 + ml * 0.5; mossRy = 3 + ml * 1.5; }
            else { mossCx = sx + (hash(x * (137 + ml * 11), y * 139) % TILE); mossCy = sy + TILE - ml * 2 - 1; mossRx = 4 + ml * 1.5; mossRy = 2 + ml * 0.5; }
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
          const rippleR = pdr * (0.5 + ((G.time * 0.5 + hash(x, y) * 0.01) % 1) * 0.5);
          const rippleAlpha = 0.08 * (1 - ((G.time * 0.5 + hash(x, y) * 0.01) % 1));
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
          const beeT = G.time * 3 + hash(x * 1223, y * 1229) * 0.01;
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
          const lbAng = G.time * 0.4 + hash(x * 1373, y * 1381) * 0.01;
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
            const snSlide = Math.sin(G.time * 0.3 + hash(x, y) * 0.01) * 0.5;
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
          const catWiggle = Math.sin(G.time * 4 + hash(x, y) * 0.01);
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
        const stoneCount = 9 + (h1 % 5);
        for (let s = 0; s < stoneCount; s++) {
          const stSeed = hash(x * 9 + s * 967, y * 17 + s * 971);
          const stX = sx + (stSeed % (TILE - 4)) + 2;
          const stY = sy + ((stSeed >> 8) % (TILE - 4)) + 2;
          const stRx = 2.2 + (hash(x + s * 977, y + s * 983) % 3);
          const stRy = 1.5 + (hash(x + s * 991, y + s * 997) % 2);
          const stAng = (hash(x * 1009 + s, y * 1013) % 100) * 0.0628;
          const stShade = (hash(x + s * 3, y + s * 7) % 24) - 12;

          // Stone shadow
          ctx.fillStyle = `rgba(0,0,0,0.16)`;
          ctx.beginPath(); ctx.ellipse(stX + 0.9, stY + 0.9, stRx, stRy, stAng, 0, PI2); ctx.fill();
          // Stone body with individual gradient
          const stoneGrad = ctx.createRadialGradient(stX - stRx * 0.3, stY - stRy * 0.25, stRx * 0.1, stX, stY, stRx);
          const stBright = s < stoneCount / 2 ? 18 : 6;
          stoneGrad.addColorStop(0, `rgb(${clamp(baseR + 30 + stShade + stBright, 0, 255)},${clamp(baseG + 25 + stShade + stBright, 0, 255)},${clamp(baseB + 20 + stShade, 0, 255)})`);
          stoneGrad.addColorStop(1, `rgb(${clamp(baseR + 10 + stShade, 0, 255)},${clamp(baseG + 8 + stShade, 0, 255)},${clamp(baseB + 5 + stShade, 0, 255)})`);
          ctx.fillStyle = stoneGrad;
          ctx.beginPath(); ctx.ellipse(stX, stY, stRx, stRy, stAng, 0, PI2); ctx.fill();
          // Top-left highlight
          ctx.fillStyle = `rgba(255,255,255,0.1)`;
          ctx.beginPath(); ctx.ellipse(stX - stRx * 0.25, stY - stRy * 0.25, stRx * 0.4, stRy * 0.35, stAng, 0, PI2); ctx.fill();
        }

        // Mortar gap shadows
        ctx.strokeStyle = `rgba(0,0,0,0.05)`;
        ctx.lineWidth = 0.5;
        for (let m = 0; m < 5; m++) {
          const mx = sx + (hash(x * 1019 + m, y * 1021) % TILE);
          const my = sy + (hash(x * 1031 + m, y * 1033) % TILE);
          ctx.beginPath(); ctx.arc(mx, my, 1, 0, PI2); ctx.stroke();
        }

        // Worn center
        ctx.fillStyle = `rgba(${clamp(baseR + 14, 0, 255)},${clamp(baseG + 12, 0, 255)},${clamp(baseB + 10, 0, 255)},0.08)`;
        ctx.beginPath(); ctx.ellipse(sx + TILE / 2, sy + TILE / 2, TILE * 0.3, TILE * 0.3, 0, 0, PI2); ctx.fill();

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
            const antPhase = G.time * 2 + ai * 2.5 + hash(x + ai, y) * 0.01;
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
          const runePulse = Math.sin(G.time * 1.5 + hash(x, y) * 0.1) * 0.5 + 0.5;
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
            const eyeBlink = Math.sin(G.time * 0.5 + hash(x, y));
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
          const btT = G.time * 1.5 + hash(x * 1063, y * 1069) * 0.01;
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
              const rpPhase = G.time * 3 + rp * 2 + hash(x + rp, y) * 0.01;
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
        for (let ss = 0; ss < 4; ss++) {
          ctx.fillStyle = `rgba(0,0,0,${0.13 - ss * 0.025})`;
          ctx.fillRect(sx + shadowOffX - ss, sy + TILE + ss, TILE + ss * 2, shadowOffY - ss * 2);
        }
      }
      if (showRight) {
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.fillRect(sx + TILE, sy + 2, shadowOffX, TILE - 2);
      }

      // ===== FRONT FACE =====
      if (showFront) {
        const faceGrad = ctx.createLinearGradient(sx, sy, sx, sy + TILE);
        faceGrad.addColorStop(0, `rgb(${clamp(wr + 10, 0, 255)},${clamp(wg + 10, 0, 255)},${clamp(wb + 10, 0, 255)})`);
        faceGrad.addColorStop(0.3, `rgb(${wr},${wg},${wb})`);
        faceGrad.addColorStop(0.8, `rgb(${clamp(wr - 15, 0, 255)},${clamp(wg - 15, 0, 255)},${clamp(wb - 15, 0, 255)})`);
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
            ctx.fillStyle = `rgba(255,255,255,0.05)`;
            ctx.fillRect(bx + 1, by + 1, bw - 2, 1);
            ctx.fillStyle = `rgba(0,0,0,0.06)`;
            ctx.fillRect(bx + 1, by + brickH - 1, bw - 2, 1);
            if (brickShade > 3) {
              ctx.fillStyle = `rgba(255,255,255,0.03)`;
              ctx.fillRect(bx + 1, by + 1, bw - 2, brickH - 2);
            } else if (brickShade < -3) {
              ctx.fillStyle = `rgba(0,0,0,0.03)`;
              ctx.fillRect(bx + 1, by + 1, bw - 2, brickH - 2);
            }
          }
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
        rightGrad.addColorStop(0, `rgb(${clamp(wr - 18, 0, 255)},${clamp(wg - 18, 0, 255)},${clamp(wb - 18, 0, 255)})`);
        rightGrad.addColorStop(1, `rgb(${clamp(wr - 42, 0, 255)},${clamp(wg - 42, 0, 255)},${clamp(wb - 42, 0, 255)})`);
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
        leftGrad.addColorStop(0, `rgb(${clamp(wr - 10, 0, 255)},${clamp(wg - 10, 0, 255)},${clamp(wb - 10, 0, 255)})`);
        leftGrad.addColorStop(1, `rgb(${clamp(wr - 30, 0, 255)},${clamp(wg - 30, 0, 255)},${clamp(wb - 30, 0, 255)})`);
        ctx.fillStyle = leftGrad;
        ctx.fillRect(sx - leftW, lTopY, leftW, lH);
      }

      // ===== CORNER BEVEL HIGHLIGHTS =====
      if (showFront) {
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.moveTo(sx, sy - WALL_HEIGHT);
        ctx.lineTo(sx + 4, sy - WALL_HEIGHT + 2);
        ctx.lineTo(sx, sy - WALL_HEIGHT + 4);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(sx + TILE, sy - WALL_HEIGHT);
        ctx.lineTo(sx + TILE - 4, sy - WALL_HEIGHT + 2);
        ctx.lineTo(sx + TILE, sy - WALL_HEIGHT + 4);
        ctx.closePath(); ctx.fill();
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
        const asGlow = Math.sin(G.time + hash(x, y) * 0.1) * 0.5 + 0.5;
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
        const gEyeA = 0.3 + Math.sin(G.time * 2 + hash(x, y)) * 0.15;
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
        const fFlicker = Math.sin(G.time * 15 + hash(x, y) * 10) * 0.3 + Math.sin(G.time * 7 + x) * 0.2;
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
          const dzPhase = G.time * 2 + dz * 1.5 + hash(x + dz, y) * 0.01;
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
        const banSway = Math.sin(G.time * 0.4 + hash(x, y)) * 1;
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

      const tiers = [[14, 4, '#3a3a3a'], [11, 5, '#4a4a4a'], [8, 4, '#555']];
      let tierY = sy + 6;
      for (const [tw, th2, col] of tiers) {
        const tg3 = ctx.createLinearGradient(sx - tw, tierY, sx + tw, tierY);
        tg3.addColorStop(0, col); tg3.addColorStop(0.5, `rgb(${parseInt(col.slice(1, 3), 16) + 20},${parseInt(col.slice(3, 5), 16) + 20},${parseInt(col.slice(5, 7), 16) + 20})`); tg3.addColorStop(1, col);
        ctx.fillStyle = tg3;
        ctx.fillRect(sx - tw, tierY - th2, tw * 2, th2);
        ctx.fillStyle = `rgb(${parseInt(col.slice(1, 3), 16) + 15},${parseInt(col.slice(3, 5), 16) + 15},${parseInt(col.slice(5, 7), 16) + 15})`;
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
      const rx = ((hash(i, 0) * 1000 + time * 80 + i * 37) % (w + 100)) - 50;
      const ry = ((hash(0, i) * 1000 + time * 300 + i * 73) % (h + 80)) - 40;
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
    grad.addColorStop(0.5, `rgba(${fc[0]},${fc[1]},${fc[2]},${0.06 * _fogDensity})`);
    grad.addColorStop(0.8, `rgba(${fc[0]},${fc[1]},${fc[2]},${0.15 * _fogDensity})`);
    grad.addColorStop(1, `rgba(${fc[0]},${fc[1]},${fc[2]},${0.25 * _fogDensity})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 2: Atmospheric Rayleigh scattering ---
  {
    const scatterAlpha = th === 'underwater' ? 0.06 : th === 'shadow' ? 0.04 : 0.02;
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
    grad.addColorStop(0.6, 'rgba(0,0,0,0)');
    grad.addColorStop(0.85, 'rgba(0,0,0,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Pass 4: Corner shadow intensification ---
  {
    const corners = [[0, 0], [w, 0], [0, h], [w, h]];
    for (const [cx2, cy2] of corners) {
      const g = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, h * 0.4);
      g.addColorStop(0, 'rgba(0,0,0,0.08)');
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
      const rayAlpha = 0.012 + Math.sin(time * 0.2 + r * 1.5) * 0.006;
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
      const cx2 = ((hash(i, 3) * 1000 + time * 15) % (w + 60)) - 30;
      const cy2 = ((hash(3, i) * 1000 + time * 10) % (h + 60)) - 30;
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
      const gx = (hash(i, Math.floor(time * 10)) * w * 3) % w;
      const gy = (hash(Math.floor(time * 10), i) * h * 3) % h;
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
      const ly = (hash(i, 7) * h * 2 + time * 8) % h;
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
    const dofAlpha = 0.008;
    ctx.globalAlpha = dofAlpha;
    ctx.drawImage(canvas, -1, -1, w + 2, h + 2);
    ctx.drawImage(canvas, 1, 1, w - 2, h - 2);
    ctx.globalAlpha = 1;
  }

  // --- Pass 18: Screen-space ambient occlusion ---
  {
    ctx.fillStyle = 'rgba(0,0,0,0.01)';
    ctx.fillRect(0, 0, w, 2);
    ctx.fillRect(0, 0, 2, h);
    ctx.fillRect(w - 2, 0, 2, h);
    ctx.fillRect(0, h - 2, w, 2);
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
      const angle = hash(i, 42) * PI2;
      const startR = 40 + hash(42, i) * 60;
      const endR = startR + 30 + hash(i, 43) * 40;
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
  const facing = p.dir;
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
  // Outer penumbra
  const outerShadow = ctx.createRadialGradient(4, 15, 2, 4, 15, 28 * shadowScale);
  outerShadow.addColorStop(0, 'rgba(0,0,0,0.12)');
  outerShadow.addColorStop(0.5, 'rgba(0,0,0,0.06)');
  outerShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = outerShadow;
  ctx.beginPath(); ctx.ellipse(4, 16, 28 * shadowScale, 11, 0.12, 0, PI2); ctx.fill();
  // Mid shadow
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(2.5, 13, 18 * shadowScale, 7, 0.06, 0, PI2); ctx.fill();
  // Core contact shadow
  const coreShadow = ctx.createRadialGradient(1, 11, 1, 1, 11, 13);
  coreShadow.addColorStop(0, 'rgba(0,0,0,0.42)');
  coreShadow.addColorStop(0.7, 'rgba(0,0,0,0.25)');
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
          const facetBright = 35 + hash(Math.floor(fx * 10), Math.floor(fy * 10)) * 65;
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

    // 2-layer shadow
    const shadowPulse = enraged ? 1 + Math.sin(time * 6) * 0.12 : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.ellipse(2, sz + 5 - bob, sz * 1.3 * shadowPulse, sz * 0.4, 0.05, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(1, sz + 2 - bob, sz * 0.9, sz * 0.28, 0, 0, PI2); ctx.fill();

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
  // Outer
  const outerS = ctx.createRadialGradient(6, sz + 12, 2, 6, sz + 12, sz * 1.8);
  outerS.addColorStop(0, 'rgba(0,0,0,0.12)');
  outerS.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = outerS;
  ctx.beginPath(); ctx.ellipse(6, sz + 12, sz * 1.8, sz * 0.6, 0.1, 0, PI2); ctx.fill();
  // Mid
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(3, sz + 7, sz * 1.3, sz * 0.45, 0.05, 0, PI2); ctx.fill();
  // Core
  const coreS = ctx.createRadialGradient(1, sz + 3, 1, 1, sz + 3, sz);
  coreS.addColorStop(0, 'rgba(0,0,0,0.45)');
  coreS.addColorStop(0.7, 'rgba(0,0,0,0.2)');
  coreS.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = coreS;
  ctx.beginPath(); ctx.ellipse(1, sz + 3, sz, sz * 0.35, 0, 0, PI2); ctx.fill();

  // Ground crack network
  if (phase2) {
    const crackIntensity = phase3 ? 0.6 : 0.3;
    ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},${crackIntensity})`;
    ctx.lineWidth = phase3 ? 1.5 : 0.8;
    for (let ci = 0; ci < 14; ci++) {
      const ca = ci * PI2 / 14 + hash(ci, 0) * 0.4;
      const crLen = sz * 1.2 + hash(ci, 1) * sz * 0.8;
      ctx.beginPath();
      let cx = 0, cy = sz + 3;
      ctx.moveTo(cx, cy);
      for (let seg = 0; seg < 5; seg++) {
        const t = (seg + 1) / 5;
        cx = Math.cos(ca) * crLen * t + (hash(ci, seg + 2) - 0.5) * 6;
        cy = sz + 3 + Math.sin(ca) * crLen * t * 0.3 + (hash(ci, seg + 7) - 0.5) * 4;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      // Branch cracks
      if (ci % 2 === 0) {
        const branchA = ca + (hash(ci, 20) - 0.5) * 1.2;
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
      const cx1 = -plateW * 0.3 + hash(pi, ci) * plateW * 0.6;
      const cy1 = -plateH * 0.3 + hash(pi, ci + 10) * plateH * 0.6;
      ctx.strokeStyle = `rgba(20,10,5,${0.3 + ci * 0.1})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(cx1, cy1);
      ctx.lineTo(cx1 + (hash(pi, ci + 20) - 0.5) * plateW * 0.5, cy1 + (hash(pi, ci + 30) - 0.5) * plateH * 0.5);
      ctx.stroke();
      // Glow through cracks
      if (phase2) {
        ctx.strokeStyle = `rgba(${ocR},${ocG},${ocB},${phase3 ? 0.4 : 0.15})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx1, cy1);
        ctx.lineTo(cx1 + (hash(pi, ci + 20) - 0.5) * plateW * 0.4, cy1 + (hash(pi, ci + 30) - 0.5) * plateH * 0.4);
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
      const rx = (hash(ri, 50) - 0.5) * sz * 1.4;
      const ry = (hash(ri, 51) - 0.5) * sz * 1.8;
      if (Math.hypot(rx, ry) < sz * 0.85) {
        ctx.fillStyle = `rgba(120,110,90,${0.1 + hash(ri, 52) * 0.1})`;
        ctx.beginPath(); ctx.arc(rx, ry, 2 + hash(ri, 53) * 3, 0, PI2); ctx.fill();
      }
    }
    // Gem deposits
    const gemColors = ['#ff4040', '#40ff40', '#4040ff', '#ffff40', '#ff40ff', '#40ffff'];
    for (let gi = 0; gi < 6; gi++) {
      const ga = gi * PI2 / 6 + 0.5;
      const gx = Math.cos(ga) * sz * 0.5;
      const gy = Math.sin(ga) * sz * 0.6;
      const gSize = 3 + hash(gi, 60) * 2;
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
      const sx2 = (hash(si, 70) - 0.5) * sz * 0.6;
      const sy2 = -sz * 0.7 + (hash(si, 71) - 0.5) * sz * 0.3;
      ctx.fillStyle = `rgba(255,200,255,${0.15 + Math.sin(time * 3 + si) * 0.05})`;
      ctx.beginPath(); ctx.arc(sx2, sy2, 2 + hash(si, 72), 0, PI2); ctx.fill();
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
      const cLen = sz * 0.5 + hash(ci, 80) * sz * 0.3;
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
      const dx = (hash(di, 90) - 0.5) * sz * 2;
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

let _hudLastCoins = 0;
let _hudCoinSparkle = 0;
let _hudAreaNameTimer = 0;
let _hudLastAreaId = null;
let _hudDamageFlash = 0;
let _hudLastHp = -1;
let _hudHealGlow = 0;
let _victoryFireworks = [];
let _hudNotifSlide = [];
let _hudChargeReady = 0;
let _hudMinimapExplored = {};
let _hudBossDmgChunk = 0;
let _hudBossLastHp = -1;
let _hudDialogueCharIdx = 0;
let _hudDialogueLastLine = '';
let _hudDialoguePauseTimer = 0;
let _gameOverCracks = [];
let _gameOverEmbers = [];
let _victoryStars = [];
let _victoryConfetti = [];

// ============================================================
// drawPanel — 5-layer 3D panel with bevels, crosshatch, aging
// ============================================================
function drawPanel(x, y, w, h, borderColor, bgColor) {
  // Layer 1: multi-pass outer shadow (5 layers for ultra soft edge)
  for (let si = 5; si >= 1; si--) {
    ctx.fillStyle = `rgba(0,0,0,${0.06 * si})`;
    ctx.fillRect(x + si * 0.8 + 1, y + si * 0.8 + 1, w + (5 - si) * 0.5, h + (5 - si) * 0.5);
  }

  // Layer 2: Main fill gradient with parchment undertone
  const bg = ctx.createLinearGradient(x, y, x + w * 0.15, y + h);
  if (bgColor) {
    ctx.fillStyle = bgColor;
  } else {
    bg.addColorStop(0, 'rgba(22,16,8,0.93)');
    bg.addColorStop(0.15, 'rgba(16,12,6,0.95)');
    bg.addColorStop(0.4, 'rgba(12,9,5,0.96)');
    bg.addColorStop(0.6, 'rgba(10,8,4,0.96)');
    bg.addColorStop(0.85, 'rgba(14,10,6,0.95)');
    bg.addColorStop(1, 'rgba(18,13,7,0.93)');
    ctx.fillStyle = bg;
  }
  ctx.fillRect(x, y, w, h);

  // Subtle diagonal crosshatch texture (double-pass for X pattern)
  ctx.strokeStyle = 'rgba(80,60,30,0.025)';
  ctx.lineWidth = 0.4;
  for (let tx = x - h; tx < x + w + h; tx += 6) {
    ctx.beginPath(); ctx.moveTo(tx, y); ctx.lineTo(tx + h, y + h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tx + h, y); ctx.lineTo(tx, y + h); ctx.stroke();
  }

  // Parchment aging noise spots
  ctx.fillStyle = 'rgba(60,45,25,0.04)';
  for (let si = 0; si < Math.floor(w * h / 200); si++) {
    const sx = x + 4 + ((si * 83 + 17) % (w - 8));
    const sy = y + 4 + ((si * 59 + 31) % (h - 8));
    const sr = 1.5 + (si % 3) * 1.2;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, PI2); ctx.fill();
  }

  // Layer 3: Outer dark frame (thick)
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 2.8;
  ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);

  // Layer 4: Mid bevel (raised edge — per-edge lighting)
  const bc = borderColor || '#8a7a5a';
  // Top edge (bright)
  ctx.strokeStyle = lightenColor(bc, 25);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x + 1, y + 1.5); ctx.lineTo(x + w - 1, y + 1.5); ctx.stroke();
  // Left edge (bright)
  ctx.beginPath(); ctx.moveTo(x + 1.5, y + 1); ctx.lineTo(x + 1.5, y + h - 1); ctx.stroke();
  // Bottom edge (dark)
  ctx.strokeStyle = lightenColor(bc, -25);
  ctx.beginPath(); ctx.moveTo(x + 1, y + h - 1.5); ctx.lineTo(x + w - 1, y + h - 1.5); ctx.stroke();
  // Right edge (dark)
  ctx.beginPath(); ctx.moveTo(x + w - 1.5, y + 1); ctx.lineTo(x + w - 1.5, y + h - 1); ctx.stroke();

  // Layer 5: Inner light bevel (top-left highlight, bottom-right shadow)
  ctx.strokeStyle = 'rgba(255,240,200,0.07)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + 3, y + h - 3);
  ctx.lineTo(x + 3, y + 3);
  ctx.lineTo(x + w - 3, y + 3);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.moveTo(x + w - 3, y + 3);
  ctx.lineTo(x + w - 3, y + h - 3);
  ctx.lineTo(x + 3, y + h - 3);
  ctx.stroke();

  // Inner top shadow
  const innerShadow = ctx.createLinearGradient(x, y, x, y + 8);
  innerShadow.addColorStop(0, 'rgba(0,0,0,0.15)');
  innerShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerShadow;
  ctx.fillRect(x + 3, y + 3, w - 6, 8);

  // Inner bottom highlight
  const innerHighlight = ctx.createLinearGradient(x, y + h - 6, x, y + h);
  innerHighlight.addColorStop(0, 'rgba(255,240,200,0)');
  innerHighlight.addColorStop(1, 'rgba(255,240,200,0.02)');
  ctx.fillStyle = innerHighlight;
  ctx.fillRect(x + 3, y + h - 6, w - 6, 4);

  // Corner ornament diamonds (3D metallic with highlight + shadow)
  const corners = [[x + 5, y + 5], [x + w - 5, y + 5], [x + 5, y + h - 5], [x + w - 5, y + h - 5]];
  for (const [cx2, cy2] of corners) {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.moveTo(cx2 + 1, cy2 - 2.5); ctx.lineTo(cx2 + 3.5, cy2 + 1);
    ctx.lineTo(cx2 + 1, cy2 + 3.5); ctx.lineTo(cx2 - 1.5, cy2 + 1);
    ctx.closePath(); ctx.fill();
    // Diamond body
    const dg = ctx.createRadialGradient(cx2 - 0.5, cy2 - 0.5, 0, cx2, cy2, 3);
    dg.addColorStop(0, '#d8c880');
    dg.addColorStop(0.4, '#b89850');
    dg.addColorStop(1, '#6a5020');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.moveTo(cx2, cy2 - 3); ctx.lineTo(cx2 + 3, cy2);
    ctx.lineTo(cx2, cy2 + 3); ctx.lineTo(cx2 - 3, cy2);
    ctx.closePath(); ctx.fill();
    // Specular
    ctx.fillStyle = 'rgba(255,250,200,0.65)';
    ctx.beginPath();
    ctx.moveTo(cx2, cy2 - 2.5); ctx.lineTo(cx2 + 1.5, cy2 - 0.5);
    ctx.lineTo(cx2, cy2); ctx.lineTo(cx2 - 1.5, cy2 - 0.5);
    ctx.closePath(); ctx.fill();
  }
}

// ============================================================
// drawOrnateFrame — 7-layer frame with wood grain, golden brackets,
// theme vines with leaves/flowers/tendrils, rivets, moth, parchment
// ============================================================
function drawOrnateFrame(x, y, w, h, theme) {
  const t = G.time;

  // Layer 1: Deep outer shadow (double-pass soft)
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(x + 5, y + 5, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x + 3, y + 3, w + 2, h + 2);

  // Layer 2: Main panel background with aged parchment
  const bg = ctx.createLinearGradient(x, y, x + w * 0.2, y + h);
  bg.addColorStop(0, 'rgba(32,24,14,0.97)');
  bg.addColorStop(0.12, 'rgba(28,20,11,0.98)');
  bg.addColorStop(0.35, 'rgba(24,17,9,0.98)');
  bg.addColorStop(0.55, 'rgba(22,15,8,0.98)');
  bg.addColorStop(0.75, 'rgba(24,17,9,0.98)');
  bg.addColorStop(0.9, 'rgba(28,20,11,0.98)');
  bg.addColorStop(1, 'rgba(30,22,13,0.97)');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Parchment fiber texture (wavy horizontal lines)
  ctx.strokeStyle = 'rgba(100,80,50,0.035)';
  ctx.lineWidth = 0.6;
  for (let yy = y + 10; yy < y + h - 8; yy += 3.5) {
    ctx.beginPath();
    ctx.moveTo(x + 8, yy);
    for (let xx = x + 8; xx < x + w - 8; xx += 8) {
      ctx.lineTo(xx, yy + Math.sin(xx * 0.2 + yy * 0.12) * 0.6);
    }
    ctx.stroke();
  }
  // Vertical fibers too (fainter)
  ctx.strokeStyle = 'rgba(100,80,50,0.015)';
  for (let xx = x + 12; xx < x + w - 10; xx += 5) {
    ctx.beginPath();
    ctx.moveTo(xx, y + 8);
    for (let yy = y + 8; yy < y + h - 8; yy += 10) {
      ctx.lineTo(xx + Math.sin(yy * 0.15 + xx * 0.1) * 0.4, yy);
    }
    ctx.stroke();
  }

  // Age spots and stains
  ctx.fillStyle = 'rgba(60,45,25,0.045)';
  for (let si = 0; si < 18; si++) {
    const sx = x + 15 + ((si * 83 + 17) % Math.max(1, w - 30));
    const sy = y + 15 + ((si * 59 + 31) % Math.max(1, h - 30));
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3 + (si % 4) * 2.5, 2 + (si % 3) * 1.5, si * 0.6, 0, PI2);
    ctx.fill();
  }
  // Coffee stain ring (faint, random position based on hash)
  const coffeeX = x + w * 0.65, coffeeY = y + h * 0.4;
  ctx.strokeStyle = 'rgba(70,50,25,0.025)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(coffeeX, coffeeY, 15, 0, PI2); ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(coffeeX, coffeeY, 13, 0.5, 4); ctx.stroke();

  // Fold lines (diagonal creases)
  ctx.strokeStyle = 'rgba(0,0,0,0.015)';
  ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(x + w * 0.33, y); ctx.lineTo(x + w * 0.33, y + h); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y + h * 0.5); ctx.lineTo(x + w, y + h * 0.5); ctx.stroke();

  // Layer 3: Seven-layer border system
  // Outermost: thick dark wood
  ctx.strokeStyle = '#0e0704';
  ctx.lineWidth = 6;
  ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
  // Dark wood second
  ctx.strokeStyle = '#1a0e06';
  ctx.lineWidth = 4.5;
  ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
  // Dark wood third
  ctx.strokeStyle = '#2a1a0c';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  // Mid: warm wood
  ctx.strokeStyle = '#5a4020';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  // Gold accent
  ctx.strokeStyle = '#a89060';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  // Inner gold accent (thinner)
  ctx.strokeStyle = '#8a7040';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x + 5.5, y + 5.5, w - 11, h - 11);
  // Inner glow
  ctx.strokeStyle = 'rgba(200,180,120,0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 7, y + 7, w - 14, h - 14);

  // Wood grain texture on each frame edge (curved lines)
  ctx.strokeStyle = 'rgba(70,50,25,0.12)';
  ctx.lineWidth = 0.4;
  // Top edge grain
  for (let g = 0; g < 4; g++) {
    const gy = y - 2 + g * 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 10, gy);
    for (let gx = x + 10; gx < x + w - 10; gx += 5) {
      ctx.lineTo(gx, gy + Math.sin(gx * 0.08 + g * 2.1) * 0.6 + Math.sin(gx * 0.22 + g * 0.5) * 0.3);
    }
    ctx.stroke();
  }
  // Bottom edge grain
  for (let g = 0; g < 4; g++) {
    const gy = y + h - 2 + g * 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 10, gy);
    for (let gx = x + 10; gx < x + w - 10; gx += 5) {
      ctx.lineTo(gx, gy + Math.sin(gx * 0.09 + g * 1.8 + 3) * 0.6);
    }
    ctx.stroke();
  }
  // Left edge grain
  for (let g = 0; g < 4; g++) {
    const gx = x - 2 + g * 1.2;
    ctx.beginPath();
    ctx.moveTo(gx, y + 10);
    for (let gy = y + 10; gy < y + h - 10; gy += 5) {
      ctx.lineTo(gx + Math.sin(gy * 0.08 + g * 2.3) * 0.6, gy);
    }
    ctx.stroke();
  }
  // Right edge grain
  for (let g = 0; g < 4; g++) {
    const gx = x + w - 2 + g * 1.2;
    ctx.beginPath();
    ctx.moveTo(gx, y + 10);
    for (let gy = y + 10; gy < y + h - 10; gy += 5) {
      ctx.lineTo(gx + Math.sin(gy * 0.09 + g * 1.7 + 2) * 0.6, gy);
    }
    ctx.stroke();
  }

  // Top highlight edge (glow)
  const topGlow = ctx.createLinearGradient(x, y, x, y + 14);
  topGlow.addColorStop(0, 'rgba(255,240,200,0.055)');
  topGlow.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(x + 7, y + 7, w - 14, 14);

  // Layer 4: Golden corner brackets (L-shaped with filigree)
  const bracketLen = Math.min(24, w * 0.1, h * 0.1);
  const bw2 = 2.5;
  // Bracket shadow
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = bw2 + 1;
  const bracketCorners = [
    [x + 5, y + 5, 1, 1],
    [x + w - 5, y + 5, -1, 1],
    [x + 5, y + h - 5, 1, -1],
    [x + w - 5, y + h - 5, -1, -1]
  ];
  for (const [bx2, by2, dx, dy] of bracketCorners) {
    ctx.beginPath();
    ctx.moveTo(bx2, by2 + dy * bracketLen);
    ctx.lineTo(bx2, by2);
    ctx.lineTo(bx2 + dx * bracketLen, by2);
    ctx.stroke();
  }
  // Bracket body (gold gradient)
  for (const [bx2, by2, dx, dy] of bracketCorners) {
    const bg2 = ctx.createLinearGradient(bx2, by2, bx2 + dx * bracketLen, by2 + dy * bracketLen);
    bg2.addColorStop(0, '#e8c870');
    bg2.addColorStop(0.5, '#c8a850');
    bg2.addColorStop(1, '#a88830');
    ctx.strokeStyle = bg2;
    ctx.lineWidth = bw2;
    ctx.beginPath();
    ctx.moveTo(bx2, by2 + dy * bracketLen);
    ctx.lineTo(bx2, by2);
    ctx.lineTo(bx2 + dx * bracketLen, by2);
    ctx.stroke();
    // Filigree curl at bracket ends
    ctx.strokeStyle = '#c8a850';
    ctx.lineWidth = 0.8;
    // Horizontal end curl
    const hx = bx2 + dx * bracketLen;
    ctx.beginPath();
    ctx.arc(hx, by2 + dy * 3, 3, dy > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, dy > 0 ? 0 : Math.PI, dx < 0);
    ctx.stroke();
    // Vertical end curl
    const vy = by2 + dy * bracketLen;
    ctx.beginPath();
    ctx.arc(bx2 + dx * 3, vy, 3, dx > 0 ? Math.PI : 0, dx > 0 ? Math.PI * 1.5 : -Math.PI * 0.5, dy < 0);
    ctx.stroke();
  }

  // Corner ornament jewels (larger, more detailed)
  for (const [bx2, by2] of bracketCorners) {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(bx2 + 1, by2 + 1.5, 6, 0, PI2); ctx.fill();
    // Outer ring
    ctx.strokeStyle = '#8a7040';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(bx2, by2, 6.5, 0, PI2); ctx.stroke();
    // Inner fill
    const og = ctx.createRadialGradient(bx2 - 1.5, by2 - 1.5, 0, bx2, by2, 5);
    og.addColorStop(0, '#eed890');
    og.addColorStop(0.3, '#d8c880');
    og.addColorStop(0.6, '#b89850');
    og.addColorStop(1, '#6a5020');
    ctx.fillStyle = og;
    ctx.beginPath(); ctx.arc(bx2, by2, 5, 0, PI2); ctx.fill();
    // Inner bevel
    ctx.strokeStyle = 'rgba(255,240,180,0.2)';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(bx2, by2, 3.5, -0.5, Math.PI + 0.5); ctx.stroke();
    // Specular highlight
    ctx.fillStyle = 'rgba(255,250,200,0.6)';
    ctx.beginPath(); ctx.arc(bx2 - 1.5, by2 - 2, 1.6, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.arc(bx2 - 1.8, by2 - 2.3, 0.7, 0, PI2); ctx.fill();
  }

  // Rivet/nail details along edges
  for (let nx = x + 22; nx < x + w - 22; nx += 20) {
    for (const ny of [y + 1.5, y + h - 1.5]) {
      ctx.fillStyle = '#3a2a14';
      ctx.beginPath(); ctx.arc(nx, ny, 1.4, 0, PI2); ctx.fill();
      ctx.fillStyle = '#7a6a4a';
      ctx.beginPath(); ctx.arc(nx - 0.3, ny - 0.3, 0.8, 0, PI2); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.3)';
      ctx.beginPath(); ctx.arc(nx - 0.5, ny - 0.5, 0.35, 0, PI2); ctx.fill();
    }
  }
  for (let ny = y + 22; ny < y + h - 22; ny += 20) {
    for (const nx of [x + 1.5, x + w - 1.5]) {
      ctx.fillStyle = '#3a2a14';
      ctx.beginPath(); ctx.arc(nx, ny, 1.4, 0, PI2); ctx.fill();
      ctx.fillStyle = '#7a6a4a';
      ctx.beginPath(); ctx.arc(nx - 0.3, ny - 0.3, 0.8, 0, PI2); ctx.fill();
    }
  }

  // Layer 5: Theme-colored vine tendrils with detailed leaves, flowers, curling tendrils
  const themeAccent = theme === 'mushroom' ? [140, 60, 120] :
                      theme === 'crystal' ? [70, 160, 200] :
                      theme === 'underwater' ? [50, 120, 160] :
                      theme === 'shadow' ? [90, 70, 120] :
                      theme === 'treetop' ? [80, 130, 50] :
                      theme === 'hill' ? [100, 120, 60] :
                      theme === 'desert' ? [140, 120, 60] :
                      theme === 'greattree' ? [90, 110, 50] : [60, 100, 45];
  const [vr, vg, vb] = themeAccent;

  // Draw vine on each edge
  const edges = [
    { start: [x + 18, y + 2.5], end: [x + w - 18, y + 2.5], axis: 'x', side: 'top' },
    { start: [x + 18, y + h - 2.5], end: [x + w - 18, y + h - 2.5], axis: 'x', side: 'bottom' },
    { start: [x + 2.5, y + 18], end: [x + 2.5, y + h - 18], axis: 'y', side: 'left' },
    { start: [x + w - 2.5, y + 18], end: [x + w - 2.5, y + h - 18], axis: 'y', side: 'right' },
  ];

  for (const edge of edges) {
    const isHoriz = edge.axis === 'x';
    const vineLen = isHoriz ? (edge.end[0] - edge.start[0]) : (edge.end[1] - edge.start[1]);
    const steps = Math.floor(vineLen / 6);

    // Main vine curve
    ctx.strokeStyle = `rgba(${vr},${vg},${vb},0.35)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(edge.start[0], edge.start[1]);
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      let px, py;
      if (isHoriz) {
        px = edge.start[0] + frac * vineLen;
        py = edge.start[1] + Math.sin(px * 0.07 + t * 0.4) * 2.5 + Math.sin(px * 0.18 + t * 0.2) * 0.8;
      } else {
        py = edge.start[1] + frac * vineLen;
        px = edge.start[0] + Math.sin(py * 0.07 + t * 0.3) * 2 + Math.sin(py * 0.16 + t * 0.25) * 0.6;
      }
      ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Secondary vine (thinner, slightly offset)
    ctx.strokeStyle = `rgba(${Math.min(255, vr + 20)},${Math.min(255, vg + 15)},${Math.min(255, vb + 10)},0.15)`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(edge.start[0] + (isHoriz ? 5 : 0), edge.start[1] + (isHoriz ? 0 : 5));
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      let px, py;
      if (isHoriz) {
        px = edge.start[0] + frac * vineLen + 5;
        py = edge.start[1] + 1.5 + Math.sin(px * 0.09 + t * 0.5 + 1) * 2;
      } else {
        py = edge.start[1] + frac * vineLen + 5;
        px = edge.start[0] + 1.5 + Math.sin(py * 0.09 + t * 0.35 + 1) * 1.6;
      }
      ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Leaves (alternating sides, detailed with stem + blade + midrib)
    const leafCount = Math.floor(vineLen / 14);
    for (let li = 0; li < leafCount; li++) {
      const frac = (li + 0.5) / leafCount;
      let lx, ly;
      if (isHoriz) {
        lx = edge.start[0] + frac * vineLen;
        ly = edge.start[1] + Math.sin(lx * 0.07 + t * 0.4) * 2.5;
      } else {
        ly = edge.start[1] + frac * vineLen;
        lx = edge.start[0] + Math.sin(ly * 0.07 + t * 0.3) * 2;
      }
      const leafSide = li % 2 === 0 ? -1 : 1;
      const leafAngle = isHoriz
        ? (leafSide * 0.6 + Math.sin(lx * 0.12 + t * 0.6) * 0.35)
        : (Math.PI / 2 + leafSide * 0.6 + Math.sin(ly * 0.1 + t * 0.5) * 0.35);
      const leafSize = 3.5 + Math.sin(li * 1.7) * 1.5;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(leafAngle);

      // Leaf stem
      ctx.strokeStyle = `rgba(${vr},${vg},${vb},0.25)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(leafSize * leafSide, 0); ctx.stroke();

      // Leaf blade
      ctx.fillStyle = `rgba(${vr},${vg},${vb},${0.18 + Math.sin(t + li) * 0.05})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(leafSize * 0.4 * leafSide, -leafSize * 0.5, leafSize * leafSide, 0);
      ctx.quadraticCurveTo(leafSize * 0.4 * leafSide, leafSize * 0.5, 0, 0);
      ctx.fill();

      // Midrib
      ctx.strokeStyle = `rgba(${Math.min(255, vr + 30)},${Math.min(255, vg + 25)},${Math.min(255, vb + 15)},0.12)`;
      ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(leafSize * 0.8 * leafSide, 0); ctx.stroke();

      // Side veins
      ctx.strokeStyle = `rgba(${Math.min(255, vr + 20)},${Math.min(255, vg + 15)},${Math.min(255, vb + 10)},0.06)`;
      for (let vi = 1; vi <= 3; vi++) {
        const vfrac = vi * 0.25;
        const vx = leafSize * vfrac * leafSide;
        ctx.beginPath();
        ctx.moveTo(vx, 0);
        ctx.lineTo(vx + leafSize * 0.15 * leafSide, -leafSize * 0.2 * (1 - vfrac * 0.3));
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(vx, 0);
        ctx.lineTo(vx + leafSize * 0.15 * leafSide, leafSize * 0.2 * (1 - vfrac * 0.3));
        ctx.stroke();
      }

      ctx.restore();
    }

    // Flowers at intervals
    const flowerCount = Math.max(2, Math.floor(vineLen / 50));
    for (let fi = 0; fi < flowerCount; fi++) {
      const frac = (fi + 0.3) / flowerCount;
      let fx, fy;
      if (isHoriz) {
        fx = edge.start[0] + frac * vineLen;
        fy = edge.start[1] + Math.sin(fx * 0.07 + t * 0.4) * 2.5;
      } else {
        fy = edge.start[1] + frac * vineLen;
        fx = edge.start[0] + Math.sin(fy * 0.07 + t * 0.3) * 2;
      }
      const fPulse = 0.6 + Math.sin(t * 2 + fi * 1.5) * 0.4;
      const petalR = 2.5 + Math.sin(fi * 2.3) * 0.8;

      // Petals (5 teardrop shapes)
      for (let pi = 0; pi < 5; pi++) {
        const pa = pi * PI2 / 5 + t * 0.3 + fi;
        const ppx = fx + Math.cos(pa) * petalR;
        const ppy = fy + Math.sin(pa) * petalR;
        ctx.fillStyle = `rgba(${Math.min(255, vr + 60)},${Math.min(255, vg + 40)},${Math.min(255, vb + 60)},${0.2 * fPulse})`;
        ctx.beginPath();
        ctx.ellipse(ppx, ppy, petalR * 0.6, petalR * 0.3, pa, 0, PI2);
        ctx.fill();
      }
      // Flower center
      ctx.fillStyle = `rgba(255,220,100,${0.35 * fPulse})`;
      ctx.beginPath(); ctx.arc(fx, fy, 1.5, 0, PI2); ctx.fill();
      // Pollen dots
      ctx.fillStyle = `rgba(255,240,150,${0.2 * fPulse})`;
      ctx.beginPath(); ctx.arc(fx - 0.5, fy - 0.5, 0.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(fx + 0.5, fy + 0.3, 0.4, 0, PI2); ctx.fill();

      // Flower glow
      const fGlow = ctx.createRadialGradient(fx, fy, 0, fx, fy, 8);
      fGlow.addColorStop(0, `rgba(${Math.min(255, vr + 80)},${Math.min(255, vg + 60)},${Math.min(255, vb + 80)},${0.04 * fPulse})`);
      fGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fGlow;
      ctx.fillRect(fx - 8, fy - 8, 16, 16);
    }

    // Curling tendrils
    const tendrilCount = Math.max(1, Math.floor(vineLen / 35));
    for (let ti = 0; ti < tendrilCount; ti++) {
      const frac = (ti + 0.6) / tendrilCount;
      let tx2, ty2;
      if (isHoriz) {
        tx2 = edge.start[0] + frac * vineLen;
        ty2 = edge.start[1] + Math.sin(tx2 * 0.07 + t * 0.4) * 2.5;
      } else {
        ty2 = edge.start[1] + frac * vineLen;
        tx2 = edge.start[0] + Math.sin(ty2 * 0.07 + t * 0.3) * 2;
      }
      const tDir = ti % 2 === 0 ? 1 : -1;
      ctx.strokeStyle = `rgba(${vr},${vg},${vb},0.15)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(tx2, ty2);
      const curlR = 4 + Math.sin(ti * 3.1) * 2;
      for (let ca = 0; ca < Math.PI * 2.5; ca += 0.3) {
        const cr = curlR * (1 - ca / (Math.PI * 3));
        if (isHoriz) {
          ctx.lineTo(tx2 + ca * 1.5 * tDir, ty2 + Math.sin(ca) * cr * tDir);
        } else {
          ctx.lineTo(tx2 + Math.sin(ca) * cr * tDir, ty2 + ca * 1.5 * tDir);
        }
      }
      ctx.stroke();
    }
  }

  // Moth/butterfly near one of the flowers (animated)
  const mothPhase = Math.sin(t * 1.5) * 0.5 + 0.5;
  const mothX = x + w * 0.7 + Math.sin(t * 0.8) * 8;
  const mothY = y + 6 + Math.cos(t * 1.1) * 4;
  const wingFlap = Math.sin(t * 12) * 0.6;
  ctx.fillStyle = `rgba(${Math.min(255, vr + 80)},${Math.min(255, vg + 60)},${Math.min(255, vb + 80)},${0.15 * mothPhase})`;
  ctx.save();
  ctx.translate(mothX, mothY);
  // Left wing
  ctx.beginPath();
  ctx.ellipse(-2, 0, 3, 2 * Math.abs(Math.cos(wingFlap)), wingFlap * 0.3, 0, PI2);
  ctx.fill();
  // Right wing
  ctx.beginPath();
  ctx.ellipse(2, 0, 3, 2 * Math.abs(Math.cos(wingFlap)), -wingFlap * 0.3, 0, PI2);
  ctx.fill();
  // Body
  ctx.fillStyle = `rgba(${vr},${vg},${vb},0.2)`;
  ctx.fillRect(-0.5, -1.5, 1, 3);
  ctx.restore();

  // Inner glow (subtle radial near center, theme-tinted)
  const innerGlow = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) * 0.5);
  innerGlow.addColorStop(0, `rgba(${vr},${vg},${vb},0.018)`);
  innerGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerGlow;
  ctx.fillRect(x + 7, y + 7, w - 14, h - 14);
}

// ============================================================
// drawGemIcon — Full 3D diamond-cut gem with facets, refraction,
// specular starburst, orbiting sparkle, glow halo, gold prong mount
// ============================================================
function drawGemIcon(x, y, r, color, t) {
  const shimmer = Math.sin(t * 3 + x * 0.1) * 0.15 + 0.85;
  const pulse = Math.sin(t * 2 + x * 0.05) * 0.08 + 0.92;

  // Glow halo (3-layer for ultra-soft)
  for (let gl = 3; gl >= 1; gl--) {
    const glow = ctx.createRadialGradient(x, y, r * 0.1, x, y, r * (2 + gl));
    glow.addColorStop(0, `${color}${Math.floor(30 / gl).toString(16).padStart(2, '0')}`);
    glow.addColorStop(0.5, `${color}${Math.floor(15 / gl).toString(16).padStart(2, '0')}`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r * (2 + gl), y - r * (2 + gl), r * (4 + gl * 2), r * (4 + gl * 2));
  }

  // Ground shadow (3D)
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 1, y + r * 0.8, r * 0.9, r * 0.22, 0, 0, PI2); ctx.fill();

  // Gold prong mount (optional setting — 4 prongs)
  ctx.strokeStyle = '#a89040';
  ctx.lineWidth = 1;
  for (let pi = 0; pi < 4; pi++) {
    const pa = pi * PI2 / 4 + Math.PI / 4;
    const px = x + Math.cos(pa) * r * 0.85;
    const py = y + Math.sin(pa) * r * 0.85;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(x + Math.cos(pa) * r * 0.5, y + Math.sin(pa) * r * 0.5);
    ctx.stroke();
    // Prong tip
    ctx.fillStyle = '#c8a860';
    ctx.beginPath(); ctx.arc(px, py, 0.8, 0, PI2); ctx.fill();
  }

  // Gem body — full faceted diamond
  const rr = r * pulse;
  // Pavilion (bottom darker wedges)
  const pavColor = lightenColor(color, -40);
  ctx.fillStyle = pavColor;
  ctx.beginPath();
  ctx.moveTo(x - rr * 0.5, y + rr * 0.15);
  ctx.lineTo(x, y + rr * 1.1);
  ctx.lineTo(x + rr * 0.5, y + rr * 0.15);
  ctx.closePath();
  ctx.fill();
  // Pavilion side facets
  ctx.fillStyle = lightenColor(color, -30);
  ctx.beginPath();
  ctx.moveTo(x - rr * 0.9, y);
  ctx.lineTo(x, y + rr * 1.1);
  ctx.lineTo(x - rr * 0.5, y + rr * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lightenColor(color, -35);
  ctx.beginPath();
  ctx.moveTo(x + rr * 0.9, y);
  ctx.lineTo(x, y + rr * 1.1);
  ctx.lineTo(x + rr * 0.5, y + rr * 0.15);
  ctx.closePath();
  ctx.fill();

  // Crown (top brighter facets)
  // Main gradient fill
  const ig = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.35, rr * 0.08, x, y, rr);
  ig.addColorStop(0, '#fff');
  ig.addColorStop(0.12, lightenColor(color, 65));
  ig.addColorStop(0.3, lightenColor(color, 35));
  ig.addColorStop(0.55, lightenColor(color, 10));
  ig.addColorStop(0.8, color);
  ig.addColorStop(1, lightenColor(color, -45));
  ctx.fillStyle = ig;
  // Crown shape (hexagonal top)
  ctx.beginPath();
  ctx.moveTo(x, y - rr);
  ctx.lineTo(x + rr * 0.6, y - rr * 0.5);
  ctx.lineTo(x + rr * 0.9, y);
  ctx.lineTo(x + rr * 0.5, y + rr * 0.15);
  ctx.lineTo(x - rr * 0.5, y + rr * 0.15);
  ctx.lineTo(x - rr * 0.9, y);
  ctx.lineTo(x - rr * 0.6, y - rr * 0.5);
  ctx.closePath();
  ctx.fill();

  // Table facet (top flat — brightest)
  ctx.fillStyle = `rgba(255,255,255,${0.12 * shimmer})`;
  ctx.beginPath();
  ctx.moveTo(x - rr * 0.35, y - rr * 0.55);
  ctx.lineTo(x + rr * 0.35, y - rr * 0.55);
  ctx.lineTo(x + rr * 0.5, y - rr * 0.2);
  ctx.lineTo(x - rr * 0.5, y - rr * 0.2);
  ctx.closePath();
  ctx.fill();

  // Girdle (thin dark line at middle)
  ctx.strokeStyle = `rgba(0,0,0,${0.25 * shimmer})`;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x - rr * 0.9, y);
  ctx.lineTo(x - rr * 0.6, y - rr * 0.5);
  ctx.lineTo(x, y - rr);
  ctx.lineTo(x + rr * 0.6, y - rr * 0.5);
  ctx.lineTo(x + rr * 0.9, y);
  ctx.stroke();

  // Internal facet lines
  ctx.strokeStyle = `rgba(255,255,255,${0.1 * shimmer})`;
  ctx.lineWidth = 0.4;
  ctx.beginPath(); ctx.moveTo(x, y - rr); ctx.lineTo(x, y + rr * 1.1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - rr); ctx.lineTo(x - rr * 0.5, y + rr * 0.15); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - rr); ctx.lineTo(x + rr * 0.5, y + rr * 0.15); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - rr * 0.9, y); ctx.lineTo(x + rr * 0.9, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - rr * 0.6, y - rr * 0.5); ctx.lineTo(x + rr * 0.5, y + rr * 0.15); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + rr * 0.6, y - rr * 0.5); ctx.lineTo(x - rr * 0.5, y + rr * 0.15); ctx.stroke();
  // Additional crown facets
  ctx.beginPath(); ctx.moveTo(x - rr * 0.6, y - rr * 0.5); ctx.lineTo(x + rr * 0.9, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + rr * 0.6, y - rr * 0.5); ctx.lineTo(x - rr * 0.9, y); ctx.stroke();

  // Internal refraction (prismatic color bands)
  const refrAlpha = 0.13 * shimmer;
  ctx.strokeStyle = `rgba(255,80,80,${refrAlpha})`;
  ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.moveTo(x - rr * 0.9, y); ctx.lineTo(x - rr * 0.6, y - rr * 0.5); ctx.stroke();
  ctx.strokeStyle = `rgba(255,165,0,${refrAlpha})`;
  ctx.beginPath(); ctx.moveTo(x - rr * 0.6, y - rr * 0.5); ctx.lineTo(x, y - rr); ctx.stroke();
  ctx.strokeStyle = `rgba(255,255,80,${refrAlpha})`;
  ctx.beginPath(); ctx.moveTo(x, y - rr); ctx.lineTo(x + rr * 0.6, y - rr * 0.5); ctx.stroke();
  ctx.strokeStyle = `rgba(80,255,80,${refrAlpha})`;
  ctx.beginPath(); ctx.moveTo(x + rr * 0.6, y - rr * 0.5); ctx.lineTo(x + rr * 0.9, y); ctx.stroke();
  ctx.strokeStyle = `rgba(80,80,255,${refrAlpha})`;
  ctx.beginPath(); ctx.moveTo(x + rr * 0.9, y); ctx.lineTo(x + rr * 0.5, y + rr * 0.15); ctx.stroke();
  ctx.strokeStyle = `rgba(140,80,255,${refrAlpha})`;
  ctx.beginPath(); ctx.moveTo(x - rr * 0.9, y); ctx.lineTo(x - rr * 0.5, y + rr * 0.15); ctx.stroke();

  // Top specular highlight (star burst)
  const starX = x - rr * 0.25, starY = y - rr * 0.55;
  ctx.fillStyle = `rgba(255,255,255,${0.6 * shimmer})`;
  ctx.beginPath();
  ctx.moveTo(starX, starY - rr * 0.4);
  ctx.lineTo(starX + rr * 0.08, starY - rr * 0.08);
  ctx.lineTo(starX + rr * 0.4, starY);
  ctx.lineTo(starX + rr * 0.08, starY + rr * 0.08);
  ctx.lineTo(starX, starY + rr * 0.25);
  ctx.lineTo(starX - rr * 0.08, starY + rr * 0.08);
  ctx.lineTo(starX - rr * 0.3, starY);
  ctx.lineTo(starX - rr * 0.08, starY - rr * 0.08);
  ctx.closePath();
  ctx.fill();
  // Core dot
  ctx.fillStyle = `rgba(255,255,255,${0.8 * shimmer})`;
  ctx.beginPath(); ctx.arc(starX, starY, rr * 0.08, 0, PI2); ctx.fill();

  // Secondary specular (smaller, lower right)
  ctx.fillStyle = `rgba(255,255,255,${0.2 * shimmer})`;
  ctx.beginPath();
  ctx.moveTo(x + rr * 0.35, y - rr * 0.1);
  ctx.lineTo(x + rr * 0.6, y - rr * 0.15);
  ctx.lineTo(x + rr * 0.4, y + rr * 0.05);
  ctx.closePath();
  ctx.fill();

  // Gem border highlight
  ctx.strokeStyle = `rgba(255,255,255,${0.15 * shimmer})`;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x, y - rr);
  ctx.lineTo(x + rr * 0.6, y - rr * 0.5);
  ctx.lineTo(x + rr * 0.9, y);
  ctx.lineTo(x + rr * 0.5, y + rr * 0.15);
  ctx.lineTo(x - rr * 0.5, y + rr * 0.15);
  ctx.lineTo(x - rr * 0.9, y);
  ctx.lineTo(x - rr * 0.6, y - rr * 0.5);
  ctx.closePath();
  ctx.stroke();

  // Inner glow pulsation
  const igGlow = ctx.createRadialGradient(x, y, 0, x, y, rr * 0.6);
  const igAlpha = Math.floor(0.12 * shimmer * 255);
  igGlow.addColorStop(0, `${color}${igAlpha.toString(16).padStart(2, '0')}`);
  igGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = igGlow;
  ctx.beginPath();
  ctx.moveTo(x, y - rr);
  ctx.lineTo(x + rr * 0.9, y);
  ctx.lineTo(x + rr * 0.5, y + rr * 1.1);
  ctx.lineTo(x - rr * 0.5, y + rr * 1.1);
  ctx.lineTo(x - rr * 0.9, y);
  ctx.closePath();
  ctx.fill();

  // Orbiting sparkle (with trail)
  for (let sp = 0; sp < 2; sp++) {
    const sparkAngle = t * (2.5 + sp * 0.5) + x * 0.05 + sp * Math.PI;
    const sparkR = rr * (1.5 + sp * 0.4);
    const spx = x + Math.cos(sparkAngle) * sparkR;
    const spy = y + Math.sin(sparkAngle) * sparkR * 0.6;
    const sparkAlpha = 0.3 + Math.sin(t * 8 + x + sp * 3) * 0.25;
    // Sparkle trail
    for (let trail = 3; trail >= 0; trail--) {
      const ta = sparkAngle - trail * 0.15;
      const tpx = x + Math.cos(ta) * sparkR;
      const tpy = y + Math.sin(ta) * sparkR * 0.6;
      ctx.fillStyle = `rgba(255,255,220,${sparkAlpha * (1 - trail * 0.25) * 0.5})`;
      ctx.beginPath(); ctx.arc(tpx, tpy, 0.6, 0, PI2); ctx.fill();
    }
    // Main sparkle
    ctx.fillStyle = `rgba(255,255,220,${sparkAlpha})`;
    ctx.beginPath(); ctx.arc(spx, spy, 1.2, 0, PI2); ctx.fill();
    // Sparkle cross
    ctx.strokeStyle = `rgba(255,255,220,${sparkAlpha * 0.4})`;
    ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.moveTo(spx - 2.5, spy); ctx.lineTo(spx + 2.5, spy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(spx, spy - 2.5); ctx.lineTo(spx, spy + 2.5); ctx.stroke();
  }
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
    _hudAreaNameTimer = 4.0;
    _hudLastAreaId = G.areaId;
  }
  if (_hudAreaNameTimer > 0) _hudAreaNameTimer -= 0.016;

  // Track HP changes
  if (_hudLastHp >= 0 && G.player.hp < _hudLastHp) _hudDamageFlash = 1.0;
  if (_hudLastHp >= 0 && G.player.hp > _hudLastHp) _hudHealGlow = 0.6;
  _hudLastHp = G.player.hp;
  if (_hudDamageFlash > 0) _hudDamageFlash -= 0.03;
  if (_hudHealGlow > 0) _hudHealGlow -= 0.02;

  // Charge ready flash
  if (G.player.chargePower >= 100 && _hudChargeReady < 1) _hudChargeReady += 0.05;
  if (G.player.chargePower < 100) _hudChargeReady = 0;

  // Top bar gradient — wider, dramatic vignette
  const topBar = ctx.createLinearGradient(0, 0, 0, 72);
  topBar.addColorStop(0, 'rgba(0,0,0,0.7)');
  topBar.addColorStop(0.5, 'rgba(0,0,0,0.3)');
  topBar.addColorStop(0.8, 'rgba(0,0,0,0.08)');
  topBar.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, canvas.width, 72);
  // Bottom bar gradient
  const botBar = ctx.createLinearGradient(0, canvas.height - 55, 0, canvas.height);
  botBar.addColorStop(0, 'rgba(0,0,0,0)');
  botBar.addColorStop(0.3, 'rgba(0,0,0,0.1)');
  botBar.addColorStop(0.7, 'rgba(0,0,0,0.3)');
  botBar.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = botBar;
  ctx.fillRect(0, canvas.height - 55, canvas.width, 55);

  // Damage flash overlay
  if (_hudDamageFlash > 0) {
    ctx.fillStyle = `rgba(255,0,0,${_hudDamageFlash * 0.1})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  // Heal glow
  if (_hudHealGlow > 0) {
    ctx.fillStyle = `rgba(80,255,80,${_hudHealGlow * 0.07})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // ===== HEALTH BAR (ornate vine-wrapped frame) =====
  const hpX = 14, hpY = 10, hpW = 240, hpH = 34;
  const hpPct = G.player.hp / G.player.maxHp;
  const lowHp = hpPct < 0.3;
  const hpPulse = lowHp ? 0.5 + Math.sin(t * 8) * 0.5 : 1;
  const hpShake = lowHp ? Math.sin(t * 20) * 2 : (_hudDamageFlash > 0.5 ? Math.sin(t * 30) * 3 * _hudDamageFlash : 0);

  ctx.save();
  ctx.translate(hpShake, lowHp ? Math.cos(t * 24) * 0.6 : 0);

  // HP bar frame shadow (multi-pass)
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(hpX + 4, hpY + 4, hpW, hpH);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(hpX + 2, hpY + 2, hpW + 2, hpH + 2);
  // HP bar frame bg
  const frameBg = ctx.createLinearGradient(hpX, hpY, hpX, hpY + hpH);
  frameBg.addColorStop(0, 'rgba(50,20,10,0.95)');
  frameBg.addColorStop(0.3, 'rgba(35,14,7,0.97)');
  frameBg.addColorStop(0.7, 'rgba(28,10,5,0.97)');
  frameBg.addColorStop(1, 'rgba(45,18,8,0.95)');
  ctx.fillStyle = frameBg;
  ctx.fillRect(hpX, hpY, hpW, hpH);

  // HP frame ornate 4-layer border
  ctx.strokeStyle = '#1a0804';
  ctx.lineWidth = 4;
  ctx.strokeRect(hpX - 1.5, hpY - 1.5, hpW + 3, hpH + 3);
  ctx.strokeStyle = '#3a1a0a';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(hpX, hpY, hpW, hpH);
  ctx.strokeStyle = '#7a4a2a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(hpX + 1.5, hpY + 1.5, hpW - 3, hpH - 3);
  ctx.strokeStyle = '#c8a060';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(hpX + 3, hpY + 3, hpW - 6, hpH - 6);

  // Vine decoration along HP bar (top + bottom)
  ctx.strokeStyle = 'rgba(60,110,30,0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(hpX + 5, hpY - 1);
  for (let vx = hpX + 5; vx < hpX + hpW - 5; vx += 5) {
    ctx.lineTo(vx, hpY - 1 + Math.sin(vx * 0.15 + t * 0.5) * 2);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hpX + 5, hpY + hpH + 1);
  for (let vx = hpX + 5; vx < hpX + hpW - 5; vx += 5) {
    ctx.lineTo(vx, hpY + hpH + 1 + Math.sin(vx * 0.13 + t * 0.4 + 2) * 1.5);
  }
  ctx.stroke();
  // Vine leaves
  ctx.fillStyle = 'rgba(60,110,30,0.22)';
  for (let lx = hpX + 12; lx < hpX + hpW - 12; lx += 16) {
    const ly = hpY - 1 + Math.sin(lx * 0.15 + t * 0.5) * 2;
    ctx.beginPath(); ctx.ellipse(lx, ly - 2, 3.5, 1.5, Math.sin(lx * 0.1) * 0.4, 0, PI2); ctx.fill();
  }

  // Heart icon (pulsing, detailed)
  const heartX = hpX + 14, heartY = hpY + hpH / 2;
  const heartPulse = 1 + Math.sin(t * (lowHp ? 8 : 2)) * (lowHp ? 0.2 : 0.06);
  ctx.save();
  ctx.translate(heartX, heartY);
  ctx.scale(heartPulse, heartPulse);
  // Heart drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.moveTo(1, 3);
  ctx.bezierCurveTo(-5, -2, -9, -2, -9, 1);
  ctx.bezierCurveTo(-9, 4, -5, 7, 1, 10);
  ctx.bezierCurveTo(7, 7, 11, 4, 11, 1);
  ctx.bezierCurveTo(11, -2, 7, -2, 1, 3);
  ctx.fill();
  // Heart body with detailed gradient
  const heartGrad = ctx.createRadialGradient(-2, 0, 1, 0, 3, 11);
  if (lowHp) {
    heartGrad.addColorStop(0, '#ff6666');
    heartGrad.addColorStop(0.3, `rgba(220,40,40,${hpPulse})`);
    heartGrad.addColorStop(0.7, `rgba(180,25,25,${hpPulse})`);
    heartGrad.addColorStop(1, '#661010');
  } else {
    heartGrad.addColorStop(0, '#ff6688');
    heartGrad.addColorStop(0.3, '#ee4466');
    heartGrad.addColorStop(0.7, '#cc3344');
    heartGrad.addColorStop(1, '#882233');
  }
  ctx.fillStyle = heartGrad;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.bezierCurveTo(-6, -3, -10, -3, -10, 0);
  ctx.bezierCurveTo(-10, 3, -6, 7, 0, 10);
  ctx.bezierCurveTo(6, 7, 10, 3, 10, 0);
  ctx.bezierCurveTo(10, -3, 6, -3, 0, 2);
  ctx.fill();
  // Heart 3D specular
  ctx.fillStyle = 'rgba(255,180,180,0.5)';
  ctx.beginPath(); ctx.ellipse(-3, -1, 3.5, 2, -0.3, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.arc(-4, -1.5, 1.2, 0, PI2); ctx.fill();
  // Heart surface detail (subtle cross pattern)
  ctx.strokeStyle = 'rgba(255,100,100,0.1)';
  ctx.lineWidth = 0.3;
  ctx.beginPath(); ctx.moveTo(-4, 2); ctx.lineTo(4, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 2); ctx.lineTo(-4, 6); ctx.stroke();
  // Low HP glow halo
  if (lowHp) {
    const hg = ctx.createRadialGradient(0, 3, 2, 0, 3, 18);
    hg.addColorStop(0, `rgba(255,50,50,${hpPulse * 0.4})`);
    hg.addColorStop(0.5, `rgba(255,30,30,${hpPulse * 0.15})`);
    hg.addColorStop(1, 'rgba(255,50,50,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(-18, -15, 36, 36);
  }
  // Damage flash on heart
  if (_hudDamageFlash > 0.3) {
    ctx.fillStyle = `rgba(255,255,255,${_hudDamageFlash * 0.5})`;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.bezierCurveTo(-6, -3, -10, -3, -10, 0);
    ctx.bezierCurveTo(-10, 3, -6, 7, 0, 10);
    ctx.bezierCurveTo(6, 7, 10, 3, 10, 0);
    ctx.bezierCurveTo(10, -3, 6, -3, 0, 2);
    ctx.fill();
  }
  ctx.restore();

  // HP fill bar
  const barX = hpX + 28, barY = hpY + 5, barW = hpW - 36, barH = hpH - 10;
  // Bar background (recessed with inner shadow)
  ctx.fillStyle = '#060303';
  ctx.fillRect(barX, barY, barW, barH);
  const barInnerShadow = ctx.createLinearGradient(barX, barY, barX, barY + 3);
  barInnerShadow.addColorStop(0, 'rgba(0,0,0,0.6)');
  barInnerShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = barInnerShadow;
  ctx.fillRect(barX, barY, barW, 3);

  // HP fill
  const hpFillW = barW * hpPct;
  if (hpFillW > 0) {
    const hpGrad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
    if (hpPct > 0.6) {
      hpGrad.addColorStop(0, '#6edd6e');
      hpGrad.addColorStop(0.2, '#50c850');
      hpGrad.addColorStop(0.5, '#3eae3e');
      hpGrad.addColorStop(0.8, '#2e9e2e');
      hpGrad.addColorStop(1, '#1e8e1e');
    } else if (hpPct > 0.3) {
      hpGrad.addColorStop(0, '#eecc44');
      hpGrad.addColorStop(0.2, '#ddbb33');
      hpGrad.addColorStop(0.5, '#ccaa22');
      hpGrad.addColorStop(0.8, '#bb9911');
      hpGrad.addColorStop(1, '#aa8800');
    } else {
      hpGrad.addColorStop(0, `rgba(250,60,60,${hpPulse})`);
      hpGrad.addColorStop(0.3, `rgba(220,45,45,${hpPulse})`);
      hpGrad.addColorStop(0.6, `rgba(190,35,35,${hpPulse})`);
      hpGrad.addColorStop(1, `rgba(160,25,25,${hpPulse})`);
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(barX, barY, hpFillW, barH);

    // Animated shine sweep
    const shinePos = ((t * 45) % (barW + 60)) - 30;
    if (shinePos >= 0 && shinePos < hpFillW) {
      const shine = ctx.createLinearGradient(barX + shinePos - 15, 0, barX + shinePos + 15, 0);
      shine.addColorStop(0, 'rgba(255,255,255,0)');
      shine.addColorStop(0.4, 'rgba(255,255,255,0.18)');
      shine.addColorStop(0.5, 'rgba(255,255,255,0.25)');
      shine.addColorStop(0.6, 'rgba(255,255,255,0.18)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.fillRect(barX, barY, hpFillW, barH);
    }

    // Top specular band
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(barX, barY, hpFillW, barH * 0.25);
    // Bottom shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(barX, barY + barH * 0.78, hpFillW, barH * 0.22);

    // Segment markers
    for (let seg = 1; seg < 10; seg++) {
      const segX = barX + (barW / 10) * seg;
      if (segX < barX + hpFillW) {
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(segX, barY); ctx.lineTo(segX, barY + barH); ctx.stroke();
      }
    }
    // Heal glow on bar
    if (_hudHealGlow > 0) {
      ctx.fillStyle = `rgba(100,255,100,${_hudHealGlow * 0.3})`;
      ctx.fillRect(barX, barY, hpFillW, barH);
    }
    // Low HP warning pulsing border glow
    if (lowHp) {
      ctx.strokeStyle = `rgba(255,50,50,${hpPulse * 0.5})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(barX - 1, barY - 1, barW + 2, barH + 2);
    }
  }

  // HP text with shadow
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillText(`${Math.ceil(G.player.hp)}/${G.player.maxHp}`, barX + barW / 2 + 1, barY + barH - 2);
  ctx.fillStyle = '#fff';
  ctx.fillText(`${Math.ceil(G.player.hp)}/${G.player.maxHp}`, barX + barW / 2, barY + barH - 3);

  // Frame corner rivets
  for (const [rx, ry] of [[hpX + 3, hpY + 3], [hpX + hpW - 3, hpY + 3], [hpX + 3, hpY + hpH - 3], [hpX + hpW - 3, hpY + hpH - 3]]) {
    ctx.fillStyle = '#6a4a1a';
    ctx.beginPath(); ctx.arc(rx, ry, 2.2, 0, PI2); ctx.fill();
    ctx.fillStyle = '#c8a860';
    ctx.beginPath(); ctx.arc(rx - 0.3, ry - 0.3, 1.2, 0, PI2); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.4)';
    ctx.beginPath(); ctx.arc(rx - 0.5, ry - 0.5, 0.5, 0, PI2); ctx.fill();
  }

  ctx.restore();

  // ===== ORB DISPLAY =====
  const orbColors = ['#d4aa40', '#7a9a5a', '#3a8aba', '#8a3a8a', '#4ac8e8', '#6a4a8a'];
  const orbIds = ['treetop_village', 'hill_village', 'underwater_village', 'mushroom_village', 'crystal_village', 'shadow_village'];
  const orbFrameX = 14, orbFrameY = 50, orbFrameW = 180, orbFrameH = 32;
  drawPanel(orbFrameX, orbFrameY, orbFrameW, orbFrameH, '#5a5a3a');

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a7a5a';
  ctx.font = 'bold 9px monospace';
  ctx.fillText('ORBS', orbFrameX + 8, orbFrameY + 20);

  for (let i = 0; i < 6; i++) {
    const ox = orbFrameX + 55 + i * 19, oy = orbFrameY + 16;
    const hasOrb = G.orbs.includes(orbIds[i]);
    // Slot outer ring
    ctx.strokeStyle = hasOrb ? `${orbColors[i]}bb` : '#2a2a2a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox, oy, 8, 0, PI2); ctx.stroke();
    ctx.strokeStyle = hasOrb ? `${orbColors[i]}55` : '#1a1a1a';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(ox, oy, 9.5, 0, PI2); ctx.stroke();

    ctx.beginPath(); ctx.arc(ox, oy, 6.5, 0, PI2);
    if (hasOrb) {
      const orbGrad = ctx.createRadialGradient(ox - 1.5, oy - 1.5, 0, ox, oy, 6.5);
      orbGrad.addColorStop(0, '#fff');
      orbGrad.addColorStop(0.15, lightenColor(orbColors[i], 50));
      orbGrad.addColorStop(0.4, lightenColor(orbColors[i], 15));
      orbGrad.addColorStop(0.7, orbColors[i]);
      orbGrad.addColorStop(1, lightenColor(orbColors[i], -40));
      ctx.fillStyle = orbGrad;
      ctx.fill();
      // Inner swirl animation
      ctx.strokeStyle = `rgba(255,255,255,${0.1 + Math.sin(t * 3 + i * 0.8) * 0.08})`;
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.arc(ox, oy, 3.5, t * 2 + i, t * 2 + i + Math.PI * 1.3); ctx.stroke();
      ctx.beginPath(); ctx.arc(ox, oy, 2, t * 2.5 + i + 1, t * 2.5 + i + 1 + Math.PI); ctx.stroke();
      // Glow halo
      const glow = ctx.createRadialGradient(ox, oy, 2, ox, oy, 16);
      glow.addColorStop(0, `${orbColors[i]}55`);
      glow.addColorStop(0.5, `${orbColors[i]}22`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(ox - 16, oy - 16, 32, 32);
      // 4 orbiting sparkles
      for (let sp = 0; sp < 4; sp++) {
        const sparkAngle = t * 2.5 + i * 1.05 + sp * PI2 / 4;
        const spx = ox + Math.cos(sparkAngle) * 10;
        const spy = oy + Math.sin(sparkAngle) * 10;
        ctx.fillStyle = `rgba(255,255,200,${0.3 + Math.sin(t * 6 + i + sp * 2) * 0.2})`;
        ctx.beginPath(); ctx.arc(spx, spy, 0.7, 0, PI2); ctx.fill();
      }
      // Specular highlight
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(ox - 2, oy - 2.5, 2, 0, PI2); ctx.fill();
    } else {
      ctx.fillStyle = '#080808';
      ctx.fill();
      ctx.fillStyle = 'rgba(60,50,40,0.08)';
      ctx.beginPath(); ctx.arc(ox, oy, 4, 0, PI2); ctx.fill();
    }
  }

  // ===== COIN DISPLAY (3D spinning coin) =====
  const coinText = `${G.coins || 0}`;
  ctx.font = 'bold 13px monospace';
  const coinTW = ctx.measureText(coinText).width + 60;
  const coinPanelX = canvas.width - coinTW - 14, coinPanelY = 10;
  drawPanel(coinPanelX, coinPanelY, coinTW, 32, '#6a5a2a');

  const coinX = coinPanelX + 18, coinY = coinPanelY + 16;
  const coinScale = Math.cos(t * 3);
  const coinAbsScale = Math.abs(coinScale);
  ctx.save();
  ctx.translate(coinX, coinY);
  // Coin shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(1, 10, 8 * coinAbsScale, 2, 0, 0, PI2); ctx.fill();
  // Coin 3D edge
  if (coinAbsScale > 0.06) {
    for (let ey = 2; ey >= 0; ey--) {
      ctx.fillStyle = ey === 2 ? '#775510' : ey === 1 ? '#886610' : '#997720';
      ctx.beginPath(); ctx.ellipse(0, ey, 9 * coinAbsScale, 9, 0, 0, PI2); ctx.fill();
    }
  }
  // Coin face
  ctx.save();
  ctx.scale(coinAbsScale || 0.01, 1);
  const coinFaceGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 9);
  coinFaceGrad.addColorStop(0, '#fff4aa');
  coinFaceGrad.addColorStop(0.2, '#ffe888');
  coinFaceGrad.addColorStop(0.4, '#eecc44');
  coinFaceGrad.addColorStop(0.65, '#ddbb33');
  coinFaceGrad.addColorStop(0.85, '#ccaa22');
  coinFaceGrad.addColorStop(1, '#aa8810');
  ctx.fillStyle = coinFaceGrad;
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, PI2); ctx.fill();
  // Inner ring
  ctx.strokeStyle = 'rgba(180,140,40,0.5)';
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, PI2); ctx.stroke();
  // Edge ring
  ctx.strokeStyle = 'rgba(255,220,80,0.3)';
  ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, PI2); ctx.stroke();
  // Crown emboss
  ctx.strokeStyle = '#886810';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-3, 1); ctx.lineTo(-2, -3); ctx.lineTo(0, -1); ctx.lineTo(2, -3); ctx.lineTo(3, 1);
  ctx.stroke();
  // $ symbol
  ctx.fillStyle = '#886810';
  ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
  ctx.fillText('$', 0.5, 4.5);
  ctx.fillStyle = '#ddbb44';
  ctx.fillText('$', 0, 4);
  // Specular highlight
  ctx.fillStyle = 'rgba(255,255,220,0.5)';
  ctx.beginPath(); ctx.arc(-2, -3.5, 3, 0, PI2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath(); ctx.arc(-2.5, -4, 1.3, 0, PI2); ctx.fill();
  ctx.restore();
  ctx.restore();

  // Coin sparkle trail
  for (let sp = 0; sp < 4; sp++) {
    const spAngle = t * 3 - sp * 0.35;
    const spScale = Math.abs(Math.cos(spAngle));
    if (spScale < 0.25) {
      const sparkX = coinX + Math.sin(spAngle * 2) * 2;
      const sparkY = coinY - 5 + sp * 3.5;
      ctx.fillStyle = `rgba(255,230,100,${0.25 * (1 - sp * 0.22)})`;
      ctx.beginPath(); ctx.arc(sparkX, sparkY, 0.9, 0, PI2); ctx.fill();
    }
  }
  // Coin sparkle burst
  if (_hudCoinSparkle > 0) {
    for (let sp = 0; sp < 10; sp++) {
      const spAngle = sp * PI2 / 10 + t * 4;
      const spR = (1 - _hudCoinSparkle) * 30;
      const spx = coinX + Math.cos(spAngle) * spR;
      const spy = coinY + Math.sin(spAngle) * spR;
      ctx.fillStyle = `rgba(255,220,80,${_hudCoinSparkle * 0.5})`;
      ctx.beginPath(); ctx.arc(spx, spy, 1.5 * _hudCoinSparkle, 0, PI2); ctx.fill();
    }
  }

  // Coin number
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText(coinText, coinX + 14, coinY + 5);
  ctx.fillStyle = '#ffe880';
  ctx.fillText(coinText, coinX + 13, coinY + 4);

  // ===== CHARGE BAR =====
  if (G.player.chargePower !== undefined) {
    const cbX = hpX, cbY = hpY + hpH + 20, cbW = 130, cbH = 14;
    drawPanel(cbX, cbY, cbW, cbH, '#5a4a1a');
    const chargePct = (G.player.chargePower || 0) / 100;
    const chargeReady = chargePct >= 1;
    const chargeW = cbW * Math.min(1, chargePct) - 6;

    if (chargeW > 0) {
      const cGrad = ctx.createLinearGradient(cbX + 3, cbY, cbX + 3, cbY + cbH);
      if (chargeReady) {
        cGrad.addColorStop(0, `rgba(255,230,100,${0.8 + Math.sin(t * 6) * 0.2})`);
        cGrad.addColorStop(0.5, `rgba(255,200,50,${0.8 + Math.sin(t * 6) * 0.2})`);
        cGrad.addColorStop(1, `rgba(200,150,20,${0.8 + Math.sin(t * 6) * 0.2})`);
      } else {
        cGrad.addColorStop(0, '#5588cc');
        cGrad.addColorStop(0.5, '#3366aa');
        cGrad.addColorStop(1, '#224488');
      }
      ctx.fillStyle = cGrad;
      ctx.fillRect(cbX + 3, cbY + 3, chargeW, cbH - 6);
      // Shine
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(cbX + 3, cbY + 3, chargeW, (cbH - 6) * 0.3);
    }
    // Label
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = chargeReady ? '#ffe880' : '#8888aa';
    ctx.fillText(chargeReady ? 'CHARGE READY!' : 'CHARGE', cbX + cbW / 2, cbY + cbH - 3);
    // Lightning sparks when >80%
    if (chargePct > 0.8) {
      for (let si = 0; si < 3; si++) {
        const sx = cbX + 3 + chargeW * Math.random();
        const sy = cbY + 3 + (cbH - 6) * Math.random();
        ctx.strokeStyle = `rgba(255,255,200,${0.2 + Math.random() * 0.3})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (Math.random() - 0.5) * 8, sy + (Math.random() - 0.5) * 6);
        ctx.stroke();
      }
    }
    // "READY" flash at 100%
    if (chargeReady && _hudChargeReady > 0) {
      ctx.fillStyle = `rgba(255,255,200,${Math.sin(t * 8) * 0.15 + 0.1})`;
      ctx.fillRect(cbX, cbY, cbW, cbH);
    }
  }

  // ===== AREA NAME DISPLAY =====
  if (_hudAreaNameTimer > 0) {
    const alpha = _hudAreaNameTimer > 3 ? Math.min(1, (4 - _hudAreaNameTimer) * 2) :
                  _hudAreaNameTimer < 1 ? _hudAreaNameTimer : 1;
    const areaName = G.area?.name || '';
    ctx.save();
    ctx.globalAlpha = alpha;
    // Parchment banner background
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    const nameW = ctx.measureText(areaName).width + 60;
    const nameX = canvas.width / 2 - nameW / 2, nameY = 80;
    drawPanel(nameX, nameY, nameW, 36, '#6a5a3a');
    // Theme-colored text
    const th = G.area?.theme || 'forest';
    const tc = THEMES[th] || THEMES.forest;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(areaName, canvas.width / 2 + 1, nameY + 25);
    ctx.fillStyle = tc.wall || '#c8b888';
    ctx.fillText(areaName, canvas.width / 2, nameY + 24);
    // Ornamental underline
    ctx.strokeStyle = `${tc.wall || '#c8b888'}66`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2 - nameW * 0.3, nameY + 30);
    for (let ux = -nameW * 0.3; ux < nameW * 0.3; ux += 4) {
      ctx.lineTo(canvas.width / 2 + ux, nameY + 30 + Math.sin(ux * 0.15) * 1.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  // ===== QUEST OBJECTIVE =====
  if (G.questState) {
    const qX = canvas.width - 200, qY = 50;
    ctx.save();
    ctx.globalAlpha = 0.85;
    drawPanel(qX, qY, 186, 28, '#4a4a2a');
    // Star icon
    ctx.fillStyle = '#ddcc44';
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('★', qX + 6, qY + 19);
    // Quest text
    ctx.font = '10px monospace';
    ctx.fillStyle = '#ccbb88';
    const questText = G.questState === 'explore' ? 'Explore the villages' :
                      G.questState === 'orbs' ? `Collect orbs (${G.orbs.length}/6)` :
                      G.questState === 'greattree' ? 'Ascend the Great Tree' : 'Complete your quest';
    ctx.fillText(questText, qX + 22, qY + 19);
    ctx.restore();
  }

  // ===== MINI-MAP (circular) =====
  if (G.area) {
    const mmR = 40;
    const mmX = canvas.width - mmR - 18, mmY = canvas.height - mmR - 18;
    // Dark circle bg with border
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.arc(mmX, mmY, mmR + 3, 0, PI2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(mmX, mmY, mmR, 0, PI2); ctx.clip();
    ctx.fillStyle = 'rgba(10,10,10,0.9)';
    ctx.fillRect(mmX - mmR, mmY - mmR, mmR * 2, mmR * 2);

    // Draw tiles as tiny dots
    const area = G.area;
    const mmScale = Math.min(mmR * 2 / (area.w * TILE), mmR * 2 / (area.h * TILE));
    const mmOX = mmX - (area.w * TILE * mmScale) / 2;
    const mmOY = mmY - (area.h * TILE * mmScale) / 2;
    for (let ty = 0; ty < area.h; ty++) {
      for (let tx = 0; tx < area.w; tx++) {
        const tile = area.tiles[ty]?.[tx];
        if (tile === undefined) continue;
        const mx = mmOX + tx * TILE * mmScale;
        const my = mmOY + ty * TILE * mmScale;
        const ms = TILE * mmScale;
        ctx.fillStyle = tile === 1 ? '#555' : tile === 2 ? '#335' : tile === 3 ? '#654' : tile === 4 ? '#864' : '#1a2a1a';
        ctx.fillRect(mx, my, ms + 0.5, ms + 0.5);
      }
    }
    // Enemy dots
    if (G.enemies) {
      ctx.fillStyle = '#c33';
      for (const e of G.enemies) {
        if (e.hp <= 0) continue;
        const ex = mmOX + e.x * mmScale;
        const ey = mmOY + e.y * mmScale;
        ctx.beginPath(); ctx.arc(ex, ey, 1.5, 0, PI2); ctx.fill();
      }
    }
    // NPC dots
    if (G.area.npcs) {
      ctx.fillStyle = '#39f';
      for (const npc of G.area.npcs) {
        const nx = mmOX + npc.x * TILE * mmScale;
        const ny = mmOY + npc.y * TILE * mmScale;
        ctx.beginPath(); ctx.arc(nx, ny, 1.5, 0, PI2); ctx.fill();
      }
    }
    // Player dot (pulsing green)
    const playerGlow = 0.6 + Math.sin(t * 4) * 0.4;
    ctx.fillStyle = `rgba(80,255,80,${playerGlow})`;
    const px = mmOX + G.player.x * mmScale;
    const py = mmOY + G.player.y * mmScale;
    ctx.beginPath(); ctx.arc(px, py, 3, 0, PI2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(px, py, 1.2, 0, PI2); ctx.fill();
    ctx.restore();

    // Ornate border ring
    ctx.strokeStyle = '#5a4a2a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(mmX, mmY, mmR + 1, 0, PI2); ctx.stroke();
    ctx.strokeStyle = '#8a7a5a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mmX, mmY, mmR + 2.5, 0, PI2); ctx.stroke();
    // Compass N
    ctx.fillStyle = '#cc9944';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', mmX, mmY - mmR - 5);
  }

  // ===== BOSS HP BAR =====
  if (G.boss && G.boss.hp > 0) {
    const bw = canvas.width * 0.6;
    const bx2 = (canvas.width - bw) / 2;
    const by2 = canvas.height - 42;
    const bh2 = 24;
    // Track boss HP
    if (_hudBossLastHp >= 0 && G.boss.hp < _hudBossLastHp) _hudBossDmgChunk = 0.5;
    _hudBossLastHp = G.boss.hp;
    if (_hudBossDmgChunk > 0) _hudBossDmgChunk -= 0.01;

    // Bar shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx2 + 3, by2 + 3, bw, bh2);
    // Bar bg
    ctx.fillStyle = 'rgba(15,8,4,0.95)';
    ctx.fillRect(bx2, by2, bw, bh2);
    // Ornate gold frame
    ctx.strokeStyle = '#1a0a04';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx2 - 1, by2 - 1, bw + 2, bh2 + 2);
    ctx.strokeStyle = '#8a5a2a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx2 + 1, by2 + 1, bw - 2, bh2 - 2);
    ctx.strokeStyle = '#c8a060';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(bx2 + 2.5, by2 + 2.5, bw - 5, bh2 - 5);

    // HP fill
    const bossPct = G.boss.hp / G.boss.maxHp;
    const bossFillW = (bw - 8) * bossPct;
    if (bossFillW > 0) {
      const bossGrad = ctx.createLinearGradient(bx2 + 4, by2 + 4, bx2 + 4, by2 + bh2 - 4);
      const phase = bossPct > 0.5 ? 0 : bossPct > 0.25 ? 1 : 2;
      if (phase === 0) {
        bossGrad.addColorStop(0, '#cc3333');
        bossGrad.addColorStop(0.5, '#aa2222');
        bossGrad.addColorStop(1, '#881111');
      } else if (phase === 1) {
        bossGrad.addColorStop(0, '#dd6622');
        bossGrad.addColorStop(0.5, '#cc4411');
        bossGrad.addColorStop(1, '#993300');
      } else {
        bossGrad.addColorStop(0, `rgba(255,50,50,${0.7 + Math.sin(t * 6) * 0.3})`);
        bossGrad.addColorStop(0.5, `rgba(220,30,30,${0.7 + Math.sin(t * 6) * 0.3})`);
        bossGrad.addColorStop(1, `rgba(180,15,15,${0.7 + Math.sin(t * 6) * 0.3})`);
      }
      ctx.fillStyle = bossGrad;
      ctx.fillRect(bx2 + 4, by2 + 4, bossFillW, bh2 - 8);
      // Shine
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(bx2 + 4, by2 + 4, bossFillW, (bh2 - 8) * 0.3);
      // Damage chunk
      if (_hudBossDmgChunk > 0) {
        ctx.fillStyle = `rgba(255,255,200,${_hudBossDmgChunk * 0.4})`;
        ctx.fillRect(bx2 + 4 + bossFillW, by2 + 4, 15, bh2 - 8);
      }
    }

    // Phase diamonds (3)
    for (let pd = 0; pd < 3; pd++) {
      const pdX = bx2 + 4 + (bw - 8) * (1 - (pd + 1) * 0.25);
      const pdY = by2 + bh2 / 2;
      const pdActive = bossPct <= (1 - (pd + 1) * 0.25);
      ctx.fillStyle = pdActive ? '#ff5533' : '#4a3a2a';
      ctx.beginPath();
      ctx.moveTo(pdX, pdY - 4); ctx.lineTo(pdX + 3, pdY);
      ctx.lineTo(pdX, pdY + 4); ctx.lineTo(pdX - 3, pdY);
      ctx.closePath(); ctx.fill();
    }

    // Skull decorations at ends
    for (const sx of [bx2 - 10, bx2 + bw + 2]) {
      ctx.fillStyle = '#5a4a3a';
      ctx.beginPath(); ctx.arc(sx, by2 + bh2 / 2, 6, 0, PI2); ctx.fill();
      ctx.fillStyle = '#3a2a1a';
      ctx.beginPath(); ctx.arc(sx - 1.5, by2 + bh2 / 2 - 1, 1.5, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 1.5, by2 + bh2 / 2 - 1, 1.5, 0, PI2); ctx.fill();
    }

    // Boss name
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(G.boss.name || 'BOSS', canvas.width / 2 + 1, by2 - 5);
    ctx.fillStyle = '#ddaa44';
    ctx.fillText(G.boss.name || 'BOSS', canvas.width / 2, by2 - 6);

    // Enraged glow
    if (G.boss.enraged) {
      ctx.strokeStyle = `rgba(255,50,30,${0.3 + Math.sin(t * 6) * 0.2})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx2 - 3, by2 - 3, bw + 6, bh2 + 6);
    }
  }

  // ===== NOTIFICATIONS (slide-in toasts) =====
  if (G.notifications) {
    for (let ni = 0; ni < Math.min(3, G.notifications.length); ni++) {
      const n = G.notifications[ni];
      if (!n || n.timer <= 0) continue;
      const nAlpha = n.timer > 2.5 ? Math.min(1, (3 - n.timer) * 4) : n.timer < 0.5 ? n.timer * 2 : 1;
      const slideIn = n.timer > 2.5 ? (3 - n.timer) * 4 : 1;
      const nx = canvas.width - 10 - (200 * slideIn);
      const ny = canvas.height - 90 - ni * 35;
      ctx.save();
      ctx.globalAlpha = nAlpha;
      drawPanel(nx, ny, 190, 28, '#5a5a3a');
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ddcc88';
      ctx.fillText(n.text, nx + 8, ny + 18);
      ctx.restore();
    }
  }

  // ===== CONTROLS HINT =====
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.font = '9px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#aaa';
  ctx.fillText('WASD:Move  SPACE:Attack  M:Map  I:Inventory  E:Interact', 14, canvas.height - 6);
  ctx.restore();
}

// ============================================================
// renderDialogue — Parchment dialogue box with NPC portrait
// ============================================================
function renderDialogue() {
  if (!G.dialogueState) return;
  const d = G.dialogueState;
  const t = G.time;
  const th = G.area?.theme || 'forest';
  const bx = 20, by = canvas.height - 190, bw = canvas.width - 40, bh = 170;

  // Track typewriter progress
  const currentLine = d.lines?.[d.lineIndex] || '';
  if (currentLine !== _hudDialogueLastLine) {
    _hudDialogueCharIdx = 0;
    _hudDialogueLastLine = currentLine;
    _hudDialoguePauseTimer = 0;
  }
  // Advance typewriter
  if (_hudDialoguePauseTimer > 0) {
    _hudDialoguePauseTimer -= 0.016;
  } else if (_hudDialogueCharIdx < currentLine.length) {
    _hudDialogueCharIdx += 0.6;
    const ch = currentLine[Math.floor(_hudDialogueCharIdx)];
    if (ch === '.' || ch === '!' || ch === '?') _hudDialoguePauseTimer = 0.15;
    if (ch === ',') _hudDialoguePauseTimer = 0.06;
  }

  // Dim background
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx + 6, by + 6, bw, bh);

  // Main parchment bg
  const parchGrad = ctx.createLinearGradient(bx, by, bx + bw * 0.25, by + bh);
  parchGrad.addColorStop(0, 'rgba(38,28,16,0.97)');
  parchGrad.addColorStop(0.12, 'rgba(30,22,12,0.98)');
  parchGrad.addColorStop(0.4, 'rgba(26,18,10,0.985)');
  parchGrad.addColorStop(0.65, 'rgba(24,16,9,0.985)');
  parchGrad.addColorStop(0.85, 'rgba(28,20,11,0.98)');
  parchGrad.addColorStop(1, 'rgba(34,25,14,0.97)');
  ctx.fillStyle = parchGrad;
  ctx.fillRect(bx, by, bw, bh);

  // Age spots
  ctx.fillStyle = 'rgba(60,45,25,0.05)';
  for (let i = 0; i < 25; i++) {
    const sx = bx + ((i * 97 + 31) % Math.max(1, bw - 20)) + 10;
    const sy = by + ((i * 71 + 53) % Math.max(1, bh - 20)) + 10;
    ctx.beginPath(); ctx.ellipse(sx, sy, 3 + (i % 4) * 2, 2 + (i % 3), i * 0.5, 0, PI2); ctx.fill();
  }
  // Parchment rule lines
  ctx.strokeStyle = 'rgba(100,80,50,0.03)';
  ctx.lineWidth = 0.6;
  for (let yy = by + 12; yy < by + bh - 10; yy += 3.5) {
    ctx.beginPath();
    ctx.moveTo(bx + 10, yy);
    for (let xx = bx + 10; xx < bx + bw - 10; xx += 10) {
      ctx.lineTo(xx, yy + Math.sin(xx * 0.15 + yy * 0.08) * 0.4);
    }
    ctx.stroke();
  }

  // Ornate wooden frame
  drawOrnateFrame(bx, by, bw, bh, th);

  // ===== NPC PORTRAIT (circular medallion) =====
  const portCX = bx + 48, portCY = by + 46, portR = 28;
  // Portrait frame shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.arc(portCX + 2, portCY + 2, portR + 4, 0, PI2); ctx.fill();
  // Frame bg (dark wood)
  ctx.fillStyle = '#1a0e06';
  ctx.beginPath(); ctx.arc(portCX, portCY, portR + 3, 0, PI2); ctx.fill();
  // Frame gold ring
  ctx.strokeStyle = '#a89060';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(portCX, portCY, portR + 2, 0, PI2); ctx.stroke();
  // Inner dark ring
  ctx.strokeStyle = '#3a2a14';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(portCX, portCY, portR, 0, PI2); ctx.stroke();

  // Portrait circle fill
  const spriteColors = {
    beetle: '#8a6a30', ant: '#6a3020', beetle_elder: '#5a7a3a',
    moth: '#aa88cc', firefly: '#ccdd44', caterpillar: '#6aaa40', ladybug: '#cc3333',
    dragonfly: '#30a0d0', stag_beetle: '#5a3020', honeybee: '#e8c030',
    mantis: '#4a8a4a', cricket: '#6a5a30', weevil: '#5a4a3a',
    atlas_moth: '#aa7788', luna_moth: '#88ccaa', pill_bug: '#7a7a8a',
    cave_spider: '#4a4a5a', lantern_bug: '#ddcc44', butterfly: '#cc77aa',
    spider: '#5a4a4a', grasshopper: '#6a8a3a', scorpion: '#8a6a3a',
  };
  const portColor = spriteColors[d.npc?.sprite] || '#8a8a6a';
  const pg = ctx.createRadialGradient(portCX - 5, portCY - 5, 2, portCX, portCY, portR);
  pg.addColorStop(0, lightenColor(portColor, 55));
  pg.addColorStop(0.3, lightenColor(portColor, 20));
  pg.addColorStop(0.65, portColor);
  pg.addColorStop(1, lightenColor(portColor, -40));
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(portCX, portCY, portR - 1, 0, PI2); ctx.fill();

  // Compound eyes (insect style)
  for (const side of [-1, 1]) {
    const ex = portCX + side * 7, ey = portCY - 6;
    // Eye base
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(ex, ey, 5, 6, 0, 0, PI2); ctx.fill();
    // Iris gradient
    const irisGrad = ctx.createRadialGradient(ex, ey, 0, ex, ey, 3);
    irisGrad.addColorStop(0, '#222');
    irisGrad.addColorStop(0.4, lightenColor(portColor, -15));
    irisGrad.addColorStop(1, '#111');
    ctx.fillStyle = irisGrad;
    ctx.beginPath(); ctx.arc(ex, ey, 2.5, 0, PI2); ctx.fill();
    // Pupil
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(ex, ey, 1.2, 0, PI2); ctx.fill();
    // Eye highlight
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(ex - 1, ey - 1.5, 1, 0, PI2); ctx.fill();
    // Hexagonal facet lines (compound eye hint)
    ctx.strokeStyle = 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 0.3;
    for (let hi = 0; hi < 6; hi++) {
      const ha = hi * PI2 / 6;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(ha) * 4.5, ey + Math.sin(ha) * 5.5); ctx.stroke();
    }
  }
  // Antennae
  ctx.strokeStyle = lightenColor(portColor, -20);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(portCX - 4, portCY - 12);
  ctx.quadraticCurveTo(portCX - 10, portCY - 22, portCX - 14 + Math.sin(t * 2) * 2, portCY - 24);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(portCX + 4, portCY - 12);
  ctx.quadraticCurveTo(portCX + 10, portCY - 22, portCX + 14 + Math.sin(t * 2 + 1) * 2, portCY - 24);
  ctx.stroke();
  // Antenna tips
  ctx.fillStyle = lightenColor(portColor, 20);
  ctx.beginPath(); ctx.arc(portCX - 14 + Math.sin(t * 2) * 2, portCY - 24, 1.5, 0, PI2); ctx.fill();
  ctx.beginPath(); ctx.arc(portCX + 14 + Math.sin(t * 2 + 1) * 2, portCY - 24, 1.5, 0, PI2); ctx.fill();
  // Mandibles
  ctx.strokeStyle = lightenColor(portColor, -25);
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(portCX - 3, portCY + 8);
  ctx.quadraticCurveTo(portCX - 6, portCY + 14, portCX - 4, portCY + 16);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(portCX + 3, portCY + 8);
  ctx.quadraticCurveTo(portCX + 6, portCY + 14, portCX + 4, portCY + 16);
  ctx.stroke();

  // Glow aura behind portrait
  const pGlow = ctx.createRadialGradient(portCX, portCY, portR * 0.5, portCX, portCY, portR * 1.5);
  pGlow.addColorStop(0, `${portColor}22`);
  pGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pGlow;
  ctx.fillRect(portCX - portR * 1.5, portCY - portR * 1.5, portR * 3, portR * 3);

  // Name banner
  const npcName = d.npc?.name || 'Unknown';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  const nameW = ctx.measureText(npcName).width + 16;
  const nameX = portCX - nameW / 2, nameY = portCY + portR + 6;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(nameX, nameY, nameW, 16);
  ctx.strokeStyle = '#8a7a5a';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(nameX, nameY, nameW, 16);
  ctx.fillStyle = '#ddcc88';
  ctx.fillText(npcName, portCX, nameY + 12);

  // ===== DIALOGUE TEXT (typewriter) =====
  const textX = bx + 90, textY = by + 24, textW = bw - 110;
  const visibleText = currentLine.substring(0, Math.floor(_hudDialogueCharIdx));
  ctx.font = '13px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ccbb99';

  // Word wrap
  const words = visibleText.split(' ');
  let line = '', lineY = textY;
  const lineHeight = 18;
  for (const word of words) {
    const testLine = line + (line ? ' ' : '') + word;
    if (ctx.measureText(testLine).width > textW && line) {
      ctx.fillText(line, textX, lineY);
      line = word;
      lineY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, textX, lineY);

  // Blinking cursor
  if (Math.floor(_hudDialogueCharIdx) < currentLine.length) {
    const cursorBlink = Math.sin(t * 8) > 0;
    if (cursorBlink) {
      const cursorX = textX + ctx.measureText(line).width + 2;
      ctx.fillStyle = '#ddcc88';
      ctx.fillRect(cursorX, lineY - 10, 7, 13);
    }
  }

  // Continue arrow (animated bounce with glow)
  if (Math.floor(_hudDialogueCharIdx) >= currentLine.length) {
    const arrowX = bx + bw - 35;
    const arrowY = by + bh - 25 + Math.sin(t * 3) * 4;
    // Arrow glow
    const aGlow = ctx.createRadialGradient(arrowX, arrowY, 0, arrowX, arrowY, 12);
    aGlow.addColorStop(0, 'rgba(200,180,120,0.15)');
    aGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aGlow;
    ctx.fillRect(arrowX - 12, arrowY - 12, 24, 24);
    // Arrow shape
    ctx.fillStyle = '#ccbb88';
    ctx.beginPath();
    ctx.moveTo(arrowX - 6, arrowY - 4);
    ctx.lineTo(arrowX + 6, arrowY - 4);
    ctx.lineTo(arrowX, arrowY + 5);
    ctx.closePath();
    ctx.fill();
    // "SPACE" text
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a7a5a';
    ctx.fillText('SPACE', arrowX, arrowY + 16);
  }

  // Dialogue progress dots
  if (d.lines && d.lines.length > 1) {
    const dotsX = bx + bw / 2;
    const dotsY = by + bh - 10;
    for (let di = 0; di < d.lines.length; di++) {
      ctx.fillStyle = di === d.lineIndex ? '#ccbb88' : '#4a4a3a';
      ctx.beginPath(); ctx.arc(dotsX + (di - d.lines.length / 2) * 10, dotsY, 2.5, 0, PI2); ctx.fill();
    }
  }
}

// ============================================================
// renderMap — Full parchment world map
// ============================================================
function renderMap() {
  if (!G.mapOpen) return;
  const t = G.time;
  const mx = 30, my = 30, mw = canvas.width - 60, mh = canvas.height - 60;

  // Full dim
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(mx + 6, my + 6, mw, mh);

  // Parchment bg with aging
  const mapGrad = ctx.createRadialGradient(mx + mw / 2, my + mh / 2, 0, mx + mw / 2, my + mh / 2, Math.max(mw, mh) * 0.6);
  mapGrad.addColorStop(0, 'rgba(50,38,22,0.98)');
  mapGrad.addColorStop(0.4, 'rgba(40,30,18,0.98)');
  mapGrad.addColorStop(0.7, 'rgba(35,26,15,0.98)');
  mapGrad.addColorStop(1, 'rgba(28,20,12,0.98)');
  ctx.fillStyle = mapGrad;
  ctx.fillRect(mx, my, mw, mh);

  // Parchment fibers
  ctx.strokeStyle = 'rgba(100,80,50,0.03)';
  ctx.lineWidth = 0.5;
  for (let yy = my + 10; yy < my + mh - 10; yy += 4) {
    ctx.beginPath();
    ctx.moveTo(mx + 10, yy);
    for (let xx = mx + 10; xx < mx + mw - 10; xx += 12) {
      ctx.lineTo(xx, yy + Math.sin(xx * 0.1 + yy * 0.05) * 0.5);
    }
    ctx.stroke();
  }

  // Coffee stain
  ctx.strokeStyle = 'rgba(70,50,25,0.04)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(mx + mw * 0.72, my + mh * 0.35, 22, 0, PI2); ctx.stroke();

  // Fold creases
  ctx.strokeStyle = 'rgba(0,0,0,0.02)';
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(mx + mw * 0.33, my); ctx.lineTo(mx + mw * 0.33, my + mh); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx + mw * 0.66, my); ctx.lineTo(mx + mw * 0.66, my + mh); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx, my + mh * 0.5); ctx.lineTo(mx + mw, my + mh * 0.5); ctx.stroke();

  // Ornate vine border
  drawOrnateFrame(mx, my, mw, mh, G.area?.theme || 'forest');

  // Title
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillText('WILDBORNE', mx + mw / 2 + 1, my + 35);
  ctx.fillStyle = '#c8a860';
  ctx.fillText('WILDBORNE', mx + mw / 2, my + 34);
  // Decorative flourishes
  ctx.strokeStyle = '#8a7a5a';
  ctx.lineWidth = 1;
  const tW = ctx.measureText('WILDBORNE').width;
  ctx.beginPath();
  ctx.moveTo(mx + mw / 2 - tW / 2 - 20, my + 38);
  ctx.quadraticCurveTo(mx + mw / 2 - tW / 2 - 10, my + 32, mx + mw / 2 - tW / 2 - 5, my + 38);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(mx + mw / 2 + tW / 2 + 20, my + 38);
  ctx.quadraticCurveTo(mx + mw / 2 + tW / 2 + 10, my + 32, mx + mw / 2 + tW / 2 + 5, my + 38);
  ctx.stroke();

  // Compass rose
  const compX = mx + mw - 50, compY = my + 60;
  ctx.save();
  ctx.translate(compX, compY);
  // Outer ring
  ctx.strokeStyle = '#8a7a5a';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, 18, 0, PI2); ctx.stroke();
  // 8-point star
  for (let ri = 0; ri < 8; ri++) {
    const ra = ri * PI2 / 8 - Math.PI / 2;
    const rr = ri % 2 === 0 ? 15 : 8;
    ctx.fillStyle = ri % 2 === 0 ? '#c8a860' : '#8a7a5a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ra - 0.15) * rr * 0.3, Math.sin(ra - 0.15) * rr * 0.3);
    ctx.lineTo(Math.cos(ra) * rr, Math.sin(ra) * rr);
    ctx.lineTo(Math.cos(ra + 0.15) * rr * 0.3, Math.sin(ra + 0.15) * rr * 0.3);
    ctx.closePath(); ctx.fill();
  }
  // Direction labels
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c8a860';
  ctx.fillText('N', 0, -20);
  ctx.fillText('S', 0, 24);
  ctx.fillText('E', 22, 4);
  ctx.fillText('W', -22, 4);
  // Needle (wobbling)
  const needleAngle = Math.sin(t * 0.5) * 0.08;
  ctx.save();
  ctx.rotate(needleAngle);
  ctx.fillStyle = '#cc3333';
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(-2, 0); ctx.lineTo(2, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#aaa';
  ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(-2, 0); ctx.lineTo(2, 0); ctx.closePath(); ctx.fill();
  // Needle center
  ctx.fillStyle = '#8a7a5a';
  ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, PI2); ctx.fill();
  ctx.restore();
  ctx.restore();

  // Location icons layout
  const locations = [
    { id: 'starting_glade', name: 'Starting Glade', x: 0.2, y: 0.4, type: 'forest' },
    { id: 'forest_crossroads', name: 'Forest Crossroads', x: 0.5, y: 0.5, type: 'crossroads' },
    { id: 'treetop_village', name: 'Treetop Village', x: 0.3, y: 0.25, type: 'village', orbColor: '#d4aa40' },
    { id: 'hill_village', name: 'Hill Village', x: 0.7, y: 0.25, type: 'village', orbColor: '#7a9a5a' },
    { id: 'underwater_village', name: 'Underwater Village', x: 0.15, y: 0.65, type: 'village', orbColor: '#3a8aba' },
    { id: 'mushroom_village', name: 'Mushroom Hollow', x: 0.75, y: 0.65, type: 'village', orbColor: '#8a3a8a' },
    { id: 'crystal_village', name: 'Crystal Caverns', x: 0.35, y: 0.8, type: 'village', orbColor: '#4ac8e8' },
    { id: 'shadow_village', name: 'Shadow Thicket', x: 0.65, y: 0.8, type: 'village', orbColor: '#6a4a8a' },
    { id: 'great_tree_entrance', name: 'The Great Tree', x: 0.5, y: 0.15, type: 'greattree' },
  ];

  // Path lines connecting locations
  const paths = [
    ['starting_glade', 'forest_crossroads'],
    ['forest_crossroads', 'treetop_village'],
    ['forest_crossroads', 'hill_village'],
    ['forest_crossroads', 'underwater_village'],
    ['forest_crossroads', 'mushroom_village'],
    ['forest_crossroads', 'crystal_village'],
    ['forest_crossroads', 'shadow_village'],
    ['forest_crossroads', 'great_tree_entrance'],
  ];

  ctx.strokeStyle = 'rgba(120,100,60,0.3)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  for (const [from, to] of paths) {
    const fromLoc = locations.find(l => l.id === from);
    const toLoc = locations.find(l => l.id === to);
    if (fromLoc && toLoc) {
      ctx.beginPath();
      ctx.moveTo(mx + 30 + fromLoc.x * (mw - 60), my + 50 + fromLoc.y * (mh - 70));
      ctx.lineTo(mx + 30 + toLoc.x * (mw - 60), my + 50 + toLoc.y * (mh - 70));
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Draw location icons
  for (const loc of locations) {
    const lx = mx + 30 + loc.x * (mw - 60);
    const ly = my + 50 + loc.y * (mh - 70);
    const isCurrent = G.areaId === loc.id;
    const hasOrb = loc.orbColor && G.orbs.includes(loc.id);

    // Village icon (house)
    if (loc.type === 'village') {
      // House shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(lx - 5, ly - 2, 12, 10);
      // House body
      ctx.fillStyle = '#7a5a3a';
      ctx.fillRect(lx - 4, ly, 10, 8);
      // Roof
      ctx.fillStyle = '#5a3a1a';
      ctx.beginPath(); ctx.moveTo(lx - 6, ly); ctx.lineTo(lx + 1, ly - 7); ctx.lineTo(lx + 8, ly); ctx.closePath(); ctx.fill();
      // Door
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(lx, ly + 3, 3, 5);
      // Window
      ctx.fillStyle = '#ddcc44';
      ctx.fillRect(lx - 2, ly + 2, 2, 2);
      // Chimney + smoke
      ctx.fillStyle = '#5a4a3a';
      ctx.fillRect(lx + 4, ly - 5, 2, 5);
      ctx.fillStyle = 'rgba(150,150,150,0.2)';
      for (let si = 0; si < 3; si++) {
        ctx.beginPath();
        ctx.arc(lx + 5 + Math.sin(t * 0.5 + si) * 2, ly - 7 - si * 4, 1.5 + si * 0.5, 0, PI2);
        ctx.fill();
      }
      // Orb glow
      if (loc.orbColor) {
        const oGlow = ctx.createRadialGradient(lx + 1, ly + 4, 0, lx + 1, ly + 4, hasOrb ? 18 : 10);
        oGlow.addColorStop(0, `${loc.orbColor}${hasOrb ? '44' : '15'}`);
        oGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = oGlow;
        ctx.fillRect(lx - 18, ly - 14, 40, 40);
      }
    } else if (loc.type === 'greattree') {
      // Great tree icon
      ctx.fillStyle = '#4a3a1a';
      ctx.fillRect(lx - 2, ly, 5, 10);
      ctx.fillStyle = '#3a6a2a';
      ctx.beginPath(); ctx.arc(lx + 1, ly - 2, 10, 0, PI2); ctx.fill();
      ctx.fillStyle = '#4a7a3a';
      ctx.beginPath(); ctx.arc(lx - 1, ly - 5, 7, 0, PI2); ctx.fill();
      // Glow
      const tGlow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 15);
      tGlow.addColorStop(0, 'rgba(200,180,80,0.15)');
      tGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = tGlow;
      ctx.fillRect(lx - 15, ly - 15, 30, 30);
    } else {
      // Generic location dot
      ctx.fillStyle = '#6a5a3a';
      ctx.beginPath(); ctx.arc(lx, ly, 4, 0, PI2); ctx.fill();
    }

    // Current location pulse ring
    if (isCurrent) {
      const pulseR = 12 + Math.sin(t * 3) * 4;
      ctx.strokeStyle = `rgba(255,220,80,${0.3 + Math.sin(t * 3) * 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(lx + 1, ly + 2, pulseR, 0, PI2); ctx.stroke();
    }

    // Location name
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isCurrent ? '#ffe880' : '#8a7a5a';
    ctx.fillText(loc.name, lx + 1, ly + 18);
  }

  // "Here be dragons" text in corner
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.font = 'italic 10px monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('Here be dragons...', mx + mw - 20, my + mh - 15);
  ctx.restore();

  // Legend
  const legX = mx + 15, legY = my + mh - 50;
  ctx.font = '8px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('Legend:', legX, legY);
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(legX, legY + 4, 6, 6);
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('Village', legX + 10, legY + 10);
  ctx.fillStyle = '#ffe880';
  ctx.beginPath(); ctx.arc(legX + 3, legY + 20, 3, 0, PI2); ctx.fill();
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('You', legX + 10, legY + 23);

  // Close hint
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('Press M to close', mx + mw / 2, my + mh - 10);

  if (consumePress('KeyM') || consumePress('Escape')) {
    G.mapOpen = false;
  }
}

// ============================================================
// renderShop — Rich wood interior with item display
// ============================================================
function renderShop() {
  if (!G.shopInventory) return;
  const t = G.time;
  const th = G.area?.theme || 'forest';
  const sx = 40, sy = 40, sw = canvas.width - 80, sh = canvas.height - 80;

  // Dim
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(sx + 6, sy + 6, sw, sh);

  // Wood bg with grain
  const woodGrad = ctx.createLinearGradient(sx, sy, sx + sw * 0.1, sy + sh);
  woodGrad.addColorStop(0, 'rgba(50,30,15,0.97)');
  woodGrad.addColorStop(0.3, 'rgba(40,24,12,0.98)');
  woodGrad.addColorStop(0.7, 'rgba(35,20,10,0.98)');
  woodGrad.addColorStop(1, 'rgba(45,28,14,0.97)');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(sx, sy, sw, sh);

  // Wood grain
  ctx.strokeStyle = 'rgba(70,45,20,0.08)';
  ctx.lineWidth = 0.8;
  for (let gy = sy + 5; gy < sy + sh - 5; gy += 3) {
    ctx.beginPath();
    ctx.moveTo(sx + 5, gy);
    for (let gx = sx + 5; gx < sx + sw - 5; gx += 8) {
      ctx.lineTo(gx, gy + Math.sin(gx * 0.04 + gy * 0.02) * 1.2);
    }
    ctx.stroke();
  }

  drawOrnateFrame(sx, sy, sw, sh, th);

  // Shop sign
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillText('SHOP', sx + sw / 2 + 1, sy + 30);
  ctx.fillStyle = '#c8a860';
  ctx.fillText('SHOP', sx + sw / 2, sy + 29);

  // Gold display
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe880';
  ctx.fillText(`Gold: ${G.coins || 0}`, sx + sw - 15, sy + 30);

  // Item grid
  const items = G.shopInventory;
  const cols = Math.min(4, items.length);
  const itemW = Math.min(140, (sw - 40) / cols);
  const startX = sx + (sw - cols * itemW) / 2;
  const startY = sy + 50;

  for (let i = 0; i < items.length; i++) {
    const item = ITEMS[items[i]];
    if (!item) continue;
    const ix = startX + (i % cols) * itemW;
    const iy = startY + Math.floor(i / cols) * 90;
    const isSelected = G.selectedShopItem === i;
    const canAfford = (G.coins || 0) >= (item.cost || 0);

    // Item card bg
    drawPanel(ix, iy, itemW - 8, 80, isSelected ? '#c8a860' : '#5a5a3a');
    if (isSelected) {
      ctx.strokeStyle = `rgba(200,180,100,${0.3 + Math.sin(t * 4) * 0.2})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(ix - 2, iy - 2, itemW - 4, 84);
    }

    // Gem icon
    const gemColor = item.atk ? '#cc3333' : item.speed ? '#3388cc' : item.hp ? '#33cc33' : '#ccaa44';
    drawGemIcon(ix + 20, iy + 25, 8, gemColor, t);

    // Item name
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = canAfford ? '#ddcc88' : '#665544';
    ctx.fillText(item.name || items[i], ix + 38, iy + 22);

    // Stat changes
    ctx.font = '9px monospace';
    let statY = iy + 36;
    if (item.atk) { ctx.fillStyle = '#cc6644'; ctx.fillText(`ATK +${item.atk}`, ix + 38, statY); statY += 12; }
    if (item.speed) { ctx.fillStyle = '#4488cc'; ctx.fillText(`SPD +${item.speed}`, ix + 38, statY); statY += 12; }
    if (item.hp) { ctx.fillStyle = '#44cc44'; ctx.fillText(`HP +${item.hp}`, ix + 38, statY); statY += 12; }

    // Price
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = canAfford ? '#ffe880' : '#884444';
    ctx.fillText(`${item.cost || 0}g`, ix + 10, iy + 72);
    if (!canAfford) {
      ctx.fillStyle = 'rgba(255,0,0,0.15)';
      ctx.fillRect(ix, iy, itemW - 8, 80);
    }
  }

  // Controls
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('Arrow Keys: Select  |  ENTER: Buy  |  ESC: Close', sx + sw / 2, sy + sh - 12);
}

// ============================================================
// renderInventory — Leather-bound book with stats and items
// ============================================================
function renderInventory() {
  if (!G.inventoryOpen) return;
  const t = G.time;
  const ix = 50, iy = 40, iw = canvas.width - 100, ih = canvas.height - 80;

  // Dim
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(ix + 6, iy + 6, iw, ih);

  // Leather bg
  const leatherGrad = ctx.createLinearGradient(ix, iy, ix + iw * 0.15, iy + ih);
  leatherGrad.addColorStop(0, 'rgba(55,30,15,0.97)');
  leatherGrad.addColorStop(0.3, 'rgba(45,24,12,0.98)');
  leatherGrad.addColorStop(0.7, 'rgba(40,20,10,0.98)');
  leatherGrad.addColorStop(1, 'rgba(50,28,14,0.97)');
  ctx.fillStyle = leatherGrad;
  ctx.fillRect(ix, iy, iw, ih);

  // Leather texture
  ctx.strokeStyle = 'rgba(80,50,25,0.06)';
  ctx.lineWidth = 0.5;
  for (let yy = iy + 5; yy < iy + ih; yy += 4) {
    ctx.beginPath();
    ctx.moveTo(ix + 5, yy);
    for (let xx = ix + 5; xx < ix + iw - 5; xx += 6) {
      ctx.lineTo(xx, yy + Math.sin(xx * 0.08 + yy * 0.05) * 0.8);
    }
    ctx.stroke();
  }

  // Spine ridge (center divide)
  const spineX = ix + iw / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fillRect(spineX - 3, iy, 6, ih);
  ctx.strokeStyle = '#4a2a14';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(spineX, iy + 10); ctx.lineTo(spineX, iy + ih - 10); ctx.stroke();

  // Stitching border
  ctx.strokeStyle = 'rgba(120,80,40,0.15)';
  ctx.lineWidth = 0.5;
  ctx.setLineDash([2, 3]);
  ctx.strokeRect(ix + 8, iy + 8, iw - 16, ih - 16);
  ctx.setLineDash([]);

  drawOrnateFrame(ix, iy, iw, ih, G.area?.theme || 'forest');

  // Title
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c8a860';
  ctx.fillText('INVENTORY', ix + iw / 2, iy + 28);

  // ===== LEFT PAGE: Stats =====
  const lpX = ix + 20, lpY = iy + 45;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ccbb88';
  ctx.fillText('Stats', lpX, lpY);

  const stats = [
    { icon: '⚔', name: 'ATK', value: G.player.atk, max: 50, color: '#cc4444' },
    { icon: '❤', name: 'HP', value: G.player.maxHp, max: 200, color: '#44cc44' },
    { icon: '⚡', name: 'SPD', value: Math.floor(G.player.speed * 10), max: 50, color: '#4488cc' },
  ];

  for (let si = 0; si < stats.length; si++) {
    const stat = stats[si];
    const sy2 = lpY + 20 + si * 40;
    // Icon
    ctx.font = '14px monospace';
    ctx.fillStyle = stat.color;
    ctx.fillText(stat.icon, lpX, sy2 + 4);
    // Label
    ctx.font = '10px monospace';
    ctx.fillStyle = '#8a7a5a';
    ctx.fillText(stat.name, lpX + 20, sy2 + 4);
    // Bar
    const barX2 = lpX + 50, barW2 = spineX - ix - 80, barH2 = 12;
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(barX2, sy2 - 4, barW2, barH2);
    const fillW = barW2 * Math.min(1, stat.value / stat.max);
    const sGrad = ctx.createLinearGradient(barX2, sy2 - 4, barX2, sy2 - 4 + barH2);
    sGrad.addColorStop(0, lightenColor(stat.color, 20));
    sGrad.addColorStop(1, lightenColor(stat.color, -20));
    ctx.fillStyle = sGrad;
    ctx.fillRect(barX2, sy2 - 4, fillW, barH2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(barX2, sy2 - 4, fillW, barH2 * 0.3);
    // Value
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#ddcc88';
    ctx.fillText(`${stat.value}`, barX2 + barW2 + 5, sy2 + 4);
  }

  // ===== RIGHT PAGE: Items =====
  const rpX = spineX + 20, rpY = iy + 45;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ccbb88';
  ctx.fillText('Items', rpX, rpY);

  const playerItems = G.player.items || [];
  if (playerItems.length === 0) {
    ctx.font = 'italic 11px monospace';
    ctx.fillStyle = '#5a4a3a';
    ctx.fillText('No items collected', rpX + 10, rpY + 30);
  } else {
    for (let ii = 0; ii < playerItems.length; ii++) {
      const item = ITEMS[playerItems[ii]];
      if (!item) continue;
      const iiY = rpY + 18 + ii * 28;
      const isSelected = G.selectedInventoryItem === ii;
      const isEquipped = G.player.equippedItem === playerItems[ii];

      // Slot bg
      if (isSelected) {
        ctx.fillStyle = 'rgba(200,180,100,0.08)';
        ctx.fillRect(rpX, iiY - 6, iw / 2 - 50, 24);
      }
      if (isEquipped) {
        ctx.strokeStyle = '#c8a860';
        ctx.lineWidth = 1;
        ctx.strokeRect(rpX - 2, iiY - 7, iw / 2 - 46, 25);
      }

      // Gem icon
      const gemColor = item.atk ? '#cc3333' : item.speed ? '#3388cc' : item.hp ? '#33cc33' : '#ccaa44';
      drawGemIcon(rpX + 10, iiY + 4, 6, gemColor, t);

      // Item name
      ctx.font = '10px monospace';
      ctx.fillStyle = isEquipped ? '#ffe880' : '#ccbb88';
      ctx.fillText(item.name || playerItems[ii], rpX + 24, iiY + 8);
      if (isEquipped) {
        ctx.fillStyle = '#8a7a3a';
        ctx.font = '8px monospace';
        ctx.fillText('[E]', rpX + 24 + ctx.measureText(item.name || playerItems[ii]).width + 4, iiY + 8);
      }
    }
  }

  // Controls
  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a7a5a';
  ctx.fillText('Arrow Keys: Select  |  ENTER: Equip  |  I/ESC: Close', ix + iw / 2, iy + ih - 12);

  if (consumePress('KeyI') || consumePress('Escape')) {
    G.inventoryOpen = false;
  }
}

// ============================================================
// renderGameOver — Dramatic death screen
// ============================================================
function renderGameOver(dt) {
  G.gameOverTimer = (G.gameOverTimer || 0) + (dt || 0.016);
  const t = G.gameOverTimer;

  // Initialize cracks and embers
  if (_gameOverCracks.length === 0) {
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * PI2;
      const length = 40 + Math.random() * 100;
      const segments = [];
      let cx = canvas.width / 2, cy = canvas.height / 2;
      for (let s = 0; s < 8; s++) {
        cx += Math.cos(angle + (Math.random() - 0.5) * 0.8) * (length / 8);
        cy += Math.sin(angle + (Math.random() - 0.5) * 0.8) * (length / 8);
        segments.push({ x: cx, y: cy });
      }
      _gameOverCracks.push(segments);
    }
  }
  if (_gameOverEmbers.length < 60) {
    _gameOverEmbers.push({
      x: canvas.width * 0.3 + Math.random() * canvas.width * 0.4,
      y: canvas.height + Math.random() * 20,
      vx: (Math.random() - 0.5) * 1.5,
      vy: -1 - Math.random() * 3,
      size: 1 + Math.random() * 3,
      life: 1,
      color: Math.random() > 0.6 ? [200, 200, 200] : Math.random() > 0.3 ? [255, 150, 50] : [255, 80, 30],
    });
  }

  // Radial red/dark overlay
  const overlayAlpha = Math.min(0.75, t * 0.3);
  const overlay = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 50, canvas.width / 2, canvas.height / 2, canvas.width * 0.6);
  overlay.addColorStop(0, `rgba(60,0,0,${overlayAlpha * 0.5})`);
  overlay.addColorStop(0.5, `rgba(30,0,0,${overlayAlpha * 0.7})`);
  overlay.addColorStop(1, `rgba(0,0,0,${overlayAlpha})`);
  ctx.fillStyle = overlay;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Crack effect (grow in over time)
  const crackProgress = Math.min(1, t * 0.4);
  if (crackProgress > 0) {
    for (const crack of _gameOverCracks) {
      const visSegs = Math.floor(crack.length * crackProgress);
      if (visSegs < 2) continue;
      // Dark edge
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2, canvas.height / 2);
      for (let i = 0; i < visSegs; i++) ctx.lineTo(crack[i].x, crack[i].y);
      ctx.stroke();
      // White line
      ctx.strokeStyle = `rgba(255,255,255,${0.6 * crackProgress})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2, canvas.height / 2);
      for (let i = 0; i < visSegs; i++) ctx.lineTo(crack[i].x, crack[i].y);
      ctx.stroke();
    }
  }

  // Update and render embers
  for (let i = _gameOverEmbers.length - 1; i >= 0; i--) {
    const e = _gameOverEmbers[i];
    e.x += e.vx;
    e.y += e.vy;
    e.vy -= 0.02;
    e.vx += (Math.random() - 0.5) * 0.1;
    e.life -= 0.005;
    if (e.life <= 0 || e.y < -20) { _gameOverEmbers.splice(i, 1); continue; }
    const [er, eg, eb] = e.color;
    ctx.fillStyle = `rgba(${er},${eg},${eb},${e.life * 0.6})`;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.size * e.life, 0, PI2); ctx.fill();
    // Glow
    ctx.fillStyle = `rgba(${er},${eg},${eb},${e.life * 0.15})`;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.size * 3, 0, PI2); ctx.fill();
  }

  // "YOU DIED" text
  if (t > 0.5) {
    const textAlpha = Math.min(1, (t - 0.5) * 1.5);
    const shake = t < 1.5 ? Math.sin(t * 20) * 3 * (1.5 - t) : 0;
    ctx.save();
    ctx.translate(canvas.width / 2 + shake, canvas.height / 2 - 30);
    // Text shadow
    ctx.font = 'bold 60px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(0,0,0,${textAlpha * 0.5})`;
    ctx.fillText('YOU DIED', 3, 3);
    // Gradient text
    const textGrad = ctx.createLinearGradient(-120, -30, 120, 30);
    textGrad.addColorStop(0, `rgba(200,30,30,${textAlpha})`);
    textGrad.addColorStop(0.5, `rgba(255,50,30,${textAlpha})`);
    textGrad.addColorStop(1, `rgba(180,20,20,${textAlpha})`);
    ctx.fillStyle = textGrad;
    ctx.fillText('YOU DIED', 0, 0);
    // Outer glow
    ctx.fillStyle = `rgba(255,30,30,${textAlpha * 0.1})`;
    ctx.font = 'bold 62px monospace';
    ctx.fillText('YOU DIED', 0, 0);
    ctx.restore();
  }

  // Respawn prompt
  if (t > 2.5) {
    const promptAlpha = 0.5 + Math.sin(G.time * 3) * 0.3;
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(200,180,120,${promptAlpha})`;
    ctx.fillText('Press ENTER to Respawn', canvas.width / 2, canvas.height / 2 + 40);

    if (consumePress('Enter')) {
      _gameOverCracks = [];
      _gameOverEmbers = [];
      G.gameOverTimer = 0;
      newGame();
    }
  }

  // Vignette
  const vig = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.width * 0.2, canvas.width / 2, canvas.height / 2, canvas.width * 0.7);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, `rgba(0,0,0,${Math.min(0.5, t * 0.2)})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// ============================================================
// renderVictory — Golden celebration screen
// ============================================================
function renderVictory(dt) {
  G.victoryTimer = (G.victoryTimer || 0) + (dt || 0.016);
  const vt = G.victoryTimer;
  const t = G.time;

  // Spawn fireworks
  if (vt > 1 && _victoryFireworks.length < 50 && Math.random() < 0.08) {
    const orbColors = ['#d4aa40', '#7a9a5a', '#3a8aba', '#8a3a8a', '#4ac8e8', '#6a4a8a'];
    const color = orbColors[Math.floor(Math.random() * orbColors.length)];
    const fx = canvas.width * 0.1 + Math.random() * canvas.width * 0.8;
    const fy = canvas.height * 0.1 + Math.random() * canvas.height * 0.4;
    for (let p = 0; p < 25; p++) {
      const angle = Math.random() * PI2;
      const speed = 1 + Math.random() * 4;
      _victoryFireworks.push({
        x: fx, y: fy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        color,
        size: 1 + Math.random() * 2,
      });
    }
  }
  // Spawn confetti
  if (vt > 0.5 && _victoryConfetti.length < 80 && Math.random() < 0.15) {
    _victoryConfetti.push({
      x: Math.random() * canvas.width,
      y: -10,
      vx: (Math.random() - 0.5) * 2,
      vy: 1 + Math.random() * 2,
      rot: Math.random() * PI2,
      rotSpeed: (Math.random() - 0.5) * 0.2,
      w: 3 + Math.random() * 4,
      h: 2 + Math.random() * 3,
      color: ['#ffdd44', '#ff6644', '#44aaff', '#44dd44', '#dd44dd', '#ff8844'][Math.floor(Math.random() * 6)],
      life: 1,
    });
  }
  // Spawn stars
  if (vt > 0.3 && _victoryStars.length < 40 && Math.random() < 0.1) {
    _victoryStars.push({
      x: canvas.width / 2 + (Math.random() - 0.5) * canvas.width * 0.6,
      y: canvas.height / 2 + (Math.random() - 0.5) * canvas.height * 0.3,
      vy: -0.5 - Math.random() * 1.5,
      size: 1 + Math.random() * 3,
      life: 1,
    });
  }

  // Golden radial glow
  const glowAlpha = Math.min(0.6, vt * 0.15);
  const glow = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 0, canvas.width / 2, canvas.height / 2, canvas.width * 0.6);
  glow.addColorStop(0, `rgba(255,220,100,${glowAlpha * 0.3})`);
  glow.addColorStop(0.3, `rgba(255,200,80,${glowAlpha * 0.15})`);
  glow.addColorStop(0.6, `rgba(200,150,50,${glowAlpha * 0.08})`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Rotating light beams
  if (vt > 0.5) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.08, (vt - 0.5) * 0.03);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    for (let bi = 0; bi < 12; bi++) {
      const ba = bi * PI2 / 12 + t * 0.3;
      ctx.fillStyle = '#ffe880';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ba - 0.05) * canvas.width, Math.sin(ba - 0.05) * canvas.width);
      ctx.lineTo(Math.cos(ba + 0.05) * canvas.width, Math.sin(ba + 0.05) * canvas.width);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Update and render fireworks
  for (let i = _victoryFireworks.length - 1; i >= 0; i--) {
    const p = _victoryFireworks[i];
    p.x += p.vx; p.y += p.vy;
    p.vy += 0.03;
    p.vx *= 0.98;
    p.life -= 0.015;
    if (p.life <= 0) { _victoryFireworks.splice(i, 1); continue; }
    ctx.fillStyle = `${p.color}${Math.floor(p.life * 200).toString(16).padStart(2, '0')}`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * p.life, 0, PI2); ctx.fill();
    // Trail
    ctx.fillStyle = `${p.color}${Math.floor(p.life * 80).toString(16).padStart(2, '0')}`;
    ctx.beginPath(); ctx.arc(p.x - p.vx, p.y - p.vy, p.size * p.life * 0.5, 0, PI2); ctx.fill();
  }

  // Update and render confetti
  for (let i = _victoryConfetti.length - 1; i >= 0; i--) {
    const c = _victoryConfetti[i];
    c.x += c.vx; c.y += c.vy;
    c.rot += c.rotSpeed;
    c.life -= 0.003;
    if (c.life <= 0 || c.y > canvas.height + 20) { _victoryConfetti.splice(i, 1); continue; }
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = `${c.color}${Math.floor(c.life * 200).toString(16).padStart(2, '0')}`;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }

  // Update and render stars
  for (let i = _victoryStars.length - 1; i >= 0; i--) {
    const s = _victoryStars[i];
    s.y += s.vy;
    s.life -= 0.008;
    if (s.life <= 0) { _victoryStars.splice(i, 1); continue; }
    ctx.fillStyle = `rgba(255,255,200,${s.life * 0.6})`;
    // 4-point star
    const sr = s.size;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - sr * 2);
    ctx.lineTo(s.x + sr * 0.3, s.y - sr * 0.3);
    ctx.lineTo(s.x + sr * 2, s.y);
    ctx.lineTo(s.x + sr * 0.3, s.y + sr * 0.3);
    ctx.lineTo(s.x, s.y + sr * 2);
    ctx.lineTo(s.x - sr * 0.3, s.y + sr * 0.3);
    ctx.lineTo(s.x - sr * 2, s.y);
    ctx.lineTo(s.x - sr * 0.3, s.y - sr * 0.3);
    ctx.closePath();
    ctx.fill();
  }

  // "VICTORY" text
  if (vt > 0.3) {
    const textAlpha = Math.min(1, (vt - 0.3) * 1.5);
    const y = canvas.height / 2 - 50;
    ctx.font = 'bold 56px monospace';
    ctx.textAlign = 'center';
    // Shadow
    ctx.fillStyle = `rgba(0,0,0,${textAlpha * 0.4})`;
    ctx.fillText('VICTORY', canvas.width / 2 + 3, y + 3);
    // Golden gradient
    const tGrad = ctx.createLinearGradient(canvas.width / 2 - 140, y - 30, canvas.width / 2 + 140, y + 30);
    tGrad.addColorStop(0, `rgba(200,160,40,${textAlpha})`);
    tGrad.addColorStop(0.3, `rgba(255,220,80,${textAlpha})`);
    tGrad.addColorStop(0.5, `rgba(255,240,160,${textAlpha})`);
    tGrad.addColorStop(0.7, `rgba(255,220,80,${textAlpha})`);
    tGrad.addColorStop(1, `rgba(200,160,40,${textAlpha})`);
    ctx.fillStyle = tGrad;
    ctx.fillText('VICTORY', canvas.width / 2, y);
    // Animated shine sweep
    const shineX = ((t * 60) % 400) - 200;
    ctx.save();
    ctx.globalAlpha = textAlpha * 0.3;
    const shine = ctx.createLinearGradient(canvas.width / 2 + shineX - 20, 0, canvas.width / 2 + shineX + 20, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0)');
    shine.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fillText('VICTORY', canvas.width / 2, y);
    ctx.restore();
  }

  // Staged text reveals
  if (vt > 2) {
    ctx.font = '16px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(200,180,120,${Math.min(1, (vt - 2) * 2)})`;
    ctx.fillText('The Great Tree is saved!', canvas.width / 2, canvas.height / 2 + 10);
  }
  if (vt > 3.5) {
    ctx.fillStyle = `rgba(200,180,120,${Math.min(1, (vt - 3.5) * 2)})`;
    ctx.fillText('All six orbs have been restored.', canvas.width / 2, canvas.height / 2 + 35);
  }
  if (vt > 5) {
    ctx.font = '14px monospace';
    ctx.fillStyle = `rgba(160,140,100,${Math.min(1, (vt - 5) * 2)})`;
    ctx.fillText(`Orbs collected: ${G.orbs.length}/6  |  Bosses defeated: ${G.bossesDefeated.length}`, canvas.width / 2, canvas.height / 2 + 65);
  }
  if (vt > 7) {
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = `rgba(200,180,100,${Math.min(1, (vt - 7) * 1.5)})`;
    ctx.fillText('WILDBORNE', canvas.width / 2, canvas.height / 2 + 100);
    ctx.font = '14px monospace';
    ctx.fillStyle = `rgba(140,120,80,${Math.min(0.8, (vt - 7) * 1.5)})`;
    ctx.fillText('A bug\'s journey through a world of wonder', canvas.width / 2, canvas.height / 2 + 125);
  }

  // New game prompt
  if (vt > 8) {
    const promptAlpha = 0.4 + Math.sin(t * 3) * 0.3;
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = `rgba(255,220,100,${promptAlpha})`;
    ctx.fillText('Press ENTER for New Game', canvas.width / 2, canvas.height / 2 + 160);

    if (consumePress('Enter')) {
      _victoryFireworks = [];
      _victoryConfetti = [];
      _victoryStars = [];
      G.victoryTimer = 0;
      newGame();
    }
  }

  ctx.globalAlpha = 1;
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
