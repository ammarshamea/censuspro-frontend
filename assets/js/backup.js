/**
 * CensusPro — Backup
 */
(() => {
    let table;
    let logsModal;

    initPage('backup', async () => {
        if (!auth.hasPermission('backup.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        logsModal = getOrCreateModal('backupLogsModal');
        initTable();
        bindEvents();
        PageRegistry.registerReload('backup', () => reloadDataTable(table, false));
    });

    function initTable() {
        table = $('#backupTable').DataTable(withTableToolbar('#backupTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            order: [[4, 'desc']],
            ajax: (data, callback) => {
                handleDtAjax(data, callback, api.get('/backup', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'id' },
                { data: 'path', render: (p) => `<code class="small">${escapeHtml(p)}</code>` },
                { data: 'size_human' },
                { data: 'status', render: (s) => `<span class="badge ${s === 'completed' ? 'text-bg-success' : 'text-bg-warning'}">${label('status', s)}</span>` },
                { data: 'creator', render: (c) => c?.name || t('common.none') },
                { data: 'created_at', render: formatDateTime },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-primary btn-download" data-id="${row.id}"><i class="bi bi-download"></i></button>
                        <button class="btn btn-outline-secondary btn-logs" data-id="${row.id}"><i class="bi bi-journal-text"></i></button>
                        ${auth.hasPermission('backup.create') ? `<button class="btn btn-outline-danger btn-del" data-id="${row.id}"><i class="bi bi-trash"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('createBackupBtn')?.addEventListener('click', async () => {
            if (!await confirmDialog({ title: t('backupPage.createConfirm'), confirmText: t('common.create') })) return;
            try {
                showSpinner();
                await api.post('/backup');
                toast(t('common.created'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
            finally { hideSpinner(); }
        });

        $('#backupTable').on('click', '.btn-download', async function () {
            const id = requireTableRowId('#backupTable', this);
            if (id == null) return;
            const row = $('#backupTable').DataTable().row($(this).closest('tr')).data();
            const filename = row?.path ? String(row.path).split('/').pop() : `backup-${id}`;
            try {
                await api.download(`/backup/${id}/download`, filename);
            } catch (e) { toast(e.message, 'error'); }
        });

        $('#backupTable').on('click', '.btn-logs', async function () {
            const id = requireTableRowId('#backupTable', this);
            if (id == null) return;
            const res = await api.get(`/backup/${id}/logs`);
            document.getElementById('backupLogsBody').innerHTML = (res.logs || []).map((l) =>
                `<div class="border-bottom py-2 small"><strong>${l.action}</strong> — ${escapeHtml(l.message || '')}<br><span class="text-muted">${formatDateTime(l.created_at)}</span></div>`
            ).join('') || `<p class="text-muted">${t('backupPage.noLogs')}</p>`;
            logsModal.show();
        });

        $('#backupTable').on('click', '.btn-del', async function () {
            const id = requireTableRowId('#backupTable', this);
            if (id == null) return;
            if (!await confirmDialog({ title: t('backupPage.deleteConfirm'), icon: 'error', confirmText: t('common.delete') })) return;
            try {
                await api.delete(`/backup/${id}`);
                toast(t('common.deleted'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }
})();
