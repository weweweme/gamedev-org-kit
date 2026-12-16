import { useState } from "react";
import {
  downloadContribution,
  githubFileUrl,
  githubUploadUrl,
  useContribution,
} from "../contribute";
import { useT } from "../i18n";
import { Dialog } from "./Dialog";

/**
 * What "기여용 내보내기" made, and the ways to hand it to the repository without git: open each
 * file in GitHub's editor (filled in; GitHub forks and opens the pull request), upload them all at
 * once, or download a zip.
 */
export function ContributeDialog() {
  const { t } = useT();
  const current = useContribution((s) => s.current);
  const [copied, setCopied] = useState<string | undefined>();
  if (!current) return null;
  const close = () => {
    setCopied(undefined);
    useContribution.setState({ current: undefined });
  };
  const paths = Object.keys(current.files);
  const several = paths.length > 1;

  return (
    <Dialog title={t("contribute.dialog.title")} onClose={close}>
      <p className="text-xs text-slate-500">{t("contribute.dialog.explain")}</p>

      {current.issues.length ? (
        <section
          aria-label={t("contribute.dialog.issues")}
          className="space-y-1 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-900"
        >
          <p className="font-medium">{t("contribute.dialog.issues")}</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {current.issues.map((issue) => (
              <li key={`${issue.path}:${issue.line}:${issue.message}`}>
                <code>
                  {issue.path}
                  {issue.line ? `:${issue.line}` : ""}
                </code>{" "}
                {issue.message}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p
          role="status"
          className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900"
        >
          {t("contribute.dialog.passes")}
        </p>
      )}

      {current.warnings.length ? (
        <section aria-label={t("contribute.dialog.check")} className="space-y-1 text-xs">
          <p className="font-medium text-slate-700">{t("contribute.dialog.check")}</p>
          <ul className="list-disc space-y-0.5 pl-4 text-slate-600">
            {current.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label={t("contribute.dialog.files")} className="space-y-1.5">
        <p className="text-xs font-medium text-slate-700">
          {several ? t("contribute.dialog.eachFile") : t("contribute.dialog.oneFile")}
        </p>
        {paths.map((path) => {
          const existing = current.existing.includes(path);
          const content = current.files[path] ?? "";
          const { url, filled } = githubFileUrl(path, content, existing);
          return (
            <div
              key={path}
              className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              <code className="min-w-0 flex-1 truncate">{path}</code>
              {existing ? (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                  {t("contribute.dialog.existing")}
                </span>
              ) : null}
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  if (filled) return;
                  // Too long for the address, or an existing file: paste it in GitHub's editor.
                  void navigator.clipboard?.writeText(content).then(() => setCopied(path));
                }}
                className="rounded-md bg-slate-900 px-2 py-1 font-medium text-white hover:bg-slate-700"
              >
                {t("contribute.dialog.openOnGithub")}
              </a>
              {copied === path ? (
                <span role="status" className="text-slate-600">
                  {t("contribute.dialog.copied")}
                </span>
              ) : null}
            </div>
          );
        })}
      </section>

      <section aria-label={t("contribute.dialog.allAtOnce")} className="space-y-1.5 text-xs">
        <p className="font-medium text-slate-700">{t("contribute.dialog.allAtOnce")}</p>
        <p className="text-slate-600">{t("contribute.dialog.uploadHow")}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadContribution(current)}
            className="rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50"
          >
            {t("contribute.dialog.zip")}
          </button>
          <a
            href={githubUploadUrl()}
            target="_blank"
            rel="noreferrer"
            className="rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50"
          >
            {t("contribute.dialog.upload")}
          </a>
        </div>
      </section>
    </Dialog>
  );
}
