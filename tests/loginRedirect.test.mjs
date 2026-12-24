import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appPath, loginRedirectTarget } from "../lib/auth/loginRedirect.ts";

const ORIGIN = "https://mis-healthsci.mfu.ac.th";
const target = (pathname, search = "", basePath = "/SHSKPIs") =>
  loginRedirectTarget({ pathname, search, origin: ORIGIN, basePath });

test("appPath strips the basePath only as a whole leading segment", () => {
  assert.equal(appPath("/SHSKPIs/kpi-management", "/SHSKPIs"), "/kpi-management");
  assert.equal(appPath("/SHSKPIs", "/SHSKPIs"), "/");
  assert.equal(appPath("/kpi-management", "/SHSKPIs"), "/kpi-management");
  assert.equal(appPath("/SHSKPIsX/a", "/SHSKPIs"), "/SHSKPIsX/a");
  assert.equal(appPath("/a", ""), "/a");
});

test("an expired page goes to the app's login, with or without basePath on the path", () => {
  // With AUTH_URL set, the Auth.js wrapper hands middleware "/SHSKPIs/…".
  for (const p of ["/SHSKPIs/kpi-management/library/1", "/kpi-management/library/1"]) {
    const t = target(p);
    assert.equal(t.kind, "page");
    assert.equal(t.url.origin + t.url.pathname, `${ORIGIN}/SHSKPIs/login`);
    assert.equal(t.url.searchParams.get("callbackUrl"), "/kpi-management/library/1");
  }
});

test("the query string is kept in the callback", () => {
  const t = target("/SHSKPIs/performance-approvals", "?year=2569&q=Q2");
  assert.equal(t.url.searchParams.get("callbackUrl"), "/performance-approvals?year=2569&q=Q2");
});

test("the root and login paths get no callback", () => {
  for (const p of ["/SHSKPIs", "/SHSKPIs/", "/", "/SHSKPIs/login"]) {
    const t = target(p);
    assert.equal(t.kind, "page");
    assert.equal(t.url.search, "", p);
  }
});

test("API calls are answered 401, with or without basePath on the path", () => {
  for (const p of ["/SHSKPIs/api/perf-kpis/1/progress", "/api/perf-kpis/1/progress", "/SHSKPIs/api"]) {
    assert.deepEqual(target(p), { kind: "api" }, p);
  }
});

test("local dev (no basePath) still works", () => {
  const t = target("/dashboard", "", "");
  assert.equal(t.url.pathname, "/login");
  assert.equal(t.url.searchParams.get("callbackUrl"), "/dashboard");
});

test("middleware uses BASE_PATH, never req.nextUrl.basePath", () => {
  const src = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
  const code = src.replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /nextUrl\.basePath/);
  assert.match(src, /import \{ BASE_PATH \} from "@\/lib\/basePath"/);
  assert.match(src, /loginRedirectTarget\(/);
});
