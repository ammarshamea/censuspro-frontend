/**
 * CensusPro — Advanced search
 */
(() => {
    let table;
    let formData = {};

    initPage('search', async () => {
        if (!auth.hasPermission('citizens.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        await loadFormData();
        initTable();
        bindEvents();
        loadSavedSearches();
        loadHistory();
        applyQueryPrefill();
        PageRegistry.registerReload('search', () => reloadDataTable(table, false));
    });

    function applyQueryPrefill() {
        const params = new URLSearchParams(window.location.search);
        const name = params.get('name') || params.get('q');
        const nationalId = params.get('national_id');
        if (name) {
            const nameInput = document.querySelector('#searchForm [name="name"]');
            if (nameInput) nameInput.value = name;
        }
        if (nationalId) {
            const idInput = document.querySelector('#searchForm [name="national_id"]');
            if (idInput) idInput.value = nationalId;
        }
        if (name || nationalId) table?.ajax.reload();
    }

    async function loadFormData() {
        formData = await api.get('/search/form-data');
        fillSelect('province_id', formData.provinces, 'form.allProvinces');
        fillSelect('region_id', [], 'form.allRegions');
        fillSelect('district_id', [], 'form.allDistricts');
    }

    function refreshRegions() {
        const pid = document.getElementById('province_id').value;
        const regions = formData.regions.filter((r) => !pid || String(r.province_id) === pid);
        fillSelect('region_id', regions, 'form.allRegions');
        refreshDistricts();
    }

    function refreshDistricts() {
        const rid = document.getElementById('region_id').value;
        const districts = formData.districts.filter((d) => !rid || String(d.region_id) === rid);
        fillSelect('district_id', districts, 'form.allDistricts');
    }

    function initTable() {
        table = $('#searchResultsTable').DataTable(withTableToolbar('#searchResultsTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            searching: false,
            ajax: (data, callback) => {
                const filters = Object.fromEntries(new FormData(document.getElementById('searchForm')));
                Object.assign(data, filters, { track: 1 });
                handleDtAjax(data, callback, api.get('/search/advanced', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'national_id' },
                { data: 'full_name', render: (n, _t, row) => row?.id
                    ? `<a href="citizen-profile.html?id=${row.id}">${escapeHtml(n)}</a>`
                    : escapeHtml(n) },
                { data: 'gender', render: (g) => label('gender', g) },
                { data: 'age', render: (a) => formatAge(a) },
                {
                    data: 'province',
                    render: (p) => {
                        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
                        const nameKey = locale === 'en' ? 'name_en' : 'name_ar';
                        return p?.[nameKey] || p?.name_ar || p?.name_en || t('common.none');
                    },
                },
                { data: 'status', render: (s) => label('status', s) },
                {
                    data: null,
                    orderable: false,
                    searchable: false,
                    render: (_d, _t, row) => row?.id
                        ? `<a class="btn btn-sm btn-outline-secondary" href="citizen-profile.html?id=${row.id}"><i class="bi bi-eye"></i></a>`
                        : t('common.none'),
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('searchForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            table.ajax.reload();
        });
        document.getElementById('resetSearchBtn')?.addEventListener('click', () => {
            document.getElementById('searchForm').reset();
            refreshRegions();
            table.ajax.reload();
        });
        document.getElementById('province_id')?.addEventListener('change', refreshRegions);
        document.getElementById('region_id')?.addEventListener('change', refreshDistricts);
        document.getElementById('saveSearchBtn')?.addEventListener('click', saveCurrentSearch);
        document.getElementById('exportSearchBtn')?.addEventListener('click', exportSearchResults);
        document.getElementById('clearHistoryBtn')?.addEventListener('click', async () => {
            if (!await confirmDialog({ title: t('searchPage.clearHistoryConfirm') })) return;
            await api.delete('/search/history');
            toast(t('searchPage.cleared'));
            loadHistory();
        });
    }

    async function loadSavedSearches() {
        const el = document.getElementById('savedSearchesList');
        try {
            const res = await api.get('/search/saved');
            const items = res.data || res.searches || [];
            el.innerHTML = items.length
                ? items.map((s) => `<button type="button" class="btn btn-sm btn-outline-secondary me-1 mb-1 saved-item" data-filters='${JSON.stringify(s.filters)}'>
                    ${escapeHtml(s.name)} ${s.is_shared ? '<i class="bi bi-share"></i>' : ''}</button>`).join('')
                : `<span class="text-muted small">${t('searchPage.noSavedSearches')}</span>`;
            el.querySelectorAll('.saved-item').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const filters = JSON.parse(btn.dataset.filters);
                    Object.entries(filters).forEach(([k, v]) => {
                        const input = document.querySelector(`#searchForm [name="${k}"]`);
                        if (input) input.value = v;
                    });
                    refreshRegions();
                    table.ajax.reload();
                });
            });
        } catch (e) {
            el.innerHTML = `<span class="text-danger small">${e.message}</span>`;
        }
    }

    async function loadHistory() {
        const el = document.getElementById('searchHistoryList');
        try {
            const res = await api.get('/search/history');
            const items = res.data || res.history || [];
            el.innerHTML = items.length
                ? items.slice(0, 8).map((h) => `<div class="small text-muted mb-1">${formatDateTime(h.created_at)} — ${h.results_count ?? 0} ${t('searchPage.resultSuffix')}</div>`).join('')
                : `<span class="text-muted small">${t('searchPage.noHistory')}</span>`;
        } catch (e) {
            el.innerHTML = '';
        }
    }

    async function exportSearchResults() {
        const filters = Object.fromEntries(new FormData(document.getElementById('searchForm')));
        Object.keys(filters).forEach((k) => { if (!filters[k]) delete filters[k]; });
        const params = new URLSearchParams(filters);
        try {
            await api.download(`/citizens/export?${params}`, 'search-results.xlsx');
            toast(t('common.downloaded'));
        } catch (e) { toast(e.message, 'error'); }
    }

    async function saveCurrentSearch() {
        const { value: name } = await Swal.fire({
            title: t('searchPage.saveSearchTitle'),
            input: 'text',
            inputPlaceholder: t('searchPage.saveSearchNamePlaceholder'),
            showCancelButton: true,
            confirmButtonText: t('common.save'),
            cancelButtonText: t('common.cancel'),
            confirmButtonColor: '#0d7a4e',
        });
        if (!name) return;
        const filters = Object.fromEntries(new FormData(document.getElementById('searchForm')));
        Object.keys(filters).forEach((k) => { if (!filters[k]) delete filters[k]; });
        try {
            await api.post('/search/saved', { name, filters, is_shared: false });
            toast(t('common.saved'));
            loadSavedSearches();
        } catch (e) { toast(e.message, 'error'); }
    }
})();
