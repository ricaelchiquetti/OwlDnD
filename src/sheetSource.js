import OBR from "@owlbear-rodeo/sdk";
import { readSheets } from "./journal.js";
import { createSheetsDb } from "./sheetsDb.js";
import { readDbConfig } from "./dbConfig.js";
import { readRevs } from "./sheetRevs.js";

// For the background page, which has no sheets store: reads one sheet, from the database when the GM configured it,
// and reuses what it read until that sheet's revision marker changes.
const cache = new Map();
let cachedFor = null;

export async function readSheet(metadata, id) {
  const config = readDbConfig(metadata);
  const legacy = readSheets(metadata)[id];
  if (!config) return legacy;
  const signature = JSON.stringify(config);
  if (signature !== cachedFor) {
    cache.clear();
    cachedFor = signature;
  }
  const rev = readRevs(metadata)[id];
  if (cache.has(id) && cache.get(id).rev === rev) return cache.get(id).sheet;
  const sheet = (await createSheetsDb({ ...config, roomId: OBR.room.id }).get(id)) ?? legacy;
  cache.set(id, { rev, sheet });
  return sheet;
}
