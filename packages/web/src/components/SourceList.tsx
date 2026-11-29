import type { Source } from "@gamedev-org-kit/schema";

/** Linked list of sources with their notes, used under roles, charts, and processes. */
export function SourceList({ sources }: { sources: Source[] }) {
  return (
    <ul className="space-y-1 text-xs text-slate-500">
      {sources.map((source) => (
        <li key={source.title}>
          {source.url ? (
            <a href={source.url} className="underline" target="_blank" rel="noreferrer">
              {source.title}
            </a>
          ) : (
            source.title
          )}
          {source.note ? ` — ${source.note}` : ""}
        </li>
      ))}
    </ul>
  );
}
