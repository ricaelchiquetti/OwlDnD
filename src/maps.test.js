import { describe, it, expect } from "vitest";
import { extractMaps, fetchAdventures, fetchMaps, filterMaps, mapDpi, mapMime } from "./maps.js";

const IMG = "https://img.test/";
const image = (extra = {}) => ({ type: "image", imageType: "map", title: "Cragmaw Castle", href: { type: "internal", path: "adventure/LMoP/Cragmaw Castle (Player).webp" }, width: 2000, height: 1500, grid: { type: "square", size: 70, offsetX: 5, offsetY: 6, units: "feet" }, credit: "Mike Schley", ...extra });
const adventureFile = { adventureData: [{ id: "LMoP", data: [{ type: "section", entries: [image(), { type: "entries", entries: [image({ title: "Deep", href: { type: "internal", path: "adventure/LMoP/Deep.png" }, grid: undefined })] }] }] }] };

describe("extractMaps", () => {
  it("CA3 finds map images at any depth and keeps their metadata", () => {
    const maps = extractMaps(adventureFile, "LMoP", IMG);
    expect(maps.map((m) => m.title)).toEqual(["Cragmaw Castle", "Deep"]);
    expect(maps[0]).toMatchObject({ source: "LMoP", width: 2000, height: 1500, credit: "Mike Schley", grid: { type: "square", size: 70, offsetX: 5, offsetY: 6, units: "feet" } });
    expect(maps[1].grid).toBeNull();
  });

  it("CA3 ignores images that are not maps and hrefs that are not internal", () => {
    const file = { adventureData: [{ data: [image(), image({ imageType: "mapPlayer" }), image({ imageType: undefined }), image({ href: { type: "external", url: "https://x.test/a.png" } }), { type: "image", imageType: "map", title: "no href" }] }] };
    expect(extractMaps(file, "X", IMG)).toHaveLength(1);
  });

  it("CA4 builds the url from the image base with each path segment encoded", () => {
    expect(extractMaps({ adventureData: [{ data: [image()] }] }, "LMoP", IMG)[0].url).toBe("https://img.test/adventure/LMoP/Cragmaw%20Castle%20(Player).webp");
  });
});

describe("extractMaps: player versions", () => {
  const parent = image({ id: "p1", title: "Hideout" });
  const player = (extra = {}) => ({ type: "image", imageType: "mapPlayer", title: "Player Version", href: { type: "internal", path: "adventure/LMoP/Hideout (Player).webp" }, width: 1000, height: 800, grid: { type: "square", size: 50 }, mapParent: { id: "p1" }, ...extra });
  const extract = (...nodes) => extractMaps({ adventureData: [{ data: nodes }] }, "LMoP", IMG);

  it("CA14 a player version attaches to its map by mapParent.id, without becoming a map of its own", () => {
    const maps = extract(parent, player());
    expect(maps).toHaveLength(1);
    expect(maps[0].title).toBe("Hideout");
    expect(maps[0].player).toEqual({ url: "https://img.test/adventure/LMoP/Hideout%20(Player).webp", width: 1000, height: 800, grid: { type: "square", size: 50 } });
  });

  it("CA14 a map without a player version has player null; a player version without a known parent is dropped", () => {
    expect(extract(parent)[0].player).toBeNull();
    expect(extract(parent, player({ mapParent: { id: "other" } }))).toHaveLength(1);
  });

  it("CA14 the player version can come before its map", () => {
    expect(extract(player(), parent)[0].player.width).toBe(1000);
  });
});

describe("mapDpi and mapMime", () => {
  it("CA5 a square grid gives its cell size; anything else gives null", () => {
    expect(mapDpi({ grid: { type: "square", size: 70 } })).toBe(70);
    expect(mapDpi({ grid: { type: "hexColsOdd", size: 264 } })).toBeNull();
    expect(mapDpi({ grid: null })).toBeNull();
    expect(mapDpi({ grid: { type: "square" } })).toBeNull();
  });

  it("derives the mime type from the file extension", () => {
    expect(mapMime("a/b.webp")).toBe("image/webp");
    expect(mapMime("a/b.PNG")).toBe("image/png");
    expect(mapMime("a/b.jpg")).toBe("image/jpeg");
  });
});

describe("fetching", () => {
  const files = {
    "https://x.test/data/adventures.json": { adventure: [{ id: "LMoP", name: "Lost Mine of Phandelver", storyline: "Starter Set" }, { id: "CoS", name: "Curse of Strahd" }] },
    "https://x.test/data/adventure/adventure-lmop.json": adventureFile,
    "https://x.test/data/adventure/adventure-cos.json": { adventureData: [{ data: [] }] },
  };
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return files[url] ? { ok: true, json: async () => files[url] } : { ok: false, json: async () => ({}) };
  };

  it("CA1 lists the adventures and rejects non-http urls before any request", async () => {
    expect(await fetchAdventures("https://x.test/data", fetcher)).toEqual([{ id: "LMoP", name: "Lost Mine of Phandelver" }, { id: "CoS", name: "Curse of Strahd" }]);
    calls.length = 0;
    await expect(fetchAdventures("ftp://x.test/data/", fetcher)).rejects.toThrow("Invalid URL");
    expect(calls).toEqual([]);
  });

  it("CA2 downloads only the chosen adventures, one request each", async () => {
    calls.length = 0;
    const maps = await fetchMaps("https://x.test/data/", IMG, ["LMoP"], fetcher);
    expect(maps).toHaveLength(2);
    expect(calls).toEqual(["https://x.test/data/adventure/adventure-lmop.json"]);
  });

  it("CA2 a failing download or a file without adventureData aborts with an error", async () => {
    await expect(fetchMaps("https://x.test/data/", IMG, ["NOPE"], fetcher)).rejects.toThrow("Download failed");
    const noData = async () => ({ ok: true, json: async () => ({}) });
    await expect(fetchMaps("https://x.test/data/", IMG, ["LMoP"], noData)).rejects.toThrow("No data in LMoP");
  });
});

describe("filterMaps", () => {
  const list = [
    { source: "LMoP", title: "Cragmaw Castle" }, { source: "LMoP", title: "Phandalin" }, { source: "CoS", title: "Castle Ravenloft" },
  ];
  const titles = (filter) => filterMaps(list, filter).map((m) => m.title);

  it("CA6 searches by title ignoring case and accents, and filters by adventure", () => {
    expect(titles({})).toHaveLength(3);
    expect(titles({ query: "CASTLE" })).toEqual(["Cragmaw Castle", "Castle Ravenloft"]);
    expect(titles({ query: "castle", source: "CoS" })).toEqual(["Castle Ravenloft"]);
  });
});
