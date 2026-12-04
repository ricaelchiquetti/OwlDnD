import { describe, it, expect, vi } from "vitest";
import { createSheetsService } from "./sheetsService.js";

const CONFIG = { url: "https://abc.supabase.co", anonKey: "sb_publishable_x" };
const withDb = { "owldnd/db": CONFIG };

// Fakes only: no Owlbear SDK, no network, no module reset.
function setup({ role = "GM" } = {}) {
  const env = { sheets: {}, dbStates: [], notified: [], roomPatches: [], failing: false, rows: {}, order: [] };
  const db = {
    load: vi.fn(async () => (env.failing ? Promise.reject(new Error("down")) : { ...env.rows })),
    get: vi.fn(async (id) => env.rows[id] ?? null),
    save: vi.fn(async (id, sheet) => {
      if (env.failing) throw new Error("down");
      env.rows[id] = sheet;
    }),
    remove: vi.fn(async (id) => delete env.rows[id]),
  };
  const createDb = vi.fn(() => db);
  const service = createSheetsService({
    getRoomId: () => "room-1",
    setRoomMetadata: async (patch) => env.roomPatches.push(patch),
    createDb,
    getUser: () => ({ role }),
    getSheets: () => env.sheets,
    setSheets: (next) => (env.sheets = next),
    setDbState: (state) => env.dbStates.push(state),
    notify: (code) => env.notified.push(code),
  });
  return { env, db, createDb, service };
}

describe("save", () => {
  it("CA3 a failed save keeps the sheet pending, notifies and rethrows; retry saves it again and clears the error", async () => {
    const { env, service, db } = setup();
    await service.onMetadata(withDb);
    env.failing = true;
    await expect(service.save("s1", { name: "Ana" })).rejects.toThrow("down");
    expect(env.notified).toHaveLength(1);
    expect(env.dbStates.at(-1).error).not.toBeNull();

    env.failing = false;
    await service.retry();
    expect(db.save).toHaveBeenLastCalledWith("s1", { name: "Ana" });
    expect(env.dbStates.at(-1).error).toBeNull();
  });

  it("without a database it writes the sheet to the room metadata", async () => {
    const { env, service } = setup();
    await service.onMetadata({});
    await service.save("s1", { name: "Ana" });
    expect(env.roomPatches).toEqual([{ "owldnd/sheet/s1": { name: "Ana" } }]);
  });
});

describe("onMetadata", () => {
  it("CA3 handles concurrent changes one at a time, in order", async () => {
    const { env, service, db } = setup();
    const seen = [];
    db.load.mockImplementation(async () => {
      seen.push("start");
      await new Promise((resolve) => setTimeout(resolve, 10));
      seen.push("end");
      return {};
    });
    const first = service.onMetadata(withDb);
    const second = service.onMetadata({ "owldnd/db": { ...CONFIG, anonKey: "sb_publishable_y" } });
    await Promise.all([first, second]);
    expect(seen).toEqual(["start", "end", "start", "end"]);
    expect(env.dbStates.at(-1).mode).toBe("database");
  });

  it("migrates legacy sheets to the database, only for the GM", async () => {
    const legacy = { ...withDb, "owldnd/sheet/s1": { name: "Old" } };
    const gm = setup();
    await gm.service.onMetadata(legacy);
    expect(gm.db.save).toHaveBeenCalledWith("s1", { name: "Old" });
    expect(gm.env.roomPatches[0]).toMatchObject({ "owldnd/sheet/s1": undefined });

    const player = setup({ role: "PLAYER" });
    await player.service.onMetadata(legacy);
    expect(player.db.save).not.toHaveBeenCalled();
  });
});

describe("remove", () => {
  it("a database failure notifies and keeps the sheet", async () => {
    const { env, service, db } = setup();
    await service.onMetadata(withDb);
    db.remove.mockRejectedValueOnce(new Error("down"));
    await expect(service.remove("s1")).rejects.toThrow("down");
    expect(env.notified).toHaveLength(1);
  });
});

describe("isolation", () => {
  it("CA3 two instances do not share state", async () => {
    const a = setup();
    const b = setup();
    await a.service.onMetadata(withDb);
    await b.service.onMetadata({});
    expect(a.env.dbStates.at(-1).mode).toBe("database");
    expect(b.env.dbStates.at(-1).mode).toBe("metadata");
  });
});
