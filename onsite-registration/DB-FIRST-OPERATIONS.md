# DB 기준 행사 운영

- Google Form 마감은 담당자가 직접 수행한다. 이 코드가 폼을 닫지 않는다.
- 명단 자동 확정 예약은 사용하지 않는다. 담당자가 폼을 직접 마감한 후 DB 최신화를 요청하면 수동 반영한다.
- 최종 반영 뒤 Firestore가 운영 원본이다. 일반 명단 새로고침·초기화는 잠긴다.
- 운영 현장등록은 전화번호 HMAC 색인, 참가자, 조회색인, 요청저널을 Firestore 원자적 commit으로 저장한다. 응답 전 Sheets를 열지 않는다.
- 설문·체크인·기념품 변경은 DB 상태와 sheetSyncPending에 즉시 반영된다.
- lrSyncPending_는 10분마다 변경된 운영 기록만 처리한다. 실패 기록에는 오류·재시도 횟수를 남긴다. 다음 주기에 재시도한다.
- 시트의 사전등록 A–K는 변경하지 않는다. 참가자 ID별 db_sheet_links와 행 지문으로 결과 L–Y를 찾는다. 행 지문 변경·중복은 자동 덮어쓰기 대신 실패로 남긴다.
- 현장등록 행은 AA열의 불변 요청 ID로 추가·재조회한다. append 성공 후 응답 유실에도 같은 행을 다시 추가하지 않는다. 전화번호는 문자열로 보존한다.
- 백그라운드 기록 후 DB updateTime이 달라졌으면 성공 처리하지 않고 다음 주기에 최신 DB 상태를 다시 반영한다.

## 관리자 실행 함수

Apps Script 편집기에서 마스터 계정으로 실행한다.

1. runDbFirstStatus: 현재 기능·트리거·최근 동기화 결과 확인
2. runDbFirstEnable: 기존 DB와 원본을 대조해 전화번호 색인과 ID별 행 연결을 준비하고 10분 트리거 설치
3. runDbCancelFinalizeSchedule: 자동 확정 트리거 취소. 자동 예약 함수는 비활성화되어 있다.
4. runDbFinalizeRoster: 마감 뒤 수동 최종명단 확정 및 동결. 담당자의 명시적 요청 후 사용한다. 중복 실행은 이미 확정한 상태를 반환한다.
5. runDbReconcile: DB와 원본의 등록·현장등록·체크인·설문·기념품 건수 및 행별 상태 대조
6. runDbFinalSync: 종료 후 남은 변경 기록 반영 및 대조. completed=true일 때 완료다. deferred/failed/busy가 있으면 해당 원인을 확인하고 다시 실행한다. 행사 종료 시각은 예약하지 않는다.

최종명단 수정이 꼭 필요한 경우 runDbExplicitRosterRefresh에 confirmation=UPDATE_FROZEN_ROSTER_PRESERVE_EVENT_STATE를 전달한다. 이 작업도 기존 현장등록과 처리 상태를 보존한다.

## 백업

시트 동기화는 DB 백업이 아니다. 명단 확정 직전에는 Firestore 명단·조회색인의 비공개 Drive 복구 백업을 만든다. Firestore 자동 백업 일정의 확인 결과 및 실제 활성화 결과는 verification/db-first-*.json에 별도로 기록한다. 자동 백업 설정은 이 변경에서 임의로 바꾸지 않는다.

## 검증

node onsite-registration/server/verify-db-first.cjs

가상 DB/시트로 응답 유실 후 재시도, 원자적 등록, 중복 전화번호, 조회 충돌, 시트 append 재시도, 외부 행 변경 보호, 최종명단 잠금을 검증한다.

- 원본 A열 `no` 값은 참가자 식별에 사용하지 않는다. 참가자 조회와 기존 ID 연결은 이름과 전화번호 끝 4자리를 기준으로 하며, 중복되면 자동 식별하지 않는다.
- 현장등록은 스타트업·학계·일반 중 선택하며 원본 맨 아래에 `no`를 비운 새 행으로 반영한다. 기존 사전등록 행의 A~K는 수정하지 않는다.
- 신청 폼은 담당자가 직접 마감한다. 사용자 요청 시 현재 원본을 다시 대조해 반영하며, 10분 주기는 운영 결과 동기화다.
