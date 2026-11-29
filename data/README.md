# data

공용 템플릿 데이터. 이 저장소의 기여 대부분은 이 폴더에서 일어난다.

| 폴더         | 내용                                                            |
| ------------ | --------------------------------------------------------------- |
| `roles/`     | 역할 정의. 역할 1개 = 파일 1개 (예: `prop-modeler.yaml`)        |
| `orgs/`      | 조직도 템플릿 (예: `indie.yaml`, `standard.yaml`, `large.yaml`) |
| `processes/` | 개발 프로세스 모델 (예: `stage-gate.yaml`, `scrum.yaml`)        |

기여 방법은 [기여 가이드](../CONTRIBUTING.md#데이터-기여)를 참고한다.

## 규칙

- 모든 파일은 `schemaVersion`과 고유 `id`를 가진다. 파일 이름은 `<id>.yaml`이다.
- 한 번 공개된 `id`는 바꾸지 않는다. 다른 파일이 이 `id`로 참조한다.
- 팀(배경팀 등)도 역할 파일로 만들고 `isGroup: true`를 붙인다.
- `memberOf`는 업계에서 일반적인 기본 소속이다. 회사별 실제 배치는 조직도(`orgs/`)가 정한다.
- 영상·글 등을 정리한 내용은 `sources`에 출처를 남긴다.

## 검증

PR마다 CI가 두 가지를 검사한다. 로컬에서는 `pnpm test`로 같은 검사를 돌릴 수 있다.

1. JSON Schema 검사 — 스키마는 [`packages/schema/schemas`](../packages/schema/schemas/)
2. 파일 간 참조 검사 — 존재하지 않는 역할 참조, 중복 `id`, `memberOf` 순환 등

VS Code에서 YAML 자동완성을 쓰려면 Red Hat YAML 확장을 설치하고 파일 첫 줄에 스키마를 지정하면 된다.

```yaml
# yaml-language-server: $schema=../../packages/schema/schemas/role.schema.json
```

이 폴더의 콘텐츠는 [CC BY 4.0](../LICENSE-CONTENT.md)을 따른다.
