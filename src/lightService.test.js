import { describe, it, expect, vi } from "vitest";
import { createLightService } from "./lightService.js";
import { LIGHT_KEY, Kind, localId } from "./light.js";

const GRID = { dpi: 150, feetPerCell: 5 };
const wall = (id, marker = { kind: Kind.WALL }) => ({
  id, type: "LINE", position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 }, startPosition: { x: 0, y: 0 }, endPosition: { x: 10, y: 0 }, metadata: { [LIGHT_KEY]: marker },
});

// Fakes only: a shared scene, a local scene, and the calls made on it.
function setup({ shared = [], canEdit = false } = {}) {
  const env = { shared, local: [], warned: [], calls: [] };
  const service = createLightService({
    readShared: async () => {
      if (env.failNext) {
        env.failNext = false;
        throw new Error("boom");
      }
      return env.shared;
    },
    readLocal: async () => env.local,
    readExplored: async () => env.explored ?? null,
    readVision: async () => env.vision ?? [],
    getGrid: async () => GRID,
    canEdit: async () => canEdit,
    local: {
      add: async (items) => { env.calls.push(["add", items.map((i) => i.id)]); env.local.push(...items); },
      update: async (items) => { env.calls.push(["update", items.map((i) => i.id)]); items.forEach((item) => (env.local = env.local.map((l) => (l.id === item.id ? item : l)))); },
      remove: async (ids) => { env.calls.push(["remove", ids]); env.local = env.local.filter((l) => !ids.includes(l.id)); },
    },
    warn: (ids) => env.warned.push(ids),
  });
  return { env, service };
}

describe("explored (CA-X4)", () => {
  const POINTS = [{ x: 100, y: 200, r: 40 }];
  it("creates a light per remembered point while enabled", async () => {
    const { env, service } = setup();
    env.explored = { enabled: true, points: POINTS };
    await service.sync();
    expect(env.local).toHaveLength(1);
    expect(env.local[0]).toMatchObject({ type: "LIGHT", lightType: "AUXILIARY" });
  });
  it("removes them when switched off or reset", async () => {
    const { env, service } = setup();
    env.explored = { enabled: true, points: POINTS };
    await service.sync();
    env.explored = { enabled: false, points: POINTS };
    await service.sync();
    expect(env.local).toEqual([]);
    env.explored = { enabled: true, points: POINTS };
    await service.sync();
    env.explored = { enabled: true, points: [] };
    await service.sync();
    expect(env.local).toEqual([]);
  });
  it("makes nothing when the scene has no memory", async () => {
    const { env, service } = setup();
    await service.sync();
    expect(env.local).toEqual([]);
  });
});

describe("vision (CA-V4, CA-V5)", () => {
  const eye = { id: "eye-1", type: "LIGHT", lightType: "PRIMARY", position: { x: 0, y: 0 }, attachedTo: "t", sourceRadius: 1, attenuationRadius: 150, falloff: 1 };
  it("also handles a grey effect: created, moved, removed", async () => {
    const { env, service } = setup();
    const grey = { id: "grey-1", type: "EFFECT", position: { x: 0, y: 0 }, attachedTo: "t", width: 100, height: 100, holes: [] };
    env.vision = [grey];
    await service.sync();
    env.vision = [{ ...grey, position: { x: 50, y: 0 } }];
    await service.sync();
    expect(env.calls.map(([call]) => call)).toEqual(["add", "update"]);
    env.vision = [{ ...grey, position: { x: 50, y: 0 }, holes: [{ x: 1, y: 2, radius: 3 }] }];
    await service.sync();
    expect(env.calls.map(([call]) => call)).toEqual(["add", "update", "update"]);
    env.vision = [];
    await service.sync();
    expect(env.local).toEqual([]);
  });
  it("creates the own-vision lights it is given and removes them when they go", async () => {
    const { env, service } = setup();
    env.vision = [eye];
    await service.sync();
    expect(env.local.map((i) => i.id)).toEqual(["eye-1"]);
    env.vision = [];
    await service.sync();
    expect(env.local).toEqual([]);
  });
});

describe("sync", () => {
  it("CA1 creates the local items for the shared markers", async () => {
    const { env, service } = setup({ shared: [wall("a")] });
    await service.sync();
    expect(env.local.map((i) => i.id)).toEqual([localId("a")]);
  });

  it("CA6 syncing twice changes nothing the second time", async () => {
    const { env, service } = setup({ shared: [wall("a")] });
    await service.sync();
    env.calls.length = 0;
    await service.sync();
    expect(env.calls).toEqual([]);
  });

  it("CA2 opening a door removes its local wall and closing it brings it back", async () => {
    const { env, service } = setup({ shared: [wall("d", { kind: Kind.DOOR, open: false })] });
    await service.sync();
    env.shared = [wall("d", { kind: Kind.DOOR, open: true })];
    await service.sync();
    expect(env.local).toEqual([]);
    env.shared = [wall("d", { kind: Kind.DOOR, open: false })];
    await service.sync();
    expect(env.local.map((i) => i.id)).toEqual([localId("d")]);
  });

  it("CA6 removes the local item when the shared one is gone", async () => {
    const { env, service } = setup({ shared: [wall("a")] });
    await service.sync();
    env.shared = [];
    await service.sync();
    expect(env.local).toEqual([]);
  });

  it("CA8 warns once about invalid markers and still syncs the valid ones", async () => {
    const { env, service } = setup({ shared: [wall("bad", { kind: "tree" }), wall("ok")] });
    await service.sync();
    await service.sync();
    expect(env.local.map((i) => i.id)).toEqual([localId("ok")]);
    expect(env.warned).toEqual([["bad"]]);
  });

  it("runs one sync at a time, in order", async () => {
    const order = [];
    const { env } = setup({ shared: [wall("a")] });
    const read = vi.fn(async () => {
      order.push("start");
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push("end");
      return env.shared;
    });
    const slow = createLightService({ readShared: read, readLocal: async () => [], getGrid: async () => GRID, canEdit: async () => false, local: { add: async () => {}, update: async () => {}, remove: async () => {} }, warn: () => {} });
    await Promise.all([slow.sync(), slow.sync()]);
    expect(order).toEqual(["start", "end", "start", "end"]);
  });

  it("a failed sync does not block the next one", async () => {
    const { env, service } = setup({ shared: [wall("a")] });
    env.failNext = true;
    await expect(service.sync()).resolves.toBeUndefined();
    await service.sync();
    expect(env.local.map((i) => i.id)).toEqual([localId("a")]);
  });
});

describe("door handles", () => {
  const door = (id, open) => wall(id, { kind: Kind.DOOR, open });
  it("the GM gets a handle for each door, a player does not", async () => {
    const gm = setup({ shared: [door("d", false)], canEdit: true });
    const player = setup({ shared: [door("d", false)], canEdit: false });
    await gm.service.sync();
    await player.service.sync();
    expect(gm.env.local.map((i) => i.type)).toEqual(["WALL", "HANDLE"]);
    expect(player.env.local.map((i) => i.type)).toEqual(["WALL"]);
  });
  it("opening the door updates the handle in place and drops the wall", async () => {
    const { env, service } = setup({ shared: [door("d", false)], canEdit: true });
    await service.sync();
    env.shared = [door("d", true)];
    env.calls.length = 0;
    await service.sync();
    expect(env.calls).toEqual([["remove", [localId("d")]], ["update", [localId("d", "handle")]]]);
  });
});
