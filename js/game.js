// 원카드 클래식 — 턴 진행·동기화
// 온라인: onecard/rooms/{code}/game 노드를 runTransaction으로 갱신한다.
// 노드 모양: { version, turn, phase, at, deadline, raceEnd, s }  (s = 엔진 상태 JSON 문자열)
// raceEnd: 원카드 타임이 끝나는 시각(없으면 0). 원카드 타임 동안은 차례 제한시간이 멈춘다.
// 문자열로 저장하는 이유: Realtime Database는 빈 배열을 지워 버려 상태가 깨진다(마헤와 같은 방식).
import * as E from './engine.js';

export const ABSENT_GRACE_MS = 5000;   // 차례인 사람이 접속이 끊겼으면 이만큼 기다린 뒤 대신 처리
export const ANIM_GRACE_MS = 1500;

export function wrapState(state, version, now) {
  const sec = state.settings && state.settings.turnSec;
  const race = E.raceActive(state);
  return {
    version,
    phase: state.phase,
    turn: state.phase === 'play' ? E.currentId(state) : '',
    at: now,
    deadline: state.phase === 'play' && sec && !race ? now + sec * 1000 + ANIM_GRACE_MS : 0,
    raceEnd: race ? now + state.oneCard.delay + E.RACE_WINDOW_MS : 0,
    s: JSON.stringify(state),
  };
}

export function unwrap(node) {
  if (!node || !node.s) return null;
  try { return JSON.parse(node.s); } catch (e) { return null; }
}

// 트랜잭션 안에서 부른다: 새 노드, 적용할 수 없으면 undefined
// asHost: 호스트가 차례인 사람 대신 처리(제한시간 초과·연결 끊김)
export function applyActionToNode(node, action, uid, { expectedVersion, asHost = false, now = Date.now(), rng } = {}) {
  if (!node) return undefined;
  if (expectedVersion != null && node.version !== expectedVersion) return undefined;
  const state = unwrap(node);
  if (!state) return undefined;
  const by = asHost ? E.currentId(state) : uid;
  if (!E.isLegal(state, action, by)) return undefined;
  // 원카드 타임 마감은 서버 시각 기준으로 확인한다 (늦게 도착한 누르기는 무효)
  // 버튼이 뜨기 전에 도착한 누르기도 무효
  if (action.type === 'one' && !action.auto && node.raceEnd) {
    if (now > node.raceEnd + 500) return undefined;
    if (state.oneCard && now < node.at + state.oneCard.delay - 150) return undefined;
  }
  const next = E.act(state, { ...action, by }, rng);
  return wrapState(next, node.version + 1, now);
}

// 호스트 기기가 주기적으로 확인: 대신 처리할 행동이 있으면 돌려준다
export function overdueAction(node, players, now) {
  if (!node || node.phase !== 'play') return null;
  if (node.raceEnd) return now > node.raceEnd ? { type: 'one', auto: true } : null;
  const actor = players && players[node.turn];
  const absent = !actor || actor.connected === false;
  if ((node.deadline && now > node.deadline) || (absent && now > node.at + ABSENT_GRACE_MS)) return { type: 'draw', auto: true };
  return null;
}
