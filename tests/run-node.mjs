// 규칙 엔진 테스트: node tests/run-node.mjs
import * as E from '../js/engine.js';

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n     ' + e.message); }
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} 기대값 ${B}, 실제 ${A}`);
}
function ok(v, msg = '') { if (!v) throw new Error(msg || '참이어야 함'); }

// 시드 고정 난수
function seeded(seed = 1) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
const P3 = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }];

// 원하는 상황을 직접 만드는 도우미
function setup({ hands, top = 'g5.900', color, turn = 0, dir = 1, attack = 0, deck } = {}) {
  const st = E.newGame(P3, {}, seeded(7));
  st.hands = hands;
  st.discard = [top];
  st.color = color || E.parse(top).color;
  st.turn = turn; st.dir = dir; st.attack = attack;
  if (deck) st.deck = deck;
  return st;
}

console.log('덱');
t('100장, 겹치는 카드 없음', () => {
  const d = E.makeDeck();
  eq(d.length, 100); eq(new Set(d).size, 100);
});
t('카드 해석', () => {
  eq(E.parse('g5.3'), { id: 'g5.3', color: 'g', kind: '5' });
  eq(E.parse('rp.10'), { id: 'rp.10', color: 'r', kind: 'p' });
  eq(E.parse('w.96'), { id: 'w.96', color: 'w', kind: 'w' });
});

console.log('새 게임');
t('7장씩 나눠 주고 첫 카드는 숫자', () => {
  for (let s = 1; s < 30; s++) {
    const st = E.newGame(P3, {}, seeded(s));
    for (const p of P3) eq(st.hands[p.id].length, 7);
    ok(E.isNumber(E.parse(E.topCard(st)).kind));
    eq(st.deck.length + st.discard.length + 21, 100);
  }
});

console.log('낼 수 있는 카드');
t('같은 색 또는 같은 숫자', () => {
  const st = setup({ hands: { a: ['g2.1', 'b5.2', 'b7.3', 'y5.4'], b: ['g1.5'], c: ['g1.6'] } });
  eq(E.playableCards(st, 'a').sort(), ['b5.2', 'g2.1', 'y5.4']);
});
t('같은 기능 카드끼리도 낼 수 있음', () => {
  const st = setup({ top: 'ga.1', hands: { a: ['ba.2', 'b3.3'], b: ['g1.5'], c: ['g1.6'] } });
  eq(E.playableCards(st, 'a'), ['ba.2']);
});
t('바람개비는 언제나, 고른 색 필요', () => {
  const st = setup({ hands: { a: ['w.1', 'b3.3'], b: ['g1.5'], c: ['g1.6'] } });
  ok(E.isLegal(st, { type: 'play', card: 'w.1', color: 'r' }, 'a'));
  ok(!E.isLegal(st, { type: 'play', card: 'w.1' }, 'a'));
});
t('차례가 아니면 못 냄', () => {
  const st = setup({ hands: { a: ['g2.1'], b: ['g1.5'], c: ['g1.6'] } });
  ok(!E.isLegal(st, { type: 'play', card: 'g1.5' }, 'b'));
});
t('바람개비 위에는 고른 색만 (숫자 일치 없음)', () => {
  const st = setup({ top: 'w.1', color: 'r', hands: { a: ['r2.1', 'g9.2', 'w.3'], b: ['g1.5'], c: ['g1.6'] } });
  eq(E.playableCards(st, 'a'), ['r2.1', 'w.3']);
});

console.log('기능 카드');
t('+2 공격은 누적되고, +2로만 막을 수 있음', () => {
  let st = setup({ hands: { a: ['gp.1', 'g3.9'], b: ['rp.2', 'g4.3', 'w.4'], c: ['g1.6', 'g2.7'] }, deck: ['y1.50', 'y2.51', 'y3.52', 'y4.53', 'y5.54'] });
  st = E.act(st, { type: 'play', card: 'gp.1', by: 'a' });
  eq(st.attack, 2); eq(E.currentId(st), 'b');
  eq(E.playableCards(st, 'b'), ['rp.2']);
  st = E.act(st, { type: 'play', card: 'rp.2', by: 'b' });
  eq(st.attack, 4); eq(E.currentId(st), 'c'); eq(st.color, 'r');
  st = E.act(st, { type: 'draw', by: 'c' });
  eq(st.hands.c.length, 6); eq(st.attack, 0); eq(E.currentId(st), 'a');
});
t('종이비행기: 같은 사람이 한 번 더', () => {
  let st = setup({ hands: { a: ['ga.1', 'g3.2', 'b9.3'], b: ['g1.5'], c: ['g1.6'] } });
  st = E.act(st, { type: 'play', card: 'ga.1', by: 'a' });
  eq(E.currentId(st), 'a'); ok(st.again);
  st = E.act(st, { type: 'play', card: 'g3.2', by: 'a' });
  eq(E.currentId(st), 'b'); ok(!st.again);
});
t('종이비행기 뒤 낼 카드가 없으면 1장 받고 차례 끝', () => {
  let st = setup({ hands: { a: ['ga.1', 'b9.3'], b: ['g1.5'], c: ['g1.6'] }, deck: ['y1.50'] });
  st = E.act(st, { type: 'play', card: 'ga.1', by: 'a' });
  st = E.act(st, { type: 'draw', by: 'a' });
  eq(st.hands.a.length, 2); eq(E.currentId(st), 'b');
});
t('자물쇠: 다음 사람 건너뜀', () => {
  let st = setup({ hands: { a: ['gs.1', 'g3.2'], b: ['g1.5'], c: ['g1.6'] } });
  st = E.act(st, { type: 'play', card: 'gs.1', by: 'a' });
  eq(E.currentId(st), 'c'); eq(st.last.skipped, 'b');
});
t('자물쇠 2인: 다시 내 차례', () => {
  let st = E.newGame(P3.slice(0, 2), {}, seeded(3));
  st.hands = { a: ['gs.1', 'g3.2'], b: ['g1.5'] }; st.discard = ['g5.900']; st.color = 'g'; st.turn = 0;
  st = E.act(st, { type: 'play', card: 'gs.1', by: 'a' });
  eq(E.currentId(st), 'a');
});
t('바람개비: 색 바뀜', () => {
  let st = setup({ hands: { a: ['w.1', 'g3.2'], b: ['g1.5'], c: ['g1.6'] } });
  st = E.act(st, { type: 'play', card: 'w.1', color: 'y', by: 'a' });
  eq(st.color, 'y'); eq(E.currentId(st), 'b');
});

console.log('원카드 타임');
const reach1 = () => {
  const st = setup({ hands: { a: ['g2.1', 'g3.2'], b: ['g1.5', 'b1.8'], c: ['g1.6', 'b2.9'] }, deck: ['y1.50', 'y2.51', 'y3.52'] });
  return E.act(st, { type: 'play', card: 'g2.1', by: 'a' }, seeded(5));
};
t('한 장 남으면 원카드 타임: 랜덤 지연·위치, 그동안 내기·뽑기 불가', () => {
  const st = reach1();
  ok(E.raceActive(st));
  eq(st.oneCard.id, 'a');
  ok(st.oneCard.delay >= E.RACE_DELAY_MS[0] && st.oneCard.delay <= E.RACE_DELAY_MS[1]);
  ok(st.oneCard.x >= 0 && st.oneCard.x <= 1 && st.oneCard.y >= 0 && st.oneCard.y <= 1);
  eq(E.currentId(st), 'b');
  ok(!E.isLegal(st, { type: 'play', card: 'g1.5' }, 'b'));
  ok(!E.isLegal(st, { type: 'draw' }, 'b'));
  ok(E.isLegal(st, { type: 'one' }, 'c'));
});
t('본인이 먼저 누르면 안전', () => {
  let st = E.act(reach1(), { type: 'one', by: 'a' });
  ok(st.oneCard.safe); ok(!E.raceActive(st)); eq(st.last.result, 'safe');
  eq(st.hands.a.length, 1);
  ok(E.isLegal(st, { type: 'play', card: 'g1.5' }, 'b'));
  ok(!E.isLegal(st, { type: 'one' }, 'c'));
});
t('다른 사람이 먼저 누르면 본인 +2장', () => {
  let st = E.act(reach1(), { type: 'one', by: 'c' });
  eq(st.hands.a.length, 3); eq(st.oneCard, null); eq(st.last.result, 'caught');
  eq(E.currentId(st), 'b', '차례는 그대로');
});
t('아무도 안 누르면 안전', () => {
  const st0 = reach1();
  eq(E.timeoutAction(st0), { type: 'one', auto: true });
  const st = E.act(st0, { type: 'one', auto: true, by: 'b' });
  ok(st.oneCard.safe); eq(st.last.result, 'timeout'); eq(st.hands.a.length, 1);
});
t('마지막 카드를 내면 승리', () => {
  let st = setup({ hands: { a: ['g2.1'], b: ['g1.5'], c: ['g1.6'] } });
  st = E.act(st, { type: 'play', card: 'g2.1', by: 'a' });
  eq(st.phase, 'ended'); eq(st.winner, 'a');
  eq(E.ranking(st)[0].id, 'a');
  ok(!E.isLegal(st, { type: 'draw' }, 'b'));
});

console.log('덱 다시 섞기');
t('덱이 비면 버린 카드를 섞어 씀', () => {
  let st = setup({ hands: { a: ['b9.3'], b: ['g1.5'], c: ['g1.6'] }, deck: [] });
  st.discard = ['y1.1', 'y2.2', 'g5.3'];
  st.color = 'g';
  st = E.act(st, { type: 'draw', by: 'a' });
  eq(st.hands.a.length, 2); eq(st.discard, ['g5.3']); eq(st.deck.length, 1);
});

console.log('무작위 대전 1000판 (불변식)');
t('카드 수 보존, 막힘 없음', () => {
  const rng = seeded(42);
  for (let g = 0; g < 1000; g++) {
    const players = P3.slice(0, 2 + (g % 2));
    let st = E.newGame(players, {}, rng);
    let steps = 0;
    while (st.phase === 'play' && steps < 3000) {
      const id = E.currentId(st);
      if (E.raceActive(st)) {
        const r = rng();
        st = E.act(st, r < 0.5 ? { type: 'one', by: st.oneCard.id } : r < 0.8 ? { type: 'one', by: players.find(p => p.id !== st.oneCard.id).id } : { type: 'one', auto: true }, rng);
      }
      const can = E.playableCards(st, id);
      if (can.length && rng() < 0.9) {
        const card = can[Math.floor(rng() * can.length)];
        const a = { type: 'play', card, by: id, color: E.COLORS[Math.floor(rng() * 4)] };
        ok(E.isLegal(st, a, id));
        st = E.act(st, a, rng);
      } else {
        st = E.act(st, { type: 'draw', by: id }, rng);
      }
      const total = st.deck.length + st.discard.length + Object.values(st.hands).reduce((s, h) => s + h.length, 0);
      if (total !== 100) throw new Error(`카드 수 ${total} (게임 ${g}, ${steps}수)`);
      steps++;
    }
    ok(st.phase === 'ended', `게임 ${g}이 끝나지 않음`);
  }
});

console.log(`\n${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);
