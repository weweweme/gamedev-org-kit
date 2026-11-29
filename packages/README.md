# packages

pnpm workspaces로 관리하는 패키지. v0.1부터 순서대로 추가한다.

| 패키지   | 역할                                                                        |
| -------- | --------------------------------------------------------------------------- |
| `schema` | JSON Schema와 생성된 TypeScript 타입                                        |
| `core`   | 로더, 검증, `StorageAdapter`. UI와 무관해서 CLI · Tauri · 서버에서도 재사용 |
| `web`    | Vite + React 앱                                                             |
