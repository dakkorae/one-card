# 원카드 클래식 for mobile

각자 스마트폰으로 함께 하는 실시간 원카드 웹게임입니다.
방장이 방을 만들고, 다른 사람은 4자리 코드·링크·QR로 들어옵니다. 2~6명.

- **배포**: Vercel — https://one-card-ochre.vercel.app (빌드 도구 없음, `main`에 push하면 자동 배포)
- **실시간 동기화**: Firebase 익명 로그인 + Realtime Database — 공용 프로젝트 `mobile board game`(`mahe-for-mobile`)의 `onecard/rooms` 경로
- **카드 그림**: 모두 SVG·CSS 코드로 그려서 이미지 파일이 없습니다 (`js/cards.js`, `css/cards.css`)

## 파일 구성

```
index.html             화면 뼈대
css/cards.css          카드 디자인 (4색 + 종이접기 숫자 + 동심원 배경)
css/style.css          첫 화면·대기실·게임 화면
js/engine.js           규칙 엔진 (순수 함수, Firebase·화면 모름) — 덱 구성 DECK_SPEC도 여기
js/game.js             상태 포장(version, turn, deadline, s), 제한시간·대리 처리 판단
js/room.js             방·대기실·접속 상태·호스트 이전 (Firebase)
js/cards.js            카드 HTML/SVG 만들기
js/app.js              화면 흐름 (첫 화면 → 대기실 → 게임 → 결과)
js/firebase-config.js  공용 Firebase 설정값
tests/run-node.mjs     규칙 엔진 테스트: node tests/run-node.mjs
design/cards.html      카드 디자인 시안
```

## 규칙 (현재 구현)

| 카드 | 효과 |
|---|---|
| 숫자 1~9 | 같은 색이나 같은 숫자 위에 낸다 |
| +2 | 다음 사람이 2장 받기. +2로 받아치면 누적 |
| 종이비행기 ↻ | 한 번 더 내기 (낼 카드가 없으면 1장 받고 끝) |
| 자물쇠 ! | 다음 사람 건너뛰기 |
| 바람개비 | 언제나 낼 수 있고 다음 색 지정 (+2 공격은 못 막음) |

- 덱: 색마다 숫자 1~9 각 2장 + 기능 카드 각 2장 = 24장 × 4색 + 바람개비 4장 = **100장** (실물 구성 확인 전 가정값)
- **원카드 타임**: 누군가 한 장 남으면 모두의 화면에 버튼이 **랜덤 시각(0.5~2초 뒤)·랜덤 위치**에 뜬다. 본인이 먼저 누르면 안전, 다른 사람이 먼저 누르면 본인 +2장, 4초 동안 아무도 안 누르면 안전. 그동안 카드 내기·뽑기와 제한시간은 멈춘다.
  - 연타 방지: 원카드 타임에 버튼이 아닌 곳을 누르거나 버튼이 뜨기 전에 누르면 그 기기는 3초 동안 누를 수 없다.
  - 순서는 서버에 먼저 도착한 순. 버튼이 뜨기 전·마감 뒤에 도착한 누르기는 무효(`js/game.js`).
- 낼 카드가 없으면 1장 가져오고 차례가 넘어간다. 제한시간(기본 30초)이 지나거나 연결이 끊기면 방장 기기가 대신 1장 가져온다.

## 동기화 구조

- `onecard/rooms/{code}/meta` 방장·상태·설정, `players/{uid}` 이름·접속, `game` 게임 상태
- `game` = `{ version, turn, phase, at, deadline, s }` — `s`는 엔진 상태 JSON 문자열 (마헤와 같은 방식)
- 행동하는 기기가 엔진으로 새 상태를 계산해 `runTransaction`으로 기록. 보안 규칙이 `version + 1`과 참가자 여부를 검사.
- 보안 규칙은 이 저장소가 아니라 **`dakkorae/mahe` 저장소의 `database.rules.json`** 에서 관리한다 (`onecard` 항목).

## 로컬에서 시험

```bash
python3 -m http.server 8080
# 에뮬레이터로: npx firebase-tools emulators:start --only auth,database --project demo-onecard
# http://localhost:8080/?emu=1
```

## 알려진 한계

- 게임 상태가 한 덩어리로 공유되므로, 개발자도구를 열면 다른 사람의 패를 볼 수 있다 (가족·지인용이라 감수. 막으려면 Cloud Functions가 필요).
- 기능 카드 효과와 덱 구성은 실물 룰북 확인 전 가정값이다.
