/**
 * CensusPro — Complaints
 */
(() => {
    let table;
    let complaintModal;
    let detailModal;
    let formData = {};

    initPage('complaints', async () => {
        if (!auth.hasPermission('complaints.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        complaintModal = getOrCreateModal('complaintModal');
        detailModal = getOrCreateModal('complaintDetailModal');
        formData = await api.get('/complaints/form-data');
        fillSelect('filterStatus', Object.entries(formData.statuses).map(([v, l]) => ({ id: v, name_ar: l })), 'form.allStatuses', 'id', 'name_ar');
        initTable();
        bindEvents();
        PageRegistry.registerReload('complaints', () => reloadDataTable(table, false));
    });

    function initTable() {
        table = $('#complaintsTable').DataTable(withTableToolbar('#complaintsTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            order: [[4, 'desc']],
            ajax: (data, callback) => {
                data.status = document.getElementById('filterStatus').value;
                handleDtAjax(data, callback, api.get('/complaints', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'reference_no' },
                { data: 'subject' },
                { data: 'complainant_name' },
                { data: 'status', render: (s) => label('status', s) },
                { data: 'created_at', render: formatDate },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-secondary btn-view" data-id="${row.id}"><i class="bi bi-eye"></i></button>
                        ${auth.hasPermission('complaints.update') ? `<button class="btn btn-outline-primary btn-edit" data-id="${row.id}"><i class="bi bi-pencil"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('filterStatus')?.addEventListener('change', () => table.ajax.reload());
        document.getElementById('addComplaintBtn')?.addEventListener('click', () => {
            document.getElementById('complaintForm').reset();
            complaintModal.show();
        });
        document.getElementById('complaintForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const form = e.target;
            try {
                await api.post('/complaints', Object.fromEntries(new FormData(form)));
                toast(t('complaints.complaintRegistered'));
                complaintModal.hide();
                await reloadPageData();
            } catch (err) {
                if (err.errors) applyValidationErrors(form, err.errors);
                toast(err.message, 'error');
            }
        });
        $('#complaintsTable').on('click', '.btn-view', function () {
            const id = requireTableRowId('#complaintsTable', this);
            if (id != null) showDetail(id);
        });
        $('#complaintsTable').on('click', '.btn-edit', function () {
            const id = requireTableRowId('#complaintsTable', this);
            if (id != null) showDetail(id, true);
        });
    }

    async function showDetail(id, editMode = false) {
        const data = await api.get(`/complaints/${id}`);
        const c = data.complaint;
        const cdtEl = document.getElementById('complaintDetailTitle');
        if (cdtEl) cdtEl.textContent = c.reference_no;
        document.getElementById('complaintDetailBody').innerHTML = `
            <div class="mb-3"><strong>${escapeHtml(c.subject)}</strong><p class="mt-2">${escapeHtml(c.body || '')}</p></div>
            <div class="row g-2 small mb-3">
                <div class="col-md-4"><strong>${t('complaints.complainantLabel')}</strong> ${escapeHtml(c.complainant_name)}</div>
                <div class="col-md-4"><strong>${t('complaints.phoneLabel')}</strong> ${c.complainant_phone || t('common.none')}</div>
                <div class="col-md-4"><strong>${t('complaints.statusLabel')}</strong> ${label('status', c.status)}</div>
            </div>
            ${editMode && auth.hasPermission('complaints.update') ? `
                <form id="statusForm" class="row g-2 mb-3">
                    <div class="col-md-6"><select class="form-select form-select-sm" name="status">
                        ${Object.entries(formData.statuses).map(([v]) => `<option value="${v}" ${v === c.status ? 'selected' : ''}>${label('status', v)}</option>`).join('')}
                    </select></div>
                    <div class="col-md-6"><button class="btn btn-sm btn-navy">${t('complaints.updateStatus')}</button></div>
                </form>` : ''}
            <h6>${t('complaints.replies')}</h6>
            <div>${(c.replies || []).map((r) =>
                `<div class="border-bottom py-2 small"><strong>${r.user?.name || t('complaints.systemUser')}</strong> — ${formatDateTime(r.created_at)}<br>${escapeHtml(r.body)}</div>`
            ).join('') || `<p class="text-muted">${t('complaints.noReplies')}</p>`}</div>
            ${auth.hasPermission('complaints.update') ? `<form id="replyForm" class="mt-3"><textarea class="form-control mb-2" name="body" rows="2" placeholder="${t('complaints.replyPlaceholder')}" required></textarea><button class="btn btn-sm btn-navy">${t('complaints.sendReply')}</button></form>` : ''}`;
        document.getElementById('statusForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            await api.put(`/complaints/${id}`, { status: e.target.status.value });
            toast(t('common.updated'));
            showDetail(id, editMode);
            await reloadPageData();
        });
        document.getElementById('replyForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            await api.post(`/complaints/${id}/replies`, { body: e.target.body.value });
            toast(t('complaints.replySent'));
            showDetail(id, editMode);
            await reloadPageData();
        });
        detailModal.show();
    }
})();
