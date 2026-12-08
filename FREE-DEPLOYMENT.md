> 이 문서는 기존 행사 개발 당시의 기록입니다. 신규 설치는 저장소 최상위 README를 먼저 따르세요. 날짜·동의 정책·예시 주소·시트 구조를 자신의 행사에 맞게 확인해야 합니다.

# AX2026 무료 배포

Firebase 프로젝트는 Spark 요금제를 유지합니다. Cloud Functions와 새로운 결제 계정 없이 배포하는 경로입니다.

- 공개 클릭 및 경유 페이지 도달 이벤트는 독립 Apps Script 웹 앱으로 받고, 별도 로그 시트에만 기록합니다. 클릭 전송은 신청 이동을 기다리게 하지 않습니다.
- 경유 페이지는 Firebase Hosting 정적 파일입니다. 브라우저에서 로그를 전송하고 신청 폼 주소로 자동 이동합니다. JavaScript를 사용할 수 없을 때에도 폼으로 가는 링크를 표시합니다.
- 참석 보완과 서명은 기존 Firestore에 기록합니다. 신규 컬렉션은 검증된 Google 마스터 로그인으로만 조회·수정합니다. Apps Script는 해당 마스터의 Firebase 토큰을 확인한 뒤 원본 시트와 증빙을 읽습니다.

## 운영 연결

1. 별도 Apps Script에 apps-script/free-admin 소스를 올립니다. 소유 계정으로 실행하고 익명 웹 앱 URL을 발급합니다. 원본 시트와 추적 시트는 서로 다른 ID를 사용합니다.
2. 스크립트 속성 AX_ANALYTICS_SHEET_ID에 YOUR_ANALYTICS_SHEET_ID를 지정합니다. AX_FIREBASE_API_KEY에는 체크인 프로젝트의 공개 웹 앱 API 키를 지정합니다. AX_TRACKING_STARTED_AT은 테스트가 끝나고 수집이 시작되는 ISO 8601 시각을 지정합니다.
3. public/ax-free-config.js의 applyEventEndpoint에 검증된 웹 앱 URL을 설정합니다. 기존 전자서명도 읽으려면 AX_ELECTRONIC_SIGNATURE_FOLDER_ID에 운영 전자서명 전용 폴더의 ID를 지정합니다.
4. 운영 Firestore 규칙 및 Hosting의 최신 버전과 대조한 뒤 새 규칙, 관리자 화면과 정적 경유 경로를 배포합니다. 익명과 일반 운영 계정의 신규 명부 접근이 거부되고, 마스터가 원본 시트를 읽기 전용으로 열 수 있는지 확인합니다.
5. 랜딩페이지에서 임시 /ax-apply/click/ POST 핸들러를 제거하고, 새 공개 추적 모듈을 연결합니다. 요청 위치별 두 집계 및 마감된 폼 도착을 확인한 뒤 Sites에 게시합니다.

기존 참가자 시트에는 쓰지 않습니다. 집계 대상은 버튼 클릭과 경유 페이지 도달 요청입니다. 브라우저 또는 네트워크가 로그 전송을 막거나 일일기록 한도에 도달하면 수치가 일부 빠질 수 있습니다.
