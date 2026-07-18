/**
 * CensusPro - Citizen management (DataTables + CRUD)
 */
(() => {
    let table;
    let trashTable;
    let formData = {};
    let citizenModal;
    let trashModal;
    let familySearchSelect;

    initPage('citizens', async () => {
        if (!auth.hasPermission('citizens.view')) return denyAccess();

        citizenModal = getOrCreateModal('citizenModal');
        trashModal = getOrCreateModal('trashModal');
        await loadFormData();
        initTable();
        bindEvents();
        applyBirthDateLimit();
        applyPermissionGates(document.getElementById('pageContent'));
        PageRegistry.registerReload('citizens', async () => {
            await reloadDataTable(table, false);
            if (trashTable && $.fn.DataTable.isDataTable('#trashTable')) {
                await reloadDataTable(trashTable, false);
            }
        });
    });

    async function loadFormData() {
        formData = await api.get('/citizens/form-data');
        fillSelect('filterProvince', formData.provinces || [], 'form.allProvinces');
        fillSelect('birth_place_province_id', formData.provinces || [], 'form.selectProvince');
        initFamilySearchSelect();
    }

    function citizenPickerLabel(c) {
        return `${c.full_name} — ${c.national_id}`;
    }

    async function searchFamilies(term) {
        const res = await api.get('/families/lookup', new URLSearchParams({ q: term }));
        return (res.data || []).map((f) => ({ id: f.id, label: f.label }));
    }

    function initFamilySearchSelect() {
        const wrap = document.getElementById('familySearchSelect');
        if (!wrap) return;
        familySearchSelect = initSearchableSelect(wrap, {
            name: 'family_id',
            placeholder: 'form.noFamily',
            searchPlaceholder: 'form.searchFamily',
            fetchItems: searchFamilies,
            onChange: (id) => toggleFamilyRoleGroup(!!id),
        });
    }

    function toggleFamilyRoleGroup(show) {
        const group = document.getElementById('familyRoleGroup');
        const select = document.getElementById('family_relationship');
        if (!group || !select) return;
        select.disabled = !show;
        select.required = !!show;
        if (!show) select.value = '';
    }

    function toggleBirthPlaceFields() {
        const scope = document.getElementById('birth_place_scope')?.value;
        document.getElementById('birthPlaceProvinceGroup')?.classList.toggle('d-none', scope !== 'inside_syria');
        document.getElementById('birthPlaceCountryGroup')?.classList.toggle('d-none', scope !== 'outside_syria');
    }

    function toggleDisabilityType() {
        const val = document.getElementById('has_disability')?.value;
        document.getElementById('disabilityTypeGroup')?.classList.toggle('d-none', val !== '1');
    }

    function toggleChronicIllnessType() {
        const val = document.getElementById('has_chronic_illness')?.value;
        document.getElementById('chronicIllnessTypeGroup')?.classList.toggle('d-none', val !== '1');
    }

    function mapFamilyRelationshipForEdit(relationship, gender) {
        if (relationship === 'child') {
            return gender === 'female' ? 'daughter' : 'son';
        }
        if (relationship === 'grandchild') {
            return gender === 'female' ? 'granddaughter' : 'grandson';
        }
        if (relationship === 'other') {
            return 'other_relative';
        }
        return relationship || '';
    }

    function initTable() {
        table = $('#citizensTable').DataTable(withTableToolbar('#citizensTable', {
            serverSide: true,
            processing: true,
            language: getDTArabic(),
            order: [[7, 'desc']],
            ajax: (data, callback) => {
                data.province_id = document.getElementById('filterProvince').value;
                data.gender = document.getElementById('filterGender').value;
                data.status = document.getElementById('filterStatus').value;
                handleDtAjax(data, callback, api.get('/citizens', new URLSearchParams($.param(data))));
            },
            columns: [
                {
                    data: 'photo_url',
                    orderable: false,
                    searchable: false,
                    className: 'text-center',
                    render: (url, _t, row) => {
                        const src = url || CP_IMAGES.defaultAvatar;
                        const name = escapeHtml(row?.full_name || '');
                        const href = row?.id ? `citizen-profile.html?id=${row.id}` : '#';
                        return `<a href="${href}" class="d-inline-block" title="${name}">
                            <img src="${src}" class="table-avatar" alt="${name}" loading="lazy"
                                onerror="this.onerror=null;this.src='${CP_IMAGES.defaultAvatar}';">
                        </a>`;
                    },
                },
                {
                    data: 'full_name',
                    className: 'text-center',
                    render: (n, _t, row) => row?.id
                        ? `<a href="citizen-profile.html?id=${row.id}">${escapeHtml(n)}</a>`
                        : escapeHtml(n),
                },
                { data: 'age', className: 'text-center', render: (a) => formatAge(a) },
                {
                    data: 'province',
                    className: 'text-center',
                    render: (p) => {
                        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
                        const nameKey = locale === 'en' ? 'name_en' : 'name_ar';
                        return p?.[nameKey] || p?.name_ar || p?.name_en || t('common.none');
                    },
                },
                { data: 'national_id', className: 'text-center' },
                { data: 'gender', className: 'text-center', render: (g) => label('gender', g) },
                { data: 'status', className: 'text-center', render: (s) => label('status', s) },
                {
                    data: 'completeness_score',
                    className: 'text-center',
                    render: (s, _t, row) => {
                        const missing = row?.missing_fields || [];
                        const cls = s >= 80 ? 'text-bg-success' : s >= 60 ? 'text-bg-warning' : 'text-bg-danger';
                        const hint = missing.length
                            ? `${missing.length} ${t('citizenProfile.missingFieldsCount')}`
                            : t('citizenProfile.allFieldsComplete');
                        return `<button type="button" class="badge ${cls} border-0 btn-missing-fields" title="${escapeHtml(hint)}">${s}%${missing.length ? ` (${missing.length})` : ''}</button>`;
                    },
                },
                {
                    data: null,
                    orderable: false,
                    searchable: false,
                    className: 'text-center',
                    render: (_d, _t, row) => row?.id
                        ? `<div class="btn-group btn-group-sm">
                        ${auth.hasPermission('citizens.update') ? `<button class="btn btn-outline-primary btn-edit"><i class="bi bi-pencil"></i></button>` : ''}
                        ${auth.hasPermission('citizens.delete') ? `<button class="btn btn-outline-danger btn-del"><i class="bi bi-trash"></i></button>` : ''}
                    </div>`
                        : t('common.none'),
                },
            ],
        }));
    }

    function applyBirthDateLimit() {
        const birthInput = document.querySelector('#citizenForm [name="birth_date"]');
        if (birthInput) birthInput.max = maxBirthDateMinAgeOne();
    }

    function bindEvents() {
        ['filterProvince', 'filterGender', 'filterStatus'].forEach((id) =>
            document.getElementById(id)?.addEventListener('change', () => table.ajax.reload()));

        document.getElementById('addCitizenBtn')?.addEventListener('click', () => openModal());
        document.getElementById('citizenForm')?.addEventListener('submit', saveCitizen);
        document.getElementById('exportCitizensBtn')?.addEventListener('click', exportCitizens);
        document.getElementById('importCitizensBtn')?.addEventListener('click', () => document.getElementById('importFileInput').click());
        document.getElementById('importFileInput')?.addEventListener('change', importCitizens);
        document.getElementById('trashCitizensBtn')?.addEventListener('click', openTrash);

        document.getElementById('family_relationship')?.addEventListener('change', () => {});
        document.getElementById('has_disability')?.addEventListener('change', toggleDisabilityType);
        document.getElementById('has_chronic_illness')?.addEventListener('change', toggleChronicIllnessType);
        document.getElementById('birth_place_scope')?.addEventListener('change', toggleBirthPlaceFields);

        $('#citizensTable').on('click', '.btn-missing-fields', function () {
            const row = $('#citizensTable').DataTable().row($(this).closest('tr')).data();
            if (!row) return;
            Swal.fire({
                title: t('citizenProfile.missingFieldsTitle'),
                html: `<div class="text-muted small mb-2">${escapeHtml(row.full_name || '')}</div>${renderCitizenMissingFields(row.missing_fields || [])}`,
                icon: row.missing_fields?.length ? 'info' : 'success',
                confirmButtonText: t('common.close'),
            });
        });

        $('#citizensTable').on('click', '.btn-edit', function () {
            const id = requireTableRowId('#citizensTable', this);
            if (id != null) openModal(id);
        });
        $('#citizensTable').on('click', '.btn-del', async function () {
            const id = requireTableRowId('#citizensTable', this);
            if (id == null) return;
            if (!await confirmDialog({
                title: t('citizens.deleteConfirm'),
                icon: 'error',
                confirmText: t('common.delete'),
            })) return;
            try {
                await api.delete(`/citizens/${id}`);
                toast(t('common.deleted'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    async function exportCitizens() {
        const params = new URLSearchParams();
        const pid = document.getElementById('filterProvince').value;
        const gender = document.getElementById('filterGender').value;
        const status = document.getElementById('filterStatus').value;
        if (pid) params.set('province_id', pid);
        if (gender) params.set('gender', gender);
        if (status) params.set('status', status);
        try {
            await api.download(`/citizens/export?${params}`, 'citizens.xlsx');
            toast(t('common.downloaded'));
        } catch (e) { toast(e.message, 'error'); }
    }

    async function importCitizens(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        try {
            const res = await api.postForm('/citizens/import', fd);
            const imported = res.imported ?? 0;
            const failed = res.failed ?? 0;
            const status = res.status || (failed > 0 && imported === 0 ? 'error' : failed > 0 ? 'partial' : 'success');

            let message = t(`citizens.import${status === 'success' ? 'Success' : status === 'partial' ? 'Partial' : 'Failed'}`)
                .replace('{imported}', imported)
                .replace('{failed}', failed);

            if (failed > 0 && Array.isArray(res.errors) && res.errors.length) {
                const details = res.errors.map((err) =>
                    `${t('citizens.importRow').replace('{row}', err.row)}: ${(err.errors || []).join(' — ')}`
                ).join('<br>');
                await Swal.fire({
                    title: t('citizens.importErrorsTitle'),
                    html: `<div class="text-start small">${details}</div>`,
                    icon: status === 'error' ? 'error' : 'warning',
                    confirmButtonText: t('common.close'),
                });
            }

            toast(message, status === 'error' ? 'error' : status === 'partial' ? 'warning' : 'success');
            if (imported > 0) await reloadPageData();
        } catch (err) { toast(err.message, 'error'); }
        e.target.value = '';
    }

    async function openTrash() {
        if (!trashTable) {
            trashTable = $('#trashTable').DataTable({
                serverSide: true,
                processing: true,
                language: getDTArabic(),
                ajax: (data, cb) => api.get('/citizens/trash', new URLSearchParams($.param(data)))
                    .then(cb)
                    .catch(() => cb({ draw: data.draw, recordsTotal: 0, recordsFiltered: 0, data: [] })),
                columns: [
                    { data: 'national_id' },
                    { data: 'full_name' },
                    {
                        data: null,
                        orderable: false,
                        render: (_d, _t, row) => {
                            const actions = [];
                            if (auth.hasPermission('citizens.restore')) {
                                actions.push(`<button class="btn btn-sm btn-outline-success btn-restore" data-id="${row.id}" title="${t('citizens.restoreBtn')}"><i class="bi bi-arrow-counterclockwise"></i></button>`);
                            }
                            if (auth.hasPermission('citizens.delete')) {
                                actions.push(`<button class="btn btn-sm btn-outline-danger btn-force-delete" data-id="${row.id}" title="${t('citizens.forceDeleteBtn')}"><i class="bi bi-trash3"></i></button>`);
                            }
                            return actions.length ? `<div class="btn-group btn-group-sm">${actions.join('')}</div>` : '';
                        },
                    },
                ],
            });
            $('#trashTable').on('click', '.btn-restore', async function () {
                const id = $(this).data('id');
                try {
                    await api.post(`/citizens/${id}/restore`);
                    toast(t('common.restored'));
                    await reloadPageData();
                } catch (e) { toast(e.message, 'error'); }
            });
            $('#trashTable').on('click', '.btn-force-delete', async function () {
                const id = $(this).data('id');
                if (!await confirmDialog({
                    title: t('citizens.forceDeleteConfirm'),
                    icon: 'error',
                    confirmText: t('citizens.forceDeleteBtn'),
                })) return;
                try {
                    await api.delete(`/citizens/${id}/force`);
                    toast(t('citizens.forceDeleted'));
                    await reloadPageData();
                } catch (e) { toast(e.message, 'error'); }
            });
        } else {
            await reloadDataTable(trashTable, false);
        }
        trashModal.show();
    }

    async function openModal(id = null) {
        document.getElementById('citizenForm').reset();
        document.getElementById('citizenId').value = id || '';
        familySearchSelect?.clear();
        toggleFamilyRoleGroup(false);
        toggleDisabilityType();
        toggleChronicIllnessType();
        toggleBirthPlaceFields();
        const cmtEl = document.getElementById('citizenModalTitle');
        if (cmtEl) cmtEl.textContent = id ? t('citizens.editModal') : t('citizens.addModal');
        if (id) {
            const data = await api.get(`/citizens/${id}`);
            const c = data.citizen || data;
            Object.keys(c).forEach((k) => {
                const input = document.querySelector(`#citizenForm [name="${k}"]`);
                if (input) input.value = c[k] ?? '';
            });
            if (c.birth_place_scope) {
                document.getElementById('birth_place_scope').value = c.birth_place_scope;
            } else if (c.birth_place_province_id) {
                document.getElementById('birth_place_scope').value = 'inside_syria';
            } else if (c.birth_place_country) {
                document.getElementById('birth_place_scope').value = 'outside_syria';
            }
            toggleBirthPlaceFields();
            if (data.family?.id) {
                const rel = mapFamilyRelationshipForEdit(data.family.relationship, c.gender);
                document.getElementById('family_relationship').value = rel;
                familySearchSelect?.setValue(data.family.id, data.family.label || data.family.household_number || '');
                toggleFamilyRoleGroup(true);
            }
        } else {
            document.querySelector('#citizenForm [name="nationality"]').value = 'سوري';
            document.querySelector('#citizenForm [name="residence_status"]').value = 'resident';
        }
        applyBirthDateLimit();
        const modalEl = document.getElementById('citizenModal');
        if (typeof I18n !== 'undefined' && modalEl) I18n.applyTranslations(modalEl);
        citizenModal.show();
    }

    async function saveCitizen(e) {
        e.preventDefault();
        const form = e.target;
        const id = document.getElementById('citizenId').value;
        const body = Object.fromEntries(new FormData(form));
        if (!body.family_id) {
            if (id) {
                body.family_id = null;
                body.family_relationship = null;
            } else {
                delete body.family_id;
                delete body.family_relationship;
            }
        } else if (!body.family_relationship) {
            toast(t('form.familyRelationshipRequired'), 'error');
            return;
        }
        try {
            if (id) await api.put(`/citizens/${id}`, body);
            else await api.post('/citizens', body);
            toast(t('common.saved'));
            citizenModal.hide();
            await reloadPageData();
        } catch (err) {
            if (err.errors) applyValidationErrors(form, err.errors);
            toast(err.message, 'error');
        }
    }
})();
