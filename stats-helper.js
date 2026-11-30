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
    engineers = engineers.filter(e =>
      (e.fullName && e.fullName.toLowerCase().includes(s)) ||
      (e.employeeId && e.employeeId.toLowerCase().includes(s)) ||
      (e.email && e.email.toLowerCase().includes(s)) ||
      (e.projectAssignment && e.projectAssignment.toLowerCase().includes(s)) ||
      (e.keySkills && e.keySkills.toLowerCase().includes(s)) ||
      (e.location && e.location.toLowerCase().includes(s)) ||
      (e.practice && e.practice.toLowerCase().includes(s))
    );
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
    engineers = engineers.filter(e => (e.billingStatus || '').toLowerCase() === query.billingStatus.toLowerCase());
  }
  if (query.account && query.account !== 'All') {
    engineers = engineers.filter(e => 
      (e.account && e.account.toLowerCase().includes(query.account.toLowerCase())) ||
      matchesAccount(e.projectAssignment, query.account)
    );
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
  const billingBreakdown = {};

  deliveryPool.forEach(eng => {
    practiceBreakdown[eng.practiceShort] = (practiceBreakdown[eng.practiceShort] || 0) + 1;
    billingBreakdown[eng.billingStatus] = (billingBreakdown[eng.billingStatus] || 0) + 1;
  });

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
  const billedCount = deliveryPool.filter(e => e.billingStatus === 'Billed').length;
  const mappedCount = deliveryPool.filter(e => e.billingStatus === 'Mapped').length;
  const benchCount = deliveryPool.filter(e => e.billingStatus === 'Bench').length;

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
  filterEngineers,
  computeDashboardStats
};
