import { type Locale, DEFAULT_LOCALE } from "./config.ts";
import { dataSourcesEn, dataSourcesTh } from "./dataSourcesDictionary.ts";

// The English dictionary is the canonical shape; `th` must mirror it exactly
// (TypeScript enforces this via the `Dictionary` type below). Keys are grouped
// by feature namespace so the incremental rollout to remaining pages stays
// organized — add new namespaces here and resolve them with t()/translate().
//
// NOTE: only hardcoded UI chrome belongs here. Database-sourced values (KPI
// category names, faculty names) already arrive as Thai domain data and must
// NOT be translated.
const en = {
  common: {
    language: "Language",
    thai: "ไทย",
    english: "English",
    loading: "Loading…",
  },
  nav: {
    groups: {
      overview: "Overview",
      workflow: "Workflow",
      kpiManagement: "KPI Management",
      facultyData: "Faculty Data",
      administration: "Administration",
      administrationPrototype: "Administration (prototype)",
    },
    items: {
      dashboard: "Dashboard",
      dataTable: "Data Table",
      studentSuccess: "Student Success",
      performanceApprovals: "Performance Approvals",
      kpiManagement: "KPI Management",
      performanceRecords: "Performance Records",
      dataSources: "Data Sources",
      kpisLibrary: "KPIs Library",
      facultyData: "Faculty Data",
      facultyRoster: "Faculty Roster",
      committees: "Committees",
      facultyManagement: "Faculty Management",
      units: "Units",
      edpex: "EdPEx Topics",
      kpisPrototype: "KPIs (prototype)",
      metrics: "Metrics",
      formulaBuilder: "Formula Builder",
      versionHistory: "Version History",
    },
  },
  sidebar: {
    brandTitle: "Health Sciences",
    brandSubtitle: "Analytics Platform",
    brandFull: "Health Sciences Analytics Platform",
    expand: "Expand sidebar",
    collapse: "Collapse sidebar",
    footer: "MFU · School of Health Sciences",
    footerShort: "MFU",
  },
  topbar: {
    openNavigation: "Open navigation",
    notifications: "Notifications",
  },
  userMenu: {
    loadingMembership: "Loading membership…",
    viewingAs: "Viewing as {name}",
    viewAs: "View as",
    searchFaculty: "Search faculty…",
    noMatches: "No matches",
    signOut: "Sign out",
    signOutFailed: "Couldn't sign out. Please try again.",
  },
  breadcrumb: {
    dashboard: "Dashboard",
    "data-table": "Data Table",
    committee: "Committees",
    faculty: "Faculty Roster",
    export: "Roster Export",
    kpis: "KPI Management",
    "kpi-management": "KPI Management",
    library: "KPIs Library",
    performance: "Performance Records",
    "data-sources": "Data Sources",
    metrics: "Metrics",
    formulas: "Formulas",
    builder: "Formula Builder",
    history: "Version History",
    analytics: "Analytics",
    "student-success": "Student Success",
    admin: "Administration",
    units: "Units",
    edpex: "EdPEx Topics",
  },
  login: {
    schoolName: "Mae Fah Luang University · School of Health Science",
    systemLabel: "Health Science Analytics",
    title: "KPI System",
    description:
      "A focused workspace for KPI planning, performance, and reporting.",
    brandNote: "Faculty access is governed by the current SHS roster.",
    panelLabel: "Secure faculty access",
    panelTitle: "Continue to your workspace",
    panelDescription: "Sign in with your university Google account to continue.",
    googleButton: "Continue with Google",
    accessNote:
      "Use your @mfu.ac.th account. Your role and committee positions follow the faculty roster.",
    copyright: "© 2026 School of Health Science, Mae Fah Luang University",
    designedBy: "Designed by Saharat Arreeras",
    errors: {
      accessDeniedTitle: "That account isn’t on the faculty roster",
      accessDeniedMessage:
        "Sign-in is limited to active School of Health Science faculty. If you should have access, ask the SHS Office to add your mfu.ac.th address to the faculty roster.",
      configurationTitle: "Sign-in isn’t configured",
      configurationMessage:
        "The server is missing its Google OAuth settings. Check AUTH_SECRET, AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET in .env.local.",
      verificationTitle: "Your Google email isn’t verified",
      verificationMessage: "Verify your address with Google, then try again.",
      defaultTitle: "Sign-in failed",
      defaultMessage:
        "Something went wrong on the way back from Google. Please try again.",
    },
  },
  dashboard: {
    loading: "Loading dashboard…",
    welcome: "Welcome, {name}",
    subtitleFallback: "School of Health Sciences — performance at a glance.",
    syncedAt: "synced {date}",
    openRecord: "Open Record",
    noActiveRecordTitle: "No active performance record",
    noActiveRecordMessage:
      "Activate a strategic set to start recording quarterly performance — this dashboard reads the active record.",
    performanceRecordsCta: "Performance Records",
    noKpisTitle: "This record has no KPIs",
    noKpisMessage:
      "It was activated from a strategic set with no KPIs, or the sync has not run yet.",
    noKpisOfTypeTitle: "No KPIs of this type",
    noKpisOfTypeMessage:
      "This record has {count} KPI(s), none of them {type}. Pick another type above.",
    filters: {
      kpiType: "KPI Type",
      groupBy: "Group by",
      shs: "SHS",
      edpex: "EdPEx",
      year: "Year",
      yearOption: "Year {n}",
      yearOptionWithBe: "Year {n} · {be}",
      quarter: "Quarter",
      quarterOption: "Quarter {q}",
      quarterOpenSuffix: " · open",
      asOfHint: "Values as of Q{q} (latest recorded up to this quarter)",
      allTypes: "All",
      allGroups: "All Groups",
      recordPickerAria: "Performance record",
      hiddenBadge: "Hidden",
      recordStatus: {
        active: "Active",
        inactive: "Inactive",
        completed: "Completed",
      },
      uncategorised: "Uncategorised",
      noEdpexTopic: "No EdPEx topic",
    },
    stats: {
      kpisMetTarget: "KPIs Met Target",
      ofTotal: "of {total}",
      notYetGradable: "{count} not yet gradable",
      allGradable: "all {total} gradable",
      metTooltipEmpty:
        "No KPI in scope has both a value and thresholds, so none can be graded yet.",
      metTooltipGradable:
        "{met} of {graded} gradable KPIs — {pct}% of those that can be judged.",
      avgAchievement: "Avg Achievement",
      kpisWithData: "{count} KPI(s) with data",
      recordedThisQuarter: "Recorded This Quarter",
      recordedTooltip:
        "Carried forward means an earlier quarter of the same year holds the value — normal for a KPI that reports annually.",
      fullyUpToDate: "fully up to date",
      carriedCount: "{count} carried",
      missingCount: "{count} missing",
      recordedShort: "{count} recorded",
      atRisk: "At Risk",
      onWatchCount: "{count} on watch",
      noneOnWatch: "none on watch",
      clickToFilter: "Click to view in table",
    },
    charts: {
      achievementByQuarter: "Achievement by Quarter",
      firstQuarterOfYear: "First quarter of the year",
      vsPriorQuarter: "vs Q{q}",
      noPriorData: "No prior data to compare",
      overall: "Overall",
      targetLine: "100% Target",
      fiveYearTrajectory: "Five-Year Trajectory",
      fiveYearSubtitle: "Achievement at Q{q} of each year against the 100% target line",
      achieved: "Achieved",
      target: "Target",
      legendHint: "Click a legend item to spotlight",
    },
    attention: {
      title: "Needs Attention",
      subtitle: "{count} KPI(s) at risk, missing, or on watch",
      allClearTitle: "All KPIs on track",
      allClearMessage: "Every KPI in this view is recorded and meeting target.",
      viewAllInTable: "View all in table",
      missingBadge: "Not recorded",
      andMore: "+{count} more",
    },
    breakdown: {
      title: "KPI Breakdown",
      subtitle: "{count} KPI(s) · Year {year} as of Q{quarter}",
      viewScorecards: "Scorecards",
      viewTable: "Table",
      viewGroup: "View group",
      kpisMetLabel: "KPIs met target",
      avgAchievementLabel: "Avg achievement",
      kpiCount: "{count} KPI(s)",
      actualShort: "Actual",
      targetShort: "Target",
      achievedBy: "Achieved by",
      statusLabel: "Status",
      achievementLabel: "Achievement",
      searchPlaceholder: "Search KPI name…",
      filterAll: "All",
      filterAtRisk: "At Risk",
      filterWatch: "Watch",
      filterHealthy: "On Target",
      filterNoData: "No Data",
      sortLabel: "Sort by",
      sortName: "Name (A–Z)",
      sortPctAsc: "Achievement (Low → High)",
      sortPctDesc: "Achievement (High → Low)",
      sortStatus: "Status priority",
      recordProgress: "Record progress",
      colKpi: "KPI",
      colAnnualTarget: "Annual Target",
      colQuarterTarget: "Q{q} Target",
      colValue: "Value",
      colAchievement: "Achievement",
      colStatus: "Status",
      noMatchesTitle: "No matching KPIs",
      noMatchesMessage: "Try adjusting your search query or status filter.",
      clearFilters: "Clear filters",
      noKpisInGroupTitle: "No KPIs in this group",
      noKpisInGroupMessage: "Pick another strategic group, or clear the filter.",
    },
    status: {
      healthy: "On Target",
      watch: "Watch",
      at_risk: "At Risk",
      no_data: "No data",
      ungraded: "Ungraded",
    },
    issues: {
      title: "Issues & Remedies",
      subtitle: "{count} recorded · Year {year} through Q{quarter}",
      expandAll: "Expand all",
      collapseAll: "Collapse all",
      colQuarter: "Quarter",
      colIssue: "Issue",
      colRemedy: "Remedy",
      issueCount: "{count} issue(s)",
      emptyTitle: "No issues recorded",
      emptyMessage:
        "Issues and remedies are typed in per quarter on the KPI progress form. Rolled-up and data-source rows never carry one.",
    },
    drawer: {
      titleFallback: "KPI Details",
      openFullRecordAria: "Open full KPI performance record",
      noDataRecorded: "No data recorded",
      ungraded: "Ungraded",
      close: "Close",
      openFullRecord: "Open Full Performance Record",
      fedByNote:
        "This value is computed from the data source “{name}”, not hand-entered.",
      targetVsActual: "Target vs actual",
      annualTargetY: "Annual target (Y{year})",
      quarterTargetQ: "Q{q} target",
      recordedValue: "Recorded value",
      carriedForwardNote:
        "No value recorded this quarter. Latest reading is {value}, carried forward for the progress figure below.",
      progress: "Progress",
      pctOfTarget: "{pct}% of target",
      noThresholds: "No thresholds configured.",
      issueAndSolution: "Issue & solution",
      recordedForQ: "Recorded for Q{q}",
      nothingRecorded: "Nothing recorded for this quarter.",
      issue: "Issue",
      solution: "Solution",
      subKpis: "Sub-KPIs",
      contributingCount: "{count} contributing",
    },
  },
  dataTable: {
    title: "Data Table",
    loading: "Loading data table…",
    subtitle: "{count} KPI(s) · each year read as of Q{quarter}",
    year: "Year {n}",
    name: "Group / KPI / Sub-KPI",
    unit: "Unit",
    fiveYearTarget: "5-Year Target",
    expandAll: "Expand all",
    collapseAll: "Collapse all",
    exportCsv: "Export CSV",
    emptyTitle: "No KPIs to show",
    emptyMessage:
      "There is no active performance record, or it has no KPIs of the selected type.",
    noKpisInGroup: "No KPIs in this group.",
    allSetsOption: "All Strategic Sets (Continuous)",
    allSetsDescription:
      "Continuous KPI results across {count} strategic sets · {start}–{end}",
    allSetsBadge: "Continuous",
    nameFlat: "No. / KPI / Sub-KPI",
    overlapIndicator:
      "Overlapping year {year} — {record} (Year {yearNo}). Also covered by: {others}",
    priorRankingCodes: "Earlier No.: {codes}",
    unitChangedNote: "Unit changed across sets (cell unit: {unit})",
    flatShsHint:
      "Grouped view is hidden in All Sets + SHS because categories can differ across sets.",
    groupedByLatestSet: "Grouped by latest set categories ({start}–{end})",
    previousSetsGroup: "Previous sets / Other categories",
    retiredBadge: "{span} only",
    historyChangesTitle: "Changed across strategic sets",
  },
  dataSources: dataSourcesEn,
  kpiDetail: {
    titleFallback: "KPI",
    kpisCrumb: "KPIs",
    headerDescription:
      "Configure this KPI's core details, 5-year targets, calculation logic and sub-KPIs.",
    backToSet: "Back to Set",
    unsavedChanges: "You have unsaved changes.",
    openFullPage: "Open the full KPI editor",
    discardTitle: "Discard unsaved changes?",
    discardMessage: "Your edits to this KPI have not been saved. Close it anyway and lose them?",
    discardConfirm: "Discard",
    close: "Close",
    saveChanges: "Save Changes",
    saving: "Saving…",
    draftBadgeTitle:
      "Draft: not in performance records until it is first saved. Save once to publish it.",
    deleteKpi: "Delete KPI",
    deleteConfirmTitle: "Delete KPI",
    deleteConfirmLabel: "Delete",
    deleteMessage:
      'Delete "{name}"? {subs} will be removed, and it will disappear from active performance records. Closed records keep their history. This can\'t be undone.',
    deleteSubsPhrase: "Its {count} sub-KPI and all annual targets",
    deleteSubsPhrasePlural: "Its {count} sub-KPIs and all annual targets",
    deleteNoSubsPhrase: "Its annual targets",
    coreConfig: "Core Configuration",
    name: "Name",
    category: "Category",
    routineCategory: "Routine Category",
    kpiType: "KPI Type",
    rankingNumber: "Ranking Number",
    rankingCode: "KPI Ranking",
    rankingNumberPlaceholder: "e.g. 1",
    rankingCodePlaceholder: "e.g. K1-1",
    rankingNextHint: "Next available in this category: {next}",
    rankingCodeHint: "Auto-generated from KPI type, category, and ranking number.",
    rankingSelectCategoryHint: "Select a category and enter a ranking number to generate.",
    rankingCategoryDisabledHint: "Enabled when KPI Type is Strategic or Operational.",
    rankingRoutineDisabledHint: "Enabled when KPI Type is Routine.",
    rankingNeedCategoryError: "Select a category to generate the KPI ranking, or clear the ranking number.",
    rankingInvalidNumberError: "Ranking number must be a positive whole number.",
    rankingDuplicateWarning: '{code} is already used by "{name}" in this set.',
    collectionPeriod: "Collection Period",
    dataCollectMethod: "Data Collecting Method",
    dataSourceUrl: "Data Source (URL)",
    committeeInCharge: "Committee in Charge",
    personInCharge: "Person in Charge",
    description: "Description",
    uncategorised: "Uncategorised",
    unassigned: "Unassigned",
    noRoutineCategories:
      "No routine categories in this set — add one under Manage Categories.",
    selectCommitteeFirst:
      "Select a committee in charge first to choose a person.",
    notInCommittee: " — not in committee",
    edpexTopic: "EdPEx Topic",
    edpexArea: "EdPEx Area",
    edpexNone: "None",
    edpexChooseTopicFirst: "Choose a topic first",
    edpexIndicatorCode: "EdPEx Indicator Code",
    edpexIndicatorHint: "The KPI's row in the EdPEx SAR, e.g. 7.1ข-4",
    edpex: "EdPEx",
    placeholderDataMethod: "e.g. Survey, registry export",
    placeholderUrl: "https://…",
    placeholderDescription: "What this KPI measures",
    annualTarget: "Annual Target (5 years)",
    annualTargetSubtitle: "Each year target must not exceed the 5-year target.",
    weight: "Weight (%)",
    unit: "Unit",
    fiveYearTargetCap: "5-Year Target (cap)",
    year: "Year {n}",
    capCaption: "Each year target must not exceed the 5-year target{cap}.",
    capError:
      "Year {year} target ({value}) must not exceed the 5-year target ({cap}).",
    calcLogic: "KPI Calculation Logic",
    openInBuilder: "Open in builder",
    linkedFormula: "Linked formula",
    selectFormula: "— Select a formula —",
    noFormulaLinked:
      "No formula linked yet — pick one above or open the builder to create one.",
    noteBadge: "note",
    customFormulaNote:
      "A linked formula records how this KPI is calculated; it is not evaluated automatically. On performance records the quarterly value stays blank until someone enters it.",
    pooledNoPreview: " No preview here — the library holds targets only.",
    weightsBadge: "weights",
    weightWarning:
      "Sub-KPI weights total {total}%, not 100%. A weighted sum multiplies each sub-KPI by its weight ÷ 100 without rescaling, so this KPI reads {total}% of its true weighted average.",
    quarterlyTarget: "Quarterly Target",
    quarterlyTargetHint:
      "How each quarter's target is derived on performance records — applies to this KPI and its sub-KPIs.",
    kpiVariables: "KPI variables",
    kpiVariablesHint:
      "Data entered per quarter on performance records (for KPIs without sub-KPIs). Value = Variable 1{divisor}.",
    divisorPercent: " ÷ Variable 2 × 100",
    divisorRatio: " ÷ Variable 2",
    variable1Name: "Variable 1 (Dividend) — name",
    variable2Name: "Variable 2 (Divisor) — name",
    placeholderVar1: "e.g. Graduates employed",
    placeholderVar2: "e.g. Total graduates",
    placeholderVar2Disabled: "Enabled for Percent / Ratio units",
    var1Required: "Variable 1 (Dividend) name is required.",
    var2Required:
      "Variable 2 (Divisor) name is required when the unit is Percent or Ratio.",
    thresholdSettings: "Threshold Settings",
    thresholdSubtitle:
      "Percent of target — ≥ on-target is healthy, ≥ watch is amber, below is at risk.",
    previewAtTarget: "Preview at 5-year target",
    onTargetThreshold: "On-target threshold (≥)",
    watchThreshold: "Watch threshold (≥)",
    rollup: "Roll-up",
    subKpiCount: "{count} sub-KPI",
    subKpiCountPlural: "{count} sub-KPIs",
    leafKpi: "Leaf KPI (direct entry)",
    continuityTitle: "Strategic Set Continuity",
    continuitySubtitle:
      "Links the same KPI across 5-year sets even when its No., category, or name changes.",
    continuityOnlyThisSet: "Not linked to any other strategic set yet.",
    continuityLinkedCount: "Linked across {count} strategic sets",
    continuityLinkButton: "Link to another set",
    continuityUnlinkButton: "Unlink",
    continuityUnlinkTitle: "Start a new KPI series?",
    continuityUnlinkMessage:
      "This KPI will no longer be linked to its earlier or later strategic sets for cross-set history. Existing recorded progress is kept.",
    continuityUnlinkConfirm: "Unlink KPI",
    continuityModalTitle: "Link to KPI in Another Set",
    continuityModalSubtitle:
      "Choose the matching KPI from another strategic set so their results carry on together.",
    continuitySearchPlaceholder: "Search by set, No., or KPI name…",
    continuityNoCandidates: "No linkable KPIs found in other strategic sets.",
    continuityLinkAction: "Link KPI",
    continuityCancel: "Cancel",
    noSubKpisAggregate:
      "No sub-KPIs to aggregate — add component metrics below to derive a value.",
    previewFrom: "Preview from {count} sub-KPI · 5-year targets",
    previewFromPlural: "Preview from {count} sub-KPIs · 5-year targets",
    formulaNotFound: "Formula not found.",
    // Keyed by calculationType id — the id stays the logic value, only these
    // labels/hints are translated at render.
    calcType: {
      weighted_sum: {
        label: "Weighted Sum of sub-KPIs",
        hint: "Sub-KPI values combined by their weights",
      },
      simple_average: {
        label: "Simple average",
        hint: "Unweighted mean of sub-KPIs",
      },
      percent_of_total: {
        label: "Percent of total",
        hint: "Sum of sub-KPI progress ÷ sum of their targets × 100",
      },
      ratio_of_total: {
        label: "Ratio of total",
        hint: "Sum of sub-KPI progress ÷ sum of their targets",
      },
      combined_percent: {
        label: "Combined percentage",
        hint: "Sum of sub-KPI numerators ÷ sum of their denominators × 100",
      },
      combined_ratio: {
        label: "Combined ratio",
        hint: "Sum of sub-KPI numerators ÷ sum of their denominators",
      },
      custom_formula: {
        label: "Custom formula",
        hint: "Evaluated from a linked formula",
      },
    },
    calcPooled: {
      percent_of_total:
        "Computed on performance records as total sub-KPI progress ÷ total sub-KPI target × 100 for the quarter.",
      ratio_of_total:
        "Computed on performance records as total sub-KPI progress ÷ total sub-KPI target for the quarter.",
      combined_percent:
        "Computed on performance records as total sub-KPI numerator ÷ total sub-KPI denominator × 100 for the quarter. Use this when the sub-KPIs are themselves percentages.",
      combined_ratio:
        "Computed on performance records as total sub-KPI numerator ÷ total sub-KPI denominator for the quarter. Use this when the sub-KPIs are themselves ratios.",
    },
    period: {
      Q1: "Quarter 1",
      Q2: "Quarter 2",
      Q3: "Quarter 3",
      Q4: "Quarter 4",
      every_quarter: "Every quarter",
    },
    quarterlyMode: {
      divide_equally: {
        label: "Divide annual target into quarters (25% each)",
        hint: "Cumulative — Q1 25%, Q2 50%, Q3 75%, Q4 100% of the annual target.",
      },
      use_annual: {
        label: "Use annual target as each quarter's target",
        hint: "Every quarter is measured against the full annual target.",
      },
    },
  },
} as const;

const th: Dictionary = {
  common: {
    language: "ภาษา",
    thai: "ไทย",
    english: "English",
    loading: "กำลังโหลด…",
  },
  nav: {
    groups: {
      overview: "ภาพรวม",
      workflow: "กระบวนการทำงาน",
      kpiManagement: "การจัดการ KPI",
      facultyData: "ข้อมูลบุคลากร",
      administration: "การดูแลระบบ",
      administrationPrototype: "การดูแลระบบ (ต้นแบบ)",
    },
    items: {
      dashboard: "แดชบอร์ด",
      dataTable: "ตารางข้อมูล",
      studentSuccess: "ความสำเร็จของนักศึกษา",
      performanceApprovals: "การอนุมัติผลการดำเนินงาน",
      kpiManagement: "การจัดการ KPI",
      performanceRecords: "บันทึกผลการดำเนินงาน",
      dataSources: "แหล่งข้อมูล",
      kpisLibrary: "คลัง KPI",
      facultyData: "ข้อมูลบุคลากร",
      facultyRoster: "ทำเนียบบุคลากร",
      committees: "คณะกรรมการ",
      facultyManagement: "การจัดการบุคลากร",
      units: "หน่วยนับ",
      edpex: "หัวข้อ EdPEx",
      kpisPrototype: "KPI (ต้นแบบ)",
      metrics: "ตัวชี้วัด",
      formulaBuilder: "เครื่องมือสร้างสูตร",
      versionHistory: "ประวัติเวอร์ชัน",
    },
  },
  sidebar: {
    brandTitle: "วิทยาศาสตร์สุขภาพ",
    brandSubtitle: "แพลตฟอร์มวิเคราะห์ข้อมูล",
    brandFull: "แพลตฟอร์มวิเคราะห์ข้อมูลวิทยาศาสตร์สุขภาพ",
    expand: "ขยายแถบเมนู",
    collapse: "ย่อแถบเมนู",
    footer: "มฟล · สำนักวิชาวิทยาศาสตร์สุขภาพ",
    footerShort: "มฟล",
  },
  topbar: {
    openNavigation: "เปิดเมนูนำทาง",
    notifications: "การแจ้งเตือน",
  },
  userMenu: {
    loadingMembership: "กำลังโหลดข้อมูลสมาชิก…",
    viewingAs: "กำลังดูในมุมมองของ {name}",
    viewAs: "ดูในมุมมองของ",
    searchFaculty: "ค้นหาบุคลากร…",
    noMatches: "ไม่พบรายการ",
    signOut: "ออกจากระบบ",
    signOutFailed: "ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง",
  },
  breadcrumb: {
    dashboard: "แดชบอร์ด",
    "data-table": "ตารางข้อมูล",
    committee: "คณะกรรมการ",
    faculty: "ทำเนียบบุคลากร",
    export: "ส่งออกทำเนียบ",
    kpis: "การจัดการ KPI",
    "kpi-management": "การจัดการ KPI",
    library: "คลัง KPI",
    performance: "บันทึกผลการดำเนินงาน",
    "data-sources": "แหล่งข้อมูล",
    metrics: "ตัวชี้วัด",
    formulas: "สูตรคำนวณ",
    builder: "เครื่องมือสร้างสูตร",
    history: "ประวัติเวอร์ชัน",
    analytics: "การวิเคราะห์",
    "student-success": "ความสำเร็จของนักศึกษา",
    admin: "การดูแลระบบ",
    units: "หน่วยนับ",
    edpex: "หัวข้อ EdPEx",
  },
  login: {
    schoolName: "มหาวิทยาลัยแม่ฟ้าหลวง · สำนักวิชาวิทยาศาสตร์สุขภาพ",
    systemLabel: "การวิเคราะห์ข้อมูลวิทยาศาสตร์สุขภาพ",
    title: "ระบบ KPI",
    description:
      "พื้นที่ทำงานสำหรับการวางแผน ผลการดำเนินงาน และการรายงาน KPI",
    brandNote: "สิทธิ์การเข้าใช้งานเป็นไปตามทำเนียบบุคลากร SHS ปัจจุบัน",
    panelLabel: "การเข้าใช้งานสำหรับบุคลากร",
    panelTitle: "เข้าสู่พื้นที่ทำงานของคุณ",
    panelDescription:
      "ลงชื่อเข้าใช้ด้วยบัญชี Google ของมหาวิทยาลัยเพื่อดำเนินการต่อ",
    googleButton: "เข้าสู่ระบบด้วย Google",
    accessNote:
      "ใช้บัญชี @mfu.ac.th ของคุณ บทบาทและตำแหน่งในคณะกรรมการเป็นไปตามทำเนียบบุคลากร",
    copyright: "© 2026 สำนักวิชาวิทยาศาสตร์สุขภาพ มหาวิทยาลัยแม่ฟ้าหลวง",
    designedBy: "ออกแบบโดย Saharat Arreeras",
    errors: {
      accessDeniedTitle: "บัญชีนี้ไม่อยู่ในทำเนียบบุคลากร",
      accessDeniedMessage:
        "การลงชื่อเข้าใช้จำกัดเฉพาะบุคลากรของสำนักวิชาวิทยาศาสตร์สุขภาพที่ยังปฏิบัติงานอยู่ หากคุณควรมีสิทธิ์เข้าใช้งาน โปรดติดต่อสำนักงาน SHS เพื่อเพิ่มอีเมล mfu.ac.th ของคุณลงในทำเนียบบุคลากร",
      configurationTitle: "ยังไม่ได้ตั้งค่าการลงชื่อเข้าใช้",
      configurationMessage:
        "เซิร์ฟเวอร์ยังไม่มีการตั้งค่า Google OAuth โปรดตรวจสอบ AUTH_SECRET, AUTH_GOOGLE_ID และ AUTH_GOOGLE_SECRET ใน .env.local",
      verificationTitle: "อีเมล Google ของคุณยังไม่ได้รับการยืนยัน",
      verificationMessage: "โปรดยืนยันอีเมลของคุณกับ Google แล้วลองใหม่อีกครั้ง",
      defaultTitle: "การลงชื่อเข้าใช้ล้มเหลว",
      defaultMessage:
        "เกิดข้อผิดพลาดระหว่างการเชื่อมต่อกับ Google โปรดลองใหม่อีกครั้ง",
    },
  },
  dashboard: {
    loading: "กำลังโหลดแดชบอร์ด…",
    welcome: "ยินดีต้อนรับ, {name}",
    subtitleFallback: "สำนักวิชาวิทยาศาสตร์สุขภาพ — ภาพรวมผลการดำเนินงาน",
    syncedAt: "ซิงก์ล่าสุด {date}",
    openRecord: "เปิดบันทึก",
    noActiveRecordTitle: "ไม่มีบันทึกผลการดำเนินงานที่ใช้งานอยู่",
    noActiveRecordMessage:
      "เปิดใช้งานชุดยุทธศาสตร์เพื่อเริ่มบันทึกผลการดำเนินงานรายไตรมาส — แดชบอร์ดนี้จะอ่านข้อมูลจากบันทึกที่ใช้งานอยู่",
    performanceRecordsCta: "บันทึกผลการดำเนินงาน",
    noKpisTitle: "บันทึกนี้ยังไม่มีตัวชี้วัด",
    noKpisMessage:
      "ชุดยุทธศาสตร์ที่เปิดใช้งานยังไม่มี KPI หรือการซิงก์ข้อมูลยังไม่เสร็จสมบูรณ์",
    noKpisOfTypeTitle: "ไม่มี KPI ประเภทนี้",
    noKpisOfTypeMessage:
      "บันทึกนี้มี {count} ตัวชี้วัด แต่ไม่มีประเภท {type} โปรดเลือกประเภทอื่นด้านบน",
    filters: {
      kpiType: "ประเภท KPI",
      groupBy: "จัดกลุ่มตาม",
      shs: "SHS",
      edpex: "EdPEx",
      year: "ปี",
      yearOption: "ปีที่ {n}",
      yearOptionWithBe: "ปีที่ {n} · พ.ศ. {be}",
      quarter: "ไตรมาส",
      quarterOption: "ไตรมาส {q}",
      quarterOpenSuffix: " · เปิดบันทึก",
      asOfHint: "แสดงผล ณ ไตรมาส {q} (ค่าล่าสุดที่บันทึกถึงไตรมาสนี้)",
      allTypes: "ทั้งหมด",
      allGroups: "ทุกกลุ่ม",
      recordPickerAria: "บันทึกผลการดำเนินงาน",
      hiddenBadge: "ซ่อน",
      recordStatus: {
        active: "ใช้งานอยู่",
        inactive: "ไม่ใช้งาน",
        completed: "เสร็จสิ้น",
      },
      uncategorised: "ไม่ระบุหมวดหมู่",
      noEdpexTopic: "ไม่ระบุหัวข้อ EdPEx",
    },
    stats: {
      kpisMetTarget: "KPI ที่บรรลุเป้าหมาย",
      ofTotal: "จาก {total}",
      notYetGradable: "ยังไม่สามารถประเมินได้ {count} ตัวชี้วัด",
      allGradable: "ประเมินได้ครบทั้ง {total} ตัวชี้วัด",
      metTooltipEmpty:
        "ยังไม่มีตัวชี้วัดที่มีทั้งค่าผลดำเนินงานและเกณฑ์ประเมิน",
      metTooltipGradable:
        "{met} จาก {graded} ตัวชี้วัดที่ประเมินได้ — คิดเป็น {pct}% ของตัวที่ประเมินได้",
      avgAchievement: "ความสำเร็จเฉลี่ย",
      kpisWithData: "มีข้อมูล {count} ตัวชี้วัด",
      recordedThisQuarter: "บันทึกในไตรมาสนี้",
      recordedTooltip:
        "ค่าที่ยกมาหมายถึงข้อมูลจากไตรมาสก่อนหน้าในปีเดียวกัน ซึ่งปกติสำหรับตัวชี้วัดที่รายงานปีละครั้ง",
      fullyUpToDate: "บันทึกครบถ้วนแล้ว",
      carriedCount: "ยกมา {count}",
      missingCount: "ยังไม่บันทึก {count}",
      recordedShort: "บันทึกแล้ว {count}",
      atRisk: "ต้องเร่งแก้ไข (เสี่ยง)",
      onWatchCount: "เฝ้าระวัง {count} ตัวชี้วัด",
      noneOnWatch: "ไม่มีตัวชี้วัดเฝ้าระวัง",
      clickToFilter: "คลิกเพื่อดูในตาราง",
    },
    charts: {
      achievementByQuarter: "ความสำเร็จรายไตรมาส",
      firstQuarterOfYear: "ไตรมาสแรกของปี",
      vsPriorQuarter: "เทียบ Q{q}",
      noPriorData: "ไม่มีข้อมูลไตรมาสก่อนหน้า",
      overall: "ภาพรวม",
      targetLine: "เป้า 100%",
      fiveYearTrajectory: "แนวโน้ม 5 ปี",
      fiveYearSubtitle: "ความสำเร็จ ณ ไตรมาส {q} ของแต่ละปี เทียบเส้นเป้าหมาย 100%",
      achieved: "ผลสำเร็จ",
      target: "เป้าหมาย",
      legendHint: "คลิกชื่อกลุ่มเพื่อเน้นเส้น",
    },
    attention: {
      title: "รายการที่ต้องติดตาม",
      subtitle: "{count} ตัวชี้วัดที่เสี่ยง ข้อมูลไม่ครบ หรือเฝ้าระวัง",
      allClearTitle: "ตัวชี้วัดทั้งหมดอยู่ในเกณฑ์ดี",
      allClearMessage: "ตัวชี้วัดในมุมมองนี้ถูกบันทึกครบและเป็นไปตามเป้าหมาย",
      viewAllInTable: "ดูทั้งหมดในตาราง",
      missingBadge: "ยังไม่บันทึก",
      andMore: "และอีก {count} รายการ",
    },
    breakdown: {
      title: "รายละเอียด KPI",
      subtitle: "{count} ตัวชี้วัด · ปีที่ {year} ณ ไตรมาส {quarter}",
      viewScorecards: "การ์ดสรุป",
      viewTable: "ตาราง",
      viewGroup: "ดูกลุ่มนี้",
      kpisMetLabel: "KPI ที่บรรลุเป้า",
      avgAchievementLabel: "ความสำเร็จเฉลี่ย",
      kpiCount: "{count} ตัวชี้วัด",
      actualShort: "ผล",
      targetShort: "เป้า",
      achievedBy: "สำเร็จ",
      statusLabel: "สถานะ",
      achievementLabel: "ความสำเร็จ",
      searchPlaceholder: "ค้นหาชื่อตัวชี้วัด…",
      filterAll: "ทั้งหมด",
      filterAtRisk: "เสี่ยง",
      filterWatch: "เฝ้าระวัง",
      filterHealthy: "ตามเป้า",
      filterNoData: "ไม่มีข้อมูล",
      sortLabel: "เรียงตาม",
      sortName: "ชื่อ (A–Z)",
      sortPctAsc: "ความสำเร็จ (ต่ำ → สูง)",
      sortPctDesc: "ความสำเร็จ (สูง → ต่ำ)",
      sortStatus: "ความเร่งด่วน",
      recordProgress: "บันทึกผลการดำเนินงาน",
      colKpi: "ตัวชี้วัด",
      colAnnualTarget: "เป้าหมายรายปี",
      colQuarterTarget: "เป้าหมาย Q{q}",
      colValue: "ผลงาน",
      colAchievement: "ความสำเร็จ",
      colStatus: "สถานะ",
      noMatchesTitle: "ไม่พบตัวชี้วัดที่ตรงกัน",
      noMatchesMessage: "ลองปรับคำค้นหาหรือตัวกรองสถานะ",
      clearFilters: "ล้างตัวกรอง",
      noKpisInGroupTitle: "ไม่มีตัวชี้วัดในกลุ่มนี้",
      noKpisInGroupMessage: "เลือกกลุ่มอื่น หรือล้างตัวกรอง",
    },
    status: {
      healthy: "ตามเป้า",
      watch: "เฝ้าระวัง",
      at_risk: "เสี่ยง",
      no_data: "ไม่มีข้อมูล",
      ungraded: "ไม่มีเกณฑ์",
    },
    issues: {
      title: "ปัญหาและแนวทางแก้ไข",
      subtitle: "{count} รายการ · ปีที่ {year} ถึงไตรมาส {quarter}",
      expandAll: "ขยายทั้งหมด",
      collapseAll: "ยุบทั้งหมด",
      colQuarter: "ไตรมาส",
      colIssue: "ปัญหา",
      colRemedy: "แนวทางแก้ไข",
      issueCount: "{count} รายการ",
      emptyTitle: "ไม่มีปัญหาที่บันทึกไว้",
      emptyMessage:
        "ปัญหาและแนวทางแก้ไขจะถูกกรอกรายไตรมาสในแบบฟอร์มบันทึกผลการดำเนินงาน โดยแถวที่คำนวณอัตโนมัติหรือดึงจากแหล่งข้อมูลจะไม่มีบันทึกนี้",
    },
    drawer: {
      titleFallback: "รายละเอียด KPI",
      openFullRecordAria: "เปิดหน้าบันทึกผลการดำเนินงานฉบับเต็ม",
      noDataRecorded: "ยังไม่มีข้อมูลบันทึก",
      ungraded: "ไม่มีเกณฑ์",
      close: "ปิด",
      openFullRecord: "เปิดบันทึกฉบับเต็ม",
      fedByNote:
        "ค่านี้คำนวณจากแหล่งข้อมูล “{name}” ไม่ได้กรอกด้วยตนเอง",
      targetVsActual: "เป้าหมายเทียบผลงาน",
      annualTargetY: "เป้าหมายรายปี (ปีที่ {year})",
      quarterTargetQ: "เป้าหมาย Q{q}",
      recordedValue: "ค่าที่บันทึก",
      carriedForwardNote:
        "ไตรมาสนี้ยังไม่มีค่าที่บันทึก โดยยกค่าล่าสุด {value} มาใช้คำนวณความก้าวหน้าด้านล่าง",
      progress: "ความก้าวหน้า",
      pctOfTarget: "{pct}% ของเป้าหมาย",
      noThresholds: "ยังไม่ได้ตั้งค่าเกณฑ์ประเมิน",
      issueAndSolution: "ปัญหาและแนวทางแก้ไข",
      recordedForQ: "บันทึกสำหรับ Q{q}",
      nothingRecorded: "ไม่มีข้อมูลบันทึกสำหรับไตรมาสนี้",
      issue: "ปัญหา",
      solution: "แนวทางแก้ไข",
      subKpis: "KPI ย่อย",
      contributingCount: "{count} ตัวชี้วัดองค์ประกอบ",
    },
  },
  dataTable: {
    title: "ตารางข้อมูล",
    loading: "กำลังโหลดตารางข้อมูล…",
    subtitle: "{count} ตัวชี้วัด · แต่ละปีแสดงค่า ณ ไตรมาส {quarter}",
    year: "ปีที่ {n}",
    name: "กลุ่ม / ตัวชี้วัด / ตัวชี้วัดย่อย",
    unit: "หน่วย",
    fiveYearTarget: "เป้าหมาย 5 ปี",
    expandAll: "ขยายทั้งหมด",
    collapseAll: "ยุบทั้งหมด",
    exportCsv: "ส่งออก CSV",
    emptyTitle: "ไม่มีตัวชี้วัดที่จะแสดง",
    emptyMessage: "ยังไม่มีรอบการรายงานผลที่ใช้งานอยู่ หรือไม่มีตัวชี้วัดประเภทที่เลือก",
    noKpisInGroup: "ไม่มีตัวชี้วัดในกลุ่มนี้",
    allSetsOption: "ทุกชุดยุทธศาสตร์ (ต่อเนื่อง)",
    allSetsDescription:
      "ผลการดำเนินงาน KPI ต่อเนื่องข้าม {count} ชุดยุทธศาสตร์ · {start}–{end}",
    allSetsBadge: "ต่อเนื่อง",
    nameFlat: "รหัส / ตัวชี้วัด / ตัวชี้วัดย่อย",
    overlapIndicator:
      "ปีที่ซ้อนทับ {year} — {record} (ปีที่ {yearNo}) ซ้อนทับกับ: {others}",
    priorRankingCodes: "รหัสเดิม: {codes}",
    unitChangedNote: "หน่วยนับเปลี่ยนข้ามชุด (หน่วยของช่องนี้: {unit})",
    flatShsHint:
      "ซ่อนการจัดกลุ่มในโหมดทุกชุด + SHS เนื่องจากหมวดหมู่ของแต่ละชุดอาจแตกต่างกัน",
    groupedByLatestSet: "จัดกลุ่มตามหมวดหมู่ของชุดล่าสุด ({start}–{end})",
    previousSetsGroup: "ชุดก่อนหน้า / หมวดหมู่อื่น",
    retiredBadge: "เฉพาะ {span}",
    historyChangesTitle: "มีการเปลี่ยนแปลงข้ามชุดยุทธศาสตร์",
  },
  dataSources: dataSourcesTh,
  kpiDetail: {
    titleFallback: "KPI",
    kpisCrumb: "KPI",
    headerDescription:
      "กำหนดรายละเอียดหลักของ KPI นี้ เป้าหมาย 5 ปี ตรรกะการคำนวณ และ KPI ย่อย",
    backToSet: "กลับไปยังชุด",
    unsavedChanges: "มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก",
    openFullPage: "เปิดหน้าแก้ไข KPI แบบเต็ม",
    discardTitle: "ละทิ้งการเปลี่ยนแปลงที่ยังไม่ได้บันทึก?",
    discardMessage: "การแก้ไข KPI นี้ยังไม่ได้บันทึก ต้องการปิดและละทิ้งการแก้ไขหรือไม่",
    discardConfirm: "ละทิ้ง",
    close: "ปิด",
    saveChanges: "บันทึกการเปลี่ยนแปลง",
    saving: "กำลังบันทึก…",
    draftBadgeTitle:
      "ฉบับร่าง: ยังไม่อยู่ในบันทึกผลการดำเนินงานจนกว่าจะบันทึกครั้งแรก บันทึกหนึ่งครั้งเพื่อเผยแพร่",
    deleteKpi: "ลบ KPI",
    deleteConfirmTitle: "ลบ KPI",
    deleteConfirmLabel: "ลบ",
    deleteMessage:
      'ลบ "{name}" หรือไม่? {subs} จะถูกลบออก และ KPI นี้จะหายไปจากบันทึกผลการดำเนินงานที่ยังใช้งานอยู่ บันทึกที่ปิดแล้วจะยังคงเก็บประวัติไว้ การดำเนินการนี้ไม่สามารถย้อนกลับได้',
    deleteSubsPhrase: "KPI ย่อย {count} รายการและเป้าหมายรายปีทั้งหมดของมัน",
    deleteSubsPhrasePlural: "KPI ย่อย {count} รายการและเป้าหมายรายปีทั้งหมดของมัน",
    deleteNoSubsPhrase: "เป้าหมายรายปีของมัน",
    coreConfig: "การตั้งค่าหลัก",
    name: "ชื่อ",
    category: "หมวดหมู่",
    routineCategory: "หมวดหมู่งานประจำ",
    kpiType: "ประเภท KPI",
    rankingNumber: "ลำดับตัวชี้วัด",
    rankingCode: "รหัสอันดับ KPI",
    rankingNumberPlaceholder: "เช่น 1",
    rankingCodePlaceholder: "เช่น K1-1",
    rankingNextHint: "ลำดับถัดไปที่ว่างในหมวดหมู่นี้: {next}",
    rankingCodeHint: "สร้างอัตโนมัติจากประเภท KPI หมวดหมู่ และลำดับตัวชี้วัด",
    rankingSelectCategoryHint: "เลือกหมวดหมู่และกรอกลำดับตัวชี้วัดเพื่อสร้างรหัส",
    rankingCategoryDisabledHint: "ใช้งานได้เมื่อประเภท KPI เป็น Strategic หรือ Operational",
    rankingRoutineDisabledHint: "ใช้งานได้เมื่อประเภท KPI เป็น Routine",
    rankingNeedCategoryError: "กรุณาเลือกหมวดหมู่เพื่อสร้างรหัสอันดับ KPI หรือล้างค่าลำดับตัวชี้วัด",
    rankingInvalidNumberError: "ลำดับตัวชี้วัดต้องเป็นจำนวนเต็มบวก",
    rankingDuplicateWarning: '{code} ถูกใช้งานแล้วโดย "{name}" ในชุดนี้',
    collectionPeriod: "รอบการเก็บข้อมูล",
    dataCollectMethod: "วิธีการเก็บข้อมูล",
    dataSourceUrl: "แหล่งข้อมูล (URL)",
    committeeInCharge: "คณะกรรมการผู้รับผิดชอบ",
    personInCharge: "ผู้รับผิดชอบ",
    description: "คำอธิบาย",
    uncategorised: "ไม่ระบุหมวดหมู่",
    unassigned: "ไม่ได้กำหนด",
    noRoutineCategories:
      "ยังไม่มีหมวดหมู่งานประจำในชุดนี้ — เพิ่มได้ที่ จัดการหมวดหมู่",
    selectCommitteeFirst:
      "เลือกคณะกรรมการผู้รับผิดชอบก่อนจึงจะเลือกบุคคลได้",
    notInCommittee: " — ไม่ได้อยู่ในคณะกรรมการ",
    edpexTopic: "หัวข้อ EdPEx",
    edpexArea: "ประเด็น EdPEx",
    edpexNone: "ไม่ระบุ",
    edpexChooseTopicFirst: "เลือกหัวข้อก่อน",
    edpexIndicatorCode: "รหัสตัวชี้วัด EdPEx",
    edpexIndicatorHint: "ลำดับตัวชี้วัดใน SAR ของ EdPEx เช่น 7.1ข-4",
    edpex: "EdPEx",
    placeholderDataMethod: "เช่น แบบสำรวจ, การส่งออกจากทะเบียน",
    placeholderUrl: "https://…",
    placeholderDescription: "KPI นี้วัดอะไร",
    annualTarget: "เป้าหมายรายปี (5 ปี)",
    annualTargetSubtitle: "เป้าหมายของแต่ละปีต้องไม่เกินเป้าหมาย 5 ปี",
    weight: "น้ำหนัก (%)",
    unit: "หน่วย",
    fiveYearTargetCap: "เป้าหมาย 5 ปี (เพดาน)",
    year: "ปีที่ {n}",
    capCaption: "เป้าหมายของแต่ละปีต้องไม่เกินเป้าหมาย 5 ปี{cap}",
    capError:
      "เป้าหมายปีที่ {year} ({value}) ต้องไม่เกินเป้าหมาย 5 ปี ({cap})",
    calcLogic: "ตรรกะการคำนวณ KPI",
    openInBuilder: "เปิดในเครื่องมือสร้างสูตร",
    linkedFormula: "สูตรที่เชื่อมโยง",
    selectFormula: "— เลือกสูตร —",
    noFormulaLinked:
      "ยังไม่ได้เชื่อมโยงสูตร — เลือกด้านบนหรือเปิดเครื่องมือสร้างสูตรเพื่อสร้างใหม่",
    noteBadge: "หมายเหตุ",
    customFormulaNote:
      "สูตรที่เชื่อมโยงเป็นการบันทึกวิธีคำนวณ KPI นี้ ไม่ได้ถูกคำนวณโดยอัตโนมัติ ในบันทึกผลการดำเนินงาน ค่ารายไตรมาสจะว่างไว้จนกว่าจะมีผู้กรอก",
    pooledNoPreview: " ไม่มีตัวอย่างที่นี่ — คลังเก็บเฉพาะเป้าหมายเท่านั้น",
    weightsBadge: "น้ำหนัก",
    weightWarning:
      "น้ำหนัก KPI ย่อยรวม {total}% ไม่ใช่ 100% การรวมแบบถ่วงน้ำหนักจะคูณ KPI ย่อยแต่ละตัวด้วยน้ำหนัก ÷ 100 โดยไม่ปรับสัดส่วนใหม่ ดังนั้น KPI นี้จึงอ่านค่าได้ {total}% ของค่าเฉลี่ยถ่วงน้ำหนักที่แท้จริง",
    quarterlyTarget: "เป้าหมายรายไตรมาส",
    quarterlyTargetHint:
      "วิธีกำหนดเป้าหมายของแต่ละไตรมาสในบันทึกผลการดำเนินงาน — ใช้กับ KPI นี้และ KPI ย่อยของมัน",
    kpiVariables: "ตัวแปรของ KPI",
    kpiVariablesHint:
      "ข้อมูลที่กรอกรายไตรมาสในบันทึกผลการดำเนินงาน (สำหรับ KPI ที่ไม่มี KPI ย่อย) ค่า = ตัวแปร 1{divisor}",
    divisorPercent: " ÷ ตัวแปร 2 × 100",
    divisorRatio: " ÷ ตัวแปร 2",
    variable1Name: "ตัวแปร 1 (ตัวตั้ง) — ชื่อ",
    variable2Name: "ตัวแปร 2 (ตัวหาร) — ชื่อ",
    placeholderVar1: "เช่น บัณฑิตที่มีงานทำ",
    placeholderVar2: "เช่น บัณฑิตทั้งหมด",
    placeholderVar2Disabled: "เปิดใช้งานสำหรับหน่วย Percent / Ratio",
    var1Required: "ต้องระบุชื่อตัวแปร 1 (ตัวตั้ง)",
    var2Required:
      "ต้องระบุชื่อตัวแปร 2 (ตัวหาร) เมื่อหน่วยเป็น Percent หรือ Ratio",
    thresholdSettings: "การตั้งค่าเกณฑ์",
    thresholdSubtitle:
      "เปอร์เซ็นต์ของเป้าหมาย — ≥ ตามเป้าคือปกติ, ≥ เฝ้าระวังคือสีเหลือง, ต่ำกว่าคือเสี่ยง",
    previewAtTarget: "ตัวอย่างที่เป้าหมาย 5 ปี",
    onTargetThreshold: "เกณฑ์ตามเป้า (≥)",
    watchThreshold: "เกณฑ์เฝ้าระวัง (≥)",
    rollup: "การรวมผล",
    subKpiCount: "KPI ย่อย {count} รายการ",
    subKpiCountPlural: "KPI ย่อย {count} รายการ",
    leafKpi: "KPI ปลายทาง (กรอกโดยตรง)",
    continuityTitle: "ความต่อเนื่องข้ามชุดยุทธศาสตร์",
    continuitySubtitle:
      "เชื่อมโยง KPI เดียวกันข้ามชุดแผน 5 ปี แม้รหัสลำดับ หมวดหมู่ หรือชื่อจะเปลี่ยนไป",
    continuityOnlyThisSet: "ยังไม่ได้เชื่อมโยงกับชุดยุทธศาสตร์อื่น",
    continuityLinkedCount: "เชื่อมโยงข้าม {count} ชุดยุทธศาสตร์",
    continuityLinkButton: "เชื่อมโยงกับชุดอื่น",
    continuityUnlinkButton: "ยกเลิกการเชื่อมโยง",
    continuityUnlinkTitle: "เริ่มชุดความต่อเนื่องใหม่หรือไม่?",
    continuityUnlinkMessage:
      "KPI นี้จะไม่เชื่อมโยงกับชุดยุทธศาสตร์ก่อนหน้าหรือถัดไปสำหรับประวัติข้ามชุด ข้อมูลผลการดำเนินงานที่บันทึกไว้จะยังคงอยู่",
    continuityUnlinkConfirm: "ยกเลิกการเชื่อมโยง",
    continuityModalTitle: "เชื่อมโยงกับ KPI ในชุดยุทธศาสตร์อื่น",
    continuityModalSubtitle:
      "เลือก KPI ที่ตรงกันจากชุดยุทธศาสตร์อื่นเพื่อให้ผลการดำเนินงานต่อเนื่องกัน",
    continuitySearchPlaceholder: "ค้นหาตามชื่อชุด รหัสลำดับ หรือชื่อ KPI…",
    continuityNoCandidates: "ไม่พบ KPI ที่สามารถเชื่อมโยงได้ในชุดยุทธศาสตร์อื่น",
    continuityLinkAction: "เชื่อมโยง",
    continuityCancel: "ยกเลิก",
    noSubKpisAggregate:
      "ไม่มี KPI ย่อยให้รวม — เพิ่มตัวชี้วัดองค์ประกอบด้านล่างเพื่อคำนวณค่า",
    previewFrom: "ตัวอย่างจาก KPI ย่อย {count} รายการ · เป้าหมาย 5 ปี",
    previewFromPlural: "ตัวอย่างจาก KPI ย่อย {count} รายการ · เป้าหมาย 5 ปี",
    formulaNotFound: "ไม่พบสูตร",
    calcType: {
      weighted_sum: {
        label: "ผลรวมถ่วงน้ำหนักของ KPI ย่อย",
        hint: "รวมค่าของ KPI ย่อยตามน้ำหนัก",
      },
      simple_average: {
        label: "ค่าเฉลี่ยอย่างง่าย",
        hint: "ค่าเฉลี่ยของ KPI ย่อยแบบไม่ถ่วงน้ำหนัก",
      },
      percent_of_total: {
        label: "เปอร์เซ็นต์ของผลรวม",
        hint: "ผลรวมความก้าวหน้าของ KPI ย่อย ÷ ผลรวมเป้าหมาย × 100",
      },
      ratio_of_total: {
        label: "อัตราส่วนของผลรวม",
        hint: "ผลรวมความก้าวหน้าของ KPI ย่อย ÷ ผลรวมเป้าหมาย",
      },
      combined_percent: {
        label: "เปอร์เซ็นต์รวม",
        hint: "ผลรวมตัวตั้งของ KPI ย่อย ÷ ผลรวมตัวหาร × 100",
      },
      combined_ratio: {
        label: "อัตราส่วนรวม",
        hint: "ผลรวมตัวตั้งของ KPI ย่อย ÷ ผลรวมตัวหาร",
      },
      custom_formula: {
        label: "สูตรกำหนดเอง",
        hint: "คำนวณจากสูตรที่เชื่อมโยง",
      },
    },
    calcPooled: {
      percent_of_total:
        "คำนวณในบันทึกผลการดำเนินงานเป็น ผลรวมความก้าวหน้าของ KPI ย่อย ÷ ผลรวมเป้าหมายของ KPI ย่อย × 100 สำหรับไตรมาสนั้น",
      ratio_of_total:
        "คำนวณในบันทึกผลการดำเนินงานเป็น ผลรวมความก้าวหน้าของ KPI ย่อย ÷ ผลรวมเป้าหมายของ KPI ย่อย สำหรับไตรมาสนั้น",
      combined_percent:
        "คำนวณในบันทึกผลการดำเนินงานเป็น ผลรวมตัวตั้งของ KPI ย่อย ÷ ผลรวมตัวหารของ KPI ย่อย × 100 สำหรับไตรมาสนั้น ใช้เมื่อ KPI ย่อยเป็นเปอร์เซ็นต์อยู่แล้ว",
      combined_ratio:
        "คำนวณในบันทึกผลการดำเนินงานเป็น ผลรวมตัวตั้งของ KPI ย่อย ÷ ผลรวมตัวหารของ KPI ย่อย สำหรับไตรมาสนั้น ใช้เมื่อ KPI ย่อยเป็นอัตราส่วนอยู่แล้ว",
    },
    period: {
      Q1: "ไตรมาส 1",
      Q2: "ไตรมาส 2",
      Q3: "ไตรมาส 3",
      Q4: "ไตรมาส 4",
      every_quarter: "ทุกไตรมาส",
    },
    quarterlyMode: {
      divide_equally: {
        label: "แบ่งเป้าหมายรายปีออกเป็นรายไตรมาส (ไตรมาสละ 25%)",
        hint: "สะสม — Q1 25%, Q2 50%, Q3 75%, Q4 100% ของเป้าหมายรายปี",
      },
      use_annual: {
        label: "ใช้เป้าหมายรายปีเป็นเป้าหมายของแต่ละไตรมาส",
        hint: "ทุกไตรมาสวัดเทียบกับเป้าหมายรายปีเต็ม",
      },
    },
  },
};

// Mirrors the `en` shape exactly (same keys, same nesting) but with plain
// string leaves — so `th` is compile-time checked for missing/extra keys.
export type Localized<T> = {
  [K in keyof T]: T[K] extends string ? string : Localized<T[K]>;
};
type Dictionary = Localized<typeof en>;

/** Both dictionaries, exported so the parity test can walk every key. */
export const DICTIONARIES: Record<Locale, unknown> = { en, th };

/** Union of every dotted key path in the dictionary, e.g. "nav.items.dashboard". */
export type TranslationKey = DotPaths<typeof en>;

type DotPaths<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : `${K}.${DotPaths<T[K]>}`;
}[keyof T & string];

function lookup(source: unknown, key: string): string | undefined {
  const value = key
    .split(".")
    .reduce<unknown>(
      (acc, part) =>
        acc && typeof acc === "object"
          ? (acc as Record<string, unknown>)[part]
          : undefined,
      source,
    );
  return typeof value === "string" ? value : undefined;
}

/**
 * Resolve a translation key for a locale. Framework-agnostic: used by the
 * client `useT()` hook and directly by server components. Falls back to the
 * default-locale string, then the raw key, and warns in dev on a miss so
 * not-yet-translated pages surface without breaking. Supports `{var}`
 * interpolation.
 */
export function translate(
  locale: Locale,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  let text =
    lookup(DICTIONARIES[locale], key) ??
    lookup(DICTIONARIES[DEFAULT_LOCALE], key);

  if (text === undefined) {
    if (process.env.NODE_ENV !== "production") {
      // eslint-disable-next-line no-console
      console.warn(`[i18n] missing translation for key: ${key}`);
    }
    return key;
  }

  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${name}\\}`, "g"), String(value));
    }
  }
  return text;
}

/** A bound translate function. `useT()` returns one for components; pure lib
 *  code takes one as an optional argument and defaults to `englishT`, so server
 *  paths and tests keep seeing the same English sentences. */
export type Translator = (
  key: TranslationKey,
  vars?: Record<string, string | number>,
) => string;

export const englishT: Translator = (key, vars) => translate("en", key, vars);
