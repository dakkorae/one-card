// 원카드 클래식 — 화면 흐름 (첫 화면 → 대기실 → 게임 → 결과)
import * as E from './engine.js';
import { unwrap, overdueAction } from './game.js';
import * as Room from './room.js';
import { cardHTML, backHTML, installDefs, COLOR_VAR } from './cards.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function store(k, v) {
  try {
    if (v === undefined) return localStorage.getItem('oc_' + k);
    if (v === null) localStorage.removeItem('oc_' + k); else localStorage.setItem('oc_' + k, v);
  } catch (e) { return null; }
}
let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
let evTimer;
function eventToast(msg) {
  if (!msg) return;
  const t = $('eventToast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(evTimer); evTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
const initial = name => (String(name || '?').trim()[0] || '?').toUpperCase();
const COLOR_ORDER = { g: 0, b: 1, y: 2, r: 3, w: 4 };
const KIND_ORDER = k => (E.isNumber(k) ? +k : { p: 10, a: 11, s: 12, w: 13 }[k]);
const sortHand = h => h.slice().sort((a, b) => {
  const A = E.parse(a), B = E.parse(b);
  return COLOR_ORDER[A.color] - COLOR_ORDER[B.color] || KIND_ORDER(A.kind) - KIND_ORDER(B.kind);
});

// ---------- 효과음·진동 ----------
let audioCtx = null;
const soundOn = () => store('sound') !== '0';
function beep(freqs, dur = 0.09, type = 'sine', vol = 0.12) {
  if (!soundOn()) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    let t = audioCtx.currentTime;
    for (const f of freqs) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + dur);
      t += dur * 0.8;
    }
  } catch (e) { /* 소리 없이 */ }
}
const sfx = {
  play: () => beep([520], 0.07, 'triangle'),
  draw: () => beep([300, 260], 0.07, 'triangle', 0.08),
  myTurn: () => { beep([660, 880], 0.1); navigator.vibrate && navigator.vibrate(60); },
  attack: () => beep([220, 180], 0.12, 'square', 0.06),
  one: () => beep([784, 988, 1318], 0.09),
  win: () => beep([523, 659, 784, 1046], 0.14),
};

// ---------- 앱 상태 ----------
const app = {
  code: null, room: null, unwatch: null,
  state: null, node: null,
  shownSeq: 0, shownVersion: -1, prevHand: [],
  busy: false, pendingWild: null, lastOverdueTry: -1,
  view: 'home', onlineError: null,
};
const me = () => Room.myUid();
const isHost = () => !!(app.room && app.room.meta && app.room.meta.hostUid === me());

// ---------- 시작 ----------
function setProgress(p, text) { $('progressBar').style.width = Math.round(p * 100) + '%'; if (text) $('loadingText').textContent = text; }
function fanHTML() {
  const ids = ['r7.1', 'y3.2', 'w.3', 'g5.4', 'b8.5'];
  return ids.map((id, i) => cardHTML(id, { style: `transform:translateX(-50%) rotate(${(i - 2) * 13}deg)` })).join('');
}

async function boot() {
  installDefs();
  $('loadingFan').innerHTML = fanHTML();
  setProgress(0.15, '글꼴 불러오는 중…');
  try {
    await Promise.race([
      Promise.all(['16px "Black Han Sans"', '400 16px "Nanum Gothic"', '800 16px "Nanum Gothic"'].map(f => document.fonts.load(f))),
      new Promise(r => setTimeout(r, 3000)),
    ]);
  } catch (e) { /* 글꼴 없이 진행 */ }
  setProgress(0.5, '서버에 연결하는 중…');
  try {
    await Room.initOnline();
    setProgress(0.9);
    // 새로고침·앱 전환 후 같은 방으로 복귀
    const q = new URLSearchParams(location.search);
    const saved = store('room');
    if (saved && (!q.get('room') || q.get('room') === saved)) {
      const res = await Room.joinRoom(saved, store('name') || '');
      if (res.ok) { $('loading').hidden = true; enterRoom(saved); return; }
      store('room', null);
    }
  } catch (e) {
    console.error(e);
    app.onlineError = e.code === 'auth/operation-not-allowed' || e.code === 'auth/admin-restricted-operation'
      ? 'Firebase에서 익명 로그인이 꺼져 있어요'
      : '서버 연결에 실패했어요: ' + (e.code || e.message);
  }
  $('loading').hidden = true;
  showHome();
}

// ---------- 첫 화면 ----------
function showHome(err = '') {
  app.view = 'home';
  $('game').hidden = true;
  const scr = $('screen'); scr.hidden = false;
  const q = new URLSearchParams(location.search);
  const inviteCode = /^\d{4}$/.test(q.get('room') || '') ? q.get('room') : '';
  scr.innerHTML = `
    <div class="hero"><div class="fan">${fanHTML()}</div><div class="wordmark">원카드<span>CLASSIC</span></div>
      <p>각자 휴대폰으로 함께 하는 원카드 · 2~${E.MAX_PLAYERS}명</p></div>
    ${app.onlineError ? `<div class="panel err">${esc(app.onlineError)}</div>` : ''}
    <div class="panel">
      <label class="field"><span>내 이름</span><input id="inName" class="input" maxlength="10" placeholder="이름 (최대 10자)" value="${esc(store('name') || '')}"></label>
      ${inviteCode ? `
        <button id="btnJoinInvite" class="btn accent">방 ${inviteCode}에 참가하기</button>
        <button id="btnCreate" class="btn-line">새 방 만들기</button>` : `
        <button id="btnCreate" class="btn">방 만들기</button>
        <h2 style="margin:18px 0 8px">방 코드로 참가</h2>
        <div class="row2"><input id="inCode" class="input code" inputmode="numeric" maxlength="4" placeholder="0000"><button id="btnJoin" class="btn light" style="max-width:110px">참가</button></div>`}
      <div id="homeErr" class="err">${esc(err)}</div>
    </div>
    <button id="btnHomeRules" class="btn-text">규칙 보기</button>`;
  const nameVal = () => {
    const n = $('inName').value.trim();
    if (!n) { $('homeErr').textContent = '이름을 입력해 주세요'; $('inName').focus(); return null; }
    store('name', n); return n;
  };
  const guard = async fn => {
    if (app.busy) return;
    if (app.onlineError) { $('homeErr').textContent = app.onlineError; return; }
    app.busy = true;
    try { await fn(); } catch (e) { console.error(e); $('homeErr').textContent = e.message || '문제가 생겼어요'; }
    app.busy = false;
  };
  $('btnCreate').onclick = () => guard(async () => {
    const n = nameVal(); if (!n) return;
    const code = await Room.createRoom(n);
    enterRoom(code);
  });
  const join = code => guard(async () => {
    const n = nameVal(); if (!n) return;
    const res = await Room.joinRoom(code, n);
    if (!res.ok) { $('homeErr').textContent = res.error; return; }
    enterRoom(res.code);
  });
  if (inviteCode) $('btnJoinInvite').onclick = () => join(inviteCode);
  else {
    $('btnJoin').onclick = () => join($('inCode').value);
    $('inCode').addEventListener('keydown', e => { if (e.key === 'Enter') join($('inCode').value); });
  }
  $('btnHomeRules').onclick = () => { $('rules').hidden = false; };
}

// ---------- 방 ----------
function enterRoom(code) {
  app.code = code;
  store('room', code);
  history.replaceState(null, '', location.pathname + (location.search.includes('emu=1') ? '?emu=1' : ''));
  if (app.unwatch) app.unwatch();
  app.shownSeq = 0; app.shownVersion = -1; app.prevHand = [];
  app.unwatch = Room.watchRoom(code, onRoom);
}

function exitToHome(msg) {
  if (app.unwatch) { app.unwatch(); app.unwatch = null; }
  store('room', null);
  app.code = null; app.room = null; app.state = null;
  ['menu', 'colorSheet', 'rules'].forEach(id => { $(id).hidden = true; });
  $('result').hidden = true;
  showHome();
  if (msg) toast(msg);
}

function onRoom(room) {
  app.room = room;
  if (!room.meta) { exitToHome('방이 닫혔어요'); return; }
  if (!room.players[me()]) {
    if (room.meta.status === 'lobby') { exitToHome('방에서 나왔어요'); return; }
  }
  Room.maybeTakeHost(app.code, room);
  const st = unwrap(room.game);
  if (room.meta.status === 'lobby' || !st) { renderLobby(room); return; }
  if (!st.hands[me()]) {
    // 게임 중인데 내 자리가 없음 (늦게 들어온 경우)
    renderLobby(room, '지금 진행 중인 판이 끝나면 함께할 수 있어요');
    return;
  }
  if (isHost() && st.phase === 'ended' && room.meta.status === 'playing') Room.markEnded(app.code).catch(() => {});
  renderGame(room, st);
}

let qrCache = {};
function qrImage(url) {
  if (!qrCache[url] && window.QRCode) {
    try {
      const tmp = document.createElement('div');
      new QRCode(tmp, { text: url, width: 320, height: 320, colorDark: '#232c57', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
      const c = tmp.querySelector('canvas');
      qrCache[url] = c ? c.toDataURL() : (tmp.querySelector('img') || {}).src;
    } catch (e) { /* QR 없이 */ }
  }
  return qrCache[url] ? `<div class="qr"><img src="${qrCache[url]}" alt="참가용 QR 코드"></div>` : '';
}

function renderLobby(room, notice = '') {
  app.view = 'lobby';
  $('game').hidden = true;
  $('result').hidden = true;
  const scr = $('screen'); scr.hidden = false;
  const host = isHost();
  const link = Room.joinLink(app.code);
  const players = Object.entries(room.players).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const online = players.filter(([, p]) => p.connected !== false).length;
  const s = { ...E.DEFAULT_SETTINGS, ...(room.meta.settings || {}) };
  const sel = (id, val, opts) => `<select id="${id}" ${host ? '' : 'disabled'}>${opts.map(([v, t]) => `<option value="${v}" ${+v === +val ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  scr.innerHTML = `
    <div class="panel lobby-code"><small>방 코드</small><b>${app.code}</b>
      ${qrImage(link)}
      <p class="muted" style="font-size:13px;margin:4px 0 12px">QR을 찍거나 같은 주소에서 코드를 입력하면 들어올 수 있어요.</p>
      <button id="btnShare" class="btn light">초대 링크 보내기</button>
    </div>
    ${notice ? `<div class="panel" style="font-weight:800">${esc(notice)}</div>` : ''}
    <div class="panel"><h2>참가자 ${players.length}명</h2>
      <ul class="plist">${players.map(([id, p]) => `<li class="${p.connected === false ? 'off' : ''}"><span class="av">${esc(initial(p.name))}</span>${esc(p.name)}${id === me() ? ' (나)' : ''}
        <span class="tag">${id === room.meta.hostUid ? '방장' : ''}${p.connected === false ? ' 연결 끊김' : ''}</span></li>`).join('')}</ul>
    </div>
    <div class="panel"><h2>설정 ${host ? '' : '<span class="muted" style="font-size:12px">(방장이 정해요)</span>'}</h2>
      <div class="setting">처음 받는 카드 ${sel('setHand', s.handSize, [[5, '5장'], [6, '6장'], [7, '7장']])}</div>
      <div class="setting">차례 제한시간 ${sel('setSec', s.turnSec, [[0, '없음'], [20, '20초'], [30, '30초'], [45, '45초'], [60, '60초']])}</div>
    </div>
    ${host ? `<button id="btnStart" class="btn" ${online < E.MIN_PLAYERS ? 'disabled' : ''}>${online < E.MIN_PLAYERS ? '2명 이상 모이면 시작할 수 있어요' : `게임 시작 (${online}명)`}</button>`
           : `<p class="muted center" style="margin-top:16px;font-weight:700">방장이 시작하기를 기다리는 중…</p>`}
    <button id="btnLobbyRules" class="btn-line">규칙 보기</button>
    <button id="btnLobbyLeave" class="btn-text">${host ? '방 닫고 나가기' : '나가기'}</button>`;
  $('btnShare').onclick = async () => {
    try {
      if (navigator.share) await navigator.share({ title: '원카드 클래식', text: `원카드 하자! 방 코드 ${app.code}`, url: link });
      else { await navigator.clipboard.writeText(link); toast('초대 링크를 복사했어요'); }
    } catch (e) { /* 취소 */ }
  };
  if (host) {
    const save = () => Room.setSettings(app.code, { ...s, handSize: +$('setHand').value, turnSec: +$('setSec').value }).catch(e => toast(e.message));
    $('setHand').onchange = save; $('setSec').onchange = save;
    $('btnStart').onclick = async () => {
      if (app.busy) return; app.busy = true;
      try { await Room.startGame(app.code, app.room); } catch (e) { toast(e.message); }
      app.busy = false;
    };
  }
  $('btnLobbyRules').onclick = () => { $('rules').hidden = false; };
  $('btnLobbyLeave').onclick = leave;
}

async function leave() {
  $('menu').hidden = true;
  const room = app.room, code = app.code;
  const playing = room && room.meta && room.meta.status === 'playing';
  if (playing && !confirm('게임 중이에요. 나가면 남은 사람들이 계속해요. 나갈까요?')) return;
  await Room.leaveRoom(code, room);
  exitToHome();
}

// ---------- 게임 화면 ----------
function seatOrder(st) {
  // 내 다음 사람부터 진행 방향(시계 방향 기준)으로
  const i = st.players.findIndex(p => p.id === me());
  const n = st.players.length;
  return Array.from({ length: n - 1 }, (_, k) => st.players[(i + 1 + k) % n]);
}

function renderGame(room, st) {
  app.view = 'game';
  $('screen').hidden = true;
  $('game').hidden = false;
  const node = room.game;
  const prev = app.state;
  const newEvent = st.last && st.last.seq !== app.shownSeq;
  app.state = st; app.node = node;
  const myId = me();
  const myTurn = st.phase === 'play' && E.currentId(st) === myId && !E.raceActive(st);
  const players = room.players || {};

  // 상단
  $('roomBadge').textContent = '방 ' + app.code;
  $('turnInfo').textContent = st.phase === 'play' ? (myTurn ? '내 차례' : `${E.nameOf(st, E.currentId(st))} 님 차례`) : '게임 끝';

  // 상대
  $('opps').innerHTML = seatOrder(st).map(p => {
    const n = st.hands[p.id].length;
    const turn = st.phase === 'play' && E.currentId(st) === p.id;
    const off = players[p.id] && players[p.id].connected === false;
    let bubble = '';
    if (st.oneCard && st.oneCard.id === p.id) bubble = st.oneCard.safe ? '<div class="bubble">원카드!</div>' : '<div class="bubble warn">1장!</div>';
    const skipped = newEvent && st.last.skipped === p.id ? '<div class="zzz">🔒</div>' : '';
    return `<div class="opp ${turn ? 'turn' : ''} ${off ? 'off' : ''}">${bubble}${skipped}
      <div class="av">${esc(initial(p.name))}</div><div class="nm">${esc(p.name)}${off ? ' ⚠' : ''}</div>
      <div class="cnt"><i></i>${n}</div></div>`;
  }).join('');

  // 방향 · 색
  const ring = $('dirRing');
  if (!ring.firstChild) {
    const arrow = (x, y, r) => `<svg viewBox="0 0 24 24" style="left:${x}%;top:${y}%;transform:translate(-50%,-50%) rotate(${r}deg)"><path d="M4 12h12l-4-5h3l5 5-5 5h-3l4-5H4z"/></svg>`;
    ring.innerHTML = arrow(50, 0, 0) + arrow(100, 50, 90) + arrow(50, 100, 180) + arrow(0, 50, 270);
  }
  ring.classList.toggle('ccw', st.dir < 0);
  $('colorChip').innerHTML = `<i style="background:${COLOR_VAR[st.color]}"></i>지금 색 ${E.COLOR_NAME[st.color]}`;

  // 덱 · 버린 더미
  $('deckPile').innerHTML = backHTML() + backHTML({ style: 'transform:translate(-3px,-4px)' }) + `<div class="count">남은 카드 ${st.deck.length}장</div>`;
  $('deckPile').classList.toggle('can', myTurn);
  const shown = st.discard.slice(-3);
  const rot = id => ((parseInt(id.split('.')[1], 10) * 37) % 25) - 12;
  $('discardPile').innerHTML = shown.map((id, i) => {
    const isTop = i === shown.length - 1;
    const fly = isTop && newEvent && st.last.type === 'play' ? (st.last.by === myId ? ' fly-me' : ' fly-opp') : '';
    return cardHTML(id, { cls: fly, style: `transform:rotate(${rot(id)}deg)` });
  }).join('') + '<div class="count">버린 카드</div>';

  // 안내 띠
  const banner = $('banner');
  if (st.phase === 'play' && st.attack > 0) {
    banner.className = 'banner attack'; banner.hidden = false;
    banner.innerHTML = `<div class="n">+${st.attack}</div><div><b>${myTurn ? '공격을 받았어요!' : `${esc(E.nameOf(st, E.currentId(st)))} 님이 공격받는 중`}</b><small>+2로 받아치거나 ${st.attack}장을 받아요</small></div>`;
  } else if (st.phase === 'play' && st.again) {
    banner.className = 'banner again'; banner.hidden = false;
    banner.innerHTML = `<div class="n">↻</div><div><b>${myTurn ? '한 번 더 내세요!' : `${esc(E.nameOf(st, E.currentId(st)))} 님이 한 번 더`}</b><small>낼 카드가 없으면 1장 가져오고 차례가 끝나요</small></div>`;
  } else banner.hidden = true;

  // 내 패
  renderHand(st, myTurn);

  // 버튼
  const draw = $('btnDraw');
  draw.disabled = !myTurn || app.busy;
  draw.textContent = st.attack > 0 ? `${st.attack}장 받기` : st.again ? '1장 가져오고 끝내기' : '1장 가져오기';
  if (E.raceActive(st)) draw.disabled = true;
  updateRace(st, node);
  $('meLabel').innerHTML = st.phase === 'play'
    ? (myTurn ? `<span class="myturn">내 차례</span> · ${st.hands[myId].length}장` : `내 카드 ${st.hands[myId].length}장`)
    : `내 카드 ${st.hands[myId].length}장`;

  // 사건 알림·소리
  if (newEvent) {
    const ev = st.last;
    if (app.shownSeq) {
      eventToast(E.describe(st, ev));
      if (ev.type === 'play') (E.parse(ev.card).kind === 'p' ? sfx.attack : sfx.play)();
      else if (ev.type === 'draw') sfx.draw();
      else if (ev.type === 'one') (ev.result === 'caught' ? sfx.attack : sfx.one)();
      if (myTurn && !(prev && prev.phase === 'play' && E.currentId(prev) === myId)) setTimeout(sfx.myTurn, 250);
    } else {
      eventToast(st.phase === 'play' ? (myTurn ? '내 차례예요!' : `${E.nameOf(st, E.currentId(st))} 님 차례예요`) : '');
    }
    app.shownSeq = ev.seq;
  }

  // 결과
  if (st.phase === 'ended') showResult(room, st, newEvent);
  else $('result').hidden = true;
  if (st.phase !== 'play') $('colorSheet').hidden = true;
  updateTimer();
}

function renderHand(st, myTurn) {
  const myId = me();
  const hand = sortHand(st.hands[myId] || []);
  const playable = new Set(myTurn ? E.playableCards(st, myId) : []);
  const prevSet = new Set(app.prevHand);
  const fresh = app.prevHand.length ? hand.filter(id => !prevSet.has(id)) : [];
  app.prevHand = hand;
  const el = $('hand');
  const cs = getComputedStyle(document.documentElement);
  const cardW = window.innerHeight <= 700 ? 72 : 80;
  const avail = el.clientWidth - 24;
  const n = hand.length;
  let step = n > 1 ? Math.min(cardW + 6, (avail - cardW) / (n - 1)) : 0;
  step = Math.max(step, 26);
  const overlap = cardW - step;
  const total = cardW + step * (n - 1);
  el.style.justifyContent = total <= avail ? 'center' : 'flex-start';
  el.innerHTML = hand.map((id, i) => {
    const cls = [myTurn ? (playable.has(id) ? 'playable' : 'dim') : '', fresh.includes(id) ? 'new' : ''].join(' ');
    return cardHTML(id, { cls, style: i ? `margin-left:${-overlap}px` : '' });
  }).join('');
  void cs;
}

function showResult(room, st, fresh) {
  const box = $('result');
  const won = st.winner === me();
  if (fresh) (won ? sfx.win : sfx.draw)();
  const host = isHost();
  box.hidden = false;
  box.innerHTML = `<div class="result-box">
    <div class="crown">${won ? '🏆' : '🎉'}</div>
    <h2>${won ? '내가 이겼어요!' : `${esc(E.nameOf(st, st.winner))} 님 승리!`}</h2>
    <p class="muted" style="font-size:13px">남은 카드가 적은 순서예요</p>
    <ol>${E.ranking(st).map((p, i) => `<li><span>${i + 1}. ${esc(p.name)}${p.id === me() ? ' (나)' : ''}</span><span>${p.id === st.winner ? '승리' : p.left + '장'}</span></li>`).join('')}</ol>
    ${host ? `<button id="btnAgain" class="btn accent">한 판 더</button><button id="btnToLobby" class="btn light">대기실로</button>`
           : '<p class="muted" style="font-size:13px;font-weight:700">방장이 다음 판을 고르는 중…</p>'}
    <button id="btnResultLeave" class="btn-text">나가기</button></div>`;
  if (host) {
    $('btnAgain').onclick = async () => {
      if (app.busy) return; app.busy = true;
      try { await Room.startGame(app.code, app.room); } catch (e) { toast(e.message); }
      app.busy = false;
    };
    $('btnToLobby').onclick = () => Room.backToLobby(app.code).catch(e => toast(e.message));
  }
  $('btnResultLeave').onclick = leave;
}

// ---------- 행동 ----------
async function send(action) {
  if (app.busy || !app.node) return false;
  app.busy = true;
  let ok = false;
  try { ok = await Room.sendAction(app.code, action, app.node.version); }
  catch (e) { console.error(e); toast('전송에 실패했어요. 연결을 확인해 주세요'); }
  app.busy = false;
  if (!ok && action.type === 'one') eventToast('한발 늦었어요!');
  // 버튼 상태 갱신 (새 상태가 오기 전 실패한 경우)
  if (app.room && app.state) renderGame(app.room, app.state);
  return ok;
}

function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

$('hand').addEventListener('click', e => {
  const el = e.target.closest('.card');
  if (!el || !app.state) return;
  const st = app.state, id = el.dataset.card;
  if (st.phase !== 'play') return;
  if (E.currentId(st) !== me()) { shake(el); eventToast(`지금은 ${E.nameOf(st, E.currentId(st))} 님 차례예요`); return; }
  if (!E.canPlay(st, id)) {
    shake(el);
    eventToast(st.attack > 0 ? '+2 카드로만 막을 수 있어요' : `${E.COLOR_NAME[st.color]}이나 같은 숫자·그림만 낼 수 있어요`);
    return;
  }
  if (E.parse(id).kind === 'w') { app.pendingWild = id; $('colorSheet').hidden = false; return; }
  send({ type: 'play', card: id });
});
document.querySelectorAll('#colorSheet [data-color]').forEach(b => {
  b.onclick = () => {
    $('colorSheet').hidden = true;
    if (app.pendingWild) send({ type: 'play', card: app.pendingWild, color: b.dataset.color });
    app.pendingWild = null;
  };
});
$('colorCancel').onclick = () => { $('colorSheet').hidden = true; app.pendingWild = null; };
$('btnDraw').onclick = () => send({ type: 'draw' });
$('deckPile').onclick = () => { if (app.state && app.state.phase === 'play' && E.currentId(app.state) === me()) send({ type: 'draw' }); };
$('btnMenu').onclick = () => { $('chkSound').checked = soundOn(); $('menu').hidden = false; };
$('menuClose').onclick = () => { $('menu').hidden = true; };
$('chkSound').onchange = e => store('sound', e.target.checked ? '1' : '0');
$('btnRules').onclick = () => { $('menu').hidden = true; $('rules').hidden = false; };
$('rulesClose').onclick = () => { $('rules').hidden = true; };
$('btnLeave').onclick = leave;
['menu', 'rules', 'colorSheet'].forEach(id => $(id).addEventListener('click', e => {
  if (e.target === $(id)) { $(id).hidden = true; if (id === 'colorSheet') app.pendingWild = null; }
}));
window.addEventListener('resize', () => { if (app.view === 'game' && app.state) { app.prevHand = []; renderHand(app.state, app.state.phase === 'play' && E.currentId(app.state) === me()); } });

// ---------- 원카드 타임 ----------
// 버튼은 서버 시각 node.at + delay 에 모든 기기에서 동시에 뜬다. 위치는 엔진이 정한 x, y.
// 버튼 말고 다른 곳을 누르거나 버튼이 뜨기 전에 누르면 LOCK_MS 동안 누를 수 없다(이 기기만).
const LOCK_MS = 3000;
const race = { key: null, showTimer: null, shown: false, pressed: false, lockUntil: 0, lockTimer: null };

function updateRace(st, node) {
  const el = $('race');
  if (!E.raceActive(st) || !node || !node.raceEnd) {
    if (!el.hidden) { el.hidden = true; clearTimeout(race.showTimer); }
    race.key = null;
    return;
  }
  const oc = st.oneCard;
  const key = node.at + ':' + oc.k;
  if (race.key === key) return; // 이미 진행 중
  race.key = key; race.shown = false; race.pressed = false;
  clearTimeout(race.showTimer);
  const mine = oc.id === me();
  $('raceTitle').textContent = mine ? '원카드 타임! 내가 1장!' : `원카드 타임! ${E.nameOf(st, oc.id)} 님 1장!`;
  $('raceSub').textContent = mine ? '버튼이 뜨면 먼저 누르세요. 헛터치하면 3초 정지!' : '먼저 누르면 2장을 줄 수 있어요. 헛터치하면 3초 정지!';
  const btn = $('raceBtn');
  btn.hidden = true; btn.className = 'race-btn'; btn.textContent = mine ? '원카드!' : '잡았다!';
  el.hidden = false;
  sfx.attack();
  const wait = Math.max(0, node.at + oc.delay - Room.serverNow());
  race.showTimer = setTimeout(() => showRaceButton(oc), wait);
}

function showRaceButton(oc) {
  const el = $('race'), btn = $('raceBtn');
  if (el.hidden) return;
  const size = 112, pad = 14;
  const W = el.clientWidth, H = el.clientHeight;
  const top0 = 70; // 상단 바는 피한다
  btn.style.left = Math.round(pad + oc.x * Math.max(0, W - size - pad * 2)) + 'px';
  btn.style.top = Math.round(top0 + oc.y * Math.max(0, H - size - top0 - pad)) + 'px';
  btn.hidden = false;
  race.shown = true;
  beep([988], 0.06, 'square', 0.08);
}

function lockRace() {
  race.lockUntil = Date.now() + LOCK_MS;
  const lock = $('raceLock');
  lock.hidden = false;
  navigator.vibrate && navigator.vibrate(150);
  clearInterval(race.lockTimer);
  const tick = () => {
    const left = race.lockUntil - Date.now();
    if (left <= 0) { lock.hidden = true; clearInterval(race.lockTimer); return; }
    $('raceLockSec').textContent = Math.ceil(left / 1000);
  };
  tick();
  race.lockTimer = setInterval(tick, 100);
}

$('race').addEventListener('pointerdown', e => {
  e.preventDefault();
  if (Date.now() < race.lockUntil || race.pressed) return;
  const onBtn = e.target === $('raceBtn') && race.shown;
  if (!onBtn) { lockRace(); return; }
  race.pressed = true;
  $('raceBtn').classList.add('done');
  sendRace();
});
async function sendRace() {
  if (!app.node) return;
  let ok = false;
  try { ok = await Room.sendAction(app.code, { type: 'one' }, app.node.version); }
  catch (e) { console.error(e); }
  if (!ok) eventToast('한발 늦었어요!');
}

// ---------- 제한시간 · 호스트 대리 처리 ----------
function updateTimer() {
  const node = app.node, t = $('timer');
  if (app.view !== 'game' || !node || node.phase !== 'play' || !node.deadline || node.turn !== me()) { t.hidden = true; return; }
  const sec = (app.state.settings.turnSec || 30) * 1000;
  const left = Math.max(0, node.deadline - Room.serverNow() - 1500);
  t.hidden = false;
  t.firstElementChild.style.width = Math.min(100, (left / sec) * 100) + '%';
  t.classList.toggle('low', left < 6000);
}
setInterval(() => {
  updateTimer();
  if (app.view !== 'game' || !isHost() || !app.node) return;
  const act = overdueAction(app.node, app.room.players, Room.serverNow());
  if (act && app.lastOverdueTry !== app.node.version) {
    app.lastOverdueTry = app.node.version;
    Room.sendAction(app.code, act, app.node.version, true).catch(e => console.warn(e));
  }
}, 500);

boot();
