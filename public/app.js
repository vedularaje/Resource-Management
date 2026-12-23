/**
 * Blue5Green Active Engineering Management & Utilization System
 * Interactive Drill-Down / Drill-Up Dashboard Controller
 */

// Application State
const state = {
  employees: [],
  filteredRoster: [],
  projects: [],
  stats: null,
  months: [],
  statusLegend: {},
  showAllRoster: false,
  matrixShowHours: false,
  matrixStatusFilter: 'Active',
  allEngineeringTeam: [],
  projectChartGrouping: 'account',
  projectChartCollapsed: false,
  hiring: null,
  selectedHiringRole: 'REQ-001',
  funnel1View: 'funnel',
  funnel2View: 'funnel',
  currentDrill: {
    practice: 'All',
    location: 'All',
    workplace: 'All',
    billingStatus: 'All',
    account: 'All',
    isDrilledDown: false
  },
  accountChartView: 'all',
  charts: {
    accountFte: null,
    geoPie: null,
    donut: null,
    capacity: null,
    projectResource: null,
    funnel1: null,
    funnel2: null
  },
  authUser: null,
  currentRole: localStorage.getItem('b5g_user_role') || 'Delivery',
  currentUser: 'Rajesh Vedula',
  dashboardNotes: null,
  auditLogs: [],
  filteredAuditLogs: [],
  timesheetData: null,
  activeTsPeriod: '',
  modalDirty: {
    addEmployeeModal: false,
    projectReviewModal: false,
    hiringTableModal: false,
    notesDrawerModal: false,
    tsEntryModal: false
  }
};

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
  initNavigation();
  initGlobalSearch();
  initModalHandlers();

  // Check user authentication gate
  const isAuthenticated = await initAuthCheck();
  if (isAuthenticated) {
    initRoleSwitcher();
    await loadInitialData();
    await loadDashboardNotes();
    await updateAuditBadgeCount();
  }
});

function setModalDirty(modalId, isDirty) {
  if (!state.modalDirty) state.modalDirty = {};
  state.modalDirty[modalId] = !!isDirty;
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.toggle('has-unsaved-changes', !!isDirty);
    const saveBtn = modal.querySelector('button[type="submit"], #btnSaveHiringTable, #btnSaveDashboardNotes');
    if (saveBtn) {
      saveBtn.classList.toggle('btn-pulse-unsaved', !!isDirty);
    }
  }
}

function canCloseModalSafely(modalId) {
  if (!state.modalDirty || !state.modalDirty[modalId]) return true;
  return window.confirm(
    'You have unsaved changes in this form.\n\nClick OK to discard changes and close, or Cancel to stay on the form.'
  );
}

function isAnyFormOrNoteDirty() {
  const dirtyModals = state.modalDirty
    ? Object.keys(state.modalDirty).some(id => {
        if (!state.modalDirty[id]) return false;
        const el = document.getElementById(id);
        return !!(el && el.classList.contains('active'));
      })
    : false;
  const sidebarSync = document.getElementById('sidebarNotesSync');
  const notesDirty = !!(sidebarSync && sidebarSync.classList.contains('dirty'));
  return dirtyModals || notesDirty;
}

function dispatchSafeModalClose(modalId) {
  if (modalId === 'addEmployeeModal') return closeAddEmployeeModal();
  if (modalId === 'projectReviewModal') return closeProjectReviewModal();
  if (modalId === 'hiringTableModal') return closeHiringTableModal();
  if (modalId === 'notesDrawerModal') return closeNotesDrawer();
  if (modalId === 'resourceDetailModal') return closeResourceDetailModal();
  if (modalId === 'auditTrailModal') return closeAuditTrailModal();
  if (modalId === 'tsEntryModal') return closeTimesheetEntryModal();
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('active', 'open');
}

function initModalHandlers() {
  let backdropMouseDownTarget = null;

  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('mousedown', (e) => {
      backdropMouseDownTarget = e.target;
    });

    backdrop.addEventListener('click', (e) => {
      // Only handle direct clicks that started and ended on the backdrop itself (ignore text-selection drags)
      if (e.target === backdrop && backdropMouseDownTarget === backdrop) {
        dispatchSafeModalClose(backdrop.id);
      }
      backdropMouseDownTarget = null;
    });
  });

  // Track edits inside editable popup forms without auto-saving on scroll or field switch
  ['addEmployeeModal', 'projectReviewModal', 'hiringTableModal', 'tsEntryModal'].forEach(modalId => {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    const markDirty = (e) => {
      // Ignore search boxes inside dropdown pickers
      if (e.target && e.target.id === 'certPickerSearch') return;
      if (modal.classList.contains('active')) {
        setModalDirty(modalId, true);
      }
    };
    modal.addEventListener('input', markDirty);
    modal.addEventListener('change', markDirty);
  });

  // Prevent mouse-wheel scrolling from silently changing focused <input type="number"> values inside popups
  document.addEventListener('wheel', (e) => {
    const activeEl = document.activeElement;
    if (
      activeEl &&
      activeEl.tagName === 'INPUT' &&
      activeEl.type === 'number' &&
      activeEl.closest('.modal-dialog')
    ) {
      activeEl.blur();
    }
  }, { passive: true });

  // Warn user before closing or refreshing the browser window if any popup/note has unsaved edits
  window.addEventListener('beforeunload', (e) => {
    if (isAnyFormOrNoteDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openOrder = [
        'notesDrawerModal',
        'auditTrailModal',
        'tsEntryModal',
        'hiringTableModal',
        'projectReviewModal',
        'addEmployeeModal',
        'resourceDetailModal'
      ];
      for (const id of openOrder) {
        const el = document.getElementById(id);
        if (el && el.classList.contains('active')) {
          dispatchSafeModalClose(id);
          break;
        }
      }
    }
  });
}

// Navigation Handling
function initNavigation() {
  const navItems = document.querySelectorAll('.sidebar-nav .nav-item');
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      const pageId = item.getAttribute('data-page');
      if (pageId) {
        e.preventDefault();
        switchPage(pageId);
      }
    });
  });

  // Mobile menu toggle
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const sidebar = document.getElementById('sidebar');
  const closeBtn = document.getElementById('sidebarCloseBtn');

  if (mobileBtn && sidebar) {
    mobileBtn.addEventListener('click', () => sidebar.classList.add('open'));
  }
  if (closeBtn && sidebar) {
    closeBtn.addEventListener('click', () => sidebar.classList.remove('open'));
  }
}

function switchPage(pageId) {
  document.body.classList.toggle('is-dashboard-page', pageId === 'dashboard');

  document.querySelectorAll('.sidebar-nav .nav-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('data-page') === pageId);
  });

  document.querySelectorAll('.page-content .page').forEach(page => {
    page.classList.remove('active');
  });

  const targetPage = document.getElementById(`page-${pageId}`);
  if (targetPage) {
    targetPage.classList.add('active');
  }

  // Update Page Header Info
  const titleMap = {
    dashboard: 'Active Engineering Dashboard',
    employees: 'Active Engineering Directory',
    resources: '16-Month Utilization Matrix',
    timesheets: 'Timesheet & Assignment Reconciliation',
    hiring: 'Hiring & Recruitment Pipeline',
    projects: 'Projects Repository',
    certifications: 'Salesforce Certifications Hub'
  };

  const pageTitle = document.getElementById('pageTitle');
  if (pageTitle) pageTitle.textContent = titleMap[pageId] || titleMap.dashboard;
  const pageSubtitle = document.getElementById('pageSubtitle');
  if (pageSubtitle) pageSubtitle.remove();

  // Specific page renderers
  if (pageId === 'employees') renderDirectory();
  if (pageId === 'resources') {
    const gVal = (document.getElementById('globalSearch')?.value || '').trim();
    const mInput = document.getElementById('matrixSearch');
    if (mInput && gVal) mInput.value = gVal;
    renderMatrix();
  }
  if (pageId === 'timesheets') loadTimesheetsPage(state.activeTsPeriod);
  if (pageId === 'hiring') renderHiringPipeline();
  if (pageId === 'projects') renderProjects();
  if (pageId === 'certifications') renderCertificationsHub();

  // Close mobile sidebar if open
  const sidebar = document.getElementById('sidebar');
  if (sidebar) sidebar.classList.remove('open');
}

// Global Search
function initGlobalSearch() {
  const searchInput = document.getElementById('globalSearch');
  if (!searchInput) return;

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchInput && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  searchInput.addEventListener('input', (e) => {
    const val = e.target.value.toLowerCase().trim();
    const activePage = document.querySelector('.page-content .page.active');
    if (!activePage) return;

    if (activePage.id === 'page-dashboard') {
      const rosterSearch = document.getElementById('rosterSearch');
      if (rosterSearch) {
        rosterSearch.value = val;
        filterRosterTable();
      }
    } else if (activePage.id === 'page-employees') {
      const dirSearch = document.getElementById('dirSearch');
      if (dirSearch) {
        dirSearch.value = val;
        applyDirectoryFilters();
      }
    } else if (activePage.id === 'page-resources') {
      const matrixSearch = document.getElementById('matrixSearch');
      if (matrixSearch) {
        matrixSearch.value = val;
      }
      filterMatrixTable();
    } else if (activePage.id === 'page-projects') {
      const projSearch = document.getElementById('projSearch');
      if (projSearch) {
        projSearch.value = val;
        applyProjectFilters();
      }
    } else if (activePage.id === 'page-hiring') {
      const candidateSearch = document.getElementById('hiringCandidateSearchInput');
      if (candidateSearch) {
        candidateSearch.value = val;
      }
      filterCandidateStream(val);
    } else if (activePage.id === 'page-certifications') {
      const certSearch = document.getElementById('certSearchInput');
      if (certSearch) {
        certSearch.value = val;
        filterCertTable();
      }
    }
  });
}

function onMatrixSearchInput(val) {
  const globalSearch = document.getElementById('globalSearch');
  if (globalSearch && document.activeElement === document.getElementById('matrixSearch')) {
    globalSearch.value = val;
  }
  filterMatrixTable();
}

/**
 * Universal Multi-Token / Multi-Criteria Query Matcher
 * Supports:
 * - Comma-separated OR clauses: "Nirmal, Pavan" or "Dev USA, QA India"
 * - Space-separated AND tokens within clauses: "Dev USA" requires both 'dev' AND 'usa'
 * - Matches across all employee attributes (name, ID, practice, location, project, status, skills, certs)
 */
function matchMultiQuery(searchableString, query) {
  if (!query) return true;
  const text = String(searchableString || '').toLowerCase();
  const orClauses = query.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (orClauses.length === 0) return true;

  return orClauses.some(clause => {
    const andTokens = clause.split(/\s+/).filter(Boolean);
    if (andTokens.length === 0) return true;
    return andTokens.every(tok => text.includes(tok));
  });
}

// Load Initial Data
async function loadInitialData() {
  try {
    const [statsRes, empRes, projRes, resRes, hiringRes, tsRes] = await Promise.all([
      fetch('/api/stats'),
      fetch('/api/employees'),
      fetch('/api/projects'),
      fetch('/api/resources'),
      fetch('/api/hiring').catch(() => null),
      fetch('/api/timesheets').catch(() => null)
    ]);

    state.stats = await statsRes.json();
    const empData = await empRes.json();
    state.employees = empData.employees || [];
    state.filteredRoster = [...state.employees];

    const projData = await projRes.json();
    state.projects = projData.projects || [];

    const resData = await resRes.json();
    state.months = resData.months || [];
    state.statusLegend = resData.statusLegend || {};
    state.allEngineeringTeam = resData.allResources || resData.resources || [];

    if (hiringRes && hiringRes.ok) {
      state.hiring = await hiringRes.json();
    } else {
      state.hiring = defaultHiringData;
    }

    if (tsRes && tsRes.ok) {
      state.timesheetData = await tsRes.json();
      state.activeTsPeriod = state.timesheetData?.activePeriod?.period || '';
      const navTs = document.getElementById('navTimesheetCount');
      if (navTs) navTs.textContent = state.timesheetData?.activePeriod?.entries?.length || 0;
    }

    updateNavCounters();
    renderDashboard(state.stats);

  } catch (err) {
    console.error('Failed to load initial data:', err);
    showToast('Failed to load application data. Check server connection.', 'error');
  }
}

function isLeadershipMember(eng) {
  const practiceShort = (eng?.practiceShort || '').trim().toLowerCase();
  const billingStatus = (eng?.billingStatus || '').trim().toLowerCase();
  const practice = (eng?.practice || '').toLowerCase();
  return practiceShort === 'leadership' || billingStatus === 'leadership' || practice.includes('leadership');
}

function roundCap(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function fmtCap(val) {
  const r = roundCap(val);
  return Number.isInteger(r) ? String(r) : String(r);
}

function resolveAccountProjectPair(rawAcc, rawProj) {
  let account = (rawAcc || '').trim();
  const project = (rawProj || 'Bench / Unassigned').replace(/\r?\n/g, ' ').trim();
  if (account && account.toLowerCase().includes('blue5green')) account = 'Blue Gamma';
  if (account && project && account !== 'Bench' && project !== 'Bench / Unassigned' && !project.toLowerCase().includes('bench')) {
    return { account, project };
  }
  const pa = project.toLowerCase();
  if (pa.includes('pgim')) return { account: 'PGIM', project: 'PGIM' };
  if (pa.includes('axis bank')) return { account: 'Salesforce', project: 'Axis Bank' };
  if (pa.includes('ajg')) return { account: 'Salesforce', project: 'AJG' };
  if (pa.includes('centene')) return { account: 'Salesforce', project: 'Centene' };
  if (pa.includes('veeam')) return { account: 'Salesforce', project: 'Veeam' };
  if (pa.includes('manulife')) return { account: 'Cognizant', project: 'Manulife - GA' };
  if (pa.includes('canada life') || pa.includes('canadalife')) return { account: 'Cognizant', project: 'CanadaLife' };
  if (pa.includes('natixis')) return { account: 'Natixis', project: 'Natixis' };
  if (pa.includes('cynergy') || pa.includes('cynegry') || pa.includes('zensar')) return { account: 'Zensar', project: 'Cynegry' };
  if (pa.includes('oregon') || pa.includes('luwa')) return { account: 'Oregon', project: 'Oregon' };
  if (pa.includes('orthotech')) return { account: 'OrthoTech', project: 'OrthoTech' };
  if (pa.includes('blue gamma')) return { account: 'Blue Gamma', project: 'Blue Gamma' };
  if (pa.includes('sf')) return { account: 'Salesforce', project: 'SF' };
  return { account: account || 'Bench', project };
}

function getEmployeeAllocations(eng) {
  if (eng && Array.isArray(eng.allocations) && eng.allocations.length > 0) {
    return eng.allocations.map(a => ({
      account: (a.account || eng.account || 'Bench').trim(),
      projectAssignment: (a.projectAssignment || eng.projectAssignment || 'Bench / Unassigned').trim(),
      billingStatus: (a.billingStatus || eng.billingStatus || 'Bench').trim(),
      allocationPct: Number.isFinite(Number(a.allocationPct)) && Number(a.allocationPct) > 0 ? roundCap(a.allocationPct) : 100
    }));
  }
  return [{
    account: (eng?.account || 'Bench').trim(),
    projectAssignment: (eng?.projectAssignment || 'Bench / Unassigned').trim(),
    billingStatus: (eng?.billingStatus || 'Bench').trim(),
    allocationPct: 100
  }];
}

function renderAllocationsCellHtml(eng) {
  const allocs = getEmployeeAllocations(eng);
  const totalPct = roundCap(allocs.reduce((s, a) => s + a.allocationPct, 0));
  const remPct = Math.max(0, roundCap(100 - totalPct));

  if (allocs.length === 1 && remPct === 0) {
    const a = allocs[0];
    const label = a.projectAssignment || 'Bench / Unassigned';
    const shortLabel = label.length > 22 ? `${label.slice(0, 22)}...` : label;
    return `
      <div class="alloc-table-stack" title="${escapeHTML(`${a.account} > ${label} (${a.allocationPct}% ${a.billingStatus})`)}">
        <span class="project-pill">${escapeHTML(shortLabel)}</span>
        <span class="alloc-pct-tag">${fmtCap(a.allocationPct)}%</span>
      </div>
    `;
  }

  const pills = allocs.map(a => {
    const shortProj = a.projectAssignment.length > 16 ? `${a.projectAssignment.slice(0, 16)}...` : a.projectAssignment;
    return `
      <span class="project-pill" title="${escapeHTML(`${a.account} > ${a.projectAssignment} (${a.allocationPct}% ${a.billingStatus})`)}">
        ${escapeHTML(shortProj)} <strong>(${fmtCap(a.allocationPct)}%)</strong>
      </span>
    `;
  });

  if (remPct > 0 && !isLeadershipMember(eng)) {
    pills.push(`<span class="badge badge-bench" title="Unallocated Bench Capacity">Bench (${fmtCap(remPct)}%)</span>`);
  }

  return `<div class="alloc-table-stack">${pills.join('')}</div>`;
}

function updateNavCounters() {
  const empCountEl = document.getElementById('navEmployeeCount');
  const projCountEl = document.getElementById('navProjectCount');
  const certCountEl = document.getElementById('navCertCount');
  const hiringCountEl = document.getElementById('navHiringCount');

  const deliveryEmployees = state.employees.filter(e => !isLeadershipMember(e));
  if (empCountEl) empCountEl.textContent = deliveryEmployees.length;
  if (projCountEl) projCountEl.textContent = state.projects.length;
  if (certCountEl && state.stats) certCountEl.textContent = state.stats.totalCertifications || 359;
  if (hiringCountEl && state.hiring && state.hiring.meta) {
    hiringCountEl.textContent = state.hiring.meta.totalSubmissions || 55;
  }
}

// ================= DASHBOARD RENDERERS (2-ROW LAYOUT) =================

function renderDashboard(stats) {
  renderDashboardKPIs(stats);
  renderMetricChips(stats);
  renderAccountFteChart(stats);
  renderPracticesFunnel(stats);
  renderBillingDonutChart(stats);
  renderCapacityTrendChart(stats);
  updateRow2Visibility();
  renderRosterTable(state.filteredRoster);
}

function renderDashboardKPIs(stats) {
  if (!stats) return;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  const leadText = stats.leadershipCount > 0 ? ` + ${stats.leadershipCount} Lead` : '';
  setEl('col1PoolBadge', `${stats.totalActiveEngineers} Headcount · ${stats.deliveryCount} Delivery`);
  setEl('kpiTotalEngineers', stats.totalActiveEngineers);
  setEl('kpiHeadcountSub', `${stats.deliveryCount} Delivery${leadText}`);

  setEl('kpiUtilizationRate', `${stats.utilizationRate}%`);
  setEl('kpiBilledCount', fmtCap(stats.billedCount));
  setEl('kpiDeliveryCountSub', stats.deliveryCount);

  setEl('kpiEffectiveRate', `${stats.effectiveUtilizationRate}%`);
  setEl('kpiMappedCount', fmtCap(stats.mappedCount));

  setEl('kpiMixRatio', `${stats.onsiteCount} / ${stats.offshoreCount}`);
  setEl('kpiOnsitePct', `${stats.onsitePct}%`);
  setEl('kpiOffshorePct', `${stats.offshorePct}%`);

  setEl('kpiTotalCerts', stats.totalCertifications);
  setEl('kpiAvgCerts', stats.avgCertsPerEngineer);

  setEl('kpiActiveProjects', stats.activeProjects || 21);
  setEl('kpiTotalProjects', stats.totalProjects || 29);

  // Prompt bar counts reflect full overview totals
  if (!state.currentDrill.isDrilledDown) {
    setEl('promptBenchCount', fmtCap(stats.benchCount || 0));
    setEl('promptAllCount', stats.totalActiveEngineers || state.employees.length);
  }
}

function renderMetricChips(stats) {
  if (!stats) return;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('lblChipsGeo', `GEOGRAPHY (${stats.totalActiveEngineers})`);
  setEl('lblChipsCert', `CERT TRACKS (${stats.totalCertifications})`);

  // 1. Geography Chips (Includes Leadership to match GEOGRAPHY Pie Chart & Headcount)
  const geoEl = document.getElementById('chipsGeography');
  if (geoEl) {
    const locs = stats.locationBreakdown || {};
    const hubs = [
      { key: 'Hyderabad', label: 'Hyd' },
      { key: 'Chennai', label: 'Chn' },
      { key: 'Remote', label: 'Rem' },
      { key: 'USA', label: 'USA' },
      { key: 'Bengaluru', label: 'Blr' }
    ];
    geoEl.innerHTML = hubs.map(h => {
      const count = locs[h.key] || 0;
      const isActive = state.currentDrill.location === h.key;
      return `<button type="button" class="metric-chip ${isActive ? 'active' : ''}" onclick="drillByLocation('${h.key}')" title="Filter by ${h.key}">${h.label} <strong>${count}</strong></button>`;
    }).join('');
  }

  // 2. Certification Track Chips (Clicking opens Certifications Hub filtered to track)
  const certEl = document.getElementById('chipsCertTracks');
  if (certEl) {
    const tracks = stats.certTrackCounts || {};
    const archCount = (tracks['Architect'] || 0) + (tracks['Domain Architect'] || 0) + (tracks['Architect - Specialization'] || 0);
    const trackPills = [
      { label: 'Dev', keyword: 'Developer', count: tracks['Developer'] || 0 },
      { label: 'Admin', keyword: 'Administrator', count: tracks['Administrator'] || 0 },
      { label: 'Arch', keyword: 'Architect', count: archCount },
      { label: 'Auto', keyword: 'OmniStudio', count: tracks['Automation'] || 0 },
      { label: 'Cloud', keyword: 'Cloud', count: tracks['Cloud'] || 0 },
      { label: 'AI', keyword: 'Agentforce', count: tracks['Agentforce'] || 0 }
    ];
    certEl.innerHTML = trackPills.map(t =>
      `<button type="button" class="metric-chip" onclick="jumpToCertTrack('${t.keyword}')" title="Explore ${t.keyword} credentials in Certifications Hub">${t.label} <strong>${t.count}</strong></button>`
    ).join('');
  }
}

function jumpToCertTrack(keyword) {
  switchPage('certifications');
  const input = document.getElementById('certSearchInput');
  if (input) {
    input.value = keyword;
    filterCertTable();
  }
}

// Toggle view between 'all' (all mapped FTEs & Consultants from Resource vs Project mapping) and 'engineers' (active engineering roster)
function setAccountChartView(view) {
  state.accountChartView = view;
  const btnAll = document.getElementById('btnAccAll');
  const btnEng = document.getElementById('btnAccEng');
  if (btnAll) btnAll.classList.toggle('active', view === 'all');
  if (btnEng) btnEng.classList.toggle('active', view === 'engineers');
  renderAccountFteChart(state.stats);
}

// Chart 1: ACCOUNTS (FTE vs CONSULTANTS) [Horizontal Stacked Bar Chart]
function renderAccountFteChart(stats) {
  const canvas = document.getElementById('accountFteChart');
  const badge = document.getElementById('accFteChartBadge');
  if (!canvas) return;

  if (state.charts.accountFte) {
    state.charts.accountFte.destroy();
    state.charts.accountFte = null;
  }

  const isAllView = (state.accountChartView !== 'engineers');
  const accMap = {};

  if (isAllView) {
    // Mode 1: All Mapped FTEs & Consultants (from project mappings / stats.accountBreakdown)
    if (stats && stats.accountBreakdown && Object.keys(stats.accountBreakdown).length > 0) {
      Object.assign(accMap, JSON.parse(JSON.stringify(stats.accountBreakdown)));
    } else if (Array.isArray(state.projects) && state.projects.length > 0) {
      state.projects.forEach(p => {
        const acc = p.account || 'Internal';
        if (!accMap[acc]) accMap[acc] = { account: acc, fte: 0, consultant: 0, total: 0 };
        accMap[acc].fte += (p.fteCount || 0);
        accMap[acc].consultant += (p.consultantCount || 0);
        accMap[acc].total += (p.totalHeadcount || 0);
      });
    }
  } else {
    // Mode 2: Active Engineers (from state.employees or state.filteredRoster)
    const pool = (state.filteredRoster && state.filteredRoster.length > 0)
      ? state.filteredRoster
      : state.employees;

    pool.forEach(e => {
      const isCons = (e.empType || '').toLowerCase().includes('consultant');
      const allocs = getEmployeeAllocations(e);
      let empSumPct = 0;

      allocs.forEach(a => {
        empSumPct += a.allocationPct;
        const w = roundCap(a.allocationPct / 100);
        let acc = a.account || 'Bench';
        if (acc.toLowerCase().includes('blue5green')) acc = 'Blue Gamma';
        if (!accMap[acc]) accMap[acc] = { account: acc, fte: 0, consultant: 0, total: 0 };
        if (isCons) accMap[acc].consultant = roundCap(accMap[acc].consultant + w);
        else accMap[acc].fte = roundCap(accMap[acc].fte + w);
        accMap[acc].total = roundCap(accMap[acc].total + w);
      });

      const remPct = Math.max(0, roundCap(100 - empSumPct));
      if (remPct > 0 && !isLeadershipMember(e)) {
        const wBench = roundCap(remPct / 100);
        if (!accMap['Bench']) accMap['Bench'] = { account: 'Bench', fte: 0, consultant: 0, total: 0 };
        if (isCons) accMap['Bench'].consultant = roundCap(accMap['Bench'].consultant + wBench);
        else accMap['Bench'].fte = roundCap(accMap['Bench'].fte + wBench);
        accMap['Bench'].total = roundCap(accMap['Bench'].total + wBench);
      }
    });
  }

  // Sort accounts by total descending
  const items = Object.values(accMap).filter(a => a.total > 0).sort((a, b) => b.total - a.total);
  
  const totalFte = roundCap(items.reduce((sum, it) => sum + (it.fte || 0), 0));
  const totalConsultants = roundCap(items.reduce((sum, it) => sum + (it.consultant || 0), 0));
  const grandTotal = fmtCap(totalFte + totalConsultants);

  if (badge) {
    badge.textContent = `${grandTotal} Mapped`;
  }

  const labels = items.map(it => it.account);
  const fteData = items.map(it => it.fte);
  const consultantData = items.map(it => it.consultant);

  const ctx = canvas.getContext('2d');
  state.charts.accountFte = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'FTE',
          data: fteData,
          backgroundColor: '#2563eb',
          hoverBackgroundColor: '#1d4ed8',
          borderRadius: 3,
          barPercentage: 0.72,
          categoryPercentage: 0.82
        },
        {
          label: 'Consultant',
          data: consultantData,
          backgroundColor: '#f59e0b',
          hoverBackgroundColor: '#d97706',
          borderRadius: 3,
          barPercentage: 0.72,
          categoryPercentage: 0.82
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt, elements) => {
        if (elements.length > 0) {
          const idx = elements[0].index;
          const clickedAccount = labels[idx];
          toggleDrillFilter('drillFilterAccount', clickedAccount);
        }
      },
      scales: {
        x: {
          stacked: true,
          beginAtZero: true,
          grid: {
            color: 'rgba(226, 232, 240, 0.6)',
            drawBorder: false
          },
          ticks: {
            font: { family: 'Plus Jakarta Sans', size: 9.5, weight: '500' },
            color: '#64748b',
            precision: 0
          }
        },
        y: {
          stacked: true,
          grid: { display: false },
          ticks: {
            autoSkip: false, // Guarantees all account labels are displayed without skipping
            font: { family: 'Plus Jakarta Sans', size: 10, weight: '600' },
            color: '#1e293b',
            padding: 3
          }
        }
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          align: 'end',
          labels: {
            boxWidth: 9,
            boxHeight: 9,
            padding: 8,
            font: { family: 'Plus Jakarta Sans', size: 10, weight: '600' },
            color: '#475569',
            usePointStyle: true,
            pointStyle: 'circle',
            generateLabels: () => [
              {
                text: `FTE (${totalFte})`,
                fillStyle: '#2563eb',
                strokeStyle: '#2563eb',
                lineWidth: 0,
                pointStyle: 'circle',
                hidden: false,
                datasetIndex: 0
              },
              {
                text: `Consultant (${totalConsultants})`,
                fillStyle: '#f59e0b',
                strokeStyle: '#f59e0b',
                lineWidth: 0,
                pointStyle: 'circle',
                hidden: false,
                datasetIndex: 1
              }
            ]
          }
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          titleFont: { family: 'Plus Jakarta Sans', size: 12, weight: '700' },
          bodyFont: { family: 'Plus Jakarta Sans', size: 11, weight: '500' },
          padding: 10,
          cornerRadius: 6,
          callbacks: {
            title: (tooltipItems) => tooltipItems[0].label,
            label: (context) => {
              const it = items[context.dataIndex];
              const val = context.raw || 0;
              const pct = it.total > 0 ? ((val / it.total) * 100).toFixed(1) : '0';
              return ` ${context.dataset.label}: ${val} (${pct}%)`;
            },
            afterBody: (tooltipItems) => {
              const idx = tooltipItems[0].dataIndex;
              const it = items[idx];
              return ` Total: ${it.total} resources\n (Click bar to filter by ${it.account})`;
            }
          }
        }
      }
    }
  });
}

// Chart 1 (Legacy / Fallback): GEOGRAPHY [Pie Chart] (Includes Leadership — Total Headcount)
function renderGeographyPieChart(stats) {
  const canvas = document.getElementById('geographyPieChart');
  const badge = document.getElementById('geoChartBadge');
  if (badge) badge.textContent = `Total Headcount (${stats.totalActiveEngineers})`;
  if (!canvas) return;

  if (state.charts.geoPie) state.charts.geoPie.destroy();

  const locs = stats.locationBreakdown || {};
  const entries = [
    { key: 'Hyderabad', color: '#4338ca' },
    { key: 'Chennai', color: '#0284c7' },
    { key: 'Remote', color: '#64748b' },
    { key: 'USA', color: '#d97706' },
    { key: 'Bengaluru', color: '#7c3aed' }
  ].filter(e => (locs[e.key] || 0) > 0);

  const labels = entries.map(e => e.key);
  const values = entries.map(e => locs[e.key] || 0);
  const colors = entries.map(e => e.color);

  const ctx = canvas.getContext('2d');
  state.charts.geoPie = new Chart(ctx, {
    type: 'pie',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: colors,
        borderColor: '#ffffff',
        borderWidth: 2,
        hoverOffset: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt, elements) => {
        if (elements.length > 0) {
          const idx = elements[0].index;
          drillByLocation(labels[idx]);
        }
      },
      plugins: {
        legend: {
          position: 'right',
          labels: {
            boxWidth: 10,
            padding: 8,
            font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' },
            generateLabels: (chart) => {
              const data = chart.data;
              return data.labels.map((label, i) => ({
                text: `${label} (${data.datasets[0].data[i]})`,
                fillStyle: data.datasets[0].backgroundColor[i],
                strokeStyle: '#ffffff',
                lineWidth: 1,
                index: i
              }));
            }
          }
        },
        tooltip: {
          callbacks: {
            label: (context) => {
              const val = context.raw || 0;
              const total = stats.totalActiveEngineers || 1;
              const pct = ((val / total) * 100).toFixed(1);
              return ` ${context.label}: ${val} Engineers (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

// Chart 2: PRACTICES [Funnel Chart] (Excludes Leadership)
function renderPracticesFunnel(stats) {
  const container = document.getElementById('practicesFunnelContainer');
  const badge = document.getElementById('pracChartBadge');
  if (badge) badge.textContent = `Funnel (${stats.deliveryCount})`;
  if (!container) return;

  const pracs = stats.practiceBreakdown || {};
  const total = stats.deliveryCount || 0;

  if (total === 0) {
    container.innerHTML = `<div class="text-muted" style="text-align:center; font-size:12px; padding:20px;">No delivery practice data for current selection.</div>`;
    return;
  }

  const stageMeta = {
    Dev: { label: 'Dev', color: '#4338ca' },
    QA: { label: 'QA', color: '#059669' },
    BA: { label: 'BA', color: '#d97706' },
    DevOps: { label: 'DevOps', color: '#0284c7' }
  };

  // Sort stages descending by headcount to form a true funnel
  const ordered = Object.keys(pracs)
    .filter(k => pracs[k] > 0 && stageMeta[k])
    .map(k => ({ key: k, count: pracs[k], ...stageMeta[k] }))
    .sort((a, b) => b.count - a.count);

  // Bounded progressive funnel widths (between 96% and 38%) so small tiers stay clickable & readable
  const maxVal = ordered[0] ? ordered[0].count : 1;
  container.innerHTML = ordered.map((stage, idx) => {
    const ratio = stage.count / maxVal;
    const widthPct = Math.max(36, Math.round(32 + ratio * 64 - idx * 4));
    const sharePct = ((stage.count / total) * 100).toFixed(1);
    const isActive = state.currentDrill.practice === stage.key;

    return `
      <div class="funnel-stage ${isActive ? 'active' : ''}" onclick="drillByPractice('${stage.key}')" title="Click to drill down to ${stage.label}">
        <span class="funnel-label">${stage.label}</span>
        <div class="funnel-track">
          <div class="funnel-bar" style="width: ${widthPct}%; background: ${stage.color};">
            ${stage.count}
          </div>
        </div>
        <span class="funnel-meta">${sharePct}%</span>
      </div>
    `;
  }).join('');
}

// Chart 3: Allocation & Billing Status [Donut Chart] (Excludes Leadership)
function renderBillingDonutChart(stats) {
  const canvas = document.getElementById('billingDonutChart');
  const pctEl = document.getElementById('donutCenterPct');
  const badgeEl = document.getElementById('utilRateBadge');
  const legendEl = document.getElementById('donutMiniLegend');

  if (pctEl) pctEl.textContent = `${stats.utilizationRate}%`;
  if (badgeEl) badgeEl.textContent = `${stats.utilizationRate}% Billed`;

  const series = [
    { key: 'Billed', label: 'Billed', val: roundCap(stats.billedCount || 0), color: '#10b981' },
    { key: 'Bench', label: 'Bench', val: roundCap(stats.benchCount || 0), color: '#ef4444' },
    { key: 'Mapped', label: 'Mapped', val: roundCap(stats.mappedCount || 0), color: '#8b5cf6' }
  ];

  if (legendEl) {
    legendEl.innerHTML = series.map(s => {
      const isActive = state.currentDrill.billingStatus === s.key;
      return `
        <div class="donut-legend-row ${isActive ? 'active' : ''}" onclick="drillByBilling('${s.key}')" title="Click to view ${s.label}">
          <span><span class="donut-legend-dot" style="background:${s.color};"></span>${s.label}</span>
          <strong>${fmtCap(s.val)}</strong>
        </div>
      `;
    }).join('');
  }

  if (!canvas) return;
  if (state.charts.donut) state.charts.donut.destroy();

  const ctx = canvas.getContext('2d');
  state.charts.donut = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: series.map(s => s.label),
      datasets: [{
        data: series.map(s => s.val),
        backgroundColor: series.map(s => s.color),
        borderWidth: 2,
        borderColor: '#ffffff',
        hoverOffset: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      onClick: (evt, elements) => {
        if (elements.length > 0) {
          const idx = elements[0].index;
          drillByBilling(series[idx].key);
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) => {
              const val = context.raw || 0;
              const total = stats.deliveryCount || 1;
              const pct = ((val / total) * 100).toFixed(1);
              return ` ${context.label}: ${val} Engineers (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

// Chart 4: Monthly Capacity Trend — Grouped Bars [2026 YTD Only, Excludes Leadership]
function renderCapacityTrendChart(stats) {
  const canvas = document.getElementById('monthlyCapacityChart');
  if (!canvas || !stats.monthlyTrends) return;

  if (state.charts.capacity) state.charts.capacity.destroy();

  const trends = stats.monthlyTrends;
  const labels = trends.map(t => t.month);
  const billedData = trends.map(t => t.billed);
  const availableData = trends.map(t => (t.bench || 0) + (t.mapped || 0) + (t.internal || 0));
  const yMax = Math.max(5, Math.ceil((stats.deliveryCount || 50) * 1.1));

  const ctx = canvas.getContext('2d');
  state.charts.capacity = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Billed Capacity',
          data: billedData,
          backgroundColor: '#10b981',
          borderRadius: 3,
          barPercentage: 0.85,
          categoryPercentage: 0.72
        },
        {
          label: 'Unbilled / Mapped / Int',
          data: availableData,
          backgroundColor: '#f87171',
          borderRadius: 3,
          barPercentage: 0.85,
          categoryPercentage: 0.72
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          grid: { display: false },
          ticks: { font: { family: 'Plus Jakarta Sans', size: 10 } }
        },
        y: {
          beginAtZero: true,
          suggestedMax: yMax,
          ticks: { precision: 0, font: { family: 'Plus Jakarta Sans', size: 10 } },
          grid: { color: '#f1f5f9' }
        }
      },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { boxWidth: 10, padding: 8, font: { family: 'Plus Jakarta Sans', size: 10.5 } }
        },
        tooltip: {
          mode: 'index',
          intersect: false,
          callbacks: {
            afterBody: (items) => {
              const idx = items[0]?.dataIndex;
              const t = trends[idx];
              if (!t) return '';
              const parts = [`Bench: ${t.bench}`, `Mapped: ${t.mapped}`];
              if (t.internal) parts.push(`Internal: ${t.internal}`);
              return [`(${parts.join(' · ')})`];
            },
            footer: (items) => {
              const idx = items[0]?.dataIndex;
              const t = trends[idx];
              if (!t) return '';
              return `Delivery Utilization: ${t.utilizationRate}% (${t.billed}/${t.total})`;
            }
          }
        }
      }
    }
  });
}

// ================= ROW 2 VISIBILITY & COMPACT TABLE RENDERER =================

function updateRow2Visibility() {
  const shell = document.querySelector('.dash-viewport-shell');
  const promptEl = document.getElementById('row2CollapsedPrompt');
  const expandedEl = document.getElementById('row2ExpandedCard');
  const searchVal = (document.getElementById('rosterSearch')?.value || '').trim();

  const shouldExpand = state.currentDrill.isDrilledDown || state.showAllRoster || searchVal.length > 0;

  if (shell) shell.classList.toggle('has-expanded-row2', shouldExpand);
  if (promptEl) promptEl.style.display = shouldExpand ? 'none' : 'flex';
  if (expandedEl) expandedEl.style.display = shouldExpand ? 'flex' : 'none';
}

function toggleShowAllRoster(show) {
  state.showAllRoster = !!show;
  updateRow2Visibility();
  renderRosterTable(state.filteredRoster);
}

function collapseRow2ToOverview() {
  state.showAllRoster = false;
  const rosterSearch = document.getElementById('rosterSearch');
  const globalSearch = document.getElementById('globalSearch');
  if (rosterSearch) rosterSearch.value = '';
  if (globalSearch) globalSearch.value = '';

  if (state.currentDrill.isDrilledDown) {
    resetDrillDown();
  } else {
    updateRow2Visibility();
  }
}

function renderRosterTable(engineers) {
  const tbody = document.getElementById('rosterTableBody');
  const badgeEl = document.getElementById('rosterTableCountBadge');
  const titleEl = document.getElementById('rosterTableTitle');
  if (!tbody) return;

  if (badgeEl) {
    badgeEl.textContent = `${engineers.length} Engineers`;
  }
  if (titleEl) {
    titleEl.textContent = state.currentDrill.isDrilledDown
      ? 'Filtered Engineering Cohort'
      : 'All Active Engineering Roster';
  }

  if (engineers.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding: 28px 16px; color: var(--neutral-500);">
          <i class="fas fa-search" style="font-size: 22px; margin-bottom: 6px; display: block; color: var(--neutral-400);"></i>
          No engineers match the selected criteria.
          <button class="btn btn-xs btn-outline" style="margin-left:8px;" onclick="resetDrillDown()">Reset Filters</button>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = engineers.map(eng => {
    const initials = getInitials(eng.fullName);
    const billingBadgeClass = getBillingBadgeClass(eng.billingStatus);
    const workplaceBadge = eng.workplace === 'Onsite'
      ? `<span class="badge" style="background:#fef3c7; color:#92400e;"><i class="fas fa-plane-departure"></i> Onsite (${eng.location})</span>`
      : `<span class="badge" style="background:#e0f2fe; color:#0369a1;"><i class="fas fa-building"></i> ${eng.location}</span>`;

    const certBadge = eng.certCount > 0
      ? `<span class="badge badge-active" title="${escapeHTML((eng.certifications || []).join(', '))}"><i class="fas fa-certificate"></i> ${eng.certCount}</span>`
      : `<span class="text-muted" style="font-size:11px;">0</span>`;

    return `
      <tr>
        <td>
          <div class="user-cell" onclick="openResourceDetail('${eng.employeeId}')" style="cursor: pointer;">
            <div class="user-avatar-sm">${initials}</div>
            <div class="user-cell-meta">
              <span class="user-cell-name">${escapeHTML(eng.fullName)}</span>
              <span class="user-cell-id">${escapeHTML(eng.employeeId)}</span>
            </div>
          </div>
        </td>
        <td><span class="badge badge-delivery">${escapeHTML(eng.practiceShort)}</span></td>
        <td><span style="font-weight: 500;">${escapeHTML(eng.designation)}</span></td>
        <td>${workplaceBadge}</td>
        <td>${renderAllocationsCellHtml(eng)}</td>
        <td><span class="badge ${billingBadgeClass}">${escapeHTML(eng.billingStatus)}</span></td>
        <td>${certBadge}</td>
        <td style="text-align: right;">
          <div style="display: inline-flex; gap: 4px; justify-content: flex-end;">
            <button class="btn btn-xs btn-outline" onclick="openResourceDetail('${eng.employeeId}')" title="View complete profile">
              <i class="fas fa-eye"></i> View
            </button>
            <button class="btn btn-xs btn-outline" onclick="openEditEmployeeModal('${eng.employeeId}')" title="Edit employee details">
              <i class="fas fa-edit text-primary"></i> Edit
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function filterRosterTable() {
  const query = (document.getElementById('rosterSearch')?.value || '').toLowerCase().trim();
  updateRow2Visibility();

  if (!query) {
    renderRosterTable(state.filteredRoster);
    return;
  }

  const matches = state.filteredRoster.filter(e =>
    (e.fullName && e.fullName.toLowerCase().includes(query)) ||
    (e.employeeId && e.employeeId.toLowerCase().includes(query)) ||
    (e.projectAssignment && e.projectAssignment.toLowerCase().includes(query)) ||
    (e.account && e.account.toLowerCase().includes(query)) ||
    getEmployeeAllocations(e).some(a =>
      a.account.toLowerCase().includes(query) ||
      a.projectAssignment.toLowerCase().includes(query)
    ) ||
    (e.location && e.location.toLowerCase().includes(query)) ||
    (e.practice && e.practice.toLowerCase().includes(query)) ||
    (e.keySkills && e.keySkills.toLowerCase().includes(query))
  );

  renderRosterTable(matches);
}

// ================= INTERACTIVE DRILL-DOWN / DRILL-UP CONTROLLERS =================

async function applyDrillFilters() {
  const practice = document.getElementById('drillFilterPractice')?.value || 'All';
  const location = document.getElementById('drillFilterLocation')?.value || 'All';
  const workplace = document.getElementById('drillFilterWorkplace')?.value || 'All';
  const billingStatus = document.getElementById('drillFilterBilling')?.value || 'All';
  const account = document.getElementById('drillFilterAccount')?.value || 'All';

  state.currentDrill = {
    practice,
    location,
    workplace,
    billingStatus,
    account,
    isDrilledDown: (practice !== 'All' || location !== 'All' || workplace !== 'All' || billingStatus !== 'All' || account !== 'All')
  };

  if (!state.currentDrill.isDrilledDown) {
    state.showAllRoster = false;
  }

  const params = new URLSearchParams();
  if (practice !== 'All') params.append('practice', practice);
  if (location !== 'All') params.append('location', location);
  if (workplace !== 'All') params.append('workplace', workplace);
  if (billingStatus !== 'All') params.append('billingStatus', billingStatus);
  if (account !== 'All') params.append('account', account);

  try {
    const [statsRes, empRes] = await Promise.all([
      fetch(`/api/stats?${params.toString()}`),
      fetch(`/api/employees?${params.toString()}`)
    ]);

    const statsData = await statsRes.json();
    const empData = await empRes.json();

    state.filteredRoster = empData.employees || [];
    updateDrillBreadcrumbs();
    renderDashboard(statsData);

  } catch (err) {
    console.error('Failed to apply drill filters:', err);
  }
}

function updateDrillBreadcrumbs() {
  const container = document.getElementById('drillBreadcrumbs');
  const btnReset = document.getElementById('btnDrillUpReset');
  if (!container) return;

  const { practice, location, workplace, billingStatus, account, isDrilledDown } = state.currentDrill;
  const totalActive = state.employees.length;

  if (!isDrilledDown) {
    container.innerHTML = `<span class="crumb active" onclick="resetDrillDown()"><i class="fas fa-building"></i> Overview: All Active Engineers (${totalActive})</span>`;
    if (btnReset) btnReset.style.display = 'none';
    return;
  }

  let html = `<span class="crumb" onclick="resetDrillDown()"><i class="fas fa-building"></i> Overview (${totalActive})</span>`;

  if (practice !== 'All') html += `<span class="crumb active"><i class="fas fa-code"></i> ${practice}</span>`;
  if (location !== 'All') html += `<span class="crumb active"><i class="fas fa-location-dot"></i> ${location}</span>`;
  if (workplace !== 'All') html += `<span class="crumb active"><i class="fas fa-globe"></i> ${workplace}</span>`;
  if (billingStatus !== 'All') html += `<span class="crumb active"><i class="fas fa-chart-pie"></i> ${billingStatus}</span>`;
  if (account !== 'All') html += `<span class="crumb active"><i class="fas fa-folder"></i> ${account}</span>`;

  html += `<span class="badge badge-active" style="margin-left: 4px;">${state.filteredRoster.length} Matched</span>`;

  container.innerHTML = html;
  if (btnReset) btnReset.style.display = 'inline-flex';
}

function resetDrillDown() {
  state.showAllRoster = false;
  ['drillFilterPractice', 'drillFilterLocation', 'drillFilterWorkplace', 'drillFilterBilling', 'drillFilterAccount']
    .forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = 'All';
    });

  const rosterSearch = document.getElementById('rosterSearch');
  if (rosterSearch) rosterSearch.value = '';

  applyDrillFilters();
}

// Toggle-capable drill handlers from Column 1 chips & Column 2 charts
function toggleDrillFilter(selectId, value) {
  const el = document.getElementById(selectId);
  if (!el) return;
  el.value = el.value === value ? 'All' : value;
  applyDrillFilters();
}

function drillByPractice(practiceShort) {
  toggleDrillFilter('drillFilterPractice', practiceShort);
}

function drillByLocation(locationCity) {
  toggleDrillFilter('drillFilterLocation', locationCity);
}

function drillByWorkplace(workplaceType) {
  toggleDrillFilter('drillFilterWorkplace', workplaceType);
}

function drillByBilling(status) {
  toggleDrillFilter('drillFilterBilling', status);
}

// ================= ADD / EDIT EMPLOYEE FEATURE & CERTIFICATIONS MULTI-SELECT =================

const MASTER_CERTS = [
  { name: "Salesforce Certified Platform Foundations", track: "Associate" },
  { name: "Salesforce Certified Platform App Builder", track: "Administrator" },
  { name: "Salesforce Certified Platform Administrator", track: "Administrator" },
  { name: "Salesforce Certified Platform Administrator II", track: "Administrator" },
  { name: "Salesforce Certified Business Analyst", track: "Administrator" },
  { name: "Salesforce Certified Marketing Cloud Engagement Administrator", track: "Administrator" },
  { name: "Process Automation Accredited Professional", track: "Automation" },
  { name: "Salesforce Certified Omnistudio Developer", track: "Automation" },
  { name: "Salesforce Certified Omnistudio Consultant", track: "Automation" },
  { name: "Salesforce Certified Platform Developer", track: "Developer" },
  { name: "Salesforce Certified JavaScript Developer", track: "Developer" },
  { name: "Salesforce Certified Platform Developer II", track: "Developer" },
  { name: "Salesforce Certified AI Associate", track: "Agentforce" },
  { name: "Salesforce Certified Agentforce Specialist", track: "Agentforce" },
  { name: "Salesforce Certified Application Architect", track: "Domain Architect" },
  { name: "Salesforce Certified System Architect", track: "Domain Architect" },
  { name: "Salesforce Certified Platform Sharing and Visibility Architect", track: "Architect - Specialization" },
  { name: "Salesforce Certified Platform Development Lifecycle and Deployment Architect", track: "Architect - Specialization" },
  { name: "Salesforce Certified Platform Integration Architect", track: "Architect - Specialization" },
  { name: "Salesforce Certified Platform Identity and Access Management Architect", track: "Architect - Specialization" },
  { name: "Salesforce Certified Platform Data Architect", track: "Architect - Specialization" },
  { name: "Salesforce Certified Agentforce Sales Consultant", track: "Agentforce" },
  { name: "Salesforce Certified Agentforce Service Consultant", track: "Agentforce" },
  { name: "Salesforce Certified Experience Cloud Consultant", track: "Cloud" },
  { name: "Energy and Utilities Cloud Accredited Professional", track: "Industry" },
  { name: "Salesforce Accredited Agentforce Financial Services Professional", track: "Industry" },
  { name: "Salesforce Certified Public Sector Solutions Consultant", track: "Industry" },
  { name: "Salesforce Accredited Agentforce Consumer Goods Professional", track: "Industry" },
  { name: "Salesforce Certified Education Cloud Consultant", track: "Industry" },
  { name: "Salesforce Certified B2C Commerce Developer", track: "Industry" },
  { name: "Salesforce Accredited Agentforce Health Professional", track: "Industry" },
  { name: "Salesforce Certified Data 360 Consultant", track: "Consultant" },
  { name: "Salesforce Certified Agentforce Field Service and Operations Consultant", track: "Agentforce" },
  { name: "Salesforce Certified CRM Analytics and Einstein Discovery Consultant", track: "CRMA" },
  { name: "Salesforce Certified Marketing Cloud Account Engagement Specialist", track: "Marketing" },
  { name: "Salesforce Certified MuleSoft Developer", track: "MuleSoft" },
  { name: "Salesforce Certified MuleSoft Integration Foundations", track: "MuleSoft" },
  { name: "Salesforce Certified MuleSoft Developer II", track: "MuleSoft" },
  { name: "Salesforce Certified MuleSoft Platform Architect", track: "MuleSoft" },
  { name: "Salesforce Certified MuleSoft Platform Integration Architect", track: "MuleSoft" }
];

let selectedCertNames = new Set();
let activeCertTrackFilter = 'All';

function setEmpModalStatus(status) {
  const hidden = document.getElementById('empStatus');
  if (hidden) hidden.value = status;
  const cardActive = document.getElementById('labelStatusActive');
  const cardInactive = document.getElementById('labelStatusInactive');
  const radios = document.getElementsByName('empStatusRadio');

  radios.forEach(r => {
    r.checked = (r.value.toLowerCase() === status.toLowerCase());
  });

  if (cardActive && cardInactive) {
    if (status.toLowerCase() === 'active') {
      cardActive.classList.add('selected-active');
      cardInactive.classList.remove('selected-inactive');
    } else {
      cardActive.classList.remove('selected-active');
      cardInactive.classList.add('selected-inactive');
    }
  }
}

function onModalAccountChange(acc) {
  const projSelect = document.getElementById('empProjectAssignment');
  if (!projSelect) return;
  const a = (acc || '').toLowerCase();
  
  if (a === 'pgim') projSelect.value = 'PGIM';
  else if (a === 'zensar') projSelect.value = 'Cynegry';
  else if (a === 'natixis') projSelect.value = 'Natixis';
  else if (a === 'canadalife') projSelect.value = 'CanadaLife';
  else if (a === 'centene') projSelect.value = 'Centene';
  else if (a === 'oregon') projSelect.value = 'Oregon';
  else if (a === 'orthotech') projSelect.value = 'OrthoTech';
  else if (a === 'luwa') projSelect.value = 'LUWA';
  else if (a === 'blue gamma') projSelect.value = 'Blue Gamma';
  else if (a === 'bench') projSelect.value = 'Bench / Unassigned';
}

/* ================= MULTI-PROJECT ALLOCATIONS MODAL CONTROLLER ================= */

let modalAllocations = [];

function getDefaultProjectForAccount(acc) {
  const a = (acc || '').trim().toLowerCase();
  if (a === 'pgim') return 'PGIM';
  if (a === 'zensar') return 'Cynegry';
  if (a === 'natixis') return 'Natixis';
  if (a === 'canadalife' || a === 'canada life') return 'CanadaLife';
  if (a === 'centene') return 'Centene';
  if (a === 'oregon') return 'Oregon';
  if (a === 'orthotech') return 'OrthoTech';
  if (a === 'luwa') return 'LUWA';
  if (a === 'blue gamma') return 'Blue Gamma';
  if (a === 'bench') return 'Bench / Unassigned';
  const match = (state.projects || []).find(p => (p.account || '').trim().toLowerCase() === a);
  return match ? match.projectName : '';
}

function getAllocationSelectOptions(selectId, extraValues = []) {
  const baseEl = document.getElementById(selectId);
  const seen = new Set();
  const options = [];
  const pushOpt = (val, text) => {
    const clean = (val || '').trim();
    if (!clean || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    options.push({ value: clean, label: (text || clean).trim() });
  };

  if (baseEl) {
    Array.from(baseEl.options).forEach(o => pushOpt(o.value, o.textContent));
  }
  if (selectId === 'empAccount') {
    (state.projects || []).forEach(p => pushOpt(p.account, p.account));
  } else if (selectId === 'empProjectAssignment') {
    (state.projects || []).forEach(p => pushOpt(p.projectName, p.projectName));
  }
  (extraValues || []).forEach(v => pushOpt(v, v));
  return options;
}

function updateModalAllocationSummaryAndSync() {
  const totalPct = roundCap(modalAllocations.reduce((s, a) => s + (Number(a.allocationPct) || 0), 0));
  const benchPct = Math.max(0, roundCap(100 - totalPct));

  const totalBadge = document.getElementById('empAllocTotalBadge');
  const benchBadge = document.getElementById('empAllocBenchBadge');
  if (totalBadge) {
    totalBadge.textContent = `Allocated: ${fmtCap(totalPct)}%`;
    totalBadge.classList.toggle('is-over', totalPct > 100);
    totalBadge.classList.toggle('is-partial', totalPct > 0 && totalPct < 100);
  }
  if (benchBadge) {
    benchBadge.textContent = `Bench: ${fmtCap(benchPct)}%`;
    benchBadge.classList.toggle('has-bench', benchPct > 0);
  }

  if (modalAllocations.length > 0) {
    const primary = [...modalAllocations].sort((a, b) => (Number(b.allocationPct) || 0) - (Number(a.allocationPct) || 0))[0];
    const accEl = document.getElementById('empAccount');
    const projEl = document.getElementById('empProjectAssignment');
    const billEl = document.getElementById('empBillingStatus');
    const syncHiddenSelect = (el, val) => {
      if (!el || !val) return;
      const matched = Array.from(el.options).some(o => o.value.toLowerCase() === val.toLowerCase());
      if (!matched) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        el.appendChild(opt);
      }
      el.value = val;
    };
    syncHiddenSelect(accEl, primary.account);
    syncHiddenSelect(projEl, primary.projectAssignment);
    syncHiddenSelect(billEl, primary.billingStatus);
  }
}

function renderModalAllocationRows() {
  const container = document.getElementById('empAllocationsContainer');
  if (!container) return;

  if (!Array.isArray(modalAllocations) || modalAllocations.length === 0) {
    modalAllocations = [{ account: 'Bench', projectAssignment: 'Bench / Unassigned', billingStatus: 'Bench', allocationPct: 100 }];
  }

  const accOpts = getAllocationSelectOptions('empAccount', modalAllocations.map(a => a.account));
  const projOpts = getAllocationSelectOptions('empProjectAssignment', modalAllocations.map(a => a.projectAssignment));
  const billingOpts = ['Billed', 'Mapped', 'Bench', 'Leadership'];

  container.innerHTML = modalAllocations.map((row, idx) => {
    const accHtml = accOpts.map(o => `<option value="${escapeHTML(o.value)}" ${o.value.toLowerCase() === (row.account || '').toLowerCase() ? 'selected' : ''}>${escapeHTML(o.label)}</option>`).join('');
    const projHtml = projOpts.map(o => `<option value="${escapeHTML(o.value)}" ${o.value.toLowerCase() === (row.projectAssignment || '').toLowerCase() ? 'selected' : ''}>${escapeHTML(o.label)}</option>`).join('');
    const billHtml = billingOpts.map(b => `<option value="${b}" ${b.toLowerCase() === (row.billingStatus || '').toLowerCase() ? 'selected' : ''}>${b === 'Mapped' ? 'Mapped (Pipeline)' : b === 'Bench' ? 'Bench / Available' : b}</option>`).join('');

    return `
      <div class="alloc-row" data-alloc-idx="${idx}">
        <select class="alloc-account-select" aria-label="Account" onchange="onAllocationFieldChange(${idx}, 'account', this.value)">
          ${accHtml}
        </select>
        <select class="alloc-project-select" aria-label="Project" onchange="onAllocationFieldChange(${idx}, 'projectAssignment', this.value)">
          ${projHtml}
        </select>
        <select class="alloc-billing-select" aria-label="Billing Status" onchange="onAllocationFieldChange(${idx}, 'billingStatus', this.value)">
          ${billHtml}
        </select>
        <div class="alloc-row-pct-wrap">
          <input type="number" class="alloc-pct-input" min="1" max="100" step="any" value="${row.allocationPct}" aria-label="Capacity percentage" oninput="onAllocationFieldChange(${idx}, 'allocationPct', this.value)">
          <span class="alloc-row-pct-suffix">%</span>
        </div>
        <button type="button" class="alloc-remove-btn" onclick="removeAllocationRow(${idx})" ${modalAllocations.length <= 1 ? 'disabled' : ''} title="Remove allocation">
          <i class="fas fa-trash-alt"></i>
        </button>
      </div>
    `;
  }).join('');

  updateModalAllocationSummaryAndSync();
  applyRolePermissionsToAllocationRows();
}

function addAllocationRow() {
  const currentTotal = roundCap(modalAllocations.reduce((s, a) => s + (Number(a.allocationPct) || 0), 0));
  const remaining = Math.max(0, roundCap(100 - currentTotal));
  const defaultPct = remaining > 0 ? remaining : 50;
  const lastAcc = modalAllocations.length > 0 ? modalAllocations[modalAllocations.length - 1].account : 'Bench';
  const defaultAcc = lastAcc && lastAcc !== 'Bench' ? lastAcc : 'PGIM';
  const defaultProj = getDefaultProjectForAccount(defaultAcc) || defaultAcc;

  modalAllocations.push({
    account: defaultAcc,
    projectAssignment: defaultProj,
    billingStatus: defaultAcc === 'Bench' ? 'Bench' : 'Billed',
    allocationPct: defaultPct
  });
  setModalDirty('addEmployeeModal', true);
  renderModalAllocationRows();
}

function removeAllocationRow(idx) {
  if (modalAllocations.length <= 1) return;
  modalAllocations.splice(idx, 1);
  setModalDirty('addEmployeeModal', true);
  renderModalAllocationRows();
}

function onAllocationFieldChange(idx, field, val) {
  const row = modalAllocations[idx];
  if (!row) return;

  if (field === 'allocationPct') {
    const num = Number(val);
    row.allocationPct = Number.isFinite(num) ? num : 0;
    updateModalAllocationSummaryAndSync();
  } else if (field === 'account') {
    const prevDefault = getDefaultProjectForAccount(row.account);
    row.account = val;
    const suggestedProj = getDefaultProjectForAccount(val);
    if (suggestedProj && (!row.projectAssignment || row.projectAssignment === prevDefault || row.projectAssignment === 'Bench / Unassigned')) {
      row.projectAssignment = suggestedProj;
      const projSelect = document.querySelector(`.alloc-row[data-alloc-idx="${idx}"] .alloc-project-select`);
      if (projSelect) projSelect.value = suggestedProj;
    }
    if (val === 'Bench') {
      row.billingStatus = 'Bench';
      const billSelect = document.querySelector(`.alloc-row[data-alloc-idx="${idx}"] .alloc-billing-select`);
      if (billSelect) billSelect.value = 'Bench';
    }
    updateModalAllocationSummaryAndSync();
  } else {
    row[field] = val;
    updateModalAllocationSummaryAndSync();
  }
  setModalDirty('addEmployeeModal', true);
}

function getNormalizedRoleFlags() {
  const raw = (state.currentRole || '').trim();
  const r = raw.toLowerCase();
  const isSuper = r === 'admin' || r === 'administrator' || r === 'super admin';
  const canHR = isSuper || r === 'hr';
  const canDelivery = isSuper || r === 'delivery' || r === 'delivery lead' || r === 'operations';
  const canOps = isSuper || r === 'operations' || r === 'hr';
  const canFinance = isSuper || r === 'finance';
  const canIT = isSuper || r === 'it help desk' || r === 'hr';
  return { raw, isSuper, canHR, canDelivery, canOps, canFinance, canIT };
}

function applyRolePermissionsToAllocationRows() {
  const { raw, canDelivery, canFinance } = getNormalizedRoleFlags();
  const canEditAlloc = canDelivery || canFinance;
  const lockMsg = `Editable by Delivery / Operations / Admin (Signed in as: ${raw || 'Unknown'})`;
  const billLockMsg = `Editable by Delivery / Operations / Finance / Admin (Signed in as: ${raw || 'Unknown'})`;

  document.querySelectorAll('#empAllocationsContainer .alloc-account-select, #empAllocationsContainer .alloc-project-select')
    .forEach(el => {
      el.disabled = !canDelivery;
      el.title = canDelivery ? '' : lockMsg;
    });
  document.querySelectorAll('#empAllocationsContainer .alloc-billing-select')
    .forEach(el => {
      el.disabled = !canEditAlloc;
      el.title = canEditAlloc ? '' : billLockMsg;
    });
  document.querySelectorAll('#empAllocationsContainer .alloc-pct-input')
    .forEach(el => {
      el.disabled = !canEditAlloc;
      el.title = canEditAlloc ? '' : lockMsg;
    });

  const btnAdd = document.getElementById('btnAddAllocationRow');
  if (btnAdd) {
    btnAdd.disabled = !canDelivery;
    btnAdd.title = canDelivery ? 'Add another project allocation' : lockMsg;
  }
  document.querySelectorAll('#empAllocationsContainer .alloc-remove-btn').forEach(btn => {
    btn.disabled = !canDelivery || modalAllocations.length <= 1;
    btn.title = !canDelivery ? lockMsg : 'Remove allocation';
  });

  const hintEl = document.getElementById('empAllocAccessHint');
  if (hintEl) {
    if (!canDelivery && !canFinance) {
      hintEl.innerHTML = `<span style="color:#b45309; font-weight:600;"><i class="fas fa-lock"></i> Read-only for <strong>${escapeHTML(raw)}</strong> role — sign in as <strong>Delivery</strong>, <strong>Operations</strong>, or <strong>Admin</strong> to edit project assignments.</span>`;
    } else if (!canDelivery && canFinance) {
      hintEl.textContent = 'Billing Status & Capacity % editable (Finance) • Account & Project mapping managed by Delivery / Operations / Admin';
    } else {
      hintEl.textContent = 'Assign 1 or more projects across same or different accounts (Max 100% total)';
    }
  }
}

function onPracticeSelectChange(practice) {
  const teamSelect = document.getElementById('empTeam');
  if (teamSelect && practice) {
    for (let i = 0; i < teamSelect.options.length; i++) {
      if (teamSelect.options[i].value.toLowerCase() === practice.toLowerCase()) {
        teamSelect.selectedIndex = i;
        break;
      }
    }
  }
}

function initCertMultiSelect() {
  const filterWrap = document.getElementById('certTrackFilters');
  if (filterWrap) {
    const tracks = ['All', 'Administrator', 'Developer', 'Agentforce', 'Domain Architect', 'Architect - Specialization', 'Automation', 'Industry', 'Consultant', 'MuleSoft'];
    filterWrap.innerHTML = tracks.map(t => {
      const activeClass = (t === activeCertTrackFilter) ? 'active' : '';
      return `<button type="button" class="cert-track-pill ${activeClass}" onclick="setCertTrackFilter('${t}')">${t}</button>`;
    }).join('');
  }
  renderCertDropdownOptions();
}

function openCertDropdown() {
  const dd = document.getElementById('certPickerDropdown');
  const arrow = document.getElementById('certDropdownArrow');
  if (dd) dd.style.display = 'flex';
  if (arrow) arrow.className = 'fas fa-chevron-up';
  renderCertDropdownOptions();
}

function closeCertDropdown() {
  const dd = document.getElementById('certPickerDropdown');
  const arrow = document.getElementById('certDropdownArrow');
  if (dd) dd.style.display = 'none';
  if (arrow) arrow.className = 'fas fa-chevron-down';
}

function toggleCertDropdown(e) {
  if (e) e.stopPropagation();
  const dd = document.getElementById('certPickerDropdown');
  if (dd && dd.style.display !== 'none') {
    closeCertDropdown();
  } else {
    openCertDropdown();
  }
}

function setCertTrackFilter(track) {
  activeCertTrackFilter = track;
  const filterWrap = document.getElementById('certTrackFilters');
  if (filterWrap) {
    filterWrap.querySelectorAll('.cert-track-pill').forEach(btn => {
      if (btn.textContent.trim() === track) btn.classList.add('active');
      else btn.classList.remove('active');
    });
  }
  const q = document.getElementById('certPickerSearch')?.value || '';
  renderCertDropdownOptions(q);
}

function filterCertPickerList(query) {
  openCertDropdown();
  renderCertDropdownOptions(query);
}

function renderCertDropdownOptions(query = '') {
  const scroll = document.getElementById('certOptionsScroll');
  if (!scroll) return;

  const q = query.toLowerCase().trim();
  let list = MASTER_CERTS;
  if (activeCertTrackFilter !== 'All') {
    list = list.filter(c => c.track === activeCertTrackFilter);
  }
  if (q) {
    list = list.filter(c => c.name.toLowerCase().includes(q) || c.track.toLowerCase().includes(q));
  }

  if (list.length === 0) {
    scroll.innerHTML = `<div style="padding: 16px; text-align: center; color: var(--neutral-500); font-size: 12px;">No certifications matching search.</div>`;
    return;
  }

  scroll.innerHTML = list.map(c => {
    const isChecked = selectedCertNames.has(c.name);
    const trackSlug = c.track.replace(/[\s-]/g, '');
    return `
      <label class="cert-option-item ${isChecked ? 'selected' : ''}">
        <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="toggleCertSelection('${escapeHTML(c.name)}')">
        <span class="cert-track-tag track-${escapeHTML(trackSlug)}">${escapeHTML(c.track)}</span>
        <span class="cert-option-name">${escapeHTML(c.name)}</span>
      </label>
    `;
  }).join('');
}

function toggleCertSelection(certName) {
  if (selectedCertNames.has(certName)) {
    selectedCertNames.delete(certName);
  } else {
    selectedCertNames.add(certName);
  }
  syncCertSelectionsToUI();
  setModalDirty('addEmployeeModal', true);
  const q = document.getElementById('certPickerSearch')?.value || '';
  renderCertDropdownOptions(q);
}

function removeCertSelection(certName) {
  selectedCertNames.delete(certName);
  syncCertSelectionsToUI();
  setModalDirty('addEmployeeModal', true);
  const q = document.getElementById('certPickerSearch')?.value || '';
  renderCertDropdownOptions(q);
}

function clearAllCertSelections() {
  selectedCertNames.clear();
  syncCertSelectionsToUI();
  const q = document.getElementById('certPickerSearch')?.value || '';
  renderCertDropdownOptions(q);
}

function syncCertSelectionsToUI() {
  const hiddenInput = document.getElementById('empCertifications');
  if (hiddenInput) {
    hiddenInput.value = Array.from(selectedCertNames).join('\n');
  }

  const countBadge = document.getElementById('certSelectedCountBadge');
  if (countBadge) {
    countBadge.textContent = `${selectedCertNames.size} Selected`;
  }

  const chipsWrap = document.getElementById('certSelectedChipsWrap');
  if (!chipsWrap) return;

  if (selectedCertNames.size === 0) {
    chipsWrap.innerHTML = `<span class="cert-empty-hint" id="certEmptyHint">No certifications selected. Use the multi-select dropdown below to add credentials.</span>`;
    return;
  }

  chipsWrap.innerHTML = Array.from(selectedCertNames).map(name => {
    const match = MASTER_CERTS.find(c => c.name.toLowerCase() === name.toLowerCase());
    const track = match ? match.track : 'Cert';
    return `
      <span class="cert-chip">
        <span class="cert-chip-track">${escapeHTML(track)}</span>
        <span>${escapeHTML(name)}</span>
        <i class="fas fa-times cert-chip-remove" onclick="removeCertSelection('${escapeHTML(name)}')" title="Remove certification"></i>
      </span>
    `;
  }).join('');
}

// Global click outside listener to close cert dropdown
document.addEventListener('click', (e) => {
  const box = document.getElementById('certMultiSelectBox');
  if (box && !box.contains(e.target)) {
    closeCertDropdown();
  }
});

function openAddEmployeeModal() {
  state.editingEmpId = null;
  const modal = document.getElementById('addEmployeeModal');
  if (!modal) return;

  const titleEl = document.getElementById('addEmpModalTitle');
  const subEl = document.getElementById('addEmpModalSub');
  const iconEl = document.getElementById('addEmpModalIcon');
  const btnSave = document.getElementById('btnSaveEmployee');

  if (titleEl) titleEl.textContent = 'Add New Engineering Employee';
  if (subEl) subEl.textContent = 'Add a team member to the active engineering pool with assignment details';
  if (iconEl) iconEl.innerHTML = `<i class="fas fa-user-plus text-primary"></i>`;
  if (btnSave) btnSave.innerHTML = `<i class="fas fa-save"></i> Save Employee`;

  const form = document.getElementById('addEmployeeForm');
  if (form) form.reset();

  const idInput = document.getElementById('empIdInput');
  if (idInput) idInput.readOnly = false;

  // Auto-calculate next ID
  let maxId = 135;
  state.employees.forEach(e => {
    const m = (e.employeeId || '').match(/B5G(\d+)/i);
    if (m) {
      const num = parseInt(m[1], 10);
      if (num > maxId) maxId = num;
    }
  });
  const nextId = `B5G${String(maxId + 1).padStart(4, '0')}`;
  if (idInput) idInput.value = nextId;

  // Set default form controls
  setEmpModalStatus('Active');

  const dojInput = document.getElementById('empDOJ');
  if (dojInput) dojInput.value = new Date().toISOString().split('T')[0];

  const wpSelect = document.getElementById('empWorkplace');
  if (wpSelect) wpSelect.value = 'Offshore';

  const typeSelect = document.getElementById('empType');
  if (typeSelect) typeSelect.value = 'FTE';

  const contractSelect = document.getElementById('empContractType');
  if (contractSelect) contractSelect.value = 'SOW';

  const thInput = document.getElementById('empTrailheadEmail');
  if (thInput) thInput.value = '';

  const c23 = document.getElementById('empCycle2324');
  if (c23) c23.value = 'N/A';
  const c24 = document.getElementById('empCycle2425');
  if (c24) c24.value = 'N/A';
  const plc = document.getElementById('empPLCAccess');
  if (plc) plc.value = 'Y';

  // Initialize Multi-Project Allocation row for new employee
  modalAllocations = [{ account: 'Bench', projectAssignment: 'Bench / Unassigned', billingStatus: 'Bench', allocationPct: 100 }];
  renderModalAllocationRows();

  // Clear and initialize cert multi-select
  selectedCertNames.clear();
  syncCertSelectionsToUI();
  initCertMultiSelect();
  closeCertDropdown();

  applyRolePermissionsToForm();
  setModalDirty('addEmployeeModal', false);
  modal.classList.add('active');
  const fnInput = document.getElementById('empFirstName');
  if (fnInput) fnInput.focus();
}

function openEditEmployeeModal(empId) {
  const eng = state.employees.find(e => e.employeeId.toLowerCase() === empId.toLowerCase()) ||
              (state.allEmployees && state.allEmployees.find(e => e.employeeId.toLowerCase() === empId.toLowerCase()));
  if (!eng) return;

  state.editingEmpId = eng.employeeId;

  const modal = document.getElementById('addEmployeeModal');
  if (!modal) return;

  const titleEl = document.getElementById('addEmpModalTitle');
  const subEl = document.getElementById('addEmpModalSub');
  const iconEl = document.getElementById('addEmpModalIcon');
  const btnSave = document.getElementById('btnSaveEmployee');

  if (titleEl) titleEl.textContent = `Edit Profile: ${eng.fullName}`;
  if (subEl) subEl.textContent = `Update employee profile, source sheet attributes, interview panel, and credentials`;
  if (iconEl) iconEl.innerHTML = `<i class="fas fa-user-edit text-primary"></i>`;
  if (btnSave) btnSave.innerHTML = `<i class="fas fa-save"></i> Update Profile`;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    const cleanVal = (val !== null && val !== undefined) ? String(val).trim() : '';
    if (el.tagName === 'SELECT') {
      let matched = false;
      for (let i = 0; i < el.options.length; i++) {
        if (el.options[i].value.toLowerCase() === cleanVal.toLowerCase()) {
          el.selectedIndex = i;
          matched = true;
          break;
        }
      }
      if (!matched && cleanVal) {
        const opt = document.createElement('option');
        opt.value = cleanVal;
        opt.textContent = cleanVal;
        el.appendChild(opt);
        el.value = cleanVal;
      }
    } else {
      el.value = cleanVal;
    }
  };

  // Section 1: Primary Identity & Organization
  const idInput = document.getElementById('empIdInput');
  if (idInput) {
    idInput.value = eng.employeeId;
    idInput.readOnly = true;
  }

  setEmpModalStatus(eng.status || (eng.isActive ? 'Active' : 'In-Active'));
  setVal('empFirstName', eng.firstName || (eng.fullName ? eng.fullName.split(' ')[0] : ''));
  setVal('empLastName', eng.lastName || (eng.fullName ? eng.fullName.split(' ').slice(1).join(' ') : ''));
  setVal('empTrailheadEmail', eng.trailheadEmail || '');
  setVal('empEmail', eng.email || '');
  setVal('empGender', eng.gender || 'Not Specified');
  setVal('empDepartment', eng.department || 'Engineering - Salesforce Development');
  setVal('empDesignation', eng.designation || '');
  setVal('empPractice', eng.practiceShort || 'Dev');
  setVal('empTeam', eng.team || eng.practiceShort || 'Dev');
  setVal('empReportingTo', eng.reportingTo || 'Balaji G');

  // Section 2: Workplace, Account & Multi-Project Allocations
  modalAllocations = getEmployeeAllocations(eng).map(a => ({ ...a }));
  renderModalAllocationRows();
  setVal('empWorkplace', eng.workplace || (eng.location === 'USA' ? 'Onsite' : 'Offshore'));

  const locSelect = document.getElementById('empLocation');
  if (locSelect) {
    const loc = eng.location || '';
    if (loc.includes('USA')) locSelect.value = 'USA';
    else if (loc.includes('Chennai')) locSelect.value = 'Chennai';
    else if (loc.includes('Remote')) locSelect.value = 'Remote';
    else if (loc.includes('Bengaluru') || loc.includes('Bangalore')) locSelect.value = 'Bengaluru';
    else locSelect.value = 'Hyderabad';
  }

  setVal('empType', eng.empType || 'FTE');
  setVal('empContractType', eng.contractType || 'SOW');
  setVal('empStartDate', eng.startDate || '');
  setVal('empEndDate', eng.endDate || '');
  setVal('empCalEndDate', eng.calEndDate || '');
  setVal('empBudgetHours', eng.budgetHours || '');

  // Section 3: Tenure, Dates & Experience Level
  setVal('empDOJ', eng.b5gDOJ || '');
  setVal('empDOR', eng.dor || '');
  setVal('empFirstJobDOJ', eng.firstJobDOJ || '');
  setVal('empDOJOld', eng.b5gDOJOld || '');
  setVal('empB5GExp', eng.b5gExp || '');
  setVal('empTotalExp', eng.overallExp || '');

  // Section 4: Recruitment & Evaluation Panel
  setVal('empSource', eng.source || '');
  setVal('empL1', eng.l1 || '');
  setVal('empL2', eng.l2 || '');
  setVal('empL3', eng.l3 || '');
  setVal('empCycle2324', eng.cycle2324 || 'N/A');
  setVal('empCycle2425', eng.cycle2425 || 'N/A');
  setVal('empPLCAccess', eng.plcAccess || 'Y');

  // Section 5: Certifications Multi-Select Pre-population
  selectedCertNames.clear();
  let certList = [];
  if (Array.isArray(eng.certifications)) {
    certList = eng.certifications.map(c => typeof c === 'string' ? c : (c.name || ''));
  } else if (typeof eng.certifications === 'string' && eng.certifications.trim()) {
    certList = eng.certifications.split(/\r?\n|,/).map(c => c.trim()).filter(Boolean);
  }
  certList.forEach(c => {
    if (c) selectedCertNames.add(c);
  });
  syncCertSelectionsToUI();
  initCertMultiSelect();
  closeCertDropdown();

  setVal('empSkills', eng.keySkills || '');
  setVal('empNotes', eng.notes || '');
  setVal('empMappingComments', eng.mappingComments || '');

  applyRolePermissionsToForm();
  setModalDirty('addEmployeeModal', false);
  modal.classList.add('active');
}

function openEditFromDetail() {
  if (!state.selectedDetailEmpId) return;
  const empId = state.selectedDetailEmpId;
  closeResourceDetailModal();
  openEditEmployeeModal(empId);
}

function closeAddEmployeeModal(force = false) {
  if (!force && !canCloseModalSafely('addEmployeeModal')) return;
  setModalDirty('addEmployeeModal', false);
  const modal = document.getElementById('addEmployeeModal');
  if (modal) modal.classList.remove('active', 'open');
  const form = document.getElementById('addEmployeeForm');
  if (form) form.reset();

  closeCertDropdown();
  selectedCertNames.clear();
  syncCertSelectionsToUI();
  modalAllocations = [];

  state.editingEmpId = null;
  const idInput = document.getElementById('empIdInput');
  if (idInput) idInput.readOnly = false;

  const titleEl = document.getElementById('addEmpModalTitle');
  const subEl = document.getElementById('addEmpModalSub');
  const iconEl = document.getElementById('addEmpModalIcon');
  const btnSave = document.getElementById('btnSaveEmployee');

  if (titleEl) titleEl.textContent = 'Add New Engineering Employee';
  if (subEl) subEl.textContent = 'Add a team member to the active engineering pool with assignment details';
  if (iconEl) iconEl.innerHTML = `<i class="fas fa-user-plus text-primary"></i>`;
  if (btnSave) btnSave.innerHTML = `<i class="fas fa-save"></i> Save Employee`;
}

async function handleEmployeeSubmit(event) {
  event.preventDefault();

  const cleanedAllocs = modalAllocations.map(a => ({
    account: (a.account || 'Bench').trim(),
    projectAssignment: (a.projectAssignment || 'Bench / Unassigned').trim(),
    billingStatus: (a.billingStatus || 'Bench').trim(),
    allocationPct: roundCap(Number(a.allocationPct))
  }));

  if (cleanedAllocs.some(a => !Number.isFinite(a.allocationPct) || a.allocationPct <= 0 || a.allocationPct > 100)) {
    showToast('Each project allocation capacity % must be between 1 and 100.', 'error');
    return;
  }

  const totalPct = roundCap(cleanedAllocs.reduce((s, a) => s + a.allocationPct, 0));
  if (totalPct > 100) {
    showToast(`Total project capacity cannot exceed 100% (currently ${fmtCap(totalPct)}%).`, 'error');
    return;
  }

  updateModalAllocationSummaryAndSync();

  const isEdit = !!state.editingEmpId;
  const btnSave = document.getElementById('btnSaveEmployee');
  if (btnSave) {
    btnSave.disabled = true;
    btnSave.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${isEdit ? 'Updating...' : 'Saving...'}`;
  }

  const getV = id => document.getElementById(id)?.value?.trim() || '';

  const payload = {
    employeeId: document.getElementById('empIdInput')?.value.trim(),
    status: document.getElementById('empStatus')?.value || 'Active',
    firstName: getV('empFirstName'),
    lastName: getV('empLastName'),
    trailheadEmail: getV('empTrailheadEmail'),
    email: getV('empEmail'),
    gender: document.getElementById('empGender')?.value || 'Not Specified',
    department: getV('empDepartment'),
    designation: getV('empDesignation'),
    practiceShort: document.getElementById('empPractice')?.value || 'Dev',
    team: getV('empTeam'),
    reportingTo: getV('empReportingTo') || 'Balaji G',

    account: getV('empAccount'),
    projectAssignment: getV('empProjectAssignment') || 'Bench / Unassigned',
    billingStatus: document.getElementById('empBillingStatus')?.value || 'Bench',
    allocations: cleanedAllocs,
    totalAllocatedPct: totalPct,
    workplace: document.getElementById('empWorkplace')?.value || 'Offshore',
    location: document.getElementById('empLocation')?.value || 'Hyderabad',
    empType: document.getElementById('empType')?.value || 'FTE',
    contractType: document.getElementById('empContractType')?.value || 'SOW',
    startDate: getV('empStartDate'),
    endDate: getV('empEndDate'),
    calEndDate: getV('empCalEndDate'),
    budgetHours: document.getElementById('empBudgetHours')?.value ? Number(document.getElementById('empBudgetHours')?.value) : null,

    b5gDOJ: getV('empDOJ'),
    dor: getV('empDOR'),
    firstJobDOJ: getV('empFirstJobDOJ'),
    b5gDOJOld: getV('empDOJOld'),
    b5gExp: document.getElementById('empB5GExp')?.value ? Number(document.getElementById('empB5GExp')?.value) : null,
    overallExp: document.getElementById('empTotalExp')?.value ? Number(document.getElementById('empTotalExp')?.value) : null,

    source: getV('empSource'),
    l1: getV('empL1'),
    l2: getV('empL2'),
    l3: getV('empL3'),
    cycle2324: document.getElementById('empCycle2324')?.value || 'N/A',
    cycle2425: document.getElementById('empCycle2425')?.value || 'N/A',
    plcAccess: document.getElementById('empPLCAccess')?.value || 'Y',

    certifications: getV('empCertifications'),
    keySkills: getV('empSkills'),
    notes: getV('empNotes'),
    mappingComments: getV('empMappingComments')
  };

  try {
    const url = isEdit ? `/api/employees/${encodeURIComponent(state.editingEmpId)}` : '/api/employees';
    const method = isEdit ? 'PUT' : 'POST';

    payload._user = state.currentUser;
    payload._role = state.currentRole;

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Failed to ${isEdit ? 'update' : 'add'} employee`);
    }

    // Success! Update local state
    if (isEdit) {
      const idx = state.employees.findIndex(e => e.employeeId.toLowerCase() === state.editingEmpId.toLowerCase());
      if (idx !== -1) {
        state.employees[idx] = data.employee;
      }
      if (Array.isArray(state.allEmployees)) {
        const allIdx = state.allEmployees.findIndex(e => e.employeeId.toLowerCase() === state.editingEmpId.toLowerCase());
        if (allIdx !== -1) {
          state.allEmployees[allIdx] = data.employee;
        }
      }
    } else {
      state.employees.push(data.employee);
      if (Array.isArray(state.allEmployees)) {
        state.allEmployees.push(data.employee);
      }
    }
    state.stats = data.stats;

    closeAddEmployeeModal(true);
    showToast(`${data.employee.fullName} (${data.employee.employeeId}) successfully ${isEdit ? 'updated' : 'added'}!`, 'success');

    updateNavCounters();
    await applyDrillFilters();
    if (document.getElementById('page-employees')?.classList.contains('active')) {
      renderDirectory();
    }
    if (document.getElementById('page-matrix')?.classList.contains('active')) {
      renderUtilizationMatrix();
    }
    if (document.getElementById('page-projects')?.classList.contains('active')) {
      renderProjectsRepo();
    }
    if (document.getElementById('page-certs')?.classList.contains('active')) {
      renderCertificationsHub();
    }
    if (document.getElementById('page-dashboard')?.classList.contains('active')) {
      renderDashboard(state.stats);
    }
    updateAuditBadgeCount();

  } catch (err) {
    alert(err.message);
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.innerHTML = `<i class="fas fa-save"></i> ${isEdit ? 'Update Profile' : 'Save Employee'}`;
    }
  }
}

// ================= RESOURCE DETAILS MODAL =================

function openResourceDetail(empId) {
  const eng = state.employees.find(e => e.employeeId.toLowerCase() === empId.toLowerCase());
  if (!eng) return;

  state.selectedDetailEmpId = eng.employeeId;

  const modal = document.getElementById('resourceDetailModal');
  if (!modal) return;

  // Header
  const avatar = document.getElementById('modalEmpAvatar');
  const name = document.getElementById('modalEmpName');

  if (avatar) avatar.textContent = getInitials(eng.fullName);
  if (name) name.textContent = eng.fullName;

  // Body content
  const body = document.getElementById('resourceDetailBody');
  if (body) {
    // Render certifications list
    let certsHtml = '<p class="text-muted" style="font-size:13px;">No certifications recorded yet.</p>';
    if (Array.isArray(eng.certifications) && eng.certifications.length > 0) {
      certsHtml = `
        <div class="cert-pill-list">
          ${eng.certifications.map(c => `<span class="cert-pill"><i class="fas fa-award"></i> ${escapeHTML(c)}</span>`).join('')}
        </div>
      `;
    }

    // Render timeline strip (Aug-25 to Nov-26) only if employee has billing overview data
    let timelineHtml = '';
    const timelineMonths = (state.months || []).filter(m => m.toLowerCase() !== 'notes');
    const hasTimeline = eng.monthlyTimeline && Object.keys(eng.monthlyTimeline).length > 0;
    if (hasTimeline && timelineMonths.length > 0) {
      timelineHtml = `
        <div class="detail-section-title" style="margin-top: 20px;"><i class="fas fa-calendar-alt text-primary"></i> 16-Month Allocation Timeline (Aug-25 to Nov-26)</div>
        <div class="timeline-strip">
          ${timelineMonths.map(m => {
            const code = eng.monthlyTimeline[m] || '0';
            const pillClass = getTimelineCodeClass(code);
            return `
              <div class="timeline-strip-item">
                <span class="timeline-strip-month">${m}</span>
                <span class="matrix-cell-code ${pillClass}">${code}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    const detailAllocs = getEmployeeAllocations(eng);
    const totalAllocPct = roundCap(detailAllocs.reduce((s, a) => s + a.allocationPct, 0));
    const remBenchPct = Math.max(0, roundCap(100 - totalAllocPct));
    const allocBreakdownHtml = `
      <div class="detail-section-title" style="margin-top: 16px;">
        <i class="fas fa-diagram-project text-primary"></i>
        Project Allocations &amp; Utilization (${fmtCap(totalAllocPct)}% Allocated${remBenchPct > 0 && !isLeadershipMember(eng) ? ` • ${fmtCap(remBenchPct)}% Bench` : ''})
      </div>
      <div class="detail-alloc-list">
        ${detailAllocs.map(a => `
          <div class="detail-alloc-item">
            <div>
              <strong>${escapeHTML(a.account)}</strong> &rsaquo; ${escapeHTML(a.projectAssignment)}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="badge ${getBillingBadgeClass(a.billingStatus)}">${escapeHTML(a.billingStatus)}</span>
              <span class="alloc-pct-tag">${fmtCap(a.allocationPct)}%</span>
            </div>
          </div>
        `).join('')}
        ${remBenchPct > 0 && !isLeadershipMember(eng) ? `
          <div class="detail-alloc-item" style="background:#fef2f2; border-color:#fecaca;">
            <div><strong>Bench</strong> &rsaquo; Unallocated Capacity</div>
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="badge badge-bench">Bench</span>
              <span class="alloc-pct-tag" style="background:#fee2e2; color:#b91c1c; border-color:#fca5a5;">${fmtCap(remBenchPct)}%</span>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    body.innerHTML = `
      <div class="detail-grid-2">
        <div class="detail-row">Employee ID: <strong>${escapeHTML(eng.employeeId)}</strong></div>
        <div class="detail-row">Email: <strong>${escapeHTML(eng.email)}</strong>${eng.trailheadEmail && eng.trailheadEmail !== eng.email ? `<br><small style="color:var(--primary); font-size:11px;">Trailhead: ${escapeHTML(eng.trailheadEmail)}</small>` : ''}</div>
        <div class="detail-row">Designation: <strong>${escapeHTML(eng.designation)}</strong></div>
        <div class="detail-row">Reporting To: <strong>${escapeHTML(eng.reportingTo || 'Engineering Leadership')}</strong></div>
        <div class="detail-row">Account &amp; Project: <strong>${escapeHTML(eng.account || 'Internal')} / ${escapeHTML(eng.projectAssignment)}</strong></div>
        <div class="detail-row">Type &amp; Workplace: <strong>${escapeHTML(eng.empType || 'FTE')}${eng.contractType ? ` (${escapeHTML(eng.contractType)})` : ''} • ${escapeHTML(eng.workplace)} (${escapeHTML(eng.location)})</strong></div>
        <div class="detail-row">Billing Status: <strong>${escapeHTML(eng.billingStatus)}</strong></div>
        <div class="detail-row">Date of Joining: <strong>${escapeHTML(eng.b5gDOJ || 'N/A')}</strong>${eng.dor ? ` (DOR: <strong style="color:var(--danger);">${escapeHTML(eng.dor)}</strong>)` : ''}</div>
        <div class="detail-row">Total Exp: <strong>${escapeHTML(eng.overallExp || 'N/A')} Yrs</strong> (B5G: ${escapeHTML(eng.b5gExp || 'N/A')} Yrs)</div>
        <div class="detail-row">Source: <strong>${escapeHTML(eng.source || 'Direct')}</strong></div>
        ${(eng.l1 || eng.l2 || eng.l3) ? `
        <div class="detail-row" style="grid-column: span 2;">Evaluation Panel: <strong>${[eng.l1 ? `L1: ${eng.l1}` : '', eng.l2 ? `L2: ${eng.l2}` : '', eng.l3 ? `L3: ${eng.l3}` : ''].filter(Boolean).join(' • ')}</strong></div>
        ` : ''}
        ${(eng.startDate || eng.endDate || eng.calEndDate || eng.budgetHours) ? `
        <div class="detail-row" style="grid-column: span 2;">Project Dates &amp; Budget: <strong>${eng.startDate || 'N/A'} &rarr; ${eng.calEndDate || eng.endDate || 'N/A'}${eng.budgetHours ? ` (${eng.budgetHours} hrs)` : ''}</strong></div>
        ` : ''}
      </div>

      ${allocBreakdownHtml}

      <div class="detail-section-title" style="margin-top: 16px;"><i class="fas fa-award text-warning"></i> Salesforce Certifications (${eng.certCount || 0})</div>
      ${certsHtml}

      ${timelineHtml}

      ${eng.keySkills ? `
        <div class="detail-section-title" style="margin-top: 20px;"><i class="fas fa-code text-success"></i> Key Skills & Tech Stack</div>
        <p style="font-size:13.5px; background:var(--neutral-50); padding:10px 14px; border-radius:var(--radius-md); border:1px solid var(--neutral-200);">${escapeHTML(eng.keySkills)}</p>
      ` : ''}

      ${eng.notes && eng.notes !== '0' ? `
        <div class="detail-section-title" style="margin-top: 16px;"><i class="fas fa-sticky-note text-neutral"></i> Project & Manager Notes</div>
        <p style="font-size:13px; color:var(--neutral-600);">${escapeHTML(eng.notes)}</p>
      ` : ''}
    `;
  }

  modal.classList.add('active');
}

function closeResourceDetailModal() {
  const modal = document.getElementById('resourceDetailModal');
  if (modal) modal.classList.remove('active', 'open');
}

// ================= PAGE 2: ENGINEERING DIRECTORY =================

function renderDirectory() {
  applyDirectoryFilters();
}

function applyDirectoryFilters() {
  const search = (document.getElementById('dirSearch')?.value || '').toLowerCase().trim();
  const practice = document.getElementById('dirFilterPractice')?.value || 'All';
  const location = document.getElementById('dirFilterLocation')?.value || 'All';
  const workplace = document.getElementById('dirFilterWorkplace')?.value || 'All';
  const billing = document.getElementById('dirFilterBilling')?.value || 'All';

  let list = state.employees.filter(e => !isLeadershipMember(e));

  if (search) {
    list = list.filter(eng => {
      const skillsStr = Array.isArray(eng.keySkills) ? eng.keySkills.join(' ') : (eng.keySkills || '');
      const allocStr = getEmployeeAllocations(eng).map(a => `${a.account} ${a.projectAssignment} ${a.billingStatus}`).join(' ');
      const searchTarget = [
        eng.fullName || '',
        eng.employeeId || '',
        eng.practice || '',
        eng.practiceShort || '',
        eng.location || '',
        eng.workplace || '',
        eng.projectAssignment || '',
        eng.account || '',
        allocStr,
        eng.billingStatus || '',
        eng.designation || '',
        skillsStr
      ].join(' ');
      return matchMultiQuery(searchTarget, search);
    });
  }

  if (practice !== 'All') list = list.filter(e => e.practiceShort === practice);
  if (location !== 'All') list = list.filter(e => e.location === location);
  if (workplace !== 'All') list = list.filter(e => e.workplace === workplace);
  if (billing !== 'All') {
    const bLower = billing.toLowerCase();
    list = list.filter(e => {
      const allocs = getEmployeeAllocations(e);
      if (allocs.some(a => a.billingStatus.toLowerCase() === bLower)) return true;
      if (bLower === 'bench') {
        const sumPct = roundCap(allocs.reduce((s, a) => s + a.allocationPct, 0));
        if (sumPct < 100) return true;
      }
      return (e.billingStatus || '').toLowerCase() === bLower;
    });
  }

  const tbody = document.getElementById('directoryTableBody');
  if (!tbody) return;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 30px;">No engineers found.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(eng => {
    const billingBadgeClass = getBillingBadgeClass(eng.billingStatus);
    return `
      <tr>
        <td>
          <div class="user-cell" onclick="openResourceDetail('${eng.employeeId}')" style="cursor: pointer;">
            <div class="user-cell-meta">
              <span class="user-cell-name">${escapeHTML(eng.fullName)}</span>
              <span class="user-cell-id">${escapeHTML(eng.employeeId)}</span>
            </div>
          </div>
        </td>
        <td><strong>${escapeHTML(eng.designation)}</strong></td>
        <td><span class="badge badge-delivery">${escapeHTML(eng.practice)}</span></td>
        <td><span class="badge" style="background:#e0f2fe; color:#0369a1;">${escapeHTML(eng.location)}</span></td>
        <td>${escapeHTML(eng.overallExp || 'N/A')} Yrs</td>
        <td>${renderAllocationsCellHtml(eng)}</td>
        <td><span class="badge ${billingBadgeClass}">${escapeHTML(eng.billingStatus)}</span></td>
        <td>
          ${eng.certCount > 0 ? `<span class="badge badge-active"><i class="fas fa-award"></i> ${eng.certCount}</span>` : '<span class="text-muted">0</span>'}
        </td>
        <td style="text-align: right;">
          <div style="display: inline-flex; gap: 4px; justify-content: flex-end;">
            <button class="btn btn-xs btn-outline" onclick="openResourceDetail('${eng.employeeId}')" title="View details">
              <i class="fas fa-eye"></i> View
            </button>
            <button class="btn btn-xs btn-outline" onclick="openEditEmployeeModal('${eng.employeeId}')" title="Edit employee">
              <i class="fas fa-edit text-primary"></i> Edit
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ================= PAGE 3: UTILIZATION MATRIX =================

function renderMatrix() {
  const headerRow = document.getElementById('matrixHeaderRow');
  const tbody = document.getElementById('matrixTableBody');
  if (!headerRow || !tbody) return;

  const months = (state.months || []).filter(m => m.toLowerCase() !== 'notes');

  // Render month header columns if not already rendered
  if (headerRow.children.length <= 5 && months.length > 0) {
    while (headerRow.children.length > 5) {
      headerRow.removeChild(headerRow.lastChild);
    }
    months.forEach(m => {
      const th = document.createElement('th');
      th.className = 'matrix-th-month';
      th.textContent = m;
      headerRow.appendChild(th);
    });
  }

  filterMatrixTable();
}

function toggleMatrixHoursView(checked) {
  state.matrixShowHours = !!checked;
  filterMatrixTable();
}

function formatMatrixHours(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '';
  return Number.isInteger(num) ? `${num}h` : `${Number(num.toFixed(2))}h`;
}

function onMatrixStatusFilterChange(val) {
  state.matrixStatusFilter = val;
  filterMatrixTable();
}

function filterMatrixTable() {
  const matrixInput = document.getElementById('matrixSearch');
  const globalInput = document.getElementById('globalSearch');
  
  let query = '';
  if (matrixInput && matrixInput.value) {
    query = matrixInput.value.trim();
  } else if (globalInput && globalInput.value) {
    query = globalInput.value.trim();
    if (matrixInput) matrixInput.value = query;
  }

  const tbody = document.getElementById('matrixTableBody');
  const subEl = document.getElementById('matrixMemberCountSub');
  const toggleEl = document.getElementById('matrixHoursToggle');
  if (!tbody) return;

  if (toggleEl && toggleEl.checked !== state.matrixShowHours) {
    toggleEl.checked = state.matrixShowHours;
  }

  const statusFilter = state.matrixStatusFilter || document.getElementById('matrixStatusFilter')?.value || 'Active';
  const pool = (state.allEngineeringTeam && state.allEngineeringTeam.length > 0)
    ? state.allEngineeringTeam
    : state.employees;

  let baseList = pool.filter(e => !isLeadershipMember(e));
  if (statusFilter === 'Active') {
    baseList = baseList.filter(e => e.isActive);
  } else if (statusFilter === 'In-Active') {
    baseList = baseList.filter(e => !e.isActive);
  }

  let list = baseList;
  if (query) {
    list = baseList.filter(eng => {
      const skillsStr = Array.isArray(eng.keySkills) ? eng.keySkills.join(' ') : (eng.keySkills || '');
      const certsStr = Array.isArray(eng.certifications)
        ? eng.certifications.map(c => typeof c === 'string' ? c : (c.name || '')).join(' ')
        : (eng.certifications || '');
      const timelineCodes = eng.monthlyTimeline ? Object.values(eng.monthlyTimeline).join(' ') : '';
      
      const searchableText = [
        eng.fullName || '',
        eng.employeeId || '',
        eng.practice || '',
        eng.practiceShort || '',
        eng.location || '',
        eng.workplace || '',
        eng.projectAssignment || '',
        eng.billingStatus || '',
        eng.designation || '',
        eng.role || '',
        eng.primarySkill || '',
        skillsStr,
        certsStr,
        timelineCodes
      ].join(' ');

      return matchMultiQuery(searchableText, query);
    });
  }

  if (subEl) {
    const modeLabel = state.matrixShowHours ? ' • Showing Jan–May Summary Hours where applicable' : '';
    const poolName = statusFilter === 'Active'
      ? 'Active Engineering'
      : (statusFilter === 'In-Active' ? 'In-Active Engineering' : 'Engineering Team (Active & In-Active)');
    subEl.textContent = query
      ? `${list.length} of ${baseList.length} ${poolName} Members${modeLabel}`
      : `${baseList.length} ${poolName} Members${modeLabel}`;
  }

  const months = (state.months || []).filter(m => m.toLowerCase() !== 'notes');

  if (list.length === 0) {
    const colCount = 5 + (months ? months.length : 16);
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; padding: 36px; color: var(--neutral-500);"><i class="fas fa-search" style="font-size: 22px; margin-bottom: 8px; display: block; opacity: 0.4;"></i>No active engineers matching "<strong>${escapeHTML(query)}</strong>"</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(eng => {
    const monthCells = months.map(m => {
      const code = (eng.monthlyTimeline && eng.monthlyTimeline[m]) || '0';
      const pillClass = getTimelineCodeClass(code);
      const rawHours = eng.monthlyHours && eng.monthlyHours[m];
      const hoursLabel = state.matrixShowHours ? formatMatrixHours(rawHours) : '';
      const displayVal = hoursLabel || code;
      const cellClass = hoursLabel ? `matrix-cell-code ${pillClass} matrix-cell-hours` : `matrix-cell-code ${pillClass}`;
      const tooltip = hoursLabel ? `${escapeHTML(code)} • ${hoursLabel} logged` : escapeHTML(code);
      return `<td class="matrix-td-month"><span class="${cellClass}" title="${tooltip}">${escapeHTML(displayVal)}</span></td>`;
    }).join('');

    const notesText = (eng.notes && eng.notes !== '0') ? eng.notes : '';

    return `
      <tr>
        <td class="matrix-sticky-col matrix-td-eng">
          <div class="user-cell" onclick="openResourceDetail('${eng.employeeId}')" style="cursor: pointer;">
            <div class="user-cell-meta">
              <span class="user-cell-name">${escapeHTML(eng.fullName)}</span>
              <span class="user-cell-id">${escapeHTML(eng.employeeId)}</span>
            </div>
          </div>
        </td>
        <td class="matrix-td-practice"><span class="badge badge-delivery">${escapeHTML(eng.practiceShort)}</span></td>
        <td class="matrix-td-loc">${escapeHTML(eng.location)}</td>
        <td class="matrix-td-proj" title="${escapeHTML(eng.projectAssignment)}">
          <span class="project-pill">${escapeHTML(eng.projectAssignment.length > 18 ? eng.projectAssignment.slice(0, 18) + '...' : eng.projectAssignment)}</span>
        </td>
        <td class="matrix-td-notes" title="${escapeHTML(notesText)}">
          ${notesText ? `<div class="matrix-notes-val">${escapeHTML(notesText)}</div>` : '<span class="text-muted">—</span>'}
        </td>
        ${monthCells}
      </tr>
    `;
  }).join('');
}

// ================= PAGE 4: PROJECTS REPOSITORY =================

function renderProjects() {
  renderProjectResourceChart();
  applyProjectFilters();
}

/**
 * Normalizes an engineer's projectAssignment string into standard { account, project }
 * aligned with the Projects Repository catalog.
 */
function resolveEmployeeProjectAccount(emp) {
  if (emp.account && emp.projectAssignment && emp.account !== 'Bench' && emp.projectAssignment !== 'Bench / Unassigned' && !emp.projectAssignment.toLowerCase().includes('bench')) {
    return { account: emp.account.trim(), project: emp.projectAssignment.replace(/\r?\n/g, ' ').trim() };
  }
  const pa = (emp.projectAssignment || '').replace(/\r?\n/g, ' ').trim().toLowerCase();
  
  if (pa.includes('pgim')) return { account: 'PGIM', project: 'PGIM' };
  if (pa.includes('axis bank')) return { account: 'Salesforce', project: 'Axis Bank' };
  if (pa.includes('ajg')) return { account: 'Salesforce', project: 'AJG' };
  if (pa.includes('centene')) return { account: 'Salesforce', project: 'Centene' };
  if (pa.includes('veeam')) return { account: 'Salesforce', project: 'Veeam' };
  if (pa.includes('manulife')) return { account: 'Cognizant', project: 'Manulife - GA' };
  if (pa.includes('canada life') || pa.includes('canadalife')) return { account: 'Cognizant', project: 'CanadaLife' };
  if (pa.includes('natixis')) return { account: 'Natixis', project: 'Natixis' };
  if (pa.includes('cynergy') || pa.includes('cynegry') || pa.includes('zensar')) return { account: 'Zensar', project: 'Cynegry' };
  if (pa.includes('oregon') || pa.includes('luwa')) return { account: 'Oregon', project: 'Oregon' };
  if (pa.includes('orthotech')) return { account: 'OrthoTech', project: 'OrthoTech' };
  if (pa.includes('blue gamma')) return { account: 'Blue Gamma', project: 'Blue Gamma' };
  if (pa.includes('sf')) return { account: 'Salesforce', project: 'SF' };
  
  return { account: 'Bench', project: 'Bench / Unassigned' };
}

/**
 * Renders the Summary Chart on Projects Repository:
 * Shows mapped vs. billed resource counts across accounts & projects with Chart.js.
 */
function renderProjectResourceChart() {
  const canvas = document.getElementById('projectResourceChart');
  if (!canvas) return;

  const mode = state.projectChartGrouping || 'account';
  const btnProj = document.getElementById('btnChartModeProject');
  const btnAcc = document.getElementById('btnChartModeAccount');
  if (btnProj) btnProj.classList.toggle('active', mode === 'project');
  if (btnAcc) btnAcc.classList.toggle('active', mode === 'account');

  const deliveryEngs = state.employees.filter(e => !isLeadershipMember(e));

  const projMap = {};
  const accMap = {};
  let totalBilled = 0;
  let totalMapped = 0;
  let totalBench = 0;

  deliveryEngs.forEach(e => {
    const allocs = getEmployeeAllocations(e);
    let empSumPct = 0;

    const addEntry = (rawAcc, rawProj, billingSt, pct) => {
      const { account, project } = resolveAccountProjectPair(rawAcc, rawProj);
      const status = (billingSt || '').toLowerCase();
      const w = roundCap(pct / 100);

      if (!projMap[project]) {
        projMap[project] = { name: project, parentAccount: account, billed: 0, mapped: 0, bench: 0, total: 0, people: [] };
      }
      if (!accMap[account]) {
        accMap[account] = { name: account, billed: 0, mapped: 0, bench: 0, total: 0, people: [] };
      }

      if (status === 'billed') {
        projMap[project].billed = roundCap(projMap[project].billed + w);
        accMap[account].billed = roundCap(accMap[account].billed + w);
        totalBilled = roundCap(totalBilled + w);
      } else if (status === 'mapped') {
        projMap[project].mapped = roundCap(projMap[project].mapped + w);
        accMap[account].mapped = roundCap(accMap[account].mapped + w);
        totalMapped = roundCap(totalMapped + w);
      } else {
        projMap[project].bench = roundCap(projMap[project].bench + w);
        accMap[account].bench = roundCap(accMap[account].bench + w);
        totalBench = roundCap(totalBench + w);
      }

      projMap[project].total = roundCap(projMap[project].total + w);
      accMap[account].total = roundCap(accMap[account].total + w);
      projMap[project].people.push({ name: `${e.fullName} (${fmtCap(pct)}%)`, status: billingSt });
      accMap[account].people.push({ name: `${e.fullName} (${fmtCap(pct)}%)`, status: billingSt, project });
    };

    allocs.forEach(a => {
      empSumPct += a.allocationPct;
      addEntry(a.account, a.projectAssignment, a.billingStatus, a.allocationPct);
    });

    const remPct = Math.max(0, roundCap(100 - empSumPct));
    if (remPct > 0) {
      addEntry('Bench', 'Bench / Unassigned', 'Bench', remPct);
    }
  });

  // Active, review and closed projects badge update
  const activeCountEl = document.getElementById('projActiveCount');
  const reviewCountEl = document.getElementById('projReviewCount');
  const closedCountEl = document.getElementById('projClosedCount');
  const totalCountEl = document.getElementById('projTotalCount');
  const activeProjectsCount = state.projects.filter(p => (p.status || '').toLowerCase() === 'active').length;
  const reviewProjectsCount = state.projects.filter(p => (p.status || '').toLowerCase() === 'review').length;
  const closedProjectsCount = state.projects.filter(p => (p.status || '').toLowerCase() === 'closed').length;
  if (activeCountEl) activeCountEl.textContent = `${activeProjectsCount} Active Projects`;
  if (reviewCountEl) reviewCountEl.innerHTML = `<i class="fas fa-clock"></i> ${reviewProjectsCount} Needs Review`;
  if (closedCountEl) closedCountEl.textContent = `${closedProjectsCount} Closed`;
  if (totalCountEl) totalCountEl.textContent = `${state.projects.length} Total Pairs`;

  const statusSel = document.getElementById('projFilterStatus');
  if (statusSel && statusSel.options.length >= 4) {
    statusSel.options[0].textContent = `All Statuses (${state.projects.length})`;
    statusSel.options[1].textContent = `Active (${activeProjectsCount})`;
    statusSel.options[2].textContent = `Needs Review (${reviewProjectsCount})`;
    statusSel.options[3].textContent = `Closed (${closedProjectsCount})`;
  }

  // Choose dataset items
  const items = mode === 'account' ? Object.values(accMap) : Object.values(projMap);
  items.sort((a, b) => (b.billed + b.mapped) - (a.billed + a.mapped) || b.total - a.total);

  const labels = items.map(it => it.name);
  const billedData = items.map(it => it.billed);
  const mappedData = items.map(it => it.mapped);
  const benchData = items.map(it => it.bench);

  // Dynamically size height so every Y-axis label renders without skipping
  const wrapEl = document.getElementById('projectChartCanvasWrap');
  if (wrapEl) {
    const minChartHeight = Math.max(220, labels.length * 24 + 54);
    wrapEl.style.height = `${minChartHeight}px`;
  }

  if (state.charts.projectResource) {
    state.charts.projectResource.destroy();
  }

  const ctx = canvas.getContext('2d');
  state.charts.projectResource = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: `Billed (${fmtCap(totalBilled)})`,
          data: billedData,
          backgroundColor: '#10b981',
          hoverBackgroundColor: '#059669',
          borderRadius: 4,
          barPercentage: 0.72,
          categoryPercentage: 0.8
        },
        {
          label: `Mapped (${fmtCap(totalMapped)})`,
          data: mappedData,
          backgroundColor: '#8b5cf6',
          hoverBackgroundColor: '#7c3aed',
          borderRadius: 4,
          barPercentage: 0.72,
          categoryPercentage: 0.8
        },
        {
          label: `Bench (${fmtCap(totalBench)})`,
          data: benchData,
          backgroundColor: '#f87171',
          hoverBackgroundColor: '#ef4444',
          borderRadius: 4,
          barPercentage: 0.72,
          categoryPercentage: 0.8
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          stacked: true,
          beginAtZero: true,
          ticks: {
            stepSize: 1,
            color: '#64748b',
            font: { family: 'Plus Jakarta Sans', size: 10, weight: 600 }
          },
          grid: {
            color: '#f1f5f9'
          }
        },
        y: {
          stacked: true,
          ticks: {
            autoSkip: false,
            color: '#334155',
            font: { family: 'Plus Jakarta Sans', size: 11, weight: 600 }
          },
          grid: {
            display: false
          }
        }
      },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: {
            boxWidth: 12,
            boxHeight: 12,
            usePointStyle: true,
            pointStyle: 'circle',
            font: { family: 'Plus Jakarta Sans', size: 11, weight: 600 },
            color: '#475569'
          }
        },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { family: 'Plus Jakarta Sans', size: 12, weight: 700 },
          bodyFont: { family: 'Plus Jakarta Sans', size: 11 },
          padding: 10,
          cornerRadius: 6,
          callbacks: {
            footer: (tooltipItems) => {
              const idx = tooltipItems[0].dataIndex;
              const it = items[idx];
              if (!it || !it.people || it.people.length === 0) return '';
              const names = it.people.map(p => p.name).slice(0, 6).join(', ');
              const more = it.people.length > 6 ? ` +${it.people.length - 6} more` : '';
              return `Team (${fmtCap(it.total)} FTE): ${names}${more}`;
            }
          }
        }
      },
      onClick: (evt, elements) => {
        if (!elements || elements.length === 0) return;
        const idx = elements[0].index;
        const clickedLabel = labels[idx];
        if (clickedLabel) {
          filterProjectsByChart(clickedLabel);
        }
      }
    }
  });
}

function setProjectChartGrouping(mode) {
  state.projectChartGrouping = mode;
  const btnProj = document.getElementById('btnChartModeProject');
  const btnAcc = document.getElementById('btnChartModeAccount');
  if (btnProj) btnProj.classList.toggle('active', mode === 'project');
  if (btnAcc) btnAcc.classList.toggle('active', mode === 'account');
  renderProjectResourceChart();
}

function toggleProjectChartCollapse() {
  const card = document.getElementById('projectSummaryChartCard');
  const icon = document.getElementById('chartCollapseIcon');
  if (!card) return;
  const isCollapsed = card.classList.toggle('collapsed');
  state.projectChartCollapsed = isCollapsed;
  if (icon) {
    icon.className = isCollapsed ? 'fas fa-chevron-down' : 'fas fa-chevron-up';
  }
}

function filterProjectsByChart(label) {
  const searchInput = document.getElementById('projSearch');
  const filterPill = document.getElementById('chartActiveFilterPill');
  const filterName = document.getElementById('chartFilterName');

  const cleanLabel = label.replace(/\s*\/\s*Unassigned/i, '').replace(/\s*Platform/i, '').trim();

  if (searchInput) {
    searchInput.value = cleanLabel;
  }
  if (filterPill && filterName) {
    filterName.textContent = label;
    filterPill.style.display = 'inline-flex';
  }
  applyProjectFilters();
}

function clearProjectChartFilter() {
  const searchInput = document.getElementById('projSearch');
  const filterPill = document.getElementById('chartActiveFilterPill');
  if (searchInput) searchInput.value = '';
  if (filterPill) filterPill.style.display = 'none';
  applyProjectFilters();
}

function applyProjectFilters() {
  const search = (document.getElementById('projSearch')?.value || '').toLowerCase().trim();
  const status = document.getElementById('projFilterStatus')?.value || 'All';
  const group = document.getElementById('projFilterGroup')?.value || 'All';
  const type = document.getElementById('projFilterType')?.value || 'All';

  let list = [...state.projects];

  if (search) {
    list = list.filter(p => {
      const searchTarget = [
        p.projectName || '',
        p.account || '',
        p.projectManager || '',
        p.billingGroup || '',
        p.billingType || '',
        p.keyContacts || '',
        p.remarks || ''
      ].join(' ');
      return matchMultiQuery(searchTarget, search);
    });
  }

  if (status !== 'All') list = list.filter(p => (p.status || '').toLowerCase() === status.toLowerCase());
  if (group !== 'All') list = list.filter(p => (p.billingGroup || '').toLowerCase() === group.toLowerCase());
  if (type !== 'All') list = list.filter(p => (p.billingType || '').toLowerCase() === type.toLowerCase());

  const tbody = document.getElementById('projectsTableBody');
  if (!tbody) return;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding: 30px;">No projects found matching current criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(p => {
    const st = (p.status || '').toLowerCase();
    const fteVal = p.fteCount || 0;
    const consVal = p.consultantCount || 0;
    const totalVal = p.totalHeadcount || (fteVal + consVal);
    const contractType = p.contractType ? `<span class="badge" style="background:#f1f5f9; color:#334155; font-weight:600;">${escapeHTML(p.contractType)}</span>` : '<span class="text-muted">&mdash;</span>';
    const datesStr = (p.startDate || p.calEndDate)
      ? `<span style="font-size:11.5px; line-height:1.3;">${p.startDate || 'TBD'} &rarr; ${p.calEndDate || p.endDate || 'TBD'}</span>`
      : '<span class="text-muted">Ongoing</span>';
    const remarks = p.notes || p.remarks || p.valueAdd || (p.resources && p.resources[0]?.comments) || '';
    const isReview = st === 'review';

    return `
      <tr>
        <td><strong>${escapeHTML(p.account)}</strong></td>
        <td><span class="project-pill"><i class="fas fa-folder text-primary"></i> ${escapeHTML(p.projectName)}</span></td>
        <td>${contractType}</td>
        <td>${datesStr}</td>
        <td><span class="badge" style="background:#e0f2fe; color:#0369a1; font-weight:600;" title="${fteVal} FTEs, ${consVal} Consultants">${totalVal} (${fteVal}F / ${consVal}C)</span></td>
        <td><span class="badge" style="background:#e0f2fe; color:#0369a1;">${escapeHTML(p.billingGroup)}</span></td>
        <td>${escapeHTML(p.billingType)}</td>
        <td>${escapeHTML(p.projectManager || 'Balaji G / Rajesh Vedula')}</td>
        <td><span style="font-size:12px; color:var(--neutral-600);">${remarks ? escapeHTML(remarks) : '<span class="text-muted">&mdash;</span>'}</span></td>
        <td style="text-align: right;">
          <button type="button" class="btn btn-xs ${isReview ? 'btn-primary' : 'btn-outline'}" onclick="openProjectReviewModal('${p.id}')" title="Edit account, project details, contract &amp; notes">
            <i class="fas fa-pen-to-square"></i> Edit
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// ================= ACCOUNT & PROJECT EDIT / ADD MODAL =================

function populateProjectAccountDatalist() {
  const dl = document.getElementById('projAccountSuggestions');
  if (!dl) return;
  const accounts = [...new Set(state.projects.map(p => (p.account || '').trim()).filter(Boolean))].sort();
  dl.innerHTML = accounts.map(acc => `<option value="${escapeHTML(acc)}"></option>`).join('');
}

function setSelectOrAddOption(selectId, value, fallbackValue) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const target = (value || fallbackValue || '').trim();
  const match = Array.from(sel.options).find(opt => opt.value.toLowerCase() === target.toLowerCase());
  if (match) {
    sel.value = match.value;
  } else if (target) {
    const opt = document.createElement('option');
    opt.value = target;
    opt.textContent = target;
    sel.appendChild(opt);
    sel.value = target;
  } else if (fallbackValue) {
    sel.value = fallbackValue;
  }
}

function recalcProjectModalTotal() {
  const fte = Math.max(0, parseInt(document.getElementById('reviewProjFteCount')?.value, 10) || 0);
  const cons = Math.max(0, parseInt(document.getElementById('reviewProjConsultantCount')?.value, 10) || 0);
  const totalEl = document.getElementById('reviewProjTotalHeadcount');
  if (totalEl) totalEl.value = fte + cons;
}

function openAddProjectModal() {
  state.reviewingProjId = null;
  const modal = document.getElementById('projectReviewModal');
  if (!modal) return;

  populateProjectAccountDatalist();

  const titleEl = document.getElementById('projReviewModalTitle');
  const subEl = document.getElementById('projReviewModalSub');
  const idBadge = document.getElementById('reviewProjIdBadge');
  const resPreview = document.getElementById('reviewProjResourcesPreview');
  const btnSave = document.getElementById('btnSaveProjectReview');

  if (titleEl) titleEl.textContent = 'Add New Account / Project';
  if (subEl) subEl.textContent = 'Create a new account & project engagement with contract, billing, timeline, and delivery details';
  if (idBadge) idBadge.textContent = 'NEW RECORD';
  if (resPreview) resPreview.innerHTML = '<span class="text-muted">Resources can be mapped after creation via Roster</span>';
  if (btnSave) btnSave.innerHTML = '<i class="fas fa-plus"></i> Create Account &amp; Project';

  const setV = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
  setV('reviewProjId', '');
  setV('reviewProjAccountInput', '');
  setV('reviewProjNameInput', '');
  setSelectOrAddOption('reviewProjStatus', 'Active', 'Active');
  setV('reviewProjManager', 'Balaji G / Rajesh Vedula');
  setSelectOrAddOption('reviewProjContractType', 'SOW', 'SOW');
  setSelectOrAddOption('reviewProjBillingGroup', 'OpEx', 'OpEx');
  setSelectOrAddOption('reviewProjBillingType', 'Billed', 'Billed');
  setV('reviewProjStartDate', '');
  setV('reviewProjEndDate', '');
  setV('reviewProjCalEndDate', '');
  setV('reviewProjFteCount', 0);
  setV('reviewProjConsultantCount', 0);
  setV('reviewProjTotalHeadcount', 0);
  setV('reviewProjIndustry', '');
  setV('reviewProjTechStack', 'Salesforce, OmniStudio, Apex, LWC');
  setV('reviewProjImplDetails', '');
  setV('reviewProjValueAdd', '');
  setV('reviewProjRemarks', '');

  setModalDirty('projectReviewModal', false);
  modal.classList.add('active');
  document.getElementById('reviewProjAccountInput')?.focus();
}

function openProjectReviewModal(projId) {
  const p = state.projects.find(x => x.id.toLowerCase() === projId.toLowerCase());
  if (!p) return;

  state.reviewingProjId = p.id;
  const modal = document.getElementById('projectReviewModal');
  if (!modal) return;

  populateProjectAccountDatalist();

  const titleEl = document.getElementById('projReviewModalTitle');
  const subEl = document.getElementById('projReviewModalSub');
  const idBadge = document.getElementById('reviewProjIdBadge');
  const resPreview = document.getElementById('reviewProjResourcesPreview');
  const btnSave = document.getElementById('btnSaveProjectReview');

  if (titleEl) titleEl.textContent = `Edit Account & Project — ${p.projectName}`;
  if (subEl) subEl.textContent = 'Edit client account, project metadata, timeline, billing, headcount & engagement profile';
  if (idBadge) idBadge.textContent = p.id;
  if (btnSave) btnSave.innerHTML = '<i class="fas fa-save"></i> Save Account &amp; Project';

  if (resPreview) {
    const resList = Array.isArray(p.resources) ? p.resources : [];
    if (resList.length > 0) {
      const pills = resList.slice(0, 8).map(r =>
        `<span class="proj-res-pill" title="${escapeHTML(r.empId || '')} (${escapeHTML(r.empType || '')})">${escapeHTML(r.firstName || r.empId)}</span>`
      ).join('');
      const extra = resList.length > 8 ? `<span class="proj-res-pill">+${resList.length - 8} more</span>` : '';
      resPreview.innerHTML = `<span><strong>${resList.length}</strong> Mapped Resource(s):</span> ${pills}${extra}`;
    } else {
      resPreview.innerHTML = '<span class="text-muted">No individual resources mapped directly</span>';
    }
  }

  const setV = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
  setV('reviewProjId', p.id);
  setV('reviewProjAccountInput', p.account || '');
  setV('reviewProjNameInput', p.projectName || '');
  setSelectOrAddOption('reviewProjStatus', p.status || 'Active', 'Active');
  setV('reviewProjManager', p.projectManager || 'Balaji G / Rajesh Vedula');
  setSelectOrAddOption('reviewProjContractType', p.contractType || 'SOW', 'SOW');
  setSelectOrAddOption('reviewProjBillingGroup', p.billingGroup || 'OpEx', 'OpEx');
  setSelectOrAddOption('reviewProjBillingType', p.billingType || 'Billed', 'Billed');
  setV('reviewProjStartDate', p.startDate || '');
  setV('reviewProjEndDate', p.endDate || '');
  setV('reviewProjCalEndDate', p.calEndDate || p.endDate || '');
  setV('reviewProjFteCount', p.fteCount || 0);
  setV('reviewProjConsultantCount', p.consultantCount || 0);
  recalcProjectModalTotal();
  setV('reviewProjIndustry', p.industryVertical || '');
  setV('reviewProjTechStack', p.technologyStack || '');
  setV('reviewProjImplDetails', p.implementationDetails || '');
  setV('reviewProjValueAdd', p.valueAdd || '');
  setV('reviewProjRemarks', p.notes || p.remarks || '');

  setModalDirty('projectReviewModal', false);
  modal.classList.add('active');
  document.getElementById('reviewProjAccountInput')?.focus();
}

function closeProjectReviewModal(force = false) {
  if (!force && !canCloseModalSafely('projectReviewModal')) return;
  setModalDirty('projectReviewModal', false);
  const modal = document.getElementById('projectReviewModal');
  if (modal) modal.classList.remove('active', 'open');
  state.reviewingProjId = null;
}

async function handleProjectReviewSubmit(event) {
  event.preventDefault();
  const isNew = !state.reviewingProjId;
  const projId = state.reviewingProjId;

  const btnSave = document.getElementById('btnSaveProjectReview');
  if (btnSave) {
    btnSave.disabled = true;
    btnSave.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Saving...`;
  }

  const getV = (id, fallback = '') => (document.getElementById(id)?.value ?? fallback).trim();
  const fteCount = Math.max(0, parseInt(document.getElementById('reviewProjFteCount')?.value, 10) || 0);
  const consultantCount = Math.max(0, parseInt(document.getElementById('reviewProjConsultantCount')?.value, 10) || 0);
  const remarksVal = getV('reviewProjRemarks');

  const payload = {
    account: getV('reviewProjAccountInput'),
    projectName: getV('reviewProjNameInput'),
    status: getV('reviewProjStatus', 'Active'),
    projectManager: getV('reviewProjManager'),
    contractType: getV('reviewProjContractType', 'SOW'),
    billingGroup: getV('reviewProjBillingGroup', 'OpEx'),
    billingType: getV('reviewProjBillingType', 'Billed'),
    startDate: getV('reviewProjStartDate'),
    endDate: getV('reviewProjEndDate'),
    calEndDate: getV('reviewProjCalEndDate'),
    fteCount,
    consultantCount,
    totalHeadcount: fteCount + consultantCount,
    industryVertical: getV('reviewProjIndustry'),
    technologyStack: getV('reviewProjTechStack'),
    implementationDetails: getV('reviewProjImplDetails'),
    valueAdd: getV('reviewProjValueAdd'),
    remarks: remarksVal,
    notes: remarksVal,
    _user: state.currentUser,
    _role: state.currentRole
  };

  try {
    const url = isNew ? '/api/projects' : `/api/projects/${encodeURIComponent(projId)}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save project details');
    }

    if (isNew) {
      state.projects.push(data.project);
    } else {
      const idx = state.projects.findIndex(p => p.id.toLowerCase() === projId.toLowerCase());
      if (idx !== -1) {
        state.projects[idx] = data.project;
      }
    }

    closeProjectReviewModal(true);
    showToast(
      isNew
        ? `Added "${data.project.projectName}" under ${data.project.account}!`
        : `Updated "${data.project.projectName}" (${data.project.account})!`,
      'success'
    );

    renderProjects();
    updateNavCounters();
    await applyDrillFilters();
    updateAuditBadgeCount();

  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.innerHTML = `<i class="fas fa-save"></i> Save Account &amp; Project`;
    }
  }
}

// ================= PAGE 5: CERTIFICATIONS HUB =================

function renderCertificationsHub() {
  const showcase = document.getElementById('certShowcaseGrid');
  if (showcase && state.stats && state.stats.certTrackCounts) {
    const tracks = state.stats.certTrackCounts;
    const trackConfig = [
      { name: 'Developer Track', count: tracks['Developer'] || 90, icon: 'fa-code', color: '#4338ca', bg: '#e0e7ff' },
      { name: 'Administrator Track', count: tracks['Administrator'] || 61, icon: 'fa-user-gear', color: '#059669', bg: '#d1fae5' },
      { name: 'Architect Track', count: (tracks['Architect'] || 0) + (tracks['Domain Architect'] || 0) + (tracks['Architect - Specialization'] || 0) || 45, icon: 'fa-sitemap', color: '#7c3aed', bg: '#ede9fe' },
      { name: 'Automation & OmniStudio', count: tracks['Automation'] || 39, icon: 'fa-bolt', color: '#0284c7', bg: '#e0f2fe' },
      { name: 'Cloud Specialist', count: tracks['Cloud'] || 36, icon: 'fa-cloud', color: '#d97706', bg: '#fef3c7' },
      { name: 'Agentforce & AI', count: tracks['Agentforce'] || 33, icon: 'fa-robot', color: '#dc2626', bg: '#fee2e2' },
      { name: 'Consultant Track', count: tracks['Consultant'] || 20, icon: 'fa-lightbulb', color: '#0891b2', bg: '#cffafe' },
      { name: 'Industry & Financial Services', count: tracks['Industry'] || 18, icon: 'fa-landmark', color: '#4b5563', bg: '#f3f4f6' }
    ];

    showcase.innerHTML = trackConfig.map(t => `
      <div class="cert-track-card" onclick="filterCertTableByTrack('${t.name}')">
        <div class="cert-track-icon" style="background:${t.bg}; color:${t.color};">
          <i class="fas ${t.icon}"></i>
        </div>
        <div>
          <div class="cert-track-title">${t.name}</div>
          <div class="cert-track-count"><strong>${t.count}</strong> Credentials Held</div>
        </div>
      </div>
    `).join('');
  }

  filterCertTable();
}

function filterCertTable() {
  const search = (document.getElementById('certSearchInput')?.value || '').toLowerCase().trim();
  const tbody = document.getElementById('certTableBody');
  if (!tbody) return;

  let list = state.employees.filter(e => e.certCount > 0);

  if (search) {
    list = list.filter(e =>
      (e.fullName && e.fullName.toLowerCase().includes(search)) ||
      (e.keySkills && e.keySkills.toLowerCase().includes(search)) ||
      (e.certifications && e.certifications.some(c => c.toLowerCase().includes(search)))
    );
  }

  tbody.innerHTML = list.map(eng => {
    return `
      <tr>
        <td>
          <div class="user-cell" onclick="openResourceDetail('${eng.employeeId}')" style="cursor: pointer;">
            <div class="user-avatar-sm">${getInitials(eng.fullName)}</div>
            <div class="user-cell-meta">
              <span class="user-cell-name">${escapeHTML(eng.fullName)}</span>
              <span class="user-cell-id">${escapeHTML(eng.employeeId)}</span>
            </div>
          </div>
        </td>
        <td><span class="badge badge-delivery">${escapeHTML(eng.practiceShort)}</span></td>
        <td>${escapeHTML(eng.location)}</td>
        <td><span class="badge badge-active"><i class="fas fa-award"></i> ${eng.certCount}</span></td>
        <td>
          <div class="cert-pill-list">
            ${(eng.certifications || []).slice(0, 4).map(c => `<span class="cert-pill">${escapeHTML(c)}</span>`).join('')}
            ${eng.certifications.length > 4 ? `<span class="badge">+${eng.certifications.length - 4} more</span>` : ''}
          </div>
        </td>
        <td><span style="font-size:12.5px; color:var(--neutral-600);">${escapeHTML(eng.keySkills || 'N/A')}</span></td>
      </tr>
    `;
  }).join('');
}

function filterCertTableByTrack(trackName) {
  const input = document.getElementById('certSearchInput');
  if (!input) return;

  const keyword = trackName.split(' ')[0];
  input.value = keyword;
  filterCertTable();
  const table = document.getElementById('certTable');
  if (table) table.scrollIntoView({ behavior: 'smooth' });
}

// ================= UTILITY HELPERS =================

function getInitials(name) {
  if (!name) return 'B5';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getBillingBadgeClass(status) {
  const s = (status || '').toLowerCase();
  if (s === 'billed') return 'badge-billed';
  if (s === 'mapped') return 'badge-mapped';
  if (s === 'bench') return 'badge-bench';
  if (s === 'leadership') return 'badge-delivery';
  return 'badge';
}

function getTimelineCodeClass(code) {
  const c = (code || '').trim().toUpperCase();
  if (c === 'B') return 'code-b';
  if (c === 'BH') return 'code-bh';
  if (c === 'BA') return 'code-ba';
  if (c === 'PB') return 'code-pb';
  if (c === 'M') return 'code-m';
  if (c === 'AD') return 'code-ad';
  if (c === 'BG') return 'code-bg';
  if (c === 'BGS') return 'code-bgs';
  if (c === 'I') return 'code-i';
  if (c === 'N/A' || c === 'NA' || c === 'EXIT') return 'code-na';
  return 'code-0';
}

function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-info-circle'}"></i>
    <span>${escapeHTML(message)}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ================= PAGE 6: HIRING & RECRUITMENT PIPELINE =================

const defaultHiringData = {
  meta: {
    lastUpdated: 'Nov 19th 2026',
    hiringManager: 'Rajesh Vedula',
    totalOpenPositions: 9,
    totalSubmissions: 69,
    totalL1Schedules: 62,
    totalL1Selects: 18,
    totalL1Pending: 5,
    totalL2Schedules: 17,
    totalL2Selects: 6,
    totalL2Hold: 0,
    totalL2Pending: 1,
    totalL3Schedules: 6,
    totalL3Selects: 6,
    totalL3Hold: 2,
    totalL3Pending: 0,
    totalOffered: 4,
    totalDropouts: 3,
    totalJoined: 2
  },
  requisitions: [
    {
      id: 'REQ-001',
      title: 'Sr Salesforce Engineer',
      hiringManager: 'Rajesh',
      openDate: 'Oct 15th 2026',
      positions: 5,
      submissions: 44,
      l1: { scheduled: 39, selects: 12, yetToSchedule: 2, hold: 0 },
      l2: { scheduled: 13, selects: 6, hold: 0, pendingSchedule: 0 },
      l3: { scheduled: 6, selects: 4, hold: 2, pendingSchedule: 0 },
      offered: 2,
      dropouts: 2,
      joined: 1,
      comment: "Yogesh: L1 interview feedback awaited. Karthiyan: L1 scheduled for 03 Dec. Pavan: L1 scheduled for 24 Nov. Venkata Chalam: L2 F2F scheduled for 24 Nov. Anji Reddy: L2 scheduled for 26 Nov. Naveen: L2 scheduled for 27 Nov. Riya: Final Select; offer to be rolled out. Tejaswi: Candidate currently on hold. Sai Chaitanya (L3 Selected): Declined offer after accepting Salesforce opportunity. Priyanka (L3 Selected): Not responding to communications. Narmada: Joined on 28 Oct.",
      candidates: [
        { name: 'Narmada Pasupuleti', stage: 'Joined', status: 'Joined organization on Oct 28, 2026', badge: 'badge-active', category: 'joined' },
        { name: 'Pavan', stage: 'L1 Scheduled', status: 'L1 interview scheduled for Nov 24, 2026', badge: 'badge-info', category: 'scheduled' },
        { name: 'Venkata Chalam', stage: 'L2 F2F Scheduled', status: 'L2 Face-to-Face interview scheduled for Nov 24, 2026', badge: 'badge-info', category: 'scheduled' },
        { name: 'Anji Reddy', stage: 'L2 Scheduled', status: 'L2 interview scheduled for Nov 26, 2026', badge: 'badge-info', category: 'scheduled' },
        { name: 'Naveen', stage: 'L2 Scheduled', status: 'L2 interview scheduled for Nov 27, 2026', badge: 'badge-info', category: 'scheduled' },
        { name: 'Karthiyan', stage: 'L1 Scheduled', status: 'L1 interview scheduled for Dec 03, 2026', badge: 'badge-purple', category: 'scheduled' },
        { name: 'Yogesh', stage: 'L1 Conducted / Awaiting Feedback', status: 'L1 interview conducted, evaluation feedback awaited', badge: 'badge-info', category: 'scheduled' },
        { name: 'Riya', stage: 'Final Select (Offer Pending)', status: 'Final Select; offer letter in rollout process', badge: 'badge-active', category: 'other' },
        { name: 'Tejaswi', stage: 'Candidate on Hold', status: 'Candidate interview progress currently on hold', badge: 'badge-warning', category: 'other' },
        { name: 'Sai Chaitanya', stage: 'Declined / Drop out', status: 'L3 selected, declined offer after accepting Salesforce opportunity', badge: 'badge-danger', category: 'other' },
        { name: 'Priyanka', stage: 'Unresponsive / Drop out', status: 'L3 selected, non-responsive to communication attempts', badge: 'badge-warning', category: 'other' },
        { name: '2 Profiles Pending', stage: 'L1 Yet to Schedule', status: '2 L1 candidate profiles queued for interview scheduling', badge: 'badge-delivery', category: 'other' }
      ],
      funnel1: { l1Selects: 12, l2Selects: 6, l3Selects: 4, offered: 2, joined: 1 },
      funnel2: { submissions: 44, l1Pending: 2, l2Pending: 0, l3Pending: 0 }
    },
    {
      id: 'REQ-002',
      title: 'Sr Quality Engineer',
      hiringManager: 'Rajesh',
      openDate: 'Oct 15th 2026',
      positions: 2,
      submissions: 18,
      l1: { scheduled: 18, selects: 6, yetToSchedule: 0, hold: 0 },
      l2: { scheduled: 4, selects: 2, hold: 0, pendingSchedule: 1 },
      l3: { scheduled: 2, selects: 2, hold: 0, pendingSchedule: 0 },
      offered: 2,
      dropouts: 1,
      joined: 1,
      comment: "Ashwini: L1 scheduled for 24 Nov. Yuva Chandra: L1 scheduled for 25 Nov. Sukeerthi: L2 yet to be scheduled. Ravi: Final Select (FTE); withdrawn. Vandana: Joined on 23 Nov (C2H for initial 3 months).",
      candidates: [
        { name: 'Vandana', stage: 'Joined (C2H)', status: 'Joined organization on Nov 23, 2026 (C2H for initial 3 months)', badge: 'badge-active', category: 'joined' },
        { name: 'Ashwini', stage: 'L1 Scheduled', status: 'L1 interview scheduled for Nov 24, 2026', badge: 'badge-info', category: 'scheduled' },
        { name: 'Yuva Chandra', stage: 'L1 Scheduled', status: 'L1 interview scheduled for Nov 25, 2026', badge: 'badge-info', category: 'scheduled' },
        { name: 'Sukeerthi', stage: 'L2 Pending Schedule', status: 'Technical qualification complete; L2 round yet to be scheduled', badge: 'badge-delivery', category: 'other' },
        { name: 'Ravi', stage: 'Final Select (Withdrawn)', status: 'Final Select (FTE); candidate has withdrawn from process', badge: 'badge-danger', category: 'other' }
      ],
      funnel1: { l1Selects: 6, l2Selects: 4, l3Selects: 2, offered: 2, joined: 1 },
      funnel2: { submissions: 18, l1Pending: 0, l2Pending: 1, l3Pending: 0 }
    },
    {
      id: 'REQ-003',
      title: 'Salesforce Technical Architect',
      hiringManager: 'Rajesh',
      openDate: 'Nov 06th 2026',
      positions: 2,
      submissions: 7,
      l1: { scheduled: 5, selects: 0, yetToSchedule: 3, hold: 0 },
      l2: { scheduled: 0, selects: 0, hold: 0, pendingSchedule: 0 },
      l3: { scheduled: 0, selects: 0, hold: 0, pendingSchedule: 0 },
      offered: 0,
      dropouts: 0,
      joined: 0,
      comment: "Sridhar Neeli: L1 scheduled for 25 Nov. Surendranath: L1 scheduled for 27 Nov. Manohar, Madhusudhan, and Praveen Kumar Chada: L1 interviews yet to be scheduled.",
      candidates: [
        { name: 'Sridhar Neeli', stage: 'L1 Scheduled', status: 'L1 architecture evaluation scheduled for Nov 25, 2026', badge: 'badge-purple', category: 'scheduled' },
        { name: 'Surendranath', stage: 'L1 Scheduled', status: 'L1 architecture evaluation scheduled for Nov 27, 2026', badge: 'badge-purple', category: 'scheduled' },
        { name: 'Manohar, Madhusudhan & Praveen Chada', stage: 'L1 Yet to Schedule', status: '3 architect candidate profiles queued for L1 scheduling', badge: 'badge-delivery', category: 'other' }
      ],
      funnel1: { l1Selects: 0, l2Selects: 0, l3Selects: 0, offered: 0, joined: 0 },
      funnel2: { submissions: 7, l1Pending: 3, l2Pending: 0, l3Pending: 0 }
    }
  ],
  summaryTotals: {
    funnel1: { l1Selects: 18, l2Selects: 10, l3Selects: 6, offered: 4, joined: 2 },
    funnel2: { submissions: 69, l1Pending: 5, l2Pending: 1, l3Pending: 0 }
  }
};

function normalizeHiringData(raw) {
  const src = raw || defaultHiringData;
  const reqs = Array.isArray(src.requisitions) ? src.requisitions : [];
  const flatCandidates = Array.isArray(src.candidates) ? src.candidates : [];

  const normalizedReqs = reqs.map((req, idx) => {
    const title = (req.title || req.role || `Requisition ${idx + 1}`).trim();
    const openDate = req.openDate || req.reqOpenDate || '';
    const l1 = req.l1 || {};
    const l2 = req.l2 || {};
    const l3 = req.l3 || {};
    const offered = req.outcomes && req.outcomes.offered !== undefined ? Number(req.outcomes.offered) : Number(req.offered || 0);
    const dropouts = req.outcomes && req.outcomes.dropouts !== undefined ? Number(req.outcomes.dropouts) : Number(req.dropouts || 0);
    const joined = req.outcomes && req.outcomes.joined !== undefined ? Number(req.outcomes.joined) : Number(req.joined || 0);

    const matchedFlat = flatCandidates.filter(c =>
      (c.role || '').trim().toLowerCase() === title.toLowerCase() ||
      (c.reqId && c.reqId === req.id)
    );
    const reqCands = matchedFlat.length > 0
      ? matchedFlat
      : (Array.isArray(req.candidates) ? req.candidates : []);

    return {
      ...req,
      id: req.id || `REQ-${String(idx + 1).padStart(3, '0')}`,
      title,
      role: title,
      openDate,
      reqOpenDate: openDate,
      positions: Number(req.positions || 1),
      submissions: Number(req.submissions || 0),
      l1: {
        scheduled: Number(l1.scheduled || 0),
        selects: Number(l1.selects || 0),
        yetToSchedule: Number(l1.yetToSchedule || 0),
        hold: Number(l1.hold || 0)
      },
      l2: {
        scheduled: Number(l2.scheduled || 0),
        selects: Number(l2.selects || 0),
        hold: Number(l2.hold || 0),
        pendingSchedule: Number(l2.pendingSchedule || 0)
      },
      l3: {
        scheduled: Number(l3.scheduled || 0),
        selects: Number(l3.selects || 0),
        hold: Number(l3.hold || 0),
        pendingSchedule: Number(l3.pendingSchedule || 0)
      },
      offered,
      dropouts,
      joined,
      outcomes: { offered, dropouts, joined },
      funnel1: {
        l1Selects: Number(l1.selects || 0),
        l2Selects: Number(l2.selects || 0),
        l3Selects: Number(l3.selects || 0),
        offered,
        joined
      },
      funnel2: {
        submissions: Number(req.submissions || 0),
        l1Pending: Number(l1.yetToSchedule || 0),
        l2Pending: Number(l2.pendingSchedule || 0),
        l3Pending: Number(l3.pendingSchedule || 0)
      },
      candidates: reqCands.map(c => ({
        ...c,
        role: c.role || title,
        comments: c.comments || c.status || '',
        status: c.status || c.comments || c.stage || ''
      }))
    };
  });

  const combinedCandidates = flatCandidates.length > 0
    ? flatCandidates
    : normalizedReqs.flatMap(r => r.candidates);

  return {
    ...src,
    requisitions: normalizedReqs,
    candidates: combinedCandidates
  };
}

function getHiringData() {
  return normalizeHiringData(state.hiring || defaultHiringData);
}

function renderHiringRolePills(data, activeRoleId) {
  const wrap = document.getElementById('hiringRolePills');
  if (!wrap) return;
  const reqs = data.requisitions || [];
  const iconMap = ['fab fa-salesforce text-primary', 'fas fa-vial text-success', 'fas fa-sitemap text-purple'];

  wrap.innerHTML = reqs.map((req, idx) => {
    const isActive = req.id === activeRoleId;
    const pos = req.positions || 1;
    const icon = iconMap[idx % iconMap.length] || 'fas fa-briefcase text-primary';
    return `
      <button type="button" class="hiring-pill-btn ${isActive ? 'active' : ''}" data-role="${escapeHTML(req.id)}" onclick="setHiringRoleFilter('${escapeHTML(req.id)}')">
        <i class="${icon}"></i> ${escapeHTML(req.title)} (${pos} Position${pos === 1 ? '' : 's'})
      </button>
    `;
  }).join('');
}

function renderHiringPipeline() {
  const data = getHiringData();
  const reqs = data.requisitions || [];
  let roleId = state.selectedHiringRole || (reqs[0] && reqs[0].id) || 'REQ-001';
  if (reqs.length > 0 && !reqs.some(r => r.id === roleId)) {
    roleId = reqs[0].id;
    state.selectedHiringRole = roleId;
  }

  renderHiringRolePills(data, roleId);
  renderHiringKPIs(roleId);
  renderFunnel1(roleId);
  renderFunnel2(roleId);
  renderCandidateCards(roleId);
}

function renderHiringKPIs(roleId = 'REQ-001') {
  const data = getHiringData();
  const req = (data.requisitions || []).find(r => r.id === roleId) || data.requisitions[0];
  if (!req) return;

  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setEl('kpiRolePositions', req.positions);
  setEl('kpiRoleOffered', req.offered);
  setEl('kpiRoleJoined', req.joined);

  setEl('kpiRolePositionsSub', 'Target Headcount');
  setEl('kpiRoleOfferedSub', req.offered > 0 ? `${req.offered} Extended (${req.dropouts || 0} Dropout${(req.dropouts || 0) === 1 ? '' : 's'})` : 'No Offers Yet');
  setEl('kpiRoleJoinedSub', req.joined > 0 ? `${req.joined} Successfully Onboarded` : 'Awaiting Joinings');
}

/**
 * CHART 1: Selection & Conversion Funnel
 * Stages: L1 selects > L2 Selects > L3 selects > offered > joined
 * Displays only the number inside the bar without repeating labels or extra text
 */
function renderFunnel1(roleId = 'REQ-001') {
  const data = getHiringData();
  const container = document.getElementById('funnel1VisualContainer');
  if (!container) return;

  const req = (data.requisitions || []).find(r => r.id === roleId) || data.requisitions[0];
  const fData = (req && req.funnel1) ? req.funnel1 : { l1Selects: 0, l2Selects: 0, l3Selects: 0, offered: 0, joined: 0 };

  const stages = [
    { key: 'l1Selects', name: 'L1 Selects', count: fData.l1Selects, icon: 'fa-user-check', barClass: 'f1-stage-0' },
    { key: 'l2Selects', name: 'L2 Selects', count: fData.l2Selects, icon: 'fa-clipboard-check', barClass: 'f1-stage-1' },
    { key: 'l3Selects', name: 'L3 Selects', count: fData.l3Selects, icon: 'fa-award', barClass: 'f1-stage-2' },
    { key: 'offered', name: 'Offered', count: fData.offered, icon: 'fa-envelope-open-text', barClass: 'f1-stage-3' },
    { key: 'joined', name: 'Joined', count: fData.joined, icon: 'fa-handshake', barClass: 'f1-stage-4' }
  ];

  const maxVal = Math.max(1, stages[0].count);

  // Render Visual Funnel Tiers without repeating labels inside the bar
  container.innerHTML = stages.map((st, idx) => {
    const ratio = maxVal > 0 ? (st.count / maxVal) : 0;
    const widthPct = st.count === 0 ? 20 : Math.max(26, Math.round(26 + ratio * 74));

    let connectorHTML = '';
    if (idx > 0) {
      connectorHTML = `
        <div class="funnel-connector-row">
          <i class="fas fa-chevron-down funnel-connector-arrow"></i>
        </div>
      `;
    }

    return `
      ${connectorHTML}
      <div class="funnel-tier" title="${escapeHTML(st.name)}: ${st.count}">
        <div class="funnel-tier-head">
          <span class="funnel-tier-name"><i class="fas ${st.icon} text-muted"></i> ${escapeHTML(st.name)}</span>
        </div>
        <div class="funnel-tier-track">
          <div class="funnel-tier-bar ${st.barClass} ${st.count === 0 ? 'zero-tier' : ''}" style="width: ${widthPct}%;">
            <span class="funnel-bar-number">${st.count}</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Update Footer Rates
  const convRateEl = document.getElementById('f1ConversionRate');
  const offerRateEl = document.getElementById('f1OfferRate');
  if (convRateEl) {
    const rate = fData.l1Selects > 0 ? ((fData.joined / fData.l1Selects) * 100).toFixed(1) : '0.0';
    convRateEl.textContent = `${rate}% (${fData.joined} Joined / ${fData.l1Selects} L1 Selects)`;
  }
  if (offerRateEl) {
    const offerRate = fData.offered > 0 ? ((fData.joined / fData.offered) * 100).toFixed(1) : '0.0';
    offerRateEl.textContent = `${offerRate}% (${fData.joined} Joined / ${fData.offered} Offered)`;
  }

  // Render Chart.js version if in chart view
  if (state.funnel1View === 'chart') {
    renderFunnel1Chart(stages);
  }
}

function renderFunnel1Chart(stages) {
  const canvas = document.getElementById('chartCanvasFunnel1');
  if (!canvas) return;

  if (state.charts.funnel1) {
    state.charts.funnel1.destroy();
  }

  const ctx = canvas.getContext('2d');
  const colors = ['#059669', '#0284c7', '#7c3aed', '#d97706', '#15803d'];

  state.charts.funnel1 = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: stages.map(s => s.name),
      datasets: [{
        label: 'Candidate Count',
        data: stages.map(s => s.count),
        backgroundColor: colors,
        borderRadius: 5,
        barPercentage: 0.72
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.raw}`
          }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { stepSize: 1, color: '#64748b' },
          grid: { color: '#f1f5f9' }
        },
        y: {
          ticks: { color: '#334155', font: { weight: 600 } },
          grid: { display: false }
        }
      }
    }
  });
}

/**
 * CHART 2: Submissions & Pending Schedule Pipeline
 * Stages: No of submissions > L1 pending schedule > L2 pending Schedules > L3 pending schedules
 * Displays only the number inside the bar without repeating labels or extra text
 */
function renderFunnel2(roleId = 'REQ-001') {
  const data = getHiringData();
  const container = document.getElementById('funnel2VisualContainer');
  if (!container) return;

  const req = (data.requisitions || []).find(r => r.id === roleId) || data.requisitions[0];
  const fData = (req && req.funnel2) ? req.funnel2 : { submissions: 0, l1Pending: 0, l2Pending: 0, l3Pending: 0 };

  const stages = [
    { key: 'submissions', name: 'No of Submissions', count: fData.submissions, icon: 'fa-inbox', barClass: 'f2-stage-0' },
    { key: 'l1Pending', name: 'L1 Pending Schedule', count: fData.l1Pending, icon: 'fa-calendar-alt', barClass: 'f2-stage-1' },
    { key: 'l2Pending', name: 'L2 Pending Schedules', count: fData.l2Pending, icon: 'fa-clock', barClass: 'f2-stage-2' },
    { key: 'l3Pending', name: 'L3 Pending Schedules', count: fData.l3Pending, icon: 'fa-user-clock', barClass: 'f2-stage-3' }
  ];

  const maxVal = Math.max(1, stages[0].count);

  container.innerHTML = stages.map((st, idx) => {
    const ratio = maxVal > 0 ? (st.count / maxVal) : 0;
    const widthPct = st.count === 0 ? 20 : Math.max(26, Math.round(26 + ratio * 74));

    let connectorHTML = '';
    if (idx > 0) {
      connectorHTML = `
        <div class="funnel-connector-row">
          <i class="fas fa-chevron-down funnel-connector-arrow"></i>
        </div>
      `;
    }

    return `
      ${connectorHTML}
      <div class="funnel-tier" title="${escapeHTML(st.name)}: ${st.count}">
        <div class="funnel-tier-head">
          <span class="funnel-tier-name"><i class="fas ${st.icon} text-muted"></i> ${escapeHTML(st.name)}</span>
        </div>
        <div class="funnel-tier-track">
          <div class="funnel-tier-bar ${st.barClass} ${st.count === 0 ? 'zero-tier' : ''}" style="width: ${widthPct}%;">
            <span class="funnel-bar-number">${st.count}</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Update Footer Stats
  const backlogEl = document.getElementById('f2PendingTotal');
  const velEl = document.getElementById('f2ScheduledRate');
  if (backlogEl) {
    const totalPending = fData.l1Pending + fData.l2Pending + fData.l3Pending;
    backlogEl.textContent = `${totalPending} Queued`;
  }
  if (velEl) {
    const scheduledL1 = req.l1 ? req.l1.scheduled : (fData.submissions - fData.l1Pending);
    const rate = fData.submissions > 0 ? ((scheduledL1 / fData.submissions) * 100).toFixed(1) : '0.0';
    velEl.textContent = `${rate}% (${scheduledL1} of ${fData.submissions} scheduled for L1)`;
  }

  // Render Chart.js version if in chart view
  if (state.funnel2View === 'chart') {
    renderFunnel2Chart(stages);
  }
}

function renderFunnel2Chart(stages) {
  const canvas = document.getElementById('chartCanvasFunnel2');
  if (!canvas) return;

  if (state.charts.funnel2) {
    state.charts.funnel2.destroy();
  }

  const ctx = canvas.getContext('2d');
  const colors = ['#4338ca', '#d97706', '#7c3aed', '#0284c7'];

  state.charts.funnel2 = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: stages.map(s => s.name),
      datasets: [{
        label: 'Candidate Count',
        data: stages.map(s => s.count),
        backgroundColor: colors,
        borderRadius: 5,
        barPercentage: 0.72
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.raw}`
          }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { stepSize: 2, color: '#64748b' },
          grid: { color: '#f1f5f9' }
        },
        y: {
          ticks: { color: '#334155', font: { weight: 600 } },
          grid: { display: false }
        }
      }
    }
  });
}

function setFunnel1View(view) {
  state.funnel1View = view;
  const btnFunnel = document.getElementById('btnF1ViewFunnel');
  const btnChart = document.getElementById('btnF1ViewChart');
  const visualWrap = document.getElementById('funnel1VisualContainer');
  const chartWrap = document.getElementById('funnel1ChartContainer');

  if (btnFunnel) btnFunnel.classList.toggle('active', view === 'funnel');
  if (btnChart) btnChart.classList.toggle('active', view === 'chart');
  if (visualWrap) visualWrap.style.display = view === 'funnel' ? 'flex' : 'none';
  if (chartWrap) chartWrap.style.display = view === 'chart' ? 'block' : 'none';

  if (view === 'chart') {
    renderFunnel1(state.selectedHiringRole || 'REQ-001');
  }
}

function setFunnel2View(view) {
  state.funnel2View = view;
  const btnFunnel = document.getElementById('btnF2ViewFunnel');
  const btnChart = document.getElementById('btnF2ViewChart');
  const visualWrap = document.getElementById('funnel2VisualContainer');
  const chartWrap = document.getElementById('funnel2ChartContainer');

  if (btnFunnel) btnFunnel.classList.toggle('active', view === 'funnel');
  if (btnChart) btnChart.classList.toggle('active', view === 'chart');
  if (visualWrap) visualWrap.style.display = view === 'funnel' ? 'flex' : 'none';
  if (chartWrap) chartWrap.style.display = view === 'chart' ? 'block' : 'none';

  if (view === 'chart') {
    renderFunnel2(state.selectedHiringRole || 'REQ-001');
  }
}

function setHiringRoleFilter(roleId) {
  state.selectedHiringRole = roleId;
  document.querySelectorAll('#hiringRolePills .hiring-pill-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-role') === roleId);
  });

  renderHiringKPIs(roleId);
  renderFunnel1(roleId);
  renderFunnel2(roleId);
  renderCandidateCards(roleId);
}

function filterCandidateStream(query = '') {
  renderCandidateCards(state.selectedHiringRole || 'REQ-001', query);
}

function renderCandidateCards(roleId = 'REQ-001', query = '') {
  const container = document.getElementById('candidateCardsGrid');
  const countBadge = document.getElementById('candidateCountBadge');
  if (!container) return;

  const data = getHiringData();
  let candidates = [];

  data.requisitions.forEach(req => {
    if (roleId && roleId !== 'All' && req.id !== roleId) return;
    if (Array.isArray(req.candidates)) {
      candidates.push(...req.candidates.map(c => ({ ...c, roleTitle: req.title })));
    }
  });

  const cleanQuery = (query || '').toLowerCase().trim();
  if (cleanQuery) {
    candidates = candidates.filter(c => {
      const target = `${c.name} ${c.roleTitle} ${c.stage} ${c.status}`.toLowerCase();
      return matchMultiQuery(target, cleanQuery);
    });
  }

  if (countBadge) {
    countBadge.textContent = `${candidates.length} Candidate${candidates.length === 1 ? '' : 's'}`;
  }

  if (candidates.length === 0) {
    container.innerHTML = `<div class="text-muted" style="grid-column: 1 / -1; padding: 20px; text-align: center;">No candidate records found for this requisition.</div>`;
    return;
  }

  // Sort strictly into 2-row bucket layout:
  // Row 1 Col 1: ONLY Joined / Yet to Join
  // Row 1 Col 2: ONLY Offered / Yet to Offer
  // Row 2 Cols 1-3: ONLY Scheduled L1 / L2 / L3 interviews (nothing else)
  const joinedList = [];
  const offeredList = [];
  const l1List = [];
  const l2List = [];
  const l3List = [];

  candidates.forEach(c => {
    const st = (c.stage || '').toLowerCase().trim();
    if (st.includes('joined') || st.includes('yet to join')) {
      joinedList.push(c);
    } else if (
      st === 'offered' ||
      st.includes('yet to offer') ||
      st.includes('offer pending')
    ) {
      offeredList.push(c);
    } else if (st.includes('sched') && !st.includes('yet') && !st.includes('pending')) {
      if (st.includes('l3')) l3List.push(c);
      else if (st.includes('l2')) l2List.push(c);
      else if (st.includes('l1')) l1List.push(c);
    }
  });

  const displayedCount = joinedList.length + offeredList.length + l1List.length + l2List.length + l3List.length;
  if (countBadge) {
    countBadge.textContent = `${displayedCount} Candidate${displayedCount === 1 ? '' : 's'}`;
  }

  // Sort within each bucket cleanly
  const joinedPriority = c => ((c.stage || '').toLowerCase().includes('yet to join') ? 2 : 1);
  const offeredPriority = c => ((c.stage || '').toLowerCase() === 'offered' ? 1 : 2);

  joinedList.sort((a, b) => joinedPriority(a) - joinedPriority(b) || (a.name || '').localeCompare(b.name || ''));
  offeredList.sort((a, b) => offeredPriority(a) - offeredPriority(b) || (a.name || '').localeCompare(b.name || ''));
  l1List.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  l2List.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  l3List.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const calcSubCols = (len, otherMax) => {
    if (len >= 6 && otherMax <= 3) return 3;
    if (len >= 7) return 3;
    if (len >= 2) return 2;
    return 1;
  };

  const joinedCols = calcSubCols(joinedList.length, offeredList.length);
  const offeredCols = calcSubCols(offeredList.length, joinedList.length);

  const l1MaxOther = Math.max(l2List.length, l3List.length);
  const l2MaxOther = Math.max(l1List.length, l3List.length);
  const l3MaxOther = Math.max(l1List.length, l2List.length);

  const l1Cols = calcSubCols(l1List.length, l1MaxOther);
  const l2Cols = calcSubCols(l2List.length, l2MaxOther);
  const l3Cols = calcSubCols(l3List.length, l3MaxOther);

  const renderBucketCol = (title, iconClass, colorStyle, list, cardClass, emptyText, subCols) => `
    <div class="candidate-bucket-col">
      <div class="candidate-group-header">
        <span class="candidate-group-title" style="color: ${colorStyle};">
          <i class="${iconClass}"></i> ${title} (${list.length})
        </span>
      </div>
      <div class="candidate-bucket-list ${list.length > 0 ? `subcols-${subCols}` : 'subcols-1'}">
        ${list.length > 0
          ? list.map(c => renderCandidateCardItem(c, cardClass)).join('')
          : `<div class="candidate-bucket-empty">${emptyText}</div>`}
      </div>
    </div>
  `;

  container.innerHTML = `
    <div class="candidate-columns-row cols-2" style="grid-template-columns: ${joinedCols}fr ${offeredCols}fr;">
      ${renderBucketCol('Onboarded &amp; Joined', 'fas fa-check-circle', 'var(--success)', joinedList, 'card-joined', 'No onboarded joinings yet', joinedCols)}
      ${renderBucketCol('Offered / Yet to Offer', 'fas fa-envelope-open-text', '#b45309', offeredList, 'card-offered', 'No offer or pipeline updates', offeredCols)}
    </div>
    <div class="candidate-columns-row cols-3" style="grid-template-columns: ${l1Cols}fr ${l2Cols}fr ${l3Cols}fr;">
      ${renderBucketCol('L1 Schedule', 'fas fa-calendar-day', '#2563eb', l1List, 'card-l1', 'No L1 interviews scheduled', l1Cols)}
      ${renderBucketCol('L2 Schedule', 'fas fa-calendar-check', '#0284c7', l2List, 'card-l2', 'No L2 interviews scheduled', l2Cols)}
      ${renderBucketCol('L3 Schedule', 'fas fa-award', '#7c3aed', l3List, 'card-l3', 'No L3 interviews scheduled', l3Cols)}
    </div>
  `;
}

function renderCandidateCardItem(c, typeClass) {
  return `
    <div class="candidate-card ${typeClass}">
      <div class="candidate-card-top">
        <span class="candidate-card-name"><i class="fas fa-user-circle text-primary"></i> ${escapeHTML(c.name)}</span>
        <span class="badge ${c.badge || 'badge-delivery'}">${escapeHTML(c.stage)}</span>
      </div>
      <p class="candidate-card-status">${escapeHTML(c.status)}</p>
    </div>
  `;
}

/* ==========================================================================
   AUTHENTICATION & SESSION CONTROLLER
   ========================================================================== */

const FALLBACK_PERSONAS = [
  { id: 'USR-001', name: 'Rajesh Vedula', email: 'rajesh.vedula@blue5green.com', role: 'Delivery', title: 'VP, Engineering Services', avatar: 'RV' },
  { id: 'USR-002', name: 'Ruby Diana', email: 'ruby.diana@blue5green.com', role: 'HR', title: 'Senior Manager - HR Business Partner', avatar: 'RD' },
  { id: 'USR-003', name: 'Kavitha Rangan', email: 'kavitha.rangan@blue5green.com', role: 'Operations', title: 'Operations & Resource Controller', avatar: 'KR' },
  { id: 'USR-004', name: 'IT Support Lead', email: 'it.helpdesk@blue5green.com', role: 'IT Help Desk', title: 'Lead Systems & Access Admin', avatar: 'IT' },
  { id: 'USR-005', name: 'Vidhyaa Padmanathan', email: 'vidhyaa.padmanathan@blue5green.com', role: 'Finance', title: 'Manager - Finance & Accounts', avatar: 'VP' },
  { id: 'USR-006', name: 'Executive Admin', email: 'admin@blue5green.com', role: 'Admin', title: 'Enterprise Administrator', avatar: 'EA' }
];

async function initAuthCheck() {
  const storedUserJson = localStorage.getItem('b5g_auth_user') || sessionStorage.getItem('b5g_auth_user');
  const storedToken = localStorage.getItem('b5g_auth_token') || sessionStorage.getItem('b5g_auth_token');

  if (storedUserJson && storedToken) {
    try {
      const user = JSON.parse(storedUserJson);
      state.authUser = user;
      state.currentUser = user.name || 'Rajesh Vedula';
      state.currentRole = user.role || 'Delivery';
      document.body.classList.remove('not-authenticated');
      updateSidebarUserProfile(user);
      updateRoleUI(state.currentRole);
      return true;
    } catch (e) {
      // Invalid session, proceed to login
    }
  }

  // Not authenticated: show login screen
  document.body.classList.add('not-authenticated');
  await renderLoginPersonas();
  return false;
}

async function renderLoginPersonas() {
  const grid = document.getElementById('loginPersonasGrid');
  if (!grid) return;

  let personas = FALLBACK_PERSONAS;
  try {
    const res = await fetch('/api/auth/personas');
    if (res.ok) {
      personas = await res.json();
    }
  } catch (e) {
    // Fall back to preset
  }

  const roleAvatarMap = {
    'Delivery': 'avatar-delivery',
    'HR': 'avatar-hr',
    'Operations': 'avatar-operations',
    'IT Help Desk': 'avatar-it',
    'Finance': 'avatar-finance',
    'Admin': 'avatar-admin'
  };

  grid.innerHTML = personas.map(p => `
    <div class="persona-tile" data-persona-id="${escapeHTML(p.id)}" onclick="selectPersonaForLogin('${escapeHTML(p.id)}', '${escapeHTML(p.email)}')" title="Click to select ${escapeHTML(p.name)} (${escapeHTML(p.role)} Lead)">
      <div class="persona-tile-avatar ${roleAvatarMap[p.role] || 'avatar-delivery'}">
        ${escapeHTML(p.avatar || p.name.slice(0, 2).toUpperCase())}
      </div>
      <div class="persona-tile-meta">
        <span class="persona-tile-role">${escapeHTML(p.role)} Lead</span>
        <span class="persona-tile-name">${escapeHTML(p.name)}</span>
      </div>
    </div>
  `).join('');
}

function selectPersonaForLogin(personaId, email) {
  const emailInput = document.getElementById('loginEmail');
  if (emailInput) {
    emailInput.value = email;
  }
  const pwdInput = document.getElementById('loginPassword');
  if (pwdInput) {
    pwdInput.value = '';
    pwdInput.placeholder = 'Enter password to continue';
    pwdInput.focus();
  }
  const errorAlert = document.getElementById('loginErrorAlert');
  if (errorAlert) errorAlert.style.display = 'none';

  // Highlight selected persona tile
  const allTiles = document.querySelectorAll('.persona-tile');
  allTiles.forEach(tile => {
    if (tile.getAttribute('data-persona-id') === personaId) {
      tile.classList.add('selected');
    } else {
      tile.classList.remove('selected');
    }
  });
}

async function handleLoginSubmit(event) {
  event.preventDefault();

  const email = (document.getElementById('loginEmail')?.value || '').trim();
  const password = (document.getElementById('loginPassword')?.value || '').trim();
  const rememberMe = !!document.getElementById('loginRememberMe')?.checked;

  const btnSubmit = document.getElementById('btnLoginSubmit');
  const errorAlert = document.getElementById('loginErrorAlert');
  const errorMsg = document.getElementById('loginErrorMsg');

  if (errorAlert) errorAlert.style.display = 'none';

  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Validating Credentials...`;
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Authentication failed. Please verify your credentials.');
    }

    await performLoginSuccess(data.user, data.token, rememberMe);
  } catch (err) {
    console.error('Login error:', err);
    if (errorAlert && errorMsg) {
      errorMsg.textContent = err.message || 'Invalid email or password.';
      errorAlert.style.display = 'flex';
    }
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = `<i class="fas fa-arrow-right-to-bracket"></i> <span>Sign In</span>`;
    }
  }
}

async function loginWithPersona(personaId) {
  const btnSubmit = document.getElementById('btnLoginSubmit');
  const errorAlert = document.getElementById('loginErrorAlert');
  if (errorAlert) errorAlert.style.display = 'none';

  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Authenticating Persona...`;
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaId })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to authenticate persona');

    const rememberMe = !!document.getElementById('loginRememberMe')?.checked;
    await performLoginSuccess(data.user, data.token, rememberMe);
  } catch (err) {
    console.error('Persona login error:', err);
    if (errorAlert) {
      const msgEl = document.getElementById('loginErrorMsg');
      if (msgEl) msgEl.textContent = err.message;
      errorAlert.style.display = 'flex';
    }
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = `<i class="fas fa-arrow-right-to-bracket"></i> <span>Sign In</span>`;
    }
  }
}

async function performLoginSuccess(user, token, rememberMe) {
  state.authUser = user;
  state.currentUser = user.name;
  state.currentRole = user.role;

  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem('b5g_auth_user', JSON.stringify(user));
  storage.setItem('b5g_auth_token', token);
  localStorage.setItem('b5g_user_role', user.role);

  // Hide login screen and reveal app
  document.body.classList.remove('not-authenticated');
  updateSidebarUserProfile(user);
  initRoleSwitcher();

  // Load app data
  await loadInitialData();
  await loadDashboardNotes();
  await updateAuditBadgeCount();

  showToast(`Welcome back, ${user.name}! Authenticated as ${user.role}.`, 'success');
}

function updateSidebarUserProfile(user) {
  if (!user) return;
  const avatarEl = document.getElementById('sidebarUserAvatar');
  const nameEl = document.getElementById('sidebarUserName');
  const titleEl = document.getElementById('sidebarUserTitle');

  if (avatarEl) avatarEl.textContent = user.avatar || user.name.slice(0, 2).toUpperCase();
  if (nameEl) nameEl.textContent = user.name;
  if (titleEl) titleEl.textContent = user.title || `${user.role} Lead`;
}

function togglePasswordVisibility() {
  const pwdInput = document.getElementById('loginPassword');
  const icon = document.getElementById('togglePwdIcon');
  if (!pwdInput || !icon) return;

  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    icon.className = 'fas fa-eye-slash';
  } else {
    pwdInput.type = 'password';
    icon.className = 'fas fa-eye';
  }
}

async function handleLogout() {
  const userName = state.currentUser || 'User';
  const userRole = state.currentRole || 'Delivery';

  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-name': userName,
        'x-user-role': userRole
      },
      body: JSON.stringify({ name: userName, role: userRole })
    });
  } catch (e) {
    // Ignore network error on logout
  }

  // Clear session
  localStorage.removeItem('b5g_auth_user');
  localStorage.removeItem('b5g_auth_token');
  sessionStorage.removeItem('b5g_auth_user');
  sessionStorage.removeItem('b5g_auth_token');

  state.authUser = null;

  // Show login screen
  document.body.classList.add('not-authenticated');
  const emailInput = document.getElementById('loginEmail');
  if (emailInput) {
    emailInput.value = '';
    emailInput.focus();
  }
  const errorAlert = document.getElementById('loginErrorAlert');
  if (errorAlert) errorAlert.style.display = 'none';

  renderLoginPersonas();
  showToast('You have been logged out of the portal.', 'info');
}

/* ==========================================================================
   ROLE-BASED ACCESS CONTROL (RBAC) & PERSONA MANAGEMENT
   ========================================================================== */

function initRoleSwitcher() {
  const roleSelect = document.getElementById('userRoleSelect');
  if (roleSelect) {
    roleSelect.value = state.currentRole;
  }
  updateRoleUI(state.currentRole);
}

function switchUserRole(newRole) {
  state.currentRole = newRole;
  localStorage.setItem('b5g_user_role', newRole);
  updateRoleUI(newRole);

  const authorRoleBadge = document.getElementById('notesLastAuthor');
  if (authorRoleBadge) {
    authorRoleBadge.textContent = `Author: ${state.currentUser} (${newRole})`;
  }

  const roleDescMap = {
    'Delivery': 'Project assignments, manager reviews, and dashboard executive notes enabled.',
    'HR': 'Full management over employee profiles, onboarding, and Hiring Pipeline grid.',
    'Operations': '16-month timeline utilization codes, locations, and workplace management.',
    'IT Help Desk': 'PLC tool access, credentials, and email management enabled.',
    'Finance': 'Billing status, SOW/contract types, and budget forecasting management.',
    'Admin': 'Full Superuser access to all data records, security policies, and audit logs.'
  };

  showToast(`Team Access: Switched to ${newRole} Persona. ${roleDescMap[newRole] || ''}`, 'info');
}

function updateRoleUI(role) {
  const roleSelect = document.getElementById('userRoleSelect');
  if (roleSelect) roleSelect.value = role;

  const sidebarRoleTag = document.getElementById('sidebarRoleTag');
  if (sidebarRoleTag) {
    sidebarRoleTag.textContent = `${role || 'Delivery'} Team`;
  }

  const userPillText = document.getElementById('topbarActiveUserText');
  if (userPillText) {
    const uName = state.currentUser || 'Portal User';
    userPillText.textContent = `${uName} (${role || 'Delivery'})`;
  }

  const badge = document.getElementById('topbarRoleBadge');
  if (badge) {
    badge.textContent = role;
    badge.className = 'badge badge-role';
    const roleSlugMap = {
      'Delivery': 'badge-role-delivery',
      'HR': 'badge-role-hr',
      'Operations': 'badge-role-operations',
      'IT Help Desk': 'badge-role-it',
      'Finance': 'badge-role-finance',
      'Admin': 'badge-role-admin'
    };
    badge.classList.add(roleSlugMap[role] || 'badge-role-delivery');
  }

  // Restrict Audit Trail button to Super Admin only
  const btnAudit = document.getElementById('btnOpenAuditTrail');
  if (btnAudit) {
    btnAudit.style.display = (role === 'Admin') ? 'inline-flex' : 'none';
  }

  // Check top Add Employee button visibility / hint
  const btnAddTop = document.getElementById('btnAddEmployeeTop');
  if (btnAddTop) {
    if (role === 'IT Help Desk' || role === 'Finance') {
      btnAddTop.title = `Add Employee is managed by HR / Admin (Current: ${role})`;
    } else {
      btnAddTop.title = 'Add New Engineering Employee';
    }
  }
}

function applyRolePermissionsToForm() {
  const { raw: role, canHR, canDelivery, canOps, canFinance, canIT } = getNormalizedRoleFlags();

  // Section 1: Identity & HR
  const hrFields = ['empFirstName', 'empLastName', 'empTrailheadEmail', 'empEmail', 'empGender', 'empDepartment', 'empDesignation', 'empPractice', 'empTeam', 'empReportingTo', 'empDOJ', 'empDOR', 'empFirstJobDOJ', 'empDOJOld', 'empB5GExp', 'empTotalExp', 'empSource', 'empL1', 'empL2', 'empL3'];
  hrFields.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !canHR;
  });

  // Section 2: Delivery & Project Mapping
  const deliveryFields = ['empAccount', 'empProjectAssignment', 'empNotes', 'empMappingComments'];
  deliveryFields.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !canDelivery;
  });

  // Section 3: Operations & Workplace
  const opsFields = ['empWorkplace', 'empLocation', 'empType'];
  opsFields.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !canOps;
  });

  // Section 4: SOW Assignment, Billing & Dates (Delivery / Operations / Finance / Admin)
  const sowBillingFields = ['empBillingStatus', 'empContractType', 'empStartDate', 'empEndDate', 'empCalEndDate', 'empBudgetHours'];
  const canSowBilling = canDelivery || canFinance;
  sowBillingFields.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !canSowBilling;
  });

  // Section 5: IT Help Desk & Credentials
  const itFields = ['empPLCAccess', 'empCycle2324', 'empCycle2425'];
  itFields.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !canIT;
  });

  applyRolePermissionsToAllocationRows();
}

/* ==========================================================================
   EXECUTIVE & OPERATIONS NOTES CONTROLLER (SIDEBAR WIDGET & FULL DRAWER)
   ========================================================================== */

function openNotesDrawer() {
  const modal = document.getElementById('notesDrawerModal');
  if (!modal) return;
  modal.classList.add('active', 'open');

  // Sync content into modal editor from sidebar if needed
  const sidebarEd = document.getElementById('sidebarNotesEditor');
  const drawerEd = document.getElementById('dashboardNotesEditor');
  if (sidebarEd && drawerEd && sidebarEd.innerHTML) {
    drawerEd.innerHTML = sidebarEd.innerHTML;
  }
  const sidebarSync = document.getElementById('sidebarNotesSync');
  setModalDirty('notesDrawerModal', !!(sidebarSync && sidebarSync.classList.contains('dirty')));
  if (drawerEd) {
    drawerEd.focus();
  }
}

function closeNotesDrawer(force = false) {
  if (!force && !canCloseModalSafely('notesDrawerModal')) return;
  setModalDirty('notesDrawerModal', false);
  const modal = document.getElementById('notesDrawerModal');
  if (modal) modal.classList.remove('active', 'open');

  // Sync content back to sidebar
  const sidebarEd = document.getElementById('sidebarNotesEditor');
  const drawerEd = document.getElementById('dashboardNotesEditor');
  if (sidebarEd && drawerEd && drawerEd.innerHTML) {
    sidebarEd.innerHTML = drawerEd.innerHTML;
  }
}

async function loadDashboardNotes() {
  const drawerEd = document.getElementById('dashboardNotesEditor');
  const sidebarEd = document.getElementById('sidebarNotesEditor');
  const lastAuthorEl = document.getElementById('notesLastAuthor');

  try {
    const res = await fetch('/api/notes');
    if (!res.ok) throw new Error('Failed to load notes');
    const data = await res.json();
    state.dashboardNotes = data;

    if (data.contentHtml) {
      if (drawerEd) drawerEd.innerHTML = data.contentHtml;
      if (sidebarEd) sidebarEd.innerHTML = data.contentHtml;
    }

    if (lastAuthorEl && data.lastAuthor) {
      const timeStr = data.lastUpdated ? new Date(data.lastUpdated).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      lastAuthorEl.textContent = `Last modified by ${data.lastAuthor} (${data.lastRole || 'Delivery'})${timeStr ? ' • ' + timeStr : ''}`;
    }

    setNotesSyncStatus(true);

    // Two-way sync listeners
    if (drawerEd) {
      drawerEd.addEventListener('input', () => {
        if (sidebarEd && sidebarEd !== document.activeElement) {
          sidebarEd.innerHTML = drawerEd.innerHTML;
        }
        setNotesSyncStatus(false);
      });
    }

    if (sidebarEd) {
      sidebarEd.addEventListener('focus', () => {
        try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (e) {}
      });
      sidebarEd.addEventListener('input', () => {
        if (drawerEd && drawerEd !== document.activeElement) {
          drawerEd.innerHTML = sidebarEd.innerHTML;
        }
        setNotesSyncStatus(false);
      });
    }

  } catch (err) {
    console.error('Failed to load notes:', err);
  }
}

function setNotesSyncStatus(isSynced, isSaving = false) {
  const statusBadge = document.getElementById('notesSaveStatus');
  const sidebarSync = document.getElementById('sidebarNotesSync');

  if (isSaving) {
    if (statusBadge) {
      statusBadge.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Saving...`;
      statusBadge.className = 'notes-status-badge saving';
    }
    if (sidebarSync) {
      sidebarSync.innerHTML = `<i class="fas fa-spinner fa-spin"></i>`;
      sidebarSync.className = 'sidebar-notes-sync-badge saving';
    }
  } else if (isSynced) {
    setModalDirty('notesDrawerModal', false);
    if (statusBadge) {
      statusBadge.innerHTML = `<i class="fas fa-check-circle"></i> Synced`;
      statusBadge.className = 'notes-status-badge';
    }
    if (sidebarSync) {
      sidebarSync.innerHTML = `<i class="fas fa-check-circle"></i> Synced`;
      sidebarSync.className = 'sidebar-notes-sync-badge';
    }
  } else {
    if (document.getElementById('notesDrawerModal')?.classList.contains('active')) {
      setModalDirty('notesDrawerModal', true);
    }
    if (statusBadge) {
      statusBadge.innerHTML = `<i class="fas fa-pen"></i> Unsaved changes`;
      statusBadge.className = 'notes-status-badge dirty';
    }
    if (sidebarSync) {
      sidebarSync.innerHTML = `<i class="fas fa-pen"></i> Unsaved`;
      sidebarSync.className = 'sidebar-notes-sync-badge dirty';
    }
  }
}

function execNoteCmd(cmd, val = null) {
  const editor = document.getElementById('dashboardNotesEditor');
  if (!editor) return;
  editor.focus();
  document.execCommand(cmd, false, val);
  setNotesSyncStatus(false);

  const sidebarEd = document.getElementById('sidebarNotesEditor');
  if (sidebarEd) sidebarEd.innerHTML = editor.innerHTML;
}

function buildNotePillHtml(type) {
  const pillMap = {
    action: { cls: 'pill-action', icon: 'fa-tasks', label: 'ACTION ITEM', title: 'Action Item' },
    decision: { cls: 'pill-decision', icon: 'fa-check-double', label: 'DECISION', title: 'Decision' },
    priority: { cls: 'pill-priority', icon: 'fa-exclamation-triangle', label: 'HIGH PRIORITY', title: 'High Priority' }
  };
  const cfg = pillMap[type];
  if (!cfg) return '';
  return `&nbsp;<span class="note-pill ${cfg.cls}" contenteditable="false" title="${cfg.title}"><i class="fas ${cfg.icon}"></i> ${cfg.label}</span>&nbsp;`;
}

function insertNotePill(type) {
  const editor = document.getElementById('dashboardNotesEditor');
  if (!editor) return;
  editor.focus();

  const html = buildNotePillHtml(type);
  if (!html) return;

  insertHtmlAtCursor(html);
  setNotesSyncStatus(false);

  const sidebarEd = document.getElementById('sidebarNotesEditor');
  if (sidebarEd) sidebarEd.innerHTML = editor.innerHTML;
}

function insertSidebarNotePill(type) {
  const editor = document.getElementById('sidebarNotesEditor');
  if (!editor) return;
  editor.focus();

  const html = buildNotePillHtml(type);
  if (!html) return;

  insertHtmlAtTarget(editor, html);
  setNotesSyncStatus(false);

  const drawerEd = document.getElementById('dashboardNotesEditor');
  if (drawerEd) drawerEd.innerHTML = editor.innerHTML;
}

function insertNoteTimestamp() {
  const editor = document.getElementById('dashboardNotesEditor');
  if (!editor) return;
  editor.focus();

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const html = `&nbsp;<span class="note-timestamp"><i class="far fa-clock"></i> ${dateStr} ${timeStr}</span>&nbsp;`;

  insertHtmlAtCursor(html);
  setNotesSyncStatus(false);

  const sidebarEd = document.getElementById('sidebarNotesEditor');
  if (sidebarEd) sidebarEd.innerHTML = editor.innerHTML;
}

function insertHtmlAtCursor(html) {
  const sel = window.getSelection();
  if (sel && sel.getRangeAt && sel.rangeCount) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const el = document.createElement('div');
    el.innerHTML = html;
    const frag = document.createDocumentFragment();
    let node, lastNode;
    while ((node = el.firstChild)) {
      lastNode = frag.appendChild(node);
    }
    range.insertNode(frag);
    if (lastNode) {
      range.setStartAfter(lastNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  } else {
    const editor = document.getElementById('dashboardNotesEditor');
    if (editor) editor.innerHTML += html;
  }
}

function insertHtmlAtTarget(targetEl, html) {
  const sel = window.getSelection();
  if (sel && sel.getRangeAt && sel.rangeCount && targetEl.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const el = document.createElement('div');
    el.innerHTML = html;
    const frag = document.createDocumentFragment();
    let node, lastNode;
    while ((node = el.firstChild)) {
      lastNode = frag.appendChild(node);
    }
    range.insertNode(frag);
    if (lastNode) {
      range.setStartAfter(lastNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  } else {
    targetEl.innerHTML += html;
  }
}

async function saveActiveNotes() {
  const drawerEd = document.getElementById('dashboardNotesEditor');
  const sidebarEd = document.getElementById('sidebarNotesEditor');
  const btnSave = document.getElementById('btnSaveDashboardNotes');

  const contentHtml = (drawerEd && drawerEd.innerHTML.trim()) ? drawerEd.innerHTML : (sidebarEd ? sidebarEd.innerHTML : '');

  setNotesSyncStatus(false, true);
  if (btnSave) btnSave.disabled = true;

  try {
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify({
        contentHtml,
        user: state.currentUser,
        role: state.currentRole
      })
    });

    if (!res.ok) throw new Error('Failed to save notes');
    const data = await res.json();
    state.dashboardNotes = data;

    setNotesSyncStatus(true);

    const lastAuthorEl = document.getElementById('notesLastAuthor');
    if (lastAuthorEl) {
      const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      lastAuthorEl.textContent = `Author: ${state.currentUser} (${state.currentRole}) • Saved today at ${timeStr}`;
    }

    await updateAuditBadgeCount();
    showToast('Executive notes saved and logged to audit trail.', 'success');
  } catch (err) {
    console.error('Error saving notes:', err);
    setNotesSyncStatus(false);
    showToast('Failed to save notes. Please retry.', 'error');
  } finally {
    if (btnSave) btnSave.disabled = false;
  }
}

function saveDashboardNotes() {
  return saveActiveNotes();
}

/* ==========================================================================
   HIRING PIPELINE EXCEL GRID MODAL & CANDIDATE LOG CONTROLLER
   ========================================================================== */

function openHiringTableModal() {
  const modal = document.getElementById('hiringTableModal');
  if (!modal) return;

  renderHiringExcelGrid();
  renderHiringCandidateGrid();
  setModalDirty('hiringTableModal', false);
  modal.classList.add('active');
}

function closeHiringTableModal(force = false) {
  if (!force && !canCloseModalSafely('hiringTableModal')) return;
  setModalDirty('hiringTableModal', false);
  const modal = document.getElementById('hiringTableModal');
  if (modal) modal.classList.remove('active', 'open');
}

function addHiringTableRowFromButton() {
  openHiringTableModal();
  addHiringTableRow();
}

function addHiringTableRow() {
  const tbody = document.getElementById('hiringRequisitionsTableBody');
  if (!tbody) return;
  const emptyRow = tbody.querySelector('td[colspan="19"]');
  if (emptyRow) tbody.innerHTML = '';

  const currentCount = tbody.querySelectorAll('tr.hiring-req-row').length;
  const newReq = {
    id: `REQ-${String(currentCount + 1).padStart(3, '0')}`,
    role: 'New Requisition Role',
    hiringManager: 'Rajesh Vedula',
    reqOpenDate: new Date().toISOString().split('T')[0],
    positions: 1,
    submissions: 0,
    l1: { scheduled: 0, selects: 0, yetToSchedule: 0, hold: 0 },
    l2: { scheduled: 0, selects: 0, hold: 0 },
    l3: { scheduled: 0, selects: 0, hold: 0 },
    outcomes: { offered: 0, dropouts: 0, joined: 0 }
  };

  const temp = document.createElement('tbody');
  temp.innerHTML = buildRequisitionRowHtml(newReq, currentCount);
  tbody.appendChild(temp.firstElementChild);
  setModalDirty('hiringTableModal', true);

  const input = tbody.querySelector(`tr[data-index="${currentCount}"] .req-role-input`);
  if (input) {
    input.focus();
    input.select();
  }
}

function deleteRequisitionRow(btn) {
  const row = btn.closest('tr');
  if (!row) return;
  row.remove();
  setModalDirty('hiringTableModal', true);
}

function renderHiringExcelGrid() {
  const tbody = document.getElementById('hiringRequisitionsTableBody');
  if (!tbody) return;

  const reqs = (state.hiring && state.hiring.requisitions) ? state.hiring.requisitions : [];

  if (reqs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="19" style="text-align:center; padding:16px; color:var(--neutral-500);">No requisitions configured. Click "+ Add Requisition Row" to add.</td></tr>`;
    return;
  }

  tbody.innerHTML = reqs.map((r, i) => buildRequisitionRowHtml(r, i)).join('');
}

function buildRequisitionRowHtml(r, idx) {
  const roleName = r.role || r.title || '';
  const openDate = r.reqOpenDate || r.openDate || '';
  const l1 = r.l1 || {};
  const l2 = r.l2 || {};
  const l3 = r.l3 || {};
  const outcomes = r.outcomes || {};
  const offered = outcomes.offered !== undefined ? outcomes.offered : (r.offered || 0);
  const dropouts = outcomes.dropouts !== undefined ? outcomes.dropouts : (r.dropouts || 0);
  const joined = outcomes.joined !== undefined ? outcomes.joined : (r.joined || 0);

  return `
    <tr class="hiring-req-row" data-index="${idx}" data-req-id="${escapeHTML(r.id || `REQ-${idx + 1}`)}">
      <td><input type="text" class="excel-input req-role-input" value="${escapeHTML(roleName)}" placeholder="Role name..." required></td>
      <td><input type="text" class="excel-input req-mgr-input" value="${escapeHTML(r.hiringManager || 'Rajesh Vedula')}" placeholder="Manager..."></td>
      <td><input type="text" class="excel-input req-date-input" value="${escapeHTML(openDate)}" placeholder="YYYY-MM-DD"></td>
      <td><input type="number" class="excel-input excel-num req-pos-input" value="${r.positions || 1}" min="1"></td>
      <td><input type="number" class="excel-input excel-num req-sub-input" value="${r.submissions || 0}" min="0"></td>

      <!-- L1 -->
      <td><input type="number" class="excel-input excel-num req-l1-sched" value="${l1.scheduled || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l1-sel" value="${l1.selects || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l1-yet" value="${l1.yetToSchedule || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l1-hold" value="${l1.hold || 0}" min="0"></td>

      <!-- L2 -->
      <td><input type="number" class="excel-input excel-num req-l2-sched" value="${l2.scheduled || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l2-sel" value="${l2.selects || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l2-hold" value="${l2.hold || 0}" min="0"></td>

      <!-- L3 -->
      <td><input type="number" class="excel-input excel-num req-l3-sched" value="${l3.scheduled || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l3-sel" value="${l3.selects || 0}" min="0"></td>
      <td><input type="number" class="excel-input excel-num req-l3-hold" value="${l3.hold || 0}" min="0"></td>

      <!-- Outcomes -->
      <td><input type="number" class="excel-input excel-num req-offered" value="${offered}" min="0" style="color:#b45309; font-weight:700;"></td>
      <td><input type="number" class="excel-input excel-num req-dropouts" value="${dropouts}" min="0" style="color:#dc2626;"></td>
      <td><input type="number" class="excel-input excel-num req-joined" value="${joined}" min="0" style="color:#15803d; font-weight:700;"></td>

      <td style="text-align: center;">
        <button type="button" class="btn-row-del" onclick="deleteRequisitionRow(this)" title="Delete requisition">
          <i class="fas fa-trash-alt"></i>
        </button>
      </td>
    </tr>
  `;
}

function getAllCandidates() {
  const data = getHiringData();
  const list = [];
  (data.requisitions || []).forEach(r => {
    const role = r.title || r.role || 'Sr Salesforce Engineer';
    if (Array.isArray(r.candidates)) {
      r.candidates.forEach(c => {
        list.push({
          ...c,
          role: c.role || role,
          comments: c.comments || c.status || ''
        });
      });
    }
  });
  if (list.length > 0) return list;
  return Array.isArray(data.candidates) ? data.candidates : [];
}

function renderHiringCandidateGrid() {
  const tbody = document.getElementById('hiringCandidatesTableBody');
  if (!tbody) return;

  const candidates = getAllCandidates();
  if (candidates.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:14px; color:var(--neutral-500);">No candidate records logged. Click "+ Add Candidate Record" to add.</td></tr>`;
    return;
  }

  tbody.innerHTML = candidates.map((c, i) => buildCandidateRowHtml(c, i)).join('');
}

function buildCandidateRowHtml(c, idx) {
  const baseStatusOptions = [
    'Joined',
    'Joined (C2H)',
    'Yet to Join',
    'Offered',
    'Yet to Offer',
    'Final Select (Offer Pending)',
    'Final Select (Withdrawn)',
    'L1 Scheduled',
    'L1 Yet to Schedule',
    'L1 Conducted / Awaiting Feedback',
    'L2 Scheduled',
    'L2 F2F Scheduled',
    'L2 Pending Schedule',
    'L2 Yet to be Scheduled',
    'L3 Scheduled',
    'L3 Yet to be Scheduled',
    'Interview On Hold',
    'Candidate on Hold',
    'Candidate No show',
    'Drop out',
    'Offer Dropped Out',
    'Declined / Drop out',
    'Unresponsive / Drop out',
    'Screening In Progress'
  ];

  const currentStage = (c.stage || '').trim();
  const statusOptions = (currentStage && !baseStatusOptions.includes(currentStage))
    ? [currentStage, ...baseStatusOptions]
    : baseStatusOptions;

  const hData = getHiringData();
  const reqList = (hData.requisitions && hData.requisitions.length > 0)
    ? hData.requisitions.map(r => r.title || r.role).filter(Boolean)
    : ['Sr Salesforce Engineer', 'Sr Quality Engineer', 'Salesforce Technical Architect'];

  if (c.role && !reqList.includes(c.role)) {
    reqList.push(c.role);
  }

  return `
    <tr class="hiring-cand-row" data-index="${idx}">
      <td><input type="text" class="excel-input cand-name-input" value="${escapeHTML(c.name || '')}" placeholder="Candidate name..." required></td>
      <td>
        <select class="excel-select cand-req-select">
          ${reqList.map(r => `<option value="${escapeHTML(r)}" ${r === c.role ? 'selected' : ''}>${escapeHTML(r)}</option>`).join('')}
        </select>
      </td>
      <td>
        <select class="excel-select cand-stage-select">
          ${statusOptions.map(opt => `<option value="${escapeHTML(opt)}" ${currentStage === opt ? 'selected' : ''}>${escapeHTML(opt)}</option>`).join('')}
        </select>
      </td>
      <td><input type="text" class="excel-input cand-date-input" value="${escapeHTML(c.date || '')}" placeholder="YYYY-MM-DD or Text"></td>
      <td><input type="text" class="excel-input cand-comments-input" value="${escapeHTML(c.comments || c.status || '')}" placeholder="Interviewer remarks, evaluation notes..."></td>
      <td style="text-align: center;">
        <button type="button" class="btn-row-del" onclick="deleteCandidateRow(this)" title="Delete candidate">
          <i class="fas fa-trash-alt"></i>
        </button>
      </td>
    </tr>
  `;
}

function addCandidateRow() {
  const tbody = document.getElementById('hiringCandidatesTableBody');
  if (!tbody) return;

  const currentCount = tbody.querySelectorAll('tr.hiring-cand-row').length;
  const newCand = {
    name: 'New Candidate',
    role: (state.hiring && state.hiring.requisitions && state.hiring.requisitions[0]) ? state.hiring.requisitions[0].role : 'Sr Salesforce Engineer',
    stage: 'L1 Scheduled',
    date: new Date().toISOString().split('T')[0],
    comments: 'Scheduled for technical evaluation'
  };

  const temp = document.createElement('tbody');
  temp.innerHTML = buildCandidateRowHtml(newCand, currentCount);
  tbody.appendChild(temp.firstElementChild);
  setModalDirty('hiringTableModal', true);

  const input = tbody.querySelector(`tr[data-index="${currentCount}"] .cand-name-input`);
  if (input) {
    input.focus();
    input.select();
  }
}

function deleteCandidateRow(btn) {
  const row = btn.closest('tr');
  if (!row) return;
  row.remove();
  setModalDirty('hiringTableModal', true);
}

function openAddCandidatePrompt() {
  openHiringTableModal();
  addCandidateRow();
}

async function saveHiringTableChanges() {
  const btnSave = document.getElementById('btnSaveHiringTable');
  if (btnSave) {
    btnSave.disabled = true;
    btnSave.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Saving Pipeline...`;
  }

  try {
    const existingReqs = (state.hiring && Array.isArray(state.hiring.requisitions)) ? state.hiring.requisitions : [];
    const reqRows = document.querySelectorAll('#hiringRequisitionsTableBody tr.hiring-req-row');
    const candRows = document.querySelectorAll('#hiringCandidatesTableBody tr.hiring-cand-row');

    const candidates = [];
    candRows.forEach((row, i) => {
      const name = (row.querySelector('.cand-name-input')?.value || '').trim();
      if (!name) return;
      const role = row.querySelector('.cand-req-select')?.value || '';
      const stage = row.querySelector('.cand-stage-select')?.value || 'L1 Scheduled';
      const date = (row.querySelector('.cand-date-input')?.value || '').trim();
      const comments = (row.querySelector('.cand-comments-input')?.value || '').trim();
      const lowerStage = stage.toLowerCase();

      let badge = 'badge-delivery';
      let category = 'other';
      if (lowerStage.includes('joined') || lowerStage.includes('yet to join')) {
        badge = lowerStage.includes('yet to join') ? 'badge-info' : 'badge-active';
        category = 'joined';
      } else if (lowerStage === 'offered' || lowerStage.includes('yet to offer') || lowerStage.includes('offer pending')) {
        badge = 'badge-warning';
        category = 'offered';
      } else if (lowerStage.includes('drop') || lowerStage.includes('withdrawn') || lowerStage.includes('declined') || lowerStage.includes('no show')) {
        badge = 'badge-danger';
        category = 'other';
      } else if (lowerStage.includes('sched') && !lowerStage.includes('pending') && !lowerStage.includes('yet')) {
        badge = 'badge-info';
        category = 'scheduled';
      }

      candidates.push({
        id: `CAND-${i + 1}`,
        name,
        role,
        stage,
        date,
        comments,
        status: comments || `${stage}${date ? ' • ' + date : ''}`,
        badge,
        category
      });
    });

    const requisitions = [];
    let totalTarget = 0;
    let totalSubmissions = 0;
    let totalOffered = 0;
    let totalDropouts = 0;
    let totalJoined = 0;
    let totalL1Schedules = 0;
    let totalL1Selects = 0;
    let totalL1Pending = 0;
    let totalL2Schedules = 0;
    let totalL2Selects = 0;
    let totalL2Pending = 0;
    let totalL3Schedules = 0;
    let totalL3Selects = 0;
    let totalL3Hold = 0;
    let totalL3Pending = 0;

    reqRows.forEach((row, i) => {
      const getNum = selector => {
        const val = parseInt(row.querySelector(selector)?.value, 10);
        return isNaN(val) ? 0 : val;
      };
      const getStr = selector => (row.querySelector(selector)?.value || '').trim();

      const reqId = row.getAttribute('data-req-id') || `REQ-${String(i + 1).padStart(3, '0')}`;
      const prevReq = existingReqs.find(r => r.id === reqId) || {};
      const title = getStr('.req-role-input') || `Requisition ${i + 1}`;
      const openDate = getStr('.req-date-input');
      const positions = Math.max(1, getNum('.req-pos-input'));
      const submissions = getNum('.req-sub-input');
      const l1Sched = getNum('.req-l1-sched');
      const l1Sel = getNum('.req-l1-sel');
      const l1Yet = getNum('.req-l1-yet');
      const l1Hold = getNum('.req-l1-hold');
      const l2Sched = getNum('.req-l2-sched');
      const l2Sel = getNum('.req-l2-sel');
      const l2Hold = getNum('.req-l2-hold');
      const l3Sched = getNum('.req-l3-sched');
      const l3Sel = getNum('.req-l3-sel');
      const l3Hold = getNum('.req-l3-hold');
      const offered = getNum('.req-offered');
      const dropouts = getNum('.req-dropouts');
      const joined = getNum('.req-joined');
      const l2Pending = (prevReq.l2 && prevReq.l2.pendingSchedule) || 0;
      const l3Pending = (prevReq.l3 && prevReq.l3.pendingSchedule) || 0;

      totalTarget += positions;
      totalSubmissions += submissions;
      totalOffered += offered;
      totalDropouts += dropouts;
      totalJoined += joined;
      totalL1Schedules += l1Sched;
      totalL1Selects += l1Sel;
      totalL1Pending += l1Yet;
      totalL2Schedules += l2Sched;
      totalL2Selects += l2Sel;
      totalL2Pending += l2Pending;
      totalL3Schedules += l3Sched;
      totalL3Selects += l3Sel;
      totalL3Hold += l3Hold;
      totalL3Pending += l3Pending;

      const reqCands = candidates.filter(c => (c.role || '').trim().toLowerCase() === title.toLowerCase());

      const reqObj = {
        id: reqId,
        title,
        role: title,
        hiringManager: getStr('.req-mgr-input') || 'Rajesh Vedula',
        openDate,
        reqOpenDate: openDate,
        positions,
        submissions,
        l1: {
          scheduled: l1Sched,
          selects: l1Sel,
          yetToSchedule: l1Yet,
          hold: l1Hold
        },
        l2: {
          scheduled: l2Sched,
          selects: l2Sel,
          hold: l2Hold,
          pendingSchedule: l2Pending
        },
        l3: {
          scheduled: l3Sched,
          selects: l3Sel,
          hold: l3Hold,
          pendingSchedule: l3Pending
        },
        offered,
        dropouts,
        joined,
        outcomes: {
          offered,
          dropouts,
          joined
        },
        funnel1: {
          l1Selects: l1Sel,
          l2Selects: l2Sel,
          l3Selects: l3Sel,
          offered,
          joined
        },
        funnel2: {
          submissions,
          l1Pending: l1Yet,
          l2Pending,
          l3Pending
        },
        candidates: reqCands
      };

      requisitions.push(reqObj);
    });

    const payload = {
      requisitions,
      candidates,
      summaryTotals: {
        funnel1: { l1Selects: totalL1Selects, l2Selects: totalL2Selects, l3Selects: totalL3Selects, offered: totalOffered, joined: totalJoined },
        funnel2: { submissions: totalSubmissions, l1Pending: totalL1Pending, l2Pending: totalL2Pending, l3Pending: totalL3Pending }
      },
      meta: {
        totalOpenPositions: totalTarget,
        totalTarget,
        totalSubmissions,
        totalL1Schedules,
        totalL1Selects,
        totalL1Pending,
        totalL2Schedules,
        totalL2Selects,
        totalL2Pending,
        totalL3Schedules,
        totalL3Selects,
        totalL3Hold,
        totalL3Pending,
        totalOffered,
        totalDropouts,
        totalJoined,
        activeRoles: requisitions.length,
        lastUpdated: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      },
      _user: state.currentUser,
      _role: state.currentRole
    };

    const res = await fetch('/api/hiring', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to update hiring pipeline');
    }

    const data = await res.json();
    state.hiring = data.hiring;

    closeHiringTableModal(true);
    updateNavCounters();
    renderHiringPipeline();
    await updateAuditBadgeCount();

    showToast('Hiring pipeline profiles & candidate records saved successfully!', 'success');
  } catch (err) {
    console.error('Failed to save hiring table changes:', err);
    showToast(`Error: ${err.message}`, 'error');
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.innerHTML = `<i class="fas fa-save"></i> Save All Pipeline Changes`;
    }
  }
}

/* ==========================================================================
   SYSTEM AUDIT TRAIL CONTROLLER & LOG VIEWER
   ========================================================================== */

function openAuditTrailModal() {
  if (state.currentRole !== 'Admin') {
    showToast('Audit Trail is restricted to Super Admin only.', 'warning');
    return;
  }
  const modal = document.getElementById('auditTrailModal');
  if (!modal) return;
  modal.classList.add('active');
  loadAuditLogs();
}

function closeAuditTrailModal() {
  const modal = document.getElementById('auditTrailModal');
  if (modal) modal.classList.remove('active', 'open');
}

async function updateAuditBadgeCount() {
  if (state.currentRole !== 'Admin') {
    const btnAudit = document.getElementById('btnOpenAuditTrail');
    if (btnAudit) btnAudit.style.display = 'none';
    return;
  }
  try {
    const res = await fetch('/api/audit-logs');
    if (res.ok) {
      const data = await res.json();
      const logs = Array.isArray(data) ? data : (data.logs || []);
      state.auditLogs = logs;
      const badge = document.getElementById('auditTrailBadgeCount');
      if (badge) badge.textContent = data.total !== undefined ? data.total : logs.length;
    }
  } catch (e) {
    // Silent fail
  }
}

async function loadAuditLogs() {
  const tbody = document.getElementById('auditLogsTableBody');
  const countEl = document.getElementById('auditLogCountInfo');
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px;"><i class="fas fa-spinner fa-spin text-primary"></i> Loading system audit history...</td></tr>`;

  try {
    const res = await fetch('/api/audit-logs');
    if (!res.ok) throw new Error('Failed to fetch audit logs');
    const data = await res.json();
    const logs = Array.isArray(data) ? data : (data.logs || []);
    state.auditLogs = logs;
    state.filteredAuditLogs = [...logs];

    const badge = document.getElementById('auditTrailBadgeCount');
    if (badge) badge.textContent = data.total !== undefined ? data.total : logs.length;

    renderAuditLogs();
  } catch (err) {
    console.error('Failed to load audit trail:', err);
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--danger); padding:16px;">Failed to load audit history.</td></tr>`;
  }
}

function renderAuditLogs() {
  const tbody = document.getElementById('auditLogsTableBody');
  const countEl = document.getElementById('auditLogCountInfo');
  if (!tbody) return;

  const list = state.filteredAuditLogs || [];
  if (countEl) countEl.textContent = `Showing ${list.length} of ${state.auditLogs.length} audit entries`;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--neutral-500); padding:24px;">No matching audit events found.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(entry => {
    const d = new Date(entry.timestamp);
    const dateFormatted = isNaN(d.getTime()) ? entry.timestamp : d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

    let actionClass = 'action-update';
    if (entry.action === 'CREATE') actionClass = 'action-create';
    else if (entry.action === 'DELETE') actionClass = 'action-delete';
    else if (entry.action === 'NOTE_SAVE') actionClass = 'action-note_save';

    let roleClass = 'badge-role-delivery';
    const rLower = (entry.role || '').toLowerCase();
    if (rLower === 'hr') roleClass = 'badge-role-hr';
    else if (rLower === 'operations') roleClass = 'badge-role-operations';
    else if (rLower.includes('it')) roleClass = 'badge-role-it';
    else if (rLower === 'finance') roleClass = 'badge-role-finance';
    else if (rLower === 'admin') roleClass = 'badge-role-admin';

    let diffHtml = '';
    if (Array.isArray(entry.changes) && entry.changes.length > 0) {
      diffHtml = entry.changes.map(ch => `
        <span class="audit-diff-chip" title="${escapeHTML(ch.field)}">
          <span class="diff-field">${escapeHTML(ch.field)}:</span>
          ${ch.oldValue ? `<span class="diff-old">${escapeHTML(ch.oldValue)}</span>` : ''}
          <span class="diff-arrow">&rarr;</span>
          <span class="diff-new">${escapeHTML(ch.newValue)}</span>
        </span>
      `).join('');
    } else {
      diffHtml = `<span class="text-muted" style="font-size:11px;">Verified state</span>`;
    }

    return `
      <tr>
        <td style="font-family:'JetBrains Mono',monospace; font-size:11px; color:var(--neutral-600);">${dateFormatted}</td>
        <td>
          <div style="font-weight:700; color:var(--neutral-900); font-size:12px;">${escapeHTML(entry.user || 'System')}</div>
          <span class="badge ${roleClass}" style="margin-top:2px;">${escapeHTML(entry.role || 'Delivery')}</span>
        </td>
        <td>
          <div style="font-weight:600; color:var(--neutral-800); font-size:12px;">${escapeHTML(entry.entityName || entry.entityId || 'Entity')}</div>
          <span class="badge badge-outline" style="font-size:10px; padding:1px 5px;">${escapeHTML(entry.entityType || 'General')}</span>
        </td>
        <td><span class="audit-action-badge ${actionClass}">${escapeHTML(entry.action || 'UPDATE')}</span></td>
        <td>${diffHtml}</td>
        <td style="color:var(--neutral-700); font-size:11.5px; line-height:1.4;">${escapeHTML(entry.summary || '')}</td>
      </tr>
    `;
  }).join('');
}

function filterAuditLogs() {
  const search = (document.getElementById('auditSearchInput')?.value || '').toLowerCase().trim();
  const roleFilter = document.getElementById('auditRoleFilter')?.value || 'All';
  const entityFilter = document.getElementById('auditEntityFilter')?.value || 'All';

  state.filteredAuditLogs = state.auditLogs.filter(entry => {
    if (roleFilter !== 'All' && (entry.role || '').toLowerCase() !== roleFilter.toLowerCase()) return false;
    if (entityFilter !== 'All' && !((entry.entityType || '').toLowerCase().includes(entityFilter.toLowerCase()))) return false;

    if (!search) return true;
    const searchable = `${entry.user || ''} ${entry.role || ''} ${entry.entityType || ''} ${entry.entityName || ''} ${entry.entityId || ''} ${entry.summary || ''} ${(entry.changes || []).map(c => `${c.field} ${c.oldValue} ${c.newValue}`).join(' ')}`.toLowerCase();
    return searchable.includes(search);
  });

  renderAuditLogs();
}

function refreshAuditLogs() {
  loadAuditLogs();
}

function exportAuditCSV() {
  const logs = state.filteredAuditLogs || [];
  if (logs.length === 0) {
    showToast('No audit logs to export', 'info');
    return;
  }

  const headers = ['ID', 'Timestamp', 'User', 'Role', 'EntityType', 'EntityID', 'EntityName', 'Action', 'Summary', 'Changes'];
  const rows = logs.map(l => [
    `"${l.id || ''}"`,
    `"${l.timestamp || ''}"`,
    `"${(l.user || '').replace(/"/g, '""')}"`,
    `"${l.role || ''}"`,
    `"${l.entityType || ''}"`,
    `"${l.entityId || ''}"`,
    `"${(l.entityName || '').replace(/"/g, '""')}"`,
    `"${l.action || ''}"`,
    `"${(l.summary || '').replace(/"/g, '""')}"`,
    `"${(l.changes || []).map(c => `${c.field}: ${c.oldValue} -> ${c.newValue}`).join('; ').replace(/"/g, '""')}"`
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Blue5Green_Audit_Trail_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Audit trail exported successfully as CSV.', 'success');
}

/* ==========================================================================
   PAGE 7: TIMESHEET & ASSIGNMENT RECONCILIATION CONTROLLER
   ========================================================================== */

async function loadTimesheetsPage(period = '') {
  try {
    const qs = period ? `?period=${encodeURIComponent(period)}` : '';
    const res = await fetch(`/api/timesheets${qs}`);
    if (!res.ok) throw new Error('Failed to load timesheets');
    const data = await res.json();
    state.timesheetData = data;
    state.activeTsPeriod = data.activePeriod?.period || '';
    renderTimesheetsView();
  } catch (err) {
    console.error('Timesheets load error:', err);
    showToast('Failed to load timesheet reconciliation data.', 'error');
  }
}

function renderTimesheetsView() {
  const data = state.timesheetData;
  if (!data) return;

  const periods = data.periods || [];
  const activePeriod = data.activePeriod || {};
  const recon = data.reconciliation || { summary: {}, rows: [] };
  const summary = recon.summary || {};
  const counts = summary.exceptionCounts || {};

  const navTs = document.getElementById('navTimesheetCount');
  if (navTs) navTs.textContent = activePeriod.entries ? activePeriod.entries.length : 0;

  const periodSel = document.getElementById('tsPeriodSelect');
  if (periodSel) {
    periodSel.innerHTML = periods.map(p =>
      `<option value="${escapeHTML(p.period)}" ${p.period === activePeriod.period ? 'selected' : ''}>${escapeHTML(p.label)} (${p.entryCount} logs)</option>`
    ).join('');
  }

  const stdInput = document.getElementById('tsStandardHours');
  if (stdInput) stdInput.value = activePeriod.standardHours || 168;

  const setEl = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setEl('tsKpiPlannedBill', `${fmtCap(summary.plannedBilledHours || 0)}h`);
  setEl('tsKpiPlannedSub', `${fmtCap(summary.plannedMappedHours || 0)}h Mapped planned`);
  setEl('tsKpiActualBill', `${fmtCap(summary.actualBillableHours || 0)}h`);
  setEl('tsKpiActualSub', `${fmtCap(summary.actualNonBillableHours || 0)}h Non-Bill · ${fmtCap(summary.totalPtoHours || 0)}h PTO`);
  setEl('tsKpiRealization', `${fmtCap(summary.realizationPct || 0)}%`);

  const netVar = roundCap(summary.netVarianceHours || 0);
  const varEl = document.getElementById('tsKpiVariance');
  if (varEl) {
    varEl.textContent = `${netVar > 0 ? '+' : ''}${fmtCap(netVar)}h`;
    varEl.className = `ts-kpi-value ${netVar > 0 ? 'text-warning' : netVar < 0 ? 'text-danger' : 'text-success'}`;
  }

  const totalExceptions = (counts.overAllocated || 0) + (counts.underUtilized || 0) + (counts.unmapped || 0);
  setEl('tsKpiHealth', `${counts.matched || 0} / ${totalExceptions}`);
  setEl('tsKpiHealthSub', `${counts.missing || 0} Pending Logs · ${counts.leave || 0} Leave`);

  const legendEl = document.getElementById('tsLegendPills');
  if (legendEl) {
    legendEl.innerHTML = `
      <span class="ts-flag-badge ts-flag-matched">Matched (${counts.matched || 0})</span>
      <span class="ts-flag-badge ts-flag-over">Over-Alloc (${counts.overAllocated || 0})</span>
      <span class="ts-flag-badge ts-flag-under">Under-Util (${counts.underUtilized || 0})</span>
      <span class="ts-flag-badge ts-flag-unmapped">Unmapped (${counts.unmapped || 0})</span>
      <span class="ts-flag-badge ts-flag-missing">No Logs (${counts.missing || 0})</span>
    `;
  }

  applyTimesheetFilters();
}

function getReconcileFlagClass(status) {
  const s = (status || '').toLowerCase();
  if (s === 'matched') return 'ts-flag-matched';
  if (s.includes('over')) return 'ts-flag-over';
  if (s.includes('under')) return 'ts-flag-under';
  if (s.includes('unmapped')) return 'ts-flag-unmapped';
  if (s.includes('leave')) return 'ts-flag-leave';
  return 'ts-flag-missing';
}

function applyTimesheetFilters() {
  const tbody = document.getElementById('timesheetsTableBody');
  if (!tbody) return;

  const rows = state.timesheetData?.reconciliation?.rows || [];
  const flag = document.getElementById('tsFilterFlag')?.value || 'All';
  const search = (document.getElementById('tsSearch')?.value || '').toLowerCase().trim();

  let list = rows;
  if (flag === 'Exceptions') {
    list = list.filter(r => ['Over-Allocated', 'Under-Utilized', 'Unmapped Project'].includes(r.reconcileStatus));
  } else if (flag !== 'All') {
    list = list.filter(r => r.reconcileStatus === flag);
  }

  if (search) {
    list = list.filter(r => {
      const target = `${r.fullName} ${r.employeeId} ${r.account} ${r.projectAssignment} ${r.reconcileStatus} ${r.notes || ''}`;
      return matchMultiQuery(target, search);
    });
  }

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding: 28px; color: var(--neutral-500);">No reconciliation rows match the selected filters.</td></tr>`;
    return;
  }

  const canSync = state.currentRole === 'Admin' || state.currentRole === 'Delivery' || state.currentRole === 'Operations';

  tbody.innerHTML = list.map(r => {
    const varSign = r.varianceHours > 0 ? '+' : '';
    const pctSign = r.variancePct > 0 ? '+' : '';
    const varColor = r.variancePct > 10 ? '#b45309' : r.variancePct < -10 ? '#dc2626' : '#15803d';
    const flagCls = getReconcileFlagClass(r.reconcileStatus);
    const canSyncRow = canSync && (r.isUnmapped || Math.abs(r.variancePct) > 10) && r.actualPct > 0;

    return `
      <tr>
        <td>
          <div class="user-cell" onclick="openResourceDetail('${escapeHTML(r.employeeId)}')" style="cursor:pointer;">
            <div class="user-cell-meta">
              <span class="user-cell-name">${escapeHTML(r.fullName)}</span>
              <span class="user-cell-id">${escapeHTML(r.employeeId)} · ${escapeHTML(r.practiceShort)}</span>
            </div>
          </div>
        </td>
        <td>
          <div style="font-weight:600; font-size:12px;">${escapeHTML(r.account)}</div>
          <span class="project-pill">${escapeHTML(r.projectAssignment)}</span>
        </td>
        <td><span class="badge ${getBillingBadgeClass(r.billingStatus)}">${escapeHTML(r.billingStatus)}</span></td>
        <td>
          <strong>${fmtCap(r.plannedPct)}%</strong>
          <small class="text-muted" style="display:block;">${fmtCap(r.plannedHours)}h / ${fmtCap(r.effectiveAvailHours)}h</small>
        </td>
        <td>
          <strong>${fmtCap(r.loggedBillableHours)}h</strong> bill
          ${r.loggedNonBillableHours > 0 ? `<small class="text-muted" style="display:block;">${fmtCap(r.loggedNonBillableHours)}h non-bill</small>` : ''}
        </td>
        <td>${r.ptoHours > 0 ? `<span class="badge" style="background:#ede9fe; color:#5b21b6;">${fmtCap(r.ptoHours)}h</span>` : '<span class="text-muted">0h</span>'}</td>
        <td>
          <strong>${fmtCap(r.actualPct)}%</strong>
          <small class="text-muted" style="display:block;">${fmtCap(r.loggedTotalHours)}h total</small>
        </td>
        <td style="font-weight:700; color:${varColor};">
          ${varSign}${fmtCap(r.varianceHours)}h
          <small style="display:block; font-weight:600;">(${pctSign}${fmtCap(r.variancePct)}%)</small>
        </td>
        <td>
          <span class="ts-flag-badge ${flagCls}" title="${escapeHTML(r.notes || r.reconcileStatus)}">${escapeHTML(r.reconcileStatus)}</span>
          ${r.notes ? `<small class="text-muted" style="display:block; max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHTML(r.notes)}">${escapeHTML(r.notes)}</small>` : ''}
        </td>
        <td style="text-align:right; white-space:nowrap;">
          <div style="display:inline-flex; gap:4px;">
            <button type="button" class="btn btn-xs btn-outline" onclick="openTimesheetEntryModal('${escapeHTML(r.employeeId)}', '${escapeHTML(r.account)}', '${escapeHTML(r.projectAssignment)}')" title="Log or adjust timesheet hours">
              <i class="fas fa-pen"></i> Log
            </button>
            ${canSyncRow ? `
              <button type="button" class="btn btn-xs btn-outline" style="color:var(--primary); border-color:var(--primary-light);" onclick="syncAllocationFromTimesheet('${escapeHTML(r.employeeId)}', '${escapeHTML(r.account)}', '${escapeHTML(r.projectAssignment)}', '${escapeHTML(r.billingStatus)}', ${r.actualPct})" title="Sync ${fmtCap(r.actualPct)}% actual into Employee Assignment">
                <i class="fas fa-rotate"></i> Sync
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function onTimesheetPeriodChange(periodId) {
  state.activeTsPeriod = periodId;
  loadTimesheetsPage(periodId);
}

async function addNewTimesheetPeriodPrompt() {
  const suggestion = new Date().toISOString().slice(0, 7);
  const input = window.prompt('Enter billing/timesheet period (YYYY-MM format):', suggestion);
  if (!input) return;
  const period = input.trim();
  if (!/^\d{4}-\d{2}$/.test(period)) {
    showToast('Please use YYYY-MM format (e.g. 2026-12).', 'error');
    return;
  }
  const stdHours = Number(document.getElementById('tsStandardHours')?.value || 168) || 168;
  try {
    const res = await fetch('/api/timesheets/period', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ period, standardHours: stdHours })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Failed to add period');
    state.activeTsPeriod = period;
    await loadTimesheetsPage(period);
    showToast(`Period ${period} ready.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function saveTimesheetPeriodHours() {
  const period = state.activeTsPeriod || document.getElementById('tsPeriodSelect')?.value;
  const stdHours = Number(document.getElementById('tsStandardHours')?.value || 168);
  if (!period || !Number.isFinite(stdHours) || stdHours <= 0) {
    showToast('Enter valid positive standard hours.', 'error');
    return;
  }
  try {
    const res = await fetch('/api/timesheets/period', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ period, standardHours: stdHours })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Failed to update period hours');
    await loadTimesheetsPage(period);
    showToast(`Updated standard baseline to ${stdHours} hrs for ${period}.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function downloadTimesheetTemplate(format = 'xlsx', prefill = true) {
  const period = state.activeTsPeriod || document.getElementById('tsPeriodSelect')?.value || '';
  const url = `/api/timesheets/template?format=${encodeURIComponent(format)}&prefill=${prefill ? '1' : '0'}&period=${encodeURIComponent(period)}`;
  window.open(url, '_blank');
}

function exportTimesheetReconciliation(format = 'xlsx') {
  const period = state.activeTsPeriod || document.getElementById('tsPeriodSelect')?.value || '';
  const url = `/api/timesheets/export?format=${encodeURIComponent(format)}&period=${encodeURIComponent(period)}`;
  window.open(url, '_blank');
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf('base64,');
      resolve(idx !== -1 ? res.slice(idx + 7) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadTimesheetFile() {
  const fileInput = document.getElementById('tsImportFile');
  const file = fileInput?.files?.[0];
  if (!file) {
    showToast('Select an Excel (.xlsx / .xls) or CSV (.csv) timesheet file first.', 'warning');
    return;
  }

  const btn = document.getElementById('btnTsImport');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Importing...';
  }

  try {
    const fileBase64 = await fileToBase64(file);
    const period = state.activeTsPeriod || document.getElementById('tsPeriodSelect')?.value;
    const standardHours = Number(document.getElementById('tsStandardHours')?.value || 168) || 168;
    const replaceExisting = !!document.getElementById('tsReplaceExisting')?.checked;

    const res = await fetch('/api/timesheets/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify({
        period,
        standardHours,
        replaceExisting,
        fileName: file.name,
        fileBase64,
        _user: state.currentUser,
        _role: state.currentRole
      })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Import failed');

    if (fileInput) fileInput.value = '';
    state.activeTsPeriod = out.period || period;
    await loadTimesheetsPage(state.activeTsPeriod);
    await updateAuditBadgeCount();
    showToast(out.message || 'Timesheet imported & reconciled.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-upload"></i> Import &amp; Reconcile';
    }
  }
}

function openTimesheetEntryModal(empId = '', account = '', projectAssignment = '') {
  const modal = document.getElementById('tsEntryModal');
  if (!modal) return;

  const deliveryEmps = (state.employees || []).filter(e => !isLeadershipMember(e));
  const empSel = document.getElementById('tsEntryEmpId');
  if (empSel) {
    empSel.innerHTML = deliveryEmps.map(e =>
      `<option value="${escapeHTML(e.employeeId)}">${escapeHTML(e.fullName)} (${escapeHTML(e.employeeId)})</option>`
    ).join('');
    if (empId) empSel.value = empId;
  }

  const accOpts = getAllocationSelectOptions('empAccount', account ? [account] : []);
  const accSel = document.getElementById('tsEntryAccount');
  if (accSel) {
    accSel.innerHTML = accOpts.map(o => `<option value="${escapeHTML(o.value)}">${escapeHTML(o.label)}</option>`).join('');
  }

  const projOpts = getAllocationSelectOptions('empProjectAssignment', projectAssignment ? [projectAssignment] : []);
  const projSel = document.getElementById('tsEntryProject');
  if (projSel) {
    projSel.innerHTML = projOpts.map(o => `<option value="${escapeHTML(o.value)}">${escapeHTML(o.label)}</option>`).join('');
  }

  const period = state.activeTsPeriod || document.getElementById('tsPeriodSelect')?.value || '';
  const periodInput = document.getElementById('tsEntryPeriod');
  if (periodInput) periodInput.value = period;

  const selectedEmpId = empId || (deliveryEmps[0]?.employeeId || '');
  if (account && accSel) accSel.value = account;
  if (projectAssignment && projSel) projSel.value = projectAssignment;
  if (!account && !projectAssignment && selectedEmpId) {
    onTsEntryEmployeeChange(selectedEmpId);
  } else {
    populateTsEntryHoursFromExisting(selectedEmpId, projectAssignment || (projSel?.value || ''));
  }

  setModalDirty('tsEntryModal', false);
  modal.classList.add('active');
}

function populateTsEntryHoursFromExisting(empId, projectAssignment) {
  const rows = state.timesheetData?.reconciliation?.rows || [];
  const match = rows.find(r =>
    r.employeeId.toLowerCase() === (empId || '').toLowerCase() &&
    r.projectAssignment.toLowerCase() === (projectAssignment || '').toLowerCase()
  );
  document.getElementById('tsEntryBillable').value = match ? match.loggedBillableHours : 0;
  document.getElementById('tsEntryNonBillable').value = match ? match.loggedNonBillableHours : 0;
  document.getElementById('tsEntryPto').value = match ? match.ptoHours : 0;
  document.getElementById('tsEntryNotes').value = match ? (match.notes || '') : '';
}

function onTsEntryEmployeeChange(empId) {
  const emp = (state.employees || []).find(e => e.employeeId.toLowerCase() === (empId || '').toLowerCase());
  if (!emp) return;
  const primary = getEmployeeAllocations(emp)[0];
  if (primary) {
    const accSel = document.getElementById('tsEntryAccount');
    const projSel = document.getElementById('tsEntryProject');
    if (accSel) accSel.value = primary.account;
    if (projSel) projSel.value = primary.projectAssignment;
    populateTsEntryHoursFromExisting(emp.employeeId, primary.projectAssignment);
  }
}

function closeTimesheetEntryModal(force = false) {
  if (!force && !canCloseModalSafely('tsEntryModal')) return;
  setModalDirty('tsEntryModal', false);
  const modal = document.getElementById('tsEntryModal');
  if (modal) modal.classList.remove('active', 'open');
}

async function saveManualTimesheetEntry(event) {
  event.preventDefault();
  const btn = document.getElementById('btnSaveTsEntry');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }

  try {
    const period = document.getElementById('tsEntryPeriod')?.value || state.activeTsPeriod;
    const payload = {
      period,
      employeeId: document.getElementById('tsEntryEmpId')?.value,
      account: document.getElementById('tsEntryAccount')?.value,
      projectAssignment: document.getElementById('tsEntryProject')?.value,
      billableHours: Number(document.getElementById('tsEntryBillable')?.value || 0),
      nonBillableHours: Number(document.getElementById('tsEntryNonBillable')?.value || 0),
      ptoHours: Number(document.getElementById('tsEntryPto')?.value || 0),
      notes: (document.getElementById('tsEntryNotes')?.value || '').trim(),
      _user: state.currentUser,
      _role: state.currentRole
    };

    const res = await fetch('/api/timesheets/entry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify(payload)
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Failed to save hours');

    closeTimesheetEntryModal(true);
    await loadTimesheetsPage(period);
    await updateAuditBadgeCount();
    showToast('Timesheet hours logged & reconciled.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save Hours';
    }
  }
}

async function syncAllocationFromTimesheet(employeeId, account, projectAssignment, billingStatus, actualPct) {
  const roundedPct = Math.min(100, Math.max(1, roundCap(actualPct)));
  const confirmed = window.confirm(
    `Sync ${employeeId}'s assignment to include ${account} > ${projectAssignment} at ${fmtCap(roundedPct)}%?\n\nOther allocations will be balanced if needed so total capacity stays <= 100%.`
  );
  if (!confirmed) return;

  try {
    const res = await fetch('/api/timesheets/reconcile-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': state.currentRole,
        'x-user-name': state.currentUser
      },
      body: JSON.stringify({
        employeeId,
        account,
        projectAssignment,
        billingStatus,
        allocationPct: roundedPct,
        period: state.activeTsPeriod,
        _user: state.currentUser,
        _role: state.currentRole
      })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Failed to sync allocation');

    await loadInitialData();
    await loadTimesheetsPage(state.activeTsPeriod);
    await updateAuditBadgeCount();
    showToast(out.message || 'Assignment synced from timesheet.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}
