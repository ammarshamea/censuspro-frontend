/**
 * CensusPro — Field visits (CRUD)
 */
(() => {
    let table;
    let visitModal;
    let formData = {};

    function enumOptions(i18nPrefix, items) {
        const values = Array.isArray(items) ? items : Object.keys(items || {});
        return values.map((v) => ({ id: v, name_ar: t(`${i18nPrefix}.${v}`, v) }));
    }

    initPage('field-visits', async () => {
        if (!auth.hasPermission('field-visits.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        visitModal = getOrCreateModal('visitModal');
        formData = await api.get('/field-visits/form-data');
        fillSelect('filterStatus', enumOptions('opt.visitStatus', formData.statuses), 'form.allStatuses');
        initTable();
        bindEvents();
        PageRegistry.registerReload('field-visits', () => reloadDataTable(table, false));
    });

    function initTable() {
        table = $('#opsTable').DataTable(withTableToolbar('#opsTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            ajax: (data, cb) => handleDtAjax(data, cb, api.get('/field-visits', new URLSearchParams($.param(data)))),
            columns: [
                { data: 'visit_date', render: formatDate },
                { data: 'housing_unit', render: (h) => h?.code || t('common.none') },
                { data: 'family', render: (f) => f?.household_number || t('common.none') },
                { data: 'region', render: (r) => r?.[I18n.getLocale() === 'en' ? 'name_en' : 'name_ar'] || t('common.none') },
                { data: 'enumerator', render: (e) => e?.name || t('common.none') },
                { data: 'completion_pct', render: (v) => `${v ?? 0}%` },
                { data: 'status', render: (s) => t(`opt.visitStatus.${s}`, label('status', s)) },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        ${auth.hasPermission('field-visits.update') ? `<button class="btn btn-outline-primary btn-edit" data-id="${row.id}"><i class="bi bi-pencil"></i></button>` : ''}
                        ${auth.hasPermission('field-visits.review') ? `<button class="btn btn-outline-success btn-review" data-id="${row.id}"><i class="bi bi-check2-circle"></i></button>` : ''}
                        ${auth.hasPermission('field-visits.delete') ? `<button class="btn btn-outline-danger btn-del" data-id="${row.id}"><i class="bi bi-trash"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('filterStatus')?.addEventListener('change', () => table.ajax.reload());
        document.getElementById('addVisitBtn')?.addEventListener('click', () => openModal());
        document.getElementById('visitForm')?.addEventListener('submit', saveVisit);
        $('#opsTable').on('click', '.btn-edit', function () {
            const id = requireTableRowId('#opsTable', this);
            if (id != null) openModal(id);
        });
        $('#opsTable').on('click', '.btn-review', async function () {
            const id = requireTableRowId('#opsTable', this);
            if (id == null) return;
            try {
                await api.post(`/field-visits/${id}/review`, { status: 'completed', visit_result: 'completed' });
                toast(t('common.saved'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
        $('#opsTable').on('click', '.btn-del', async function () {
            const id = requireTableRowId('#opsTable', this);
            if (id == null) return;
            if (!await confirmDialog({ title: t('fieldVisits.deleteConfirm'), icon: 'error', confirmText: t('common.delete') })) return;
            try {
                await api.delete(`/field-visits/${id}`);
                toast(t('common.deleted'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    function fillVisitSelects() {
        fillSelect('visit_region_id', formData.regions, 'form.region');
        fillSelect('visit_housing_unit_id', formData.housing_units, 'form.selectHousing', 'id', 'code');
        fillSelect('visit_family_id', formData.families, 'form.selectFamily', 'id', 'household_number');
        fillSelect('visit_census_cycle_id', formData.census_cycles, 'form.selectCycle', 'id', 'name');
        fillSelect('visit_enumerator_id', formData.enumerators, 'form.selectEnumerator');
        fillSelect('visit_status', enumOptions('opt.visitStatus', formData.statuses), 'form.status');
        fillSelect('visit_result', enumOptions('opt.visitResult', formData.visit_results), 'fieldVisits.visitResultEmpty');
    }

    function setVisitFormValue(name, value) {
        const el = document.querySelector(`#visitForm [name="${name}"]`);
        if (el) el.value = value ?? '';
    }

    async function openModal(id = null) {
        document.getElementById('visitForm').reset();
        document.getElementById('visitId').value = id || '';
        document.getElementById('visitModalTitle').textContent = id ? t('fieldVisits.editModal') : t('fieldVisits.addModal');
        fillVisitSelects();
        if (id) {
            const { visit: v } = await api.get(`/field-visits/${id}`);
            setVisitFormValue('visit_date', v.visit_date);
            setVisitFormValue('completion_pct', v.completion_pct ?? 0);
            setVisitFormValue('status', v.status ?? 'planned');
            setVisitFormValue('visit_result', v.visit_result ?? '');
            setVisitFormValue('notes', v.notes ?? '');
            if (v.region?.id) document.getElementById('visit_region_id').value = v.region.id;
            if (v.housing_unit?.id) document.getElementById('visit_housing_unit_id').value = v.housing_unit.id;
            if (v.family?.id) document.getElementById('visit_family_id').value = v.family.id;
            if (v.census_cycle?.id) document.getElementById('visit_census_cycle_id').value = v.census_cycle.id;
            if (v.enumerator?.id) document.getElementById('visit_enumerator_id').value = v.enumerator.id;
        }
        visitModal.show();
    }

    async function saveVisit(e) {
        e.preventDefault();
        const id = document.getElementById('visitId').value;
        const body = Object.fromEntries(new FormData(e.target));
        body.family_id = body.family_id || null;
        body.census_cycle_id = body.census_cycle_id || null;
        try {
            if (id) await api.put(`/field-visits/${id}`, body);
            else await api.post('/field-visits', body);
            toast(t('common.saved'));
            visitModal.hide();
            await reloadPageData();
        } catch (err) {
            if (err.errors) applyValidationErrors(e.target, err.errors);
            toast(err.message, 'error');
        }
    }
})();
