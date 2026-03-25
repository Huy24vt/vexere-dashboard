const App = (() => {
  const DATA_FILES = {
    kpiDaily: 'data/mart_kpi_daily.csv',
    routeDaily: 'data/mart_route_daily.csv',
    routePeriod: 'data/mart_route_period_summary.csv',
    operatorDaily: 'data/mart_operator_daily.csv',
    scatterMonthly: 'data/mart_price_fill_scatter_monthly.csv',
    targetDaily: 'data/mart_route_target_vs_actual_daily.csv'
  };

  const cache = {};

  function parseValue(value) {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'nan' || trimmed.toLowerCase() === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return trimmed;
  }

  async function loadCsv(path) {
    if (cache[path]) return cache[path];

    cache[path] = new Promise((resolve, reject) => {
      Papa.parse(path, {
        download: true,
        header: true,
        skipEmptyLines: true,
        dynamicTyping: false,
        complete: (results) => {
          const rows = (results.data || []).map((row) => {
            const clean = {};
            Object.entries(row).forEach(([key, value]) => {
              clean[(key || '').trim()] = parseValue(value);
            });
            return clean;
          });
          resolve(rows);
        },
        error: reject
      });
    });

    return cache[path];
  }

  async function getDataset(key) {
    if (!DATA_FILES[key]) throw new Error(`Unknown dataset: ${key}`);
    return loadCsv(DATA_FILES[key]);
  }

  function unique(rows, key) {
    return [...new Set(rows.map((row) => row[key]).filter((value) => value !== null && value !== undefined))];
  }

  function toMonth(dateStr) {
    return typeof dateStr === 'string' ? dateStr.slice(0, 7) : '';
  }

  function monthLabel(monthStr) {
    if (!monthStr) return '';
    const [year, month] = monthStr.slice(0, 7).split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }

  function dateLabel(dateStr) {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
  }

  function isBetween(dateStr, startDate, endDate) {
    if (!dateStr) return false;
    if (startDate && dateStr < startDate) return false;
    if (endDate && dateStr > endDate) return false;
    return true;
  }

  function sum(rows, field) {
    return rows.reduce((acc, row) => acc + (Number(row[field]) || 0), 0);
  }

  function average(rows, field) {
    const values = rows.map((row) => Number(row[field])).filter((value) => Number.isFinite(value));
    if (!values.length) return 0;
    return values.reduce((acc, value) => acc + value, 0) / values.length;
  }

  function ratio(numerator, denominator) {
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return 0;
    return numerator / denominator;
  }

  function groupBy(rows, keyFn) {
    return rows.reduce((acc, row) => {
      const key = keyFn(row);
      if (!acc[key]) acc[key] = [];
      acc[key].push(row);
      return acc;
    }, {});
  }

  function sortByDate(rows, field = 'date') {
    return [...rows].sort((a, b) => String(a[field]).localeCompare(String(b[field])));
  }

  function sortedNumeric(values) {
    return [...values].filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  }

  function quantile(values, q = 0.5) {
    const clean = sortedNumeric(values);
    if (!clean.length) return 0;
    const pos = (clean.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (clean[base + 1] !== undefined) return clean[base] + rest * (clean[base + 1] - clean[base]);
    return clean[base];
  }

  function median(values) {
    return quantile(values, 0.5);
  }

  function formatNumber(value) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(value) || 0);
  }

  function formatDecimal(value, digits = 2) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(Number(value) || 0);
  }

  function formatPercent(value, digits = 1) {
    const normalized = Math.abs(value) > 1 ? value / 100 : value;
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(Number(normalized) || 0);
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0
    }).format(Number(value) || 0);
  }

  function formatCompactCurrency(value) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'VND',
      notation: 'compact',
      maximumFractionDigits: 1
    }).format(Number(value) || 0);
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  function actionBadge(action) {
    const value = String(action || '').toLowerCase();
    if (value.includes('capacity')) return '<span class="status-badge status-capacity">Capacity</span>';
    if (value.includes('fix')) return '<span class="status-badge status-fix">Fix conversion</span>';
    if (value.includes('grow')) return '<span class="status-badge status-grow">Grow demand</span>';
    return '<span class="status-badge status-core">Core route</span>';
  }

  function plotlyLayout(overrides = {}) {
    return {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: '#17335d', family: 'Inter, sans-serif', size: 12 },
      margin: { l: 50, r: 22, t: 12, b: 44 },
      xaxis: {
        gridcolor: 'rgba(19,44,92,0.08)',
        zerolinecolor: 'rgba(19,44,92,0.08)',
        tickfont: { color: '#6a7f9f' }
      },
      yaxis: {
        gridcolor: 'rgba(19,44,92,0.08)',
        zerolinecolor: 'rgba(19,44,92,0.08)',
        tickfont: { color: '#6a7f9f' }
      },
      legend: {
        orientation: 'h',
        yanchor: 'bottom',
        y: 1.02,
        xanchor: 'left',
        x: 0,
        font: { color: '#6a7f9f' }
      },
      colorway: ['#1f67ff', '#ffcc33', '#16a34a', '#ef4444', '#8b5cf6', '#0ea5e9'],
      ...overrides
    };
  }

  const chartConfig = {
    responsive: true,
    displayModeBar: false,
    locale: 'en-US'
  };

  function saveFilters(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getSavedFilters(key, fallback = {}) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return { ...fallback, ...JSON.parse(raw) };
    } catch (error) {
      return fallback;
    }
  }

  function setFooterTimestamp() {
    const nodes = document.querySelectorAll('#footerTimestamp');
    const stamp = `Last rendered: ${new Date().toLocaleString('en-US', {
      month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    })}`;
    nodes.forEach((node) => { node.textContent = stamp; });
  }

  function renderLoading(targetId, message = 'Loading visual...') {
    const node = document.getElementById(targetId);
    if (node) node.innerHTML = `<div class="loading">${message}</div>`;
  }

  function renderEmpty(targetId, message = 'No data available for the selected filters.') {
    const node = document.getElementById(targetId);
    if (node) node.innerHTML = `<div class="empty-state">${message}</div>`;
  }

  return {
    getDataset,
    unique,
    toMonth,
    monthLabel,
    dateLabel,
    isBetween,
    sum,
    average,
    ratio,
    groupBy,
    sortByDate,
    quantile,
    median,
    formatNumber,
    formatDecimal,
    formatPercent,
    formatCurrency,
    formatCompactCurrency,
    slugify,
    actionBadge,
    plotlyLayout,
    chartConfig,
    saveFilters,
    getSavedFilters,
    setFooterTimestamp,
    renderLoading,
    renderEmpty
  };
})();

window.App = App;
window.addEventListener('DOMContentLoaded', () => App.setFooterTimestamp());
