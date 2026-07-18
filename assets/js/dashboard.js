/**
 * CensusPro — Role-based dashboards (KPIs + Charts + Widgets)
 */
(() => {
    const dateLocale = () => (typeof I18n !== 'undefined' ? I18n.getDateLocale() : 'ar-SY');
    const formatNum = (value) => Number(value ?? 0).toLocaleString(dateLocale());
    const interpolate = (template, params) => Object.entries(params).reduce(
        (acc, [key, val]) => acc.replaceAll(`{${key}}`, String(val)),
        template,
    );

    const KPI_DEFS = {
        citizens: { labelKey: 'dashboard.kpi.citizens', icon: 'bi-people', color: '' },
        families: { labelKey: 'dashboard.kpi.families', icon: 'bi-house-heart', color: 'green' },
        males: { labelKey: 'dashboard.kpi.males', icon: 'bi-gender-male', color: 'teal' },
        females: { labelKey: 'dashboard.kpi.females', icon: 'bi-gender-female', color: 'pink' },
        employees: { labelKey: 'dashboard.kpi.employees', icon: 'bi-person-gear', color: 'orange' },
        provinces: { labelKey: 'dashboard.kpi.provinces', icon: 'bi-geo-alt', color: 'purple', sub: 'activeCycle' },
        regions: { labelKey: 'dashboard.kpi.regions', icon: 'bi-map', color: 'purple' },
        pending_approvals: { labelKey: 'dashboard.kpi.pendingApprovals', icon: 'bi-hourglass-split', color: 'orange' },
        open_complaints: { labelKey: 'dashboard.kpi.openComplaints', icon: 'bi-chat-left-text', color: 'pink' },
        active_users: { labelKey: 'dashboard.kpi.activeUsers', icon: 'bi-person-check', color: 'teal' },
        my_tasks_pending: { labelKey: 'dashboard.kpi.myTasksPending', icon: 'bi-clock', color: 'orange' },
        my_tasks_in_progress: { labelKey: 'dashboard.kpi.myTasksInProgress', icon: 'bi-play-circle', color: 'teal' },
        citizens_entered_today: { labelKey: 'dashboard.kpi.citizensEnteredToday', icon: 'bi-pencil-square', color: 'green' },
        my_field_visits: { labelKey: 'dashboard.kpi.myFieldVisits', icon: 'bi-pin-map', color: 'purple' },
        approved_today: { labelKey: 'dashboard.kpi.approvedToday', icon: 'bi-check-circle', color: 'green' },
        incomplete_records: { labelKey: 'dashboard.kpi.incompleteRecords', icon: 'bi-exclamation-triangle', color: 'orange' },
        avg_completeness: { labelKey: 'dashboard.kpi.avgCompleteness', icon: 'bi-patch-check', color: 'teal', suffix: '%' },
        field_visits: { labelKey: 'dashboard.kpi.fieldVisits', icon: 'bi-geo-alt', color: 'purple' },
    };

    let greetingTimer;
    let eventAbort;
    let currentProfile = null;
    const drillModal = () => bootstrap.Modal.getOrCreateInstance(document.getElementById('drilldownModal'));
    const compareModal = () => bootstrap.Modal.getOrCreateInstance(document.getElementById('compareModal'));

    function esc(text) {
        const d = document.createElement('div');
        d.textContent = text ?? '';
        return d.innerHTML;
    }

    initPage('dashboard', async () => {
        if (!auth.hasPermission('dashboard.view')) return denyAccess();

        initGreeting();
        bindEvents();
        await loadAll();
        PageRegistry.registerReload('dashboard', () => loadAll());
    }, () => {
        if (greetingTimer) clearInterval(greetingTimer);
        eventAbort?.abort();
    });

    function initGreeting() {
        const now = new Date();
        const h = now.getHours();
        const user = auth.getUser();
        const name = user ? user.name : t('dashboard.greetingUserFallback', 'User');
        const greetWord = h < 12
            ? t('dashboard.greetingMorning', 'Good morning')
            : t('dashboard.greetingEvening', 'Good evening');
        const greetingJoin = t('dashboard.greetingJoin', ',');

        document.getElementById('greetingMsg').textContent = `${greetWord}${greetingJoin} ${name}`;
        document.getElementById('greetingTime').textContent = now.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
        document.getElementById('greetingDate').textContent = now.toLocaleDateString(dateLocale(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

        greetingTimer = setInterval(() => {
            const n = new Date();
            const el = document.getElementById('greetingTime');
            if (el) el.textContent = n.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
        }, 60000);
    }

    function bindEvents() {
        eventAbort?.abort();
        eventAbort = new AbortController();
        const { signal } = eventAbort;

        document.getElementById('refreshBtn')?.addEventListener('click', loadAll, { signal });
        document.getElementById('compareBtn')?.addEventListener('click', openCompare, { signal });
        document.getElementById('runCompareBtn')?.addEventListener('click', runCompare, { signal });
    }

    async function loadAll() {
        showSpinner();
        try {
            const [kpis, charts, widgets] = await Promise.all([
                api.get('/dashboard/kpis'),
                api.get('/dashboard/charts'),
                api.get('/dashboard/widgets'),
            ]);

            currentProfile = kpis.profile || charts.profile || widgets.profile;
            applyDashboardProfile(currentProfile);
            renderKpis(kpis);
            try { renderCharts(charts); } catch (e) { console.error('Charts error:', e); }
            try { renderWidgets(widgets); } catch (e) { console.error('Widgets error:', e); }

            const lastUpdatedEl = document.getElementById('lastUpdated');
            if (lastUpdatedEl) {
                const updatedAt = new Date(kpis.generated_at || Date.now()).toLocaleString(dateLocale());
                lastUpdatedEl.textContent = `${t('dashboard.lastUpdated', 'Last updated')}: ${updatedAt}`;
            }
        } catch (e) {
            if (api.isAborted(e)) return;
            renderLoadErrorInKpiRow(e);
            toast(e.message, 'error');
        } finally {
            hideSpinner();
        }
    }

    function applyDashboardProfile(profile) {
        if (!profile) return;

        const titleEl = document.getElementById('dashboardTitle');
        const subEl = document.getElementById('greetingSub');
        const badgeEl = document.getElementById('dashboardRoleBadge');
        const locale = (typeof I18n !== 'undefined' && typeof I18n.getLocale === 'function')
            ? I18n.getLocale()
            : (document.documentElement.lang || 'ar');
        const pageTitle = locale === 'en'
            ? (profile.title_en || profile.title || t('pages.dashboard'))
            : (profile.title || profile.title_en || t('pages.dashboard'));
        const subtitle = locale === 'en'
            ? (profile.subtitle_en || profile.subtitle || '')
            : (profile.subtitle || profile.subtitle_en || '');
        const roleLabel = locale === 'en'
            ? (profile.role_label_en || profile.role_label || '')
            : (profile.role_label || profile.role_label_en || '');

        if (titleEl) titleEl.textContent = pageTitle;
        if (subEl) subEl.textContent = subtitle;
        if (badgeEl) badgeEl.textContent = roleLabel;

        document.title = `${pageTitle} — CensusPro`;

        const sections = profile.sections || {};
        const features = profile.features || {};

        document.querySelectorAll('[data-dashboard-chart]').forEach((el) => {
            const key = el.dataset.dashboardChart;
            el.classList.toggle('d-none', !(sections.charts || []).includes(key));
        });

        document.querySelectorAll('[data-dashboard-chart-row]').forEach((row) => {
            const visible = Array.from(row.querySelectorAll('[data-dashboard-chart]'))
                .some((el) => !el.classList.contains('d-none'));
            row.classList.toggle('d-none', !visible);
        });

        const chartsSection = document.getElementById('chartsSection');
        if (chartsSection) {
            const hasCharts = (sections.charts || []).length > 0;
            chartsSection.classList.toggle('d-none', !hasCharts);
        }

        document.querySelectorAll('[data-dashboard-widget]').forEach((el) => {
            const key = el.dataset.dashboardWidget;
            el.classList.toggle('d-none', !(sections.widgets || []).includes(key));
        });

        const widgetsSection = document.getElementById('widgetsSection');
        if (widgetsSection) {
            const hasWidgets = (sections.widgets || []).length > 0;
            widgetsSection.classList.toggle('d-none', !hasWidgets);
        }

        document.querySelectorAll('[data-dashboard-feature]').forEach((el) => {
            const key = el.dataset.dashboardFeature;
            el.classList.toggle('d-none', !features[key]);
        });
    }

    function renderKpis(data) {
        const row = document.getElementById('kpiRow');
        if (!row) return;

        const keys = (data.profile?.sections?.kpis) || Object.keys(KPI_DEFS);
        row.innerHTML = keys.map((key) => {
            const def = KPI_DEFS[key] || { labelKey: '', icon: 'bi-bar-chart', color: '' };
            const colorClass = def.color ? ` ${def.color}` : '';
            const label = def.labelKey ? t(def.labelKey, key) : key;
            return `<div class="col-sm-6 col-xl-${keys.length <= 4 ? '3' : '2'}">
                <div class="kpi-card">
                    <div class="kpi-icon${colorClass}"><i class="bi ${def.icon}"></i></div>
                    <div class="kpi-data">
                        <div class="kpi-value" data-kpi="${key}">
                            <span class="skeleton skeleton-kpi d-inline-block"></span>
                        </div>
                        <div class="kpi-label">${label}</div>
                        ${def.sub === 'activeCycle' ? '<div class="kpi-sub" id="activeCycleLabel"></div>' : ''}
                    </div>
                </div>
            </div>`;
        }).join('');

        keys.forEach((key, idx) => {
            const el = row.querySelector(`[data-kpi="${key}"]`);
            if (!el) return;

            const def = KPI_DEFS[key] || {};
            let val = data[key];
            if (key === 'avg_completeness') val = data.avg_completeness ?? data[key];

            const num = Number(val ?? 0);
            el.dataset.countupTarget = num;
            const revealDelay = 80 + (idx * 45);
            window.setTimeout(() => {
                el.querySelectorAll('.skeleton').forEach((s) => s.remove());
                animateKpiValue(el, num, def);
            }, revealDelay);
        });

        const cycleEl = document.getElementById('activeCycleLabel');
        if (cycleEl && data.active_cycle) {
            cycleEl.textContent = interpolate(
                t('dashboard.activeCycle', 'Cycle {year}: {name}'),
                { year: data.active_cycle.year, name: data.active_cycle.name },
            );
        }
    }

    function animateKpiValue(el, num, def) {
        const locale = dateLocale();
        const duration = 900;
        const start = performance.now();
        const target = Number.isFinite(num) ? num : 0;
        const suffix = def?.suffix || '';

        const format = (value) => {
            if (suffix) return `${Math.round(value)}${suffix}`;
            return Math.round(value).toLocaleString(locale);
        };

        const tick = (now) => {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            el.textContent = format(target * eased);
            if (progress < 1) {
                requestAnimationFrame(tick);
            }
        };

        el.textContent = format(0);
        requestAnimationFrame(tick);
    }

    function renderLoadErrorInKpiRow(error) {
        const row = document.getElementById('kpiRow');
        if (!row) return;
        const msg = t('dashboard.loadError', 'Unable to load dashboard data.');
        const details = error?.message ? esc(error.message) : '';
        const retryHint = t('dashboard.loadErrorHint', 'Please press Refresh to try again.');
        row.innerHTML = `<div class="col-12">
            <div class="alert alert-danger mb-0 d-flex align-items-start gap-2" role="alert">
                <i class="bi bi-exclamation-triangle-fill mt-1"></i>
                <div>
                    <div class="fw-semibold">${esc(msg)}</div>
                    ${details ? `<div class="small opacity-75">${details}</div>` : ''}
                    <div class="small mt-1">${esc(retryHint)}</div>
                </div>
            </div>
        </div>`;
    }

    function revealChart(name) {
        document.querySelector(`[data-skeleton="${name}"]`)?.classList.add('d-none');
        const map = {
            pyramid: 'pyramidChart',
            geo: 'geoChart',
            gender: 'genderChart',
            marital: 'maritalChart',
            education: 'educationChart',
            age: 'ageChart',
            unemployment: 'unemploymentChart',
            trends: 'trendsChart',
            my_tasks_status: 'myTasksChart',
            approval_status: 'approvalStatusChart',
            completeness_distribution: 'completenessDistChart',
        };
        document.getElementById(map[name])?.classList.remove('d-none');
        if (name === 'heatmap') {
            document.querySelector('[data-skeleton="heatmap"]')?.classList.add('d-none');
            document.getElementById('heatmapGrid')?.classList.remove('d-none');
        }
    }

    function renderCharts(data) {
        const safe = (name, fn) => {
            try { fn(); } catch (err) { console.error(`Chart [${name}]:`, err); }
        };

        if (data.pyramid) safe('pyramid', () => {
            revealChart('pyramid');
            CPCharts.pyramid(document.getElementById('pyramidChart'), data.pyramid.labels, data.pyramid.male, data.pyramid.female);
        });

        if (data.geo_distribution) safe('geo', () => {
            revealChart('geo');
            const geo = data.geo_distribution;
            const chart = CPCharts.bar(document.getElementById('geoChart'), geo.labels, [{ label: t('dashboard.chartLabel.population', 'Population'), data: geo.data }]);
            if (currentProfile?.features?.drilldown) {
                document.getElementById('geoChart').onclick = async (evt) => {
                    const pts = chart.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true);
                    if (!pts.length) return;
                    const idx = pts[0].index;
                    const provinceId = geo.ids?.[idx];
                    if (provinceId) await showDrilldown(provinceId, geo.labels[idx]);
                };
            }
        });

        if (data.gender) safe('gender', () => {
            revealChart('gender');
            const g = data.gender;
            const labels = g.labels || [t('dashboard.chartLabel.male', 'Male'), t('dashboard.chartLabel.female', 'Female')];
            const values = g.data || [g.male ?? 0, g.female ?? 0];
            CPCharts.doughnut(document.getElementById('genderChart'), labels, values);
        });

        if (data.marital_status) safe('marital', () => {
            revealChart('marital');
            CPCharts.doughnut(document.getElementById('maritalChart'), data.marital_status.labels, data.marital_status.data);
        });

        if (data.education) safe('education', () => {
            revealChart('education');
            CPCharts.bar(document.getElementById('educationChart'), data.education.labels, [{ label: t('dashboard.chartLabel.count', 'Count'), data: data.education.data }], { horizontal: true });
        });

        if (data.age_distribution) safe('age', () => {
            revealChart('age');
            CPCharts.bar(document.getElementById('ageChart'), data.age_distribution.labels, [{ label: t('dashboard.chartLabel.count', 'Count'), data: data.age_distribution.data }]);
        });

        if (data.unemployment) safe('unemployment', () => {
            revealChart('unemployment');
            const u = data.unemployment;
            const el = document.getElementById('unemploymentOverall');
            const overall = u.overall ?? u.overall_rate;
            if (el && overall != null) el.textContent = overall + '%';
            const chartData = u.data || u.rates || [];
            CPCharts.bar(document.getElementById('unemploymentChart'), u.labels, [{ label: t('dashboard.chartLabel.unemploymentRate', 'Unemployment rate %'), data: chartData }]);
        });

        if (data.trends) safe('trends', () => {
            revealChart('trends');
            CPCharts.line(document.getElementById('trendsChart'), data.trends.labels, [{ label: t('dashboard.chartLabel.population', 'Population'), data: data.trends.citizens }]);
        });

        if (data.heatmap) safe('heatmap', () => {
            revealChart('heatmap');
            CPCharts.heatmap(document.getElementById('heatmapGrid'), data.heatmap);
        });

        if (data.my_tasks_status) safe('my_tasks_status', () => {
            revealChart('my_tasks_status');
            CPCharts.doughnut(document.getElementById('myTasksChart'), data.my_tasks_status.labels, data.my_tasks_status.data);
        });

        if (data.approval_status) safe('approval_status', () => {
            revealChart('approval_status');
            CPCharts.doughnut(document.getElementById('approvalStatusChart'), data.approval_status.labels, data.approval_status.data);
        });

        if (data.completeness_distribution) safe('completeness_distribution', () => {
            revealChart('completeness_distribution');
            CPCharts.bar(document.getElementById('completenessDistChart'), data.completeness_distribution.labels, [{ label: t('dashboard.chartLabel.count', 'Count'), data: data.completeness_distribution.data }]);
        });
    }

    async function showDrilldown(provinceId, name) {
        try {
            const data = await api.get(`/dashboard/provinces/${provinceId}/stats`);
            document.getElementById('drilldownTitle').textContent = `${t('dashboard.drilldown.titlePrefix', 'Details')}: ${name}`;
            document.getElementById('drilldownBody').innerHTML = `
                <p class="text-muted small">${t('dashboard.drilldown.totalCitizens', 'Total citizens')}: <strong>${formatNum(data.totals.citizens)}</strong>
                | ${t('dashboard.drilldown.totalFamilies', 'Families')}: <strong>${formatNum(data.totals.families)}</strong></p>
                <div class="table-responsive"><table class="table table-sm">
                <thead><tr><th>${t('dashboard.drilldown.region', 'Region')}</th><th>${t('dashboard.drilldown.citizens', 'Citizens')}</th><th>${t('dashboard.drilldown.males', 'Males')}</th><th>${t('dashboard.drilldown.females', 'Females')}</th><th>${t('dashboard.drilldown.families', 'Families')}</th></tr></thead>
                <tbody>${(data.regions || []).map((r) => `<tr>
                    <td>${r.name}</td><td>${formatNum(r.citizens)}</td><td>${formatNum(r.males)}</td><td>${formatNum(r.females)}</td><td>${formatNum(r.families)}</td>
                </tr>`).join('')}</tbody></table></div>`;
            drillModal().show();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    function renderWidgets(data) {
        renderLatestCitizens(data.latest_citizens);
        renderSystemAlerts(data.system_alerts || data.latest_operations);
        renderTasksSummary(data.tasks_summary);
        renderCompleteness(data.completeness || data.incomplete_records);
        renderComplaintsSummary(data.complaints_summary);
        renderMyTasks(data.my_tasks);
        renderMyRecentEntries(data.my_recent_entries);
        renderUpcomingFieldVisits(data.upcoming_field_visits);
        renderPendingApprovals(data.pending_approvals);
        renderIncompleteRecords(data.incomplete_records);
        renderFieldVisitsSummary(data.field_visits_summary);
    }

    function renderLatestCitizens(citizens) {
        const lc = document.getElementById('latestCitizensWidget');
        if (!lc) return;
        citizens = citizens || [];
        if (citizens.length === 0) {
            lc.innerHTML = emptyState('bi-people', t('dashboard.empty.latestCitizens', 'No recent records'));
            return;
        }
        lc.innerHTML = citizens.slice(0, 5).map((c, i) => {
            const initials = (c.full_name || '?').charAt(0);
            const colors = ['avatar-navy', 'avatar-teal', 'avatar-purple', 'avatar-success', 'avatar-warning'];
            return `<div class="citizen-list-item">
                <div class="avatar avatar-sm ${colors[i % 5]}">${initials}</div>
                <div class="citizen-info">
                    <a href="citizen-profile.html?id=${c.id}" class="citizen-name text-decoration-none text-reset">${esc(c.full_name)}</a>
                    <div class="citizen-meta"><i class="bi bi-geo-alt-fill me-1 text-muted"></i>${esc(c.province || '—')}</div>
                </div>
                <span class="badge badge-active small">${esc(c.national_id || '')}</span>
            </div>`;
        }).join('');
    }

    function renderSystemAlerts(alerts) {
        const sa = document.getElementById('systemAlertsWidget');
        if (!sa) return;
        alerts = alerts || [];
        if (alerts.length === 0) {
            sa.innerHTML = emptyState('bi-bell-slash', t('dashboard.empty.alerts', 'No alerts'));
            return;
        }
        sa.innerHTML = alerts.slice(0, 5).map((a) => {
            const iconMap = { create: 'bi-plus-circle text-success', update: 'bi-pencil text-warning', delete: 'bi-trash text-danger' };
            const icon = iconMap[a.action?.toLowerCase()] || 'bi-info-circle text-info';
            const actionLabel = a.action_label || a.action || a.title || t('dashboard.widget.alertDefaultAction', 'Operation');
            return `<div class="alert-list-item">
                <div class="alert-icon bg-light"><i class="bi ${icon}"></i></div>
                <div class="alert-body">
                    <div class="alert-msg">${esc(actionLabel)}</div>
                    <div class="alert-time">${esc(a.user || t('common.none', '—'))} · ${a.created_at ? new Date(a.created_at).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) : ''}</div>
                </div>
            </div>`;
        }).join('');
        const notifBadge = document.getElementById('notifCountBadge');
        if (notifBadge) {
            notifBadge.textContent = alerts.length;
            notifBadge.classList.toggle('d-none', alerts.length === 0);
        }
    }

    function renderTasksSummary(ts) {
        ts = ts || {};
        const pills = document.querySelectorAll('#tasksSummaryWidget .pill-value');
        if (pills.length >= 4) {
            [ts.pending, ts.in_progress, ts.completed, ts.overdue].forEach((v, i) => {
                pills[i].textContent = v ?? 0;
            });
        }
        const badge = document.getElementById('alertsBadge');
        if (badge) {
            badge.textContent = ts.overdue || 0;
            badge.classList.toggle('d-none', !(ts.overdue > 0));
        }
    }

    function renderCompleteness(inc) {
        inc = inc || {};
        const score = inc.avg_score ?? inc.score ?? null;
        const scoreEl = document.getElementById('completenessScore');
        const incWidget = document.getElementById('incompleteWidget');
        if (!incWidget) return;

        if (score !== null && scoreEl) scoreEl.textContent = Math.round(score) + '%';

        const items = inc.items || [];
        const barHtml = `<div class="completeness-widget-bar mb-2">
            <div class="completeness-widget-bar-fill" style="width:${score !== null ? Math.round(score) : 0}%"></div>
        </div>`;

        if (items.length === 0) {
            incWidget.innerHTML = barHtml + `<p class="text-muted small mb-0 text-center py-2">
                <i class="bi bi-check-circle-fill text-success me-1"></i>${t('dashboard.widget.allRecordsComplete', 'All records are complete')}
            </p>`;
        } else {
            incWidget.innerHTML = barHtml + items.slice(0, 3).map((c) =>
                `<div class="d-flex align-items-center justify-content-between gap-2 py-1 border-bottom">
                    <a href="citizen-profile.html?id=${c.id}" class="small text-truncate text-decoration-none">${esc(c.full_name)}</a>
                    <span class="badge badge-pending">${c.completeness_score}%</span>
                </div>`
            ).join('');
        }
    }

    function renderComplaintsSummary(summary) {
        const el = document.getElementById('complaintsSummaryWidget');
        if (!el || !summary) return;
        el.innerHTML = `<div class="row g-2 text-center">
            <div class="col-4"><div class="task-pill"><div class="pill-value">${summary.new ?? 0}</div><div class="pill-label">${t('dashboard.widget.complaints.new', 'New')}</div></div></div>
            <div class="col-4"><div class="task-pill"><div class="pill-value">${summary.in_progress ?? 0}</div><div class="pill-label">${t('dashboard.widget.complaints.inProgress', 'In progress')}</div></div></div>
            <div class="col-4"><div class="task-pill"><div class="pill-value">${summary.resolved ?? 0}</div><div class="pill-label">${t('dashboard.widget.complaints.resolved', 'Resolved')}</div></div></div>
        </div>`;
    }

    function renderMyTasks(tasks) {
        const el = document.getElementById('myTasksWidget');
        if (!el) return;
        tasks = tasks || [];
        if (tasks.length === 0) {
            el.innerHTML = emptyState('bi-check2-all', t('dashboard.empty.myTasks', 'No current tasks'));
            return;
        }
        el.innerHTML = tasks.map((t) => `<div class="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom">
            <a href="tasks.html" class="small text-truncate text-decoration-none">${esc(t.title)}</a>
            <span class="badge badge-pending">${esc(I18n.label('status', t.status || ''))}</span>
        </div>`).join('');
    }

    function renderMyRecentEntries(entries) {
        const el = document.getElementById('myRecentEntriesWidget');
        if (!el) return;
        entries = entries || [];
        if (entries.length === 0) {
            el.innerHTML = emptyState('bi-pencil', t('dashboard.empty.recentEntries', 'No recent entries'));
            return;
        }
        el.innerHTML = entries.map((c) => `<div class="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom">
            <a href="citizen-profile.html?id=${c.id}" class="small text-truncate text-decoration-none">${esc(c.full_name)}</a>
            <span class="text-muted small">${c.created_at ? new Date(c.created_at).toLocaleDateString(dateLocale()) : ''}</span>
        </div>`).join('');
    }

    function renderUpcomingFieldVisits(visits) {
        const el = document.getElementById('upcomingFieldVisitsWidget');
        if (!el) return;
        visits = visits || [];
        if (visits.length === 0) {
            el.innerHTML = emptyState('bi-pin-map', t('dashboard.empty.upcomingVisits', 'No upcoming visits'));
            return;
        }
        el.innerHTML = visits.map((v) => `<div class="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom">
            <div class="small"><i class="bi bi-geo-alt me-1 text-muted"></i>${esc(v.region || '—')}</div>
            <span class="badge badge-navy">${v.visit_date || ''}</span>
        </div>`).join('');
    }

    function renderPendingApprovals(items) {
        const el = document.getElementById('pendingApprovalsWidget');
        if (!el) return;
        items = items || [];
        if (items.length === 0) {
            el.innerHTML = emptyState('bi-check-circle', t('dashboard.empty.pendingApprovals', 'No pending approvals'));
            return;
        }
        el.innerHTML = items.map((a) => `<div class="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom">
            <div class="small text-truncate">
                ${a.citizen_id
        ? `<a href="citizen-profile.html?id=${a.citizen_id}" class="text-decoration-none">${esc(a.citizen_name || t('dashboard.widget.recordFallback', 'Record'))}</a>`
        : esc(a.type || t('dashboard.widget.recordFallback', 'Record'))}
                <span class="text-muted"> — ${esc(a.submitter || t('common.none', '—'))}</span>
            </div>
            <span class="text-muted small">${a.created_at ? new Date(a.created_at).toLocaleDateString(dateLocale()) : ''}</span>
        </div>`).join('');
    }

    function renderIncompleteRecords(inc) {
        const el = document.getElementById('incompleteRecordsWidget');
        if (!el || !inc) return;
        const items = inc.items || [];
        if (items.length === 0) {
            el.innerHTML = emptyState('bi-check-circle', t('dashboard.empty.incompleteRecords', 'No incomplete records'));
            return;
        }
        el.innerHTML = items.map((c) => `<div class="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom">
            <a href="citizen-profile.html?id=${c.id}" class="small text-truncate text-decoration-none">${esc(c.full_name)}</a>
            <span class="badge badge-pending">${c.completeness_score}%</span>
        </div>`).join('');
    }

    function renderFieldVisitsSummary(summary) {
        const el = document.getElementById('fieldVisitsSummaryWidget');
        if (!el || !summary) return;
        el.innerHTML = `<div class="row g-2 text-center">
            <div class="col-4"><div class="task-pill"><div class="pill-value">${summary.planned ?? 0}</div><div class="pill-label">${t('dashboard.widget.fieldVisits.planned', 'Planned')}</div></div></div>
            <div class="col-4"><div class="task-pill"><div class="pill-value">${summary.in_progress ?? 0}</div><div class="pill-label">${t('dashboard.widget.fieldVisits.inProgress', 'In progress')}</div></div></div>
            <div class="col-4"><div class="task-pill"><div class="pill-value">${summary.completed ?? 0}</div><div class="pill-label">${t('dashboard.widget.fieldVisits.completed', 'Completed')}</div></div></div>
        </div>`;
    }

    function emptyState(icon, text) {
        return `<div class="empty-state py-3">
            <i class="bi ${icon} d-block fs-3 mb-2 opacity-25"></i>
            <span class="small">${text}</span>
        </div>`;
    }

    async function openCompare() {
        try {
            const charts = await api.get('/dashboard/charts');
            const geo = charts.geo_distribution;
            if (!geo?.labels?.length) {
                toast(t('dashboard.compare.noData', 'No data available for comparison'), 'warning');
                return;
            }
            const opts = geo.labels.map((l, i) => `<option value="${geo.ids[i]}">${l}</option>`).join('');
            document.getElementById('compareProvinceA').innerHTML = opts;
            document.getElementById('compareProvinceB').innerHTML = opts;
            compareModal().show();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    async function runCompare() {
        const a = document.getElementById('compareProvinceA').value;
        const b = document.getElementById('compareProvinceB').value;
        try {
            const data = await api.get('/dashboard/compare', { province_a: a, province_b: b });
            document.getElementById('compareResult').innerHTML = `
                <div class="row g-3">
                    <div class="col-md-6"><div class="card"><div class="card-body">
                        <h6>${data.a.name}</h6>
                        <p>${t('dashboard.compare.citizens', 'Citizens')}: ${formatNum(data.a.citizens)} | ${t('dashboard.compare.families', 'Families')}: ${formatNum(data.a.families)}<br>
                        ${t('dashboard.compare.males', 'Males')}: ${formatNum(data.a.males)} | ${t('dashboard.compare.females', 'Females')}: ${formatNum(data.a.females)}</p>
                    </div></div></div>
                    <div class="col-md-6"><div class="card"><div class="card-body">
                        <h6>${data.b.name}</h6>
                        <p>${t('dashboard.compare.citizens', 'Citizens')}: ${formatNum(data.b.citizens)} | ${t('dashboard.compare.families', 'Families')}: ${formatNum(data.b.families)}<br>
                        ${t('dashboard.compare.males', 'Males')}: ${formatNum(data.b.males)} | ${t('dashboard.compare.females', 'Females')}: ${formatNum(data.b.females)}</p>
                    </div></div></div>
                </div>`;
        } catch (e) {
            toast(e.message, 'error');
        }
    }
})();
