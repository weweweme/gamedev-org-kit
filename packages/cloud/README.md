# @gamedev-org-kit/cloud

계정, 팀, 공동 편집을 위한 Supabase 스키마다. 설계 배경은 [결정 0007](../../docs/decisions/0007-accounts-and-collaboration.md)에 있다.

- `supabase/migrations/`: 테이블, 행 단위 권한(RLS), 저장·삭제·초대 함수
- `test/`: PGlite(브라우저·Node용 Postgres)에 마이그레이션을 올려 권한 규칙을 검사하는 테스트. Supabase 없이 `pnpm --filter @gamedev-org-kit/cloud test`로 돌린다.

## 구조

| 테이블             | 내용                                                                                                                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `teams`            | 팀. 가입하면 개인 팀(`personal = true`)이 하나 생긴다.                                                                                                                                                         |
| `team_members`     | 팀원과 역할(`owner` / `editor` / `viewer`). 마지막 owner는 나갈 수 없다.                                                                                                                                       |
| `team_invites`     | 초대 코드. owner만 만들고, 기본 7일·10회까지 쓸 수 있다.                                                                                                                                                       |
| `documents`        | 조직도·프로세스·계획(JSON)과 버전 번호. 삭제는 `deleted = true`인 묘비로 남긴다.                                                                                                                               |
| `document_history` | 문서의 이전 버전. `documents`에 저장될 때 트리거가 쓴다. 한 사람이 10분 안에 이어서 저장한 것은 한 줄로 묶고, 문서마다 50개까지 남긴다. 팀 멤버만 읽는다.                                                      |
| `share_links`      | 로그인 없이 문서를 읽기 전용으로 보는 링크. 편집자가 만들고 지운다. `include_costs`가 꺼져 있으면 계획의 돈 관련 항목과 실제 지출을, `include_people`이 꺼져 있으면 조직도의 사람 이름을 서버에서 빼고 보낸다. |
| `plan_digests`     | 진행을 추적 중인 계획의 요약 자료(단계 이름·날짜·완료일·할 일 수와 기한). 앱이 동기화할 때 올린다. 금액과 사람 이름은 없다. 팀원은 읽고 편집자는 쓴다.                                                         |
| `team_webhooks`    | Slack·Discord로 보낼 곳. 주소를 가진 사람은 채널에 글을 쓸 수 있으므로 소유자만 보고 바꾼다.                                                                                                                   |
| `webhook_sent`     | 이미 보낸 알림. 같은 알림을 두 번 보내지 않게 한다. 함수만 쓴다.                                                                                                                                               |

| 함수                                                         | 하는 일                                                                                                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `save_document(team, kind, slug, content, expected_version)` | 마지막으로 본 버전과 같을 때만 저장하고 새 버전 번호를 돌려준다. 다르면 `conflict`를 낸다.                                                             |
| `delete_document(team, kind, slug, expected_version)`        | 같은 방식으로 묘비를 남긴다.                                                                                                                           |
| `create_team(name)`                                          | 팀을 만들고 만든 사람을 owner로 넣는다.                                                                                                                |
| `accept_invite(code, name)`                                  | 초대 코드로 팀에 들어간다.                                                                                                                             |
| `team_members_of(team)`                                      | 팀 멤버 목록과 보여 줄 이름. 이름은 팀에 들어올 때 정한 이름, 없으면 GitHub 아이디이고, 이메일은 다른 멤버에게 보이지 않는다. 그 팀 멤버만 볼 수 있다. |
| `shared_document(token)`                                     | 공유 링크가 보여 줄 문서. 로그인 없이 부를 수 있고, 링크나 문서가 없으면 null을 돌려준다. 계획이면 팀이 직접 만든 조직도와 프로세스도 함께 준다.       |
| `keepalive()`                                                | 로그인 없이 부를 수 있는 작은 조회. 문서가 하나라도 있는지만 돌려준다. 무료 프로젝트가 쉬지 않게 하는 용도다.                                          |
| `strip_plan_costs(plan)` / `strip_org_people(org)`           | 공유 링크에서 돈 관련 항목(실제 지출 포함, 완료일·할 일은 남김)과 사람 이름을 뺀다.                                                                    |
| `digest_phases(digest, day)` / `digest_alerts(team, day)`    | 요약 자료로 그날의 단계 상태와 알림(지연, 종료 임박, 기한 지난 할 일)을 낸다. 앱의 진행 비교와 같은 규칙이다.                                          |
| `send_due_webhooks()`                                        | pg_cron이 매시 5분에 부른다. 각 웹후크 시간대로 월요일 9시엔 주간 요약, 매일 9시엔 새 알림을 pg_net으로 보낸다. 사용자는 부를 수 없다.                 |
| `send_test_webhook(id)` / `webhook_result(id)`               | 소유자가 지금 요약을 한 번 보내고, 보낸 결과(HTTP 상태)를 본다.                                                                                        |
| `server_info()`                                              | 앱의 "서버 점검"용. 적용된 마이그레이션, pg_net·pg_cron, 예약 작업과 마지막 실행 결과. 로그인한 사용자만 부른다.                                       |

문서는 함수로만 쓸 수 있다. 테이블에 직접 insert·update하는 권한은 주지 않았다.

## Supabase 프로젝트 준비 (저장소 관리자)

1. [supabase.com](https://supabase.com)에서 프로젝트를 만든다. 무료 플랜으로 시작할 수 있다.
2. 데이터베이스는 저장소가 채운다. 아래 "스키마를 바꿀 때"의 Secrets·Variables를 넣으면, main에 머지될 때마다(또는 Actions 탭에서 손으로) `supabase/migrations/`가 실행된다. Slack·Discord 알림에 필요한 pg_net·pg_cron 확장도 마이그레이션이 켠다.
3. **Authentication → Providers**에서 GitHub와 Google을 켠다. 각 서비스에서 OAuth 앱을 만들고 콜백 주소를 Supabase가 알려 주는 값으로 넣는다.
4. **Authentication → URL Configuration**에 사이트 주소를 넣는다. 예: `https://weweweme.github.io/gamedev-org-kit/`. 로컬 개발 주소 `http://localhost:5173`도 추가한다.
5. **Project Settings → API**에서 Project URL과 `anon` public key를 복사해 저장소의 GitHub Actions 변수로 넣는다.
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

   `anon` 키는 브라우저에 공개되는 키라 비밀이 아니다. 보안은 RLS가 맡는다. `service_role` 키는 절대 넣지 않는다.

두 값이 없으면 앱은 지금처럼 계정 없이 동작하고, 로그인 메뉴도 나타나지 않는다.

## Google 로그인 켜기 (선택)

GitHub 계정이 없는 팀원을 위해 Google 로그인을 켤 수 있다.

1. [Google Cloud Console](https://console.cloud.google.com/)에서 프로젝트를 만들거나 고른다.
2. **APIs & Services → OAuth consent screen**에서 앱 이름과 지원 이메일을 넣는다. User type은 External로 한다.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**에서 아래처럼 만든다.
   - Application type: Web application
   - Authorized JavaScript origins: `https://weweweme.github.io`
   - Authorized redirect URIs: Supabase의 **Authentication → Sign In / Providers → Google**에 나오는 Callback URL (`https://<프로젝트ID>.supabase.co/auth/v1/callback`)
4. 만들어진 Client ID와 Client secret을 Supabase의 Google Provider에 넣고 켠다.
5. 저장소 Variables에 `VITE_AUTH_PROVIDERS` = `github,google`을 넣는다. 다음 배포부터 "Google로 로그인" 버튼이 보인다.

`VITE_AUTH_PROVIDERS`가 없으면 GitHub 버튼만 보인다. Supabase에서 켜지 않은 방식을 넣으면 그 버튼은 눌렀을 때 오류가 난다.

## 설정 확인하기

사이트의 동기화 패널 › **서버 점검**이 서버 연결, 로그인 방법, 마이그레이션, 실시간 연결, Slack·Discord 예약 작업을 차례로 확인하고, 막힌 곳은 고칠 방법을 보여 준다. 결과는 복사해 이슈에 붙일 수 있다.

## 스키마를 바꿀 때

`supabase/migrations/`에 새 파일을 추가하고 테스트(`test/`)도 같이 고친다. main에 머지되면 `.github/workflows/migrate.yml`이 아직 실행되지 않은 파일만 Supabase에 실행한다. Actions 탭에서 손으로 돌릴 수도 있다.

필요한 저장소 설정:

- Secrets: `SUPABASE_ACCESS_TOKEN`(Supabase 계정 → Access Tokens), `SUPABASE_DB_PASSWORD`(DB 비밀번호)
- Variables: `VITE_SUPABASE_URL`(여기서 프로젝트 ID를 꺼낸다)

토큰 권한은 Project settings 읽기, Migrations 읽기·쓰기, Connection pooling 읽기, Database config 읽기면 된다.

SQL Editor에서 손으로 실행한 파일이 있으면 `supabase/applied-by-hand.txt`에 버전 번호를 적는다. 그래야 자동 실행이 같은 파일을 다시 돌리지 않는다.

## 쉬는 프로젝트 깨우기

무료 프로젝트는 일주일 동안 DB 활동이 적으면 일시정지된다. `.github/workflows/keepalive.yml`이 월요일과 목요일마다 `keepalive()`를 한 번 불러 깨어 있게 한다. 저장소 변수 두 개가 있어야 동작하고, Actions 탭에서 손으로 돌려 볼 수도 있다.

- GitHub는 60일 동안 커밋이 없는 저장소의 예약 작업을 멈춘다. 멈췄다는 메일이 오면 Actions 탭에서 다시 켠다.
- 그래도 정지됐다면 Supabase 대시보드에서 **Restore**를 누른다. 그동안에도 앱은 브라우저 저장으로 계속 쓸 수 있고, 다시 켜지면 맞춘다.
