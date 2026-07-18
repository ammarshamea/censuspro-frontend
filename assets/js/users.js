/**
 * CensusPro - User management (DataTables + AJAX)
 */
(() => {
    const dtLang = () => (typeof getDataTablesLang === 'function' ? getDataTablesLang() : (typeof I18n !== 'undefined' ? I18n.getDataTablesLang() : {}));
    const formatMessage = (key, params = {}) => Object.entries(params).reduce(
        (message, [token, value]) => message.replaceAll(`{${token}}`, value ?? ''),
        t(key),
    );

    let table;
    let formData = { roles: [], provinces: [], regions: [] };
    let userModal;

    initPage('users', async () => {
        if (!auth.hasPermission('users.view')) return denyAccess();

        userModal = getOrCreateModal('userModal');

        await loadFormData();
        initTable();
        bindEvents();
        applyPermissionGates(document.getElementById('pageContent'));
        PageRegistry.registerReload('users', () => reloadDataTable(table, false));
    });

    async function loadFormData() {
        try {
            formData = await api.get('/users/form-data');
            const roleOptions = (formData.roles || []).map((r) => ({ value: r, label: label('roles', r) }));
            fillSelect('role', roleOptions, null, 'value', 'label');
            fillSelect('province_id', formData.provinces, 'form.allProvincesOptional');
            fillSelect('filterRole', roleOptions, 'form.allRoles', 'value', 'label');
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    function refreshRegionOptions(provinceId, selectedRegionId = null) {
        const regions = formData.regions.filter((r) => String(r.province_id) === String(provinceId));
        fillSelect('region_id', regions, 'form.allRegionsOptional');
        if (selectedRegionId) {
            document.getElementById('region_id').value = selectedRegionId;
        }
    }

    function initTable() {
        table = $('#usersTable').DataTable(withTableToolbar('#usersTable', {
            serverSide: true,
            processing: true,
            searchDelay: 500,
            language: dtLang(),
            order: [[5, 'desc']],
            ajax: (data, callback) => {
                data.role = document.getElementById('filterRole').value;
                data.status = document.getElementById('filterStatus').value;

                handleDtAjax(data, callback, api.get('/users', new URLSearchParams($.param(data))));
            },
            columns: [
                {
                    data: 'name',
                    render: (name, _t, row) => {
                        const fallback = CP_IMAGES.defaultAvatar;
                        const avatar = row.avatar_url
                            ? `<img src="${row.avatar_url}" class="table-avatar" alt="" onerror="this.onerror=null;this.src='${fallback}';">`
                            : `<img src="${fallback}" class="table-avatar" alt="">`;
                        return `<div class="d-flex align-items-center gap-2">${avatar}<span>${escapeHtml(name)}</span></div>`;
                    },
                },
                { data: 'email' },
                {
                    data: 'roles',
                    orderable: false,
                    render: (roles) => (roles || []).map((r) => `<span class="badge text-bg-light border">${escapeHtml(label('roles', r))}</span>`).join(' ') || t('common.none'),
                },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => {
                        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
                        const regionName = row.region?.[locale === 'en' ? 'name_en' : 'name_ar'] || row.region?.name_ar || row.region?.name_en || '';
                        const provinceName = row.province?.[locale === 'en' ? 'name_en' : 'name_ar'] || row.province?.name_ar || row.province?.name_en || '';
                        if (row.region) return `${escapeHtml(regionName)} / ${escapeHtml(provinceName)}`;
                        if (row.province) return escapeHtml(provinceName);
                        return t('users.scopeAll');
                    },
                },
                {
                    data: 'is_active',
                    render: (active) => (active
                        ? `<span class="badge badge-active">${t('users.badgeActive')}</span>`
                        : `<span class="badge badge-inactive">${t('users.badgeInactive')}</span>`),
                },
                {
                    data: 'last_login_at',
                    render: (value) => formatDateTime(value),
                },
                {
                    data: null,
                    orderable: false,
                    className: 'actions-cell',
                    render: (_d, _t, row) => renderActions(row),
                },
            ],
        }));
    }

    function renderActions(row) {
        const me = auth.getUser();
        const buttons = [];

        if (auth.hasPermission('users.update')) {
            buttons.push(`<button class="btn btn-outline-primary" data-action="edit" data-id="${row.id}" title="${t('common.edit')}"><i class="bi bi-pencil"></i></button>`);
            if (row.id !== me?.id) {
                buttons.push(`<button class="btn btn-outline-${row.is_active ? 'warning' : 'success'}" data-action="toggle" data-id="${row.id}" title="${row.is_active ? t('users.actionDeactivate') : t('users.actionActivate')}">
                    <i class="bi bi-${row.is_active ? 'pause' : 'play'}-circle"></i></button>`);
            }
        }

        if (auth.hasRole('SuperAdmin') && row.id !== me?.id && row.is_active) {
            buttons.push(`<button class="btn btn-outline-secondary" data-action="impersonate" data-id="${row.id}" title="${t('users.actionImpersonate')}"><i class="bi bi-person-badge"></i></button>`);
        }

        if (auth.hasPermission('users.delete') && row.id !== me?.id) {
            buttons.push(`<button class="btn btn-outline-danger" data-action="delete" data-id="${row.id}" title="${t('common.delete')}"><i class="bi bi-trash"></i></button>`);
        }

        return `<div class="btn-group btn-group-sm">${buttons.join('')}</div>`;
    }

    function bindEvents() {
        document.getElementById('addUserBtn')?.addEventListener('click', () => openModal());
        document.getElementById('filterRole').addEventListener('change', () => table.ajax.reload());
        document.getElementById('filterStatus').addEventListener('change', () => table.ajax.reload());
        document.getElementById('province_id').addEventListener('change', (e) => refreshRegionOptions(e.target.value));
        document.getElementById('userForm').addEventListener('submit', saveUser);

        $('#usersTable').on('click', 'button[data-action]', function () {
            const btn = this;
            const action = btn.dataset.action;
            const row = getTableRowData('#usersTable', btn);
            if (!row?.id) {
                toast(t('common.missingId'), 'error');
                return;
            }

            if (action === 'edit') openModal(row);
            if (action === 'toggle') toggleActive(row);
            if (action === 'delete') deleteUser(row);
            if (action === 'impersonate') impersonate(row);
        });
    }

    function openModal(user = null) {
        const form = document.getElementById('userForm');
        form.reset();
        form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
        form.querySelectorAll('.invalid-feedback.dynamic').forEach((el) => el.remove());

        document.getElementById('userId').value = user ? user.id : '';
        const umtEl = document.getElementById('userModalTitle');
        if (umtEl) umtEl.textContent = user ? t('users.editModal') : t('users.addModal');
        document.getElementById('passwordHint').classList.toggle('d-none', !user);

        refreshRegionOptions(user?.province?.id || '');

        if (user) {
            form.name.value = user.name || '';
            form.email.value = user.email || '';
            form.phone.value = user.phone || '';
            form.role.value = (user.roles && user.roles[0]) || '';
            form.province_id.value = user.province?.id || '';
            refreshRegionOptions(user.province?.id || '', user.region?.id || null);
            form.is_active.checked = !!user.is_active;
        } else {
            form.is_active.checked = true;
        }

        userModal.show();
    }

    async function saveUser(event) {
        event.preventDefault();
        const form = event.target;
        const id = document.getElementById('userId').value;

        const payload = {
            name: form.name.value.trim(),
            email: form.email.value.trim(),
            phone: form.phone.value.trim() || null,
            role: form.role.value,
            province_id: form.province_id.value || null,
            region_id: form.region_id.value || null,
            is_active: form.is_active.checked,
        };

        if (form.password.value) {
            payload.password = form.password.value;
            payload.password_confirmation = form.password_confirmation.value;
        }

        try {
            showSpinner();
            const result = id
                ? await api.put(`/users/${id}`, payload)
                : await api.post('/users', payload);
            userModal.hide();
            toast(result.message);
            await reloadPageData();
        } catch (e) {
            if (e.status === 422) {
                applyValidationErrors(form, e.errors);
            } else {
                toast(e.message, 'error');
            }
        } finally {
            hideSpinner();
        }
    }

    async function toggleActive(user) {
        const confirmed = await confirmDialog({
            title: user.is_active ? t('users.toggleDisableTitle') : t('users.toggleEnableTitle'),
            text: user.is_active
                ? formatMessage('users.toggleDisableText', { name: user.name })
                : formatMessage('users.toggleEnableText', { name: user.name }),
            confirmText: user.is_active ? t('users.actionDeactivate') : t('users.actionActivate'),
        });
        if (!confirmed) return;

        try {
            const result = await api.post(`/users/${user.id}/toggle-active`);
            toast(result.message);
            await reloadPageData();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    async function deleteUser(user) {
        const confirmed = await confirmDialog({
            title: t('users.deleteTitle'),
            text: formatMessage('users.deleteText', { name: user.name }),
            icon: 'error',
            confirmText: t('common.delete'),
        });
        if (!confirmed) return;

        try {
            const result = await api.delete(`/users/${user.id}`);
            toast(result.message);
            await reloadPageData();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    async function impersonate(user) {
        const confirmed = await confirmDialog({
            title: t('users.impersonateTitle'),
            text: formatMessage('users.impersonateText', { name: user.name }),
            confirmText: t('users.impersonateConfirm'),
        });
        if (!confirmed) return;

        try {
            showSpinner();
            const result = await api.post(`/users/${user.id}/impersonate`);
            auth.startImpersonation(result);
            window.location.href = 'dashboard.html';
        } catch (e) {
            toast(e.message, 'error');
        } finally {
            hideSpinner();
        }
    }

    function escapeHtml(value) {
        const div = document.createElement('div');
        div.textContent = value ?? '';
        return div.innerHTML;
    }
})();
