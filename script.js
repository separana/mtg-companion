// Offline Planechase fallback deck (indien geen internet op locatie)
const FALLBACK_PLANES = [
  {
    name: 'Llanowar',
    type: 'Plane — Dominaria',
    oracle: 'All creatures have "{T}: Add {G}{G}."',
    chaos: 'Whenever chaos ensues, untap all creatures you control.',
    img: ''
  },
  {
    name: 'Academy at Tolaria West',
    type: 'Plane — Dominaria',
    oracle: 'At the beginning of your end step, if you have no cards in hand, draw seven cards.',
    chaos: 'Whenever chaos ensues, discard your hand.',
    img: ''
  },
  {
    name: 'Glimmervoid Basin',
    type: 'Plane — Mirrodin',
    oracle: 'Whenever a player casts an instant or sorcery spell with a single target, that player copies that spell for each other spell, permanent, card not on the battlefield, and/or player the spell could target.',
    chaos: 'Whenever chaos ensues, choose target creature. Each player except that creature’s controller creates a token that’s a copy of that creature.',
    img: ''
  },
  {
    name: 'Jund',
    type: 'Plane — Alara',
    oracle: 'Whenever a player casts a black, red, or green creature spell, it gains devour 5.',
    chaos: 'Whenever chaos ensues, create two 1/1 red Goblin creature tokens.',
    img: ''
  },
  {
    name: 'Bant',
    type: 'Plane — Alara',
    oracle: 'All creatures have exalted. (Whenever a creature attacks alone, it gets +1/+1 until end of turn.)',
    chaos: 'Whenever chaos ensues, put a divinity counter on target green, white, or blue creature. That creature has indestructible for as long as it has a divinity counter on it.',
    img: ''
  },
  {
    name: 'The Zephyr Maze',
    type: 'Plane — Kyneth',
    oracle: 'Creatures with flying get +2/+0. Creatures without flying get -2/-0.',
    chaos: 'Whenever chaos ensues, target creature gains flying until end of turn.',
    img: ''
  }
];

const PACK_DIRECTIONS = [
  'Pack 1 — Geef door naar LINKS ⬅️',
  'Pack 2 — Geef door naar RECHTS ➡️',
  'Pack 3 — Geef door naar LINKS ⬅️'
];

const STATE_KEY = 'mtg-pod-companion-v1';
let STATE = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
if (!STATE.players) {
  STATE.players = [
    { id: 'p0', name: 'Speler 2', life: 20, poison: 0, monarch: false, flipped: true, cmd: { p1: 0, p2: 0 }, showCmd: false },
    { id: 'p1', name: 'Speler 3', life: 20, poison: 0, monarch: false, flipped: true, cmd: { p0: 0, p2: 0 }, showCmd: false },
    { id: 'p2', name: 'Niké (Elves)', life: 20, poison: 0, monarch: false, flipped: false, cmd: { p0: 0, p1: 0 }, showCmd: false }
  ];
}
if (typeof STATE.mana !== 'number') STATE.mana = 0;
if (!STATE.elves) STATE.elves = { ready: 2, sick: 1, other: 1, buff: 0, overrun: false };
if (typeof STATE.packIdx !== 'number') STATE.packIdx = 0;
if (!STATE.rrScores) STATE.rrScores = [0, 0, 0];
if (!STATE.decks) {
  STATE.decks = [
    { name: 'Mono-Green Elves (60)', wins: 0, losses: 0 },
    { name: 'Nicol Bolas Planeswalker', wins: 0, losses: 0 },
    { name: 'Sliver Swarm (EDH)', wins: 0, losses: 0 },
    { name: 'Endless Punishment (Valgavoth)', wins: 0, losses: 0 }
  ];
}

let PLANES_DECK = JSON.parse(localStorage.getItem('mtg-planes-cache') || 'null') || [...FALLBACK_PLANES];
let CURRENT_PLANE_IDX = 0;
let DIE_ROLLS_THIS_TURN = 0;

function saveState() {
  localStorage.setItem(STATE_KEY, JSON.stringify(STATE));
}

let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2300);
}

function rollDie(sides) {
  const maxValid = Math.floor(0x100000000 / sides) * sides;
  const buf = new Uint32Array(1);
  let val;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= maxValid);
  return (val % sides) + 1;
}

// Tabs
const TABS = ['table', 'plane', 'elves', 'draft', 'oracle'];
function switchTab(target) {
  TABS.forEach(t => {
    document.getElementById(`tab-${t}`).classList.toggle('active', t === target);
    document.getElementById(`view-${t}`).style.display = (t === target) ? 'block' : 'none';
  });
}
TABS.forEach(t => document.getElementById(`tab-${t}`).onclick = () => switchTab(t));

// ==========================================
// 1. 3-PLAYER SPEELTAFEL
// ==========================================
function renderPlayerCard(p, idx) {
  const others = STATE.players.filter((_, i) => i !== idx);
  const cmdHtml = others.map(o => `
    <div class="cmd-row">
      <span>Commander dmg van <b>${o.name}</b>:</span>
      <div style="display:flex;align-items:center;gap:6px">
        <button class="mini-btn dmg" data-cmd-p="${idx}" data-cmd-from="${o.id}" data-d="-1">-1</button>
        <b style="color:${(p.cmd[o.id] || 0) >= 21 ? '#f87171' : '#f7e7ac'}">${p.cmd[o.id] || 0}/21</b>
        <button class="mini-btn heal" data-cmd-p="${idx}" data-cmd-from="${o.id}" data-d="1">+1</button>
      </div>
    </div>
  `).join('');

  return `
    <div class="player-card ${p.flipped ? 'flipped' : ''} ${p.monarch ? 'monarch' : ''} ${p.life <= 0 ? 'dead' : ''}">
      <div class="p-head">
        <input class="p-name" data-pname="${idx}" value="${p.name}" aria-label="Spelernaam">
        <div style="display:flex;gap:5px">
          <span class="chip-toggle ${p.monarch ? 'on' : ''}" data-monarch="${idx}">👑 Monarch</span>
          <span class="chip-toggle" data-flip="${idx}" title="Draai kaart 180°">🔄</span>
        </div>
      </div>

      <div class="p-life-row">
        <div class="p-btn-col">
          <button class="dmg" data-life="${idx}" data-d="-5">-5</button>
          <button class="dmg" data-life="${idx}" data-d="-1">-1</button>
        </div>
        <div class="p-life">${p.life}</div>
        <div class="p-btn-col">
          <button class="heal" data-life="${idx}" data-d="5">+5</button>
          <button class="heal" data-life="${idx}" data-d="1">+1</button>
        </div>
      </div>

      <div class="p-sub-row">
        <div style="display:flex;align-items:center;gap:5px">
          <span class="chip-toggle poison ${p.poison > 0 ? 'on' : ''}">☠️ Poison: <b>${p.poison}</b></span>
          <button class="mini-btn dmg" data-pois="${idx}" data-d="-1">-</button>
          <button class="mini-btn heal" data-pois="${idx}" data-d="1">+</button>
        </div>
        <button class="mini-btn" data-toggle-cmd="${idx}">⚔️ Cmdr Dmg</button>
      </div>

      ${p.showCmd ? `<div class="cmd-drawer">${cmdHtml}</div>` : ''}
    </div>
  `;
}

function renderTable() {
  document.getElementById('floatingMana').textContent = STATE.mana;
  document.getElementById('opponentsRow').innerHTML = renderPlayerCard(STATE.players[0], 0) + renderPlayerCard(STATE.players[1], 1);
  document.getElementById('selfSlot').innerHTML = renderPlayerCard(STATE.players[2], 2);

  // Event listeners
  document.querySelectorAll('[data-pname]').forEach(inp => {
    inp.onchange = () => {
      STATE.players[parseInt(inp.dataset.pname, 10)].name = inp.value.trim() || 'Speler';
      saveState(); renderRoundRobin();
    };
  });
  document.querySelectorAll('[data-life]').forEach(btn => {
    btn.onclick = () => {
      const p = STATE.players[parseInt(btn.dataset.life, 10)];
      p.life += parseInt(btn.dataset.d, 10);
      saveState(); renderTable();
    };
  });
  document.querySelectorAll('[data-pois]').forEach(btn => {
    btn.onclick = () => {
      const p = STATE.players[parseInt(btn.dataset.pois, 10)];
      p.poison = Math.max(0, p.poison + parseInt(btn.dataset.d, 10));
      saveState(); renderTable();
    };
  });
  document.querySelectorAll('[data-monarch]').forEach(el => {
    el.onclick = () => {
      const idx = parseInt(el.dataset.monarch, 10);
      const was = STATE.players[idx].monarch;
      STATE.players.forEach(pl => pl.monarch = false);
      STATE.players[idx].monarch = !was;
      saveState(); renderTable();
    };
  });
  document.querySelectorAll('[data-flip]').forEach(el => {
    el.onclick = () => {
      const p = STATE.players[parseInt(el.dataset.flip, 10)];
      p.flipped = !p.flipped;
      saveState(); renderTable();
    };
  });
  document.querySelectorAll('[data-toggle-cmd]').forEach(btn => {
    btn.onclick = () => {
      const p = STATE.players[parseInt(btn.dataset.toggleCmd, 10)];
      p.showCmd = !p.showCmd;
      saveState(); renderTable();
    };
  });
  document.querySelectorAll('[data-cmd-p]').forEach(btn => {
    btn.onclick = () => {
      const p = STATE.players[parseInt(btn.dataset.cmdP, 10)];
      const from = btn.dataset.cmdFrom;
      p.cmd[from] = Math.max(0, (p.cmd[from] || 0) + parseInt(btn.dataset.d, 10));
      saveState(); renderTable();
    };
  });
}

function resetLife(startHp) {
  STATE.players.forEach(p => {
    p.life = startHp;
    p.poison = 0;
    p.monarch = false;
    p.cmd = { p0: 0, p1: 0, p2: 0 };
  });
  STATE.mana = 0;
  saveState();
  renderTable();
  showToast(`Nieuw potje gestart op ${startHp} HP!`);
}

document.getElementById('btnReset20').onclick = () => resetLife(20);
document.getElementById('btnReset40').onclick = () => resetLife(40);
document.getElementById('btnManaMinus').onclick = () => { STATE.mana = Math.max(0, STATE.mana - 1); saveState(); renderTable(); };
document.getElementById('btnManaPlus').onclick = () => { STATE.mana += 1; saveState(); renderTable(); };
document.getElementById('btnManaReset').onclick = () => { STATE.mana = 0; saveState(); renderTable(); };

// ==========================================
// 2. PLANECHASE & PLANAR DIE (MET SCRYFALL CACHE)
// ==========================================
async function loadPlanesFromScryfall() {
  if (localStorage.getItem('mtg-planes-cache')) return;
  try {
    const res = await fetch('https://api.scryfall.com/cards/search?q=t%3Aplane+OR+t%3Aphenomenon&unique=cards');
    if (!res.ok) return;
    const data = await res.json();
    if (data.data && data.data.length > 5) {
      PLANES_DECK = data.data.map(c => {
        const lines = (c.oracle_text || '').split('\n');
        const chaosLine = lines.find(l => l.toLowerCase().includes('chaos ensues')) || '';
        const oracleOnly = lines.filter(l => !l.toLowerCase().includes('chaos ensues')).join(' ');
        return {
          name: c.name,
          type: c.type_line,
          oracle: oracleOnly || c.oracle_text || '',
          chaos: chaosLine,
          img: c.image_uris?.art_crop || ''
        };
      });
      localStorage.setItem('mtg-planes-cache', JSON.stringify(PLANES_DECK));
      CURRENT_PLANE_IDX = rollDie(PLANES_DECK.length) - 1;
      renderPlane();
    }
  } catch (e) { /* Gebruik offline fallback */ }
}

function renderPlane() {
  const pl = PLANES_DECK[CURRENT_PLANE_IDX % PLANES_DECK.length];
  document.getElementById('planeName').textContent = pl.name;
  document.getElementById('planeType').textContent = pl.type;
  document.getElementById('planeOracle').textContent = pl.oracle;

  const chaosBox = document.getElementById('planeChaosBox');
  if (pl.chaos) {
    chaosBox.style.display = 'block';
    document.getElementById('planeChaos').textContent = pl.chaos;
  } else {
    chaosBox.style.display = 'none';
  }
  chaosBox.classList.remove('triggered');

  const imgEl = document.getElementById('planeImg');
  if (pl.img) {
    imgEl.src = pl.img;
    imgEl.style.display = 'block';
  } else {
    imgEl.style.display = 'none';
  }

  document.getElementById('dieRollCount').textContent = `${DIE_ROLLS_THIS_TURN}x`;
  document.getElementById('dieNextCost').textContent = `${DIE_ROLLS_THIS_TURN} mana`;
}

function nextPlane() {
  CURRENT_PLANE_IDX = (CURRENT_PLANE_IDX + 1) % PLANES_DECK.length;
  renderPlane();
}

document.getElementById('btnNextPlane').onclick = () => {
  nextPlane();
  showToast('Planeswalk naar nieuwe Plane!');
};

document.getElementById('btnNewTurnDie').onclick = () => {
  DIE_ROLLS_THIS_TURN = 0;
  renderPlane();
  document.getElementById('planarResultBanner').textContent = 'Nieuwe beurt — eerste worp is gratis (0 mana)';
};

document.getElementById('btnRollPlanar').onclick = () => {
  DIE_ROLLS_THIS_TURN += 1;
  const r = rollDie(6);
  const banner = document.getElementById('planarResultBanner');
  const chaosBox = document.getElementById('planeChaosBox');
  chaosBox.classList.remove('triggered');

  if (r === 1) {
    banner.innerHTML = '🌌 <b>PLANESWALK!</b> (Je reist direct naar de volgende Plane)';
    nextPlane();
  } else if (r === 6) {
    banner.innerHTML = '⚡ <b>CHAOS ENSUES!</b> (Voer de Chaos-tekst hierboven uit)';
    chaosBox.classList.add('triggered');
  } else {
    banner.innerHTML = `⚪ <b>Blank (${r})</b> — Niets gebeurt`;
  }
  document.getElementById('dieRollCount').textContent = `${DIE_ROLLS_THIS_TURN}x`;
  document.getElementById('dieNextCost').textContent = `${DIE_ROLLS_THIS_TURN} mana`;
};

// ==========================================
// 3. MONO-GREEN ELVES & OVERRUN CALCULATOR
// ==========================================
function renderElves() {
  const e = STATE.elves;
  document.getElementById('elfReady').textContent = e.ready;
  document.getElementById('elfSick').textContent = e.sick;
  document.getElementById('elfOther').textContent = e.other;
  document.getElementById('elfBuff').textContent = `+${e.buff}/+${e.buff}`;
  document.getElementById('chkOverrun').checked = !!e.overrun;

  const attackers = e.ready + e.other;
  const basePower = 1 + e.buff + (e.overrun ? 3 : 0);
  const totalPower = attackers * basePower;
  const totalBoardCreatures = attackers + e.sick;

  document.getElementById('combatMathOutput').innerHTML = `
    <div>Aanvallers deze beurt: <b>${attackers}</b> (totaal ${totalBoardCreatures} creatures op bord)</div>
    <div>Kracht per aanvallende Elf: <b>${basePower}/${basePower}</b> ${e.overrun ? '<span style="color:#3ad7a4">(met TRAMPLE)</span>' : ''}</div>
    <div style="font-size:18px;color:#f7e7ac;margin-top:4px">Totale Aanvalsschade: <b>${totalPower} damage</b></div>
  `;
}

document.querySelectorAll('[data-elf]').forEach(btn => {
  btn.onclick = () => {
    const key = btn.dataset.elf;
    const d = parseInt(btn.dataset.d, 10);
    STATE.elves[key] = Math.max(0, (STATE.elves[key] || 0) + d);
    saveState(); renderElves();
  };
});

document.getElementById('chkOverrun').onchange = (ev) => {
  STATE.elves.overrun = ev.target.checked;
  saveState(); renderElves();
};

document.getElementById('btnUntapElves').onclick = () => {
  STATE.elves.ready += STATE.elves.sick;
  STATE.elves.sick = 0;
  STATE.elves.overrun = false;
  saveState(); renderElves();
  showToast('Alle Summoning Sick Elves zijn nu Ready!');
};

// ==========================================
// 4. BURN DRAFT CUBE & POD TRACKER
// ==========================================
function renderRoundRobin() {
  document.getElementById('packBanner').textContent = PACK_DIRECTIONS[STATE.packIdx % 3];
  const p = STATE.players;
  const matches = [
    { label: `Ronde 1: ${p[0].name} vs ${p[1].name}`, bye: `${p[2].name} wacht / 3P pod` },
    { label: `Ronde 2: ${p[1].name} vs ${p[2].name}`, bye: `${p[0].name} wacht` },
    { label: `Ronde 3: ${p[0].name} vs ${p[2].name}`, bye: `${p[1].name} wacht` }
  ];

  const standHtml = p.map((pl, i) => `
    <div class="rr-row">
      <div><b>${pl.name}</b> <span class="small">(${matches[i].label})</span></div>
      <div style="display:flex;align-items:center;gap:6px">
        <b style="color:#f7e7ac">${STATE.rrScores[i]} pt</b>
        <button class="mini-btn heal" data-rr="${i}" data-pts="3">+3W</button>
        <button class="mini-btn" data-rr="${i}" data-pts="1">+1G</button>
      </div>
    </div>
  `).join('');

  document.getElementById('rrList').innerHTML = standHtml;
  document.querySelectorAll('[data-rr]').forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.dataset.rr, 10);
      STATE.rrScores[idx] += parseInt(btn.dataset.pts, 10);
      saveState(); renderRoundRobin();
    };
  });
}

document.getElementById('btnAdvancePack').onclick = () => {
  STATE.packIdx = (STATE.packIdx + 1) % 3;
  saveState(); renderRoundRobin();
};

document.getElementById('btnResetRR').onclick = () => {
  STATE.rrScores = [0, 0, 0];
  STATE.packIdx = 0;
  saveState(); renderRoundRobin();
};

function renderDeckStats() {
  const list = document.getElementById('deckStatsList');
  list.innerHTML = STATE.decks.map((d, idx) => `
    <div class="res-item">
      <div><b>${d.name}</b><div class="small">${d.wins}W - ${d.losses}L</div></div>
      <div style="display:flex;gap:6px">
        <button class="mini-btn heal" data-dw="${idx}">+Win</button>
        <button class="mini-btn dmg" data-dl="${idx}">+Loss</button>
        <button class="mini-btn" style="color:#9ab0c7" data-ddel="${idx}">✕</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('[data-dw]').forEach(b => b.onclick = () => { STATE.decks[b.dataset.dw].wins++; saveState(); renderDeckStats(); });
  list.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { STATE.decks[b.dataset.dl].losses++; saveState(); renderDeckStats(); });
  list.querySelectorAll('[data-ddel]').forEach(b => b.onclick = () => { STATE.decks.splice(b.dataset.ddel, 1); saveState(); renderDeckStats(); });
}

document.getElementById('btnAddDeck').onclick = () => {
  const inp = document.getElementById('newDeckName');
  if (!inp.value.trim()) return;
  STATE.decks.push({ name: inp.value.trim(), wins: 0, losses: 0 });
  inp.value = '';
  saveState(); renderDeckStats();
};

// ==========================================
// 5. SCRYFALL ORACLE & PRIJS-ZOEKER
// ==========================================
async function searchScryfallCard() {
  const q = document.getElementById('oracleInput').value.trim();
  if (!q) return;
  const out = document.getElementById('oracleResult');
  out.innerHTML = '<div class="small">Zoeken op Scryfall...</div>';
  try {
    const res = await fetch(`https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(q)}`);
    if (!res.ok) {
      out.innerHTML = '<div class="small" style="color:#fca5a5">Kaart niet gevonden. Controleer de Engelse naam.</div>';
      return;
    }
    const c = await res.json();
    const img = c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.normal || '';
    const oracle = (c.oracle_text || c.card_faces?.map(f => `${f.name}: ${f.oracle_text}`).join('\n---\n') || '').replace(/\n/g, '<br>');
    const eur = c.prices?.eur ? `€${c.prices.eur}` : 'n.v.t.';
    out.innerHTML = `
      <div class="oracle-card">
        ${img ? `<img src="${img}" alt="${c.name}">` : ''}
        <div style="flex:1;min-width:200px">
          <div style="font-size:17px;font-weight:900;color:#f7e7ac">${c.name} <span class="small">${c.mana_cost || ''}</span></div>
          <div class="small" style="margin-bottom:8px">${c.type_line} • Cardmarket: <b style="color:#3ad7a4">${eur}</b></div>
          <div style="font-size:13px;line-height:1.45">${oracle}</div>
        </div>
      </div>
    `;
  } catch (e) {
    out.innerHTML = '<div class="small" style="color:#fca5a5">Geen internetverbinding beschikbaar voor Scryfall.</div>';
  }
}

document.getElementById('btnSearchOracle').onclick = searchScryfallCard;
document.getElementById('oracleInput').onkeydown = (e) => { if (e.key === 'Enter') searchScryfallCard(); };

// ==========================================
// 6. FINGER CHOOSER (STARTSPELER)
// ==========================================
const overlay = document.getElementById('fingerOverlay');
const canvas = document.getElementById('fingerCanvas');
const ctx = canvas.getContext('2d');
let touches = new Map();
let fingerTimer = null;
let winnerId = null;
const COLORS = ['#3ad7a4', '#67b7ff', '#eacb6b', '#f87171', '#c084fc'];

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight - 65;
}

document.getElementById('btnOpenFinger').onclick = () => {
  overlay.style.display = 'flex';
  resizeCanvas();
  touches.clear();
  winnerId = null;
  document.getElementById('fingerStatus').textContent = 'Wachten op vingers...';
  drawFingers();
};

document.getElementById('btnCloseFinger').onclick = () => {
  overlay.style.display = 'none';
  clearTimeout(fingerTimer);
};

function drawFingers() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  let i = 0;
  touches.forEach((pt, id) => {
    if (winnerId !== null && winnerId !== id) return;
    const isWin = winnerId === id;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isWin ? 68 : 48, 0, Math.PI * 2);
    ctx.fillStyle = isWin ? 'rgba(234,203,107,0.35)' : 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.lineWidth = isWin ? 6 : 4;
    ctx.strokeStyle = isWin ? '#eacb6b' : COLORS[i % COLORS.length];
    ctx.stroke();
    i++;
  });
}

function updateTouches(e) {
  e.preventDefault();
  if (winnerId !== null) return;
  const rect = canvas.getBoundingClientRect();
  touches.clear();
  for (let i = 0; i < e.touches.length; i++) {
    const t = e.touches[i];
    touches.set(t.identifier, { x: t.clientX - rect.left, y: t.clientY - rect.top });
  }
  drawFingers();
  clearTimeout(fingerTimer);
  if (touches.size >= 2) {
    document.getElementById('fingerStatus').textContent = `${touches.size} vingers gedetecteerd — even vasthouden...`;
    fingerTimer = setTimeout(() => {
      const ids = Array.from(touches.keys());
      winnerId = ids[rollDie(ids.length) - 1];
      document.getElementById('fingerStatus').textContent = '🎉 Startspeler gekozen!';
      if (navigator.vibrate) navigator.vibrate(120);
      drawFingers();
    }, 1600);
  } else {
    document.getElementById('fingerStatus').textContent = 'Leg minstens 2 vingers op het scherm...';
  }
}

canvas.addEventListener('touchstart', updateTouches, { passive: false });
canvas.addEventListener('touchmove', updateTouches, { passive: false });
canvas.addEventListener('touchend', updateTouches, { passive: false });

// Init
renderTable();
renderPlane();
renderElves();
renderRoundRobin();
renderDeckStats();
loadPlanesFromScryfall();
