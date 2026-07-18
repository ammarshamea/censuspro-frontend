/**
 * CensusPro — Roles & permissions matrix
 */
(() => {
    let permissions = [];
    let roles = [];
    let matrixState = {};
    let canManage = false;

    initPage('roles', async () => {
        if (!auth.hasPermission('users.view')) return denyAccess();
        canManage = auth.hasPermission('roles.manage');
        await loadMatrix();
        bindEvents();
        applyPermissionGates(document.getElementById('pageContent'));
        PageRegistry.registerReload('roles', () => loadMatrix());
    });

    async function loadMatrix() {
        const data = await api.get('/roles/matrix');
        permissions = data.permissions || [];
        roles = data.roles || [];
        matrixState = {};
        roles.forEach((role) => {
            matrixState[role.name] = new Set(role.permissions || []);
        });
        renderMatrix();
        updateToolbar();
    }

    function canEditRole(roleName) {
        if (!canManage) return false;
        return roleName !== 'SuperAdmin';
    }

    function permissionLabel(perm) {
        return typeof I18n !== 'undefined' && I18n.permissionLabel
            ? I18n.permissionLabel(perm)
            : perm;
    }

    function renderMatrix() {
        const container = document.getElementById('rolesMatrix');
        if (!container) return;

        let html = '<table class="table table-sm table-bordered text-center align-middle"><thead><tr>';
        html += `<th class="text-center">${t('rolesPage.permissionCol')}</th>`;
        roles.forEach((role) => {
            const locked = role.locked || role.name === 'SuperAdmin';
            html += `<th class="text-center">${escapeHtml(label('roles', role.name) || role.name)}`;
            if (locked) html += ` <i class="bi bi-lock-fill text-muted small" title="${t('rolesPage.lockedRole')}"></i>`;
            html += '</th>';
        });
        html += '</tr></thead><tbody>';

        permissions.forEach((perm) => {
            html += `<tr><td class="text-center">${escapeHtml(permissionLabel(perm))}</td>`;
            roles.forEach((role) => {
                const locked = role.locked || role.name === 'SuperAdmin';
                const has = locked ? true : matrixState[role.name]?.has(perm);
                const editable = canEditRole(role.name);
                if (editable) {
                    html += `<td>
                        <input type="checkbox" class="form-check-input role-perm-check"
                            data-role="${escapeHtml(role.name)}" data-perm="${escapeHtml(perm)}"
                            ${has ? 'checked' : ''}>
                    </td>`;
                } else {
                    html += `<td>${has ? '<i class="bi bi-check-lg text-success"></i>' : ''}</td>`;
                }
            });
            html += '</tr>';
        });

        html += '</tbody></table>';
        container.innerHTML = html;
    }

    function updateToolbar() {
        const toolbar = document.getElementById('rolesToolbar');
        const note = document.getElementById('rolesNote');
        if (!toolbar || !note) return;

        if (canManage) {
            toolbar.classList.remove('d-none');
            note.textContent = t('rolesPage.editNote');
        } else {
            toolbar.classList.add('d-none');
            note.textContent = t('rolesPage.readOnlyNote');
        }
    }

    function bindEvents() {
        document.getElementById('rolesMatrix')?.addEventListener('change', (e) => {
            const input = e.target.closest('.role-perm-check');
            if (!input) return;
            const roleName = input.dataset.role;
            const perm = input.dataset.perm;
            if (!matrixState[roleName]) matrixState[roleName] = new Set();
            if (input.checked) matrixState[roleName].add(perm);
            else matrixState[roleName].delete(perm);
            document.getElementById('saveRolesBtn')?.classList.remove('disabled');
        });

        document.getElementById('saveRolesBtn')?.addEventListener('click', saveMatrix);
        document.getElementById('resetRolesBtn')?.addEventListener('click', () => loadMatrix());
    }

    async function saveMatrix() {
        if (!canManage) return;

        const payload = {
            roles: roles
                .filter((role) => canEditRole(role.name))
                .map((role) => ({
                    name: role.name,
                    permissions: Array.from(matrixState[role.name] || []),
                })),
        };

        try {
            showSpinner();
            const res = await api.put('/roles/matrix', payload);
            toast(t('rolesPage.saved'));
            permissions = res.permissions || permissions;
            roles = res.roles || roles;
            matrixState = {};
            roles.forEach((role) => {
                matrixState[role.name] = new Set(role.permissions || []);
            });
            renderMatrix();
            document.getElementById('saveRolesBtn')?.classList.add('disabled');
        } catch (err) {
            toast(err.message, 'error');
        } finally {
            hideSpinner();
        }
    }
})();
