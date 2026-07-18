/**
 * CensusPro — Census cycles
 */
(() => {
    let table;
    let cycleModal;

    initPage('census-cycles', async () => {
        if (!auth.hasPermission('census.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        cycleModal = getOrCreateModal('cycleModal');
        initTable();
        bindEvents();
        loadCompareOptions();
        PageRegistry.registerReload('census-cycles', async () => {
            await reloadDataTable(table, false);
            await loadCompareOptions();
        });
    });

    function initTable() {
        table = $('#cyclesTable').DataTable(withTableToolbar('#cyclesTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            ajax: (data, callback) => {
                handleDtAjax(data, callback, api.get('/census', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'year' },
                { data: 'name' },
                { data: 'status', render: (s) => label('status', s === 'closed' ? 'closed_cycle' : s) },
                { data: 'starts_at', render: formatDate },
                { data: 'ends_at', render: formatDate },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => auth.hasPermission('census.manage') && row.status !== 'closed'
                        ? `<button class="btn btn-sm btn-outline-warning btn-close-cycle" data-id="${row.id}">${t('censusCycles.closeAction')}</button>`
                        : t('common.none'),
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('addCycleBtn')?.addEventListener('click', () => {
            document.getElementById('cycleForm').reset();
            document.getElementById('cycleId').value = '';
            cycleModal.show();
        });
        document.getElementById('cycleForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const form = e.target;
            const id = document.getElementById('cycleId').value;
            const body = Object.fromEntries(new FormData(form));
            try {
                if (id) await api.put(`/census/${id}`, body);
                else await api.post('/census', body);
                toast(t('common.saved'));
                cycleModal.hide();
                await reloadPageData();
            } catch (err) {
                if (err.errors) applyValidationErrors(form, err.errors);
                toast(err.message, 'error');
            }
        });
        $('#cyclesTable').on('click', '.btn-close-cycle', async function () {
            const id = requireTableRowId('#cyclesTable', this);
            if (id == null) return;
            if (!await confirmDialog({ title: t('censusCycles.closeConfirm'), confirmText: t('censusCycles.closeAction') })) return;
            try {
                await api.post(`/census/${id}/close`);
                toast(t('censusCycles.closed'));
                await reloadPageData();
                loadCompareOptions();
            } catch (e) { toast(e.message, 'error'); }
        });
        document.getElementById('compareCyclesBtn')?.addEventListener('click', compareCycles);
    }

    async function loadCompareOptions() {
        try {
            const res = await api.get('/census', new URLSearchParams({ per_page: 100, start: 0, length: 100 }));
            const cycles = res.data || [];
            const opts = `<option value="">${t('censusCycles.selectCycle')}</option>`
                + cycles.map((c) => `<option value="${c.id}">${c.year} — ${escapeHtml(c.name)}</option>`).join('');
            ['compareCycleA', 'compareCycleB'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = opts;
            });
        } catch (_) { /* optional */ }
    }

    async function compareCycles() {
        const cycleA = document.getElementById('compareCycleA').value;
        const cycleB = document.getElementById('compareCycleB').value;
        const el = document.getElementById('compareResult');
        if (!cycleA || !cycleB) {
            toast(t('censusCycles.selectBoth'), 'error');
            return;
        }
        el.innerHTML = `<div class="text-center py-2"><span class="spinner-border spinner-border-sm"></span></div>`;
        try {
            const data = await api.get('/census/compare', new URLSearchParams({ cycle_a: cycleA, cycle_b: cycleB }));
            el.innerHTML = `<div class="row g-3 text-center">
                <div class="col-md-4"><div class="border rounded p-3"><div class="text-muted small">${escapeHtml(data.cycle_a?.name || '')}</div><div class="fs-4 fw-bold">${data.citizens_a ?? 0}</div><div class="small">${t('dashboard.compare.citizens')}</div></div></div>
                <div class="col-md-4"><div class="border rounded p-3"><div class="text-muted small">${escapeHtml(data.cycle_b?.name || '')}</div><div class="fs-4 fw-bold">${data.citizens_b ?? 0}</div><div class="small">${t('dashboard.compare.citizens')}</div></div></div>
                <div class="col-md-4"><div class="border rounded p-3"><div class="text-muted small">${t('censusCycles.delta')}</div><div class="fs-4 fw-bold ${(data.delta ?? 0) >= 0 ? 'text-success' : 'text-danger'}">${data.delta >= 0 ? '+' : ''}${data.delta ?? 0}</div><div class="small">${data.delta_pct != null ? `${data.delta_pct}%` : t('common.none')}</div></div></div>
            </div>`;
        } catch (e) {
            el.innerHTML = `<div class="alert alert-danger mb-0">${e.message}</div>`;
        }
    }
})();
