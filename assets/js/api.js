/**
 * CensusPro — API client wrapper (fetch)
 *
 * - Reads token from localStorage or sessionStorage
 * - Sends/receives JSON
 * - 401 → clear session and redirect to login
 * - Normalized errors: { message, errors, status }
 */
const api = (() => {
    const pageControllers = new Map();
    let activePageScope = null;

    function i18nMessage(key, fallback) {
        return (typeof t === 'function') ? t(key, fallback) : fallback;
    }

    function isAborted(err) {
        return !!(err && (err.aborted || err.name === 'AbortError' || err.status === -1));
    }

    function beginPageScope(page) {
        if (!page) return null;

        if (activePageScope === page) {
            let controller = pageControllers.get(page);
            if (!controller || controller.signal.aborted) {
                controller = new AbortController();
                pageControllers.set(page, controller);
            }
            return controller;
        }

        if (activePageScope) {
            cancelPageRequests(activePageScope);
        }

        activePageScope = page;
        const controller = new AbortController();
        pageControllers.set(page, controller);
        return controller;
    }

    function cancelPageRequests(page) {
        const controller = pageControllers.get(page);
        if (controller) {
            controller.abort();
            pageControllers.delete(page);
        }
        if (activePageScope === page) activePageScope = null;
    }

    function getActiveSignal() {
        if (!activePageScope) return undefined;
        let controller = pageControllers.get(activePageScope);
        if (!controller) {
            controller = new AbortController();
            pageControllers.set(activePageScope, controller);
        }
        return controller.signal;
    }

    function getActiveScope() {
        return activePageScope;
    }

    function getToken() {
        return localStorage.getItem(STORAGE_KEYS.token)
            || sessionStorage.getItem(STORAGE_KEYS.token);
    }

    function clearSession() {
        [STORAGE_KEYS.token, STORAGE_KEYS.user, STORAGE_KEYS.permissions,
            STORAGE_KEYS.originalToken, STORAGE_KEYS.originalUser, STORAGE_KEYS.originalPermissions]
            .forEach((key) => {
                localStorage.removeItem(key);
                sessionStorage.removeItem(key);
            });

        Object.keys(sessionStorage).forEach((key) => {
            if (key.startsWith('cp_layout_')) sessionStorage.removeItem(key);
        });
    }

    function redirectToLogin() {
        const onLoginPage = window.location.pathname.endsWith('login.html');
        if (!onLoginPage) {
            window.location.href = resolvePage('login.html');
        }
    }

    function resolvePage(page) {
        return window.location.pathname.includes('/pages/')
            ? page
            : `pages/${page}`;
    }

    async function request(method, path, { body = null, formData = null, query = null } = {}) {
        let url = API_BASE_URL + path;

        if (query) {
            const params = query instanceof URLSearchParams ? query : new URLSearchParams(query);
            url += (url.includes('?') ? '&' : '?') + params.toString();
        }

        const headers = { Accept: 'application/json' };
        const token = getToken();

        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }

        const options = { method, headers };
        const signal = getActiveSignal();
        if (signal) options.signal = signal;

        if (formData) {
            options.body = formData; // fetch sets Content-Type automatically
        } else if (body !== null) {
            headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(body);
        }

        let response;
        try {
            response = await fetch(url, options);
        } catch (networkError) {
            if (networkError.name === 'AbortError') {
                throw { status: -1, aborted: true, message: '', errors: {} };
            }
            throw {
                status: 0,
                message: i18nMessage('api.errors.network', 'Unable to reach the server. Make sure the API is running.'),
                errors: {},
            };
        }

        if (response.status === 401) {
            clearSession();
            redirectToLogin();
            throw {
                status: 401,
                message: i18nMessage('api.errors.sessionExpired', 'Session expired. Please sign in again.'),
                errors: {},
            };
        }

        let data = null;
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
            data = await response.json();
        }

        if (!response.ok) {
            throw {
                status: response.status,
                message: (data && data.message) || i18nMessage('api.errors.unexpected', 'Unexpected error occurred.'),
                errors: (data && data.errors) || {},
            };
        }

        return data;
    }

    async function download(path, filename = 'download') {
        const token = getToken();
        let url = API_BASE_URL + path;
        let response;
        try {
            response = await fetch(url, {
                headers: { Authorization: `Bearer ${token}`, Accept: '*/*' },
                signal: getActiveSignal(),
            });
        } catch (networkError) {
            if (networkError.name === 'AbortError') {
                throw { status: -1, aborted: true, message: '', errors: {} };
            }
            throw {
                status: 0,
                message: i18nMessage('api.errors.networkShort', 'Unable to reach the server.'),
                errors: {},
            };
        }

        if (response.status === 401) {
            clearSession();
            redirectToLogin();
            throw {
                status: 401,
                message: i18nMessage('api.errors.sessionExpiredShort', 'Session expired.'),
                errors: {},
            };
        }

        if (!response.ok) {
            let message = i18nMessage('api.errors.downloadFailed', 'Failed to download the file.');
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (_) { /* binary */ }
            throw { status: response.status, message, errors: {} };
        }

        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(blobUrl);
    }

    async function fetchBlob(path, query = null) {
        let url = API_BASE_URL + path;

        if (query) {
            const params = query instanceof URLSearchParams ? query : new URLSearchParams(query);
            url += (url.includes('?') ? '&' : '?') + params.toString();
        }

        const token = getToken();
        let response;
        try {
            response = await fetch(url, {
                cache: 'no-store',
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: 'image/png',
                    'Cache-Control': 'no-cache',
                },
                signal: getActiveSignal(),
            });
        } catch (networkError) {
            if (networkError.name === 'AbortError') {
                throw { status: -1, aborted: true, message: '', errors: {} };
            }
            throw {
                status: 0,
                message: i18nMessage('api.errors.networkShort', 'Unable to reach the server.'),
                errors: {},
            };
        }

        if (response.status === 401) {
            clearSession();
            redirectToLogin();
            throw {
                status: 401,
                message: i18nMessage('api.errors.sessionExpiredShort', 'Session expired.'),
                errors: {},
            };
        }

        if (!response.ok) {
            let message = i18nMessage('families.treeError', 'Could not generate the family tree.');
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (_) { /* binary */ }
            throw { status: response.status, message, errors: {} };
        }

        const blob = await response.blob();

        return {
            blob,
            meta: {
                generatorVersion: response.headers.get('X-Family-Tree-Generator'),
                bytes: response.headers.get('X-Family-Tree-Bytes'),
            },
        };
    }

    return {
        get: (path, query = null) => request('GET', path, { query }),
        post: (path, body = null) => request('POST', path, { body }),
        put: (path, body = null) => request('PUT', path, { body }),
        delete: (path) => request('DELETE', path),
        postForm: (path, formData) => request('POST', path, { formData }),
        download,
        fetchBlob,
        getToken,
        clearSession,
        resolvePage,
        beginPageScope,
        cancelPageRequests,
        getActiveScope,
        isAborted,
    };
})();
