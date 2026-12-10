import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  DATA_SOURCE_DELETE_MODES,
  DATA_SOURCE_DELETE_PHRASES,
  canDeleteDataSource,
  foreignFeedCount,
  isDataSourceDeleteMode,
  secretaryCommitteeIds,
  secretaryDeleteBlocked,
} from "../lib/kpi/dataSources.ts";

// Deleting from a data source: who may, which modes exist, and the order the
// route works in (entries → feed clean-up → links/columns → source).

const source = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

test("an admin may delete any data source, with or without a recorded creator", () => {
  assert.equal(canDeleteDataSource("admin", "fac-001", "fac-099"), true);
  assert.equal(canDeleteDataSource("admin", "fac-001", null), true);
});

test("the creator may delete their own data source, whatever their role", () => {
  for (const role of ["committee", "reviewer", "viewer"]) {
    assert.equal(canDeleteDataSource(role, "fac-022", "fac-022"), true, role);
  }
});

test("nobody else may delete; a source with no creator is admin- and secretary-only", () => {
  assert.equal(canDeleteDataSource("committee", "fac-022", "fac-045"), false);
  assert.equal(canDeleteDataSource("committee", "fac-022", null), false);
  assert.equal(canDeleteDataSource("committee", null, null), false);
  assert.equal(canDeleteDataSource("committee", "", ""), false);
  assert.equal(canDeleteDataSource(null, "fac-022", "fac-045"), false);
});

test("the source committee's secretary may delete, with the committee app role only", () => {
  assert.equal(canDeleteDataSource("committee", "fac-045", "fac-099", true), true);
  assert.equal(canDeleteDataSource("committee", "fac-045", null, true), true);
  // The secretary flag never stands in for the role.
  assert.equal(canDeleteDataSource("reviewer", "fac-045", "fac-099", true), false);
  assert.equal(canDeleteDataSource("viewer", "fac-045", null, true), false);
});

test("a secretary may not remove what feeds another committee", () => {
  assert.equal(secretaryDeleteBlocked("data", 3), false, "only data stays open");
  assert.equal(secretaryDeleteBlocked("structure", 1), true);
  assert.equal(secretaryDeleteBlocked("all", 1), true);
  assert.equal(secretaryDeleteBlocked("structure", 0), false);
  assert.equal(secretaryDeleteBlocked("all", 0), false);
});

test("foreign feeds: links with mappings to a committee outside one's own", () => {
  const links = [
    { mappings: [{}], targetCommitteeId: "cmt-a" }, // own
    { mappings: [{}], targetCommitteeId: "cmt-b" }, // foreign
    { mappings: [], targetCommitteeId: "cmt-b" }, // evidence only: feeds nothing
    { mappings: [{}], targetCommitteeId: null }, // unassigned counts as outside
  ];
  assert.equal(foreignFeedCount(links, ["cmt-a"]), 2);
  assert.equal(foreignFeedCount(links, ["cmt-a", "cmt-b"]), 1);
  assert.equal(foreignFeedCount([], ["cmt-a"]), 0);
});

test("secretary committees: Committee and Secretary positions, committee role only", () => {
  const memberships = [
    { facultyId: "fac-045", committeeId: "cmt-a", position: "Committee and Secretary" },
    { facultyId: "fac-045", committeeId: "cmt-b", position: "Committee" },
    { facultyId: "fac-045", committeeId: "cmt-c", position: "Committee and Secretary" },
    { facultyId: "fac-016", committeeId: "cmt-d", position: "Committee and Secretary" },
  ];
  assert.deepEqual(secretaryCommitteeIds("committee", memberships, "fac-045"), ["cmt-a", "cmt-c"]);
  assert.deepEqual(secretaryCommitteeIds("reviewer", memberships, "fac-045"), []);
  assert.deepEqual(secretaryCommitteeIds("admin", memberships, "fac-045"), []);
  assert.deepEqual(secretaryCommitteeIds("committee", memberships, null), []);
});

test("create and edit check the secretary rule instead of configure_kpis", () => {
  const list = source("../app/api/data-sources/route.ts");
  const post = list.slice(list.indexOf("export async function POST"));
  assert.doesNotMatch(post, /requirePermission\("configure_kpis"\)/);
  assert.match(post, /isSecretaryOf\(pool, actor\.facultyId, actor\.role, b\.committeeId\)/);

  const one = source("../app/api/data-sources/[id]/route.ts");
  const patch = one.slice(one.indexOf("export async function PATCH"), one.indexOf("export async function DELETE"));
  assert.doesNotMatch(patch, /requirePermission\("configure_kpis"\)/);
  assert.match(patch, /checkSourceManagerAccess\(pool, source, actor\.facultyId, actor\.role\)/);
  // A secretary moving the source must be secretary of the target committee too.
  assert.match(patch, /isSecretaryOf\(pool, actor\.facultyId, actor\.role, body\.committeeId\)/);
});

test("three delete modes, each with its own phrase", () => {
  assert.deepEqual(DATA_SOURCE_DELETE_MODES, ["data", "structure", "all"]);
  assert.deepEqual(DATA_SOURCE_DELETE_PHRASES, {
    data: "DELETE DATA",
    structure: "DELETE DATA AND COLUMNS",
    all: "DELETE THIS DS",
  });
  const phrases = Object.values(DATA_SOURCE_DELETE_PHRASES);
  assert.equal(new Set(phrases).size, phrases.length, "phrases are distinct");
  for (const m of DATA_SOURCE_DELETE_MODES) assert.ok(isDataSourceDeleteMode(m));
  for (const bad of ["", "ALL", "columns", null, undefined, 1]) {
    assert.equal(isDataSourceDeleteMode(bad), false, String(bad));
  }
});

test("the DELETE route checks the creator rule and clears fed values before removing links", () => {
  const src = source("../app/api/data-sources/[id]/route.ts");
  const del = src.slice(src.indexOf("export async function DELETE"));
  assert.match(del, /canDeleteDataSource\(actor\.role, actor\.facultyId, createdBy, isSecretary\)/);
  assert.doesNotMatch(del, /requirePermission\("configure_kpis"\)/);
  // The foreign-feed guard runs before anything is deleted.
  assert.ok(
    del.search(/secretaryDeleteBlocked\(mode, foreign\.length\)/) <
      del.search(/DELETE FROM data_source_entry/),
    "the secretary guard comes before the first delete",
  );

  const at = (re) => {
    const i = del.search(re);
    assert.ok(i >= 0, `missing ${re}`);
    return i;
  };
  const entries = at(/DELETE FROM data_source_entry/);
  const feed = at(/feedFromDataSource\(conn, id\)/);
  const links = at(/DELETE FROM data_source_link/);
  const columns = at(/DELETE FROM data_source_column/);
  const whole = at(/DELETE FROM data_source WHERE id/);
  assert.ok(entries < feed, "entries are removed before the feed runs");
  assert.ok(feed < links, "the feed runs while the links still exist");
  assert.ok(links < whole && columns < whole, "the source goes last");
});
