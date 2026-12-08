# 통합 QR 발급 흐름

- 첫 화면만 기존 등록 조회 / 현장등록 입력으로 전환한다.
- `build-unified.cjs`는 `public-qr/public`의 촬영동의, 카드, QR, 공유 및 설문을 공통으로 사용한다. 현장등록 전용 입력 폼만 추가한다.
- `UnifiedQr.gs`는 기존 발급 API와 현장등록 API를 연결한다. 새 등록은 기존 ScriptLock/요청 저널을 사용하며 촬영동의 전에는 원본 행을 추가하지 않는다.
- 운영 조회는 기존 `stage2_qr_index`와 참가자 기록을 사용한다. 현장등록 시 기존 생성 로직이 같은 조회 색인에 참가자를 추가한다. 신규 현장등록 활성화 여부는 기존 QR 재조회에 영향을 주지 않는다.
- 리허설은 같은 화면과 API를 사용하며 접근 키·시험 표식·배치를 검증한다. 이름과 전화 끝 4자리의 원본 일치 행이 둘 이상이면 임의 선택하지 않는다.
- 최초 발급과 재조회는 동일한 참가자 ID와 QR을 사용한다. 재조회 세션도 해당 참가자 ID에 연결한다.
- 실제 운영용 신규 현장등록 활성화 설정은 자동으로 변경하지 않는다.
- 관련 검증: `server/verify-unified.cjs`, `verify-unified-ui.cjs`, `verify-unified-live.cjs`.
- 운영 주소 배포: `release-unified.cjs`. 직전 배포 설정은 `unified-operating-deployments-before.json`에 보관한다.
