(async function initOverview() {
  const stateKey = 'vexere-portfolio-overview-filters';
  const startInput = document.getElementById('overviewStartDate');
  const endInput = document.getElementById('overviewEndDate');
  const applyBtn = document.getElementById('overviewApplyBtn');
  const resetBtn = document.getElementById('overviewResetBtn');
  const kpiGrid = document.getElementById('overviewKpiGrid');
  const insightStrip = document.getElementById('overviewInsightStrip');
  const roadmapList = document.getElementById('overviewRoadmapList');

  const [kpiDaily, routeDaily, targetDaily] = await Promise.all([
    App.getDataset('kpiDaily'),
    App.getDataset('routeDaily'),
    App.getDataset('targetDaily')
  ]);

  const sortedDaily = App.sortByDate(kpiDaily, 'date');
  const minDate = sortedDaily[0]?.date;
  const maxDate = sortedDaily[sortedDaily.length - 1]?.date;
  const saved = App.getSavedFilters(stateKey, { startDate: minDate, endDate: maxDate });

  startInput.value = saved.startDate || minDate;
  endInput.value = saved.endDate || maxDate;

  const roadmap = [
    {
      title: 'Search result CTR by operator card',
      body: 'Needed to separate weak demand from weak merchandising. Without impressions and card clicks, search-to-book conversion hides where the leak starts.'
    },
    {
      title: 'Promo and subsidy mart',
      body: 'Route-level discounts, voucher spend, and take-rate after subsidy would make pricing and profit discussion much stronger.'
    },
    {
      title: 'Lead-time and departure slot mart',
      body: 'Booking lead days, hour-of-day, and weekend/holiday flags would help explain route mix, urgency demand, and schedule-fit problems.'
    },
    {
      title: 'First-booker vs repeat-booker cohorts',
      body: 'You already have returning search signals. Extending this to confirmed bookers would make retention and loyalty quality much more credible.'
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
      endDate: endInput.value || maxDate
    };
  }

  function aggregateRouteSlice(filteredRoutes) {
    return Object.entries(App.groupBy(filteredRoutes, (row) => row.route_name)).map(([routeName, rows]) => {
      const confirmedBookings = App.sum(rows, 'confirmed_bookings');
      const searches = App.sum(rows, 'searches');
      const seatCapacity = App.sum(rows, 'seat_capacity');
      const soldSeats = App.sum(rows, 'sold_seats');
      const netRevenue = App.sum(rows, 'net_paid_amount');
      const returningSearches = App.sum(rows, 'returning_user_searches');
      const newSearches = App.sum(rows, 'new_user_searches');
      return {
        routeName,
        routeType: rows[0]?.route_type || 'N/A',
        region: rows[0]?.region || 'N/A',
        confirmedBookings,
        searches,
        netRevenue,
        conversionRate: App.ratio(confirmedBookings, searches),
        fillRate: App.ratio(soldSeats, seatCapacity),
        returningShare: App.ratio(returningSearches, returningSearches + newSearches)
      };
    }).sort((a, b) => b.netRevenue - a.netRevenue);
  }

  function tagRouteAction(routeSummary) {
    const conversionMedian = App.median(routeSummary.map((row) => row.conversionRate));
    const fillMedian = App.median(routeSummary.map((row) => row.fillRate));
    const revenueMedian = App.median(routeSummary.map((row) => row.netRevenue));

    return routeSummary.map((row) => {
      let action = 'Core route';
      if (row.searches >= App.median(routeSummary.map((item) => item.searches)) && row.conversionRate < conversionMedian) {
        action = 'Fix conversion';
      } else if (row.fillRate >= fillMedian * 1.15 && row.netRevenue >= revenueMedian) {
        action = 'Add capacity';
      } else if (row.netRevenue < revenueMedian && row.conversionRate >= conversionMedian) {
        action = 'Grow demand';
      }
      return { ...row, action };
    });
  }

  function renderInsightStrip(filteredDaily, routeSummary, filteredTargets, filteredRoutes) {
    const totalSearches = App.sum(filteredDaily, 'total_searches');
    const appShare = App.ratio(App.sum(filteredDaily, 'app_searches'), totalSearches);
    const strongestRegion = Object.entries(App.groupBy(filteredRoutes, (row) => row.region))
      .map(([region, rows]) => ({ region, netRevenue: App.sum(rows, 'net_paid_amount') }))
      .sort((a, b) => b.netRevenue - a.netRevenue)[0];

    const topGapRoute = Object.entries(App.groupBy(filteredTargets, (row) => row.route_name))
      .map(([routeName, rows]) => {
        const bookingTarget = App.sum(rows, 'booking_target');
        const actualBookings = App.sum(rows, 'actual_confirmed_bookings');
        return {
          routeName,
          gap: bookingTarget - actualBookings,
          attainment: App.ratio(actualBookings, bookingTarget)
        };
      })
      .sort((a, b) => b.gap - a.gap)[0];

    const highestRetentionRoute = [...routeSummary]
      .filter((row) => row.searches > 0)
      .sort((a, b) => b.returningShare - a.returningShare)[0];

    const insights = [
      {
        tag: 'Channel shift',
        title: `${App.formatPercent(appShare, 1)} of searches come from app`,
        body: 'This reinforces a mobile-first marketplace story. App-heavy demand makes conversion, payment UX, and repeat booking experience especially important.'
      },
      {
        tag: 'Regional concentration',
        title: `${strongestRegion?.region || 'N/A'} is the largest revenue region`,
        body: `It contributes ${App.formatCompactCurrency(strongestRegion?.netRevenue || 0)} in net ticket sales during the selected period.`
      },
      {
        tag: 'Route risk',
        title: `${topGapRoute?.routeName || 'N/A'} has the biggest booking gap`,
        body: topGapRoute
          ? `Attainment is only ${App.formatPercent(topGapRoute.attainment, 1)}, making it the clearest route-level candidate for pricing, merchandising, or supply fixes.`
          : 'No target gap available in the selected window.'
      }
    ];

    if (highestRetentionRoute?.routeName) {
      insights[1].body += ` Highest returning-search share in this slice is ${highestRetentionRoute.routeName} at ${App.formatPercent(highestRetentionRoute.returningShare, 1)}.`;
    }

    insightStrip.innerHTML = insights.map((item) => `
      <article class="insight-card">
        <div class="tag">${item.tag}</div>
        <h4>${item.title}</h4>
        <p>${item.body}</p>
      </article>
    `).join('');
  }

  function renderKpis(filteredDaily, filteredRoutes) {
    const totalSearches = App.sum(filteredDaily, 'total_searches');
    const totalBookings = App.sum(filteredDaily, 'total_bookings');
    const confirmedBookings = App.sum(filteredDaily, 'confirmed_bookings');
    const cancelledBookings = App.sum(filteredDaily, 'cancelled_bookings');
    const netRevenue = App.sum(filteredDaily, 'net_paid_amount');
    const platformRevenue = App.sum(filteredDaily, 'platform_revenue');
    const appSearches = App.sum(filteredDaily, 'app_searches');
    const returningSearches = App.sum(filteredRoutes, 'returning_user_searches');
    const newSearches = App.sum(filteredRoutes, 'new_user_searches');
    const soldSeats = App.sum(filteredRoutes, 'sold_seats');
    const seatCapacity = App.sum(filteredRoutes, 'seat_capacity');

    const confirmConversion = App.ratio(confirmedBookings, totalSearches);
    const cancellationRate = App.ratio(cancelledBookings, totalBookings);
    const takeRate = App.ratio(platformRevenue, netRevenue);
    const avgOrderValue = App.ratio(netRevenue, totalBookings);
    const appShare = App.ratio(appSearches, totalSearches);
    const repeatDemandShare = App.ratio(returningSearches, returningSearches + newSearches);
    const fillRate = App.ratio(soldSeats, seatCapacity);

    const cards = [
      { label: 'Searches', value: App.formatNumber(totalSearches), footnote: `${App.formatPercent(appShare, 1)} app share` },
      { label: 'Confirmed bookings', value: App.formatNumber(confirmedBookings), footnote: `${App.formatNumber(cancelledBookings)} cancelled` },
      { label: 'Search → confirm', value: App.formatPercent(confirmConversion, 2), footnote: 'Core marketplace conversion' },
      { label: 'Net ticket sales', value: App.formatCompactCurrency(netRevenue), footnote: `Platform revenue ${App.formatCompactCurrency(platformRevenue)}` },
      { label: 'Take rate', value: App.formatPercent(takeRate, 2), footnote: 'Platform revenue / sales' },
      { label: 'Avg order value', value: App.formatCompactCurrency(avgOrderValue), footnote: 'Net sales / total bookings' },
      { label: 'Repeat demand share', value: App.formatPercent(repeatDemandShare, 1), footnote: 'Returning vs new search mix' },
      { label: 'Capacity utilization', value: App.formatPercent(fillRate, 1), footnote: 'Sold seats / capacity' }
    ];

    kpiGrid.innerHTML = cards.map((card) => `
      <article class="kpi-card">
        <div class="kpi-label">${card.label}</div>
        <div class="kpi-value">${card.value}</div>
        <div class="kpi-footnote">${card.footnote}</div>
      </article>
    `).join('');
  }

  function renderDemandChart(filteredDaily) {
    if (!filteredDaily.length) return App.renderEmpty('overviewDemandChart');

    const dates = filteredDaily.map((row) => row.date);
    const conversion = filteredDaily.map((row) => App.ratio(Number(row.confirmed_bookings) || 0, Number(row.total_searches) || 0));

    Plotly.newPlot('overviewDemandChart', [
      {
        x: dates,
        y: filteredDaily.map((row) => Number(row.total_searches) || 0),
        type: 'bar',
        name: 'Searches'
      },
      {
        x: dates,
        y: filteredDaily.map((row) => Number(row.confirmed_bookings) || 0),
        type: 'scatter',
        mode: 'lines',
        name: 'Confirmed bookings',
        yaxis: 'y2',
        line: { width: 3 }
      },
      {
        x: dates,
        y: conversion,
        type: 'scatter',
        mode: 'lines',
        name: 'Conversion rate',
        yaxis: 'y3',
        line: { width: 2, dash: 'dot' }
      }
    ], App.plotlyLayout({
      barmode: 'overlay',
      yaxis: { title: 'Searches' },
      yaxis2: {
        title: 'Confirmed bookings',
        overlaying: 'y',
        side: 'right',
        showgrid: false,
        tickfont: { color: '#6a7f9f' }
      },
      yaxis3: {
        title: 'Conversion',
        tickformat: '.0%',
        anchor: 'free',
        overlaying: 'y',
        side: 'right',
        position: 0.96,
        showgrid: false,
        tickfont: { color: '#6a7f9f' }
      }
    }), App.chartConfig);
  }

  function renderRevenueChart(filteredDaily) {
    if (!filteredDaily.length) return App.renderEmpty('overviewRevenueChart');

    const dates = filteredDaily.map((row) => row.date);
    Plotly.newPlot('overviewRevenueChart', [
      {
        x: dates,
        y: filteredDaily.map((row) => Number(row.net_paid_amount) || 0),
        type: 'scatter',
        mode: 'lines',
        fill: 'tozeroy',
        name: 'Net ticket sales',
        line: { width: 3 }
      },
      {
        x: dates,
        y: filteredDaily.map((row) => Number(row.platform_revenue) || 0),
        type: 'scatter',
        mode: 'lines',
        name: 'Platform revenue',
        line: { width: 2 }
      }
    ], App.plotlyLayout({
      yaxis: { tickprefix: '₫' }
    }), App.chartConfig);
  }

  function renderFunnelChart(filteredDaily) {
    if (!filteredDaily.length) return App.renderEmpty('overviewFunnelChart');

    const searches = App.sum(filteredDaily, 'total_searches');
    const totalBookings = App.sum(filteredDaily, 'total_bookings');
    const confirmedBookings = App.sum(filteredDaily, 'confirmed_bookings');

    Plotly.newPlot('overviewFunnelChart', [{
      type: 'funnel',
      y: ['Searches', 'Bookings created', 'Confirmed bookings'],
      x: [searches, totalBookings, confirmedBookings],
      textinfo: 'value+percent previous',
      connector: { line: { color: 'rgba(31,103,255,0.22)', dash: 'solid' } }
    }], App.plotlyLayout({
      margin: { l: 120, r: 24, t: 12, b: 24 },
      showlegend: false
    }), App.chartConfig);
  }

  function renderChannelChart(filteredDaily) {
    if (!filteredDaily.length) return App.renderEmpty('overviewChannelChart');
    const appSearches = App.sum(filteredDaily, 'app_searches');
    const webSearches = App.sum(filteredDaily, 'web_searches');

    Plotly.newPlot('overviewChannelChart', [{
      values: [appSearches, webSearches],
      labels: ['App', 'Web'],
      type: 'pie',
      hole: 0.62,
      textinfo: 'label+percent',
      sort: false
    }], App.plotlyLayout({
      margin: { l: 12, r: 12, t: 12, b: 12 },
      showlegend: false
    }), App.chartConfig);
  }

  function renderMonthlyChart(filteredDaily) {
    if (!filteredDaily.length) return App.renderEmpty('overviewMonthlyChart');

    const monthly = Object.entries(App.groupBy(filteredDaily, (row) => App.toMonth(row.date)))
      .map(([month, rows]) => ({
        month,
        netRevenue: App.sum(rows, 'net_paid_amount'),
        confirmedBookings: App.sum(rows, 'confirmed_bookings')
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    Plotly.newPlot('overviewMonthlyChart', [
      {
        x: monthly.map((row) => App.monthLabel(row.month)),
        y: monthly.map((row) => row.netRevenue),
        type: 'bar',
        name: 'Net ticket sales'
      },
      {
        x: monthly.map((row) => App.monthLabel(row.month)),
        y: monthly.map((row) => row.confirmedBookings),
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Confirmed bookings',
        yaxis: 'y2'
      }
    ], App.plotlyLayout({
      yaxis: { title: 'Sales', tickprefix: '₫' },
      yaxis2: {
        title: 'Bookings',
        overlaying: 'y',
        side: 'right',
        showgrid: false,
        tickfont: { color: '#6a7f9f' }
      }
    }), App.chartConfig);
  }

  function renderRegionChart(filteredRoutes) {
    if (!filteredRoutes.length) return App.renderEmpty('overviewRegionChart');

    const summary = Object.entries(App.groupBy(filteredRoutes, (row) => row.region || 'Unknown'))
      .map(([region, rows]) => ({
        region,
        searches: App.sum(rows, 'searches'),
        confirmedBookings: App.sum(rows, 'confirmed_bookings'),
        netRevenue: App.sum(rows, 'net_paid_amount'),
        conversionRate: App.ratio(App.sum(rows, 'confirmed_bookings'), App.sum(rows, 'searches'))
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue)
      .slice(0, 6);

    Plotly.newPlot('overviewRegionChart', [
      {
        x: summary.map((row) => row.region),
        y: summary.map((row) => row.netRevenue),
        type: 'bar',
        name: 'Net ticket sales'
      },
      {
        x: summary.map((row) => row.region),
        y: summary.map((row) => row.conversionRate),
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Conversion rate',
        yaxis: 'y2'
      }
    ], App.plotlyLayout({
      yaxis: { title: 'Sales', tickprefix: '₫' },
      yaxis2: {
        title: 'Conversion',
        tickformat: '.0%',
        overlaying: 'y',
        side: 'right',
        showgrid: false,
        tickfont: { color: '#6a7f9f' }
      }
    }), App.chartConfig);
  }

  function renderRouteTypeChart(filteredRoutes) {
    if (!filteredRoutes.length) return App.renderEmpty('overviewRouteTypeChart');

    const routeTypeSummary = Object.entries(App.groupBy(filteredRoutes, (row) => row.route_type || 'Unknown'))
      .map(([routeType, rows]) => ({
        routeType,
        confirmedBookings: App.sum(rows, 'confirmed_bookings')
      }))
      .sort((a, b) => b.confirmedBookings - a.confirmedBookings);

    Plotly.newPlot('overviewRouteTypeChart', [{
      type: 'pie',
      labels: routeTypeSummary.map((row) => row.routeType),
      values: routeTypeSummary.map((row) => row.confirmedBookings),
      hole: 0.58,
      textinfo: 'label+percent'
    }], App.plotlyLayout({
      margin: { l: 12, r: 12, t: 12, b: 12 },
      showlegend: false
    }), App.chartConfig);
  }

  function renderTopRoutesChart(routeSummary) {
    if (!routeSummary.length) return App.renderEmpty('overviewTopRoutesChart');
    const topRoutes = routeSummary.slice(0, 10).reverse();

    Plotly.newPlot('overviewTopRoutesChart', [{
      x: topRoutes.map((row) => row.netRevenue),
      y: topRoutes.map((row) => row.routeName),
      type: 'bar',
      orientation: 'h',
      text: topRoutes.map((row) => App.formatCompactCurrency(row.netRevenue)),
      textposition: 'outside',
      cliponaxis: false,
      name: 'Net ticket sales'
    }], App.plotlyLayout({
      margin: { l: 210, r: 34, t: 12, b: 40 },
      xaxis: { tickprefix: '₫' }
    }), App.chartConfig);
  }

  function renderRouteTable(routeSummary) {
    const tbody = document.querySelector('#overviewRouteTable tbody');
    if (!tbody) return;

    const rows = tagRouteAction(routeSummary).slice(0, 10);
    tbody.innerHTML = rows.map((row) => `
      <tr>
        <td title="${row.routeName}">${row.routeName}</td>
        <td>${App.actionBadge(row.action)}</td>
        <td>${App.formatCompactCurrency(row.netRevenue)}</td>
        <td>${App.formatPercent(row.conversionRate, 2)}</td>
        <td>${App.formatPercent(row.fillRate, 2)}</td>
      </tr>
    `).join('');
  }

  function render() {
    const filters = getFilters();
    App.saveFilters(stateKey, filters);

    const filteredDaily = sortedDaily.filter((row) => App.isBetween(row.date, filters.startDate, filters.endDate));
    const filteredRoutes = routeDaily.filter((row) => App.isBetween(row.date, filters.startDate, filters.endDate));
    const filteredTargets = targetDaily.filter((row) => App.isBetween(row.date, filters.startDate, filters.endDate));
    const routeSummary = aggregateRouteSlice(filteredRoutes);

    renderInsightStrip(filteredDaily, routeSummary, filteredTargets, filteredRoutes);
    renderKpis(filteredDaily, filteredRoutes);
    renderDemandChart(filteredDaily);
    renderRevenueChart(filteredDaily);
    renderFunnelChart(filteredDaily);
    renderChannelChart(filteredDaily);
    renderMonthlyChart(filteredDaily);
    renderRegionChart(filteredRoutes);
    renderRouteTypeChart(filteredRoutes);
    renderTopRoutesChart(routeSummary);
    renderRouteTable(routeSummary);
  }

  applyBtn.addEventListener('click', render);
  resetBtn.addEventListener('click', () => {
    startInput.value = minDate;
    endInput.value = maxDate;
    render();
  });

  render();
})();
