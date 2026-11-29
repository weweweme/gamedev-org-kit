import { SCHEMA_VERSION } from "@gamedev-org-kit/core";

export function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-semibold">gamedev-org-kit</h1>
      <p className="text-gray-600">
        게임 개발 역할 · 조직도 · 개발 프로세스 모델을 정리하고 시각화하는 오픈소스 도구.
      </p>
      <p className="text-sm text-gray-400">
        v0.0 · schema v{SCHEMA_VERSION} · 뷰어는 v0.2에서 추가된다.
      </p>
    </main>
  );
}
