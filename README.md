# gamedev-org-kit

게임 개발에 필요한 **역할 · 조직도 · 개발 프로세스 모델**을 데이터로 정리하고 시각화하는 오픈소스 도구.

> 현재 상태: **v0.1 — 데이터 기반.** 스키마 v1과 시드 데이터(역할 38 · 팀 16 · 조직도 1 · 프로세스 3)가 있고, PR마다 자동 검증된다. 조직도 뷰어와 프로세스 뷰가 있다 (v0.2).

## 무엇을 하나

- **역할 라이브러리** — 기획 · 프로그래밍 · 아트 · 지원 조직의 역할 정의와 협업 관계
- **조직도 템플릿** — 규모별(인디·중형·대형)과 장르별(모바일 수집형 RPG·인디 퍼즐·콘솔 액션) 템플릿. 같은 데이터에서 간편 버전 / 세부 버전을 토글
- **프로세스 모델** — 워터폴, 스테이지 게이트, 마일스톤, 스크럼, 칸반, 라이브 업데이트 사이클. 단계별 투입 역할을 조직도와 연결
- **내 팀 조직도** — 템플릿을 고쳐 우리 팀 버전을 만들고 YAML로 저장
- **한국어 / English** — 화면 언어 전환

## 구조 원칙

- 서버 없는 **정적 웹**. 설치 없이 브라우저에서 사용한다.
- 데이터 원본은 **YAML 파일**. 공용 템플릿은 이 저장소에, 사용자 작업은 각자 로컬 폴더에 둔다.
- 브라우저 저장소(IndexedDB)는 자동 저장 · 복구용 캐시로만 쓴다.
- 서버와 DB는 서비스화 시점에 재검토한다.

자세한 근거는 [docs/decisions](docs/decisions/)에 있다.

## 기술 스택

| 영역       | 선택                                              |
| ---------- | ------------------------------------------------- |
| 프레임워크 | React + TypeScript + Vite                         |
| 다이어그램 | React Flow + elkjs                                |
| 상태 · UI  | Zustand · Tailwind CSS + shadcn/ui                |
| 데이터     | yaml · JSON Schema(Ajv) · browser-fs-access · idb |
| 문서       | Starlight                                         |
| 툴링       | pnpm workspaces · Vitest · Playwright · Biome     |

## 개발 환경

Node 22 이상, pnpm 10이 필요하다.

```bash
pnpm install
pnpm dev        # 웹 앱 개발 서버
pnpm lint       # Biome 검사
pnpm typecheck  # 타입 검사
pnpm test       # Vitest
pnpm build      # 프로덕션 빌드
```

## 저장소 구조

```
data/        역할 · 조직도 · 프로세스 YAML (기여의 대부분은 여기)
packages/    schema · core · web
docs/        문서와 의사결정 기록(ADR)
```

## 로드맵

- [x] **v0.1** — JSON Schema, 시드 데이터(역할 · 조직도 · 프로세스 3종), CI 검증
- [x] **v0.2** — 조직도 간편/세부 뷰어, 프로세스 단계 뷰, 문서 사이트
- [x] **v0.3** — 조직도 편집, 폴더 열기/저장, undo/redo, 내보내기
- [ ] **v0.4** — 팀 규모 · 장르 기반 조직도 · 마일스톤 초안 생성

## 기여

코드를 몰라도 `data/` 아래 YAML을 고쳐 PR로 기여할 수 있다. 자세한 방법은 [기여 가이드](CONTRIBUTING.md)를 참고한다.

## 라이선스

- 코드: [MIT](LICENSE)
- 데이터와 문서(`data/`, `docs/`): [CC BY 4.0](LICENSE-CONTENT.md)
