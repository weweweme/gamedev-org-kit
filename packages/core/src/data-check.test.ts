import { describe, expect, it } from "vitest";
import { checkDataFiles, dataIssueAnnotations } from "./data-check";

const role = (id: string, extra = "") => `schemaVersion: 1
id: ${id}
name:
  ko: 이름
discipline: design
summary:
  ko: 요약
${extra}`;

describe("checkDataFiles", () => {
  it("passes good files", () => {
    expect(checkDataFiles([{ path: "data/roles/writer.yaml", text: role("writer") }])).toEqual([]);
  });

  it("points at the line of a YAML mistake", () => {
    const [issue] = checkDataFiles([
      { path: "data/roles/writer.yaml", text: "id: writer\nname: [unclosed\n" },
    ]);
    expect(issue?.path).toBe("data/roles/writer.yaml");
    expect(issue?.message).toMatch(/^YAML 문법 오류/);
    expect(issue?.line).toBeGreaterThan(1);
  });

  it("points at the field the schema rejects, in Korean", () => {
    const issues = checkDataFiles([
      {
        path: "data/roles/writer.yaml",
        text: role("writer").replace("discipline: design", "discipline: magic"),
      },
    ]);
    expect(issues).toEqual([expect.objectContaining({ path: "data/roles/writer.yaml", line: 5 })]);
    expect(issues[0]?.message).toContain("/discipline");
  });

  it("checks the file name against the id, and where files go", () => {
    expect(checkDataFiles([{ path: "data/roles/author.yaml", text: role("writer") }])).toEqual([
      {
        path: "data/roles/author.yaml",
        line: 2,
        message: "파일 이름은 id와 같아야 해요: writer.yaml",
      },
    ]);
    expect(
      checkDataFiles([{ path: "data/writer.yaml", text: role("writer") }])[0]?.message,
    ).toMatch(/data\/roles/);
  });

  it("places reference problems in the file that has them", () => {
    const issues = checkDataFiles([
      { path: "data/roles/writer.yaml", text: role("writer", "memberOf: nobody\n") },
    ]);
    expect(issues).toEqual([
      {
        path: "data/roles/writer.yaml",
        line: 2,
        message: expect.stringContaining('memberOf "nobody" does not exist'),
      },
    ]);
  });

  it("resolves references against the library, and leaves the library's own problems out", () => {
    const library = {
      roles: [
        {
          schemaVersion: 1,
          id: "design-team",
          name: { ko: "기획팀" },
          discipline: "design",
          summary: { ko: "팀" },
          isGroup: true,
        },
        {
          schemaVersion: 1,
          id: "broken",
          name: { ko: "x" },
          discipline: "design",
          summary: { ko: "x" },
          memberOf: "missing",
        },
      ],
      orgs: [],
      processes: [],
    } as unknown as Parameters<typeof checkDataFiles>[2];
    expect(
      checkDataFiles(
        [{ path: "data/roles/writer.yaml", text: role("writer", "memberOf: design-team\n") }],
        "ko",
        library,
      ),
    ).toEqual([]);
  });

  it("writes GitHub notes", () => {
    expect(
      dataIssueAnnotations([{ path: "data/roles/a.yaml", line: 3, message: "bad\nthing 100%" }]),
    ).toBe("::error file=data/roles/a.yaml,line=3::bad%0Athing 100%25");
  });
});
