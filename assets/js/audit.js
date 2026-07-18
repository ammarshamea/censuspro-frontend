/**
 * CensusPro — Audit log
 */
(() => {
    let table;
    let detailModal;
    let auditFilterTimer;

    initPage('audit', async () => {
        if (!auth.hasPermission('audit.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        detailModal = getOrCreateModal('auditDetailModal');
        initTable();
        bindEvents();
        PageRegistry.registerReload('audit', () => reloadDataTable(table, false));
    });

    function formatAuditAction(action) {
        if (!action) return t('common.none');
        const key = `auditPage.actions.${action.replace(/\./g, '_')}`;
        const label = t(key);
        return label !== key ? label : action;
    }

    function formatAuditEntity(type, id) {
        if (!type && !id) return t('common.none');
        const short = (type || '').split('\\').pop();
        const key = `auditPage.entities.${short}`;
        const label = t(key);
        const name = label !== key ? label : (short || t('common.none'));
        return id ? `${name} #${id}` : name;
    }

    function initTable() {
        table = $('#auditTable').DataTable(withTableToolbar('#auditTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            order: [[5, 'desc']],
            ajax: (data, callback) => {
                data.action = document.getElementById('filterAction').value;
                handleDtAjax(data, callback, api.get('/audit', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'id', className: 'text-center' },
                { data: 'user', className: 'text-center', render: (u) => escapeHtml(u?.name || t('common.none')) },
                { data: 'action', className: 'text-center', render: (a) => escapeHtml(formatAuditAction(a)) },
                {
                    data: null,
                    className: 'text-center',
                    render: (_d, _t, row) => escapeHtml(formatAuditEntity(row.auditable_type, row.auditable_id)),
                },
                { data: 'ip', className: 'text-center', render: (ip) => escapeHtml(ip || t('common.none')) },
                { data: 'created_at', className: 'text-center', render: formatDateTime },
                {
                    data: null,
                    orderable: false,
                    searchable: false,
                    className: 'text-center',
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-secondary btn-view" data-id="${row.id}"><i class="bi bi-eye"></i></button>
                        ${auth.hasPermission('audit.restore') ? `<button class="btn btn-outline-warning btn-restore" data-id="${row.id}"><i class="bi bi-arrow-counterclockwise"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('filterAction')?.addEventListener('input', () => {
            clearTimeout(auditFilterTimer);
            auditFilterTimer = setTimeout(() => table.ajax.reload(), 400);
        });
        document.getElementById('exportAuditBtn')?.addEventListener('click', exportAudit);
        $('#auditTable').on('click', '.btn-view', function () {
            const id = requireTableRowId('#auditTable', this);
            if (id != null) showDetail(id);
        });
        $('#auditTable').on('click', '.btn-restore', async function () {
            const id = requireTableRowId('#auditTable', this);
            if (id == null) return;
            if (!await confirmDialog({ title: t('auditPage.restoreConfirm') })) return;
            try {
                await api.post(`/audit/${id}/restore`);
                toast(t('common.restored'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    async function exportAudit() {
        const action = document.getElementById('filterAction').value;
        const params = new URLSearchParams();
        if (action) params.set('action', action);
        try {
            await api.download(`/audit/export?${params}`, 'audit-log.csv');
            toast(t('common.downloaded'));
        } catch (e) { toast(e.message, 'error'); }
    }

    async function showDetail(id) {
        const data = await api.get(`/audit/${id}`);
        const log = data.log;
        const adtEl = document.getElementById('auditDetailTitle');
        if (adtEl) adtEl.textContent = `${t('auditPage.logPrefix')} #${log.id} — ${formatAuditAction(log.action)}`;
        const oldV = log.old_values || {};
        const newV = log.new_values || {};
        const keys = [...new Set([...Object.keys(oldV), ...Object.keys(newV)])];
        document.getElementById('auditDetailBody').innerHTML = `
            <div class="row g-2 mb-3 small">
                <div class="col-md-6"><strong>${t('auditPage.userLabel')}</strong> ${escapeHtml(log.user?.name || t('common.none'))}</div>
                <div class="col-md-6"><strong>${t('table.action')}:</strong> ${escapeHtml(formatAuditAction(log.action))}</div>
                <div class="col-md-6"><strong>${t('table.entity')}:</strong> ${escapeHtml(formatAuditEntity((log.auditable_type || '').split('\\').pop(), log.auditable_id))}</div>
                <div class="col-md-6"><strong>${t('table.ip')}:</strong> ${escapeHtml(log.ip || t('common.none'))}</div>
                <div class="col-12"><strong>${t('auditPage.dateLabel')}</strong> ${formatDateTime(log.created_at)}</div>
            </div>
            ${keys.length ? `<div class="table-responsive"><table class="table table-sm audit-diff-table">
                <thead><tr><th>${t('auditPage.fieldLabel')}</th><th class="audit-diff-old">${t('auditPage.beforeLabel')}</th><th class="audit-diff-new">${t('auditPage.afterLabel')}</th></tr></thead>
                <tbody>${keys.map((k) => `<tr>
                    <td><code>${escapeHtml(k)}</code></td>
                    <td class="audit-diff-old">${escapeHtml(JSON.stringify(oldV[k] ?? null))}</td>
                    <td class="audit-diff-new">${escapeHtml(JSON.stringify(newV[k] ?? null))}</td>
                </tr>`).join('')}</tbody></table></div>` : `<p class="text-muted">${t('auditPage.noChanges')}</p>`}`;
        detailModal.show();
    }
})();
