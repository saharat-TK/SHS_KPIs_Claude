import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { signInEmail } from "../lib/auth/allowlist.ts";
import { can, ROLES } from "../lib/auth/can.ts";
import {
  availableActions,
  canEditDespiteApprovalLock,
  isApprovalDataLocked,
  isPersonInChargeOf,
  resolveStageRoles,
} from "../lib/kpi/approvalWorkflow.ts";
import { resolvePosition, resolveSystemRole } from "../lib/kpi/approvalServer.ts";

// One place that spells out who may do what, end to end: who gets in, what
// each app role (faculty.system_role) may do, and what each committee position
// (committee_memberships.position) may do in the approval chain. The finer
// edge cases live in authAllowlist, appRoles, sessionActor and
// approvalWorkflow; docs/authorization.md is the prose version of this file.

const source = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

// ── Who can sign in ──────────────────────────────────────────────────────────

test("sign-in: a verified address on the university domain passes the token checks", () => {
  assert.equal(
    signInEmail({ email: "  Saharat.Arr@MFU.ac.th ", email_verified: true }, "mfu.ac.th"),
    "saharat.arr@mfu.ac.th",
    "normalised to the form faculty.email is stored in",
  );
});

test("sign-in: Google must have verified the address, strictly", () => {
  // A truthy-but-not-true flag is not verification. Google sends a boolean.
  for (const email_verified of [false, undefined, null, "true", 1]) {
    assert.equal(
      signInEmail({ email: "a@mfu.ac.th", email_verified }, "mfu.ac.th"),
      null,
      `email_verified=${JSON.stringify(email_verified)}`,
    );
  }
});

test("sign-in: no profile or no usable email is refused", () => {
  assert.equal(signInEmail(null, "mfu.ac.th"), null);
  assert.equal(signInEmail(undefined, "mfu.ac.th"), null);
  assert.equal(signInEmail({ email_verified: true }, "mfu.ac.th"), null);
  assert.equal(signInEmail({ email: "nobody", email_verified: true }, "mfu.ac.th"), null);
});

test("sign-in: other domains, subdomains and look-alikes are refused", () => {
  for (const email of [
    "someone@gmail.com",
    "someone@lamduan.mfu.ac.th",
    "attacker@evil-mfu.ac.th",
    "attacker@mfu.ac.th.evil.com",
  ]) {
    assert.equal(signInEmail({ email, email_verified: true }, "mfu.ac.th"), null, email);
  }
});

test("sign-in: the roster lookup that follows only counts active faculty rows", () => {
  // auth.ts can't be imported without a database, so pin the query instead:
  // an mfu.ac.th address that is not an *active* faculty row gets nowhere,
  // and session.ts re-applies the same rule on every request.
  const authSrc = source("../lib/auth/auth.ts");
  assert.match(authSrc, /signInEmail\(profile, ALLOWED_DOMAIN\)/);
  assert.match(authSrc, /WHERE LOWER\(TRIM\(email\)\) = \? AND status = 'active'/);
  const sessionSrc = source("../lib/auth/session.ts");
  assert.match(sessionSrc, /LOWER\(TRIM\(f\.email\)\) = \? AND f\.status = 'active'/);
});

// ── Which requests reach a route without a session ───────────────────────────

/** The path pattern middleware.ts runs on, rebuilt from its source. Next.js
 *  matches it against the whole pathname (basePath already stripped). */
function middlewareMatcher() {
  const src = source("../middleware.ts");
  const literal = src.match(/matcher:\s*\[[^"]*"((?:[^"\\]|\\.)*)"/)[1];
  return new RegExp(`^${JSON.parse(`"${literal}"`)}$`);
}

test("middleware gates every page and API route behind a session", () => {
  const matcher = middlewareMatcher();
  for (const path of [
    "/",
    "/dashboard",
    "/kpi-management/performance/12",
    "/performance-approvals",
    "/faculty/management",
    "/api/perf-kpis/5/approval",
    "/api/faculty",
  ]) {
    assert.ok(matcher.test(path), `${path} should require a session`);
  }
});

test("middleware leaves the sign-in flow and static files alone", () => {
  const matcher = middlewareMatcher();
  for (const path of [
    "/login",
    "/api/auth/signin",
    "/api/auth/callback/google",
    "/_next/static/chunks/main.js",
    "/favicon.ico",
    "/images/logo.png",
  ]) {
    assert.equal(matcher.test(path), false, `${path} should be public`);
  }
});

test("the one app route under /api/auth checks the real signed-in admin itself", () => {
  // /api/auth/impersonate skips middleware with the rest of /api/auth, and is
  // exempt from apiGuards, so its own checks are the whole defence.
  const src = source("../app/api/auth/impersonate/route.ts");
  assert.match(src, /status = 'active'/);
  assert.match(src, /real\.role !== "admin"[\s\S]*status: 403/);
});

// ── What each app role may do ────────────────────────────────────────────────

const as = (role, committeeIds = []) => ({
  id: "fac-001",
  name: "Test Person",
  email: "test@mfu.ac.th",
  role,
  facultyId: "fac-001",
  committeeIds,
});

// The whole policy table from lib/auth/can.ts, written out by hand so a change
// to it has to be made twice, on purpose.
const ROLE_MATRIX = {
  admin: {
    view_dashboards: true,
    view_faculty: true,
    record_performance: true,
    submit_metrics: true,
    configure_kpis: true,
    manage_faculty: true,
  },
  reviewer: {
    view_dashboards: true,
    view_faculty: true,
    record_performance: true,
    submit_metrics: false,
    configure_kpis: false,
    manage_faculty: false,
  },
  committee: {
    view_dashboards: true,
    view_faculty: true,
    record_performance: true,
    submit_metrics: true,
    configure_kpis: false,
    manage_faculty: false,
  },
  viewer: {
    view_dashboards: true,
    view_faculty: true,
    record_performance: false,
    submit_metrics: false,
    configure_kpis: false,
    manage_faculty: false,
  },
};

test("each app role gets exactly the actions in the policy table", () => {
  assert.deepEqual(Object.keys(ROLE_MATRIX).sort(), [...ROLES].sort());
  for (const [role, actions] of Object.entries(ROLE_MATRIX)) {
    for (const [action, expected] of Object.entries(actions)) {
      assert.equal(can(as(role), action), expected, `${role} / ${action}`);
    }
  }
});

test("only submit_metrics is scoped to the person's own committees", () => {
  const member = as("committee", ["cmt-curriculum"]);
  const elsewhere = { committeeId: "cmt-research" };
  assert.equal(can(member, "submit_metrics", elsewhere), false);
  // The other actions a committee role holds are not committee-scoped.
  assert.ok(can(member, "record_performance", elsewhere));
  assert.ok(can(member, "view_dashboards", elsewhere));
});

// ── What each committee position may do in the approval chain ───────────────

const POSITIONS = [
  "Committee",
  "Committee and Secretary",
  "Committee Lead",
  "Counselor",
  "Counselor and Committee Lead",
  null,
];
const STATES = ["draft", "submitted", "returned", "forwarded", "approved"];

// Buttons each position sees, per state, on a KPI of their own committee.
const POSITION_ACTIONS = {
  Committee: { draft: ["submit"], returned: ["submit"] },
  "Committee and Secretary": { draft: ["submit"], returned: ["submit"] },
  "Committee Lead": { submitted: ["return", "forward"] },
  Counselor: { forwarded: ["approve", "reject"] },
  "Counselor and Committee Lead": {
    submitted: ["return", "forward"],
    forwarded: ["approve", "reject"],
  },
  null: {},
};

test("each committee position may take exactly its own step in the chain", () => {
  for (const position of POSITIONS) {
    const stages = resolveStageRoles(position, false);
    for (const state of STATES) {
      assert.deepEqual(
        availableActions(stages, state),
        POSITION_ACTIONS[String(position)][state] ?? [],
        `${position} while ${state}`,
      );
    }
  }
});

test("an admin adds reverse-from-approved to whatever their position allows", () => {
  for (const position of POSITIONS) {
    const stages = resolveStageRoles(position, true);
    for (const state of STATES) {
      const expected = [...(POSITION_ACTIONS[String(position)][state] ?? [])];
      if (state === "approved") expected.push("reverse");
      assert.deepEqual(availableActions(stages, state), expected, `admin ${position} / ${state}`);
    }
  }
});

test("a KPI's person in charge may also submit it, whatever their position", () => {
  for (const position of POSITIONS) {
    for (const isAdmin of [false, true]) {
      const stages = resolveStageRoles(position, isAdmin, true);
      for (const state of STATES) {
        const expected = [...(POSITION_ACTIONS[String(position)][state] ?? [])];
        if ((state === "draft" || state === "returned") && !expected.includes("submit")) {
          expected.unshift("submit");
        }
        if (isAdmin && state === "approved") expected.push("reverse");
        assert.deepEqual(
          availableActions(stages, state),
          expected,
          `person in charge, ${isAdmin ? "admin " : ""}${position} / ${state}`,
        );
      }
    }
  }
  // Submitting is all it adds: the locked-data exceptions stay with the reviewers.
  for (const state of STATES) {
    assert.equal(canEditDespiteApprovalLock(state, resolveStageRoles(null, false, true)), false);
  }
});

test("person in charge: both ids must be set and equal", () => {
  assert.equal(isPersonInChargeOf("fac-022", "fac-022"), true);
  assert.equal(isPersonInChargeOf("fac-022", "fac-016"), false);
  assert.equal(isPersonInChargeOf(null, "fac-022"), false);
  assert.equal(isPersonInChargeOf("", ""), false);
  assert.equal(isPersonInChargeOf("fac-022", null), false);
});

test("the approval route resolves the person in charge from the KPI row", () => {
  const src = source("../app/api/perf-kpis/[id]/approval/route.ts");
  assert.match(src, /person_in_charge_id AS personInChargeId/);
  assert.match(src, /isPersonInChargeOf\(kpi\.personInChargeId, actorId\)/);
});

test("the route gate comes before the position: viewers act at no stage at all", () => {
  // POST /api/perf-kpis/[id]/approval calls requirePermission("record_performance")
  // first, so a viewer is refused even if a membership row names a position.
  const src = source("../app/api/perf-kpis/[id]/approval/route.ts");
  assert.match(src, /requirePermission\("record_performance"\)/);
  assert.equal(can(as("viewer"), "record_performance"), false);
  // A reviewer passes the gate but, holding no position, has no buttons.
  assert.ok(can(as("reviewer"), "record_performance"));
  for (const state of STATES) {
    assert.deepEqual(availableActions(resolveStageRoles(null, false), state), []);
  }
});

test("a locked quarter is editable only by the reviewer currently holding it", () => {
  const expected = {
    // state: positions that may still correct the data
    draft: "unlocked",
    returned: "unlocked",
    submitted: ["Committee Lead", "Counselor and Committee Lead"],
    forwarded: ["Counselor", "Counselor and Committee Lead"],
    approved: [],
  };
  for (const state of STATES) {
    assert.equal(isApprovalDataLocked(state), expected[state] !== "unlocked", state);
    if (expected[state] === "unlocked") continue;
    for (const position of POSITIONS) {
      for (const isAdmin of [false, true]) {
        assert.equal(
          canEditDespiteApprovalLock(state, resolveStageRoles(position, isAdmin)),
          expected[state].includes(position),
          `${position}${isAdmin ? " + admin" : ""} editing while ${state}`,
        );
      }
    }
  }
});

test("both progress routes apply the same lock rule", () => {
  for (const rel of [
    "../app/api/perf-kpis/[id]/progress/route.ts",
    "../app/api/perf-metrics/[id]/progress/route.ts",
  ]) {
    assert.match(
      source(rel),
      /approvalLock\?\.locked && !canEditDespiteApprovalLock\(approvalState, stageRoles\)/,
      rel,
    );
  }
});

// ── Identity and authority come from the server, never the request ──────────

test("approval and progress writes take no identity or role from the body", () => {
  for (const rel of [
    "../app/api/perf-kpis/[id]/approval/route.ts",
    "../app/api/perf-kpis/[id]/progress/route.ts",
    "../app/api/perf-metrics/[id]/progress/route.ts",
  ]) {
    const src = source(rel);
    for (const field of ["userRole", "role", "actorId", "facultyId", "recordedBy", "position"]) {
      assert.equal(
        new RegExp(`\\bb\\.${field}\\b`).test(src),
        false,
        `${rel} reads b.${field} from the request body`,
      );
    }
  }
});

/** A stand-in for the mysql2 pool: answers each query from fixed tables. */
function fakeDb({ faculty = [], memberships = [] }) {
  return {
    async query(sql, params) {
      if (/FROM faculty WHERE id = \?/.test(sql)) {
        return [faculty.filter((f) => f.id === params[0])];
      }
      if (/faculty_id = \? AND committee_id = \?/.test(sql)) {
        return [memberships.filter((m) => m.faculty_id === params[0] && m.committee_id === params[1])];
      }
      if (/WHERE committee_id = \? LIMIT 1/.test(sql)) {
        return [memberships.filter((m) => m.committee_id === params[0]).slice(0, 1)];
      }
      if (/WHERE faculty_id = \?$/m.test(sql.trim())) {
        return [memberships.filter((m) => m.faculty_id === params[0])];
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

test("resolveSystemRole: only the admin bit survives, read from the faculty row", () => {
  const db = fakeDb({
    faculty: [
      { id: "fac-admin", system_role: "admin" },
      { id: "fac-rev", system_role: "reviewer" },
      { id: "fac-cmt", system_role: "committee" },
    ],
  });
  return Promise.all([
    resolveSystemRole(db, "fac-admin").then((r) => assert.equal(r, "admin")),
    resolveSystemRole(db, "fac-rev").then((r) => assert.equal(r, "viewer")),
    resolveSystemRole(db, "fac-cmt").then((r) => assert.equal(r, "viewer")),
    resolveSystemRole(db, "fac-gone").then((r) => assert.equal(r, "viewer")),
    resolveSystemRole(db, null).then((r) => assert.equal(r, "viewer")),
  ]);
});

const ROSTER = {
  memberships: [
    { faculty_id: "fac-lead", committee_id: "cmt-curriculum", position: "Committee Lead" },
    { faculty_id: "fac-coun", committee_id: "cmt-curriculum", position: "Counselor" },
    { faculty_id: "fac-multi", committee_id: "cmt-curriculum", position: "Committee" },
    { faculty_id: "fac-multi", committee_id: "cmt-research", position: "Counselor" },
  ],
};

test("resolvePosition: your position on the KPI's own committee decides", async () => {
  const db = fakeDb(ROSTER);
  assert.equal(await resolvePosition(db, "fac-lead", "cmt-curriculum"), "Committee Lead");
  assert.equal(await resolvePosition(db, "fac-multi", "cmt-curriculum"), "Committee");
  assert.equal(await resolvePosition(db, "fac-multi", "cmt-research"), "Counselor");
});

test("resolvePosition: a position on one staffed committee gives nothing on another", async () => {
  const db = fakeDb(ROSTER);
  // fac-lead leads curriculum; research has its own members, so no borrowing.
  assert.equal(await resolvePosition(db, "fac-lead", "cmt-research"), null);
  assert.equal(await resolvePosition(db, "fac-stranger", "cmt-curriculum"), null);
});

test("resolvePosition: an unassigned KPI resolves no position for anyone", async () => {
  const db = fakeDb(ROSTER);
  assert.equal(await resolvePosition(db, "fac-coun", null), null);
  assert.equal(await resolvePosition(db, "", "cmt-curriculum"), null);
});

test("resolvePosition: a committee with no members borrows a single-membership position", async () => {
  // Documented fallback (see resolvePositionFromMemberships): it lets a
  // Counselor of one committee approve KPIs of a committee nobody has been
  // assigned to yet. Pinned here so tightening it is a deliberate change.
  const db = fakeDb(ROSTER);
  assert.equal(await resolvePosition(db, "fac-coun", "cmt-unstaffed"), "Counselor");
  // Two memberships are ambiguous, so nothing is borrowed.
  assert.equal(await resolvePosition(db, "fac-multi", "cmt-unstaffed"), null);
});
