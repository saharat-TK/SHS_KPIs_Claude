# Authorization

Who can get in, and what they can do once they are in. Three layers decide it:
the sign-in gate, the app role on the faculty row, and the committee position on
each committee membership. `tests/staffRoles.test.mjs` pins every rule below.

## 1. Who can sign in

Sign-in is Google only (`lib/auth/auth.ts`). All three checks must pass:

1. Google says the address is verified (`email_verified === true`).
2. The address is on the allowed domain, `@mfu.ac.th` by default
   (`AUTH_ALLOWED_DOMAIN`). Subdomains and look-alikes such as
   `@evil-mfu.ac.th` are refused. The `hd` hint on the Google URL is only a
   convenience and is not trusted.
3. A faculty row with that email has `status = 'active'`.

Nobody is created automatically. To give someone access, add them in Faculty
Management as an active member. To take it away, set them inactive: every
request re-reads the faculty row (`getSessionActor` in `lib/auth/session.ts`),
so they lose access straight away, not when their 8-hour session ends.

`middleware.ts` only checks that a signed session cookie exists. It covers every
page and API route except `/login`, `/api/auth/*` and static files. Pages get a
redirect to `/login`, and API calls get a JSON 401. Every API handler then calls
`requireActor()` or `requirePermission()` itself (`tests/apiGuards.test.mjs`
checks this).

## 2. App role (`faculty.system_role`)

Each person has one app-wide role. The policy table is `MATRIX` in
`lib/auth/can.ts`. The UI uses it to hide controls, and `requirePermission()`
uses the same table to refuse requests.

| Action | admin | reviewer | committee | viewer |
|---|:-:|:-:|:-:|:-:|
| `view_dashboards`: dashboards, KPIs, records | ✓ | ✓ | ✓ | ✓ |
| `view_faculty`: faculty roster | ✓ | ✓ | ✓ | ✓ |
| `record_performance`: enter progress, use the approval queue | ✓ | ✓ | ✓ | |
| `submit_metrics`: data-source entries (own committees only) | ✓ | | ✓ | |
| `configure_kpis`: library, records, periods, formulas, units, EdPEx, data sources | ✓ | | | |
| `manage_faculty`: faculty, committees, memberships | ✓ | | | |

A few more rules:

- **Data-source entries.** Admins can record entries on any source. Committee-role
  members can record only on their own committee's sources
  (`checkEntryWriteAccess`). Archived sources accept no entries.
- **Managing a data source.** Admins can do everything on any source. A
  committee-role "Committee and Secretary" can do the same on their own
  committee's sources (`sourceManagerAccess`), with the limits below:
  - **Create** a source only for a committee where they are secretary
    (`isSecretaryOf`).
  - **Edit** its details, including grain and status. They can **move** it only
    to another committee where they are also secretary.
  - **Manage** its columns and KPI links. They can't save a column change that
    breaks another committee's link, and new links can only target their own
    committees' KPIs.
  - **Delete** it (see below).
- **Deleting from a data source.** An admin, the person who created the source
  (`data_source.created_by`), or its committee's secretary can do this
  (`canDeleteDataSource`). The delete dialog offers three modes:
  - only data, for all years or one year;
  - data and columns, which also removes KPI links, since they map columns;
  - the entire source.
  Each mode first clears the KPI values the deleted entries fed, in open and
  unlocked quarters. A secretary who isn't also the creator can't use the last
  two modes while the source feeds another committee's KPI
  (`secretaryDeleteBlocked`). They can still delete only the data, or ask an
  admin.
- **Hidden performance records.** Only admins can see them. Everyone else gets a
  404.
- **"View as".** An admin can view the app as another active faculty member.
  While they do, the app uses that person's role and positions. The approval
  log and saved progress still record the real admin. (Data-source entries and
  "created by" stamps record the person being viewed as, for now.) Non-admins
  can't start "View as", and a forged cookie does nothing.

## 3. Committee position (`committee_memberships.position`)

A person can sit on several committees and hold a different position on each.
For a given KPI, their position on **that KPI's committee** decides what they
can do in the approval workflow (`lib/kpi/approvalWorkflow.ts`). The approval
route first checks `record_performance`, so viewers can't take part even if
they have a membership row.

```
draft ─submit→ submitted ─forward→ forwarded ─approve→ approved (locked)
            ▲          │                │                  │
            └─ return ─┘   ◄── reject ──┘                  │
returned ◄──────────────── reverse (admin) ────────────────┘
```

| Position | Stage | Can do |
|---|---|---|
| Committee | member | submit (from draft or returned) |
| Committee and Secretary | member | submit; can also manage their data sources (see above) |
| Committee Lead | lead | forward or return (from submitted) |
| Counselor | counselor | approve or reject (from forwarded) |
| Counselor and Committee Lead | lead + counselor | both of the above, so they can forward and then approve the same item themselves |
| none | | nothing (read-only) |

- **Admin is added on top of the position.** An admin also gets `reverse`
  (approved → returned), and keeps whatever their position allows.
- **The KPI's person in charge can always submit it.** `perf_kpi.person_in_charge_id`
  adds the member stage (submit only) whatever their position, so a Lead or
  Counselor who owns a KPI can still send its quarter up. They gain nothing
  else, and the Counselor's approval stays the independent check. A Lead who
  owns a KPI can therefore submit and forward it themselves.
- **How many hold each position.** A committee has at most one Counselor and
  one Committee Lead; the same person can hold both, as the combined
  "Counselor and Committee Lead" row. It can have any number of Committee
  members and any number of "Committee and Secretary" members. Every
  secretary gets the secretary rights on that committee's data sources. In
  Manage Roster, each member's row has a Member / Secretary picker.
- **A note is required** for return and reject.
- **Data lock.** In submitted, forwarded and approved, the quarter's progress is
  read-only. The exceptions are the lead while it is submitted and the counselor
  while it is forwarded (`canEditDespiteApprovalLock`). In draft and returned,
  anyone who passes `record_performance` can save progress.
- **Unassigned KPIs and committees with no members.** A KPI with no committee
  gives nobody a position. If a KPI's committee has no members at all, a person
  with exactly one membership elsewhere uses that membership's position. This
  fallback is there for demo data.
