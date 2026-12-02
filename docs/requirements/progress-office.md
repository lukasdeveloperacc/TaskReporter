# 진행 보고와 퀘스트 화면

상태: 보고·병합 계약은 현재 구현이며 각 하위 절의 상태 줄을 따른다. 화면은 [변경 028](../changes/028-quest-party-ui.md)에서 빌딩 로비·걸어 다니는 픽셀 사무실을 퀘스트 보드·퀘스트 화면·파티로 교체했고 로컬 구현·자동 검사·브라우저 스크린샷 확인을 마쳤다. 실행 중인 4780 이미지 배포는 별도다. 목적은 여러 프로젝트의 basic-team 진행을 퀘스트 카드와 파티원 작업으로 관찰하는 것이다. 제품 범위는 [제품 문서](../0-PRODUCT.md), 공통 UI 원칙은 [디자인](../2-DESIGN.md)을 따른다.

## 계약과 업무 규칙

`POST /mcp`의 `report`는 절대 `project_path`, `patch`와 선택적인 `run_id`, `doc_path`, `title`, `close_ask_ids`, `check_replies`를 받는다. 새 실행은 run_id를 발급하고 기존 실행은 같은 id로 이어간다. 다른 프로젝트에 속한 run_id나 알 수 없는 id는 오류이며 자동으로 새 run을 만들지 않는다. 응답은 `{run_id, doc_changes, state, ended_at, checks}`이며 state는 병합된 진행 상태다. 정확한 타입은 [contract.ts](../../shared/contract.ts), 검증·병합은 [progress.ts](../../server/progress.ts)를 따른다.

체크인 확장은 로컬 구현되었으며 전체 검사·독립 리뷰는 진행 중이다. 선택적인 최상위 `check_replies: [{check_id, answer}]`와 `report.checks`(pending), 읽기 전용 `get_run.checks`(전체 이력)를 추가한다. model·effort 누락은 보고를 거부하는 대신 즉시 확인 요청을 만들며, 값 보충만으로 업무 진척·명시 응답으로 보지 않는다. 기존 필수 입력과 progress 병합 결과는 유지한다. [체크인 요구사항](decisions-integration.md#에이전트-체크인)에서 정체 기준·수명주기·쿨다운·오류를 관리한다.

- 텍스트 patch는 title·stage·summary·todo·blockers만 받는다. task는 id, decision은 앞뒤 공백을 제거한 title, review는 round+reviewer로 병합한다. 보내지 않은 기존 항목을 보존한다.
- stage는 계획·구현·리뷰·수정·마무리·완료·중단으로 시작한다. task lane은 plan/build/review/fix/finish, status는 대기중·진행중·완료·중단이다. after는 존재하는 task id만 참조한다.
- 진행중 진입과 완료·중단 전환 때 task 시간을 기록한다. 열린 task가 있으면 완료 report를 거부한다. finish 종료의 자동 stage 규칙은 원본 progress.py와 맞추며 아래 미완료 TODO 성공 종료 검증을 추가한다.
- review 이름은 Karpathy Agent, Ponytail Agent, Impeccable Agent, E2E Agent다. 라운드와 보고된 판정·note를 표시한다.

### MCP 입력 검증·조회 개선

상태: 구현·자동 검증 완료. 결과는 [변경 008](../changes/008-mcp-validation.md)에 기록한다.

- 도구 인자 최상위와 patch·중첩 항목을 strict 스키마로 검증하여 `close_asks` 같은 오타를 버리지 않고 오류로 반환한다. `close_ask_ids`는 patch 안이 아닌 최상위 인자다. 기존 `patch.title`은 유지한다.
- task 허용 필드는 `id`, `title`, `owner`, `model`, `effort`, `kind`, `lane`, `status`, `after`, `note`, `todos`다. decision은 `title`, `body`, review는 `round`, `reviewer`, `verdict`, `note`만 받는다. patch에는 이 배열들과 `title`, `stage`, `summary`, `blockers`, `todo`를 허용한다. lane·status·reviewer의 값은 공용 계약의 enum을 따른다. 각 필드 설명을 MCP 스키마에 노출한다.
- model은 전체 모델 ID를 기록한다. effort는 host가 확인한 값(예: low·medium·high)을 보내며 모르면 생략한다. owner가 부서(화면의 직업)를 결정하고 `reviewer-*`는 감사팀, `plan-*`는 회의실로 배정한다. tasks 없이 reviews만 보고해도 리뷰어 파티원을 표시한다.
- 첫 report로 받은 run_id를 이후 호출에 재사용한다. stage 접두어와 기존 병합 키(task id·decision title·review round+reviewer)는 유지한다.
- 읽기 전용 `get_run({run_id})`은 project_path·stage·ended_at·tasks·decisions·reviews와 pending 질문 목록인 asks를 반환한다. MCP `readOnlyHint`를 선언하며 조회로 실행을 생성하거나 변경하지 않는다.
- TypeScript 병합 경로도 task·decision·review의 허용 키 외 필드를 거부한다. HTML 원본 progress.py 자체는 수정하지 않으며 기존 병합·시간·종료 규칙과의 호환을 유지한다.

완료 기준은 실제 tools/list의 필드 설명·strict 스키마·읽기 전용 선언, 오타 거부와 저장 전 검증, report 응답 상태, get_run 조회와 pending 질문, owner 배정·reviews만 있는 파티원을 자동 검증하는 것이다. 전체 test·typecheck·build·원본 golden을 통과해야 한다. 실제 Claude Code 클라이언트 검증과 SDK 도구 호출 검증은 구분한다.

### 승인 집계와 작업 선택 조회

상태: 로컬 구현·전체 자동 검사·독립 리뷰·실제 브라우저 확인 완료. 실행 서버 반영은 별도다. 범위와 결과는 [변경 026](../changes/026-office-aggregate-and-focused-read.md)에서 관리한다.

task의 선택적 `kind`는 `actor | aggregate`이며 생략하면 기존 작업자 동작이다. aggregate는 단일 실행자가 없는 승인 집계다. 작업자 model/effort 누락 체크만 면제하며 TODO·정체·성공 종료 검증은 유지한다. 캐릭터 생성·현재 실행 업무·대기 상태 계산에서 제외하고 placements에는 null 부서·unassigned를 반환한다. owner를 보냈다면 책임 식별자는 보존한다. 실제 작업자의 누락 검사를 피하려고 집계로 보고하지 않는다. kind가 바뀌면 이전 pending 체크를 닫고 새 종류에 맞게 관찰한다.

`get_run`의 선택적 `task_ids`는 1~100개 비어 있지 않은 ID다. 지정하면 tasks·state.tasks·placements·작업별 checks만 해당 ID로 제한하며 run 수준 retro 체크와 metadata·asks·reviews·decisions·retro는 유지한다. 필드 생략 시 기존 전체 조회이며 존재하지 않는 ID는 빈 작업 목록이다. 조회로 상태를 변경하지 않는다. 선택 입력 `include_state:false`는 tasks·decisions·reviews와 중복되는 `state`만 생략하며 task_ids와 함께 쓸 수 있다([변경 027](../changes/027-retro-read-path.md)). 오래된 서버에서는 지원 스키마를 확인하기 전 새 필드를 보내지 않는다.

직원 현재 업무는 진행·대기를 먼저 보여주고 최근 완료 작업을 우선 노출한다. 오래된 완료 업무는 접어서 보존한다. 긴 파티원 업무 창에서도 닫기를 바로 찾을 수 있으며 Esc·포커스 복귀를 유지한다. 집계 카드에는 작업자 설정 누락 대신 집계임을 표시한다.

파티원 카드에는 보고된 전체 model·effort를 툴팁이 아닌 본문으로 항상 표시한다. 값이 없으면 미보고이며 다른 작업자 설정이나 모델 이름으로 추측하지 않는다. 집계는 파티원 카드를 만들지 않는다.

프로젝트 기록과 파티원 업무 창에는 리뷰어별 최신 라운드의 실제 verdict·note 전문을 표시하고 이전 라운드는 접어서 보존한다. 업무 창과 실행 이력은 reviewer가 직원 이름과 정확히 일치하는 결과만 포함하며 리뷰만 있는 실행도 보존한다. 리뷰가 없거나 본문이 없으면 미보고 안내를 표시한다. 완료 task나 task.note에서 판정과 리뷰 본문을 추정하지 않는다.

### 사무실 탐색과 배정 확인

상태: 로컬 구현·전체 자동 검사·실제 브라우저 확인 완료. 결과는 [변경 021](../changes/021-office-mcp-discovery.md)과 [스킬 협업 023](../changes/023-office-mcp-client-coordination.md)에서 연결한다.

- `get_office_rules({})`의 응답은 `{departments,owners,plan_lane_precedence}`다. 앞의 두 배열은 공용 레지스트리 원본이며 plan_lane_precedence는 우선순위를 설명하는 문자열이다. 이 도구는 부서·owner 규칙과 `lane:"plan"`을 owner 규칙보다 우선하는 회의실 배정 규칙을 반환한다. exact·prefix 규칙과 순서는 기존 레지스트리를 유지하고 `shared/roles.json`을 서버·웹의 단일 원본으로 사용한다.
- `get_active_runs({project_path})`는 필수 절대 경로를 `isAbsolute`로 검사하고 `resolve`로 정규화해 report와 같은 프로젝트 키를 사용한다. 파일 존재나 symlink의 실제 경로를 확인하는 조건은 추가하지 않는다. 응답은 `{runs:[{run_id,title,stage,last_report_at}]}`로 종료되지 않은 run만 포함하며 stage 미보고 시 null이다. 정렬은 last_report_at 내림차순·동률 run_id 오름차순이다. 미등록 프로젝트는 빈 목록, 상대 경로와 알 수 없는 입력 키는 오류다. 숨긴 프로젝트도 조회할 수 있다. 조회는 새 프로젝트나 run을 만들지 않고 보고 시각·문서 baseline·형제 실행을 바꾸지 않는다.
- 두 도구는 MCP `readOnlyHint`와 strict 입력 스키마를 제공한다. 신규 생성·재개 판단 전 규칙과 활성 실행을 확인하며, 목록만 보고 자동 재개하거나 다른 실행을 종료하지 않는다.
- `report`는 병합 후 요청의 task ID별 `placements`, `get_run`은 모든 task의 `placements`를 반환한다. 항목은 `{task_id,owner,department,matched_by}`이고 `matched_by`는 `lane|owner|fallback|unassigned`다. `include_state:false`는 state만 생략하며 placements를 유지한다.
- owner 누락·빈 문자열은 `owner:null`, `department:null`, `unassigned`로 표시한다. nonempty unknown owner는 식별자를 유지하고 `임시 자리`·`fallback`으로 표시한다. 서버가 owner를 새 이름으로 바꾸지 않는다. 클라이언트는 fallback을 확인해 실제 담당자와 규칙을 점검한다.
- 배정은 병합된 전체 task의 owner별 직원 배정을 사용한다. 같은 owner의 진행중 task가 여럿이면 기존과 같이 입력 순서의 마지막 진행중 task가 현재 업무다. 진행중 task가 없고 최근 완료 task가 있으면 그 lane으로 부서를 정한다. 따라서 과거 task 개별 lane과 배정 부서는 다를 수 있다. 웹도 같은 공용 배정을 사용한다.
- placements는 데이터 기반 부서 배정이다. 캐릭터 실제 렌더링·좌표·시각 검수 통과를 뜻하지 않는다.
- 신규 run 생성 report 응답에는 선택 필드 `active_runs`가 있다. `get_active_runs.runs`와 같은 요약·정렬이며 현재 생성한 run도 진행 중이면 포함한다. 첫 보고부터 종료됐다면 자신은 제외하고 같은 프로젝트의 다른 진행 run은 유지한다. 기존 run 보고에는 이 필드를 생략한다. 조회 전후에 새 실행이 생길 수 있음을 알려주는 보완이며 최초 쓰기 전 탐색을 대체하지 않는다.
- `get_run.last_report_at`은 저장된 마지막 보고 시각이다. 조회로 갱신하지 않으며 실제 agent 생존 여부를 뜻하지 않는다. UI는 선택 실행 이름·ID와 진행 실행 수를 표시하고 다른 실행의 보고로 선택을 변경하지 않는다. 동일 제목도 ID로 구별한다.
- 파티원 업무 창에는 선택한 실행 ID·마지막 보고와 unknown owner의 임시 배정 이유를 표시한다. plan 우선 배정에는 fallback 안내를 표시하지 않는다. 상태가 마지막 보고 기준임을 설명한다.

완료 기준은 도구 목록·엄격한 입력·읽기 전용 동작, exact/prefix/plan/unknown/빈 owner, 다중 task·metadata 없는 actor의 서버·웹 일치, include_state false와 get_run 전체 projection, 경로 격리·정렬·종료 제외와 독립 실행 보존이다.

### 작업별 Phase TODO

상태: 구현·자동 검사·실제 브라우저 검증 완료. 결과는 [변경 009](../changes/009-task-todos.md)에 기록한다.

task에 선택 필드 `todos`를 추가한다. 각 항목은 비어 있지 않은 문자열 `id`와 선택 필드 `text`, `phase`, `done`, `detail`만 받으며 알 수 없는 키는 거부한다. text·phase·detail은 문자열, done은 boolean이다. 같은 task 안에서 todo id로 부분 병합하고 보내지 않은 기존 todo와 필드는 보존한다. 최초 등장 순서를 유지하며 새 todo의 text가 없으면 id를 표시한다. report의 병합된 state와 get_run의 tasks에도 이 목록을 반환한다. 기존 최상위 `todo` 문자열은 유지한다.

파티원 업무 창의 현재 업무는 해당 owner의 계획·대기 작업도 포함하며, 현재 업무와 작업 기록 모두 Phase TODO의 완료 표시·진행률 막대와 기본 접힌 detail을 보여준다. 완료 표시는 보고 상태를 읽는 용도이며 앱에서 원본 상태를 수정하지 않는다. note는 줄바꿈 또는 ` · ` 구분자로 나눠 읽기 쉽게 표시한다. 파티원 카드에는 현재 작업의 TODO 완료 개수/전체 개수(x/y)와 채움 막대를 표시한다. todos가 없는 기존 작업도 계속 읽을 수 있어야 한다.

완료 기준은 TODO 부분 병합·순서·필드 보존·기본 text, 타입·알 수 없는 키 거부, report/get_run 노출, 계획·대기 작업과 현재/기록 TODO·detail·진행 표시, note 분리와 기존 작업 호환을 검증하는 것이다. 외부 progress.py와 기존 golden fixture는 변경하지 않는다.

#### 진행 중 TODO와 TODO 갱신 유도

로컬 구현·검증 상태다([변경 019](../changes/019-todo-progress-nudge.md)). TODO는 실제 진행 순서로 정의한다는 전제로, 업무기록은 상태가 `진행중`인 작업의 첫 미완료 TODO에 "진행 중" 표시(굵은 글씨·배지·체크 아이콘 이름 `진행 중`)를 한다. 다른 작업과 대기·완료 작업에는 표시하지 않는다. 새 TODO 필드는 추가하지 않는다.

report 응답 `open_todos`는 이번 patch.tasks에 포함된 작업 중 미완료 TODO가 남은 것의 `{task_id, open, next:{id,text}}`이며 `include_state:false`에서도 제공한다. 진행중 작업의 status·owner·note가 바뀌는 report에서 그 작업의 TODO 변경(체크·추가·문구 수정 모두 포함)이 15분(`TODO_STALE_MS`) 이상 없으면 체크인 질문을 `15분째 TODO 체크 없음:`으로 시작해 만든다. 기준 시각은 처음 관찰, 담당자 변경, run 재개, 작업이 다시 `진행중`이 되는 report에서 새로 시작한다(비활성 동안의 TODO 변경은 추적하지 않음). pending·쿨다운·종료 규칙은 기존 체크인과 같아서, 답한 뒤에도 TODO를 체크하지 않으면 30분 쿨다운 후 다시 물을 수 있다. 서버는 TODO가 done이 된 시각과 작업 완료와 같은 report에서 체크됐는지를 run.state 밖(DB)에 기록해 `get_retros.signals`의 `todos_ticked`, `todos_ticked_at_close`로 보여 준다. 체크 해제 시 기록을 지운다. run.state와 progress.py golden은 바꾸지 않는다.

#### 미완료 TODO의 성공 종료 방지

상태: 로컬 구현·backend 대상 검사 완료. 전체 검사·독립 리뷰는 진행 중이다. [변경 010](../changes/010-agent-check-ins.md)의 추가 범위이며 위 변경 009의 완료 기록과 구분한다.

병합 후 `task.todos`에서 `done !== true`인 항목은 모두 미완료다. done 생략도 미완료이며 TODO가 없는 작업에는 추가 조건이 없다. task의 최종 status가 `완료`이면 자기 TODO가 하나라도 미완료인 report를 거부한다. 이미 완료된 task에 새 unchecked TODO를 추가하거나 완료 TODO를 해제하는 보고도 같은 검증을 받는다. 실제 일을 마치고 같은 patch에서 TODO를 `done:true`로 병합한 뒤 task 완료를 보고할 수 있다.

명시적인 `stage: "완료"`와 finish 작업 종료가 자동으로 만든 최종 stage `완료`는 모든 task의 TODO를 검사한다. status가 `중단`인 task도 미완료 TODO를 성공한 run 안에 숨길 수 없다. 기존 열린 task가 있으면 완료를 거부하는 규칙도 유지한다. finish의 자동 stage 전환은 기존 규칙을 따르되 이 TODO 성공 검증을 추가한다.

run stage `중단`은 미완료 일을 남긴 명시적인 비성공 종료로 허용한다. 서버가 TODO를 자동 체크하거나 성공을 주장하지 않는다. 다만 stage가 중단이어도 task 자체를 `완료`로 보고하면 그 task의 자기 TODO 완료 조건은 적용한다. 새 TODO 필드·취소 endpoint·최상위 자유문자열 `todo` 해석은 추가하지 않는다.

검증 기준은 done false·생략인 자기 TODO의 task 완료 거부, 완료 task의 미완료 항목 추가/해제 거부, 같은 patch의 실제 TODO 완료+task 완료 허용, 명시/자동 run 완료에서 중단 task를 포함한 미완료 TODO 거부, 미완료 없는 기존 작업 호환, run 중단 허용과 자동 체크 없음이다. 거부된 report는 진행 상태·체크인 응답·ask 종료를 포함한 저장을 남기지 않아야 한다. 오류는 `task <task_id>: unfinished TODOs: <todo_ids>` 또는 `run stage 완료 has unfinished TODOs: <task_id>: <todo_ids>; resolve them or interrupt the run`이며 여러 task 목록은 세미콜론으로 연결한다.

## 화면·상태

### 퀘스트 보드

`#/`는 `어떤 퀘스트를 볼까요?` 제목 아래에 pending 결재를 `⚠ 결재가 필요해요` 배너로 먼저 보여준다. 숨긴 프로젝트의 질문도 포함하며 배너를 누르면 결재 창이 열린다. 그 아래 보이는 프로젝트를 `진행 중인 퀘스트`(상태 ask·away·on)와 `쉬는 퀘스트`(off) 묶음으로 나눈다. 묶음 안 순서는 프로젝트 경로 순([floors.ts](../../web/src/floors.ts)의 `orderProjectFloors`)이며 보고 도착 순서만으로 카드를 재배치하지 않는다.

상태는 활성 run 없음 → `쉬는 중`, 활성 run의 pending 결재 있음 → `결재 기다림`, 활성 run 중 마지막 report가 30분 넘은 것이 있음 → `자리 비움`, 나머지 → `진행 중` 순으로 결정한다(`floorStatus`). 카드는 상태 알약, pending 결재 수, 프로젝트 이름, 최근 run 제목, 6챕터 미니 진행, 최대 5명의 파티 초상화와 `+N`을 보여준다. run이 없는 카드는 누를 수 없다. 프로젝트가 없으면 첫 보고 대기 안내를, 모두 숨겼으면 숨긴 프로젝트 안내와 관리 버튼을 보여준다.

### 퀘스트 화면

`#/run/<run_id>`는 `← 퀘스트 보드`, 프로젝트 이름, run 제목(h1), 프로젝트 경로를 보여준다. 같은 프로젝트의 활성 run이 둘 이상이면 실행 선택기를 둔다. 프로젝트의 pending 결재는 `결재가 필요해요` 배너로 열고, 기획서 변경 공지가 있으면 그 아래 표시한다.

챕터 지도([QuestMap.tsx](../../web/src/QuestMap.tsx))는 계획·구현·리뷰·수정·마무리·완료 여섯 챕터다. stage 문자열의 앞 단어로 현재 챕터를 정하고 뒤의 상세는 캡션에 덧붙인다. 지난 챕터는 완료, 현재 챕터는 `지금 여기`로 표시한다. `완료`면 모든 챕터를 완료로, `중단`이면 `퀘스트가 중단됐어요`로 표시한다. 퀘스트 일지는 summary, `내가 할 일`(todo), `막힌 곳`(blockers), 마지막 보고 시각, 실행 ID를 텍스트로 보여주며 값이 없으면 `없음` 또는 안내 문구를 쓴다.

파티([Party.tsx](../../web/src/Party.tsx))는 `buildOffice`로 계산한 파티원을 카드로 보여주며 작업 중인 파티원을 먼저 둔다. 카드에는 초상화, 이름(리더는 `부장 · leader`), 부서에서 정한 직업(예: 부장석→리더, 백엔드팀→백엔드 빌더, 감사팀→리뷰어, QA팀→테스터, 임시 자리→모험가)과 선택적인 직급, 상태 문구, 현재 작업 또는 최근 완료 작업, TODO 막대, reviewer 이름이 일치하는 최신 리뷰 도장(`승인`·`반려`·`검토 중`과 라운드), 모델·effort 텍스트를 둔다. 누락 값은 `미보고`이며 추측하거나 직급으로 대체하지 않는다. owner 식별자는 보존한다. 옆 패널에는 리뷰 결과·기획서·업무 일지를 둔다.

완료·중단 실행은 업무 일지에 남고 마지막 작업·리뷰·결정을 연다. 이는 마지막 스냅샷이며 전체 이벤트 재생이 아니다.

### 파티원 업무 창

파티원 카드를 누르면 화면 가운데 이름 있는 모달이 열린다. 헤더는 초상화·이름·직업·상태와 `닫기` 버튼이며 본문은 [EmployeeReport](../../web/src/EmployeeReport.tsx)의 `현재 업무`·`업무 기록` 탭이다. 탭은 좌우 방향키·Home·End와 R·J(한글 자판의 같은 물리 키 포함)로 전환하며 입력 요소·수정 키·조합·반복 입력은 무시한다. 업무 기록은 같은 프로젝트 run에서 owner가 정확히 일치하는 작업·리뷰를 모아 최신 보고·종료 시각 순으로 보여주는 스냅샷이며 터미널 로그나 추측한 이력이 아니다.

열면 닫기 버튼에 포커스를 두고 Tab·Shift+Tab은 창 안에서 순환한다. Esc·닫기·배경 클릭으로 닫으며 닫으면 누른 카드로 포커스를 돌려준다. 최신 보고에서 파티원이 사라지면 `최신 보고에서 이 파티원이 사라졌어요.`를 표시하고 닫기는 유지한다.

### 파티 구경하기(3D)

파티 머리의 `파티 구경하기 · 3D` 버튼은 전체 화면 3D 사무실을 연다. 부서마다 색 바닥 구역을 두고 파티원마다 책상 하나와 로봇 NPC 하나를 놓는다. 드래그로 돌리고 스크롤로 확대하며, 아무도 고르지 않은 동안 카메라가 천천히 돈다. NPC 머리 위에는 이름·상태 라벨이, 구역 앞에는 부서 이름이 DOM 텍스트로 뜬다.

NPC 동작은 보고된 사실만 따른다([office3d.ts](../../web/src/office3d.ts)의 `npcBehavior`). 작업 중이면 책상 화면이 켜지고, 대기면 책상 옆을 서성이며, 자리 비움·업무 종료면 앉아 있고 몸 색이 바랜다. 최근 리뷰가 승인이면 끄덕이고 반려면 고개를 젓는다. 완료 작업만 있으면 엄지를 들고, 결재 대기 중이면 리더가 손을 흔든다. 보고에 없는 일을 하는 것처럼 꾸미지 않는다. `prefers-reduced-motion`에서는 모든 NPC가 제자리에 서 있고 카메라 회전과 이동 애니메이션도 끈다.

대표는 노란 로봇 `대표 · 나`로 구역 앞에서 시작한다. WASD·방향키(물리 키 기준이라 한글 자판에서도 동작)로 카메라 방향을 기준으로 걷고, 책상은 통과하지 못하며, 처음 움직이면 카메라가 따라붙는다. 파티원 가까이(약 2칸) 가면 아래에 `<이름> 옆이에요 · Enter 업무 보기 · J 펀치 · K 발차기`가 뜬다. Enter는 그 파티원의 업무 창을 열고, 닫으면 다시 걸을 수 있도록 3D 무대로 포커스를 돌려준다. J·K를 누르면 대표가 펀치·발차기를 하고, 맞은 파티원은 대표 쪽을 보며 밀려난다(펀치는 고개를 젓고 발차기는 넘어진다). 머리 위 말풍선으로 보고된 사실만 대답한다([office3d.ts](../../web/src/office3d.ts)의 `npcReply`): 진행 중이면 작업 제목과 TODO 진행, 대기면 상태 라벨과 마지막 완료 작업, 자리 비움이면 지금 상태를 모른다는 말, 업무 종료면 퀘스트가 끝났다는 말이다. 최근 리뷰 결과와 결재 대기 중인 리더의 말도 붙는다. 같은 대답은 스크린리더용 live 영역에도 읽힌다. 게임 키는 3D 무대에 포커스가 있을 때만 동작하고 업무 창이 열려 있으면 멈춘다. 휴대폰처럼 키보드가 없으면 걷기·때리기는 없고 NPC·목록을 눌러 보는 방식만 쓴다. 구현은 [변경 030](../changes/030-watch-player.md)에 기록한다.

NPC·라벨·오른쪽 아래 `파티원 목록`의 버튼을 누르면 카메라가 그 파티원에게 날아가고 기존 파티원 업무 창이 열린다. 업무 창을 닫으면 누른 목록 버튼으로, 3D 보기를 닫으면 `파티 구경하기` 버튼으로 포커스가 돌아간다. 3D 보기는 Esc·`닫기`로 닫으며 업무 창이 열려 있으면 Esc는 업무 창만 닫는다. 캔버스는 스크린리더에서 숨기고 같은 정보를 파티원 목록 버튼으로 제공한다. WebGL을 못 쓰면 안내 문구와 목록만 보인다. three.js는 버튼을 누를 때만 따로 불러오므로 기본 화면 번들 크기는 그대로다. 구현·검증 결과는 [변경 029](../changes/029-quest-watch-3d.md)에 기록한다.

### 최근 완료 작업과 종료 직원

상태: 로컬 구현과 전체 자동 검사 완료. 독립 리뷰·실제 브라우저 검증 결과는 [변경 021](../changes/021-office-mcp-discovery.md)에서 연결한다. 직원의 현재 `task`는 진행중 작업에만 사용하고 `lastCompletedTask`를 별도로 둔다. 완료 작업 중 유효한 finished가 있는 항목을 우선해 최근 시각 순으로 선택하며, 같은 시각 또는 둘 다 시각이 없거나 잘못되었으면 task ID 오름차순으로 결정한다. 제목이 없거나 비어 있으면 task ID를 사용한다.

현재 작업이 있으면 현재 작업을 우선 표시한다. 현재 작업이 없는 파티원은 카드에 `완료 · <최근 완료 제목>`을 짧게 표시하고 전체 내용은 업무 창의 `업무 기록` 탭에서 읽는다. 대기·종료 상태를 작업 중으로 바꾸지 않는다. 종료된 run의 파티원도 카드와 업무 창에서 마우스·키보드로 확인할 수 있다. 모델·effort는 기존 관찰값·fallback 규칙을 유지하고 완료 상태를 이유로 지어내지 않는다.

파티원 카드와 업무 창의 상태는 완료 기록과 대기 작업을 구분한다. 현재 작업이 없고 대기 작업만 있으면 `시작 대기`, 완료 기록과 대기 작업이 함께 있으면 `다음 작업 대기`, 완료 기록만 있으면 `완료 후 대기`다. 둘 다 없으면 중단 작업이 있는 경우 `작업 중단`, 그 외는 `업무 미보고`로 표시한다. 현재 작업·보고 지연·실행 종료에 따른 `작업 중`·`자리 비움`·`업무 종료`가 우선한다. 로컬 구현·검증 결과는 [변경 024](../changes/024-office-idle-status.md)에 기록한다.

완료 기준은 현재 업무 우선, 완료 시각·ID의 결정적 선택, 누락 시각·제목 처리, 대기·종료 상태 유지와 업무 창 접근이며 긴 이름·제목이 카드를 넘치지 않아야 한다.

## 완료·검증 기준

report 후 상태 API와 퀘스트 화면이 동일한 결과를 보여야 한다. 병합·시간·종료·의존성 검증, 다중 프로젝트와 run 선택, 모델·effort 누락/표시, 퀘스트 보드 정렬·묶음·상태, 챕터 판정, 파티원 정렬·업무 창 키보드·포커스, 업무 일지를 검증한다. 근거는 [progress 테스트](../../server/progress.test.ts), [app 테스트](../../server/app.test.ts), [Lobby 테스트](../../web/src/Lobby.test.tsx), [QuestMap 테스트](../../web/src/QuestMap.test.tsx), [Party 테스트](../../web/src/Party.test.tsx), [App 테스트](../../web/src/App.test.tsx)와 원본 golden 비교다.

## 프로젝트 숨김·복원

상태: 구현·자동 검증 완료. 숨김 계약의 원래 범위와 결과는 [변경 기록 007](../changes/007-floor-visibility.md)에, 현재 퀘스트 보드 표시는 [변경 028](../changes/028-quest-party-ui.md)에 기록한다.

프로젝트 단위로 숨긴다. 카드의 `⋯` 메뉴에서 `이 프로젝트 숨기기`로 퀘스트 보드에서 제외하고, `숨긴 프로젝트 N개` 관리 목록의 `다시 표시`로 복원한다. 모든 프로젝트가 숨겨져도 관리 진입점을 제공한다. 표시할 프로젝트만 경로 순으로 정렬하며 표시 프로젝트 집합이 같은 보고 갱신은 순서를 바꾸지 않는다.

숨김 상태는 서버에 저장하며 새로고침·서버 재시작 후 유지한다. 프로젝트·run·질문/답변·기획서 연결과 실제 프로젝트 파일은 보존한다. 숨긴 프로젝트에서 종료되지 않은 작업의 report가 성공하면 기존 run·새 run 모두 자동으로 다시 표시한다. 종료된 기록 갱신과 실패한 report는 숨김을 유지한다. 상태 snapshot에는 숨긴 프로젝트와 기록을 포함한다. 숨김은 접근 제어가 아니며 기존 직접 run 링크와 퀘스트 화면의 결재 접근은 유지한다.

숨긴 프로젝트의 pending 질문은 퀘스트 보드의 결재 배너에서도 열고 답할 수 있어야 한다. 모든 프로젝트를 숨긴 상태에서도 이 경로를 유지한다. 표시 상태 저장에 실패하면 기존 표시 상태와 `다시 시도` 경로를 유지하고 오류를 안내한다.

API는 `PATCH /api/projects/visibility`에 `{project_path: string, hidden: boolean}`을 보낸다. project_path는 비어 있지 않은 문자열이고 hidden은 boolean이어야 한다. 성공은 `200 {ok:true}`, 입력 오류는 400, 미등록 프로젝트는 404이며 이 요청으로 프로젝트를 등록하지 않는다. 변경 후 기존 SSE changed 알림으로 상태를 갱신한다. `ProjectView.hidden`은 기존 fixture 호환을 위해 선택 필드이지만 서버는 boolean을 반환하며 누락 값은 표시 상태로 취급한다.

완료 기준은 숨김·복원, 모두 숨김 복구, 순서 안정성, 표시 저장 실패·재시도, 숨긴 프로젝트 질문 응답, 직접 링크 유지다. 기존 DB 마이그레이션·재개방과 진행 중 report 자동 복원·종료 report 숨김 유지·실패 시 원자성·기록 보존을 자동 검증한다. 영구 삭제·자동 숨김·일괄 숨김은 범위에서 제외한다.

## 제거된 화면 기능

빌딩 로비 단면도(층·층 번호·엘리베이터 통로), 걸어 다니는 픽셀 사무실(`대표 · 나` 아바타, 방향키·WASD 이동, 방·문·복도, 미니맵, 엘리베이터 층 선택, `전체 보기`, 서류 전달·도장 장면 애니메이션)은 [변경 028](../changes/028-quest-party-ui.md)에서 제거했으며 현재 요구사항이 아니다. 당시 구현·검증 결과는 변경 002~006, 010, 013의 기록으로 보존한다.
