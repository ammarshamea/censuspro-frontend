/**
 * CensusPro - User profile
 */
(() => {
    const formatMessage = (key, params = {}) => Object.entries(params).reduce(
        (message, [token, value]) => message.replaceAll(`{${token}}`, value ?? ''),
        t(key),
    );

    initPage('profile', async () => {
        await loadProfile();
        loadLoginHistory();

        document.getElementById('profileForm').addEventListener('submit', saveProfile);
        document.getElementById('passwordForm').addEventListener('submit', changePassword);
        document.getElementById('avatarInput').addEventListener('change', uploadAvatar);
    });

    async function loadProfile() {
        try {
            const { user } = await api.get('/profile');
            auth.saveSession({ token: api.getToken(), user }, !!localStorage.getItem(STORAGE_KEYS.token));

            const form = document.getElementById('profileForm');
            form.name.value = user.name || '';
            form.email.value = user.email || '';
            form.phone.value = user.phone || '';

            const rolesEl = document.getElementById('profileRoles');
            const scopeEl = document.getElementById('profileScope');
            const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
            const regionName = user.region?.[locale === 'en' ? 'name_en' : 'name_ar'] || user.region?.name_ar || user.region?.name_en || '';
            const provinceName = user.province?.[locale === 'en' ? 'name_en' : 'name_ar'] || user.province?.name_ar || user.province?.name_en || '';
            if (rolesEl) rolesEl.textContent = (user.roles || []).join(', ') || t('common.none');
            if (scopeEl) scopeEl.textContent = user.region
                ? formatMessage('profile.scopeRegion', { region: regionName, province: provinceName })
                : (provinceName || t('profile.scopeAllProvinces'));

            const avatar = document.getElementById('avatarPreview');
            avatar.onerror = () => {
                avatar.onerror = null;
                avatar.src = CP_IMAGES.defaultAvatar;
            };
            avatar.src = user.avatar_url || CP_IMAGES.defaultAvatar;
            fillUserInfo();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    async function saveProfile(event) {
        event.preventDefault();
        const form = event.target;

        try {
            showSpinner();
            const result = await api.put('/profile', {
                name: form.name.value.trim(),
                email: form.email.value.trim(),
                phone: form.phone.value.trim() || null,
            });
            auth.saveSession({ token: api.getToken(), user: result.user }, !!localStorage.getItem(STORAGE_KEYS.token));
            toast(result.message);
            fillUserInfo();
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

    async function changePassword(event) {
        event.preventDefault();
        const form = event.target;

        try {
            showSpinner();
            const result = await api.post('/profile/password', {
                current_password: form.current_password.value,
                password: form.password.value,
                password_confirmation: form.password_confirmation.value,
            });
            form.reset();
            toast(result.message);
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

    async function uploadAvatar(event) {
        const file = event.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('avatar', file);

        try {
            showSpinner();
            const result = await api.postForm('/profile/avatar', formData);
            document.getElementById('avatarPreview').src = result.avatar_url;

            const user = auth.getUser();
            user.avatar_url = result.avatar_url;
            auth.saveSession({ token: api.getToken(), user }, !!localStorage.getItem(STORAGE_KEYS.token));

            toast(result.message);
            fillUserInfo();
        } catch (e) {
            toast(e.errors?.avatar?.[0] || e.message, 'error');
        } finally {
            hideSpinner();
            event.target.value = '';
        }
    }

    async function loadLoginHistory() {
        const tbody = document.getElementById('loginHistoryBody');
        try {
            const history = await api.get('/profile/login-history', { per_page: 15 });
            const rows = history.data || [];

            if (!rows.length) {
                tbody.innerHTML = `<tr><td colspan="4" class="empty-state">${t('profile.loginHistoryEmpty')}</td></tr>`;
                return;
            }

            tbody.innerHTML = rows.map((row) => `
                <tr>
                    <td>${formatDateTime(row.logged_in_at)}</td>
                    <td dir="ltr">${row.ip || t('common.none')}</td>
                    <td class="text-truncate" style="max-width: 260px;" title="${row.user_agent || ''}">${row.user_agent || t('common.none')}</td>
                    <td>${row.success
                        ? `<span class="badge badge-active">${t('profile.loginSuccess')}</span>`
                        : `<span class="badge badge-inactive">${t('profile.loginFailed')}</span>`}</td>
                </tr>`).join('');
        } catch (e) {
            tbody.innerHTML = `<tr><td colspan="4" class="empty-state">${e.message}</td></tr>`;
        }
    }
})();
