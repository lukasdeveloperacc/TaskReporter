# 027 — 회고 조회 경로 축소

상태: 완료 — 로컬 구현·검증. 실행 서버 배포는 별도.

## 이유

PersonalAgentPlugins의 correct 플레이북이 재발 방지 요청 때 `get_retros`로 후보를 찾고 `get_run`으로 근거 run을 확인하는 흐름을 넣기로 했다([변경 017](017-run-retro.md) 계약 사용). 2026-12-02 실행 중인 4780 서버의 실제 데이터로 재 보니 이 흐름이 첫 단계부터 도구 응답 한도에 걸린다.

- `get_retros({})` 텍스트 78KB, `get_retros({skill:"basic-team"})` 44KB. 대부분이 `groups[].items`(evidence 전문)와 `signals`다. 묶음 개수만 보고 고를 방법이 없다.
- skill 필터가 정확히 일치하는 이름만 찾아 `lukas-plugin:basic-team`으로 기록된 7개 run이 `skill:"basic-team"` 조회에서 빠진다.
- `get_run`은 `state`와 최상위 `tasks`·`decisions`·`reviews`를 함께 보내 같은 내용이 두 번 실린다. 상위 run은 90~154KB이고 그중 `state`가 28~44KB다.

## 범위

- `get_retros` 선택 입력 `include_items`(boolean). false면 `groups[].items`와 `signals`를 생략하고 묶음 수치(`run_count`·`skill_versions`·`last_at`·`candidate`)와 `truncated`·`submission`만 반환한다. 생략·true는 기존과 같다.
- `get_retros`의 skill 필터는 정확히 같은 이름에 더해 `<plugin>:<skill>` 형태로 끝나는 이름도 포함한다. 묶음은 저장된 이름 그대로 나뉜다.
- `get_run` 선택 입력 `include_state`(boolean). false면 `state`만 생략하고 나머지는 같다. `report.include_state`와 같은 방식이다.
- 테스트, [결재·실행 요구사항](../requirements/decisions-integration.md), [진행·사무실 요구사항](../requirements/progress-office.md), README.

제외: 리뷰 검색 API, check 이력 축소, 스킬 이름 정규화 저장, 웹 화면, 배포.

## 검증 기준

- `include_items:false`는 items·signals가 없고 묶음 수치·submission은 기본 응답과 같다. 상태를 바꾸지 않는다.
- skill 필터가 접두어 이름을 포함하고, 이름 일부만 같은 스킬(`x-basic-team`)은 포함하지 않는다.
- `get_run include_state:false`는 state만 없고 나머지 필드는 기본 응답과 같다. task_ids와 함께 쓸 수 있다. 잘못된 타입은 거부한다.
- tools/list에 새 입력이 보인다. 전체 테스트·typecheck·build·golden·git diff --check.

## 결과

계획대로 반영했다. 기존 테스트 하나가 `get_run` 출력 스키마의 `state`를 필수로 고정하고 있어 선택 항목으로 바꿨다. 기본 응답에는 여전히 포함된다.

- 전체 테스트 20개 파일·275개 통과, typecheck·build·golden·git diff --check 통과.
- 운영 DB 사본으로 띄운 격리 4781 서버와 현재 4780을 텍스트 바이트로 비교(토큰 수 아님): `get_retros({include_items:false})` 6.3KB(기본 78KB), `skill:"basic-team"`과 함께 4.1KB. `skill:"basic-team"` 기본 조회는 44KB→51KB로 늘었다. 빠지던 `lukas-plugin:basic-team` 7개 run이 포함됐기 때문이다. `get_run include_state:false`는 상위 세 run에서 154→99KB, 101→58KB, 91→54KB.
- 가장 큰 run은 state를 빼도 99KB라 한 번에 읽기 어렵다. 이런 run은 task_ids로 나눠 읽는다. check 이력 축소는 이번 범위가 아니다.
