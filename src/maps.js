import { normalizeBase, getJson, fold } from "./codex.js";

const MIME_BY_EXTENSION = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };
const SQUARE_GRID = "square";

export const mapMime = (path) => MIME_BY_EXTENSION[path.split(".").pop().toLowerCase()] ?? "image/webp";

const encodePath = (path) => path.split("/").map(encodeURIComponent).join("/");

// ponytail: only square grids get a scale; hex and gridless maps are added unscaled
export const mapDpi = ({ grid }) => (grid?.type === SQUARE_GRID && grid.size ? grid.size : null);

const MAP = "map";
const PLAYER_MAP = "mapPlayer";

function* mapImages(node) {
  if (Array.isArray(node)) {
    for (const child of node) yield* mapImages(child);
  } else if (node && typeof node === "object") {
    if (node.type === "image" && [MAP, PLAYER_MAP].includes(node.imageType) && node.href?.type === "internal") yield node;
    for (const child of Object.values(node)) yield* mapImages(child);
  }
}

const imageFields = (node, imgBaseUrl) => ({
  url: `${normalizeBase(imgBaseUrl)}${encodePath(node.href.path)}`,
  width: node.width ?? 0,
  height: node.height ?? 0,
  grid: node.grid ?? null,
});

// The file is { adventureData: [{ id, source, data: [...] }] }. A "mapPlayer" image is the same map without secrets
// and traps, linked to the GM map by mapParent.id; it becomes that map's `player` instead of a map of its own.
export function extractMaps(file, source, imgBaseUrl) {
  const nodes = [...mapImages(file.adventureData)];
  const players = new Map(nodes.filter((node) => node.imageType === PLAYER_MAP && node.mapParent?.id).map((node) => [node.mapParent.id, node]));
  return nodes.filter((node) => node.imageType === MAP).map((node) => ({
    source,
    title: node.title ?? "",
    ...imageFields(node, imgBaseUrl),
    credit: node.credit ?? "",
    player: players.has(node.id) ? imageFields(players.get(node.id), imgBaseUrl) : null,
  }));
}

export async function fetchAdventures(baseUrl, fetcher = (url) => fetch(url)) {
  const { adventure } = await getJson(`${normalizeBase(baseUrl)}adventures.json`, fetcher);
  return adventure.map(({ id, name }) => ({ id, name }));
}

export async function fetchMaps(baseUrl, imgBaseUrl, ids, fetcher = (url) => fetch(url)) {
  const base = normalizeBase(baseUrl);
  const perAdventure = await Promise.all(ids.map(async (id) => {
    const file = await getJson(`${base}adventure/adventure-${id.toLowerCase()}.json`, fetcher);
    if (!Array.isArray(file.adventureData)) throw new Error(`No data in ${id}`);
    return extractMaps(file, id, imgBaseUrl);
  }));
  return perAdventure.flat();
}

export const filterMaps = (list, { query = "", source } = {}) => {
  const needle = fold(query.trim());
  return list.filter((map) => (!source || map.source === source) && fold(map.title).includes(needle));
};
