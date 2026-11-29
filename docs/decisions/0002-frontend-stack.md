# 0002. React + TypeScript + Vite

- 상태: 채택
- 날짜: 2026-11-29

## 배경

핵심 화면은 노드를 드래그해 편집하는 조직도 UI다. 따라서 프레임워크 선택의 결정적 기준은 **편집형 다이어그램 라이브러리 생태계**와 **기여자 확보**다.

판단 기준:

1. 노드 편집형 다이어그램 UI를 만들 수 있는가
2. 기여자가 쉽게 참여할 수 있는가
3. 오픈소스 라이선스와 충돌하지 않는가
4. 나중에 Tauri나 서버를 붙이기 쉬운가

## 결정

- UI 프레임워크: **React**
- 빌드: **Vite (SPA)**
- 언어: **TypeScript**

## 검토한 대안

**UI 프레임워크** (사용률: Stack Overflow 2025 설문)

| 대안      | 사용률 | 판단                                                     |
| --------- | ------ | -------------------------------------------------------- |
| **React** | 44.7%  | 채택. 생태계 · 인력 최대, 편집형 다이어그램 선택지 최다  |
| Angular   | 18.2%  | 제외. 무겁고 학습 곡선이 높아 이 규모에 과함             |
| Vue       | 17.6%  | 차선. 배우기 쉽고 Vue Flow도 있으나 라이브러리 풀이 작다 |
| Svelte    | 소수   | 대안(B안). 코드량 최소, 만족도 높음. 기여자 풀이 작다    |
| Solid     | 소수   | 제외. 다이어그램 라이브러리가 거의 없다                  |

- State of JS 2025(13,002명 응답)에서도 프레임워크 사용 순위는 전년과 거의 같았고 React가 1위였다.
- 같은 조사에서 불만 항목도 React가 가장 많았다(복잡도, 상태 관리). 상태 관리 복잡도는 Zustand로 완화한다([0004](0004-state-ui-data.md)).
- 만족도는 Svelte · Vue가 더 높지만, 이 프로젝트는 기여자 확보와 다이어그램 생태계가 우선이다.

**빌드**

| 대안                    | 판단                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| **Vite**                | 채택. 설정 최소, 정적 빌드를 그대로 배포                                                       |
| Next.js (static export) | 제외. 정적 전용이면 기능 대부분이 낭비되고 export 제약이 있다                                  |
| Astro                   | 문서 사이트에만 사용([0005](0005-docs-and-tooling.md)). 앱 전체가 상호작용이면 구조가 어색하다 |

State of JS 2025에서 webpack과 Vite가 사용률 1, 2위였고, 만족도는 Vite가 훨씬 높았다.

**언어**

YAML 데이터를 스키마로 검증하는 프로젝트라 타입과 스키마를 맞추는 것이 핵심이다. JavaScript는 데이터 구조가 커질수록 버그가 늘어 제외했다.

## 결과

- 막히는 지점에서 참고 자료가 압도적으로 많다.
- SSR이 필요해지면(SEO, 공개 페이지) 서비스화 시점에 Next.js나 Astro 분리를 재검토한다.

## 출처

- [Stack Overflow Developer Survey 2025 — Technology](https://survey.stackoverflow.co/2025/technology/)
- [State of JavaScript 2025 — Front-end Frameworks](https://2025.stateofjs.com/en-US/libraries/front-end-frameworks/)
- [heise — State of JavaScript 2025 빌드 도구](https://heise.de/-11171168)
- [InfoQ — State of JavaScript 2025](https://www.infoq.com/news/2026/03/state-of-js-survey-2025)
