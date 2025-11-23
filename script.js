// script.js — полная версия
// Нативный ES module (можно подключить как <script type="module" src="script.js">)
const GRID_SIZE = 4;
const STORAGE_KEY = 'twenty48_state_v1';
const LEADER_KEY = 'twenty48_leader_v1';

// DOM references
const gridEl = document.getElementById('grid');
const scoreEl = document.getElementById('score');
const btnNew = document.getElementById('btn-new');
const btnUndo = document.getElementById('btn-undo');
const btnLeader = document.getElementById('btn-leader');
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modal-title');
const modalMessage = document.getElementById('modal-message');
const nameRow = document.getElementById('name-row');
const playerName = document.getElementById('player-name');
const saveScoreBtn = document.getElementById('save-score');
const savedMessage = document.getElementById('saved-message');
const modalRestart = document.getElementById('modal-restart');
const modalClose = document.getElementById('modal-close');
const leaderModal = document.getElementById('leader-modal');
const leaderTableBody = document.querySelector('#leader-table tbody');
const leaderClose = document.getElementById('leader-close');
const mobileControls = document.getElementById('mobile-controls');

let state = null; // { grid:[][], score:number, over:boolean, previous:null | {grid,score} }

// --------------------- Utilities ---------------------
function emptyGrid() {
  return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));
}
function cloneGrid(g) {
  return g.map(row => row.slice());
}
function randomInt(a, b) {
  return Math.floor(Math.random() * (b - a + 1)) + a;
}

// --------------------- Storage ---------------------
function saveState() {
  const toSave = {
    grid: state.grid,
    score: state.score,
    over: state.over
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
}
function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

// --------------------- Grid creation ---------------------
function createGridCells() {
  // grid background cells (static, created by JS as required)
  while (gridEl.firstChild) gridEl.removeChild(gridEl.firstChild);
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = r;
      cell.dataset.c = c;
      gridEl.appendChild(cell);
    }
  }
}

// --------------------- Game lifecycle ---------------------
function newGame() {
  state = {
    grid: emptyGrid(),
    score: 0,
    over: false,
    previous: null
  };
  // spawn 1-3 initial tiles
  addRandomTiles(randomInt(1, 3));
  render();
  saveState();
}

function resumeGame(saved) {
  state = {
    grid: saved.grid,
    score: saved.score || 0,
    over: !!saved.over,
    previous: null
  };
  render();
}

// --------------------- Tiles spawning ---------------------
function addRandomTiles(count = 1) {
  const empties = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (state.grid[r][c] === 0) empties.push([r, c]);
    }
  }
  if (empties.length === 0) return;
  count = Math.min(count, empties.length);
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(Math.random() * empties.length);
    const [r, c] = empties.splice(idx, 1)[0];
    // 90% chance for 2, 10% for 4 (classic behavior prefer 2)
    state.grid[r][c] = Math.random() < 0.9 ? 2 : 4;
  }
}

// --------------------- Move logic ---------------------
function rotateGrid(g) {
  // rotate clockwise one time
  const ng = emptyGrid();
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      ng[c][GRID_SIZE - 1 - r] = g[r][c];
    }
  }
  return ng;
}
function rotateNTimes(g, times) {
  let ng = cloneGrid(g);
  for (let i = 0; i < (times % 4 + 4) % 4; i++) ng = rotateGrid(ng);
  return ng;
}

function savePrevious() {
  state.previous = {
    grid: cloneGrid(state.grid),
    score: state.score
  };
}

function canMoveOnGrid(g) {
  // returns true if there's at least one legal move on grid g
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (g[r][c] === 0) return true;
      const v = g[r][c];
      if (r + 1 < GRID_SIZE && g[r + 1][c] === v) return true;
      if (c + 1 < GRID_SIZE && g[r][c + 1] === v) return true;
    }
  }
  return false;
}

function move(direction) {
  // direction: 'left' | 'up' | 'right' | 'down'
  if (!['left', 'up', 'right', 'down'].includes(direction)) return false;
  if (state.over) return false;

  // map direction to number of clockwise rotations to make movement to left
  const map = { left: 0, up: 1, right: 2, down: 3 };
  const times = map[direction];

  // Work on a copy
  let working = rotateNTimes(cloneGrid(state.grid), times);

  // Save previous only if move will change something; we do tentative check below
  const beforeJSON = JSON.stringify(working);

  let moved = false;
  let points = 0;

  // process each row: compress + merge left
  for (let r = 0; r < GRID_SIZE; r++) {
    // take non-zero
    const row = working[r].filter(v => v !== 0);
    // merge leftwards
    for (let i = 0; i < row.length - 1; i++) {
      if (row[i] === row[i + 1]) {
        row[i] = row[i] * 2;
        points += row[i];
        row.splice(i + 1, 1);
      }
    }
    // pad with zeros to the right
    while (row.length < GRID_SIZE) row.push(0);
    // write back
    for (let c = 0; c < GRID_SIZE; c++) {
      if (working[r][c] !== row[c]) moved = true;
      working[r][c] = row[c];
    }
  }

  if (!moved) {
    // nothing changed — do not create previous state
    return false;
  }

  // Save previous (only when actual move happened)
  savePrevious();

  // rotate back
  const rotatedBack = rotateNTimes(working, (4 - times) % 4);
  state.grid = rotatedBack;
  state.score += points;

  // spawn 1 or sometimes 2 tiles (25% chance for 2)
  const addCount = Math.random() < 0.25 ? 2 : 1;
  addRandomTiles(addCount);

  // Check end
  if (!canMoveOnGrid(state.grid)) {
    state.over = true;
  }

  render({ moved: true });
  saveState();
  return true;
}

// Undo last move (not allowed after game over)
function undo() {
  if (!state.previous || state.over) return;
  state.grid = cloneGrid(state.previous.grid);
  state.score = state.previous.score;
  state.previous = null;
  state.over = false;
  render();
  saveState();
}

// --------------------- Rendering ---------------------
function tileColor(v) {
  const colors = [
    '#eee4da', '#ede0c8', '#f2b179', '#f59563', '#f67c5f',
    '#f65e3b', '#edcf72', '#edcc61', '#edc850', '#edc53f',
    '#3c3a32'
  ];
  const pow = Math.max(0, Math.log2(v) - 1);
  return colors[Math.min(colors.length - 1, Math.floor(pow))];
}

function checkMergedInPrevious(r, c, val) {
  if (!state.previous) return false;
  // If previously this cell was 0 and now equals val, and nearby two previous cells summed to val,
  // it's likely a merge. This is a heuristic for showing "merge" animation (not perfect).
  const prev = state.previous.grid;
  // If previous had same value -> not a merged new tile
  if (prev[r][c] === val) return false;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dr, dc] of dirs) {
    const r1 = r + dr, c1 = c + dc;
    if (r1 < 0 || r1 >= GRID_SIZE || c1 < 0 || c1 >= GRID_SIZE) continue;
    if (prev[r1][c1] === val / 2) return true;
  }
  return false;
}

function render(opts = {}) {
  // score
  scoreEl.textContent = state.score;

  // remove old tiles
  const oldTiles = Array.from(gridEl.querySelectorAll('.tile'));
  oldTiles.forEach(t => t.remove());

  // compute layout sizes
  const gridRect = gridEl.getBoundingClientRect();
  // Try to read CSS gap; fallback to 12
  const style = getComputedStyle(gridEl);
  const gap = parseFloat(style.gap) || parseFloat(style.gridGap) || 12;
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const paddingRight = parseFloat(style.paddingRight) || 0;
  const totalGap = (GRID_SIZE - 1) * gap;
  const usableWidth = gridRect.width - totalGap - paddingLeft - paddingRight;
  const cellSize = usableWidth / GRID_SIZE;

  // create tile elements positioned absolutely inside grid
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const val = state.grid[r][c];
      if (val === 0) continue;
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.textContent = val;
      // sizing & position
      tile.style.width = `${cellSize}px`;
      tile.style.height = `${cellSize}px`;
      tile.style.lineHeight = `${Math.max(18, cellSize - 10)}px`;
      tile.style.left = `${c * (cellSize + gap)}px`;
      tile.style.top = `${r * (cellSize + gap)}px`;
      tile.style.fontSize = `${Math.max(16, cellSize / 3)}px`;
      tile.style.background = tileColor(val);
      // animations: new / merge classes (heuristic)
      if (state.previous) {
        if (state.previous.grid[r][c] === 0 && !state.over) tile.classList.add('new');
        if (checkMergedInPrevious(r, c, val)) tile.classList.add('merge');
      }
      gridEl.appendChild(tile);
    }
  }

  // show/hide mobile controls
  const showMobile = window.innerWidth <= 768;
  mobileControls.setAttribute('aria-hidden', String(!showMobile));
  mobileControls.style.display = showMobile ? 'flex' : 'none';

  // if over -> show modal
  if (state.over) showModal();
  else closeModalElements(); // hide modal if not over
}

// --------------------- Modal & leaderboard ---------------------
function showModal() {
  modal.classList.remove('hidden');
  modalTitle.textContent = 'Игра окончена';
  modalMessage.textContent = 'Вы не можете сделать ход.';
  nameRow.style.display = 'flex';
  savedMessage.classList.add('hidden');
  playerName.value = '';
}
function closeModal() {
  modal.classList.add('hidden');
}
function closeModalElements() {
  // don't forcibly hide leader modal here
  if (!modal.classList.contains('hidden')) modal.classList.add('hidden');
}

function saveScore() {
  const name = (playerName.value || 'Аноним').trim();
  const rec = { name, score: state.score, date: new Date().toISOString() };
  const raw = localStorage.getItem(LEADER_KEY);
  let arr = raw ? JSON.parse(raw) : [];
  arr.push(rec);
  arr.sort((a, b) => b.score - a.score);
  arr = arr.slice(0, 10);
  localStorage.setItem(LEADER_KEY, JSON.stringify(arr));
  nameRow.style.display = 'none';
  savedMessage.classList.remove('hidden');
}

function showLeader() {
  leaderModal.classList.remove('hidden');
  // fill table body
  while (leaderTableBody.firstChild) leaderTableBody.removeChild(leaderTableBody.firstChild);
  const raw = localStorage.getItem(LEADER_KEY);
  const arr = raw ? JSON.parse(raw) : [];
  arr.forEach(r => {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td'); td1.textContent = r.name;
    const td2 = document.createElement('td'); td2.textContent = r.score;
    const td3 = document.createElement('td'); td3.textContent = new Date(r.date).toLocaleString();
    tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
    leaderTableBody.appendChild(tr);
  });
}
function closeLeader() {
  leaderModal.classList.add('hidden');
}

// --------------------- Events ---------------------
btnNew.addEventListener('click', () => {
  newGame();
});
btnUndo.addEventListener('click', () => {
  undo();
});
btnLeader.addEventListener('click', () => {
  showLeader();
});
leaderClose.addEventListener('click', () => {
  closeLeader();
});

saveScoreBtn.addEventListener('click', () => {
  saveScore();
  saveState();
});
modalRestart.addEventListener('click', () => {
  closeModal();
  newGame();
});
modalClose.addEventListener('click', () => {
  closeModal();
});

// keyboard controls
window.addEventListener('keydown', (e) => {
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    const map = { ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down' };
    const dir = map[e.key];
    if (dir) move(dir);
  }
});

// mobile buttons
mobileControls.addEventListener('click', (e) => {
  const dir = e.target.dataset && e.target.dataset.dir;
  if (dir) move(dir);
});

// swipe support
let touchStart = null;
gridEl.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  } else touchStart = null;
});
gridEl.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = t.clientY - touchStart.y;
  const absx = Math.abs(dx), absy = Math.abs(dy);
  const THRESH = 20;
  if (Math.max(absx, absy) > THRESH) {
    if (absx > absy) {
      if (dx > 0) move('right'); else move('left');
    } else {
      if (dy > 0) move('down'); else move('up');
    }
  }
  touchStart = null;
});

// resize -> re-render (tile sizes change)
window.addEventListener('resize', () => { render(); });

// --------------------- Init ---------------------
createGridCells();
const saved = loadState();
if (saved && Array.isArray(saved.grid)) {
  // resume saved session
  resumeGame(saved);
} else {
  newGame();
}

// Expose for debugging
window.twenty48 = {
  move,
  undo,
  state
};
