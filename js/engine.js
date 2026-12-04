// 원카드 클래식 — 규칙 엔진 (순수 함수: Firebase·화면을 모른다)
//
// 카드 표기: "<색><종류>.<번호>"  예) "g5.1"  "rp.0"  "w.2"
//   색   g 초록 · b 파랑 · y 노랑 · r 빨강 · w 바람개비(색 없음)
//   종류 1~9 숫자 · p +2 공격 · a 종이비행기(한 번 더) · s 자물쇠(건너뛰기) · (w는 종류 없음)
//
// ※ 실물 카드 구성·효과를 확인하기 전의 가정값입니다. DECK_SPEC과 아래 효과만 바꾸면 됩니다.

export const COLORS = ['g', 'b', 'y', 'r'];
export const COLOR_NAME = { g: '초록', b: '파랑', y: '노랑', r: '빨강', w: '바람개비' };
export const KIND_NAME = { p: '+2', a: '종이비행기', s: '자물쇠', w: '바람개비' };
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

// 색마다: 숫자 1~9 각 2장, +2 2장, 종이비행기 2장, 자물쇠 2장 = 24장 × 4색 + 바람개비 4장 = 100장
export const DECK_SPEC = { numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9], numberCopies: 2, plus2: 2, again: 2, skip: 2, wild: 4 };

export const DEFAULT_SETTINGS = {
  handSize: 7,      // 처음 나눠 줄 장수
  turnSec: 30,      // 차례 제한시간(초), 0이면 없음
  catchPenalty: 2,  // 원카드를 못 외치고 잡혔을 때 받는 장수
};

// ---------- 카드 ----------
export function parse(id) {
  const c = id[0];
  if (c === 'w') return { id, color: 'w', kind: 'w' };
  const kind = id.slice(1, id.indexOf('.'));
  return { id, color: c, kind };
}
export const isNumber = kind => /^[1-9]$/.test(kind);

export function makeDeck(spec = DECK_SPEC) {
  const deck = [];
  let n = 0;
  for (const c of COLORS) {
    for (const num of spec.numbers) for (let i = 0; i < spec.numberCopies; i++) deck.push(`${c}${num}.${n++}`);
    for (let i = 0; i < spec.plus2; i++) deck.push(`${c}p.${n++}`);
    for (let i = 0; i < spec.again; i++) deck.push(`${c}a.${n++}`);
    for (let i = 0; i < spec.skip; i++) deck.push(`${c}s.${n++}`);
  }
  for (let i = 0; i < spec.wild; i++) deck.push(`w.${n++}`);
  return deck;
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cardLabel(id) {
  const c = parse(id);
  if (c.kind === 'w') return '바람개비';
  return `${COLOR_NAME[c.color]} ${isNumber(c.kind) ? c.kind : KIND_NAME[c.kind]}`;
}

// ---------- 새 게임 ----------
// players: [{ id, name }]
export function newGame(players, settings = {}, rng = Math.random) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  let deck = shuffle(makeDeck(), rng);
  const hands = {};
  for (const p of players) hands[p.id] = [];
  for (let k = 0; k < s.handSize; k++) for (const p of players) hands[p.id].push(deck.pop());
  // 첫 카드는 숫자 카드가 나올 때까지 뒤집는다 (기능 카드는 덱 아래로)
  let top = deck.pop();
  while (!isNumber(parse(top).kind)) { deck.unshift(top); top = deck.pop(); }
  const start = Math.floor(rng() * players.length);
  return {
    players: players.map(p => ({ id: p.id, name: p.name })),
    hands,
    deck,
    discard: [top],
    color: parse(top).color,
    turn: start,
    dir: 1,
    attack: 0,        // 쌓인 +2 공격 장수
    again: false,     // 종이비행기: 같은 사람이 한 번 더
    oneCard: null,    // { id, safe } 한 장 남은 사람
    phase: 'play',    // 'play' | 'ended'
    winner: null,
    seq: 1,
    last: { seq: 1, type: 'start', by: players[start].id },
    settings: s,
  };
}

// ---------- 조회 ----------
export const currentId = st => st.players[st.turn].id;
export const topCard = st => st.discard[st.discard.length - 1];
export const nameOf = (st, id) => (st.players.find(p => p.id === id) || {}).name || '?';
const nextIndex = (st, from, steps = 1) => {
  const n = st.players.length;
  return (((from + st.dir * steps) % n) + n) % n;
};

// 이 카드를 지금 낼 수 있는가 (차례 여부는 따로 본다)
export function canPlay(st, cardId) {
  const c = parse(cardId);
  if (st.attack > 0) return c.kind === 'p';
  if (c.kind === 'w') return true;
  if (c.color === st.color) return true;
  const top = parse(topCard(st));
  return top.kind !== 'w' && top.kind === c.kind;
}

export function playableCards(st, id) {
  if (st.phase !== 'play' || currentId(st) !== id) return [];
  return (st.hands[id] || []).filter(cid => canPlay(st, cid));
}

// action: { type: 'play', card, color? } | { type: 'draw' } | { type: 'declare' } | { type: 'catch' }
// uid를 주지 않으면(호스트 대리 처리) 차례인 사람 몫으로 본다
export function isLegal(st, action, uid) {
  if (!st || st.phase !== 'play' || !action) return false;
  const actor = uid == null ? currentId(st) : uid;
  switch (action.type) {
    case 'play': {
      if (actor !== currentId(st)) return false;
      if (!(st.hands[actor] || []).includes(action.card)) return false;
      if (!canPlay(st, action.card)) return false;
      if (parse(action.card).kind === 'w' && !COLORS.includes(action.color)) return false;
      return true;
    }
    case 'draw':
      return actor === currentId(st);
    case 'declare':
      return !!st.oneCard && st.oneCard.id === actor && !st.oneCard.safe;
    case 'catch':
      return !!st.oneCard && st.oneCard.id !== actor && !st.oneCard.safe && !!st.hands[actor];
    default:
      return false;
  }
}

// ---------- 진행 ----------
function drawCards(st, id, n, rng) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!st.deck.length) {
      // 버린 카드 더미(맨 위 제외)를 섞어 새 덱으로
      const top = st.discard.pop();
      st.deck = shuffle(st.discard, rng);
      st.discard = [top];
      if (!st.deck.length) break;
    }
    const c = st.deck.pop();
    st.hands[id].push(c);
    got.push(c);
  }
  return got;
}

function refreshOneCard(st, id) {
  const n = st.hands[id].length;
  if (n === 1) {
    if (!st.oneCard || st.oneCard.id !== id) st.oneCard = { id, safe: false };
  } else if (st.oneCard && st.oneCard.id === id) {
    st.oneCard = null;
  }
}

export function act(prev, action, rng = Math.random) {
  const st = JSON.parse(JSON.stringify(prev));
  const actor = action.by || currentId(st);
  st.seq += 1;
  const ev = { seq: st.seq, type: action.type, by: actor };

  if (action.type === 'play') {
    const c = parse(action.card);
    const hand = st.hands[actor];
    hand.splice(hand.indexOf(action.card), 1);
    st.discard.push(action.card);
    st.color = c.kind === 'w' ? action.color : c.color;
    st.again = false;
    ev.card = action.card;
    if (c.kind === 'w') ev.color = action.color;

    if (hand.length === 0) {
      st.phase = 'ended';
      st.winner = actor;
      st.oneCard = null;
      ev.win = true;
      st.last = ev;
      return st;
    }
    refreshOneCard(st, actor);

    if (c.kind === 'p') {
      st.attack += 2;
      ev.attack = st.attack;
      st.turn = nextIndex(st, st.turn);
    } else if (c.kind === 'a') {
      st.again = true; // 같은 사람이 이어서 한 장 더
    } else if (c.kind === 's') {
      ev.skipped = st.players[nextIndex(st, st.turn)].id;
      st.turn = nextIndex(st, st.turn, 2);
    } else {
      st.turn = nextIndex(st, st.turn);
    }
  } else if (action.type === 'draw') {
    const n = st.attack > 0 ? st.attack : 1;
    const got = drawCards(st, actor, n, rng);
    ev.n = got.length;
    if (st.attack > 0) ev.attacked = true;
    if (action.auto) ev.auto = true;
    st.attack = 0;
    st.again = false;
    refreshOneCard(st, actor);
    st.turn = nextIndex(st, st.turn);
  } else if (action.type === 'declare') {
    st.oneCard.safe = true;
  } else if (action.type === 'catch') {
    const victim = st.oneCard.id;
    const got = drawCards(st, victim, st.settings.catchPenalty || 2, rng);
    ev.victim = victim;
    ev.n = got.length;
    st.oneCard = null;
  }
  st.last = ev;
  return st;
}

// 제한시간 초과·연결 끊김 때 호스트가 대신 하는 행동
export function timeoutAction() {
  return { type: 'draw', auto: true };
}

// 결과 순위: 이긴 사람 → 남은 장수 적은 순
export function ranking(st) {
  return st.players
    .map(p => ({ id: p.id, name: p.name, left: st.hands[p.id].length }))
    .sort((a, b) => (a.id === st.winner ? -1 : b.id === st.winner ? 1 : a.left - b.left));
}

// 사람이 읽는 한 줄 설명
export function describe(st, ev) {
  if (!ev) return '';
  const who = nameOf(st, ev.by);
  switch (ev.type) {
    case 'start': return `${who} 님부터 시작해요`;
    case 'play': {
      const c = parse(ev.card);
      if (ev.win) return `${who} 님이 마지막 카드를 냈어요!`;
      if (c.kind === 'w') return `${who} 님이 바람개비로 ${COLOR_NAME[ev.color]}을 골랐어요`;
      if (c.kind === 'p') return `${who} 님의 +2 공격! (쌓인 공격 ${ev.attack}장)`;
      if (c.kind === 'a') return `${who} 님이 종이비행기 — 한 번 더!`;
      if (c.kind === 's') return `${who} 님이 자물쇠 — ${nameOf(st, ev.skipped)} 님 쉬어요`;
      return `${who} 님이 ${cardLabel(ev.card)}`;
    }
    case 'draw':
      if (ev.attacked) return `${who} 님이 공격을 받아 ${ev.n}장 가져갔어요`;
      return ev.auto ? `${who} 님 시간 초과 — 1장 가져갔어요` : `${who} 님이 1장 가져갔어요`;
    case 'declare': return `${who} 님: 원카드!`;
    case 'catch': return `${who} 님이 ${nameOf(st, ev.victim)} 님을 잡았어요! (+${ev.n}장)`;
    default: return '';
  }
}
