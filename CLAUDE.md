# 원카드 클래식 — 작업 안내

- 빌드 도구 없음. `main`에 push하면 Vercel이 자동 배포한다 → https://one-card-ochre.vercel.app
- Firebase: 공용 프로젝트 `mahe-for-mobile`("mobile board game"), Realtime Database 경로 `onecard/rooms`. 마헤·텔레스트레이션·라이헌트와 같은 서버.
- 보안 규칙은 `dakkorae/mahe` 저장소 `database.rules.json`의 `onecard` 항목. DB 구조를 바꾸면 그쪽도 함께 바꾼다.
- 규칙 엔진(`js/engine.js`)은 순수 함수로 유지하고, 바꾸면 `node tests/run-node.mjs`를 돌린다.
- 카드 그림은 `js/cards.js`(SVG)와 `css/cards.css`. 트럼프 무늬(♠♥♦♣)는 쓰지 않는다 (교육용 고려).
- localStorage 접두사 `oc_`.
- UI 문구는 한국어, 커밋 메시지도 한국어로 짧게.
