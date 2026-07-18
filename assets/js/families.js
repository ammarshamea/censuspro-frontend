/**
 * CensusPro - Family management
 */
(() => {
    let table;
    let familyModal;
    let membersModal;
    let addMemberModal;
    let detailModal;
    let formData = {};
    let familyTreeObjectUrl = null;
    let headSearchSelect;
    let housingSearchSelect;
    let memberCitizenSearch;
    let activeFamilyId = null;

    initPage('families', async () => {
        if (!auth.hasPermission('families.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));

        familyModal = getOrCreateModal('familyModal');
        membersModal = getOrCreateModal('familyMembersModal');
        addMemberModal = getOrCreateModal('addMemberModal');
        detailModal = getOrCreateModal('familyDetailModal');

        await loadFormData();
        initSearchSelects();
        initTable();
        bindEvents();

        const deepLinkId = getPageQueryParam('id');
        if (deepLinkId) await showDetail(deepLinkId);
        PageRegistry.registerReload('families', () => reloadDataTable(table, false));
    }, () => {
        revokeFamilyTreeUrl();
    });

    async function loadFormData() {
        formData = await api.get('/families/form-data');
        fillSelect('filterProvince', formData.provinces || [], 'form.allProvinces');
        fillSelect('filterFamilyType', formData.family_types || [], 'form.allFamilyTypes', 'value', 'label');
        fillSelect('family_type', formData.family_types || [], 'form.selectFamilyType', 'value', 'label');
        fillSelect('income_range', formData.income_ranges || [], 'common.none', 'value', 'label');
        fillSelect('family_tenure_type', formData.tenure_types || [], 'common.none', 'value', 'label');
        fillSelect('member_relationship', formData.member_relationships || [], 'form.familyRelationship', 'value', 'label');
    }

    function activeCensusCycle() {
        return formData.active_census_cycle || null;
    }

    function updateActiveCensusCycleInfo(cycle, isEdit = false) {
        const el = document.getElementById('activeCensusCycleInfo');
        if (!el) return;
        if (!cycle) {
            el.textContent = t('families.noOpenCensusCycle');
            el.classList.add('text-warning');
            return;
        }
        el.classList.remove('text-warning');
        const prefix = isEdit ? t('families.currentCensusCycle') : t('families.willRegisterIn');
        el.innerHTML = `<i class="bi bi-calendar-check me-1"></i>${prefix}: <strong>${escapeHtml(censusCycleLabel(cycle))}</strong>`;
    }

    function updateMembersCountPreview(headId) {
        const familyId = document.getElementById('familyId').value;
        if (familyId) return;
        const el = document.getElementById('membersCountDisplay');
        if (el) el.value = headId ? '1' : '0';
    }

    function censusCycleLabel(c) {
        if (!c) return '';
        return `${c.year} — ${c.name} (${label('status', c.status)})`;
    }

    function citizenPickerLabel(c) {
        return `${c.full_name} — ${c.national_id || c.id}`;
    }

    async function searchCitizens(term) {
        const res = await api.get('/citizens/lookup', new URLSearchParams({ q: term }));
        return (res.data || []).map((c) => ({ id: c.id, label: citizenPickerLabel(c) }));
    }

    async function searchHousing(term) {
        const res = await api.get('/housing-units/lookup', new URLSearchParams({ q: term }));
        return (res.data || []).map((u) => ({ id: u.id, label: u.label }));
    }

    function initSearchSelects() {
        const headWrap = document.getElementById('headSearchSelect');
        const housingWrap = document.getElementById('housingSearchSelect');
        const memberWrap = document.getElementById('memberCitizenSearch');

        if (headWrap) {
            headSearchSelect = initSearchableSelect(headWrap, {
                name: 'head_citizen_id',
                placeholder: 'form.searchCitizen',
                searchPlaceholder: 'form.searchCitizen',
                fetchItems: searchCitizens,
                required: true,
                onChange: (id) => updateMembersCountPreview(id),
            });
        }
        if (housingWrap) {
            housingSearchSelect = initSearchableSelect(housingWrap, {
                name: 'housing_unit_id',
                placeholder: 'form.searchHousing',
                searchPlaceholder: 'form.searchHousing',
                fetchItems: searchHousing,
                required: true,
            });
        }
        if (memberWrap) {
            memberCitizenSearch = initSearchableSelect(memberWrap, {
                name: 'citizen_id',
                placeholder: 'form.searchCitizen',
                searchPlaceholder: 'form.searchCitizen',
                fetchItems: searchCitizens,
                required: true,
            });
        }
    }

    function initTable() {
        table = $('#familiesTable').DataTable(withTableToolbar('#familiesTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            order: [[5, 'desc']],
            ajax: (data, callback) => {
                data.province_id = document.getElementById('filterProvince')?.value || '';
                data.family_type = document.getElementById('filterFamilyType')?.value || '';
                handleDtAjax(data, callback, api.get('/families', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'household_number' },
                { data: 'head', render: (h) => h ? escapeHtml(h.full_name) : t('common.none') },
                { data: 'housing_unit', render: (u) => u?.code || t('common.none') },
                { data: 'members_count', render: (c) => c ?? t('common.none') },
                {
                    data: 'province',
                    render: (p) => {
                        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
                        const nameKey = locale === 'en' ? 'name_en' : 'name_ar';
                        return p?.[nameKey] || p?.name_ar || t('common.none');
                    },
                },
                { data: 'family_type', render: (v) => label('familyType', v) },
                { data: 'created_at', render: formatDate },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-secondary btn-members" data-id="${row.id}"><i class="bi bi-people"></i></button>
                        <button class="btn btn-outline-secondary btn-view" data-id="${row.id}"><i class="bi bi-eye"></i></button>
                        ${auth.hasPermission('families.update') ? `<button class="btn btn-outline-primary btn-edit" data-id="${row.id}"><i class="bi bi-pencil"></i></button>` : ''}
                        ${auth.hasPermission('families.delete') ? `<button class="btn btn-outline-danger btn-del" data-id="${row.id}"><i class="bi bi-trash"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        document.getElementById('filterProvince')?.addEventListener('change', () => table.ajax.reload());
        document.getElementById('filterFamilyType')?.addEventListener('change', () => table.ajax.reload());
        document.getElementById('addFamilyBtn')?.addEventListener('click', () => {
            if (!activeCensusCycle()) {
                toast(t('families.noOpenCensusCycle'), 'warning');
                return;
            }
            openModal();
        });
        document.getElementById('familyForm')?.addEventListener('submit', saveFamily);
        document.getElementById('addMemberForm')?.addEventListener('submit', saveMember);
        document.getElementById('addFamilyMemberBtn')?.addEventListener('click', () => {
            memberCitizenSearch?.clear();
            document.getElementById('memberFamilyId').value = activeFamilyId || '';
            addMemberModal.show();
        });

        $('#familiesTable').on('click', '.btn-members', function () {
            const id = requireTableRowId('#familiesTable', this);
            if (id != null) openMembers(id);
        });
        $('#familiesTable').on('click', '.btn-view', function () {
            const id = requireTableRowId('#familiesTable', this);
            if (id != null) showDetail(id);
        });
        $('#familiesTable').on('click', '.btn-edit', function () {
            const id = requireTableRowId('#familiesTable', this);
            if (id != null) openModal(id);
        });
        $('#familiesTable').on('click', '.btn-del', async function () {
            const id = requireTableRowId('#familiesTable', this);
            if (id == null) return;
            if (!await confirmDialog({
                title: t('families.deleteConfirmTitle'),
                text: t('families.deleteConfirmText'),
                icon: 'error',
                confirmText: t('families.deleteConfirmAction'),
            })) return;
            try {
                await api.delete(`/families/${id}`);
                toast(t('common.deleted'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    async function openModal(id = null) {
        document.getElementById('familyForm').reset();
        document.getElementById('familyId').value = id || '';
        headSearchSelect?.clear();
        housingSearchSelect?.clear();
        document.getElementById('householdNumberDisplay').value = '';
        document.getElementById('householdNumberDisplay').placeholder = id ? '' : t('families.autoGenerated');
        document.getElementById('membersCountDisplay').value = '0';
        document.getElementById('familyModalTitle').textContent = id ? t('families.editModal') : t('families.addModal');

        if (!id) {
            if (!activeCensusCycle()) {
                toast(t('families.noOpenCensusCycle'), 'warning');
                return;
            }
            updateActiveCensusCycleInfo(activeCensusCycle(), false);
        }

        if (id) {
            const data = await api.get(`/families/${id}`);
            const f = data.family || data;
            document.getElementById('householdNumberDisplay').value = f.household_number || '';
            document.getElementById('membersCountDisplay').value = f.members_count ?? data.stats?.members_count ?? data.members?.length ?? 0;
            if (f.head) headSearchSelect?.setValue(f.head.id, citizenPickerLabel(f.head));
            if (f.housing_unit_id && f.housing_unit) {
                housingSearchSelect?.setValue(f.housing_unit_id, f.housing_unit.code || '');
            }
            if (f.family_type) document.getElementById('family_type').value = f.family_type;
            if (f.income_range) document.getElementById('income_range').value = f.income_range;
            if (f.tenure_type) document.getElementById('family_tenure_type').value = f.tenure_type;
            const notesEl = document.querySelector('#familyForm [name="notes"]');
            if (notesEl) notesEl.value = f.notes || '';
            updateActiveCensusCycleInfo(f.census_cycle || activeCensusCycle(), true);
        }
        familyModal.show();
    }

    async function saveFamily(e) {
        e.preventDefault();
        const form = e.target;
        const id = document.getElementById('familyId').value;
        const body = Object.fromEntries(new FormData(form));
        Object.keys(body).forEach((k) => { if (body[k] === '') body[k] = null; });
        if (!id && !activeCensusCycle()) {
            toast(t('families.noOpenCensusCycle'), 'warning');
            return;
        }
        if (!body.head_citizen_id) {
            toast(t('families.headRequired'), 'error');
            return;
        }
        if (!body.housing_unit_id) {
            toast(t('families.housingRequired'), 'error');
            return;
        }
        try {
            showSpinner();
            let res;
            if (id) res = await api.put(`/families/${id}`, body);
            else res = await api.post('/families', body);
            toast(t('common.saved'));
            familyModal.hide();
            await reloadPageData();
            const familyId = id || res?.family?.id;
            if (familyId) await openMembers(familyId);
        } catch (err) {
            if (err.errors) applyValidationErrors(form, err.errors);
            toast(err.message, 'error');
        } finally { hideSpinner(); }
    }

    async function openMembers(familyId) {
        activeFamilyId = familyId;
        const data = await api.get(`/families/${familyId}`);
        const f = data.family;
        document.getElementById('familyMembersSubtitle').textContent = f.household_number;
        renderMembersList(data.members || [], familyId);
        membersModal.show();
    }

    function memberRoleLabel(member) {
        if (member.relationship === 'child') {
            const gender = member.citizen?.gender;
            return label('familyMemberRole', gender === 'female' ? 'daughter' : 'son');
        }
        if (member.relationship === 'grandchild') {
            const gender = member.citizen?.gender;
            return label('familyMemberRole', gender === 'female' ? 'granddaughter' : 'grandson');
        }
        if (member.relationship === 'non_relative') {
            return label('familyMemberRole', 'non_relative');
        }
        return label('familyMemberRole', member.relationship);
    }

    function renderMembersList(members, familyId) {
        const tbody = document.getElementById('familyMembersList');
        tbody.innerHTML = members.map((m) => `<tr>
            <td>${m.citizen ? escapeHtml(m.citizen.full_name) : t('common.none')}</td>
            <td>${memberRoleLabel(m)}</td>
            <td>${m.relationship !== 'head' && auth.hasPermission('families.update')
        ? `<button class="btn btn-sm btn-outline-danger btn-unlink-member" data-family="${familyId}" data-member="${m.id}"><i class="bi bi-x-lg"></i></button>`
        : ''}</td>
        </tr>`).join('') || `<tr><td colspan="3" class="text-muted text-center">${t('families.noMembers')}</td></tr>`;

        tbody.querySelectorAll('.btn-unlink-member').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!await confirmDialog({ title: t('families.unlinkMemberConfirm'), icon: 'warning' })) return;
                try {
                    await api.delete(`/families/${btn.dataset.family}/members/${btn.dataset.member}`);
                    toast(t('common.deleted'));
                    await openMembers(familyId);
                    await reloadPageData();
                } catch (e) { toast(e.message, 'error'); }
            });
        });
    }

    async function saveMember(e) {
        e.preventDefault();
        const familyId = document.getElementById('memberFamilyId').value;
        const body = Object.fromEntries(new FormData(e.target));
        if (!body.citizen_id) {
            toast(t('families.memberRequired'), 'error');
            return;
        }
        try {
            await api.post(`/families/${familyId}/members`, body);
            toast(t('common.saved'));
            addMemberModal.hide();
            await openMembers(familyId);
            await reloadPageData();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function revokeFamilyTreeUrl() {
        if (familyTreeObjectUrl) {
            URL.revokeObjectURL(familyTreeObjectUrl);
            familyTreeObjectUrl = null;
        }
    }

    async function renderFamilyTree(family) {
        const loadingEl = document.getElementById('familyTreeLoading');
        const imageWrap = document.getElementById('familyTreeImageWrap');
        const imageEl = document.getElementById('familyTreeImage');
        const errorEl = document.getElementById('familyTreeError');
        revokeFamilyTreeUrl();
        imageWrap?.classList.add('d-none');
        errorEl?.classList.add('d-none');
        loadingEl?.classList.remove('d-none');
        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
        const treePath = `/families/${family.id}/family-tree`;
        try {
            const { blob } = await api.fetchBlob(treePath, { locale, _: Date.now() });
            familyTreeObjectUrl = URL.createObjectURL(blob);
            if (imageEl) {
                imageEl.src = familyTreeObjectUrl;
                imageEl.alt = t('families.treeTitle');
            }
            loadingEl?.classList.add('d-none');
            imageWrap?.classList.remove('d-none');
        } catch (e) {
            loadingEl?.classList.add('d-none');
            if (errorEl) {
                errorEl.textContent = e.message || t('families.treeUnavailable');
                errorEl.classList.remove('d-none');
            }
        }
    }

    async function showDetail(id) {
        if (!id) return;
        const data = await api.get(`/families/${id}`);
        const f = data.family;
        const members = data.members || [];
        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
        const provinceName = f.province?.[locale === 'en' ? 'name_en' : 'name_ar'] || t('common.none');
        document.getElementById('familyDetailTitle').textContent = `${t('families.detailTitlePrefix')} ${f.household_number}`;
        document.getElementById('familyDetailBody').innerHTML = `
            <div class="row g-3 mb-3">
                <div class="col-md-4"><strong>${t('families.detailHeadLabel')}:</strong> ${f.head?.full_name || t('common.none')}</div>
                <div class="col-md-4"><strong>${t('families.detailMembersLabel')}:</strong> ${f.members_count ?? members.length}</div>
                <div class="col-md-4"><strong>${t('families.detailProvinceLabel')}:</strong> ${provinceName}</div>
            </div>
            <div class="mb-3" id="familyTreeSection">
                <h6 class="mb-2"><i class="bi bi-diagram-3"></i> ${t('families.treeTitle')}</h6>
                <div id="familyTreeLoading" class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm me-2"></span>${t('families.treeLoading')}</div>
                <div id="familyTreeImageWrap" class="d-none"><img id="familyTreeImage" class="family-tree-preview" alt=""></div>
                <div id="familyTreeError" class="d-none alert alert-warning small mb-0 mt-2"></div>
            </div>
            <h6>${t('families.membersSectionTitle')}</h6>
            <div class="table-responsive"><table class="table table-sm"><thead><tr>
                <th>${t('families.memberName')}</th><th>${t('families.memberRelationship')}</th><th>${t('families.memberGender')}</th><th>${t('families.memberAge')}</th>
            </tr></thead><tbody>${members.map((m) => `<tr>
                <td>${m.citizen ? `<a href="citizen-profile.html?id=${m.citizen.id}">${escapeHtml(m.citizen.full_name)}</a>` : t('common.none')}</td>
                <td>${label('familyMemberRole', m.relationship)}</td>
                <td>${label('gender', m.citizen?.gender)}</td>
                <td>${formatAge(m.citizen?.age)}</td>
            </tr>`).join('') || `<tr><td colspan="4" class="text-muted text-center">${t('families.noMembers')}</td></tr>`}
            </tbody></table></div>`;
        detailModal.show();
        renderFamilyTree(f);
    }
})();
