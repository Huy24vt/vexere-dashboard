# VeXeRe Portfolio Dashboard

A two-page static dashboard built for a **Data Analyst portfolio** and ready to deploy on **GitHub Pages**.

## What changed in this version

- Shifted the UI from a generic dark BI theme to a more **travel marketplace** feel
- Added more **decision-ready KPIs**: search-to-confirm conversion, take rate, repeat demand share, weighted fill, target attainment, average dynamic fare, average operator rating
- Added **insight strips** so the pages read like a business review, not just a chart collection
- Added a **route opportunity matrix** and **action-tagged route tables**
- Added **data roadmap sections** to show what marts should be requested next in a real team setting

## Pages

### Page 1 — Executive Overview (`index.html`)
- Demand and conversion trend
- Net ticket sales vs platform revenue
- Booking funnel
- Monthly pacing
- Regional benchmark
- App/Web and route-type mix
- Top routes by net ticket sales
- Growth priority routes table

### Page 2 — Route & Operator Diagnostics (`operations.html`)
- Price vs fill-rate scatter
- Route opportunity matrix
- Weekly route heatmap
- Target vs actual attainment
- Operator ranking
- Priority route table
- Operator benchmark table

## Tech stack

- HTML / CSS / Vanilla JavaScript
- Plotly.js for charts
- Papa Parse for CSV loading
- Static hosting compatible with GitHub Pages

## Folder structure

```text
vexere_dashboard_portfolio/
├── index.html
├── operations.html
├── assets/
│   ├── css/styles.css
│   └── js/
│       ├── common.js
│       ├── overview.js
│       └── operations.js
├── data/
│   ├── mart_kpi_daily.csv
│   ├── mart_route_daily.csv
│   ├── mart_operator_daily.csv
│   ├── mart_price_fill_scatter_monthly.csv
│   ├── mart_route_period_summary.csv
│   └── mart_route_target_vs_actual_daily.csv
└── .nojekyll
```

## Deploy to GitHub Pages

1. Create a new GitHub repository.
2. Upload the entire folder contents to the repository root.
3. Go to **Settings → Pages**.
4. Under **Build and deployment**, choose:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/root`
5. Save.
6. Wait for GitHub Pages to publish the site.

## Local preview

Because the dashboard loads CSV files with `fetch`, do **not** open `index.html` directly by double-clicking.
Use a local server instead:

```bash
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

## Notes

- Date filters are applied on both pages.
- Region and route-type filters are applied on **route-level visuals**.
- Operator charts use the operator mart, so they respond to the **date filter** but not to region/route-type filters.
- All numbers are based on the synthetic marts in `/data`; the dashboard structure is meant to feel realistic for a marketplace operations review.
