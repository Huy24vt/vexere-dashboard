(async function initOperations() {
  const stateKey = 'vexere-portfolio-ops-filters';
  const startInput = document.getElementById('opsStartDate');
  const endInput = document.getElementById('opsEndDate');
  const regionSelect = document.getElementById('opsRegion');
  const routeTypeSelect = document.getElementById('opsRouteType');
  const heatMetricSelect = document.getElementById('opsHeatMetric');
  const applyBtn = document.getElementById('opsApplyBtn');
  const resetBtn = document.getElementById('opsResetBtn');
  const kpiGrid = document.getElementById('opsKpiGrid');
  const insightStrip = document.getElementById('opsInsightStrip');
  const roadmapList = document.getElementById('opsRoadmapList');

  const [routeDaily, scatterMonthly, targetDaily, operatorDaily] = await Promise.all([
    App.getDataset('routeDaily'),
    App.getDataset('scatterMonthly'),
    App.getDataset('targetDaily'),
    App.getDataset('operatorDaily')
  ]);

  const sortedRoutes = App.sortByDate(routeDaily, 'date');
  const minDate = sortedRoutes[0]?.date;
  const maxDate = sortedRoutes[sortedRoutes.length - 1]?.date;
  const saved = App.getSavedFilters(stateKey, {
    startDate: minDate,
    endDate: maxDate,
    region: 'All regions',
    routeType: 'All route types',
    heatMetric: 'fill_rate'
  });

  startInput.value = saved.startDate || minDate;
  endInput.value = saved.endDate || maxDate;

  const regions = ['All regions', ...App.unique(routeDaily, 'region').sort()];
  const routeTypes = ['All route types', ...App.unique(routeDaily, 'route_type').sort()];

  regionSelect.innerHTML = regions.map((value) => `<option value="${value}">${value}</option>`).join('');
  routeTypeSelect.innerHTML = routeTypes.map((value) => `<option value="${value}">${value}</option>`).join('');
  regionSelect.value = saved.region || 'All regions';
  routeTypeSelect.value = saved.routeType || 'All route types';
  heatMetricSelect.value = saved.heatMetric || 'fill_rate';

  const roadmap = [
    {
      title: 'Trip-level seat inventory and departure slots',
      body: 'This is the missing layer for true supply diagnostics. It would explain whether low fill comes from weak route demand or poor schedule shape.'
    },
    {
      title: 'Payment, refund, and cancellation reason marts',
      body: 'You have cancellation rate, but not why. Reason codes would unlock action: payment friction, operator rejection, customer change, or policy issue.'
    },
    {
      title: 'Operator SLA and incident mart',
      body: 'Departure delay, trip cancellation, complaint volume, and support tickets would make operator ranking feel much more real-world.'
    },
    {
      title: 'Promotion and channel attribution',
      body: 'To decide whether an under-target route needs pricing support, marketing support, or operator-side fixes, route-level acquisition inputs are needed.'
    }
  ];

  roadmapList.innerHTML = roadmap.map((item) => `
    <article class="note-item">
      <h4>${item.title}</h4>
      <p>${item.body}</p>
    </article>
  `).join('');

  function getFilters() {
    return {
      startDate: startInput.value || minDate,
      endDate: endInput.value || maxDate,
      region: regionSelect.value || 'All regions',
      routeType: routeTypeSelect.value || 'All route types',
      heatMetric: heatMetricSelect.value || 'fill_rate'
    };
  }

  function filterRouteRows(filters) {
    return routeDaily.filter((row) => {
      const matchesDate = App.isBetween(row.date, filters.startDate, filters.endDate);
      const matchesRegion = filters.region === 'All regions' || row.region === filters.region;
      const matchesType = filters.routeType === 'All route types' || row.route_type === filters.routeType;
      return matchesDate && matchesRegion && matchesType;
    });
  }

  function filterScatterRows(filters) {
    const startMonth = filters.startDate.slice(0, 7);
    const endMonth = filters.endDate.slice(0, 7);
    return scatterMonthly.filter((row) => {
      const monthKey = String(row.month).slice(0, 7);
      const matchesMonth = (!startMonth || monthKey >= startMonth) && (!endMonth || monthKey <= endMonth);
      const matchesRegion = filters.region === 'All regions' || row.region === filters.region;
      const matchesType = filters.routeType === 'All route types' || row.route_type === filters.routeType;
      return matchesMonth && matchesRegion && matchesType;
    });
  }

  function filterTargetRows(filters) {
    return targetDaily.filter((row) => {
      const matchesDate = App.isBetween(row.date, filters.startDate, filters.endDate);
      const matchesRegion = filters.region === 'All regions' || row.region === filters.region;
      const matchesType = filters.routeType === 'All route types' || row.route_type === filters.routeType;
      return matchesDate && matchesRegion && matchesType;
    });
  }

  function filterOperatorRows(filters) {
    return operatorDaily.filter((row) => App.isBetween(row.date, filters.startDate, filters.endDate));
  }

  function summarizeRoutes(filteredRoutes, filteredTargets) {
    const targetMap = Object.entries(App.groupBy(filteredTargets, (row) => row.route_name)).reduce((acc, [routeName, rows]) => {
      acc[routeName] = {
        bookingTarget: App.sum(rows, 'booking_target'),
        actualBookings: App.sum(rows, 'actual_confirmed_bookings'),
        revenueTarget: App.sum(rows, 'revenue_target'),
        actualRevenue: App.sum(rows, 'actual_net_revenue')
      };
      return acc;
    }, {});

    const base = Object.entries(App.groupBy(filteredRoutes, (row) => row.route_name))
      .map(([routeName, rows]) => {
        const targets = targetMap[routeName] || { bookingTarget: 0, actualBookings: 0, revenueTarget: 0, actualRevenue: 0 };
        return {
          routeName,
          region: rows[0]?.region || 'N/A',
          routeType: rows[0]?.route_type || 'N/A',
          searches: App.sum(rows, 'searches'),
          confirmedBookings: App.sum(rows, 'confirmed_bookings'),
          netRevenue: App.sum(rows, 'net_paid_amount'),
          fillRate: App.ratio(App.sum(rows, 'sold_seats'), App.sum(rows, 'seat_capacity')),
          conversionRate: App.ratio(App.sum(rows, 'confirmed_bookings'), App.sum(rows, 'searches')),
          avgDynamicFare: App.average(rows, 'avg_dynamic_fare'),
          bookingAttainment: App.ratio(targets.actualBookings, targets.bookingTarget),
          revenueAttainment: App.ratio(targets.actualRevenue, targets.revenueTarget)
        };
      });

    const searchMedian = App.median(base.map((row) => row.searches));
    const conversionMedian = App.median(base.map((row) => row.conversionRate));
    const fillMedian = App.median(base.map((row) => row.fillRate));

    return base.map((row) => {
      let action = 'Core route';
      if (row.searches >= searchMedian && row.conversionRate < conversionMedian) {
        action = 'Fix conversion';
      } else if (row.fillRate >= fillMedian * 1.12 && row.bookingAttainment >= 0.95) {
        action = 'Add capacity';
      } else if (row.bookingAttainment < 0.85 || row.revenueAttainment < 0.85) {
        action = 'Grow demand';
      }
      return { ...row, action };
    }).sort((a, b) => b.netRevenue - a.netRevenue);
  }

  function renderInsights(routeSummary, filteredTargets, filteredOperators) {
    const highestPressure = [...routeSummary]
      .sort((a, b) => (b.fillRate * b.searches) - (a.fillRate * a.searches))[0];

    const weakestAttainment = [...routeSummary]
      .filter((row) => row.bookingAttainment > 0)
      .sort((a, b) => a.bookingAttainment - b.bookingAttainment)[0];

    const topOperator = Object.entries(App.groupBy(filteredOperators, (row) => row.operator_name))
      .map(([operatorName, rows]) => ({
        operatorName,
        netRevenue: App.sum(rows, 'net_paid_amount'),
        fillRate: App.ratio(App.sum(rows, 'sold_seats'), App.sum(rows, 'seat_capacity'))
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue)[0];

    const insights = [
      {
        tag: 'Capacity signal',
        title: highestPressure ? `${highestPressure.routeName} looks capacity-constrained` : 'No capacity signal available',
        body: highestPressure
          ? `High demand plus ${App.formatPercent(highestPressure.fillRate, 1)} fill suggest this route is a natural candidate for added inventory or better departure spread.`
          : 'No route matched the selected slice.'
      },
      {
        tag: 'Target risk',
        title: weakestAttainment ? `${weakestAttainment.routeName} is the weakest booking attainment route` : 'No booking target in selection',
        body: weakestAttainment
          ? `Current attainment is ${App.formatPercent(weakestAttainment.bookingAttainment, 1)}. This is where I would ask whether price, schedule fit, or operator quality is holding performance back.`
          : 'No route target data is available in the selected slice.'
      },
      {
        tag: 'Partner concentration',
        title: topOperator ? `${topOperator.operatorName} leads operator revenue` : 'No operator data available',
        body: topOperator
          ? `It contributes ${App.formatCompactCurrency(topOperator.netRevenue)} with ${App.formatPercent(topOperator.fillRate, 1)} fill. Strong dependence on a small set of operators would be worth monitoring.`
          : 'No operator data available in the selected slice.'
      }
    ];

    insightStrip.innerHTML = insights.map((item) => `
      <article class="insight-card">
        <div class="tag">${item.tag}</div>
        <h4>${item.title}</h4>
        <p>${item.body}</p>
      </article>
    `).join('');
  }

  function renderKpis(routeSummary, filteredTargets, filteredOperators) {
    const totalBookings = routeSummary.reduce((acc, row) => acc + row.confirmedBookings, 0);
    const netRevenue = routeSummary.reduce((acc, row) => acc + row.netRevenue, 0);
    const fillRate = App.ratio(
      routeSummary.reduce((acc, row) => acc + row.fillRate * row.searches, 0),
      routeSummary.reduce((acc, row) => acc + row.searches, 0)
    );
    const avgBookingAttainment = App.ratio(
      App.sum(filteredTargets, 'actual_confirmed_bookings'),
      App.sum(filteredTargets, 'booking_target')
    );
    const avgRevenueAttainment = App.ratio(
      App.sum(filteredTargets, 'actual_net_revenue'),
      App.sum(filteredTargets, 'revenue_target')
    );
    const routeCount = routeSummary.length;
    const operatorCount = new Set(filteredOperators.map((row) => row.operator_id)).size;
    const avgDynamicFare = App.average(routeSummary, 'avgDynamicFare');
    const avgRating = App.average(filteredOperators, 'avg_rating');

    const cards = [
      { label: 'Routes in slice', value: App.formatNumber(routeCount), footnote: 'After date / region / type filters' },
      { label: 'Confirmed bookings', value: App.formatNumber(totalBookings), footnote: `${App.formatNumber(operatorCount)} operators active` },
      { label: 'Net ticket sales', value: App.formatCompactCurrency(netRevenue), footnote: 'Route-level filtered view' },
      { label: 'Weighted fill rate', value: App.formatPercent(fillRate, 1), footnote: 'Search-weighted route fill' },
      { label: 'Booking attainment', value: App.formatPercent(avgBookingAttainment, 1), footnote: 'Actual confirmed / target' },
      { label: 'Revenue attainment', value: App.formatPercent(avgRevenueAttainment, 1), footnote: 'Actual revenue / target' },
      { label: 'Avg dynamic fare', value: App.formatCompactCurrency(avgDynamicFare), footnote: 'Useful for price-positioning review' },
      { label: 'Avg operator rating', value: App.formatDecimal(avgRating, 2), footnote: 'Date-filtered operator average' }
    ];

    kpiGrid.innerHTML = cards.map((card) => `
      <article class="kpi-card">
        <div class="kpi-label">${card.label}</div>
        <div class="kpi-value">${card.value}</div>
        <div class="kpi-footnote">${card.footnote}</div>
      </article>
    `).join('');
  }

  function renderScatterChart(filteredScatter) {
    if (!filteredScatter.length) return App.renderEmpty('opsScatterChart');

    const grouped = App.groupBy(filteredScatter, (row) => row.route_type || 'Unknown');
    const traces = Object.entries(grouped).map(([routeType, rows]) => ({
      x: rows.map((row) => Number(row.avg_dynamic_fare) || 0),
      y: rows.map((row) => Number(row.fill_rate) || 0),
      mode: 'markers',
      type: 'scatter',
      name: routeType,
      text: rows.map((row) => `${row.route_name}<br>${App.monthLabel(String(row.month).slice(0, 7))}<br>${row.region}`),
      customdata: rows.map((row) => Number(row.searches) || 0),
      hovertemplate: '%{text}<br>Avg fare: %{x:,.0f} VND<br>Fill rate: %{y:.1%}<br>Searches: %{customdata:,.0f}<extra></extra>',
      marker: {
        size: rows.map((row) => Math.max(10, Math.sqrt(Number(row.searches) || 0) * 1.15)),
        opacity: 0.72,
        line: { width: 1, color: 'rgba(23,51,93,0.12)' }
      }
    }));

    Plotly.newPlot('opsScatterChart', traces, App.plotlyLayout({
      xaxis: { title: 'Average dynamic fare (VND)', tickprefix: '₫' },
      yaxis: { title: 'Fill rate', tickformat: '.0%' }
    }), App.chartConfig);
  }

  function renderOpportunityChart(routeSummary) {
    if (!routeSummary.length) return App.renderEmpty('opsOpportunityChart');

    const grouped = App.groupBy(routeSummary, (row) => row.action);
    const conversionMedian = App.median(routeSummary.map((row) => row.conversionRate));
    const fillMedian = App.median(routeSummary.map((row) => row.fillRate));
    const actionOrder = ['Fix conversion', 'Grow demand', 'Add capacity', 'Core route'];

    const traces = actionOrder.filter((action) => grouped[action]).map((action) => {
      const rows = grouped[action];
      return {
        x: rows.map((row) => row.conversionRate),
        y: rows.map((row) => row.fillRate),
        mode: 'markers',
        type: 'scatter',
        name: action,
        text: rows.map((row) => `${row.routeName}<br>Searches: ${App.formatNumber(row.searches)}<br>Sales: ${App.formatCompactCurrency(row.netRevenue)}`),
        marker: {
          size: rows.map((row) => Math.max(10, Math.sqrt(row.searches) * 0.7)),
          opacity: 0.76,
          line: { width: 1, color: 'rgba(23,51,93,0.12)' }
        },
        hovertemplate: '%{text}<br>Conversion: %{x:.1%}<br>Fill: %{y:.1%}<extra></extra>'
      };
    });

    Plotly.newPlot('opsOpportunityChart', traces, App.plotlyLayout({
      xaxis: { title: 'Conversion rate', tickformat: '.0%' },
      yaxis: { title: 'Fill rate', tickformat: '.0%' },
      shapes: [
        {
          type: 'line',
          x0: conversionMedian, x1: conversionMedian,
          y0: 0, y1: 1,
          line: { color: 'rgba(23,51,93,0.16)', dash: 'dot' }
        },
        {
          type: 'line',
          x0: 0, x1: 1,
          y0: fillMedian, y1: fillMedian,
          line: { color: 'rgba(23,51,93,0.16)', dash: 'dot' }
        }
      ]
    }), App.chartConfig);
  }

  function renderHeatmapChart(filteredRoutes, heatMetric) {
    if (!filteredRoutes.length) return App.renderEmpty('opsHeatmapChart');

    const topRoutes = Object.entries(App.groupBy(filteredRoutes, (row) => row.route_name))
      .map(([routeName, rows]) => ({ routeName, confirmedBookings: App.sum(rows, 'confirmed_bookings') }))
      .sort((a, b) => b.confirmedBookings - a.confirmedBookings)
      .slice(0, 8)
      .map((row) => row.routeName);

    const dayOrder = [
      { num: 1, label: 'Mon' },
      { num: 2, label: 'Tue' },
      { num: 3, label: 'Wed' },
      { num: 4, label: 'Thu' },
      { num: 5, label: 'Fri' },
      { num: 6, label: 'Sat' },
      { num: 7, label: 'Sun' }
    ];

    const metricLabelMap = {
      fill_rate: 'Avg fill rate',
      conversion_rate: 'Avg conversion rate',
      confirmed_bookings: 'Avg confirmed bookings'
    };

    const filteredTop = filteredRoutes.filter((row) => topRoutes.includes(row.route_name));
    const grouped = App.groupBy(filteredTop, (row) => `${row.route_name}__${new Date(row.date).getDay()}`);

    const z = topRoutes.map((routeName) => dayOrder.map((day) => {
      const jsDay = day.num % 7;
      const rows = grouped[`${routeName}__${jsDay}`] || [];
      if (!rows.length) return 0;
      if (heatMetric === 'confirmed_bookings') return App.average(rows, 'confirmed_bookings');
      return App.average(rows, heatMetric);
    })).reverse();

    Plotly.newPlot('opsHeatmapChart', [{
      x: dayOrder.map((row) => row.label),
      y: [...topRoutes].reverse(),
      z,
      type: 'heatmap',
      hoverongaps: false,
      hovertemplate: '%{y}<br>%{x}<br>Value: %{z:.3f}<extra></extra>',
      colorscale: [
        [0, '#edf5ff'],
        [0.5, '#92b7ff'],
        [1, '#1f67ff']
      ]
    }], App.plotlyLayout({
      margin: { l: 170, r: 20, t: 12, b: 30 },
      xaxis: { title: 'Day of week' },
      yaxis: { title: metricLabelMap[heatMetric] || 'Metric' }
    }), App.chartConfig);
  }

  function renderTargetChart(filteredTargets) {
    if (!filteredTargets.length) return App.renderEmpty('opsTargetChart');

    const monthly = Object.entries(App.groupBy(filteredTargets, (row) => App.toMonth(row.date)))
      .map(([month, rows]) => {
        const bookingTarget = App.sum(rows, 'booking_target');
        const actualBookings = App.sum(rows, 'actual_confirmed_bookings');
        return {
          month,
          bookingTarget,
          actualBookings,
          attainment: App.ratio(actualBookings, bookingTarget)
        };
      })
      .sort((a, b) => a.month.localeCompare(b.month));

    Plotly.newPlot('opsTargetChart', [
      {
        x: monthly.map((row) => App.monthLabel(row.month)),
        y: monthly.map((row) => row.bookingTarget),
        type: 'bar',
        name: 'Booking target'
      },
      {
        x: monthly.map((row) => App.monthLabel(row.month)),
        y: monthly.map((row) => row.actualBookings),
        type: 'bar',
        name: 'Actual bookings'
      },
      {
        x: monthly.map((row) => App.monthLabel(row.month)),
        y: monthly.map((row) => row.attainment),
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Attainment rate',
        yaxis: 'y2'
      }
    ], App.plotlyLayout({
      barmode: 'group',
      yaxis: { title: 'Bookings' },
      yaxis2: {
        title: 'Attainment',
        tickformat: '.0%',
        overlaying: 'y',
        side: 'right',
        showgrid: false,
        tickfont: { color: '#6a7f9f' }
      }
    }), App.chartConfig);
  }

  function renderOperatorChart(filteredOperators) {
    if (!filteredOperators.length) return App.renderEmpty('opsOperatorChart');

    const operatorSummary = Object.entries(App.groupBy(filteredOperators, (row) => row.operator_name))
      .map(([operatorName, rows]) => ({
        operatorName,
        netRevenue: App.sum(rows, 'net_paid_amount'),
        totalBookings: App.sum(rows, 'confirmed_bookings'),
        fillRate: App.ratio(App.sum(rows, 'sold_seats'), App.sum(rows, 'seat_capacity')),
        avgRating: App.average(rows, 'avg_rating')
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue)
      .slice(0, 10)
      .reverse();

    Plotly.newPlot('opsOperatorChart', [{
      x: operatorSummary.map((row) => row.netRevenue),
      y: operatorSummary.map((row) => row.operatorName),
      type: 'bar',
      orientation: 'h',
      text: operatorSummary.map((row) => `${App.formatDecimal(row.avgRating, 2)}★`),
      textposition: 'outside',
      cliponaxis: false,
      hovertemplate: '%{y}<br>Revenue: %{x:,.0f} VND<extra></extra>'
    }], App.plotlyLayout({
      margin: { l: 170, r: 32, t: 12, b: 40 },
      xaxis: { title: 'Net ticket sales', tickprefix: '₫' }
    }), App.chartConfig);
  }

  function renderRouteTable(routeSummary) {
    const tbody = document.querySelector('#opsRouteTable tbody');
    if (!tbody) return;

    const rows = routeSummary.slice(0, 12);
    tbody.innerHTML = rows.map((row) => `
      <tr>
        <td title="${row.routeName}">${row.routeName}</td>
        <td>${App.actionBadge(row.action)}</td>
        <td>${App.formatCompactCurrency(row.netRevenue)}</td>
        <td>${App.formatPercent(row.bookingAttainment, 2)}</td>
        <td>${App.formatPercent(row.fillRate, 2)}</td>
      </tr>
    `).join('');
  }

  function renderOperatorTable(filteredOperators) {
    const tbody = document.querySelector('#opsOperatorTable tbody');
    if (!tbody) return;

    const rows = Object.entries(App.groupBy(filteredOperators, (row) => row.operator_name))
      .map(([operatorName, items]) => ({
        operatorName,
        netRevenue: App.sum(items, 'net_paid_amount'),
        confirmedBookings: App.sum(items, 'confirmed_bookings'),
        fillRate: App.ratio(App.sum(items, 'sold_seats'), App.sum(items, 'seat_capacity')),
        avgRating: App.average(items, 'avg_rating')
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue)
      .slice(0, 12);

    tbody.innerHTML = rows.map((row) => `
      <tr>
        <td title="${row.operatorName}">${row.operatorName}</td>
        <td>${App.formatCompactCurrency(row.netRevenue)}</td>
        <td>${App.formatNumber(row.confirmedBookings)}</td>
        <td>${App.formatPercent(row.fillRate, 2)}</td>
        <td>${App.formatDecimal(row.avgRating, 2)}</td>
      </tr>
    `).join('');
  }

  function render() {
    const filters = getFilters();
    App.saveFilters(stateKey, filters);

    const filteredRoutes = filterRouteRows(filters);
    const filteredScatter = filterScatterRows(filters);
    const filteredTargets = filterTargetRows(filters);
    const filteredOperators = filterOperatorRows(filters);
    const routeSummary = summarizeRoutes(filteredRoutes, filteredTargets);

    renderInsights(routeSummary, filteredTargets, filteredOperators);
    renderKpis(routeSummary, filteredTargets, filteredOperators);
    renderScatterChart(filteredScatter);
    renderOpportunityChart(routeSummary);
    renderHeatmapChart(filteredRoutes, filters.heatMetric);
    renderTargetChart(filteredTargets);
    renderOperatorChart(filteredOperators);
    renderRouteTable(routeSummary);
    renderOperatorTable(filteredOperators);
  }

  applyBtn.addEventListener('click', render);
  resetBtn.addEventListener('click', () => {
    startInput.value = minDate;
    endInput.value = maxDate;
    regionSelect.value = 'All regions';
    routeTypeSelect.value = 'All route types';
    heatMetricSelect.value = 'fill_rate';
    render();
  });

  render();
})();
