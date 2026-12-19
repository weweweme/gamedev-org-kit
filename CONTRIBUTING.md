# 기여 가이드

gamedev-org-kit에 관심 가져 주셔서 고맙습니다. 코드를 몰라도 기여할 수 있다. 이 프로젝트의 가치는 대부분 **데이터**(역할 · 조직도 · 프로세스)에서 나오고, 데이터는 YAML 파일 하나를 고치는 것으로 기여할 수 있다.

## 기여 방법 한눈에 보기

| 하고 싶은 것                         | 방법                                                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 역할 설명이 틀렸거나 부족하다        | `data/roles/<id>.yaml` 수정 후 PR                                                                                                        |
| 새 역할을 추가하고 싶다              | [역할 추가 이슈](../../issues/new?template=new-role.yml)로 제안하거나, 파일을 추가해 PR                                                  |
| 조직 구조를 템플릿으로 공유하고 싶다 | 웹에서 조직도를 만들고 **기여용 내보내기** → zip 안의 파일로 PR. 어렵다면 [템플릿 제안 이슈](../../issues/new?template=new-template.yml) |
| 개발 프로세스 모델을 추가하고 싶다   | 웹의 개발 프로세스 탭에서 만들고 **기여용 내보내기** → PR. 또는 [프로세스 제안 이슈](../../issues/new?template=new-process.yml)          |
| 데이터가 실제와 다르다               | [데이터 수정 이슈](../../issues/new?template=data-fix.yml)에 근거와 함께                                                                 |
| 버그를 찾았다                        | [버그 이슈](../../issues/new?template=bug.yml)                                                                                           |
| 코드를 고치고 싶다                   | 아래 [코드 기여](#코드-기여) 참고                                                                                                        |

큰 변경(새 기능, 스키마 변경, 직군 분류 변경)은 PR 전에 이슈로 먼저 이야기해 주세요.

## 데이터 기여

### 규칙

- 파일 하나에 문서 하나. 파일 이름은 `<id>.yaml`이다.
- `id`는 영문 소문자와 하이픈만 쓴다 (`prop-modeler`).
- **한 번 공개된 `id`는 바꾸지 않는다.** 다른 파일과 사용자가 저장한 조직도가 이 `id`로 참조한다.
- 다국어 텍스트는 `{ ko: ..., en: ... }` 형식이다. 한 언어만 있어도 된다.
- 팀(배경팀 등)도 역할 파일로 만들고 `isGroup: true`를 붙인다.
- `memberOf`는 업계에서 일반적인 기본 소속이다. 회사별 실제 배치는 조직도가 정한다.
- 영상 · 글 · 책 등을 정리했다면 `sources`에 출처를 남긴다. 원문을 길게 옮겨 적지 않고 자신의 말로 요약한다.
- 특정 회사의 내부 정보(실명, 비공개 조직 구조)는 넣지 않는다.

### 역할 파일 예시

```yaml
# yaml-language-server: $schema=../../packages/schema/schemas/role.schema.json
schemaVersion: 1
id: narrative-designer
name:
  ko: 내러티브 디자이너
  en: Narrative Designer
aliases: [시나리오 기획자, Writer]
discipline: design
memberOf: design-team
summary:
  ko: 게임의 세계관, 스토리, 대사를 설계한다.
responsibilities:
  - ko: 세계관과 캐릭터 설정 문서 작성
  - ko: 퀘스트 대사와 컷신 스크립트 작성
collaborates:
  - role: quest-designer
    gives:
      ko: 퀘스트 스토리와 대사
careerPaths: [producer]
sources:
  - title: 출처 제목
    url: https://example.com
```

`discipline` 값은 `leadership` `design` `programming` `art` `tech-art` `audio` `production` `qa` `live-ops` `business` `corporate` 중 하나다. 전체 형식은 [`packages/schema/schemas`](packages/schema/schemas/)에 있다.

### 어디를 도우면 좋을까

`pnpm data:gaps`가 기본 데이터에서 아직 빈 곳(담당 업무나 협업 관계가 없는 역할, 한 언어로만 쓴 문구, 출처 없는 파일 등)을 보여 준다. CI 실행 결과의 Summary에도 같은 표가 나온다.

### 웹에서 만들어 기여하기

YAML을 직접 쓰지 않아도 되고, git이나 개발 환경도 필요 없다. GitHub 계정만 있으면 된다.

1. [웹](https://weweweme.github.io/gamedev-org-kit/)에서 템플릿으로 시작하거나 새로 만들어 조직도·프로세스를 완성한다. 라이브러리에 없는 역할은 커스텀 역할로 만든다.
2. 툴바의 **기여용 내보내기**를 누른다. 저장소에 넣을 파일(`data/orgs/`, `data/roles/`, `data/processes/`)을 만들면서 다음을 처리한다.
   - 사람 이름을 뺀다.
   - 커스텀 역할을 라이브러리 역할 파일로 바꾼다. `custom-1` 같은 자동 id는 영어 이름이 있으면 그걸로 바꾼다.
   - CI와 같은 데이터 검사를 미리 돌려, 걸릴 곳이 있으면 보여 준다.
   - 직접 손봐야 할 것(id, 설명, 출처)을 알려 준다.
3. 창에서 올리는 방법을 고른다.
   - **GitHub에서 열기:** 파일이 내용이 채워진 채 GitHub 편집 화면에 열린다(내용이 길면 클립보드에 복사되니 붙여 넣는다). **Commit changes… → Propose changes**를 누르면 GitHub가 포크와 PR을 대신 만든다. 파일이 여러 개면 파일마다 PR이 하나씩 생겨도 괜찮다.
   - **한 번에 올리기:** zip을 받아 풀고, **GitHub 업로드 페이지**에 `data` 폴더를 통째로 끌어다 놓으면 PR 하나로 올라간다.
   - git을 쓴다면 zip 안의 `CONTRIBUTE.md`대로 파일을 같은 위치에 복사하고 `pnpm format && pnpm test`를 돌린 뒤 PR을 연다.

PR에서 `data/`를 바꾸면 CI가 바뀐 데이터를 요약해 실행 결과 화면(Summary)에 보여 주고, 검사에 걸린 곳은 PR의 **Files changed**에서 해당 줄에 표시한다.

### 편집 도구

VS Code에 [YAML 확장](https://marketplace.visualstudio.com/items?itemName=redhat.vscode-yaml)을 설치하고 파일 첫 줄에 위 예시처럼 스키마를 지정하면 자동완성과 오류 표시가 된다.

### 검증

PR을 올리면 CI가 자동으로 검사한다. 로컬에서 미리 확인하려면 아래 [개발 환경](#개발-환경)을 갖춘 뒤 실행한다.

```bash
pnpm test
```

검사하는 것(`packages/core/src/data-check.ts`):

1. YAML 문법
2. JSON Schema — 필드 이름 오타, 잘못된 `id` 형식, 없는 `discipline` 등
3. 파일 이름이 `id`와 같은지, 파일이 `data/roles`·`data/orgs`·`data/processes`에 있는지
4. 파일 간 참조 — 존재하지 않는 역할 참조, 중복 `id`, `memberOf` 순환 등

문제는 파일과 줄 번호, 한국어 설명으로 나온다. CI에서는 PR의 해당 줄에 바로 표시된다.

## 코드 기여

### 개발 환경

Node 22 이상, pnpm 10이 필요하다.

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm lint       # Biome
pnpm typecheck
pnpm test       # Vitest
pnpm build
pnpm --filter @gamedev-org-kit/web e2e   # Playwright 화면 테스트 (빌드 후 미리보기에서 실행)
```

### 구조

| 위치              | 내용                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `packages/schema` | JSON Schema, TypeScript 타입, 스키마 검증기                                              |
| `packages/core`   | UI와 무관한 로직: 참조 검사, 조직도 뷰 변환, 편집 함수, 파일 입출력. **테스트는 여기에** |
| `packages/web`    | Vite + React 앱                                                                          |
| `docs/decisions`  | 의사결정 기록(ADR)                                                                       |

로직은 가능하면 `core`에 순수 함수로 두고 테스트를 붙인다. `web`은 화면과 상태만 다룬다.

스키마(`packages/schema/schemas/*.schema.json`)를 바꾸면 `pnpm --filter @gamedev-org-kit/schema build:validators`로 검사 코드(`src/validators.generated.js`)를 다시 만들어 함께 커밋한다. 앱은 스키마 대신 이 미리 만든 검사 코드를 쓰고, CI는 둘이 어긋나면 실패한다.

### 브랜치와 커밋

- `main`에 직접 푸시하지 않고 브랜치에서 PR을 연다 (`feat/...`, `fix/...`, `docs/...`).
- 커밋 메시지는 [Conventional Commits](https://www.conventionalcommits.org/ko/) 형식을 따른다 (`feat(web): ...`, `fix(core): ...`, `docs: ...`).

### PR

- 무엇을 왜 바꿨는지, 어떻게 확인했는지 적는다.
- **화면이 바뀌면 스크린샷을 첨부한다.**
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`와 화면 테스트(e2e)가 통과해야 한다. CI가 모두 돌린다.
- 화면 동작을 바꾸면 `packages/web/e2e/`의 테스트도 함께 고친다. 처음 실행할 때는 `pnpm --filter @gamedev-org-kit/web exec playwright install chromium`으로 브라우저를 받는다.
- 기술 스택이나 구조를 바꾸는 결정은 `docs/decisions`에 ADR을 추가한다.

## 라이선스

기여한 코드는 [MIT](LICENSE), `data/`와 `docs/`의 콘텐츠는 [CC BY 4.0](LICENSE-CONTENT.md)으로 배포되는 데 동의하는 것으로 본다.

## 행동 강령

모든 참여자는 [행동 강령](CODE_OF_CONDUCT.md)을 지킨다.
