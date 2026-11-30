import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { fitProcessToOrg, phaseHeadcounts } from "./process-fit";

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "art",
  summary: { ko: id },
  ...extra,
});

const rolesById = new Map(
  [
    role("design-team", { isGroup: true, discipline: "design" }),
    role("system-designer", { memberOf: "design-team", discipline: "design" }),
    role("combat-designer", { memberOf: "design-team", discipline: "design" }),
    role("vfx-team", { isGroup: true }),
    role("vfx-artist", { memberOf: "vfx-team" }),
    role("technical-artist", { discipline: "tech-art" }),
    role("producer", { discipline: "leadership" }),
    role("qa-tester", { discipline: "qa" }),
  ].map((r) => [r.id, r]),
);

const org: Org = {
  schemaVersion: 1,
  id: "small",
  name: { ko: "small" },
  nodes: [
    {
      id: "pd",
      role: "producer",
      level: "simple",
      children: [
        {
          id: "design",
          role: "design-team",
          level: "simple",
          children: [
            {
              id: "designer",
              role: "system-designer",
              level: "detailed",
              label: { ko: "기획 전반" },
              headcount: 3,
            },
          ],
        },
      ],
    },
    { id: "qa", role: "qa-tester", level: "simple", optional: true },
  ],
};

const process: Process = {
  schemaVersion: 1,
  id: "p",
  name: { ko: "p" },
  summary: { ko: "p" },
  style: "iterative",
  phases: [
    {
      id: "slice",
      name: { ko: "slice" },
      goal: { ko: "slice" },
      roles: [
        { role: "producer", involvement: "lead" },
        { role: "system-designer", involvement: "core" },
        { role: "combat-designer", involvement: "core" },
        { role: "technical-artist", involvement: "core" },
        { role: "vfx-artist", involvement: "core" },
        { role: "qa-tester", involvement: "support" },
      ],
    },
    { id: "empty", name: { ko: "e" }, goal: { ko: "e" } },
  ],
};

describe("fitProcessToOrg", () => {
  const fit = fitProcessToOrg(process, org, rolesById);
  const slice = fit.phases[0];
  const status = (roleId: string) => slice?.roles.find((r) => r.roleId === roleId);

  it("marks roles present in the chart as covered", () => {
    expect(status("producer")?.status).toBe("covered");
    expect(status("producer")?.holders.map((h) => h.nodeId)).toEqual(["pd"]);
  });

  it("marks roles whose team has someone as shared, listing teammates", () => {
    expect(status("combat-designer")?.status).toBe("shared");
    expect(status("combat-designer")?.teammates.map((t) => t.nodeId)).toEqual([
      "design",
      "designer",
    ]);
    expect(status("combat-designer")?.teammates[1]?.label).toEqual({ ko: "기획 전반" });
  });

  it("marks roles with no holder and no team presence as missing", () => {
    expect(status("technical-artist")?.status).toBe("missing");
    expect(status("vfx-artist")?.status).toBe("missing");
  });

  it("flags covered roles held only by optional nodes", () => {
    expect(status("qa-tester")).toMatchObject({ status: "covered", optionalOnly: true });
    expect(status("producer")?.optionalOnly).toBe(false);
  });

  it("counts per phase and handles phases without roles", () => {
    expect(slice?.counts).toEqual({ total: 6, covered: 3, shared: 1, missing: 2 });
    expect(fit.phases[1]?.counts).toEqual({ total: 0, covered: 0, shared: 0, missing: 0 });
  });

  it("summarizes missing and shared roles across phases", () => {
    expect(fit.missingRoles).toEqual(["technical-artist", "vfx-artist"]);
    expect(fit.sharedRoles).toEqual(["combat-designer"]);
  });
});

describe("alsoCovers (several hats)", () => {
  const solo: Org = {
    schemaVersion: 1,
    id: "solo",
    name: { ko: "solo" },
    nodes: [
      {
        id: "me",
        role: "producer",
        level: "simple",
        headcount: 1,
        alsoCovers: ["system-designer", "technical-artist", "vfx-artist"],
      },
    ],
  };
  const fit = fitProcessToOrg(process, solo, rolesById);
  const slice = fit.phases[0];
  const of = (id: string) => slice?.roles.find((r) => r.roleId === id);

  it("counts covered roles, marking the extra hats", () => {
    expect(of("producer")).toMatchObject({ status: "covered" });
    expect(of("producer")?.holders[0]?.extraHat).toBeUndefined();
    expect(of("technical-artist")).toMatchObject({ status: "covered" });
    expect(of("technical-artist")?.holders[0]).toMatchObject({ nodeId: "me", extraHat: true });
    // The system-designer hat puts the solo dev in the design team, so combat design is shared.
    expect(of("combat-designer")?.status).toBe("shared");
    expect(of("qa-tester")?.status).toBe("missing");
  });

  it("counts the one person once per phase", () => {
    const [counts] = phaseHeadcounts(fit, rolesById);
    expect(counts?.total).toBe(1);
  });
});

describe("phaseHeadcounts", () => {
  const [slice, empty] = phaseHeadcounts(fitProcessToOrg(process, org, rolesById), rolesById);

  it("sums people on holder nodes, counting nodes without headcount as one", () => {
    // producer 1 (estimated) + system designer 3; shared/missing add nobody
    expect(slice).toMatchObject({ total: 4, estimatedNodes: 2 });
  });

  it("counts optional nodes apart from the core team", () => {
    // qa 1 (estimated) sits on an optional node
    expect(slice?.optional).toBe(1);
  });

  it("splits by involvement and discipline", () => {
    expect(slice?.byInvolvement).toEqual({ lead: 1, core: 3, support: 0 });
    expect(slice?.byDiscipline).toEqual({ leadership: 1, design: 3 });
  });

  it("returns zero for phases without roles", () => {
    expect(empty).toMatchObject({ total: 0, optional: 0, estimatedNodes: 0 });
  });
});

describe("with repository data", () => {
  const dataDir = join(import.meta.dirname, "..", "..", "..", "data");
  const load = <T>(path: string) => parse(readFileSync(join(dataDir, path), "utf8")) as T;
  const roleIds = [
    "producer",
    "system-designer",
    "combat-designer",
    "design-team",
    "client-programmer",
    "character-modeler",
    "animator",
    "vfx-artist",
    "vfx-team",
    "level-designer",
    "technical-artist",
    "project-manager",
    "pm-team",
    "qa-tester",
    "art-director",
    "art-team",
    "character-team",
    "animation-team",
    "background-team",
  ];
  const repoRoles = new Map(roleIds.map((id) => [id, load<Role>(`roles/${id}.yaml`)]));

  it("indie team × milestone: TA and VFX are gaps, combat design is shared", () => {
    const fit = fitProcessToOrg(
      load<Process>("processes/milestone.yaml"),
      load<Org>("orgs/indie.yaml"),
      repoRoles,
    );
    const slice = fit.phases.find((p) => p.phaseId === "vertical-slice");
    const of = (id: string) => slice?.roles.find((r) => r.roleId === id)?.status;
    expect(of("technical-artist")).toBe("missing");
    expect(of("vfx-artist")).toBe("missing");
    expect(of("combat-designer")).toBe("shared");
    expect(of("producer")).toBe("covered");
  });

  it("large studio × milestone: nothing missing", () => {
    const fit = fitProcessToOrg(
      load<Process>("processes/milestone.yaml"),
      load<Org>("orgs/large.yaml"),
      repoRoles,
    );
    expect(fit.phases.find((p) => p.phaseId === "vertical-slice")?.counts.missing).toBe(0);
  });
});
