// 원카드 클래식 — 턴 진행·동기화
// 온라인: onecard/rooms/{code}/game 노드를 runTransaction으로 갱신한다.
// 노드 모양: { version, turn, phase, at, deadline, s }  (s = 엔진 상태 JSON 문자열)
// 문자열로 저장하는 이유: Realtime Database는 빈 배열을 지워 버려 상태가 깨진다(마헤와 같은 방식).
import * as E from './engine.js';

export const ABSENT_GRACE_MS = 5000;   // 차례인 사람이 접속이 끊겼으면 이만큼 기다린 뒤 대신 처리
export const ANIM_GRACE_MS = 1500;

export function wrapState(state, version, now) {
  const sec = state.settings && state.settings.turnSec;
  return {
    version,
    phase: state.phase,
    turn: state.phase === 'play' ? E.currentId(state) : '',
    at: now,
    deadline: state.phase === 'play' && sec ? now + sec * 1000 + ANIM_GRACE_MS : 0,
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
  const next = E.act(state, { ...action, by }, rng);
  // 원카드 외치기·잡기는 차례가 바뀌지 않으므로 제한시간을 그대로 둔다
  const keepClock = (action.type === 'declare' || action.type === 'catch') && node.deadline;
  const wrapped = wrapState(next, node.version + 1, now);
  if (keepClock) { wrapped.deadline = node.deadline; wrapped.at = node.at; }
  return wrapped;
}

// 호스트 기기가 주기적으로 확인: 대신 처리할 행동이 있으면 돌려준다
export function overdueAction(node, players, now) {
  if (!node || node.phase !== 'play') return null;
  const actor = players && players[node.turn];
  const absent = !actor || actor.connected === false;
  if ((node.deadline && now > node.deadline) || (absent && now > node.at + ABSENT_GRACE_MS)) return E.timeoutAction();
  return null;
}
