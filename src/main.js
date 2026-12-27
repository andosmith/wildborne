const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

canvas.width = 800;
canvas.height = 600;

ctx.fillStyle = '#16213e';
ctx.fillRect(0, 0, canvas.width, canvas.height);

ctx.fillStyle = '#c8b88a';
ctx.font = '24px system-ui';
ctx.textAlign = 'center';
ctx.fillText('Welcome to Wildborne', canvas.width / 2, canvas.height / 2);
