/**
 * CensusPro — Authentication (login/logout, session, permissions)
 */
const auth = (() => {
    function storage(remember) {
        return remember ? localStorage : sessionStorage;
    }

    function saveSession({ token, user }, remember = true) {
        [STORAGE_KEYS.token, STORAGE_KEYS.user, STORAGE_KEYS.permissions].forEach((key) => {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
        });

        const store = storage(remember);
        store.setItem(STORAGE_KEYS.token, token);
        store.setItem(STORAGE_KEYS.user, JSON.stringify(user));
        store.setItem(STORAGE_KEYS.permissions, JSON.stringify(user.permissions || []));
    }

    function getUser() {
        const raw = localStorage.getItem(STORAGE_KEYS.user)
            || sessionStorage.getItem(STORAGE_KEYS.user);
        return raw ? JSON.parse(raw) : null;
    }

    function getPermissions() {
        const raw = localStorage.getItem(STORAGE_KEYS.permissions)
            || sessionStorage.getItem(STORAGE_KEYS.permissions);
        return raw ? JSON.parse(raw) : [];
    }

    function hasPermission(permission) {
        if (hasRole('SuperAdmin')) return true;
        return getPermissions().includes(permission);
    }

    function hasRole(role) {
        const user = getUser();
        return !!user && Array.isArray(user.roles) && user.roles.includes(role);
    }

    function hasAnyRole(...roles) {
        return roles.some((role) => hasRole(role));
    }

    const ROLE_PRIORITY = [
        'SuperAdmin', 'Admin', 'ProvinceManager', 'RegionManager', 'Auditor', 'DataEntry', 'Viewer',
    ];

    const roleLabel = (role) => (typeof t === 'function' ? t(`roles.${role}`, role) : role);
    const ROLE_LABELS = ROLE_PRIORITY.reduce((acc, role) => {
        acc[role] = roleLabel(role);
        return acc;
    }, {});

    function getPrimaryRole() {
        const user = getUser();
        if (!user || !Array.isArray(user.roles)) return null;
        return ROLE_PRIORITY.find((role) => user.roles.includes(role)) || user.roles[0] || null;
    }

    function getRoleLabel(role) {
        if (!role) return '';
        return roleLabel(role);
    }

    function isAuthenticated() {
        return !!api.getToken();
    }

    /**
     * Login. Returns:
     *  { twoFactorRequired: true } when server requires OTP
     *  { success: true } on successful login
     */
    async function login(email, password, { otp = null, remember = true } = {}) {
        const body = { email, password, device_name: 'web' };
        if (otp) {
            body.otp = otp;
        }

        const data = await api.post('/auth/login', body);

        if (data.two_factor_required) {
            return { twoFactorRequired: true };
        }

        saveSession(data, remember);
        return { success: true };
    }

    async function logout() {
        try {
            await api.post('/auth/logout');
        } catch (e) {
            // Clear local session even if the request fails
        }
        api.clearSession();
        if (typeof resetAppSession === 'function') resetAppSession();
        window.location.replace(api.resolvePage('login.html'));
    }

    /* ------------------------- Impersonation ------------------------- */

    function isImpersonating() {
        return !!localStorage.getItem(STORAGE_KEYS.originalToken);
    }

    function startImpersonation(data) {
        localStorage.setItem(STORAGE_KEYS.originalToken, api.getToken() || '');
        localStorage.setItem(STORAGE_KEYS.originalUser, JSON.stringify(getUser()));
        localStorage.setItem(STORAGE_KEYS.originalPermissions, JSON.stringify(getPermissions()));
        saveSession(data, true);
    }

    function leaveImpersonation() {
        const token = localStorage.getItem(STORAGE_KEYS.originalToken);
        const user = localStorage.getItem(STORAGE_KEYS.originalUser);
        const permissions = localStorage.getItem(STORAGE_KEYS.originalPermissions);

        if (token && user) {
            localStorage.setItem(STORAGE_KEYS.token, token);
            localStorage.setItem(STORAGE_KEYS.user, user);
            localStorage.setItem(STORAGE_KEYS.permissions, permissions || '[]');
        }

        localStorage.removeItem(STORAGE_KEYS.originalToken);
        localStorage.removeItem(STORAGE_KEYS.originalUser);
        localStorage.removeItem(STORAGE_KEYS.originalPermissions);

        window.location.href = 'dashboard.html';
    }

    return {
        login,
        logout,
        saveSession,
        getUser,
        getPermissions,
        hasPermission,
        hasRole,
        hasAnyRole,
        getPrimaryRole,
        getRoleLabel,
        ROLE_LABELS,
        isAuthenticated,
        isImpersonating,
        startImpersonation,
        leaveImpersonation,
    };
})();
