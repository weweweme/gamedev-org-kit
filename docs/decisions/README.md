# 의사결정 기록 (ADR)

이 프로젝트의 주요 기술 결정과 그 근거를 기록한다. 결정 하나당 파일 하나.

| 번호                                       | 결정                                               | 상태        |
| ------------------------------------------ | -------------------------------------------------- | ----------- |
| [0001](0001-static-web-and-local-files.md) | 정적 웹 + 로컬 파일 원본                           | 일부 대체됨 |
| [0002](0002-frontend-stack.md)             | React + TypeScript + Vite                          | 채택        |
| [0003](0003-diagram-and-timeline.md)       | React Flow + elkjs, 타임라인 직접 구현             | 채택        |
| [0004](0004-state-ui-data.md)              | Zustand, Tailwind + shadcn/ui, 데이터 라이브러리   | 일부 대체됨 |
| [0005](0005-docs-and-tooling.md)           | Starlight, pnpm, Vitest, Playwright, Biome         | 일부 대체됨 |
| [0006](0006-licensing.md)                  | 코드 MIT, 콘텐츠 CC BY 4.0                         | 채택        |
| [0007](0007-accounts-and-collaboration.md) | 계정·팀·공동 편집은 Supabase (RLS, 버전 확인 저장) | 채택        |
| [0008](0008-no-shadcn-no-docs-site.md)     | shadcn/ui와 문서 사이트는 들이지 않는다            | 채택        |

## 형식

각 문서는 다음 순서를 따른다.

- **상태** — 제안 / 채택 / 대체됨
- **배경** — 왜 결정이 필요했나
- **결정** — 무엇을 골랐나
- **검토한 대안** — 무엇을 왜 버렸나
- **결과** — 이 결정으로 생기는 장단점과 후속 작업

결정을 바꿀 때는 기존 문서를 고치지 않고 새 번호로 작성한 뒤, 기존 문서 상태를 "대체됨"으로 바꾼다.
