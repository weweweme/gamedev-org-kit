import { copyOrg, createBlankOrg, pickText } from "@gamedev-org-kit/core";
import { useCurrentOrg } from "../currentOrg";
import { defaultOrg, orgs } from "../data";
import { redo, undo, uniqueDocId, useCanRedo, useCanUndo, useDocs } from "../docStore";
import { openOrgFile, saveOrg, useHasUnsavedChanges } from "../files";
import { useView } from "../store";

const buttonClass =
  "rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40";

/** Chart picker and document actions: start from a template, new chart, edit mode, undo/redo. */
export function DocBar() {
  const { orgId, mode, setOrg, setMode } = useView();
  const docs = useDocs((s) => s.docs);
  const put = useDocs((s) => s.put);
  const removeDoc = useDocs((s) => s.remove);
  const { org, editable } = useCurrentOrg();
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const unsaved = useHasUnsavedChanges(orgId);

  const takenIds = [...orgs.map((o) => o.id), ...Object.keys(docs)];

  const startFromTemplate = () => {
    if (!org) return;
    const id = uniqueDocId("my-team", takenIds);
    put(copyOrg(org, id, { ko: `우리 팀 (${pickText(org.name, "ko")} 기반)` }));
    setOrg(id);
    setMode("edit");
  };

  const startBlank = () => {
    const id = uniqueDocId("my-team", takenIds);
    put(createBlankOrg(id, { ko: "새 조직도" }));
    setOrg(id);
    setMode("edit");
  };

  const deleteDoc = () => {
    if (!org || !editable) return;
    if (!window.confirm(`"${pickText(org.name, "ko")}"를 이 브라우저에서 삭제할까요?`)) return;
    removeDoc(org.id);
    setOrg(defaultOrg?.id ?? "");
    setMode("view");
  };

  const userDocs = Object.values(docs).sort((a, b) =>
    pickText(a.name, "ko").localeCompare(pickText(b.name, "ko")),
  );
  const editing = mode === "edit" && editable;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={orgId}
        onChange={(e) => setOrg(e.target.value)}
        aria-label="조직도 선택"
        className="max-w-72 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-800"
      >
        <optgroup label="템플릿">
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {pickText(o.name, "ko")}
            </option>
          ))}
        </optgroup>
        {userDocs.length > 0 ? (
          <optgroup label="내 조직도">
            {userDocs.map((o) => (
              <option key={o.id} value={o.id}>
                {pickText(o.name, "ko")}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>

      {editable ? (
        <fieldset className="inline-flex rounded-lg bg-slate-100 p-0.5">
          <legend className="sr-only">모드</legend>
          {(["view", "edit"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={[
                "rounded-md px-3 py-1",
                mode === m ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600",
              ].join(" ")}
            >
              {m === "view" ? "보기" : "편집"}
            </button>
          ))}
        </fieldset>
      ) : (
        <>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
            읽기 전용 템플릿
          </span>
          <button
            type="button"
            onClick={startFromTemplate}
            className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700"
          >
            이 템플릿으로 시작
          </button>
        </>
      )}

      {editing ? (
        <>
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            className={buttonClass}
            title="Ctrl+Z"
          >
            ↶ 실행 취소
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            className={buttonClass}
            title="Ctrl+Shift+Z"
          >
            ↷ 다시 실행
          </button>
        </>
      ) : null}

      <div className="ml-auto flex items-center gap-2">
        {editable && unsaved ? (
          <span
            className="text-xs text-amber-700"
            title="자동 저장된 초안은 이 브라우저에만 있어요"
          >
            파일로 저장 안 됨
          </span>
        ) : null}
        {org && editable ? (
          <>
            <button
              type="button"
              onClick={() => void saveOrg(org)}
              className="rounded-md bg-slate-900 px-2.5 py-1 font-medium text-white hover:bg-slate-700"
              title="Ctrl+S"
            >
              저장
            </button>
            <button
              type="button"
              onClick={() => void saveOrg(org, { saveAs: true })}
              className={buttonClass}
            >
              다른 이름으로 저장
            </button>
          </>
        ) : org ? (
          <button
            type="button"
            onClick={() => void saveOrg(org, { saveAs: true })}
            className={buttonClass}
          >
            YAML 내보내기
          </button>
        ) : null}
        <button type="button" onClick={() => void openOrgFile()} className={buttonClass}>
          열기
        </button>
        <button type="button" onClick={startBlank} className={buttonClass}>
          새 빈 조직도
        </button>
        {editable ? (
          <button
            type="button"
            onClick={deleteDoc}
            className="rounded-md px-2.5 py-1 text-red-600 hover:bg-red-50"
          >
            삭제
          </button>
        ) : null}
      </div>
    </div>
  );
}
