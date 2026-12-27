const canvas = document.getElementById('forest');
const ctx = canvas.getContext('2d');

let w, h;

function resize() {
  w = canvas.width = window.innerWidth;
  h = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// --- Trees ---
const trees = [];
const NUM_TREES = 160;

for (let i = 0; i < NUM_TREES; i++) {
  const layer = Math.random();
  const depth = 0.15 + layer * 0.85;
  const isTall = Math.random() < 0.6;
  const baseHeight = isTall ? (120 + Math.random() * 160) : (70 + Math.random() * 110);
  trees.push({
    x: Math.random() * 1.6 - 0.3,
    height: baseHeight * depth,
    width: (18 + Math.random() * 28) * depth,
    depth,
    swayOffset: Math.random() * Math.PI * 2,
    swaySpeed: 0.2 + Math.random() * 0.4,
    swayAmount: (0.3 + Math.random() * 0.7) / depth,
    branches: 5 + Math.floor(Math.random() * 5),
    crownFullness: 0.7 + Math.random() * 0.5,
  });
}

trees.sort((a, b) => a.depth - b.depth);

// --- Ground plants ---
const plants = [];
const NUM_PLANTS = 80;

for (let i = 0; i < NUM_PLANTS; i++) {
  plants.push({
    x: Math.random(),
    yOffset: Math.random() * 15,
    size: 3 + Math.random() * 8,
    blades: 3 + Math.floor(Math.random() * 5),
    swayOffset: Math.random() * Math.PI * 2,
    swaySpeed: 0.5 + Math.random() * 0.8,
    type: Math.random() < 0.4 ? 'fern' : 'bush',
  });
}

// --- Birds ---
const birds = [];
const NUM_BIRDS = 12;

for (let i = 0; i < NUM_BIRDS; i++) {
  birds.push({
    x: Math.random() * 1.2 - 0.1,
    y: 0.08 + Math.random() * 0.45,
    speed: 0.015 + Math.random() * 0.025,
    flapSpeed: 3 + Math.random() * 4,
    flapOffset: Math.random() * Math.PI * 2,
    size: 1.5 + Math.random() * 2.5,
    drift: Math.random() * Math.PI * 2,
    driftAmount: 0.01 + Math.random() * 0.03,
    driftSpeed: 0.2 + Math.random() * 0.3,
    alpha: 0.3 + Math.random() * 0.4,
  });
}

function drawTree(tree, time) {
  const baseX = tree.x * w;
  const baseY = h + 20;
  const sway = Math.sin(time * tree.swaySpeed + tree.swayOffset) * tree.swayAmount;
  const gustSway = Math.sin(time * 0.15 + tree.swayOffset * 0.5) * tree.swayAmount * 0.5;
  const totalSway = sway + gustSway;

  const alpha = 0.2 + tree.depth * 0.5;
  const green = Math.floor(25 + tree.depth * 35);
  const red = Math.floor(10 + tree.depth * 15);

  ctx.save();
  ctx.translate(baseX, baseY);

  const trunkTop = -tree.height;
  const trunkSway = totalSway * 0.5;
  const trunkWidth = tree.width * 0.08;

  ctx.beginPath();
  ctx.moveTo(-trunkWidth, 0);
  ctx.bezierCurveTo(
    -trunkWidth * 0.8, trunkTop * 0.4,
    trunkSway * 0.4 - trunkWidth * 0.3, trunkTop * 0.7,
    trunkSway, trunkTop
  );
  ctx.bezierCurveTo(
    trunkSway * 0.4 + trunkWidth * 0.3, trunkTop * 0.7,
    trunkWidth * 0.8, trunkTop * 0.4,
    trunkWidth, 0
  );
  ctx.fillStyle = `rgba(${red}, ${Math.floor(green * 0.4)}, ${Math.floor(green * 0.15)}, ${alpha * 0.7})`;
  ctx.fill();

  const layers = tree.branches;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const progress = 0.3 + t * 0.65;
    const y = trunkTop * progress;
    const layerSway = totalSway * (0.3 + t * 0.7);
    const spread = tree.width * tree.crownFullness * (1.3 - t * 0.4);
    const layerH = tree.height * (0.22 + (1 - t) * 0.12);

    ctx.beginPath();
    ctx.ellipse(
      layerSway, y - layerH * 0.4,
      spread * 0.55, layerH * 0.55,
      0, 0, Math.PI * 2
    );
    ctx.fillStyle = `rgba(${red}, ${green}, ${Math.floor(green * 0.35)}, ${alpha * (0.4 + t * 0.35)})`;
    ctx.fill();

    if (i % 2 === 0) {
      ctx.beginPath();
      ctx.ellipse(
        layerSway + spread * 0.2, y - layerH * 0.25,
        spread * 0.35, layerH * 0.4,
        0, 0, Math.PI * 2
      );
      ctx.fillStyle = `rgba(${red + 3}, ${green + 5}, ${Math.floor(green * 0.4)}, ${alpha * (0.3 + t * 0.25)})`;
      ctx.fill();
    }
  }

  const crownSway = totalSway * 1.1;
  ctx.beginPath();
  ctx.ellipse(
    crownSway, trunkTop * 0.92 - tree.height * 0.12,
    tree.width * tree.crownFullness * 0.35,
    tree.height * 0.15,
    0, 0, Math.PI * 2
  );
  ctx.fillStyle = `rgba(${red}, ${green + 3}, ${Math.floor(green * 0.35)}, ${alpha * 0.5})`;
  ctx.fill();

  ctx.restore();
}

function drawGround(time) {
  // rolling ground hills
  ctx.beginPath();
  ctx.moveTo(0, h);
  const groundY = h * 0.92;
  for (let x = 0; x <= w; x += 2) {
    const hill = Math.sin(x * 0.005 + 1.2) * 6
      + Math.sin(x * 0.012 + 0.5) * 3
      + Math.sin(x * 0.025) * 1.5;
    ctx.lineTo(x, groundY + hill);
  }
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const groundGrad = ctx.createLinearGradient(0, groundY - 20, 0, h);
  groundGrad.addColorStop(0, 'rgba(22, 35, 18, 0.9)');
  groundGrad.addColorStop(0.3, 'rgba(18, 28, 14, 0.95)');
  groundGrad.addColorStop(1, 'rgba(10, 15, 8, 1)');
  ctx.fillStyle = groundGrad;
  ctx.fill();

  // grass tufts and ferns
  for (const plant of plants) {
    const px = plant.x * w;
    const hillOffset = Math.sin(px * 0.005 + 1.2) * 6
      + Math.sin(px * 0.012 + 0.5) * 3
      + Math.sin(px * 0.025) * 1.5;
    const py = groundY + hillOffset - plant.yOffset * 0.3;
    const sway = Math.sin(time * plant.swaySpeed + plant.swayOffset) * 2;

    ctx.save();
    ctx.translate(px, py);

    if (plant.type === 'fern') {
      for (let b = 0; b < plant.blades; b++) {
        const angle = -Math.PI / 2 + (b - plant.blades / 2) * 0.3 + sway * 0.05;
        const len = plant.size * (0.7 + Math.random() * 0.3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const tipX = Math.cos(angle) * len + sway;
        const tipY = Math.sin(angle) * len;
        const cpX = Math.cos(angle) * len * 0.5 + sway * 0.5;
        const cpY = Math.sin(angle) * len * 0.6;
        ctx.quadraticCurveTo(cpX, cpY, tipX, tipY);
        ctx.strokeStyle = 'rgba(30, 55, 25, 0.7)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.ellipse(sway * 0.5, -plant.size * 0.3, plant.size * 0.6, plant.size * 0.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(25, 45, 20, 0.6)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(sway * 0.3 + 2, -plant.size * 0.35, plant.size * 0.4, plant.size * 0.28, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 52, 24, 0.4)';
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawBird(bird, time) {
  const flap = Math.sin(time * bird.flapSpeed + bird.flapOffset);
  const driftY = Math.sin(time * bird.driftSpeed + bird.drift) * bird.driftAmount * h;

  let bx = bird.x * w;
  let by = bird.y * h + driftY;

  ctx.save();
  ctx.translate(bx, by);
  ctx.strokeStyle = `rgba(180, 175, 160, ${bird.alpha})`;
  ctx.lineWidth = 0.8;
  ctx.lineCap = 'round';

  const wingSpan = bird.size;
  const wingLift = flap * wingSpan * 0.6;

  // left wing
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-wingSpan * 0.5, wingLift * 0.7, -wingSpan, wingLift);
  ctx.stroke();

  // right wing
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(wingSpan * 0.5, wingLift * 0.7, wingSpan, wingLift);
  ctx.stroke();

  ctx.restore();
}

function updateBirds(dt) {
  for (const bird of birds) {
    bird.x += bird.speed * dt;
    if (bird.x > 1.3) {
      bird.x = -0.15;
      bird.y = 0.08 + Math.random() * 0.45;
    }
  }
}

let lastTime = 0;

function draw(time) {
  const t = time / 1000;
  const dt = lastTime ? (time - lastTime) / 1000 : 0;
  lastTime = time;

  ctx.clearRect(0, 0, w, h);

  // background atmosphere
  const fogGrad = ctx.createLinearGradient(0, h * 0.5, 0, h);
  fogGrad.addColorStop(0, 'rgba(10, 10, 15, 0)');
  fogGrad.addColorStop(1, 'rgba(18, 22, 15, 0.3)');
  ctx.fillStyle = fogGrad;
  ctx.fillRect(0, h * 0.5, w, h * 0.5);

  // back-layer trees (depth < 0.5)
  for (const tree of trees) {
    if (tree.depth >= 0.5) break;
    drawTree(tree, t);
  }

  // birds weave between layers
  updateBirds(dt);
  for (const bird of birds) {
    drawBird(bird, t);
  }

  // front-layer trees
  for (const tree of trees) {
    if (tree.depth < 0.5) continue;
    drawTree(tree, t);
  }

  // lush ground
  drawGround(t);

  // mist at the base
  const mistGrad = ctx.createLinearGradient(0, h * 0.82, 0, h);
  mistGrad.addColorStop(0, 'rgba(10, 10, 15, 0)');
  mistGrad.addColorStop(0.4, 'rgba(14, 18, 12, 0.25)');
  mistGrad.addColorStop(1, 'rgba(10, 10, 15, 0.5)');
  ctx.fillStyle = mistGrad;
  ctx.fillRect(0, h * 0.82, w, h * 0.18);

  requestAnimationFrame(draw);
}

requestAnimationFrame(draw);
