# 0005. 문서 사이트와 툴링

- 상태: 일부 대체됨 — 문서 사이트(Starlight)는 [0008](0008-no-shadcn-no-docs-site.md)로 대체
- 날짜: 2026-11-29

## 결정

| 영역              | 선택                             |
| ----------------- | -------------------------------- |
| 문서 사이트       | Starlight (Astro)                |
| 패키지 · 모노레포 | pnpm workspaces                  |
| 테스트            | Vitest (단위) + Playwright (E2E) |
| 린트 · 포맷       | Biome                            |
| 다국어            | i18next                          |
| CI · 배포         | GitHub Actions + GitHub Pages    |

## 검토한 대안

**문서 사이트**

| 대안          | 판단                                               |
| ------------- | -------------------------------------------------- |
| **Starlight** | 채택. 가볍고 다국어 내장, React 컴포넌트 삽입 가능 |
| Docusaurus    | 차선. 가장 성숙하지만 무겁다                       |
| VitePress     | 제외. Vue 기반                                     |

한국어와 영어를 함께 운영할 예정이라 다국어 내장이 결정적이다.

**툴링 근거**

- **pnpm workspaces** — `schema`, `core`, `web`, `docs`를 한 저장소에서 관리, 설치가 빠르다.
- **Vitest + Playwright** — State of JS 2025에서 사용 경험이 가장 많이 늘어난 두 도구(각 +14%p).
- **Biome** — ESLint + Prettier를 도구 하나로. 기여자 설정 부담이 적다.
- **GitHub Actions** — PR마다 스키마 검증 · 테스트, main 병합 시 Pages 자동 배포.

## 결과

- GitHub Pages는 무료 계정에서 Public 저장소일 때 쓸 수 있다. 이 저장소는 Public이다.

## 출처

- [@IT — State of JavaScript 2025 하이라이트](https://atmarkit.itmedia.co.jp/ait/articles/2603/11/news053.html)
