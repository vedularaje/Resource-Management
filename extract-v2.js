const XLSX = require('./node_modules/xlsx');
const fs = require('fs');
const path = require('path');
const { computeDashboardStats } = require('./stats-helper');

const defaultWorkbook = path.join(__dirname, 'data', 'B5G_Resource_Management_FY2026_V8.xlsx');
const filePath = process.argv[2] ? path.resolve(process.argv[2]) : defaultWorkbook;
const workbook = XLSX.readFile(filePath);

function excelDateToISO(serial) {
  if (!serial || serial === 'NA' || serial === 'N/A') return '';
  const num = Number(serial);
  if (isNaN(num) || num < 1000) return String(serial).trim();
  const utcDays = Math.floor(num - 25569);
  const utcValue = utcDays * 86400 * 1000;
  const d = new Date(utcValue);
  return d.toISOString().split('T')[0];
}

// 1. Parse optional Monthly Hours Summary CSV
const hoursSummaryPath = path.join(__dirname, 'data', 'monthly-hours-summary.csv');
const hoursSummaryById = {};
if (fs.existsSync(hoursSummaryPath)) {
  const csvLines = fs.readFileSync(hoursSummaryPath, 'utf-8').trim().split(/\r?\n/);
  const monthKeyMap = [
    { col: 4, key: 'Jan-26' },
    { col: 5, key: 'Feb-26' },
    { col: 6, key: 'Mar-26' },
    { col: 7, key: 'Apr-26' },
    { col: 8, key: 'May-26' }
  ];
  for (let i = 1; i < csvLines.length; i++) {
    const cols = csvLines[i].split(',');
    const empCode = String(cols[0] || '').trim().toUpperCase();
    if (!empCode) continue;
    if (!hoursSummaryById[empCode]) {
      hoursSummaryById[empCode] = { 'Jan-26': 0, 'Feb-26': 0, 'Mar-26': 0, 'Apr-26': 0, 'May-26': 0 };
    }
    for (const m of monthKeyMap) {
      const val = Number(cols[m.col]);
      if (!Number.isNaN(val)) {
        hoursSummaryById[empCode][m.key] = Number((hoursSummaryById[empCode][m.key] + val).toFixed(2));
      }
    }
  }
}

// 2. Parse 'B5G Cert Matrix (Live)'
// Contains active & inactive engineering team (FTEs & Consultants) certifications
const certLiveSheet = workbook.Sheets['B5G Cert Matrix (Live)'];
const certDataById = {};
const allCertRoster = [];

if (certLiveSheet) {
  const raw = XLSX.utils.sheet_to_json(certLiveSheet, { header: 1, defval: '' });
  const certNames = raw[3] || [];
  const tracks = raw[4] || [];
  const certColList = [];
  for (let c = 8; c < certNames.length; c++) {
    const name = String(certNames[c] || '').trim();
    const track = String(tracks[c] || '').trim();
    if (name) {
      certColList.push({ col: c, name, track });
    }
  }

  for (let r = 5; r < raw.length; r++) {
    const cat = String(raw[r][0] || '').trim();
    const empId = String(raw[r][1] || '').trim().toUpperCase();
    const empName = String(raw[r][2] || '').trim();
    const nameInCert = String(raw[r][3] || '').trim();
    const emailInCert = String(raw[r][4] || '').trim();
    if (!empId && !empName) continue;

    const personCerts = [];
    const personTracks = [];
    for (const cc of certColList) {
      const val = String(raw[r][cc.col] || '').trim();
      if (val === '✓' || val === '⚠') {
        personCerts.push(cc.name);
        personTracks.push({
          name: cc.name,
          track: cc.track,
          status: val === '✓' ? 'Current' : 'Maintenance Due'
        });
      }
    }

    const certEntry = {
      category: cat || 'Engineering',
      employeeId: empId,
      fullName: empName || nameInCert,
      nameInCert,
      emailInCert,
      certCount: Number(raw[r][5]) || personCerts.length,
      currentCount: Number(raw[r][6]) || 0,
      maintDueCount: Number(raw[r][7]) || 0,
      certifications: personCerts,
      certTracks: personTracks
    };

    if (empId) {
      certDataById[empId] = certEntry;
    }
    allCertRoster.push(certEntry);
  }
}

// 3. Parse 'Resource vs Project mapping'
// Contains all active engineering team (FTE & Consultants) mapping to accounts & projects
const rvmSheet = workbook.Sheets['Resource vs Project mapping'];
const mappingByEmpId = {};
const projectHeadcounts = {};

if (rvmSheet) {
  const rvmRaw = XLSX.utils.sheet_to_json(rvmSheet, { header: 1, defval: '' });
  for (let i = 1; i < rvmRaw.length; i++) {
    const row = rvmRaw[i];
    const empId = String(row[0] || '').trim().toUpperCase();
    const firstName = String(row[1] || '').trim();
    const location = String(row[2] || '').trim();
    const empType = String(row[3] || '').trim() || 'FTE';
    const account = String(row[4] || '').trim();
    const project = String(row[5] || '').trim();
    const contractType = String(row[6] || '').trim() || 'SOW';
    const startDate = excelDateToISO(row[7]);
    const endDate = excelDateToISO(row[8]);
    const calEndDate = excelDateToISO(row[9]);
    const calBudgetHr = row[10] !== '' ? Number(row[10]) : null;
    const budgetHours = row[11] !== '' ? Number(row[11]) : null;
    const comments = String(row[12] || '').trim();

    if (empId) {
      const mapItem = {
        empId,
        firstName,
        location,
        empType,
        account,
        projectAssignment: project,
        contractType,
        startDate,
        endDate,
        calEndDate,
        calBudgetHr,
        budgetHours,
        comments
      };

      if (!mappingByEmpId[empId]) {
        mappingByEmpId[empId] = mapItem;
      }
    }

    if (account || project) {
      const projKey = `${account.toLowerCase()}||${project.toLowerCase()}`;
      if (!projectHeadcounts[projKey]) {
        projectHeadcounts[projKey] = {
          account,
          project,
          contractType: contractType || 'SOW',
          fteCount: 0,
          consultantCount: 0,
          startDates: [],
          endDates: [],
          calEndDates: [],
          resources: []
        };
      }
      if (empType.toLowerCase() === 'fte') {
        projectHeadcounts[projKey].fteCount++;
      } else {
        projectHeadcounts[projKey].consultantCount++;
      }
      if (startDate) projectHeadcounts[projKey].startDates.push(startDate);
      if (endDate) projectHeadcounts[projKey].endDates.push(endDate);
      if (calEndDate) projectHeadcounts[projKey].calEndDates.push(calEndDate);

      projectHeadcounts[projKey].resources.push({
        empId,
        firstName,
        empType,
        contractType,
        location,
        startDate,
        endDate,
        calEndDate,
        budgetHours,
        comments
      });
    }
  }
}

// 4. Parse 'Project short decs'
const psSheet = workbook.Sheets['Project short decs'];
const projectDescriptions = [];
if (psSheet) {
  const psRaw = XLSX.utils.sheet_to_json(psSheet, { header: 1, defval: '' });
  for (let i = 1; i < psRaw.length; i++) {
    const row = psRaw[i];
    const pName = String(row[0] || '').trim();
    if (!pName) continue;
    projectDescriptions.push({
      projectLabel: pName,
      client: String(row[1] || '').trim(),
      industryVertical: String(row[2] || '').trim(),
      implementationDetails: String(row[3] || '').trim(),
      technologyStack: String(row[4] || '').trim(),
      teamSize: String(row[5] || '').trim(),
      valueAdd: String(row[6] || '').trim()
    });
  }
}

// 5. Parse 'Accounts & Projects'
// Contains unique active & inactive projects details
// Introduce Project status as active / closed based on start and cal end date
const apSheet = workbook.Sheets['Accounts & Projects'];
const projectsList = [];
const REFERENCE_DATE = '2026-11-28';

if (apSheet) {
  const apRaw = XLSX.utils.sheet_to_json(apSheet, { header: 1, defval: '' });
  let projIndex = 1;
  for (let i = 1; i < apRaw.length; i++) {
    const row = apRaw[i];
    const account = String(row[0] || '').trim();
    const projectAssignment = String(row[1] || '').trim();
    if (!account && !projectAssignment) continue;

    const projKey = `${account.toLowerCase()}||${projectAssignment.toLowerCase()}`;
    let hc = projectHeadcounts[projKey];

    // If exact key didn't match, attempt fuzzy match
    if (!hc) {
      for (const k of Object.keys(projectHeadcounts)) {
        const [kAcc, kPrj] = k.split('||');
        if (kPrj === projectAssignment.toLowerCase() || (projectAssignment.toLowerCase().includes(kPrj) && kPrj.length > 3)) {
          hc = projectHeadcounts[k];
          break;
        }
      }
    }

    if (!hc) {
      hc = {
        account,
        project: projectAssignment,
        contractType: 'SOW',
        fteCount: 0,
        consultantCount: 0,
        startDates: [],
        endDates: [],
        calEndDates: [],
        resources: []
      };
    }

    const sortedStarts = [...hc.startDates].sort();
    const sortedCalEnds = [...hc.calEndDates].sort();
    const sortedEnds = [...hc.endDates].sort();

    const minStartDate = sortedStarts[0] || '';
    const maxCalEndDate = sortedCalEnds[sortedCalEnds.length - 1] || '';
    const maxEndDate = sortedEnds[sortedEnds.length - 1] || '';

    // Status: Active or Review based on start and cal end date (marked for Review instead of auto-closed)
    let status = 'Active';
    if (maxCalEndDate && maxCalEndDate < REFERENCE_DATE) {
      status = 'Review';
    } else if (hc.resources.length === 0) {
      status = 'Review';
    }

    const desc = projectDescriptions.find(d => 
      (d.projectLabel.toLowerCase() === projectAssignment.toLowerCase()) ||
      (d.client.toLowerCase() === account.toLowerCase())
    );

    const isInternal = account.toLowerCase().includes('blue gamma') || account.toLowerCase().includes('internal') || account.toLowerCase().includes('growth');
    const isBench = projectAssignment.toLowerCase().includes('bench') || projectAssignment.toLowerCase().includes('not assigned');

    projectsList.push({
      id: `PROJ-${String(projIndex++).padStart(3, '0')}`,
      account: account || 'Internal',
      projectName: projectAssignment || 'Ongoing Project',
      projectManager: 'Balaji G / Rajesh Vedula',
      status, // 'Active' or 'Closed'
      startDate: minStartDate,
      endDate: maxEndDate,
      calEndDate: maxCalEndDate,
      contractType: hc.contractType || 'SOW',
      billingGroup: isInternal ? 'CapEx' : 'OpEx',
      billingType: isBench ? 'Bench' : 'Billed',
      fteCount: hc.fteCount,
      consultantCount: hc.consultantCount,
      totalHeadcount: hc.fteCount + hc.consultantCount,
      industryVertical: desc ? desc.industryVertical : (account === 'Salesforce' ? 'Enterprise Cloud' : 'Financial Services & IT'),
      implementationDetails: desc ? desc.implementationDetails : '',
      technologyStack: desc ? desc.technologyStack : 'Salesforce, OmniStudio, Apex, LWC',
      valueAdd: desc ? desc.valueAdd : '',
      resources: hc.resources
    });
  }
}

// 6. Parse 'Emp Billing Overview'
// Contains the engineering team utilization matrix at high level, including active and inactive engineering team
const eboSheet = workbook.Sheets['Emp Billing Overview'];
const eboByEmpId = {};
const engineeringTeamList = [];
let eboMonths = [];

if (eboSheet) {
  const eboRaw = XLSX.utils.sheet_to_json(eboSheet, { header: 1, defval: '' });
  const eboHeaders = eboRaw[0] || [];
  eboMonths = eboHeaders.slice(5).map(m => String(m || '').trim()).filter(Boolean);

  for (let i = 1; i < eboRaw.length; i++) {
    const row = eboRaw[i];
    const empId = String(row[0] || '').trim().toUpperCase();
    if (!empId) continue;

    const firstName = String(row[1] || '').trim();
    const rawStatus = String(row[2] || '').trim();
    const dept = String(row[3] || '').trim();
    const reportingTo = String(row[4] || '').trim();

    const timeline = {};
    for (let c = 5; c < eboHeaders.length; c++) {
      const mName = String(eboHeaders[c] || '').trim();
      if (mName) {
        timeline[mName] = String(row[c] || '').trim();
      }
    }

    const item = {
      empId,
      firstName,
      status: rawStatus,
      dept,
      reportingTo,
      timeline
    };

    const statusKey = rawStatus.toLowerCase().includes('in-active') || rawStatus.toLowerCase().includes('inactive') ? 'inactive' : 'active';
    eboByEmpId[`${empId}_${statusKey}`] = item;
    if (!eboByEmpId[empId] || statusKey === 'active') {
      eboByEmpId[empId] = item;
    }
  }
}

// 7. Parse 'EMP List'
// Master profile data for all employees (126 records)
// Note: 16-month timeline data is separated exclusively to 'Emp Billing Overview' sheet
const empSheet = workbook.Sheets['EMP List'];
const empRaw = XLSX.utils.sheet_to_json(empSheet, { header: 1, defval: '' });

const activeEngineers = [];
const allEmployeesList = [];

for (let i = 1; i < empRaw.length; i++) {
  const row = empRaw[i];
  const empId = String(row[0] || '').trim();
  if (!empId) continue;

  const firstName = String(row[1] || '').trim();
  const lastName = String(row[2] || '').trim();
  const trailheadEmail = String(row[3] || '').trim();
  const email = String(row[4] || '').trim() || (trailheadEmail || `${empId.toLowerCase()}@blue5green.com`);
  const deptCol5 = String(row[5] || '').trim();
  const designation = String(row[6] || '').trim() || 'Software Engineer';
  const rawStatus = String(row[7] || '').trim();
  const isActive = rawStatus.toLowerCase() === 'active';

  const b5gDOJ = excelDateToISO(row[8]);
  const dor = excelDateToISO(row[9]);
  const gender = String(row[10] || '').trim() || 'Not Specified';
  const firstJobDOJ = excelDateToISO(row[11]);
  const b5gDOJOld = excelDateToISO(row[12]);
  const b5gExp = row[13] !== '' ? Number(row[13]).toFixed(1) : '1.0';
  const overallExp = row[14] !== '' ? Number(row[14]).toFixed(1) : '3.0';
  const source = String(row[15] || '').trim();
  const l1 = String(row[16] || '').trim();
  const l2 = String(row[17] || '').trim();
  const l3 = String(row[18] || '').trim();
  const cycle2324 = String(row[19] || '').trim() || 'N/A';
  const cycle2425 = String(row[20] || '').trim() || 'N/A';
  const plcAccess = String(row[21] || '').trim() || 'Y';
  const deptCol22 = String(row[22] || '').trim();
  const rawTeam = String(row[23] || '').trim();
  const reportingTo = String(row[24] || '').trim() || 'Balaji G';
  const rawLoc = String(row[25] || '').trim();

  const isEng = deptCol22.toLowerCase().includes('eng');

  // 16-Month Timeline comes strictly from 'Emp Billing Overview' for engineering members
  const statusKey = isActive ? 'active' : 'inactive';
  const eboEntry = eboByEmpId[`${empId.toUpperCase()}_${statusKey}`] || eboByEmpId[empId.toUpperCase()];
  const monthlyTimeline = (eboEntry && eboEntry.timeline) ? { ...eboEntry.timeline } : {};

  const liveCert = certDataById[empId.toUpperCase()] || {
    certifications: [],
    certCount: 0,
    currentCount: 0,
    maintDueCount: 0,
    certTracks: []
  };

  const mapData = mappingByEmpId[empId.toUpperCase()] || {};

  const fullName = (firstName + ' ' + lastName).trim() || empId;

  let standardizedLoc = 'Offshore';
  let locationCity = 'Hyderabad';
  if (rawLoc.toLowerCase().includes('usa') || rawLoc.toLowerCase().includes('us transfer')) {
    standardizedLoc = 'Onsite';
    locationCity = 'USA';
  } else if (rawLoc.toLowerCase().includes('chennai')) {
    standardizedLoc = 'Offshore';
    locationCity = 'Chennai';
  } else if (rawLoc.toLowerCase().includes('remote')) {
    standardizedLoc = 'Offshore';
    locationCity = 'Remote';
  } else if (rawLoc.toLowerCase().includes('benguluru') || rawLoc.toLowerCase().includes('bangalore')) {
    standardizedLoc = 'Offshore';
    locationCity = 'Bengaluru';
  }

  let practice = 'Salesforce Development';
  let practiceShort = 'Dev';
  if (rawTeam.toLowerCase().includes('qa')) {
    practice = 'Quality Assurance & Automation';
    practiceShort = 'QA';
  } else if (rawTeam.toLowerCase().includes('devops')) {
    practice = 'Salesforce DevOps & CI/CD';
    practiceShort = 'DevOps';
  } else if (rawTeam.toLowerCase().includes('ba')) {
    practice = 'Business Analysis';
    practiceShort = 'BA';
  } else if (rawTeam.toLowerCase().includes('president') || rawTeam.toLowerCase().includes('vp') || empId === 'B5G0019') {
    practice = 'Salesforce Practice Leadership';
    practiceShort = 'Leadership';
  }

  // Determine billing status for current operational month (Nov-26)
  let billingStatus = 'Bench';
  const currentMonthCode = monthlyTimeline['Nov-26'] || monthlyTimeline['Oct-26'] || '';
  if (practiceShort === 'Leadership' || empId === 'B5G0019') {
    billingStatus = 'Leadership';
  } else if (['B', 'BA', 'BG', 'BGS', 'AD'].includes(currentMonthCode)) {
    billingStatus = 'Billed';
  } else if (['M', 'PB'].includes(currentMonthCode)) {
    billingStatus = 'Mapped';
  } else if (currentMonthCode === 'BH') {
    billingStatus = 'Bench';
  } else if (mapData.projectAssignment && !mapData.projectAssignment.toLowerCase().includes('bench') && !mapData.projectAssignment.toLowerCase().includes('unassigned')) {
    billingStatus = 'Billed';
  } else {
    billingStatus = 'Bench';
  }

  const projectAssignment = mapData.projectAssignment || (billingStatus === 'Bench' ? 'Bench / Unassigned' : (practiceShort === 'Leadership' ? 'Practice Leadership' : 'Internal Platform'));
  const account = mapData.account || (billingStatus === 'Bench' ? 'Bench' : (practiceShort === 'Leadership' ? 'Blue5Green' : 'Internal'));

  const empRecord = {
    employeeId: empId,
    firstName,
    lastName,
    fullName,
    trailheadEmail,
    email,
    department: deptCol5 || 'Engineering - Salesforce Development',
    dept: deptCol22 || 'Engineering',
    designation,
    team: rawTeam || practiceShort,
    practice,
    practiceShort,
    status: isActive ? 'Active' : 'In-Active',
    workplace: standardizedLoc,
    location: locationCity,
    rawLocation: rawLoc,
    account,
    projectAssignment,
    billingStatus,
    rawBillingStatus: currentMonthCode,
    empType: mapData.empType || 'FTE',
    contractType: mapData.contractType || 'SOW',
    startDate: mapData.startDate || '',
    endDate: mapData.endDate || '',
    calEndDate: mapData.calEndDate || '',
    calBudgetHr: mapData.calBudgetHr || null,
    budgetHours: mapData.budgetHours || null,
    mappingComments: mapData.comments || '',
    b5gDOJ,
    dor,
    gender,
    firstJobDOJ,
    b5gDOJOld,
    b5gExp,
    overallExp,
    source,
    l1,
    l2,
    l3,
    cycle2324,
    cycle2425,
    plcAccess,
    reportingTo,
    notes: mapData.comments || '',
    certifications: liveCert.certifications,
    certCount: liveCert.certCount,
    currentCertCount: liveCert.currentCount,
    maintDueCertCount: liveCert.maintDueCount,
    certTracks: liveCert.certTracks,
    monthlyTimeline,
    monthlyHours: hoursSummaryById[empId.toUpperCase()] || {},
    isEngineering: isEng,
    isActive
  };

  allEmployeesList.push(empRecord);

  if (isActive && isEng) {
    activeEngineers.push(empRecord);
  }

  // If in EBO (Engineering Billing Overview), include in engineeringTeamList
  if (eboEntry) {
    engineeringTeamList.push({
      ...empRecord,
      eboStatus: eboEntry.status,
      monthlyTimeline: eboEntry.timeline
    });
  }
}

// Final months list
const finalMonthList = eboMonths;

const stats = computeDashboardStats(activeEngineers, finalMonthList, projectsList);

const appDataOutput = {
  meta: {
    lastUpdated: new Date().toISOString(),
    sourceFile: path.basename(filePath),
    scope: 'Active Engineering Teams, Full Utilization Matrix & Projects Repository',
    activeCount: activeEngineers.length,
    engineeringCount: engineeringTeamList.length,
    totalRosterCount: allEmployeesList.length,
    projectsCount: projectsList.length,
    activeProjectsCount: projectsList.filter(p => p.status === 'Active').length,
    reviewProjectsCount: projectsList.filter(p => p.status === 'Review').length,
    closedProjectsCount: projectsList.filter(p => p.status === 'Closed').length
  },
  stats,
  employees: activeEngineers,
  allEmployees: allEmployeesList,
  engineeringTeam: engineeringTeamList,
  projects: projectsList,
  certifications: allCertRoster,
  months: finalMonthList
};

const outputPath = path.join(__dirname, 'data', 'app-data.json');
fs.writeFileSync(outputPath, JSON.stringify(appDataOutput, null, 2), 'utf-8');
console.log(`Extraction complete:
- ${activeEngineers.length} Active Engineers
- ${engineeringTeamList.length} Engineering Team Members in Utilization Overview (${engineeringTeamList.filter(e => e.isActive).length} active, ${engineeringTeamList.filter(e => !e.isActive).length} inactive)
- ${projectsList.length} Total Projects (${projectsList.filter(p => p.status === 'Active').length} Active, ${projectsList.filter(p => p.status === 'Review').length} Review, ${projectsList.filter(p => p.status === 'Closed').length} Closed)
- ${allEmployeesList.length} Total Roster Employees
- ${allCertRoster.length} Total Certified Resources recorded
Output written to: ${outputPath}`);
