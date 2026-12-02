# 028 — 퀘스트·파티 UI 전환

상태: 완료 — 로컬 구현·자동 검사·브라우저 스크린샷 확인. 실행 중인 4780 Docker 이미지 배포는 별도.

## 이유

사용자가 기존 화면이 촌스럽다며 게임처럼 세련되고 요즘 감성의 UI를 원했다. 동향 조사에서 에이전트를 픽셀 사무실 캐릭터로 보여주는 사례(Pixel Agents, Bit Office), cozy·lo-fi 분위기, 정보를 덜어낸 HUD, 화면 속 사물로 상태를 보여주는 diegetic 표시를 확인했다. 사용자는 이 중 RPG 파티·퀘스트 콘셉트를 골랐고, 디자인은 세련되게 하되 조작은 초등학생도 쓸 수 있을 만큼 단순하게, 건물 은유는 유지하지 않아도 된다고 정했다. 기존 [디자인 기준](../2-DESIGN.md)의 교체는 사용자가 명시적으로 승인했다.

## 범위

- 홈 `#/`을 퀘스트 보드로 교체([Lobby.tsx](../../web/src/Lobby.tsx)): 결재 이벤트 배너, `진행 중인 퀘스트`·`쉬는 퀘스트` 묶음의 프로젝트 카드(상태·결재 수·이름·최근 run·6챕터 미니 진행·파티 초상화), `⋯` 메뉴의 숨기기와 숨긴 프로젝트 관리.
- 퀘스트 화면 `#/run/:id`([App.tsx](../../web/src/App.tsx)): 돌아가기·제목·경로·run 선택기, 결재 배너, 기획서 변경 공지, 챕터 지도([QuestMap.tsx](../../web/src/QuestMap.tsx)), 퀘스트 일지, 파티([Party.tsx](../../web/src/Party.tsx))와 기존 리뷰 결과·기획서·업무 일지 패널.
- 파티원 카드와 업무 창: 기존 [EmployeeReport](../../web/src/EmployeeReport.tsx)를 모달로 재사용. 직업 이름은 부서에서 고정 매핑.
- 다크 밤하늘 팔레트·Galmuri11 픽셀 폰트(npm `galmuri` 2.40.3, OFL 1.1, regular·bold woff2만 번들)·모션 축소 지원. 토큰은 [app.css](../../web/src/app.css), [party.css](../../web/src/party.css).
- `web/src/office.ts`는 파티원 상태 계산(`buildOffice`, `rankOf`, `characterFrame`, `departmentOf`)만 남긴다. `shared/roles.json`의 부서 x/y/w/h는 서버 배정 데이터로 남지만 렌더링에는 쓰지 않는다.
- 문서: [디자인](../2-DESIGN.md) 재작성, [제품](../0-PRODUCT.md), [아키텍처](../1-SYSTEM-ARCHITECTURE.md), [사용자 흐름](../4-USERFLOW.md), [진행 보고·퀘스트 화면](../requirements/progress-office.md), [데이터베이스](../3-DATABASE.md) 링크, README, 루트·docs `AGENTS.md`.

제외: 서버·MCP 계약, DB 스키마, 결재·기획서·업무 일지 패널 동작, 배포.

## 제거한 기능

빌딩 로비 단면도(층·층 번호·엘리베이터 통로), 걸어 다니는 픽셀 사무실(`대표 · 나` 아바타, 방향키·WASD 이동, 방·문·복도, 미니맵, 엘리베이터 층 선택, `전체 보기`), 서류 전달·도장 장면 애니메이션. 삭제한 파일은 `web/src/Office.tsx`, `office.css`, `visitor.ts`, `roomNavigation.ts`, `RoomMiniMap.tsx`와 각 테스트(`VisitorIntegration.test.tsx`, `VisitorOffice.test.tsx` 포함)다. 변경 002~006, 010, 013의 해당 결과는 당시 기록으로 보존하며, 그 기록이 가리키던 요구사항 절 일부는 이제 없다.

## 검증

- `npx vitest run`: 16개 파일·168개 테스트 통과. `npm run typecheck`(tsc) 통과. `vite build` 통과.
- Chrome 1440×900과 390×844에서 퀘스트 보드, 퀘스트 화면, 파티원 업무 창 스크린샷을 확인했다.

## 남은 일

- 실행 중인 4780 Docker 이미지에는 아직 반영하지 않았다.
- pending 결재가 실제로 있는 상태에서 배너 → 결재 창 → 답변 흐름은 브라우저로 확인하지 않았다(자동 테스트만).
- `docs/screens/` 화면 정의서는 없다.
