const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const XLSX = require('xlsx');
const { isLeadership, normalizeEmployeeAllocations, filterEngineers, computeDashboardStats } = require('./stats-helper');

const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'data', 'app-data.json');
const AUDIT_FILE = path.join(__dirname, 'data', 'audit-log.json');
const NOTES_FILE = path.join(__dirname, 'data', 'dashboard-notes.json');
const HIRING_FILE = path.join(__dirname, 'data', 'hiring-pipeline.json');
const TIMESHEETS_FILE = path.join(__dirname, 'data', 'timesheets.json');

function loadAuditLogs() {
  if (!fs.existsSync(AUDIT_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function recordAuditLog({ user, role, entityType, entityId, entityName, action, changes = [], summary = '' }) {
  const logs = loadAuditLogs();
  const id = `AUDIT-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${String(logs.length + 1).padStart(3, '0')}`;
  const newEntry = {
    id,
    timestamp: new Date().toISOString(),
    user: user || 'Rajesh Vedula',
    role: role || 'Delivery',
    entityType: entityType || 'System',
    entityId: String(entityId || ''),
    entityName: entityName || entityId || '',
    action: action || 'UPDATE',
    changes: Array.isArray(changes) ? changes : [],
    summary: summary || `${action} on ${entityType} ${entityName || entityId}`
  };
  logs.unshift(newEntry);
  if (logs.length > 500) logs.length = 500;
  try {
    fs.writeFileSync(AUDIT_FILE, JSON.stringify(logs, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
  return newEntry;
}

function normalizeHiringPayload(raw = {}) {
  const flatCandidates = Array.isArray(raw.candidates) ? raw.candidates : [];
  const rawReqs = Array.isArray(raw.requisitions) ? raw.requisitions : [];
  const requisitions = rawReqs.map((req, idx) => {
    const title = (req.title || req.role || `Requisition ${idx + 1}`).trim();
    const openDate = req.openDate || req.reqOpenDate || '';
    const l1 = req.l1 || {};
    const l2 = req.l2 || {};
    const l3 = req.l3 || {};
    const offered = req.outcomes && req.outcomes.offered !== undefined ? Number(req.outcomes.offered) : Number(req.offered || 0);
    const dropouts = req.outcomes && req.outcomes.dropouts !== undefined ? Number(req.outcomes.dropouts) : Number(req.dropouts || 0);
    const joined = req.outcomes && req.outcomes.joined !== undefined ? Number(req.outcomes.joined) : Number(req.joined || 0);
    const matchedFlat = flatCandidates.filter(c => (c.role || '').trim().toLowerCase() === title.toLowerCase());
    const reqCands = matchedFlat.length > 0 ? matchedFlat : (Array.isArray(req.candidates) ? req.candidates : []);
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

  const combinedCandidates = flatCandidates.length > 0 ? flatCandidates : requisitions.flatMap(r => r.candidates);
  return {
    ...raw,
    requisitions,
    candidates: combinedCandidates
  };
}

const DEFAULT_USERS = [
  {
    id: 'USR-001',
    name: 'Rajesh Vedula',
    email: 'rajesh.vedula@blue5green.com',
    role: 'Delivery',
    title: 'VP, Engineering Services',
    avatar: 'RV',
    password: 'password123'
  },
  {
    id: 'USR-002',
    name: 'Ruby Diana',
    email: 'ruby.diana@blue5green.com',
    role: 'HR',
    title: 'Senior Manager - HR Business Partner',
    avatar: 'RD',
    password: 'password123'
  },
  {
    id: 'USR-003',
    name: 'Kavitha Rangan',
    email: 'kavitha.rangan@blue5green.com',
    role: 'Operations',
    title: 'Operations & Resource Controller',
    avatar: 'KR',
    password: 'password123'
  },
  {
    id: 'USR-004',
    name: 'IT Support Lead',
    email: 'it.helpdesk@blue5green.com',
    role: 'IT Help Desk',
    title: 'Lead Systems & Access Admin',
    avatar: 'IT',
    password: 'password123'
  },
  {
    id: 'USR-005',
    name: 'Vidhyaa Padmanathan',
    email: 'vidhyaa.padmanathan@blue5green.com',
    role: 'Finance',
    title: 'Manager - Finance & Accounts',
    avatar: 'VP',
    password: 'password123'
  },
  {
    id: 'USR-006',
    name: 'Executive Admin',
    email: 'admin@blue5green.com',
    role: 'Admin',
    title: 'Enterprise Administrator',
    avatar: 'EA',
    password: 'password123'
  }
];

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    throw new Error('Data file not found. Please run extract-v2.js first.');
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function recalculateStats(data) {
  const activeEngineers = data.employees.filter(e => e.isActive && e.isEngineering);
  data.stats = computeDashboardStats(activeEngineers, data.months || [], data.projects || []);
  return data.stats;
}

function roundCapPct(n) {
  return Math.round(n * 100) / 100;
}

function resolveEmployeeAllocationsPayload(body, existing = null) {
  let allocations = [];

  if (Array.isArray(body.allocations) && body.allocations.length > 0) {
    for (const raw of body.allocations) {
      const account = String(raw.account || '').trim() || 'Bench';
      const projectAssignment = String(raw.projectAssignment || '').trim() ||
        (account.toLowerCase() === 'bench' ? 'Bench / Unassigned' : account);
      const billingStatus = String(raw.billingStatus || (account.toLowerCase() === 'bench' ? 'Bench' : 'Billed')).trim();
      const pct = roundCapPct(Number(raw.allocationPct));

      if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
        return { error: `Each project allocation capacity % must be between 1 and 100 (received ${raw.allocationPct}).` };
      }
      allocations.push({ account, projectAssignment, billingStatus, allocationPct: pct });
    }
  } else if (existing && body.account === undefined && body.projectAssignment === undefined && body.billingStatus === undefined) {
    allocations = normalizeEmployeeAllocations(existing);
  } else {
    const account = String(body.account !== undefined ? body.account : (existing?.account || 'Bench')).trim() || 'Bench';
    const projectAssignment = String(body.projectAssignment !== undefined ? body.projectAssignment : (existing?.projectAssignment || 'Bench / Unassigned')).trim() || 'Bench / Unassigned';
    const billingStatus = String(body.billingStatus !== undefined ? body.billingStatus : (existing?.billingStatus || 'Bench')).trim() || 'Bench';
    const pct = body.allocationPct !== undefined ? roundCapPct(Number(body.allocationPct)) : 100;
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      return { error: `Allocation capacity % must be between 1 and 100.` };
    }
    allocations = [{ account, projectAssignment, billingStatus, allocationPct: pct }];
  }

  const totalAllocatedPct = roundCapPct(allocations.reduce((s, a) => s + a.allocationPct, 0));
  if (totalAllocatedPct > 100) {
    return { error: `Total project allocation cannot exceed 100% (currently ${totalAllocatedPct}%).` };
  }

  const primary = [...allocations].sort((a, b) => b.allocationPct - a.allocationPct)[0];
  const uniqueAccounts = [...new Set(allocations.map(a => a.account).filter(Boolean))];
  const summaryAccount = allocations.length === 1 ? primary.account : (uniqueAccounts.join(', ') || primary.account);
  const summaryProject = allocations.length === 1
    ? primary.projectAssignment
    : allocations.map(a => `${a.projectAssignment} (${a.allocationPct}%)`).join(' + ');

  const statusesLower = allocations.map(a => (a.billingStatus || '').toLowerCase());
  let summaryBilling = primary.billingStatus;
  if (statusesLower.includes('billed')) summaryBilling = 'Billed';
  else if (statusesLower.includes('mapped')) summaryBilling = 'Mapped';
  else if (statusesLower.includes('leadership')) summaryBilling = 'Leadership';

  return {
    allocations,
    totalAllocatedPct,
    account: summaryAccount,
    projectAssignment: summaryProject,
    billingStatus: summaryBilling
  };
}

function formatPeriodLabel(periodStr) {
  const m = String(periodStr || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return periodStr || 'Current Period';
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = parseInt(m[2], 10) - 1;
  return `${monthNames[idx] || m[2]} ${m[1]}`;
}

function getDefaultPeriodId() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function loadTimesheets() {
  const defId = getDefaultPeriodId();
  if (!fs.existsSync(TIMESHEETS_FILE)) {
    const initial = {
      periods: [
        {
          period: defId,
          label: formatPeriodLabel(defId),
          standardHours: 168,
          entries: []
        }
      ],
      lastUpdated: new Date().toISOString()
    };
    fs.writeFileSync(TIMESHEETS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(TIMESHEETS_FILE, 'utf-8'));
    if (!Array.isArray(parsed.periods) || parsed.periods.length === 0) {
      parsed.periods = [{
        period: defId,
        label: formatPeriodLabel(defId),
        standardHours: 168,
        entries: []
      }];
    }
    return parsed;
  } catch {
    return {
      periods: [{
        period: defId,
        label: formatPeriodLabel(defId),
        standardHours: 168,
        entries: []
      }],
      lastUpdated: new Date().toISOString()
    };
  }
}

function saveTimesheets(tsData) {
  tsData.lastUpdated = new Date().toISOString();
  fs.writeFileSync(TIMESHEETS_FILE, JSON.stringify(tsData, null, 2), 'utf-8');
}

function normalizeTsProjKey(projName) {
  const p = String(projName || '').replace(/\r?\n/g, ' ').trim().toLowerCase();
  if (!p || p.includes('bench') || p === 'unassigned') return 'bench / unassigned';
  if (p === 'cynergy' || p === 'cynegry') return 'cynegry';
  if (p === 'canada life' || p === 'canadalife') return 'canadalife';
  if (p === 'manulife' || p === 'manulife - ga') return 'manulife - ga';
  return p;
}

function computeTimesheetReconciliation(employees, periodObj) {
  const standardHours = Math.max(1, Number(periodObj?.standardHours) || 168);
  const entries = Array.isArray(periodObj?.entries) ? periodObj.entries : [];

  const deliveryEmps = (employees || []).filter(e => e.isActive && e.isEngineering && !isLeadership(e));
  const empById = new Map();
  deliveryEmps.forEach(e => empById.set(String(e.employeeId || '').trim().toLowerCase(), e));

  // Group timesheet entries per employee & normalized project
  const entriesByEmp = new Map();
  entries.forEach(ent => {
    const empKey = String(ent.employeeId || '').trim().toLowerCase();
    if (!empKey) return;
    if (!entriesByEmp.has(empKey)) {
      entriesByEmp.set(empKey, { ptoHours: 0, byProj: new Map(), rawList: [] });
    }
    const bucket = entriesByEmp.get(empKey);
    const pto = Math.max(0, roundCapPct(Number(ent.ptoHours) || 0));
    const billable = Math.max(0, roundCapPct(Number(ent.billableHours) || 0));
    const nonBillable = Math.max(0, roundCapPct(Number(ent.nonBillableHours) || 0));
    bucket.ptoHours = roundCapPct(bucket.ptoHours + pto);
    bucket.rawList.push(ent);

    const pKey = normalizeTsProjKey(ent.projectAssignment || ent.account);
    if (!bucket.byProj.has(pKey)) {
      bucket.byProj.set(pKey, {
        account: (ent.account || '').trim() || 'Unmapped',
        projectAssignment: (ent.projectAssignment || ent.account || 'Unmapped').trim(),
        billableHours: 0,
        nonBillableHours: 0,
        ptoHours: 0,
        notes: [],
        entryIds: []
      });
    }
    const projAgg = bucket.byProj.get(pKey);
    projAgg.billableHours = roundCapPct(projAgg.billableHours + billable);
    projAgg.nonBillableHours = roundCapPct(projAgg.nonBillableHours + nonBillable);
    projAgg.ptoHours = roundCapPct(projAgg.ptoHours + pto);
    if (ent.notes) projAgg.notes.push(String(ent.notes).trim());
    if (ent.id) projAgg.entryIds.push(ent.id);
  });

  const rows = [];
  let plannedBilledHours = 0;
  let plannedMappedHours = 0;
  let actualBillableHours = 0;
  let actualNonBillableHours = 0;
  let totalPtoHours = 0;

  const exceptionCounts = {
    totalRows: 0,
    matched: 0,
    overAllocated: 0,
    underUtilized: 0,
    unmapped: 0,
    missing: 0,
    leave: 0
  };

  deliveryEmps.forEach(emp => {
    const empKey = String(emp.employeeId || '').trim().toLowerCase();
    const tsBucket = entriesByEmp.get(empKey) || { ptoHours: 0, byProj: new Map(), rawList: [] };
    const empPto = tsBucket.ptoHours;
    const effectiveAvailHours = Math.max(0, roundCapPct(standardHours - empPto));
    totalPtoHours = roundCapPct(totalPtoHours + empPto);

    const matchedProjKeys = new Set();
    const plannedAllocs = normalizeEmployeeAllocations(emp);

    plannedAllocs.forEach(alloc => {
      const pKey = normalizeTsProjKey(alloc.projectAssignment);
      matchedProjKeys.add(pKey);
      const logged = tsBucket.byProj.get(pKey);

      const loggedBill = logged ? logged.billableHours : 0;
      const loggedNonBill = logged ? logged.nonBillableHours : 0;
      const rowPto = logged ? logged.ptoHours : 0;
      const loggedTotal = roundCapPct(loggedBill + loggedNonBill);
      const plannedHours = roundCapPct(effectiveAvailHours * (alloc.allocationPct / 100));
      const actualPct = effectiveAvailHours > 0 ? roundCapPct((loggedTotal / effectiveAvailHours) * 100) : 0;
      const varianceHours = roundCapPct(loggedTotal - plannedHours);
      const variancePct = roundCapPct(actualPct - alloc.allocationPct);

      if ((alloc.billingStatus || '').toLowerCase() === 'billed') {
        plannedBilledHours = roundCapPct(plannedBilledHours + plannedHours);
      } else if ((alloc.billingStatus || '').toLowerCase() === 'mapped') {
        plannedMappedHours = roundCapPct(plannedMappedHours + plannedHours);
      }
      actualBillableHours = roundCapPct(actualBillableHours + loggedBill);
      actualNonBillableHours = roundCapPct(actualNonBillableHours + loggedNonBill);

      let reconcileStatus = 'Matched';
      if (effectiveAvailHours === 0) {
        reconcileStatus = 'Full Leave / PTO';
        exceptionCounts.leave++;
      } else if (loggedTotal === 0) {
        reconcileStatus = 'Missing Timesheet';
        exceptionCounts.missing++;
      } else if (variancePct > 10) {
        reconcileStatus = 'Over-Allocated';
        exceptionCounts.overAllocated++;
      } else if (variancePct < -10) {
        reconcileStatus = 'Under-Utilized';
        exceptionCounts.underUtilized++;
      } else {
        exceptionCounts.matched++;
      }

      exceptionCounts.totalRows++;
      rows.push({
        employeeId: emp.employeeId,
        fullName: emp.fullName,
        practiceShort: emp.practiceShort,
        location: emp.location,
        account: alloc.account,
        projectAssignment: alloc.projectAssignment,
        billingStatus: alloc.billingStatus,
        plannedPct: alloc.allocationPct,
        plannedHours,
        effectiveAvailHours,
        loggedBillableHours: loggedBill,
        loggedNonBillableHours: loggedNonBill,
        loggedTotalHours: loggedTotal,
        ptoHours: rowPto,
        actualPct,
        varianceHours,
        variancePct,
        reconcileStatus,
        notes: logged ? [...new Set(logged.notes)].join('; ') : '',
        entryIds: logged ? logged.entryIds : [],
        isUnmapped: false
      });
    });

    // Any logged projects not in planned allocations -> Unmapped Project exception
    tsBucket.byProj.forEach((logged, pKey) => {
      if (matchedProjKeys.has(pKey)) return;
      const loggedTotal = roundCapPct(logged.billableHours + logged.nonBillableHours);
      if (loggedTotal <= 0 && logged.ptoHours <= 0) return;

      actualBillableHours = roundCapPct(actualBillableHours + logged.billableHours);
      actualNonBillableHours = roundCapPct(actualNonBillableHours + logged.nonBillableHours);

      const actualPct = effectiveAvailHours > 0 ? roundCapPct((loggedTotal / effectiveAvailHours) * 100) : 0;
      const reconcileStatus = 'Unmapped Project';
      exceptionCounts.unmapped++;
      exceptionCounts.totalRows++;

      rows.push({
        employeeId: emp.employeeId,
        fullName: emp.fullName,
        practiceShort: emp.practiceShort,
        location: emp.location,
        account: logged.account,
        projectAssignment: logged.projectAssignment,
        billingStatus: logged.billableHours > 0 ? 'Billed' : 'Bench',
        plannedPct: 0,
        plannedHours: 0,
        effectiveAvailHours,
        loggedBillableHours: logged.billableHours,
        loggedNonBillableHours: logged.nonBillableHours,
        loggedTotalHours: loggedTotal,
        ptoHours: logged.ptoHours,
        actualPct,
        varianceHours: loggedTotal,
        variancePct: actualPct,
        reconcileStatus,
        notes: [...new Set(logged.notes)].join('; '),
        entryIds: logged.entryIds,
        isUnmapped: true
      });
    });
  });

  // Also include entries for IDs not in active delivery pool so nothing disappears silently
  entriesByEmp.forEach((tsBucket, empKey) => {
    if (empById.has(empKey)) return;
    tsBucket.byProj.forEach(logged => {
      const loggedTotal = roundCapPct(logged.billableHours + logged.nonBillableHours);
      const firstRaw = tsBucket.rawList[0] || {};
      actualBillableHours = roundCapPct(actualBillableHours + logged.billableHours);
      actualNonBillableHours = roundCapPct(actualNonBillableHours + logged.nonBillableHours);
      totalPtoHours = roundCapPct(totalPtoHours + logged.ptoHours);
      exceptionCounts.unmapped++;
      exceptionCounts.totalRows++;

      rows.push({
        employeeId: firstRaw.employeeId || empKey.toUpperCase(),
        fullName: firstRaw.employeeName || 'External / Non-Roster',
        practiceShort: '—',
        location: '—',
        account: logged.account,
        projectAssignment: logged.projectAssignment,
        billingStatus: logged.billableHours > 0 ? 'Billed' : 'Bench',
        plannedPct: 0,
        plannedHours: 0,
        effectiveAvailHours: standardHours,
        loggedBillableHours: logged.billableHours,
        loggedNonBillableHours: logged.nonBillableHours,
        loggedTotalHours: loggedTotal,
        ptoHours: logged.ptoHours,
        actualPct: roundCapPct((loggedTotal / standardHours) * 100),
        varianceHours: loggedTotal,
        variancePct: roundCapPct((loggedTotal / standardHours) * 100),
        reconcileStatus: 'Unmapped Project',
        notes: [...new Set(logged.notes)].join('; '),
        entryIds: logged.entryIds,
        isUnmapped: true
      });
    });
  });

  const realizationPct = plannedBilledHours > 0
    ? roundCapPct((actualBillableHours / plannedBilledHours) * 100)
    : 0;
  const netVarianceHours = roundCapPct(
    (actualBillableHours + actualNonBillableHours) - (plannedBilledHours + plannedMappedHours)
  );

  return {
    period: periodObj.period,
    label: periodObj.label || formatPeriodLabel(periodObj.period),
    standardHours,
    entryCount: entries.length,
    summary: {
      plannedBilledHours,
      plannedMappedHours,
      actualBillableHours,
      actualNonBillableHours,
      totalLoggedHours: roundCapPct(actualBillableHours + actualNonBillableHours),
      totalPtoHours,
      realizationPct,
      netVarianceHours,
      exceptionCounts
    },
    rows
  };
}

function serveStatic(res, filePath) {
  const extMap = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
  };
  const ext = path.extname(filePath);
  const contentType = extMap[ext] || 'application/octet-stream';

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const query = parsed.query || {};

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  try {
    // GET /api/auth/personas - Team Personas for Login Screen
    if (pathname === '/api/auth/personas' && req.method === 'GET') {
      const publicPersonas = DEFAULT_USERS.map(({ password, ...u }) => u);
      return sendJSON(res, 200, publicPersonas);
    }

    // POST /api/auth/login - User Authentication
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await parseBody(req);
      const email = (body.email || '').trim().toLowerCase();
      const password = (body.password || '').trim();
      const personaId = body.personaId;

      let matched = null;
      if (personaId) {
        matched = DEFAULT_USERS.find(u => u.id === personaId);
      } else if (email) {
        matched = DEFAULT_USERS.find(u => u.email.toLowerCase() === email);
        if (!matched) {
          const namePart = email.split('@')[0].replace(/[._]/g, ' ');
          const capName = namePart.split(' ').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
          matched = {
            id: `USR-${Date.now().toString().slice(-4)}`,
            name: capName || 'Corporate User',
            email,
            role: body.role || 'Delivery',
            title: 'Engineering Team Member',
            avatar: capName.slice(0, 2).toUpperCase() || 'CU',
            password: 'password123'
          };
        }
      }

      if (!matched) {
        return sendJSON(res, 401, { error: 'Invalid work email or team persona.' });
      }

      if (!password || (password !== matched.password && password !== 'password123' && password !== 'b5g2026!')) {
        return sendJSON(res, 401, { error: 'Invalid password. Please check your credentials.' });
      }

      const { password: _, ...userProfile } = matched;
      const token = `b5g_token_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      recordAuditLog({
        user: userProfile.name,
        role: userProfile.role,
        entityType: 'Authentication',
        entityId: userProfile.id,
        entityName: userProfile.name,
        action: 'LOGIN',
        changes: [],
        summary: `${userProfile.name} signed in successfully with ${userProfile.role} persona`
      });

      return sendJSON(res, 200, {
        success: true,
        user: userProfile,
        token
      });
    }

    // POST /api/auth/logout - User Session Termination
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const body = await parseBody(req);
      const userName = body.name || req.headers['x-user-name'] || 'User';
      const userRole = body.role || req.headers['x-user-role'] || 'Delivery';

      recordAuditLog({
        user: userName,
        role: userRole,
        entityType: 'Authentication',
        entityId: 'SESSION-LOGOUT',
        entityName: userName,
        action: 'LOGOUT',
        changes: [],
        summary: `${userName} (${userRole}) signed out of application portal`
      });

      return sendJSON(res, 200, { success: true, message: 'Logged out successfully' });
    }

    // GET /api/stats - Core dashboard metrics with optional drill-down
    if (pathname === '/api/stats' && req.method === 'GET') {
      const data = loadData();
      const engineers = filterEngineers(data.employees, query);
      const responseStats = computeDashboardStats(engineers, data.months || [], data.projects || [], query);
      return sendJSON(res, 200, responseStats);
    }

    // GET /api/employees - Roster of Active Engineering members with query filters
    if (pathname === '/api/employees' && req.method === 'GET') {
      const data = loadData();
      const engineers = filterEngineers(data.employees, query);
      return sendJSON(res, 200, {
        total: engineers.length,
        employees: engineers
      });
    }

    // GET /api/resources - Utilization matrix endpoint (Emp Billing Overview: active & inactive engineering team)
    if (pathname === '/api/resources' && req.method === 'GET') {
      const data = loadData();
      const engTeam = data.engineeringTeam || data.employees.filter(e => e.isEngineering);
      const reqStatus = (query.status || 'all').toLowerCase();

      let filteredTeam = engTeam;
      if (reqStatus === 'active') {
        filteredTeam = engTeam.filter(e => e.isActive);
      } else if (reqStatus === 'inactive' || reqStatus === 'in-active') {
        filteredTeam = engTeam.filter(e => !e.isActive);
      }

      return sendJSON(res, 200, {
        statusLegend: {
          'I': { label: 'Interns (I)', color: '#0e7490', desc: 'Intern resource' },
          'B': { label: 'Billed (B)', color: '#10b981', desc: 'Directly billable to client' },
          'M': { label: 'Mapped (M)', color: '#8b5cf6', desc: 'Resource mapped to upcoming demand' },
          'PB': { label: 'Projected Billing (PB)', color: '#f59e0b', desc: 'Projected onboarding / committed' },
          'AD': { label: 'Accelerators Dedicated (AD)', color: '#64748b', desc: 'Dedicated to accelerators' },
          'BG': { label: 'Blue Gamma (BG)', color: '#4f46e5', desc: 'Blue Gamma accelerator project' },
          'BGS': { label: 'Blue Gamma Support (BGS)', color: '#0284c7', desc: 'Blue Gamma support' },
          'BA': { label: 'Bench + Accelerators (BA)', color: '#ea580c', desc: 'Bench working on accelerators' },
          'BH': { label: 'Bench (BH)', color: '#ef4444', desc: 'Bench capacity' }
        },
        months: data.months || [],
        resources: filteredTeam,
        allResources: engTeam,
        activeCount: engTeam.filter(e => e.isActive).length,
        inactiveCount: engTeam.filter(e => !e.isActive).length,
        totalCount: engTeam.length
      });
    }

    // GET /api/employees/:id
    if (pathname.startsWith('/api/employees/') && req.method === 'GET') {
      const empId = decodeURIComponent(pathname.replace('/api/employees/', '')).trim();
      const data = loadData();
      const emp = data.employees.find(e => e.employeeId.toLowerCase() === empId.toLowerCase()) ||
                  (data.allEmployees && data.allEmployees.find(e => e.employeeId.toLowerCase() === empId.toLowerCase()));
      if (!emp) {
        return sendJSON(res, 404, { error: `Employee ${empId} not found` });
      }
      return sendJSON(res, 200, emp);
    }

    // POST /api/employees - Feature to Add New Employee
    if (pathname === '/api/employees' && req.method === 'POST') {
      const body = await parseBody(req);
      const data = loadData();

      const firstName = (body.firstName || '').trim();
      const lastName = (body.lastName || '').trim();
      if (!firstName) {
        return sendJSON(res, 400, { error: 'First name is required.' });
      }

      // Generate or validate employee ID
      let empId = (body.employeeId || '').trim();
      if (!empId) {
        let maxNum = 135;
        const allList = (data.employees || []).concat(data.allEmployees || []);
        allList.forEach(e => {
          const m = e.employeeId.match(/B5G(\d+)/i);
          if (m) {
            const num = parseInt(m[1], 10);
            if (num > maxNum) maxNum = num;
          }
        });
        empId = `B5G${String(maxNum + 1).padStart(4, '0')}`;
      }

      const idExists = (data.employees || []).some(e => e.employeeId.toLowerCase() === empId.toLowerCase()) ||
                       (data.allEmployees || []).some(e => e.employeeId.toLowerCase() === empId.toLowerCase());
      if (idExists) {
        return sendJSON(res, 409, { error: `Employee ID "${empId}" already exists.` });
      }

      const practiceShort = body.practiceShort || 'Dev';
      let practice = 'Salesforce Development';
      if (practiceShort === 'QA') practice = 'Quality Assurance & Automation';
      else if (practiceShort === 'DevOps') practice = 'Salesforce DevOps & CI/CD';
      else if (practiceShort === 'BA') practice = 'Business Analysis';
      else if (practiceShort === 'Leadership') practice = 'Salesforce Practice Leadership';

      const resolvedAlloc = resolveEmployeeAllocationsPayload(body);
      if (resolvedAlloc.error) {
        return sendJSON(res, 400, { error: resolvedAlloc.error });
      }

      const billingStatus = resolvedAlloc.billingStatus;
      const workplace = body.workplace || (body.location === 'USA' ? 'Onsite' : 'Offshore');
      const locCity = body.location || (workplace === 'Onsite' ? 'USA' : 'Hyderabad');
      const rawLoc = workplace === 'Onsite' ? 'USA Onsite (Client Locations)' : `${locCity} Delivery Center (Offshore)`;

      // Auto-populate 16-month timeline defaults
      let monthlyCode = 'B';
      if (billingStatus === 'Billed') monthlyCode = 'X';
      else if (billingStatus === 'Mapped') monthlyCode = 'M';
      else if (billingStatus === 'Leadership') monthlyCode = 'L';

      const monthlyTimeline = {};
      (data.months || []).forEach(m => {
        monthlyTimeline[m] = body.monthlyTimeline && body.monthlyTimeline[m] ? body.monthlyTimeline[m] : monthlyCode;
      });

      // Parse certifications
      const certList = Array.isArray(body.certifications)
        ? body.certifications
        : (typeof body.certifications === 'string' && body.certifications.trim()
          ? body.certifications.split(/\r?\n|,/).map(c => c.trim()).filter(Boolean)
          : []);

      const certTracks = certList.map(c => {
        const lower = c.toLowerCase();
        let track = 'Specialist';
        if (lower.includes('architect')) track = 'Architect';
        else if (lower.includes('developer') || lower.includes('javascript') || lower.includes('omnistudio')) track = 'Developer';
        else if (lower.includes('consultant')) track = 'Consultant';
        else if (lower.includes('admin') || lower.includes('app builder')) track = 'Administrator';
        else if (lower.includes('agentforce') || lower.includes('ai')) track = 'Agentforce';
        return { name: c, track };
      });

      const rawStatus = body.status || 'Active';
      const isActive = rawStatus.toLowerCase() === 'active';

      const newEmp = {
        employeeId: empId,
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`.trim(),
        trailheadEmail: (body.trailheadEmail || '').trim(),
        email: (body.email || `${empId.toLowerCase()}@blue5green.com`).trim(),
        department: body.department || `Engineering - ${practice}`,
        dept: 'Engineering',
        designation: (body.designation || 'Software Engineer').trim(),
        team: body.team || practiceShort,
        practice,
        practiceShort,
        status: rawStatus,
        workplace,
        location: locCity,
        rawLocation: rawLoc,
        account: resolvedAlloc.account,
        projectAssignment: resolvedAlloc.projectAssignment,
        billingStatus,
        rawBillingStatus: billingStatus,
        allocations: resolvedAlloc.allocations,
        totalAllocatedPct: resolvedAlloc.totalAllocatedPct,
        empType: body.empType || 'FTE',
        contractType: body.contractType || 'SOW',
        startDate: body.startDate || '',
        endDate: body.endDate || '',
        calEndDate: body.calEndDate || '',
        budgetHours: body.budgetHours !== undefined && body.budgetHours !== null && body.budgetHours !== '' ? Number(body.budgetHours) : null,
        b5gDOJ: body.b5gDOJ || new Date().toISOString().split('T')[0],
        dor: body.dor || '',
        gender: body.gender || 'Not Specified',
        firstJobDOJ: body.firstJobDOJ || '',
        b5gDOJOld: body.b5gDOJOld || '',
        b5gExp: body.b5gExp !== undefined && body.b5gExp !== '' && body.b5gExp !== null ? Number(body.b5gExp).toFixed(1) : '0.1',
        overallExp: body.overallExp !== undefined && body.overallExp !== '' && body.overallExp !== null ? Number(body.overallExp).toFixed(1) : '3.0',
        source: body.source || 'Direct Hire',
        l1: body.l1 || '',
        l2: body.l2 || '',
        l3: body.l3 || '',
        cycle2324: body.cycle2324 || 'N/A',
        cycle2425: body.cycle2425 || 'N/A',
        plcAccess: body.plcAccess || 'Y',
        reportingTo: (body.reportingTo || 'Engineering Leadership').trim(),
        notes: (body.notes || 'Added via Web Interface').trim(),
        mappingComments: (body.mappingComments || '').trim(),
        certifications: certList,
        certCount: certList.length,
        keySkills: (body.keySkills || '').trim(),
        certTracks,
        monthlyTimeline,
        isEngineering: true,
        isActive
      };

      if (isActive) {
        data.employees.push(newEmp);
      }
      if (Array.isArray(data.allEmployees)) {
        data.allEmployees.push(newEmp);
      }
      recalculateStats(data);
      saveData(data);

      recordAuditLog({
        user: body._user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: body._role || req.headers['x-user-role'] || 'HR',
        entityType: 'Employee',
        entityId: newEmp.employeeId,
        entityName: newEmp.fullName,
        action: 'CREATE',
        changes: [
          { field: 'Status', oldValue: '', newValue: newEmp.status },
          { field: 'Designation', oldValue: '', newValue: newEmp.designation },
          { field: 'Practice', oldValue: '', newValue: newEmp.practiceShort },
          { field: 'Project Assignment', oldValue: '', newValue: newEmp.projectAssignment }
        ],
        summary: `Created new employee profile: ${newEmp.fullName} (${newEmp.employeeId})`
      });

      return sendJSON(res, 201, {
        message: 'Employee added successfully',
        employee: newEmp,
        stats: data.stats
      });
    }

    // PUT /api/employees/:id - Update an employee
    if (pathname.startsWith('/api/employees/') && req.method === 'PUT') {
      const empId = decodeURIComponent(pathname.replace('/api/employees/', '')).trim();
      const body = await parseBody(req);
      const data = loadData();

      let index = data.employees.findIndex(e => e.employeeId.toLowerCase() === empId.toLowerCase());
      let allIdx = Array.isArray(data.allEmployees)
        ? data.allEmployees.findIndex(e => e.employeeId.toLowerCase() === empId.toLowerCase())
        : -1;

      if (index === -1 && allIdx === -1) {
        return sendJSON(res, 404, { error: `Employee ${empId} not found` });
      }

      const existing = index !== -1 ? data.employees[index] : data.allEmployees[allIdx];

      const practiceShort = body.practiceShort !== undefined ? body.practiceShort : existing.practiceShort;
      let practice = existing.practice;
      if (practiceShort === 'Dev') practice = 'Salesforce Development';
      else if (practiceShort === 'QA') practice = 'Quality Assurance & Automation';
      else if (practiceShort === 'DevOps') practice = 'Salesforce DevOps & CI/CD';
      else if (practiceShort === 'BA') practice = 'Business Analysis';
      else if (practiceShort === 'Leadership') practice = 'Salesforce Practice Leadership';

      let certList = existing.certifications || [];
      if (body.certifications !== undefined) {
        certList = Array.isArray(body.certifications)
          ? body.certifications
          : (typeof body.certifications === 'string' && body.certifications.trim()
            ? body.certifications.split(/\r?\n|,/).map(c => c.trim()).filter(Boolean)
            : []);
      }

      const certTracks = certList.map(c => {
        const lower = c.toLowerCase();
        let track = 'Specialist';
        if (lower.includes('architect')) track = 'Architect';
        else if (lower.includes('developer') || lower.includes('javascript') || lower.includes('omnistudio')) track = 'Developer';
        else if (lower.includes('consultant')) track = 'Consultant';
        else if (lower.includes('admin') || lower.includes('app builder')) track = 'Administrator';
        else if (lower.includes('agentforce') || lower.includes('ai')) track = 'Agentforce';
        return { name: c, track };
      });

      const resolvedAlloc = resolveEmployeeAllocationsPayload(body, existing);
      if (resolvedAlloc.error) {
        return sendJSON(res, 400, { error: resolvedAlloc.error });
      }

      const rawStatus = body.status !== undefined ? body.status : (existing.status || 'Active');
      const isActive = rawStatus.toLowerCase() === 'active';

      const updated = {
        ...existing,
        ...body,
        employeeId: existing.employeeId, // preserve ID
        account: resolvedAlloc.account,
        projectAssignment: resolvedAlloc.projectAssignment,
        billingStatus: resolvedAlloc.billingStatus,
        rawBillingStatus: resolvedAlloc.billingStatus,
        allocations: resolvedAlloc.allocations,
        totalAllocatedPct: resolvedAlloc.totalAllocatedPct,
        status: rawStatus,
        isActive,
        practice,
        practiceShort,
        certifications: certList,
        certCount: certList.length,
        certTracks,
        isEngineering: existing.isEngineering !== undefined ? existing.isEngineering : true
      };

      if (body.firstName !== undefined || body.lastName !== undefined) {
        const fn = body.firstName !== undefined ? body.firstName : existing.firstName;
        const ln = body.lastName !== undefined ? body.lastName : existing.lastName;
        updated.fullName = `${fn} ${ln}`.trim();
      }

      // Handle active list synchronization
      if (index !== -1) {
        if (!isActive) {
          // Relieved or inactive: remove from active engineering roster
          data.employees.splice(index, 1);
        } else {
          data.employees[index] = updated;
        }
      } else if (isActive && updated.isEngineering) {
        // Was inactive or outside active engineering, now active: add to active list
        data.employees.push(updated);
      }

      // Handle master allEmployees list synchronization
      if (allIdx !== -1) {
        data.allEmployees[allIdx] = updated;
      } else if (Array.isArray(data.allEmployees)) {
        data.allEmployees.push(updated);
      }

      recalculateStats(data);
      saveData(data);

      // Audit trail tracking
      const changes = [];
      const trackedFields = [
        'firstName', 'lastName', 'designation', 'practiceShort', 'status',
        'location', 'workplace', 'account', 'projectAssignment', 'billingStatus', 'totalAllocatedPct',
        'contractType', 'startDate', 'endDate', 'calEndDate', 'budgetHours',
        'b5gDOJ', 'dor', 'overallExp', 'reportingTo', 'plcAccess', 'mappingComments', 'notes'
      ];
      trackedFields.forEach(f => {
        const oldVal = String(existing[f] !== undefined && existing[f] !== null ? existing[f] : '');
        const newVal = String(updated[f] !== undefined && updated[f] !== null ? updated[f] : '');
        if (oldVal !== newVal) {
          changes.push({ field: f, oldValue: oldVal, newValue: newVal });
        }
      });
      const formatAllocList = list => (Array.isArray(list) ? list : [])
        .map(a => `${a.account} > ${a.projectAssignment} (${a.allocationPct}% ${a.billingStatus})`).join('; ');
      if (JSON.stringify(existing.allocations || []) !== JSON.stringify(updated.allocations || [])) {
        changes.push({
          field: 'allocations',
          oldValue: formatAllocList(existing.allocations),
          newValue: formatAllocList(updated.allocations)
        });
      }
      if (body.certifications !== undefined && JSON.stringify(existing.certifications || []) !== JSON.stringify(updated.certifications || [])) {
        changes.push({ field: 'certifications', oldValue: (existing.certifications || []).join(', '), newValue: (updated.certifications || []).join(', ') });
      }

      recordAuditLog({
        user: body._user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: body._role || req.headers['x-user-role'] || 'Delivery',
        entityType: 'Employee',
        entityId: existing.employeeId,
        entityName: updated.fullName,
        action: 'UPDATE',
        changes,
        summary: changes.length > 0
          ? `Updated ${changes.map(c => c.field).join(', ')} on ${updated.fullName}`
          : `Profile details verified for ${updated.fullName}`
      });

      return sendJSON(res, 200, {
        message: 'Employee updated successfully',
        employee: updated,
        stats: data.stats
      });
    }

    // GET /api/projects - Projects Repository
    if (pathname === '/api/projects' && req.method === 'GET') {
      const data = loadData();
      const allProjects = data.projects || [];
      const statusFilter = (query.status || 'All').toLowerCase();
      let filteredProjects = allProjects;
      if (statusFilter !== 'all') {
        filteredProjects = allProjects.filter(p => (p.status || '').toLowerCase() === statusFilter);
      }
      return sendJSON(res, 200, {
        total: allProjects.length,
        activeCount: allProjects.filter(p => (p.status || '').toLowerCase() === 'active').length,
        reviewCount: allProjects.filter(p => (p.status || '').toLowerCase() === 'review').length,
        closedCount: allProjects.filter(p => (p.status || '').toLowerCase() === 'closed').length,
        projects: filteredProjects
      });
    }

    // POST /api/projects - Create new Account / Project record
    if (pathname === '/api/projects' && req.method === 'POST') {
      const body = await parseBody(req);
      const data = loadData();
      if (!data.projects) data.projects = [];

      const account = (body.account || '').trim();
      const projectName = (body.projectName || '').trim();
      if (!account || !projectName) {
        return sendJSON(res, 400, { error: 'Account and Project Name are required.' });
      }

      const maxNum = data.projects.reduce((max, p) => {
        const m = String(p.id || '').match(/(\d+)$/);
        return m ? Math.max(max, parseInt(m[1], 10)) : max;
      }, 0);
      const newId = `PROJ-${String(maxNum + 1).padStart(3, '0')}`;

      const fteCount = Math.max(0, parseInt(body.fteCount, 10) || 0);
      const consultantCount = Math.max(0, parseInt(body.consultantCount, 10) || 0);
      const remarksVal = (body.remarks !== undefined ? body.remarks : body.notes || '').trim();

      const newProject = {
        id: newId,
        account,
        projectName,
        projectManager: (body.projectManager || 'Balaji G / Rajesh Vedula').trim(),
        status: (body.status || 'Active').trim(),
        startDate: (body.startDate || '').trim(),
        endDate: (body.endDate || '').trim(),
        calEndDate: (body.calEndDate || body.endDate || '').trim(),
        contractType: (body.contractType || 'SOW').trim(),
        billingGroup: (body.billingGroup || 'OpEx').trim(),
        billingType: (body.billingType || 'Billed').trim(),
        fteCount,
        consultantCount,
        totalHeadcount: fteCount + consultantCount,
        industryVertical: (body.industryVertical || '').trim(),
        implementationDetails: (body.implementationDetails || '').trim(),
        technologyStack: (body.technologyStack || '').trim(),
        valueAdd: (body.valueAdd || '').trim(),
        remarks: remarksVal,
        notes: remarksVal,
        resources: []
      };

      data.projects.push(newProject);
      saveData(data);

      recordAuditLog({
        user: body._user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: body._role || req.headers['x-user-role'] || 'Delivery',
        entityType: 'Project',
        entityId: newProject.id,
        entityName: `${newProject.account} / ${newProject.projectName}`,
        action: 'CREATE',
        changes: [
          { field: 'account', oldValue: '', newValue: newProject.account },
          { field: 'projectName', oldValue: '', newValue: newProject.projectName },
          { field: 'status', oldValue: '', newValue: newProject.status }
        ],
        summary: `Created new project ${newProject.projectName} under ${newProject.account}`
      });

      return sendJSON(res, 201, {
        message: 'Account / Project created successfully',
        project: newProject,
        activeCount: data.projects.filter(p => (p.status || '').toLowerCase() === 'active').length,
        reviewCount: data.projects.filter(p => (p.status || '').toLowerCase() === 'review').length,
        closedCount: data.projects.filter(p => (p.status || '').toLowerCase() === 'closed').length
      });
    }

    // PUT /api/projects/:id - Update all account/project fields, status and notes
    if (pathname.startsWith('/api/projects/') && req.method === 'PUT') {
      const projId = decodeURIComponent(pathname.replace('/api/projects/', '')).trim();
      const body = await parseBody(req);
      const data = loadData();

      const projIdx = (data.projects || []).findIndex(p => p.id.toLowerCase() === projId.toLowerCase());
      if (projIdx === -1) {
        return sendJSON(res, 404, { error: `Project ${projId} not found` });
      }

      const existing = data.projects[projIdx];
      const validStatuses = ['Active', 'Review', 'Closed', 'Pipeline'];
      const rawStatus = body.status ? body.status.trim() : existing.status;
      const status = validStatuses.find(s => s.toLowerCase() === rawStatus.toLowerCase()) || rawStatus;

      const { _user, _role, ...cleanBody } = body;
      const fteCount = body.fteCount !== undefined ? Math.max(0, parseInt(body.fteCount, 10) || 0) : (existing.fteCount || 0);
      const consultantCount = body.consultantCount !== undefined ? Math.max(0, parseInt(body.consultantCount, 10) || 0) : (existing.consultantCount || 0);
      const remarksVal = body.remarks !== undefined ? body.remarks.trim() : (body.notes !== undefined ? body.notes.trim() : (existing.remarks || existing.notes || ''));

      const updated = {
        ...existing,
        ...cleanBody,
        id: existing.id,
        account: body.account !== undefined ? body.account.trim() : existing.account,
        projectName: body.projectName !== undefined ? body.projectName.trim() : existing.projectName,
        projectManager: body.projectManager !== undefined ? body.projectManager.trim() : (existing.projectManager || ''),
        status,
        contractType: body.contractType !== undefined ? body.contractType.trim() : (existing.contractType || 'SOW'),
        billingGroup: body.billingGroup !== undefined ? body.billingGroup.trim() : (existing.billingGroup || 'OpEx'),
        billingType: body.billingType !== undefined ? body.billingType.trim() : (existing.billingType || 'Billed'),
        startDate: body.startDate !== undefined ? body.startDate.trim() : (existing.startDate || ''),
        endDate: body.endDate !== undefined ? body.endDate.trim() : (existing.endDate || ''),
        calEndDate: body.calEndDate !== undefined ? body.calEndDate.trim() : (existing.calEndDate || ''),
        fteCount,
        consultantCount,
        totalHeadcount: fteCount + consultantCount,
        industryVertical: body.industryVertical !== undefined ? body.industryVertical.trim() : (existing.industryVertical || ''),
        technologyStack: body.technologyStack !== undefined ? body.technologyStack.trim() : (existing.technologyStack || ''),
        implementationDetails: body.implementationDetails !== undefined ? body.implementationDetails.trim() : (existing.implementationDetails || ''),
        valueAdd: body.valueAdd !== undefined ? body.valueAdd.trim() : (existing.valueAdd || ''),
        remarks: remarksVal,
        notes: remarksVal
      };

      data.projects[projIdx] = updated;
      saveData(data);

      const trackedFields = [
        'account', 'projectName', 'status', 'projectManager',
        'contractType', 'billingGroup', 'billingType',
        'startDate', 'endDate', 'calEndDate',
        'fteCount', 'consultantCount', 'industryVertical',
        'technologyStack', 'implementationDetails', 'valueAdd', 'notes'
      ];
      const projChanges = trackedFields.reduce((acc, f) => {
        const oldV = existing[f] !== undefined && existing[f] !== null ? String(existing[f]) : '';
        const newV = updated[f] !== undefined && updated[f] !== null ? String(updated[f]) : '';
        if (oldV !== newV) {
          acc.push({ field: f, oldValue: oldV, newValue: newV });
        }
        return acc;
      }, []);

      recordAuditLog({
        user: _user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: _role || req.headers['x-user-role'] || 'Delivery',
        entityType: 'Project',
        entityId: updated.id,
        entityName: `${updated.account} / ${updated.projectName}`,
        action: existing.status !== updated.status ? 'STATUS_CHANGE' : 'UPDATE',
        changes: projChanges,
        summary: `Updated project ${updated.projectName} (${updated.account}) — ${projChanges.length || 0} field(s) updated`
      });

      return sendJSON(res, 200, {
        message: 'Project updated successfully',
        project: updated,
        activeCount: data.projects.filter(p => (p.status || '').toLowerCase() === 'active').length,
        reviewCount: data.projects.filter(p => (p.status || '').toLowerCase() === 'review').length,
        closedCount: data.projects.filter(p => (p.status || '').toLowerCase() === 'closed').length
      });
    }

    // GET /api/certifications - B5G Cert Matrix (Live) active, inactive, contractors
    if (pathname === '/api/certifications' && req.method === 'GET') {
      const data = loadData();
      const certs = data.certifications || [];
      const categoryFilter = (query.category || 'All').toLowerCase();
      let filtered = certs;
      if (categoryFilter !== 'all') {
        filtered = certs.filter(c => (c.category || '').toLowerCase().includes(categoryFilter));
      }
      return sendJSON(res, 200, {
        total: certs.length,
        certifications: filtered
      });
    }

    // GET /api/hiring - Hiring Pipeline & Funnel Analytics
    if (pathname === '/api/hiring' && req.method === 'GET') {
      if (fs.existsSync(HIRING_FILE)) {
        const hiringData = normalizeHiringPayload(JSON.parse(fs.readFileSync(HIRING_FILE, 'utf-8')));
        return sendJSON(res, 200, hiringData);
      }
      return sendJSON(res, 404, { error: 'Hiring data not found' });
    }

    // PUT /api/hiring - Update Hiring Requisitions & Candidates
    if (pathname === '/api/hiring' && req.method === 'PUT') {
      const body = await parseBody(req);
      let currentData = {};
      if (fs.existsSync(HIRING_FILE)) {
        currentData = JSON.parse(fs.readFileSync(HIRING_FILE, 'utf-8'));
      }
      const { _user, _role, ...cleanBody } = body;
      const mergedData = {
        ...currentData,
        ...cleanBody,
        meta: {
          ...(currentData.meta || {}),
          ...(cleanBody.meta || {}),
          lastUpdated: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        }
      };
      delete mergedData._user;
      delete mergedData._role;
      const updatedData = normalizeHiringPayload(mergedData);
      fs.writeFileSync(HIRING_FILE, JSON.stringify(updatedData, null, 2), 'utf-8');

      recordAuditLog({
        user: _user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: _role || req.headers['x-user-role'] || 'HR',
        entityType: 'Hiring Requisition',
        entityId: 'HIRING-PIPELINE',
        entityName: 'Hiring Profiles',
        action: 'UPDATE',
        changes: [
          { field: 'Requisitions Count', oldValue: String((currentData.requisitions || []).length), newValue: String((updatedData.requisitions || []).length) }
        ],
        summary: `Hiring profiles and candidate records updated by ${_role || 'HR'}`
      });

      return sendJSON(res, 200, {
        message: 'Hiring pipeline data updated successfully',
        hiring: updatedData
      });
    }

    // GET /api/audit-logs - Audit Framework History
    if (pathname === '/api/audit-logs' && req.method === 'GET') {
      let logs = loadAuditLogs();
      if (query.role && query.role !== 'All') {
        logs = logs.filter(l => (l.role || '').toLowerCase() === query.role.toLowerCase());
      }
      if (query.entity && query.entity !== 'All') {
        logs = logs.filter(l => (l.entityType || '').toLowerCase() === query.entity.toLowerCase());
      }
      if (query.search) {
        const s = query.search.toLowerCase();
        logs = logs.filter(l =>
          (l.user && l.user.toLowerCase().includes(s)) ||
          (l.entityName && l.entityName.toLowerCase().includes(s)) ||
          (l.entityId && l.entityId.toLowerCase().includes(s)) ||
          (l.summary && l.summary.toLowerCase().includes(s))
        );
      }
      return sendJSON(res, 200, {
        total: logs.length,
        logs
      });
    }

    // POST /api/audit-logs - Manual Audit Entry
    if (pathname === '/api/audit-logs' && req.method === 'POST') {
      const body = await parseBody(req);
      const entry = recordAuditLog(body);
      return sendJSON(res, 201, entry);
    }

    // GET /api/notes - Active Engineer Dashboard Notes
    if (pathname === '/api/notes' && req.method === 'GET') {
      if (fs.existsSync(NOTES_FILE)) {
        const notesData = JSON.parse(fs.readFileSync(NOTES_FILE, 'utf-8'));
        return sendJSON(res, 200, notesData);
      }
      return sendJSON(res, 200, {
        contentHtml: '',
        lastUpdated: '',
        lastAuthor: 'Rajesh Vedula',
        lastRole: 'Delivery'
      });
    }

    // POST /api/notes - Save Active Engineer Dashboard Notes
    if (pathname === '/api/notes' && req.method === 'POST') {
      const body = await parseBody(req);
      const notesData = {
        contentHtml: body.contentHtml || '',
        lastUpdated: new Date().toISOString(),
        lastAuthor: body.user || req.headers['x-user-name'] || 'Rajesh Vedula',
        lastRole: body.role || req.headers['x-user-role'] || 'Delivery'
      };
      fs.writeFileSync(NOTES_FILE, JSON.stringify(notesData, null, 2), 'utf-8');

      recordAuditLog({
        user: notesData.lastAuthor,
        role: notesData.lastRole,
        entityType: 'Dashboard Notes',
        entityId: 'NOTES-MAIN',
        entityName: 'Active Engineer Dashboard Notes',
        action: 'UPDATE',
        changes: [{ field: 'contentHtml', oldValue: '...', newValue: 'Saved rich text notes' }],
        summary: `Dashboard Notes updated by ${notesData.lastAuthor} (${notesData.lastRole})`
      });

      return sendJSON(res, 200, {
        message: 'Dashboard notes saved successfully',
        notes: notesData
      });
    }

    // ================= TIMESHEET & RECONCILIATION API =================

    // GET /api/timesheets - Fetch periods, raw entries & live Planned vs Actual reconciliation
    if (pathname === '/api/timesheets' && req.method === 'GET') {
      const data = loadData();
      const tsData = loadTimesheets();
      const reqPeriod = (query.period || tsData.periods[0].period || '').trim();
      let periodObj = tsData.periods.find(p => p.period === reqPeriod);
      if (!periodObj) {
        periodObj = tsData.periods[0];
      }

      const reconciliation = computeTimesheetReconciliation(data.employees || [], periodObj);
      return sendJSON(res, 200, {
        periods: tsData.periods.map(p => ({
          period: p.period,
          label: p.label || formatPeriodLabel(p.period),
          standardHours: p.standardHours || 168,
          entryCount: Array.isArray(p.entries) ? p.entries.length : 0
        })),
        activePeriod: {
          period: periodObj.period,
          label: periodObj.label || formatPeriodLabel(periodObj.period),
          standardHours: periodObj.standardHours || 168,
          entries: periodObj.entries || []
        },
        reconciliation,
        lastUpdated: tsData.lastUpdated
      });
    }

    // GET /api/timesheets/template - Download blank or prefilled Excel (.xlsx) or CSV template
    if (pathname === '/api/timesheets/template' && req.method === 'GET') {
      const format = (query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
      const prefill = query.prefill !== '0';
      const tsData = loadTimesheets();
      const periodId = (query.period || tsData.periods[0].period || getDefaultPeriodId()).trim();
      const data = loadData();
      const activeEngs = (data.employees || []).filter(e => e.isActive && e.isEngineering && !isLeadership(e));

      let rows = [];
      if (prefill) {
        activeEngs.forEach(emp => {
          normalizeEmployeeAllocations(emp).forEach(alloc => {
            rows.push({
              Period: periodId,
              'Employee ID': emp.employeeId,
              'Employee Name': emp.fullName,
              Account: alloc.account,
              'Project Assignment': alloc.projectAssignment,
              'Planned %': alloc.allocationPct,
              'Billing Status': alloc.billingStatus,
              'Billable Hours': 0,
              'Non-Billable Hours': 0,
              'PTO / Holiday Hours': 0,
              Notes: ''
            });
          });
        });
      } else {
        rows = [
          {
            Period: periodId,
            'Employee ID': 'B5G0001',
            'Employee Name': 'Sample Employee',
            Account: 'Oregon',
            'Project Assignment': 'Oregon',
            'Planned %': 60,
            'Billing Status': 'Billed',
            'Billable Hours': 96,
            'Non-Billable Hours': 0,
            'PTO / Holiday Hours': 8,
            Notes: 'Primary SOW project hours'
          },
          {
            Period: periodId,
            'Employee ID': 'B5G0001',
            'Employee Name': 'Sample Employee',
            Account: 'LUWA',
            'Project Assignment': 'LUWA',
            'Planned %': 40,
            'Billing Status': 'Mapped',
            'Billable Hours': 64,
            'Non-Billable Hours': 0,
            'PTO / Holiday Hours': 0,
            Notes: 'Secondary split project hours'
          }
        ];
      }

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 11 }, { wch: 13 }, { wch: 24 }, { wch: 16 }, { wch: 24 },
        { wch: 11 }, { wch: 15 }, { wch: 15 }, { wch: 18 }, { wch: 19 }, { wch: 28 }
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Timesheet Upload');

      if (format === 'csv') {
        const csv = XLSX.utils.sheet_to_csv(ws);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="b5g-timesheet-template-${prefill ? periodId : 'sample'}.csv"`
        });
        return res.end(csv);
      }

      const guideRows = [
        { Column: 'Period', Required: 'Recommended', Description: 'Month in YYYY-MM format (e.g. 2026-12). Uses selected period if blank.' },
        { Column: 'Employee ID', Required: 'Yes', Description: 'Must match Employee ID in portal (e.g. B5G0001, US005).' },
        { Column: 'Employee Name', Required: 'Reference', Description: 'Optional display name for readability.' },
        { Column: 'Account', Required: 'Yes', Description: 'Client account name (e.g. PGIM, Cognizant, Oregon, Bench).' },
        { Column: 'Project Assignment', Required: 'Yes', Description: 'Project name matching assignment (multiple rows allowed per split project).' },
        { Column: 'Billable Hours', Required: 'Yes', Description: 'Total client-billable hours logged for this project in the period.' },
        { Column: 'Non-Billable Hours', Required: 'Optional', Description: 'Internal, shadow, or bench hours logged on this project/account.' },
        { Column: 'PTO / Holiday Hours', Required: 'Optional', Description: 'Approved leave or holiday hours; reduces available baseline before variance check.' },
        { Column: 'Notes', Required: 'Optional', Description: 'Comments or variance explanation shown in Reconciliation table.' }
      ];
      const guideWs = XLSX.utils.json_to_sheet(guideRows);
      guideWs['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 70 }];
      XLSX.utils.book_append_sheet(wb, guideWs, 'Instructions & Legend');

      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="b5g-timesheet-template-${prefill ? periodId : 'sample'}.xlsx"`
      });
      return res.end(buf);
    }

    // GET /api/timesheets/export - Export live Reconciliation Variance Report (.xlsx or .csv)
    if (pathname === '/api/timesheets/export' && req.method === 'GET') {
      const format = (query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
      const data = loadData();
      const tsData = loadTimesheets();
      const reqPeriod = (query.period || tsData.periods[0].period || '').trim();
      const periodObj = tsData.periods.find(p => p.period === reqPeriod) || tsData.periods[0];
      const recon = computeTimesheetReconciliation(data.employees || [], periodObj);

      const varianceRows = recon.rows.map(r => ({
        Period: recon.period,
        'Employee ID': r.employeeId,
        'Employee Name': r.fullName,
        Practice: r.practiceShort,
        Account: r.account,
        'Project Assignment': r.projectAssignment,
        'Billing Status': r.billingStatus,
        'Planned %': r.plannedPct,
        'Effective Avail Hrs': r.effectiveAvailHours,
        'Planned Hrs': r.plannedHours,
        'Logged Billable Hrs': r.loggedBillableHours,
        'Logged Non-Billable Hrs': r.loggedNonBillableHours,
        'PTO / Holiday Hrs': r.ptoHours,
        'Total Logged Hrs': r.loggedTotalHours,
        'Actual %': r.actualPct,
        'Variance Hrs': r.varianceHours,
        'Variance %': r.variancePct,
        'Reconciliation Flag': r.reconcileStatus,
        Notes: r.notes || ''
      }));

      const wb = XLSX.utils.book_new();
      const varWs = XLSX.utils.json_to_sheet(varianceRows);
      varWs['!cols'] = [
        { wch: 10 }, { wch: 13 }, { wch: 24 }, { wch: 10 }, { wch: 16 }, { wch: 24 },
        { wch: 14 }, { wch: 11 }, { wch: 17 }, { wch: 12 }, { wch: 18 }, { wch: 22 },
        { wch: 17 }, { wch: 16 }, { wch: 11 }, { wch: 13 }, { wch: 12 }, { wch: 20 }, { wch: 30 }
      ];

      if (format === 'csv') {
        const csv = XLSX.utils.sheet_to_csv(varWs);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="b5g-reconciliation-${recon.period}.csv"`
        });
        return res.end(csv);
      }

      const kpiSheetRows = [
        { Metric: 'Period', Value: `${recon.label} (${recon.period})` },
        { Metric: 'Standard Period Hours', Value: recon.standardHours },
        { Metric: 'Planned Billable Hours', Value: recon.summary.plannedBilledHours },
        { Metric: 'Planned Mapped Hours', Value: recon.summary.plannedMappedHours },
        { Metric: 'Actual Billable Hours', Value: recon.summary.actualBillableHours },
        { Metric: 'Actual Non-Billable Hours', Value: recon.summary.actualNonBillableHours },
        { Metric: 'Total PTO / Holiday Hours', Value: recon.summary.totalPtoHours },
        { Metric: 'Billable Realization %', Value: `${recon.summary.realizationPct}%` },
        { Metric: 'Net Variance Hours', Value: recon.summary.netVarianceHours },
        { Metric: 'Matched Rows', Value: recon.summary.exceptionCounts.matched },
        { Metric: 'Over-Allocated Rows', Value: recon.summary.exceptionCounts.overAllocated },
        { Metric: 'Under-Utilized Rows', Value: recon.summary.exceptionCounts.underUtilized },
        { Metric: 'Unmapped Project Rows', Value: recon.summary.exceptionCounts.unmapped },
        { Metric: 'Missing Timesheet Rows', Value: recon.summary.exceptionCounts.missing }
      ];
      const summaryWs = XLSX.utils.json_to_sheet(kpiSheetRows);
      summaryWs['!cols'] = [{ wch: 30 }, { wch: 24 }];

      XLSX.utils.book_append_sheet(wb, summaryWs, 'KPI Summary');
      XLSX.utils.book_append_sheet(wb, varWs, 'Reconciliation Variance');
      const rawWs = XLSX.utils.json_to_sheet(periodObj.entries || []);
      XLSX.utils.book_append_sheet(wb, rawWs, 'Raw Timesheet Entries');

      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="b5g-reconciliation-${recon.period}.xlsx"`
      });
      return res.end(buf);
    }

    // PUT /api/timesheets/period - Create period or update standardHours
    if (pathname === '/api/timesheets/period' && req.method === 'PUT') {
      const body = await parseBody(req);
      const periodId = String(body.period || '').trim();
      if (!periodId) {
        return sendJSON(res, 400, { error: 'Period ID (e.g. 2026-12) is required.' });
      }
      const standardHours = Math.max(1, roundCapPct(Number(body.standardHours) || 168));
      const label = (body.label || formatPeriodLabel(periodId)).trim();

      const tsData = loadTimesheets();
      let periodObj = tsData.periods.find(p => p.period === periodId);
      if (!periodObj) {
        periodObj = { period: periodId, label, standardHours, entries: [] };
        tsData.periods.unshift(periodObj);
        tsData.periods.sort((a, b) => b.period.localeCompare(a.period));
      } else {
        periodObj.standardHours = standardHours;
        if (body.label) periodObj.label = label;
      }

      saveTimesheets(tsData);
      const data = loadData();
      const reconciliation = computeTimesheetReconciliation(data.employees || [], periodObj);
      return sendJSON(res, 200, { message: 'Period updated successfully', period: periodObj, reconciliation });
    }

    // POST /api/timesheets/entry - Add or update manual timesheet entry
    if (pathname === '/api/timesheets/entry' && req.method === 'POST') {
      const body = await parseBody(req);
      const periodId = String(body.period || getDefaultPeriodId()).trim();
      const employeeId = String(body.employeeId || '').trim();
      if (!employeeId) {
        return sendJSON(res, 400, { error: 'Employee ID is required.' });
      }

      const data = loadData();
      const emp = (data.employees || []).find(e => e.employeeId.toLowerCase() === employeeId.toLowerCase()) ||
                  (data.allEmployees || []).find(e => e.employeeId.toLowerCase() === employeeId.toLowerCase());

      const tsData = loadTimesheets();
      let periodObj = tsData.periods.find(p => p.period === periodId);
      if (!periodObj) {
        periodObj = { period: periodId, label: formatPeriodLabel(periodId), standardHours: 168, entries: [] };
        tsData.periods.unshift(periodObj);
      }

      const account = String(body.account || 'Bench').trim();
      const projectAssignment = String(body.projectAssignment || account || 'Bench / Unassigned').trim();
      const billableHours = Math.max(0, roundCapPct(Number(body.billableHours) || 0));
      const nonBillableHours = Math.max(0, roundCapPct(Number(body.nonBillableHours) || 0));
      const ptoHours = Math.max(0, roundCapPct(Number(body.ptoHours) || 0));
      const notes = String(body.notes || '').trim();

      const normProj = normalizeTsProjKey(projectAssignment);
      const existingIdx = periodObj.entries.findIndex(e =>
        e.employeeId.toLowerCase() === employeeId.toLowerCase() &&
        normalizeTsProjKey(e.projectAssignment) === normProj
      );

      const entryObj = {
        id: existingIdx !== -1 ? periodObj.entries[existingIdx].id : `TS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        employeeId: emp ? emp.employeeId : employeeId,
        employeeName: emp ? emp.fullName : (body.employeeName || employeeId),
        account,
        projectAssignment,
        billableHours,
        nonBillableHours,
        ptoHours,
        notes
      };

      if (existingIdx !== -1 && body.mode !== 'append') {
        periodObj.entries[existingIdx] = entryObj;
      } else {
        periodObj.entries.push(entryObj);
      }

      saveTimesheets(tsData);
      recordAuditLog({
        user: body._user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: body._role || req.headers['x-user-role'] || 'Delivery',
        entityType: 'Timesheet',
        entityId: `${periodId}-${entryObj.employeeId}`,
        entityName: `${entryObj.employeeName} (${projectAssignment})`,
        action: existingIdx !== -1 ? 'UPDATE' : 'CREATE',
        changes: [
          { field: 'billableHours', oldValue: '', newValue: String(billableHours) },
          { field: 'nonBillableHours', oldValue: '', newValue: String(nonBillableHours) },
          { field: 'ptoHours', oldValue: '', newValue: String(ptoHours) }
        ],
        summary: `Logged timesheet for ${entryObj.employeeName} on ${account} > ${projectAssignment} (${periodId})`
      });

      const reconciliation = computeTimesheetReconciliation(data.employees || [], periodObj);
      return sendJSON(res, 200, { message: 'Timesheet entry saved', entry: entryObj, reconciliation });
    }

    // POST /api/timesheets/import - Parse uploaded .xlsx or .csv timesheet file
    if (pathname === '/api/timesheets/import' && req.method === 'POST') {
      const body = await parseBody(req);
      if (!body.fileBase64) {
        return sendJSON(res, 400, { error: 'No spreadsheet or CSV file payload provided.' });
      }

      const defaultPeriod = String(body.period || getDefaultPeriodId()).trim();
      const replaceExisting = !!body.replaceExisting;
      const buf = Buffer.from(body.fileBase64, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        return sendJSON(res, 400, { error: 'Uploaded workbook contains no sheets.' });
      }

      const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
      if (!Array.isArray(rawRows) || rawRows.length === 0) {
        return sendJSON(res, 400, { error: 'Uploaded file contains no data rows.' });
      }

      const pickField = (row, candidates) => {
        const keys = Object.keys(row);
        for (const c of candidates) {
          const found = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === c.toLowerCase().replace(/[^a-z0-9]/g, ''));
          if (found !== undefined && row[found] !== '') return row[found];
        }
        return '';
      };

      const data = loadData();
      const tsData = loadTimesheets();
      const empLookup = new Map();
      (data.allEmployees || data.employees || []).forEach(e => {
        empLookup.set(String(e.employeeId || '').trim().toLowerCase(), e);
      });

      const targetPeriods = new Set();
      let importedCount = 0;
      let skippedCount = 0;

      if (replaceExisting) {
        let pObj = tsData.periods.find(p => p.period === defaultPeriod);
        if (!pObj) {
          pObj = { period: defaultPeriod, label: formatPeriodLabel(defaultPeriod), standardHours: Number(body.standardHours) || 168, entries: [] };
          tsData.periods.unshift(pObj);
        } else {
          pObj.entries = [];
        }
      }

      rawRows.forEach((raw, idx) => {
        const empIdRaw = String(pickField(raw, ['Employee ID', 'Emp ID', 'EmpId', 'ID'])).trim();
        if (!empIdRaw) {
          skippedCount++;
          return;
        }
        const periodId = String(pickField(raw, ['Period', 'Month']) || defaultPeriod).trim();
        const emp = empLookup.get(empIdRaw.toLowerCase());
        const empName = String(pickField(raw, ['Employee Name', 'Name', 'Resource']) || (emp ? emp.fullName : empIdRaw)).trim();
        const account = String(pickField(raw, ['Account', 'Client', 'Account / Client']) || (emp ? emp.account : 'Bench')).trim();
        const projectAssignment = String(pickField(raw, ['Project Assignment', 'Project', 'Project Name']) || account || 'Bench / Unassigned').trim();

        const billVal = pickField(raw, ['Billable Hours', 'Billable Hrs', 'Billable', 'Hours']);
        const nonBillVal = pickField(raw, ['Non-Billable Hours', 'NonBillable Hours', 'Non-Billable Hrs', 'Internal Hours', 'Bench Hours']);
        const ptoVal = pickField(raw, ['PTO / Holiday Hours', 'PTO Hours', 'PTO', 'Leave Hours', 'Holiday Hours']);
        const notes = String(pickField(raw, ['Notes', 'Remarks', 'Comments'])).trim();

        const billableHours = Math.max(0, roundCapPct(Number(billVal) || 0));
        const nonBillableHours = Math.max(0, roundCapPct(Number(nonBillVal) || 0));
        const ptoHours = Math.max(0, roundCapPct(Number(ptoVal) || 0));

        if (billableHours === 0 && nonBillableHours === 0 && ptoHours === 0) {
          skippedCount++;
          return;
        }

        let pObj = tsData.periods.find(p => p.period === periodId);
        if (!pObj) {
          pObj = { period: periodId, label: formatPeriodLabel(periodId), standardHours: Number(body.standardHours) || 168, entries: [] };
          tsData.periods.unshift(pObj);
        }

        const normProj = normalizeTsProjKey(projectAssignment);
        const existingIdx = pObj.entries.findIndex(e =>
          e.employeeId.toLowerCase() === empIdRaw.toLowerCase() &&
          normalizeTsProjKey(e.projectAssignment) === normProj
        );

        const newEntry = {
          id: existingIdx !== -1 ? pObj.entries[existingIdx].id : `TS-${Date.now()}-${idx}`,
          employeeId: emp ? emp.employeeId : empIdRaw,
          employeeName: emp ? emp.fullName : empName,
          account,
          projectAssignment,
          billableHours,
          nonBillableHours,
          ptoHours,
          notes
        };

        if (existingIdx !== -1) {
          pObj.entries[existingIdx] = newEntry;
        } else {
          pObj.entries.push(newEntry);
        }
        targetPeriods.add(periodId);
        importedCount++;
      });

      tsData.periods.sort((a, b) => b.period.localeCompare(a.period));
      saveTimesheets(tsData);

      recordAuditLog({
        user: body._user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: body._role || req.headers['x-user-role'] || 'Delivery',
        entityType: 'Timesheet Import',
        entityId: defaultPeriod,
        entityName: body.fileName || 'Timesheet Upload',
        action: 'IMPORT',
        changes: [
          { field: 'importedRows', oldValue: '0', newValue: String(importedCount) },
          { field: 'replaceExisting', oldValue: '', newValue: String(replaceExisting) }
        ],
        summary: `Imported ${importedCount} timesheet row(s) from ${body.fileName || 'file'} (${defaultPeriod})`
      });

      const activePeriodObj = tsData.periods.find(p => p.period === (Array.from(targetPeriods)[0] || defaultPeriod)) || tsData.periods[0];
      const reconciliation = computeTimesheetReconciliation(data.employees || [], activePeriodObj);

      return sendJSON(res, 200, {
        message: `Imported ${importedCount} row(s) (${skippedCount} blank/zero row(s) skipped).`,
        importedCount,
        skippedCount,
        period: activePeriodObj.period,
        reconciliation
      });
    }

    // POST /api/timesheets/reconcile-sync - Sync an unmapped or variance project back into Employee allocations
    if (pathname === '/api/timesheets/reconcile-sync' && req.method === 'POST') {
      const body = await parseBody(req);
      const empId = String(body.employeeId || '').trim();
      const account = String(body.account || '').trim();
      const projectAssignment = String(body.projectAssignment || '').trim();
      const billingStatus = String(body.billingStatus || 'Billed').trim();
      const targetPct = Math.min(100, Math.max(1, roundCapPct(Number(body.allocationPct) || 50)));
      const periodId = String(body.period || getDefaultPeriodId()).trim();

      const data = loadData();
      const index = data.employees.findIndex(e => e.employeeId.toLowerCase() === empId.toLowerCase());
      if (index === -1) {
        return sendJSON(res, 404, { error: `Active employee ${empId} not found.` });
      }

      const emp = data.employees[index];
      const currentAllocs = normalizeEmployeeAllocations(emp);
      const normTarget = normalizeTsProjKey(projectAssignment);
      const existingRow = currentAllocs.find(a => normalizeTsProjKey(a.projectAssignment) === normTarget);

      let nextAllocs;
      if (existingRow) {
        nextAllocs = currentAllocs.map(a =>
          normalizeTsProjKey(a.projectAssignment) === normTarget
            ? { ...a, allocationPct: targetPct, billingStatus }
            : { ...a }
        );
      } else {
        // Trim highest allocation proportionally or add if capacity allows
        const currentTotal = roundCapPct(currentAllocs.reduce((s, a) => s + a.allocationPct, 0));
        if (currentTotal + targetPct <= 100) {
          nextAllocs = [...currentAllocs, { account, projectAssignment, billingStatus, allocationPct: targetPct }];
        } else {
          // Rebalance existing allocations down proportionally so total = 100%
          const remainingForOthers = roundCapPct(100 - targetPct);
          nextAllocs = currentAllocs.map((a, i) => ({
            ...a,
            allocationPct: currentTotal > 0 ? roundCapPct((a.allocationPct / currentTotal) * remainingForOthers) : (i === 0 ? remainingForOthers : 0)
          })).filter(a => a.allocationPct > 0);
          nextAllocs.push({ account, projectAssignment, billingStatus, allocationPct: targetPct });
        }
      }

      const resolved = resolveEmployeeAllocationsPayload({ allocations: nextAllocs }, emp);
      if (resolved.error) {
        return sendJSON(res, 400, { error: resolved.error });
      }

      const updated = {
        ...emp,
        account: resolved.account,
        projectAssignment: resolved.projectAssignment,
        billingStatus: resolved.billingStatus,
        rawBillingStatus: resolved.billingStatus,
        allocations: resolved.allocations,
        totalAllocatedPct: resolved.totalAllocatedPct
      };
      data.employees[index] = updated;
      const allIdx = (data.allEmployees || []).findIndex(e => e.employeeId.toLowerCase() === empId.toLowerCase());
      if (allIdx !== -1) data.allEmployees[allIdx] = updated;

      recalculateStats(data);
      saveData(data);

      recordAuditLog({
        user: body._user || req.headers['x-user-name'] || 'Rajesh Vedula',
        role: body._role || req.headers['x-user-role'] || 'Delivery',
        entityType: 'Employee',
        entityId: emp.employeeId,
        entityName: emp.fullName,
        action: 'RECONCILE_SYNC',
        changes: [
          { field: 'allocations', oldValue: emp.projectAssignment, newValue: resolved.projectAssignment }
        ],
        summary: `Synced assignment for ${emp.fullName} from timesheet variance (${periodId})`
      });

      const tsData = loadTimesheets();
      const periodObj = tsData.periods.find(p => p.period === periodId) || tsData.periods[0];
      const reconciliation = computeTimesheetReconciliation(data.employees || [], periodObj);

      return sendJSON(res, 200, {
        message: `Synced ${emp.fullName}'s project allocation (${projectAssignment} @ ${targetPct}%).`,
        employee: updated,
        stats: data.stats,
        reconciliation
      });
    }

    // Static assets
    if (pathname === '/' || pathname === '/index.html') {
      return serveStatic(res, path.join(__dirname, 'public', 'index.html'));
    }

    const staticPath = path.join(__dirname, 'public', pathname);
    if (fs.existsSync(staticPath) && fs.statSync(staticPath).isFile()) {
      return serveStatic(res, staticPath);
    }

    return serveStatic(res, path.join(__dirname, 'public', 'index.html'));

  } catch (err) {
    console.error('Server error:', err);
    return sendJSON(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`  🚀 Blue5Green Active Delivery Team running on:`);
  console.log(`     http://localhost:${PORT}`);
  console.log(`======================================================\n`);
});
