// Presentation only, loaded by CourseDashboardPage.
export const COURSE_THEME = `
  #header-placeholder:has(+ #admin-dashboard.is-course-admin) .ict-persistent-topbar {
    background: #303448 !important;
    border-bottom: 1px solid #41465d;
    box-shadow: 0 4px 16px #2429471a;
  }
  #header-placeholder:has(+ #admin-dashboard.is-course-admin) .ict-user-fullname {
    color: white !important;
  }
  #header-placeholder:has(+ #admin-dashboard.is-course-admin)
    :is(.ict-user-subinfo, .ict-identity-label, .ict-switcher-label) {
    color: #d4d8ef !important;
  }

  #admin-dashboard.is-course-admin {
    --admin-primary: #514ac6;
    --admin-ink: #252940;
    --admin-border: #e3e5f0;
    --course-shadow: 0 3px 12px #3535610a;
    background: linear-gradient(175deg, #eeefff, #f8f9fd 420px);
  }
  #admin-dashboard.is-course-admin .admin-sidebar {
    box-shadow: 4px 0 16px #30345809;
  }
  @media (min-width: 761px) {
    #admin-dashboard.is-course-admin .admin-layout:not(.is-collapsed) .admin-brand {
      flex-direction: column;
      justify-content: center;
      text-align: center;
      gap: 9px;
      padding: 22px 12px 32px;
      background: radial-gradient(circle at 95% 0%, #ffffff20 0 32%, transparent 33%),
                  linear-gradient(140deg, #7779ed, #514bc4);
      border: 0;
      border-bottom-right-radius: 72px;
    }
    #admin-dashboard.is-course-admin .admin-brand-title { color: white; }
    #admin-dashboard.is-course-admin .admin-brand-subtitle {
      color: #f0f1ff;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    #admin-dashboard.is-course-admin .admin-layout:not(.is-collapsed) .admin-brand-mark {
      width: 60px;
      height: 60px;
      border: 3px solid #ffffff80;
      background: white;
      color: #504ac4;
      font-size: 19px;
      box-shadow: 0 0 0 5px #ffffff26, 0 6px 16px #30289133;
    }
  }
  #admin-dashboard.is-course-admin .admin-brand-mark { border-radius: 50%; }
  #admin-dashboard.is-course-admin .admin-workspace-nav :is(button, a) > .material-icons {
    color: #5956ce;
    background: transparent;
  }
  #admin-dashboard.is-course-admin .admin-workspace-nav [aria-current="true"] {
    background: #eeeefe !important;
    color: #413baf !important;
  }
  #admin-dashboard.is-course-admin .admin-workspace-nav [aria-current="true"] > .material-icons {
    background: #605bd6;
    color: white;
  }
  #admin-dashboard.is-course-admin .admin-sidebar-note {
    background: #f6f6ff;
    border-color: #e4e4fa;
  }

  #admin-dashboard.is-course-admin .admin-summary-card {
    background: white;
    border: 1px solid var(--admin-border);
    box-shadow: var(--course-shadow);
    border-radius: 12px;
  }
  #admin-dashboard.is-course-admin .admin-summary-card::before,
  #admin-dashboard.is-course-admin .admin-summary-card::after { content: none; }
  #admin-dashboard.is-course-admin .admin-summary-icon {
    border-radius: 50%;
    color: var(--kpi-color);
    box-shadow: 0 0 0 3px white, 0 0 0 4px var(--kpi-tint);
  }
  #admin-dashboard.is-course-admin .admin-summary-value {
    color: var(--admin-ink);
    font-variant-numeric: tabular-nums;
  }
  #admin-dashboard.is-course-admin .admin-main .card {
    border: 1px solid var(--admin-border);
    box-shadow: var(--course-shadow) !important;
    border-radius: 12px !important;
  }
  #admin-dashboard.is-course-admin .admin-main .card > .card-header:first-child {
    border-radius: 11px 11px 0 0;
  }
  #admin-dashboard.is-course-admin .admin-main .card-header {
    background: linear-gradient(105deg, #514bc4, #6466d9 65%, #595bce) !important;
    border: 0;
  }
  #admin-dashboard.is-course-admin .admin-main :is(.admin-student-table, .data-table) thead th {
    background: #f3f3fc !important;
    color: #454766 !important;
    border-bottom-color: #e3e3f4 !important;
  }
  #admin-dashboard.is-course-admin .admin-main :is(.admin-student-table, .data-table) tbody tr:hover {
    background: #f6f6ff !important;
  }
  #admin-dashboard.is-course-admin :is(button, a, select, input):focus-visible {
    outline: 3px solid #8386ef;
    outline-offset: 2px;
  }
`;
