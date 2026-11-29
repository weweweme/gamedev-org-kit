import { describe, expect, it } from "vitest";
import { MemoryStorage } from "./storage";

describe("MemoryStorage", () => {
  it("saves, loads, lists, and removes files", async () => {
    const storage = new MemoryStorage();

    await storage.save({ path: "orgs/team.yaml", content: "id: team" });
    await storage.save({ path: "roles/pm.yaml", content: "id: pm" });

    expect(await storage.list()).toEqual(["orgs/team.yaml", "roles/pm.yaml"]);
    expect(await storage.list("orgs/")).toEqual(["orgs/team.yaml"]);

    const loaded = await storage.load("orgs/team.yaml");
    expect(loaded?.content).toBe("id: team");
    expect(loaded?.updatedAt).toBeTypeOf("number");

    await storage.remove("orgs/team.yaml");
    expect(await storage.load("orgs/team.yaml")).toBeUndefined();
  });

  it("returns copies so callers cannot mutate stored state", async () => {
    const storage = new MemoryStorage();
    await storage.save({ path: "a.yaml", content: "before" });

    const loaded = await storage.load("a.yaml");
    if (loaded) loaded.content = "after";

    expect((await storage.load("a.yaml"))?.content).toBe("before");
  });
});
