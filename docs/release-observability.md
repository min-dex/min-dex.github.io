# 배포 다운로드·시간 기록 계약

## 설치 보존 검사 병렬 실행

Apple Silicon 설치본 빌드와 직전 버전 보존 검사는 macOS 15에서 실행한다.
이전 버전 세 묶음은 macOS 26 표준 arm64 환경에서 같은 설치본을 검증한다.
장비 요청이 한꺼번에 몰리지 않도록 두 플랫폼을 교대로 나열하고 동시 작업은 두 개로 제한한다.
장비 배정 실패로 취소된 작업도 전체 검증을 통과해야 공개할 수 있다.

Desktop Packages의 Plan 시작부터 전체 버전 대조 완료까지 경과 시간을 잰다.
Build mac·win의 최신 버전 시험과 Upgrade 작업 7개의 구버전 시험은 각각
별도 증거다. 병렬 작업 시간을 합산한 값은 배포 대기 시간이 아니다.
작업 배정, 설치본 전송, 버전별 보존 검사, 최종 대조, main 공개 시간을
구분한다. 기존 버전 proof와 coverage.json은 각 작업에서 14일 보관한다.
실패 후에는 해당 실행을 기록하고 새 커밋에서 두 플랫폼 전체를 검증한다.

## ASAR 패키지 바이트 확인

ASAR 3의 `createPackage`는 출력 스트림에 `end()`를 호출한 뒤 반환한다.
macOS 검사에서 마지막 쓰기가 완료되기 전에 추출을 시작해 숨김 자산의 내용이
0으로 읽혔다. 검사 fixture는 스트림 완료를 기다린 뒤 일반 파일과 숨김 파일의
추출 결과를 각각 원본 바이트와 비교한다.

## 격리 설치 시험의 종료

공개된 이전 버전의 seed/restart/upgrade 시험도 같은 소유권 확인 종료 helper를
사용한다. 기존 보존 단언과 proof 기록은 그대로 두고, 이전 버전 창이 닫히며
evaluate 응답이 유실되는 경우에는 native PID 종료와 launcher 정상 종료를
독립 확인한다. 이전 버전 fixture도 실제 사용자 앱을 닫을 권한은 없다.

설치 시험은 종료 전에 token·marker·정확한 userData 경로·main PID와 네트워크
차단 상태를 확인한다. pinned Playwright는 Windows에서 cmd.exe를 launch하므로
같은 PID 또는 Windows에 한해 launcher의 직계 자식 PID만 인정한다. 다른 부모나
POSIX의 임의 자식 관계는 거부한다. 소유권 확인은 창을 닫기 전에 별도 응답으로 받는다.
모두 일치하는 시험 app에만 inspector 콜백이 반환된 다음 `setImmediate`로
`app.exit(0)`을 한 번 요청한다. `app.exit` 자체가 창을 즉시 닫으므로 먼저
`BrowserWindow.destroy()`를 호출하지 않는다. 마지막 창을 먼저 파괴하면 Windows의
`window-all-closed → app.quit()`와 명시적인 `app.exit()`가 겹칠 수 있다.
실제 앱의 종료·송출·편집 보호는 유지한다.

[Electron app.exit 계약](https://www.electronjs.org/docs/latest/api/app#appexitexitcode)에
따른 시험 전용 종료이며, Windows 마지막 창 quit 중복과 inspector 콜백 안 즉시 종료를
합성 회귀로 금지한다. 사전 ownership 확인·실제 native PID 중단·launcher exit 0은
그대로 필수다. `3221226525`(`0xC000041D`)를 포함한 비0 종료는 계속 실패이고,
실제 3 OS 취소 unload/구버전 재설치 검사를 같은 통합 SHA로 다시 통과해야 한다.

종료 응답이 유실돼도 소유 native process의 실제 중단과 launcher exit 0을
독립 확인해야 완료다. Windows shell이 먼저 종료됐다는 사실만으로 성공하지 않는다.
비정상 exit·실제 미종료·15초 제한은 실패이며, 확인된 시험 main/launcher만 정리한다.
소유권 확인 실패는 실제 앱이나 프로필을 닫을 권한이 아니다. 본문 검증 오류는 정리
전에 기록한다. CI에서는 실패를 즉시 비0 종료해 남은 시험 프로세스가 실행을 붙잡지
않게 하며, 로컬에서는 알 수 없는 프로필을 강제 종료하지 않는다.
실제 취소 unload 회귀와 Windows parent/PID·응답 유실·실패 전파 단위 검사를 실행한다.
internal 설치 검증 단계에는 25분 제한을 두며 필수 검사를 생략하지 않는다.

## 작은 소스부터 받고 검사가 필요할 때 확장한다

`offline-web`은 `cloud` sparse checkout으로 시작한다. actions/checkout v4는
이 경우 blob 필터를 사용하므로 미디어 전체를 먼저 받지 않는다. 동일 SHA의
필수 네 검사와 scope 증명이 확인된 main 작업은 이 작은 checkout으로 끝낸다.
재사용할 수 없거나 API 증명이 불확실하면 `git sparse-checkout disable`로 **같은
SHA의 전체 소스**를 받은 다음 기존 전체/scope 검사를 실행한다. 어떤 검사를
선택하거나 생략하는 새 규칙은 아니다. Pages는 공개 자산 전체가 필요하므로
기존 committed-only archive와 전체 checkout을 유지한다. 실제 CI 속도 단축은
후속 실행의 timing artifact로 확인하며 로컬 sparse 시험을 속도 개선 실측으로
보고하지 않는다.

## 동일 SHA 설치본 재사용

후보 브랜치의 Windows x64·Mac Apple Silicon 필수 검사를 통과한 설치 파일은
main의 Plan desktop verification에 원본 실행 링크가 기록된다. 공개 작업은
설치 파일과 바이트 검증 기록을 받아 크기·SHA-256을 대조하고 Pages 확인 후 게시한다.
재사용의 시간 절감은 후보 실행과 main 게시 실행을 각각 확인해 비교한다.

## 로컬 배포 시간은 세션 시작부터 닫을 때까지 기록한다

작업 시작 시 다음 명령으로 release ID를 만들고 인계에도 그대로 남긴다.

```sh
python3 cloud/release_queue.py start --owner codex/my-task
```

반환된 release ID를 `MINDEX_RELEASE_ID`에 넣는다. 모든 관련 명령은 아래
wrapper로 실행한다. 명령 인자·환경·stdout/stderr는 timing 파일에 저장하지 않는다.

```sh
python3 cloud/release_queue.py run --release "$MINDEX_RELEASE_ID" --phase local_checks -- python3 tests/test_release_timing.py
python3 cloud/release_queue.py join --owner codex/my-task --release "$MINDEX_RELEASE_ID"
```

join→첫 성공 claim의 큐 대기는 자동 기록된다. `queueWallSeconds`는 대기 중
로컬 검사와 겹친 시간도 포함하는 별도 축이며, 전체 phase 합계에 더하지 않는다. claim을 반복 확인해도 대기 시작이나
성공 시각을 덮지 않는다. 같은 release ID로 join을 반복해도 기존 ticket을
반환하여 중복 대기를 만들지 않는다. push·CI·integration·Pages·공개 확인 phase는
이 release의 ticket이 실제 claim된 경우에만 실행된다. 기존 FIFO/ticket/소유권 규칙은 그대로다. join에 release
ID를 생략해도 새 ticket을 ID로 한 기록을 자동 생성하지만, 개발·수정·인증 대기와
재입장을 한 번에 비교하려면 처음 만든 ID를 계속 사용한다.

명령 종류에 맞는 phase는 `preparing`, `local_checks`, `repair`, `push`, `ci`,
`integration`, `pages`, `public_readback`이다. 성공 후 다음 동작까지의 공백은
`handoff`로 자동 계산된다. 인증 오류로 명령이 실패하면 `auth_wait`, 다른 실패면
`repair_wait`로 자동 전환한다. 이후 명령을 시작할 때 이 대기 구간이 자동 닫힌다.
인증을 복구하는 동안 ticket을 반환했다가 다시 join해도 같은 release ID의 대기는
이어 기록된다. **실제 사람이 로그인한 시각을 감지하는 것이 아니라 실패 관찰부터
다음 기록 명령까지의 대기**다. 이를 순수 인증 처리 시간으로 과장하지 않는다.

연결 도구의 승인 거부처럼 wrapper 밖에서 일어난 경계는 즉시 아래처럼 남긴다.
그렇지 않으면 시간 자체는 빠지지 않지만 preparing/handoff와 구분할 수 없다.

```sh
python3 cloud/release_queue.py phase --release "$MINDEX_RELEASE_ID" --phase auth_wait
```

원인 확인/수정 작업 진입도 `--phase repair`로 표시한다. 기록 없이 수행한 외부
도구의 의미를 자동 추정할 수는 없다. 담당자는 raw 명령이나 미기록 진행을 쓰지
말고 경계를 남길 책임이 있다. 기록 전 요청 시각이나 다른 담당자의 작업 시각은
소급해 만들지 않는다. 시작/끝 없는 작업은 미측정 또는 진행 중으로 보고한다.

독립 공개 확인과 자기 ticket 반환 후 세션을 닫고 보고서를 읽는다.

```sh
python3 cloud/release_queue.py finish --release "$MINDEX_RELEASE_ID" --outcome complete
python3 cloud/release_queue.py report --release "$MINDEX_RELEASE_ID"
```

중단은 `--outcome abandoned`로 구분한다. 실행 중 wrapper가 강제 종료됐으면 다음
명령이 실패하며, 실제 프로세스가 멈췄음을 확인한 후 `recover --release ...`로
미확인 종료 경계를 명시해야 한다. 취소된 명령을 성공으로 바꾸거나 다른 소유자의
프로세스를 중단하지 않는다. 시스템 시계가 역행하면 음수 시간을 만들지 않고 실패한다.

기록은 Git common directory의 `mindex-release-queue/timings/<release>.json`에
원자적으로 보존되며 모든 worktree가 공유한다. 대기열과 기록은 각 파일 단위로
원자 저장된다. 프로세스/디스크 장애 시 두 파일을 함께 확인하고 불일치를 복구한다.
예전 ticket은 호환하지만 도입 전 claim/leave 시각을 소급 생성하지 않는다.
세션이 닫히기 전에는 합계가 진행 중이라는 표시가 남는다. timing은 검사 성공이나
배포 권한의 증거가 아니다.

## GitHub 단계는 자동 artifact로 보존한다

큰 설치 시험본·내부 설치본·서명 설치본·Pages CI artifact는 공개 Release의
설치 파일과 별개인 복제본이다. 이 큰 복제본의 보관 기간은 1일이며, 일일 정리는
명시된 이름의 100MiB 이상 artifact 중 workflow가 성공으로 완료되고 갱신 후
10분이 지난 것만 삭제한다. 실패·취소된 workflow의 artifact는 "Re-run failed
jobs"가 다시 내려받을 수 있도록 갱신 후 24시간 동안 보존한다(1일 보관 기간을
넘기면 GitHub이 만료시키므로 그 뒤에는 전체 재실행이 필요하다). 실행 중·대기 중인
workflow와 작은 timing/upgrade 영수증은 보존한다. 상태 조회나 삭제가 실패하면 정리를 실패로 종료한다. GitHub Release
파일·소스·실행 기록 자체는 이 정리 대상이 아니다. 해당 정책은 합성 자료로
실제 workflow 스크립트를 실행하는 `test_artifact_cleanup_policy.cjs`로 검증한다.

`timing` job이 scope·네 shard·Pages의 종료 후 성공/실패 경로 모두에서 현재
attempt의 job/step 시작·끝·상태를 수집한다. 읽기 권한만 사용하고 로그·환경·토큰은
수집하지 않는다. `release-timing-<run>-<attempt>` artifact를 14일 보존한다.
이 job은 Pages 의존 조건을 완화하거나 대체하지 않는다. 수집 job 자체가 아직
실행 중인 값은 null이며 완료 시간을 추정하지 않는다. 전체 workflow 취소나
GitHub 장애로 artifact가 없으면 로컬 journal의 관찰 구간과 함께 미수집을 표시한다.
완료 인계 시 작은 JSON을 기존 지속 증빙 위치에 복사해 artifact 만료 뒤에도 보존한다.

실패·수정·인증·재검사 attempt를 제외한 최종 성공 시간과, 이를 포함한 전체 관찰
시간을 각각 보고한다. 네 병렬 작업/서로 겹치는 step의 시간은 합산하지 않는다.
비교할 때 SHA·검사 수·scope·cache·runner 조건 차이도 남긴다. 다운로드가 빨라졌다는
주장은 실제 checkout 구간을 비교한 후에만 하고, 총 시간이 증가했으면 그대로 알린다.

구현 근거: [actions/checkout v4 가져오기 처리](https://github.com/actions/checkout/blob/v4/src/git-source-provider.ts)
는 sparse checkout에 blob filter를 사용한다. 다운로드 범위 축소는 이 기존 기능을 사용한다.

1.0.18 후보는 기존 네 published upgrade 기준을 유지하며, 현재 공개 1.0.17의 immutable receipt/asset ID/크기/해시도 같은 fixture에 추가한다. 다섯 기준 모두 실제 재설치 및 합성 자료 보존을 확인한다.

1.2.5 후보는 기존 다섯 공개 upgrade 기준을 유지하고 1.2.4 `7d5b13ed`의 세 공개 설치본도 추가한다. 각 OS runner는 고정 asset ID의 전체 바이트·크기·SHA-256을 검증한 뒤 실제 설치·재시작·합성 자료 보존을 검사한다. 이 전체 다운로드 결과는 1.2.4 독립 readback 증빙으로도 사용하며, 미완료 로컬 다운로드를 완료로 보고하지 않는다.

### 1.3 설치본과 웹 실패 위치

웹 필수 검사 실패 시 등록된 파일명과 실패 유형을 표시한다. 설치본 파일 대조와
로컬 RTMPS 시험은 실패한 검사 코드의 줄 번호와 유형만 annotation에 남긴다.
예외 메시지와 입력 자료는 포함하지 않고 기존 실패 종료와 검증 범위를 유지한다.
