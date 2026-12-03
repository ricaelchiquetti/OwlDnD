import { describe, it, expect } from "vitest";
import { DB_CONFIG_KEY, parseDbConfig, readDbConfig, describeDbError } from "./dbConfig.js";
import { SheetsDbError } from "./sheetsDb.js";

const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
const parse = (url, anonKey) => parseDbConfig({ url, anonKey });

describe("parseDbConfig: url", () => {
  it("CA13 trims, drops the trailing slash and a pasted /rest/v1", () => {
    expect(parse("  https://abc.supabase.co/  ", "key").config.url).toBe("https://abc.supabase.co");
    expect(parse("https://abc.supabase.co/rest/v1/", "key").config.url).toBe("https://abc.supabase.co");
  });

  it("requires https, except http for localhost and 127.0.0.1", () => {
    expect(parse("http://abc.supabase.co", "key")).toEqual({ ok: false, error: "invalidUrl" });
    expect(parse("ftp://abc.supabase.co", "key").error).toBe("invalidUrl");
    expect(parse("not a url", "key").error).toBe("invalidUrl");
    expect(parse("", "key").error).toBe("invalidUrl");
    expect(parse("http://localhost:54321", "key").ok).toBe(true);
    expect(parse("http://127.0.0.1:54321", "key").ok).toBe(true);
  });
});

describe("parseDbConfig: key", () => {
  const url = "https://abc.supabase.co";

  it("requires a non-empty key and trims it", () => {
    expect(parse(url, "   ")).toEqual({ ok: false, error: "missingKey" });
    expect(parse(url, "  abc  ").config.anonKey).toBe("abc");
  });

  it("CA16 accepts the anon jwt and the publishable key", () => {
    expect(parse(url, jwt("anon")).ok).toBe(true);
    expect(parse(url, "sb_publishable_abc123").ok).toBe(true);
  });

  it("CA16 refuses the service_role jwt and the secret key", () => {
    expect(parse(url, jwt("service_role"))).toEqual({ ok: false, error: "secretKey" });
    expect(parse(url, "sb_secret_abc123")).toEqual({ ok: false, error: "secretKey" });
  });

  it("a malformed jwt is not mistaken for a secret one", () => {
    expect(parse(url, "aaa.!!!.ccc").ok).toBe(true);
  });
});

describe("readDbConfig", () => {
  it("CA10 reads the validated config from the room metadata, or null", () => {
    expect(DB_CONFIG_KEY).toBe("owldnd/db");
    expect(readDbConfig({ [DB_CONFIG_KEY]: { url: "https://abc.supabase.co/", anonKey: "k" } })).toEqual({ url: "https://abc.supabase.co", anonKey: "k" });
    expect(readDbConfig({})).toBeNull();
    expect(readDbConfig(undefined)).toBeNull();
  });

  it("CA16 a secret key found in the room is not used", () => {
    expect(readDbConfig({ [DB_CONFIG_KEY]: { url: "https://abc.supabase.co", anonKey: "sb_secret_x" } })).toBeNull();
  });
});

describe("describeDbError", () => {
  it("CA14 maps the failure to a message code", () => {
    expect(describeDbError(new SheetsDbError("x", 401))).toBe("keyRejected");
    expect(describeDbError(new SheetsDbError("x", 403))).toBe("keyRejected");
    expect(describeDbError(new SheetsDbError("x", 404))).toBe("tableMissing");
    expect(describeDbError(new SheetsDbError("x", 503))).toBe("unavailable");
    expect(describeDbError(new SheetsDbError("x", undefined))).toBe("unavailable");
    expect(describeDbError(new Error("boom"))).toBe("unavailable");
  });
});
