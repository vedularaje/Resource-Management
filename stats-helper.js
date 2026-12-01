/**
 * Shared filtering and metric aggregation helpers for Blue5Green Active Engineering Pilot.
 * Used by both extract-v2.js and server.js to keep metrics consistent.
 */

const ACCOUNT_ALIASES = {
  oregeon: ['oregeon', 'oregon', 'luwa'],
  oregon: ['oregeon', 'oregon', 'luwa'],
  zensar: ['zensar', 'cynegry', 'cynergy'],
  cts: ['cts', 'canada life', 'manulife']
};

function isLeadership(eng) {
  return eng.practiceShort === 'Leadership' || eng.billingStatus === 'Leadership';
}

function roundCap(val) {
  return Number(Number(val || 0).toFixed(2));
}

function normalizeEmployeeAllocations(eng) {
  if (eng && Array.isArray(eng.allocations) && eng.allocations.length > 0) {
    return eng.allocations.map(a => ({
      account: (a.account || 'Bench').trim(),
      projectAssignment: (a.projectAssignment || 'Bench / Unassigned').trim(),
      billingStatus: (a.billingStatus || 'Bench').trim(),
      allocationPct: Math.max(0, Math.min(100, Number(a.allocationPct) || 0))
    }));
  }
  return [
    {
      account: ((eng && eng.account) || 'Bench').trim(),
      projectAssignment: ((eng && eng.projectAssignment) || 'Bench / Unassigned').trim(),
      billingStatus: (eng && eng.billingStatus) || 'Bench',
      allocationPct: 100
    }
  ];
}

function matchesAccount(projectAssignment, accountFilter) {
  const proj = (projectAssignment || '').toLowerCase();
  const key = accountFilter.toLowerCase().trim();
  const aliases = ACCOUNT_ALIASES[key];
  if (aliases) {
    return aliases.some(alias => proj.includes(alias));
  }
  return proj.includes(key);
}

function filterEngineers(employees, query = {}) {
  let engineers = employees.filter(e => e.isActive && e.isEngineering);

  if (query.search) {
    const s = query.search.toLowerCase().trim();
    engineers = engineers.filter(e => {
      const allocText = normalizeEmployeeAllocations(e)
        .map(a => `${a.account} ${a.projectAssignment} ${a.billingStatus}`)
        .join(' ')
        .toLowerCase();
      return (
        (e.fullName && e.fullName.toLowerCase().includes(s)) ||
        (e.employeeId && e.employeeId.toLowerCase().includes(s)) ||
        (e.email && e.email.toLowerCase().includes(s)) ||
        (e.projectAssignment && e.projectAssignment.toLowerCase().includes(s)) ||
        (e.keySkills && e.keySkills.toLowerCase().includes(s)) ||
        (e.location && e.location.toLowerCase().includes(s)) ||
        (e.practice && e.practice.toLowerCase().includes(s)) ||
        allocText.includes(s)
      );
    });
  }

  if (query.practice && query.practice !== 'All') {
    engineers = engineers.filter(e => (e.practiceShort || '').toLowerCase() === query.practice.toLowerCase());
  }
  if (query.location && query.location !== 'All') {
    engineers = engineers.filter(e => (e.location || '').toLowerCase() === query.location.toLowerCase());
  }
  if (query.workplace && query.workplace !== 'All') {
    engineers = engineers.filter(e => (e.workplace || '').toLowerCase() === query.workplace.toLowerCase());
  }
  if (query.billingStatus && query.billingStatus !== 'All') {
    const targetBilling = query.billingStatus.toLowerCase();
    engineers = engineers.filter(e => {
      if ((e.billingStatus || '').toLowerCase() === targetBilling) return true;
      const allocs = normalizeEmployeeAllocations(e);
      if (allocs.some(a => a.allocationPct > 0 && (a.billingStatus || '').toLowerCase() === targetBilling)) return true;
      if (targetBilling === 'bench') {
        const allocatedPct = allocs.reduce((sum, a) => sum + (Number(a.allocationPct) || 0), 0);
        if (allocatedPct < 100) return true;
      }
      return false;
    });
  }
  if (query.account && query.account !== 'All') {
    const targetAcc = query.account.toLowerCase();
    engineers = engineers.filter(e => {
      if ((e.account && e.account.toLowerCase().includes(targetAcc)) || matchesAccount(e.projectAssignment, query.account)) {
        return true;
      }
      const allocs = normalizeEmployeeAllocations(e);
      return allocs.some(a =>
        a.allocationPct > 0 &&
        (a.account.toLowerCase().includes(targetAcc) || matchesAccount(a.projectAssignment, query.account))
      );
    });
  }

  return engineers;
}

/**
 * Computes dashboard KPIs and chart breakdowns.
 * Overall Active Headcount and Geography distribution include Leadership (n=51);
 * Practices, Billing Status, Delivery Utilization %, and Monthly Capacity Trend
 * strictly ignore Leadership so delivery capacity is never skewed (n=50).
 */
function computeDashboardStats(engineers, monthList = [], projects = [], query = null) {
  const deliveryPool = engineers.filter(e => !isLeadership(e));
  const deliveryTotal = deliveryPool.length;
  const totalCount = engineers.length;
  const leadershipCount = totalCount - deliveryTotal;

  const practiceBreakdown = {};
  const locationBreakdown = {};
  const billingBreakdown = { Billed: 0, Mapped: 0, Bench: 0 };

  let billedFTE = 0;
  let mappedFTE = 0;
  let benchFTE = 0;

  deliveryPool.forEach(eng => {
    practiceBreakdown[eng.practiceShort] = (practiceBreakdown[eng.practiceShort] || 0) + 1;
    const allocs = normalizeEmployeeAllocations(eng);
    let engPctSum = 0;
    allocs.forEach(a => {
      const pct = Math.max(0, Math.min(100, Number(a.allocationPct) || 0));
      const weight = pct / 100;
      engPctSum += pct;
      const st = (a.billingStatus || '').toLowerCase();
      if (st === 'billed') billedFTE += weight;
      else if (st === 'mapped') mappedFTE += weight;
      else benchFTE += weight;
    });
    if (engPctSum < 100) {
      benchFTE += (100 - engPctSum) / 100;
    }
  });

  const billedCount = roundCap(billedFTE);
  const mappedCount = roundCap(mappedFTE);
  const benchCount = roundCap(benchFTE);
  billingBreakdown.Billed = billedCount;
  billingBreakdown.Mapped = mappedCount;
  billingBreakdown.Bench = benchCount;

  let totalCerts = 0;
  const certTrackCounts = {};
  engineers.forEach(eng => {
    locationBreakdown[eng.location] = (locationBreakdown[eng.location] || 0) + 1;
    totalCerts += (eng.certCount || 0);
    if (Array.isArray(eng.certTracks)) {
      eng.certTracks.forEach(t => {
        if (t.track) {
          certTrackCounts[t.track] = (certTrackCounts[t.track] || 0) + 1;
        }
      });
    }
  });

  const onsiteCount = engineers.filter(e => e.workplace === 'Onsite').length;
  const offshoreCount = engineers.filter(e => e.workplace === 'Offshore').length;

  // Monthly capacity trend filtered strictly to 2026 YTD (Jan-26 to present) without Leadership
  const months2026 = monthList.filter(m => m.endsWith('-26'));
  const monthlyTrends = months2026.map(m => {
    let billed = 0;
    let mapped = 0;
    let bench = 0;
    let internal = 0;
    deliveryPool.forEach(eng => {
      const val = (eng.monthlyTimeline && eng.monthlyTimeline[m]) || '';
      if (['B', 'BA', 'BG', 'BGS', 'AD'].includes(val)) {
        billed++;
      } else if (['PB', 'M'].includes(val)) {
        mapped++;
      } else if (val === 'I') {
        internal++;
      } else {
        bench++;
      }
    });
    return {
      month: m,
      billed,
      mapped,
      bench,
      internal,
      total: deliveryTotal,
      utilizationRate: deliveryTotal > 0 ? Number(((billed / deliveryTotal) * 100).toFixed(1)) : 0
    };
  });

  const accountBreakdown = {};
  if (Array.isArray(projects)) {
    projects.forEach(p => {
      const acc = p.account || 'Internal';
      if (!accountBreakdown[acc]) {
        accountBreakdown[acc] = { account: acc, fte: 0, consultant: 0, total: 0 };
      }
      accountBreakdown[acc].fte += (p.fteCount || 0);
      accountBreakdown[acc].consultant += (p.consultantCount || 0);
      accountBreakdown[acc].total += (p.totalHeadcount || 0);
    });
  }

  const stats = {
    totalActiveEngineers: totalCount,
    deliveryCount: deliveryTotal,
    leadershipCount,
    utilizationRate: deliveryTotal > 0 ? Number(((billedCount / deliveryTotal) * 100).toFixed(1)) : 0,
    effectiveUtilizationRate: deliveryTotal > 0 ? Number((((billedCount + mappedCount) / deliveryTotal) * 100).toFixed(1)) : 0,
    billedCount,
    mappedCount,
    benchCount,
    onsiteCount,
    offshoreCount,
    onsitePct: totalCount > 0 ? Number(((onsiteCount / totalCount) * 100).toFixed(1)) : 0,
    offshorePct: totalCount > 0 ? Number(((offshoreCount / totalCount) * 100).toFixed(1)) : 0,
    totalCertifications: totalCerts,
    avgCertsPerEngineer: totalCount > 0 ? Number((totalCerts / totalCount).toFixed(1)) : 0,
    practiceBreakdown,
    locationBreakdown,
    billingBreakdown,
    certTrackCounts,
    monthlyTrends,
    totalProjects: projects.length,
    activeProjects: projects.filter(p => (p.status || '').toLowerCase() === 'active').length,
    accountBreakdown
  };

  if (query) {
    stats.filter = {
      practice: query.practice || 'All',
      location: query.location || 'All',
      workplace: query.workplace || 'All',
      billingStatus: query.billingStatus || 'All',
      account: query.account || 'All',
      isDrilledDown: !!(
        (query.practice && query.practice !== 'All') ||
        (query.location && query.location !== 'All') ||
        (query.workplace && query.workplace !== 'All') ||
        (query.billingStatus && query.billingStatus !== 'All') ||
        (query.account && query.account !== 'All')
      )
    };
  }

  return stats;
}

module.exports = {
  isLeadership,
  normalizeEmployeeAllocations,
  filterEngineers,
  computeDashboardStats
};
