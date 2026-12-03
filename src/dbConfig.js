import { SheetsDbError } from "./sheetsDb.js";

// The GM saves the Supabase address and public key in the room metadata, so every player uses the same database.
export const DB_CONFIG_KEY = "owldnd/db";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const REST_SUFFIX = /\/rest\/v1\/?$/;
const SECRET_PREFIX = "sb_secret_";
const SERVICE_ROLE = "service_role";
const UNAUTHORIZED = new Set([401, 403]);
const NOT_FOUND = 404;

function cleanUrl(text) {
  let url;
  try {
    url = new URL(String(text ?? "").trim());
  } catch {
    return null;
  }
  const secure = url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  return secure ? url.href.replace(/\/+$/, "").replace(REST_SUFFIX, "") : null;
}

// A legacy Supabase key is a JWT whose payload says which role it grants; an unreadable one is treated as not secret.
function jwtRole(key) {
  try {
    const payload = key.split(".")[1];
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role;
  } catch {
    return null;
  }
}

const isSecretKey = (key) => key.startsWith(SECRET_PREFIX) || jwtRole(key) === SERVICE_ROLE;

// The value is visible to everyone in the room, so only the public (anon/publishable) key is accepted.
export function parseDbConfig({ url, anonKey }) {
  const cleanedUrl = cleanUrl(url);
  if (!cleanedUrl) return { ok: false, error: "invalidUrl" };
  const key = String(anonKey ?? "").trim();
  if (!key) return { ok: false, error: "missingKey" };
  if (isSecretKey(key)) return { ok: false, error: "secretKey" };
  return { ok: true, config: { url: cleanedUrl, anonKey: key } };
}

export function readDbConfig(metadata) {
  const result = parseDbConfig(metadata?.[DB_CONFIG_KEY] ?? {});
  return result.ok ? result.config : null;
}

// What went wrong, as a message code (db.<code> in i18n).
export function describeDbError(error) {
  if (!(error instanceof SheetsDbError)) return "unavailable";
  if (UNAUTHORIZED.has(error.status)) return "keyRejected";
  return error.status === NOT_FOUND ? "tableMissing" : "unavailable";
}
