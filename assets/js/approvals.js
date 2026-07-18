/**
 * CensusPro — Approvals
 */
(() => {
    let detailModal;
    let table;

    function geoName(entity) {
        if (!entity) return t('common.none');
        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
        const key = locale === 'en' ? 'name_en' : 'name_ar';
        return entity[key] || entity.name_ar || entity.name_en || t('common.none');
    }

    function renderCitizenCell(approvable) {
        if (!approvable?.id) return t('common.none');
        return `<a href="citizen-profile.html?id=${approvable.id}" class="text-decoration-none fw-semibold">${escapeHtml(approvable.full_name || t('common.none'))}</a>`;
    }

    function renderCompleteness(score) {
        if (score == null || score === '') return t('common.none');
        const badge = score >= 80 ? 'text-bg-success' : score >= 60 ? 'text-bg-warning' : 'text-bg-danger';
        return `<span class="badge ${badge}">${score}%</span>`;
    }

    initPage('approvals', async () => {
        if (!auth.hasPermission('citizens.approve')) return denyAccess();

        detailModal = getOrCreateModal('approvalDetailModal');

        table = $('#opsTable').DataTable(withTableToolbar('#opsTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            order: [[6, 'desc']],
            ajax: (d, cb) => handleDtAjax(d, cb, api.get('/approvals', new URLSearchParams($.param(d)))),
            columns: [
                { data: 'id' },
                {
                    data: 'approvable',
                    orderable: false,
                    render: (a) => renderCitizenCell(a),
                },
                {
                    data: 'approvable',
                    orderable: false,
                    render: (a) => escapeHtml(a?.national_id || t('common.none')),
                },
                {
                    data: 'approvable',
                    orderable: false,
                    render: (a) => renderCompleteness(a?.completeness_score),
                },
                { data: 'status', render: (s) => label('status', s === 'rejected' ? 'rejected_approval' : s) },
                { data: 'submitter', render: (s) => escapeHtml(s?.name || t('common.none')) },
                { data: 'created_at', render: formatDateTime },
                {
                    data: null,
                    orderable: false,
                    searchable: false,
                    render: (_d, _t, row) => {
                        const buttons = [`<button type="button" class="btn btn-sm btn-outline-secondary btn-view" title="${t('approvalsPage.detailTitle')}"><i class="bi bi-eye"></i></button>`];
                        if (row.status === 'pending') {
                            buttons.push(`<button type="button" class="btn btn-sm btn-success btn-approve">${t('common.approve')}</button>`);
                            buttons.push(`<button type="button" class="btn btn-sm btn-danger btn-reject">${t('common.reject')}</button>`);
                        }
                        return `<div class="btn-group btn-group-sm flex-wrap justify-content-center">${buttons.join('')}</div>`;
                    },
                },
            ],
        }));

        $('#opsTable').on('click', '.btn-view', function () {
            const id = requireTableRowId('#opsTable', this);
            if (id != null) showDetail(id);
        });

        $('#opsTable').on('click', '.btn-approve', async function () {
            const id = requireTableRowId('#opsTable', this);
            if (id == null) return;
            await api.post(`/approvals/${id}/review`, { status: 'approved' });
            toast(t('approvalsPage.approved'));
            await reloadPageData();
        });

        $('#opsTable').on('click', '.btn-reject', async function () {
            const id = requireTableRowId('#opsTable', this);
            if (id == null) return;
            await api.post(`/approvals/${id}/review`, { status: 'rejected' });
            toast(t('approvalsPage.rejected'));
            await reloadPageData();
        });

        PageRegistry.registerReload('approvals', () => reloadDataTable(table, false));
    });

    async function showDetail(id) {
        const data = await api.get(`/approvals/${id}`);
        const approval = data.approval || data;
        const citizen = approval.approvable;

        const titleEl = document.getElementById('approvalDetailTitle');
        if (titleEl) {
            titleEl.textContent = citizen?.full_name
                ? `${t('approvalsPage.detailTitle')} — ${citizen.full_name}`
                : t('approvalsPage.detailTitle');
        }

        document.getElementById('approvalDetailBody').innerHTML = citizen ? `
            <div class="mb-3">
                <h6 class="mb-2">${t('approvalsPage.citizenInfo')}</h6>
                <div class="row g-2 small">
                    <div class="col-md-6"><strong>${t('form.fullName')}:</strong> ${escapeHtml(citizen.full_name || t('common.none'))}</div>
                    <div class="col-md-6"><strong>${t('form.nationalId')}:</strong> ${escapeHtml(citizen.national_id || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.gender')}:</strong> ${label('gender', citizen.gender)}</div>
                    <div class="col-md-4"><strong>${t('form.age')}:</strong> ${formatAge(citizen.age)}</div>
                    <div class="col-md-4"><strong>${t('form.status')}:</strong> ${label('status', citizen.status)}</div>
                    <div class="col-md-4"><strong>${t('table.completeness')}:</strong> ${citizen.completeness_score ?? t('common.none')}%</div>
                    <div class="col-md-4"><strong>${t('form.phone')}:</strong> ${escapeHtml(citizen.phone || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.province')}:</strong> ${escapeHtml(geoName(citizen.province))}</div>
                    <div class="col-md-4"><strong>${t('form.region')}:</strong> ${escapeHtml(geoName(citizen.region))}</div>
                </div>
                <div class="mt-3">
                    <a class="btn btn-sm btn-outline-primary" href="citizen-profile.html?id=${citizen.id}">
                        <i class="bi bi-person-lines-fill"></i> ${t('approvalsPage.viewProfile')}
                    </a>
                </div>
            </div>
            <div class="row g-2 small border-top pt-3">
                <div class="col-md-4"><strong>${t('form.status')}:</strong> ${label('status', approval.status === 'rejected' ? 'rejected_approval' : approval.status)}</div>
                <div class="col-md-4"><strong>${t('table.submitter')}:</strong> ${escapeHtml(approval.submitter?.name || t('common.none'))}</div>
                <div class="col-md-4"><strong>${t('table.createdAt')}:</strong> ${formatDateTime(approval.created_at)}</div>
                ${approval.reviewer?.name ? `<div class="col-md-4"><strong>${t('approvalsPage.reviewer')}:</strong> ${escapeHtml(approval.reviewer.name)}</div>` : ''}
                ${approval.reviewed_at ? `<div class="col-md-4"><strong>${t('approvalsPage.reviewedAt')}:</strong> ${formatDateTime(approval.reviewed_at)}</div>` : ''}
                ${approval.notes ? `<div class="col-12"><strong>${t('approvalsPage.notes')}:</strong> ${escapeHtml(approval.notes)}</div>` : ''}
            </div>` : `<div class="alert alert-warning mb-0">${t('common.none')}</div>`;

        detailModal.show();
    }
})();
