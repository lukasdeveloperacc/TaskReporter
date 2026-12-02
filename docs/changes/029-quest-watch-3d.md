# 029 — 파티 구경하기(3D)

상태: 완료 — 로컬 구현·자동 검사·브라우저 스크린샷 확인. 실행 중인 4780 Docker 이미지 배포는 별도.

## 이유

[변경 028](028-quest-party-ui.md) 뒤 사용자가 3D로 돌아다니며 보는 방식, 그리고 대표로서 직원(NPC)들이 일하는 모습을 구경하는 인터랙션을 원했다. 기본 화면의 단순함은 지키려고 3D는 퀘스트 화면에서 버튼으로 여는 보조 보기로 두었다.

## 범위

- `파티 구경하기 · 3D` 버튼과 전체 화면 보기([Office3D.tsx](../../web/src/Office3D.tsx), [office3d.css](../../web/src/office3d.css)). [Party.tsx](../../web/src/Party.tsx)에서 `React.lazy`로 불러온다.
- 보고 상태를 NPC 동작으로 바꾸는 규칙과 부서별 책상 배치([office3d.ts](../../web/src/office3d.ts)). 요구사항은 [진행 보고와 퀘스트 화면](../requirements/progress-office.md)의 `파티 구경하기(3D)`다.
- 의존성: `three`, `@react-three/fiber`, `@react-three/drei`, 개발용 `@types/three`. drei 타입 선언이 three-stdlib 타입과 맞지 않아 `tsconfig.json`에 `skipLibCheck`를 켰다.
- 에셋: `web/public/models/robot.glb`(three.js 예제 RobotExpressive, Quaternius, CC0, 464KB)와 `CREDITS.md`.
- 문서: [디자인](../2-DESIGN.md)의 캔버스 금지 조항을 이 보기에 한해 예외로 바꾸고, [제품](../0-PRODUCT.md), [아키텍처](../1-SYSTEM-ARCHITECTURE.md), [사용자 흐름](../4-USERFLOW.md), README, 루트 `AGENTS.md`를 갱신했다.

제외: 서버·MCP 계약, DB, 대표 아바타 이동(카메라만 조작), 효과음.

## 결정

- 라벨은 drei `<Html>`을 쓰지 않고 같은 React 트리의 DOM을 매 프레임 화면 좌표로 옮긴다. `<Html>`은 라벨마다 React root를 만들고 React 19에서 보기를 닫을 때 `removeChild` 오류를 냈다.
- 보기는 `document.body`로 portal한다. 페이지 섹션의 transform·backdrop-filter가 fixed overlay의 기준 상자가 되어 화면 일부만 덮던 문제를 막는다. 같은 이유로 `rise` keyframe의 끝 값을 `transform: none`으로 바꿨다.
- 독립 리뷰 반영: 로봇은 한 번만 복제하고 몸 색만 바꾼다(상태가 바뀔 때 다시 복제하면 애니메이션이 이전 뼈대에 묶여 멈춘다). 책상은 상태순으로 정렬하지 않은 `buildOffice` 순서로 배치해 상태가 바뀌어도 자리가 섞이지 않는다. 책상마다 두던 점광원은 없앴다. 모션 축소에서는 애니메이션을 정지 프레임으로 둔다. 3D 보기가 열린 동안 `#root`에 `inert`를 걸어 Tab이 뒤 화면으로 나가지 않게 한다. 파티원 업무 창도 `document.body`로 portal해 3D 보기 위에 뜨게 한다.
- 기본 번들은 그대로이고(약 82KB gzip), 3D chunk는 약 277KB gzip으로 버튼을 누를 때만 받는다.

## 검증

- `npx tsc --noEmit`, `npx vitest run`, `npm run build` 통과. `office3d.test.ts`는 상태별 동작·모션 축소·책상 겹침 없음을, `Party.test.tsx`는 3D 보기 열기·파티원 선택·포커스 복귀를 확인한다.
- Chrome(SwiftShader WebGL) 1440×900·390×844 스크린샷: 3명·30명 파티 전체 보기, 파티원 선택 시 카메라 이동, 진행 중 run을 흉내 낸 데이터의 작업 중·대기·완료 동작, Esc 닫기 후 포커스 복귀, 닫을 때 페이지 오류 없음. 3D 보기에서 파티원 목록을 누르면 업무 창이 3D 위에 뜨고, Tab은 3D 보기 안에서만 돌며, 첫 Esc는 업무 창만, 두 번째 Esc는 3D 보기를 닫는다.
- 실제 GPU 기기에서 프레임 속도는 측정하지 않았다.
