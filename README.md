# 행사 체크인 · QR 발급 도구

서울 AI 허브 AX 성과공유회에서 개발한 웹 도구를 다른 행사에서도 참고하고 설치할 수 있도록 공개한 소스입니다. 참석자 QR 발급, 현장 체크인과 서명, 안내 데스크, 만족도 조사, 기념품 수령, 운영자 관리 기능을 포함합니다.

**설치하려면 본인의 Google 계정과 Firebase 프로젝트가 필요합니다.** 웹페이지는 앱스토어 설치 없이 휴대폰·태블릿·노트북 브라우저에서 사용합니다. 현재는 행사별 설정을 직접 수정하는 소스 배포 방식이며, 다운로드 한 번으로 모든 서비스가 연결되는 자동 설치 프로그램은 아닙니다. 비개발자는 Firebase·Apps Script 설정 부분을 개발 담당자와 함께 진행하는 것을 권합니다.

## 온라인 데모

직접 구현했던 화면을 아래 주소에서 볼 수 있습니다. **별도의 초기화된 샌드박스가 아니라 기존 행사 환경**이므로 자유롭게 가짜 신청·서명·설문을 저장하는 테스트 사이트로 안내하지 않습니다.

| 화면 | 주소 | 접근 방법 |
| --- | --- | --- |
| 참가자 QR 발급 화면 | [온라인 데모 열기](https://script.google.com/macros/s/AKfycbwAixKwQKfF_e-X8GIEQ_m8LFYaWfS9tyqBWIVc_WH87fqMMjLvk_OoGz8Vjk9r4YztiA/exec?page=public-qr) | 첫 화면 확인 가능. QR 발급에는 등록된 정보와 운영 기간 조건이 필요합니다. |
| 스태프 체크인·안내 데스크 | [스태프 화면 열기](https://seoulaihub-ax2026-checkin.web.app/) | 로그인 화면 확인 가능. 기능 사용은 운영자가 허용한 계정만 가능합니다. |

공유된 데모 로그인 계정·비밀번호는 없습니다. 자신의 행사에서 전체 과정을 시험하려면 아래 절차로 별도 환경을 만드세요. 데모 주소는 종료·변경될 수 있습니다. 위 주소는 2026-12-08에 페이지 응답만 확인했으며, 실제 참가자 정보 조회나 기록 저장은 수행하지 않았습니다.

## 1. 무엇을 준비해야 하나요?

| 준비물 | 쓰는 곳 | 준비 방법 |
| --- | --- | --- |
| Google 계정 1개 | Firebase·Apps Script·시트·Drive 관리 | 행사 관리자 계정 사용. 회사 계정이면 외부 웹앱 공개 허용 여부 확인 |
| Firebase Spark 프로젝트 | 로그인·실시간 기록·스태프 웹사이트 | [Firebase 콘솔](https://console.firebase.google.com/)에서 직접 생성 |
| Google 스프레드시트 | 참석자 명단과 최종 결과 | 실제 명단 대신 가짜 명단으로 먼저 준비 |
| Google Drive 폴더 | 서명 이미지 보관 | 관리자만 접근 가능한 전용 폴더 생성 |
| Google Apps Script 프로젝트 | 공개 QR 조회·설문·시트/Drive 연결 | [Apps Script](https://script.google.com/)에서 새 프로젝트 생성 |
| Node.js LTS | 배포 명령 실행 | [Node.js](https://nodejs.org/) 설치. 설치 후 터미널 다시 열기 |
| Git 또는 저장소 ZIP | 소스 받기 | Git을 쓰거나 GitHub의 Code → Download ZIP |
| 카메라 기기 | QR 스캔 | 태블릿/스마트폰과 HTTPS 접속 필요 |
| 노트북 또는 스태프 휴대폰 | 명단 확인과 지급 확인 | Chrome·Safari 등 최신 브라우저 권장 |

개발 도구를 설치하는 PC와 행사장에서 쓰는 태블릿은 달라도 됩니다. 참가자에게는 Google 로그인이나 Firebase 계정이 필요하지 않습니다. 스태프 로그인 권한은 관리자가 따로 등록합니다.

### 비용 조건

Firebase는 **Spark 무료 요금제**를 사용하고 결제 계정 연결이나 Blaze 전환을 진행하지 마세요. 기본 경로는 Hosting + Firestore + Google 로그인 + Apps Script + Drive입니다. 이 저장소에 `functions/` 소스가 있어도 기본 설치에 배포하지 않습니다. Firebase Storage도 기본 설치에서 사용하지 않습니다.

Firestore·Hosting·Apps Script·Drive에는 사용량/실행/저장공간 제한이 있습니다. 무료 한도 도달 시 요청 실패·서비스 제한·동기화 지연이 발생할 수 있으므로 실제 운영 전에 사용량을 확인하세요. 무료 조건은 변경될 수 있으므로 [Firebase 요금제](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [Firestore 한도](https://firebase.google.com/docs/firestore/quotas), [Apps Script 한도](https://developers.google.com/apps-script/guides/services/quotas)를 확인하세요. 문자 발송은 이 소스에 포함되지 않으며 사용하는 문자 서비스의 비용이 별도로 발생할 수 있습니다.

## 2. 소스 받기

Git을 설치했다면 터미널에서 실행합니다. Windows는 PowerShell을 사용해도 됩니다.

```powershell
git clone https://github.com/imjeongah-git/seoulaihub-ax2026-checkin.git
cd seoulaihub-ax2026-checkin
```

Git을 사용하지 않는다면 GitHub의 **Code → Download ZIP**으로 받은 뒤 압축을 풀고, 압축을 푼 폴더에서 터미널을 여세요. 이후 명령은 `firebase.json`이 있는 최상위 폴더에서 실행합니다.

| 폴더 | 내용 |
| --- | --- |
| `public/` | 스태프 체크인·서명·데스크·퇴장·운영자·명부 관리 |
| `public-qr/public/` | 참가자 QR 카드와 설문 화면 소스 |
| `public-qr/apps-script/` | 공개 QR·설문·원본 명단 연결 서버 |
| `onsite-registration/` | 현장등록 및 통합 QR 화면·서버 |
| `apps-script/existing-project/` | 기본 시험 명단·서명 동기화 Apps Script |
| `apps-script/free-admin/` | 선택 기능: 관리자 보완 기록·추적 |
| `functions/` | 별도 백엔드 소스. 기본 무료 설치 대상 아님 |
| `verification/` 및 `public-qr/tests/` | 개발 중 사용한 검증·배포 스크립트 |

`verification/`나 `work/`의 스크립트를 한꺼번에 실행하지 마세요. 일부는 명단 초기화·기록 삭제·배포를 수행하며 원래 개발자의 로컬 경로를 전제로 합니다. 하위 README는 당시 개발 기록이므로 새 설치에는 이 문서부터 따르세요.

## 3. 자기 행사에 맞게 바꿀 설정

공개본에서 기존 운영 연결값은 `YOUR_...` 예시값으로, 관리자 주소는 `master@example.org`로 바꿨습니다. **예시 주소로 실제 로그인할 수는 없습니다.** 라이브 데모 주소는 이 문서의 데모 항목에만 안내합니다.

| 바꿀 항목 | 어디에서 확인하나요? |
| --- | --- |
| `YOUR_FIREBASE_PROJECT_ID` | Firebase 프로젝트 설정 → 프로젝트 ID. 브라우저 코드·Apps Script·배포 도구의 값이 같아야 함 |
| Firebase 웹 설정 | `public/config.js`와 `public/config.example.js` 참고. 실제 값은 Firebase 프로젝트 설정 → 내 앱 → 웹 앱 |
| `master@example.org` | 관리자 자신의 Google 이메일로 변경. `public/operators.js`, `firestore.rules`, Apps Script와 관련 도구를 모두 검색 |
| `YOUR_SCRIPT_ID`, `YOUR_DEPLOYMENT_ID` | 본인 Apps Script 프로젝트 ID 및 웹앱 배포 주소 |
| 시트 ID·탭 이름·숫자 sheetId | 본인 명단 시트. `LiveRoster.gs` 등에는 탭의 숫자 ID 검사도 있으므로 함께 수정 |
| Drive 폴더 ID | 본인 서명 저장 폴더. Apps Script 속성에서 지정하는 항목도 확인 |
| 행사 날짜·마감·설문 공개 기간 | `PublicQr.gs`, `Stage2QrIntegration.gs`, `Survey.gs`, `DatabaseFirst.gs` 등 날짜 상수와 기간 검사 |
| 명단 열 순서·분류·설문·동의 문구 | 원본 행사에 맞춰져 있음. 본인 행사 운영 기준에 맞게 수정 |
| 로고·카드 그림·기관명 | 원본 행사 디자인이 포함됨. 다른 기관 행사라면 사용할 권한과 교체 여부 확인 |
| 허용 도메인·공유 화면 주소 | Firebase Authentication, Hosting CORS, 카드 공유 `postMessage` 검사의 도메인을 함께 맞춤 |

편집기의 폴더 전체 검색에서 `YOUR_`, `master@example.org`, `2026-11-`, `2026-10-`, `300903727` 등을 찾아 누락을 점검하세요. **텍스트 치환만으로 설치가 끝나지는 않습니다.** 예를 들어 시트 ID를 바꾸면 같은 파일의 탭 ID 검사·열 매핑도 맞춰야 합니다. 기존 행사 날짜가 지난 상태에서는 발급·설문이 CLOSED로 표시될 수 있습니다.

## 4. Firebase 만들고 스태프 화면 배포하기

1. Firebase 콘솔에서 **프로젝트 추가**를 눌러 새 프로젝트를 만듭니다. Spark를 유지합니다. Analytics는 이 도구의 필수 기능이 아닙니다.
2. **Authentication → 로그인 방법 → Google**을 사용 설정하고 지원 이메일을 지정합니다.
3. **Firestore Database → 데이터베이스 만들기**에서 기본 데이터베이스를 생성합니다. 일반 행사 운영에는 Standard/Native 경로를 사용하고 공개 테스트 규칙으로 명단을 열지 마세요.
4. **프로젝트 설정 → 내 앱 → 웹 앱 등록**에서 표시되는 `firebaseConfig`를 `public/config.js`에 옮깁니다. 이것은 브라우저용 설정이며 서비스 계정 개인키를 넣는 곳이 아닙니다.
5. `master@example.org`를 자신의 Google 이메일로 바꿉니다. `firestore.rules`와 `public/operators.js`의 관리자 계정이 일치해야 합니다.
6. 터미널에서 Firebase CLI를 설치하고 로그인합니다.

```powershell
npm install -g firebase-tools
firebase login
firebase projects:list
```

7. 아래 `YOUR_FIREBASE_PROJECT_ID`를 **자신의 프로젝트 ID**로 바꿔 실행합니다. 한 줄씩 복사하세요.

```powershell
firebase deploy --only firestore:rules --project YOUR_FIREBASE_PROJECT_ID
firebase deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
```

`firebase init`으로 기존 설정과 규칙을 덮어쓸 필요는 없습니다. 배포 명령의 프로젝트 ID를 매번 명시하면 다른 프로젝트에 잘못 배포하는 일을 줄일 수 있습니다. `.firebaserc.example`은 선택적으로 사용할 프로젝트 별칭 예시입니다.

8. 배포 결과에 나오는 `https://자신의프로젝트ID.web.app`에 접속하고 관리자 계정으로 로그인합니다. 아직 명단을 연결하지 않았다면 빈 목록이 정상입니다.
9. `auth/unauthorized-domain` 오류가 나면 Authentication → Settings → Authorized domains에 실제 접속 도메인이 있는지 확인합니다. 로컬에서 시험할 때만 `localhost`를 따로 추가하세요. [공식 인증 안내](https://firebase.google.com/docs/auth/faq-and-troubleshooting)

## 5. Google 시트·Drive·Apps Script 연결하기

이 단계는 Google 편집기에서 파일을 추가하고 계정 권한을 승인해야 합니다. 회사 계정에서 ‘모든 사용자’ 웹앱 공개가 막히면 조직 관리자에게 정책을 확인해야 합니다.

### 먼저 가짜 명단으로 연결 시험

1. [Apps Script](https://script.google.com/)에서 **새 프로젝트**를 만듭니다.
2. 기본 시험 연결에는 `apps-script/existing-project/Code.js`를 `Code.gs` 파일에 복사합니다. `apps-script/Code.gs`는 별도 초기 버전이므로 둘을 동시에 넣지 마세요. 같은 이름의 함수가 중복됩니다.
3. 프로젝트 설정에서 `appsscript.json` 표시를 켜고 `apps-script/existing-project/appsscript.json`의 권한 목록과 시간대를 확인해 적용합니다.
4. 소스의 `STAGE2_PROJECT_`를 본인 Firebase ID, `STAGE2_ADMIN_`을 자신의 Google 이메일로 수정합니다.
5. Apps Script 실행 계정이 본인 Firebase 프로젝트의 Firestore를 읽고 쓸 수 있어야 합니다. 일반적으로 새 Firebase 프로젝트 소유 계정을 동일하게 사용하면 권한 관리가 간단합니다. Firestore REST 호출에 사용하는 Cloud 프로젝트의 API 활성화와 OAuth 권한을 확인하세요. [Apps Script Cloud 프로젝트 안내](https://developers.google.com/apps-script/guides/cloud-platform-projects)
6. 편집기에서 `setupStage2_`를 선택해 실행하고 필요한 권한을 승인합니다. 이 함수는 **가짜 참석자 3명**, 비공개 시험 결과 시트와 시험 서명 폴더를 생성합니다. 콘솔 로그와 스크립트 속성 `STAGE2_SHEET_ID`, `STAGE2_FOLDER_ID`를 확인합니다.
7. Firebase 스태프 화면의 ‘시험 QR’을 열고 QR을 다른 기기에 표시해 체크인·서명을 시험합니다. 이 기본 시험은 공개 발급 페이지나 전체 설문 기능의 설치를 대신하지 않습니다.
8. `syncPending_`를 수동 실행해 서명과 출석의 시험 시트·Drive 기록을 확인합니다. 자동 시험 동기화가 필요하면 `startStage2Sync_`, 중단은 `stopStage2Sync_`를 사용합니다. 이 초기 시험용 자동 기록은 24시간 제한이 있습니다.

서명을 받았다는 화면 표시만 보고 Drive 저장까지 끝났다고 판단하지 마세요. Firestore 전송 대기와 시트·파일 결과를 함께 확인해야 합니다.

### 참가자 공개 QR·설문·현장등록 확장

- 공개 QR에는 `public-qr/apps-script/`의 `PublicQr.gs`, `Stage2QrIntegration.gs`, `Survey.gs`, `LiveRoster.gs` 및 `PublicQrPage.html`을 연결합니다. HTML 파일은 Apps Script 편집기의 **HTML 파일**로 추가하고 이름을 맞춥니다.
- `public-qr/public/index.html`은 화면 개발 원본입니다. 이 파일을 정적 Hosting에 복사하는 것만으로 `google.script.run` 서버 호출이 작동하지 않습니다. Apps Script HTML Service에서 화면을 제공해야 합니다.
- 공개 QR용 기본 라우트는 `Code.js`의 `doGet(e)`에 있는 `?page=public-qr` 분기입니다. **`doGet`은 한 프로젝트에 하나만 유지**하세요.
- 현장등록을 쓸 때는 `onsite-registration/apps-script/` 서버와 통합 화면을 추가하고, `UnifiedQr.gs` 및 `DatabaseFirst.gs`의 라우트·의존 함수·명단 쓰기 범위를 함께 통합해야 합니다. 파일을 전부 복사하는 자동 절차는 제공하지 않습니다. [현장등록 안내](onsite-registration/README.md), [DB 우선 운영 구조](onsite-registration/DB-FIRST-OPERATIONS.md)를 확인하세요.
- 프로젝트 설정의 **스크립트 속성**에는 기능별 ID·비밀값·활성화 상태를 넣습니다. 예: `PQ_SECRET`, `LR_SIGNATURE_FOLDER_ID`, `PQ_PREVIEW_ENABLED`, `PQ_PRODUCTION_ENABLED`, `LR_ENABLED`, `DB_FIRST_ENABLED`. 필요한 값과 생성 방식은 해당 함수의 `getProperty`/`setProperty`를 확인하세요. 비밀값을 HTML이나 공개 Git에 기록하지 마세요.
- 실제 명단을 연결하기 전에 `LiveRoster.gs`의 시트 ID·숫자 탭 ID·열 보호 범위와 `DatabaseFirst.gs`의 기준일을 반드시 맞춥니다. 원본 행사 전용 가드가 있으므로 일반 시트를 그대로 넣으면 거부됩니다.
- Apps Script 편집기에서 **배포 → 새 배포 → 웹 앱**, 실행 주체는 관리자(나), 공개 페이지를 익명으로 써야 하면 접근 권한은 조직 정책이 허용하는 ‘모든 사용자’를 선택합니다. 발급된 `/exec` 주소를 저장합니다. 개발용 `/dev` 주소를 참가자에게 보내지 마세요.
- 새 `/exec` 주소·Firebase Hosting 주소·카드 공유 화면의 허용 origin을 코드에 연결합니다. 브라우저에 전체 명단이나 전체 전화번호를 내려주는 방식으로 공개 조회를 구현하면 안 됩니다.

기존 문서의 ‘활성화 완료’나 배포 버전 번호는 과거 행사 기록입니다. 본인의 새 프로젝트에도 활성화됐다는 뜻이 아닙니다. 공개 발급·현장등록·설문은 가짜 데이터로 연결을 확인한 뒤 각 운영 플래그를 켜세요. 동의 정책과 기념품 대상 조건도 서버·스캐너·보안 규칙에서 일치하는지 확인해야 합니다.

## 6. 행사 전 확인하기

아래 항목을 **실제 사용할 iPad·스태프 휴대폰·노트북과 행사장 네트워크**에서 확인하세요.

- 가짜 참석자가 공개 페이지에서 조회되고 재조회해도 같은 QR을 받는지
- 등록 QR 스캔 → 이름·소속 확인 → 서명 제출 → 데스크 실시간 표시
- 같은 QR의 동시 체크인·중복 스캔이 중복 출석을 만들지 않는지
- 설문 미완료/완료/기념품 수령완료에 따라 배부 가능 여부가 맞는지
- 퇴장 스캔 후 해당 참석자가 데스크 맨 위에 나타나고 지급 확정이 한 번만 되는지
- 시트 결과·Drive 서명 파일이 실제로 남는지, 통신 실패 후 재시도가 가능한지
- 권한 없는 계정과 로그아웃 상태에서 명단·서명·관리 기능이 차단되는지
- 카메라 전후면 전환, 기기 회전, 중앙 정렬, 유휴 복귀와 로그인 유지

iPad는 카메라 허용 후 Safari의 **홈 화면에 추가**로 실행하고, 필요하면 설정 → 손쉬운 사용 → 사용법 유도로 앱 이탈을 제한합니다. 카메라 사용에는 HTTPS와 사용자 허용이 필요합니다.

## 7. 자주 막히는 부분

| 증상 | 확인할 것 |
| --- | --- |
| 로그인은 됐는데 접근 불가 | 관리자 이메일과 Firestore 규칙이 일치하는지, 스태프 권한이 등록됐는지 |
| 목록이 비어 있음 | 같은 Firebase 프로젝트인지, 시험 데이터 초기화를 했는지 |
| QR 조회가 CLOSED로 나옴 | 날짜·마감과 스크립트 속성의 기능 활성화 상태 |
| 함수가 없다는 오류 | Apps Script 파일 누락, 파일 이름, 중복 `doGet`, 의존 함수 |
| 시트/Firestore 권한 오류 | 실행 계정의 파일 접근권한, Cloud API, OAuth scope 및 재승인 |
| 화면 수정이 반영되지 않음 | Hosting 배포 여부, Apps Script 웹앱의 새 버전 배포 여부 |
| 서명은 완료됐는데 시트에 없음 | 전송 대기·동기화 실행 기록·Drive 폴더 권한 확인 |
| 카메라가 안 열림 | HTTPS, 브라우저 권한, 실제 카메라 장치, 다른 앱의 카메라 사용 여부 |

## 공개 데이터와 이용 범위

참석자 명단·실제 연락처·서명 파일·DB 스냅샷·시트 백업·인증 토큰·서비스 계정 키는 공개 대상에서 제외했습니다. 테스트 코드의 이름·연락처는 가상 시험값입니다. 공유된 로그인용 테스트 계정은 없습니다. Firebase 웹 설정과 운영 연결값은 예시값으로 교체했으며, 데모 항목의 두 URL만 실제 구현 주소입니다.

원본 프로젝트의 기관명·로고·카드 그림·설문 주제 등 행사 디자인/문구는 소스에 포함돼 있습니다. 참석자 기록과는 구분됩니다. 공개 저장소라는 이유만으로 기관 상표·디자인에 대한 자유로운 재사용 권리가 부여되는 것은 아닙니다. 현재 별도 오픈소스 라이선스를 지정하지 않았으므로 배포·상업적 재사용 권한이 필요하면 저장소 소유자와 확인하세요.

행사마다 개인정보 수집 항목·동의 방식·보관/삭제 기준을 별도로 정하세요. 실제 명단과 서명, `.clasprc.json`, `.env`, 서비스 계정 키는 Git에 추가하지 않습니다. 운영 데이터 초기화는 해당 행사 담당자가 대상·백업·영향을 확인한 뒤 진행하세요.

## 테스트 참가자

`test / 0000`, `test1 / 0001`부터 `test20 / 0020`까지 21개의 테스트 참가자로 시험할 수 있습니다. 전용 발급 주소와 사용 순서는 [TEST-ACCOUNTS.md](TEST-ACCOUNTS.md)를 확인하세요.
