/**
 * CensusPro — Global layout bootstrap for authenticated pages
 *
 * - Session guard and login redirect
 * - Injects sidebar/navbar partials
 * - Active menu + RBAC permission gates
 * - Shared UI: toast, confirm, spinner
 * - Motion: page-loaded, count-up, IntersectionObserver
 */

/* ─────────────────────── Shared utilities ─────────────────────── */

function toast(message, icon = 'success') {
    Swal.fire({
        toast: true,
        position: 'top-start',
        icon,
        title: message,
        showConfirmButton: false,
        timer: 3500,
        timerProgressBar: true,
        didOpen: (toastEl) => {
            toastEl.addEventListener('mouseenter', Swal.stopTimer);
            toastEl.addEventListener('mouseleave', Swal.resumeTimer);
        },
    });
}

function confirmDialog({ title, text = '', icon = 'warning', confirmText }) {
    return Swal.fire({
        title,
        text,
        icon,
        showCancelButton: true,
        confirmButtonText: confirmText || t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        confirmButtonColor: '#0d7a4e',
        cancelButtonColor: '#8395a7',
        reverseButtons: I18n.getDir() === 'rtl',
        customClass: { popup: I18n.getDir() === 'rtl' ? 'swal2-rtl-popup' : '' },
    }).then((result) => result.isConfirmed);
}

function showSpinner() {
    if (document.getElementById('globalSpinner')) return;
    const el = document.createElement('div');
    el.id = 'globalSpinner';
    el.className = 'spinner-overlay';
    el.innerHTML = `<div class="spinner-border" role="status"><span class="visually-hidden">${t('common.loading')}</span></div>`;
    document.body.appendChild(el);
}

function hideSpinner() {
    document.getElementById('globalSpinner')?.remove();
}

/** Apply validation errors (422) to form fields */
function applyValidationErrors(form, errors) {
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('.invalid-feedback.dynamic').forEach((el) => el.remove());

    Object.entries(errors || {}).forEach(([field, messages]) => {
        const input = form.querySelector(`[name="${field}"]`);
        if (!input) return;
        input.classList.add('is-invalid');
        const feedback = document.createElement('div');
        feedback.className = 'invalid-feedback dynamic';
        feedback.textContent = Array.isArray(messages) ? messages[0] : messages;
        input.parentElement.appendChild(feedback);
    });
}

function setupSessionTimeout() {
    const minutes = 120;
    let timer;
    const reset = () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
            const stay = await confirmDialog({
                title: t('common.sessionTimeout'),
                text: t('common.sessionTimeoutMsg'),
                confirmText: t('common.stayConnected'),
            });
            if (!stay) auth.logout();
            else reset();
        }, minutes * 60 * 1000);
    };
    ['click', 'keydown', 'scroll'].forEach((ev) =>
        document.addEventListener(ev, reset, { passive: true })
    );
    reset();
}

/* ─────────────────────── Layout loading ─────────────────────── */

async function loadPartial(containerId, file) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const cacheKey = `cp_layout_v6_${file}`;
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) container.innerHTML = cached;

    try {
        const response = await fetch(`../partials/${file}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await response.text();
        sessionStorage.setItem(cacheKey, html);
        container.innerHTML = html;
    } catch (err) {
        console.error('loadPartial failed:', file, err);
        if (!cached) {
            container.innerHTML = `<div class="p-3 text-danger small">${t('common.loading')}</div>`;
        }
    }
}

function applyPermissionGates(root = document) {
    root.querySelectorAll('[data-permission]').forEach((el) => {
        const required = el.dataset.permission.split('|');
        const allowed = required.some((perm) => auth.hasPermission(perm.trim()));
        if (!allowed) el.remove();
    });

    root.querySelectorAll('[data-role]').forEach((el) => {
        const required = el.dataset.role.split('|');
        const allowed = required.some((role) => auth.hasRole(role.trim()));
        if (!allowed) el.remove();
    });
}

function setupSpaNavigation() {
    if (document.body.dataset.spaBound === '1') return;
    document.body.dataset.spaBound = '1';

    document.addEventListener('click', async (e) => {
        const link = e.target.closest('a[href]');
        if (!link || link.target === '_blank') return;

        const href = link.getAttribute('href');
        if (!href || href.startsWith('#') || /^https?:/i.test(href) || /^(mailto|tel):/i.test(href)) return;
        if (!/\.html(\?.*)?$/i.test(href)) return;
        if (/login\.html|public-statistics\.html|complaint-inquiry\.html/i.test(href)) return;

        e.preventDefault();

        const currentPath = `${location.pathname.split('/').pop() || ''}${location.search || ''}`;
        const normalizedHref = href.replace(/^\.\//, '');
        if (normalizedHref === currentPath && document.body.dataset.page) {
            const content = document.getElementById('pageContent');
            content?.classList.add('content-loading');
            try {
                await PageRegistry.refresh();
            } finally {
                content?.classList.remove('content-loading');
            }
            highlightActiveMenu();
            return;
        }

        await spaNavigate(href);
    });
}

const CORE_STYLE_RE = /bootstrap|fonts\.googleapis|bootstrap-icons|datatables|style\.css|tokens\.css|theme\.css|tables\.css|animations\.css|responsive\.css|auth\.css/i;
const CORE_SCRIPT_RE = /jquery|bootstrap|datatables|sweetalert|config\.js|api\.js|auth\.js|i18n\.js|app\.js|module-common|global-search|preferences\.js/i;

function normalizeAssetHref(href) {
    if (!href) return '';
    return href.replace(/^\.\//, '');
}

function isStyleLoaded(href) {
    const normalized = normalizeAssetHref(href);
    const file = normalized.split('/').pop();
    return [...document.querySelectorAll('link[rel="stylesheet"]')].some((link) => {
        const lh = link.getAttribute('href') || '';
        const linkNorm = normalizeAssetHref(lh);
        return linkNorm === normalized || linkNorm.endsWith(file) || lh.endsWith(file);
    });
}

function loadStylesheetOnce(href) {
    const normalized = normalizeAssetHref(href);
    if (isStyleLoaded(href)) return Promise.resolve();

    return new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.dataset.spaHref = normalized;
        link.onload = () => resolve();
        link.onerror = () => reject(new Error(`Failed to load stylesheet ${href}`));
        document.head.appendChild(link);
    });
}

async function loadPageStylesFromDoc(doc) {
    const links = [...doc.querySelectorAll('head link[rel="stylesheet"]')]
        .map((l) => l.getAttribute('href'))
        .filter((href) => href && !CORE_STYLE_RE.test(href));

    for (const href of links) {
        await loadStylesheetOnce(href);
    }
}

function scriptBaseName(src) {
    return normalizeAssetHref(src).split('/').pop().split('?')[0];
}

function isScriptLoaded(src) {
    const baseName = scriptBaseName(src);
    return [...document.querySelectorAll('script[src]')].some((s) => {
        return scriptBaseName(s.getAttribute('src') || '') === baseName;
    });
}

function loadScriptOnce(src) {
    const normalized = normalizeAssetHref(src);

    if (isScriptLoaded(src) || document.querySelector(`script[data-spa-src="${normalized}"]`)) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.dataset.spaSrc = normalized;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.body.appendChild(script);
    });
}

function pageDocScripts(doc) {
    return [...doc.querySelectorAll('script[src]')]
        .map((s) => s.getAttribute('src'))
        .filter(Boolean);
}

async function ensurePageDeps(doc) {
    const srcs = pageDocScripts(doc);
    const wants = (re) => srcs.some((s) => re.test(s));

    if (wants(/jquery/i) && typeof window.jQuery === 'undefined') {
        const src = srcs.find((s) => /jquery/i.test(s)) || 'https://code.jquery.com/jquery-3.7.1.min.js';
        await loadScriptOnce(src);
    }

    if (wants(/bootstrap.*bundle/i) && typeof window.bootstrap === 'undefined') {
        const src = srcs.find((s) => /bootstrap.*bundle/i.test(s))
            || 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js';
        await loadScriptOnce(src);
    }

    if (wants(/datatables/i) && typeof window.jQuery?.fn?.DataTable === 'undefined') {
        const dtScripts = srcs.filter((s) => /datatables.*\.js/i.test(s));
        if (dtScripts.length) {
            for (const src of dtScripts) await loadScriptOnce(src);
        } else {
            await loadScriptOnce('https://cdn.datatables.net/1.13.8/js/jquery.dataTables.min.js');
            await loadScriptOnce('https://cdn.datatables.net/1.13.8/js/dataTables.bootstrap5.min.js');
        }
    }

    if (wants(/chart\.js/i) && typeof window.Chart === 'undefined') {
        const src = srcs.find((s) => /chart\.js/i.test(s))
            || 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js';
        await loadScriptOnce(src);
    }
}

function disposePageModals() {
    if (typeof bootstrap === 'undefined') return;

    document.querySelectorAll('body > .modal, #pageModalsHost .modal').forEach((el) => {
        try {
            bootstrap.Modal.getInstance(el)?.dispose();
        } catch (_e) { /* ignore */ }
        el.remove();
    });

    const host = document.getElementById('pageModalsHost');
    if (host) host.innerHTML = '';
}

function mountPageModals(doc) {
    disposePageModals();

    const pageRoot = doc.getElementById('pageContent');
    const externalModals = [...doc.body.querySelectorAll('.modal')]
        .filter((modal) => !pageRoot?.contains(modal));

    if (!externalModals.length) return;

    let host = document.getElementById('pageModalsHost');
    if (!host) {
        host = document.createElement('div');
        host.id = 'pageModalsHost';
        document.body.appendChild(host);
    }

    externalModals.forEach((modal) => {
        host.insertAdjacentHTML('beforeend', modal.outerHTML);
    });
}

async function loadPageScriptsFromDoc(doc) {
    const scripts = [...doc.querySelectorAll('script[src]')]
        .map((s) => s.getAttribute('src'))
        .filter((src) => src && !CORE_SCRIPT_RE.test(src));

    for (const src of scripts) {
        await loadScriptOnce(src);
    }

    const inlines = [...doc.querySelectorAll('script:not([src])')]
        .map((s) => s.textContent.trim())
        .filter((code) => code && !code.includes('initPage('));

    for (const code of inlines) {
        try {
            // eslint-disable-next-line no-new-func
            new Function(code)();
        } catch (err) {
            console.warn('Inline script execution failed:', err);
        }
    }
}

async function spaNavigate(href) {
    if (window.__spaLoading) return;
    window.__spaLoading = true;

    const content = document.getElementById('pageContent');
    if (!content) {
        window.location.href = href;
        return;
    }

    content.classList.add('content-loading');

    try {
        const res = await fetch(href, { headers: { Accept: 'text/html', 'X-Requested-With': 'SPA' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const newMain = doc.getElementById('pageContent') || doc.querySelector('main.content');
        if (!newMain) throw new Error('pageContent missing');

        const newPage = doc.body.dataset.page || '';
        window.__spaTargetPage = newPage;
        try {
            await loadPageStylesFromDoc(doc);
            await loadPageScriptsFromDoc(doc);
        } finally {
            window.__spaTargetPage = null;
        }

        const newTitleKey = doc.body.dataset.pageTitleKey || '';

        content.innerHTML = newMain.innerHTML;
        document.body.dataset.page = newPage;
        document.body.dataset.pageTitleKey = newTitleKey;
        document.body.classList.remove('page-loaded');

        mountPageModals(doc);
        await ensurePageDeps(doc);

        applyPermissionGates(content);
        applyPermissionGates();
        highlightActiveMenu();
        if (typeof I18n !== 'undefined') {
            I18n.applyTranslations(content);
            const modalsHost = document.getElementById('pageModalsHost');
            if (modalsHost) I18n.applyTranslations(modalsHost);
            I18n.setupPreferenceControls();
        }
        fillUserInfo();

        history.pushState({ spa: true, page: newPage, href }, '', href);

        if (window.PageRegistry) {
            await PageRegistry.run(newPage);
        }

        const title = newTitleKey && typeof t === 'function' ? t(newTitleKey) : '';
        if (title) {
            document.body.dataset.pageTitle = title;
            document.title = `${title} — CensusPro`;
        }

        document.body.classList.remove('sidebar-open');

        requestAnimationFrame(() => {
            document.body.classList.add('page-loaded');
            initIntersectionAnimations();
        });

        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
        console.warn('SPA navigate failed, full reload:', err);
        window.location.href = href;
    } finally {
        content.classList.remove('content-loading');
        window.__spaLoading = false;
    }
}

function setupHistoryNavigation() {
    if (window.__historyNavBound) return;
    window.__historyNavBound = true;

    window.addEventListener('popstate', () => {
        const page = `${location.pathname.split('/').pop() || ''}${location.search || ''}`;
        if (page && /\.html(\?.*)?$/i.test(page) && !/login\.html|public-statistics\.html|complaint-inquiry\.html/i.test(page)) {
            spaNavigate(page);
        }
    });
}

function highlightActiveMenu() {
    const page = document.body.dataset.page;
    if (!page) return;
    document.querySelectorAll('.sidebar-menu a.active').forEach((a) => a.classList.remove('active'));
    document.querySelectorAll(`.sidebar-menu a[data-page="${page}"]`).forEach((a) =>
        a.classList.add('active')
    );
}

function fillUserInfo() {
    const user = auth.getUser();
    if (!user) return;

    document.querySelectorAll('[data-user-name]').forEach((el) => {
        el.textContent = user.name || user.email || t('common.none');
    });
    document.querySelectorAll('[data-user-role]').forEach((el) => {
        const role = auth.getPrimaryRole();
        el.textContent = role ? auth.getRoleLabel(role) : ((user.roles && user.roles[0]) || '');
    });
    document.querySelectorAll('[data-user-avatar]').forEach((el) => {
        const fallbackAvatar = CP_IMAGES.defaultAvatar;
        const avatarSrc = user.avatar_url || fallbackAvatar;
        el.innerHTML = `<img src="${avatarSrc}" alt="${user.name || t('common.none')}" onerror="this.onerror=null;this.src='${fallbackAvatar}';">`;
    });

    // Update page title in topbar
    const pageTitleEl = document.querySelector('.page-title-display');
    if (pageTitleEl) {
        const pageKey = document.body.dataset.pageTitleKey;
        const translated = pageKey && typeof t === 'function' ? t(pageKey) : '';
        const docTitle = document.title.split('—')[0].trim();
        pageTitleEl.textContent = translated || document.body.dataset.pageTitle || docTitle || '';
    }
}

function syncSidebarLogo(collapsed) {
    const img = document.querySelector('.sidebar-brand .brand-logo-circle img[data-logo-collapsed]');
    if (!img) return;
    const defaultSrc = img.dataset.logoDefault || img.getAttribute('src');
    const collapsedSrc = img.dataset.logoCollapsed || defaultSrc;
    img.src = collapsed ? collapsedSrc : defaultSrc;
}

function setupSidebarToggle() {
    if (document.body.dataset.sidebarToggleBound === '1') return;
    document.body.dataset.sidebarToggleBound = '1';

    document.getElementById('sidebarToggle')?.addEventListener('click', () => {
        document.body.classList.toggle('sidebar-open');
    });

    document.querySelector('.sidebar-backdrop')?.addEventListener('click', () => {
        document.body.classList.remove('sidebar-open');
    });
}

function restoreSidebarState() {
    document.body.classList.remove('sidebar-collapsed');
    localStorage.removeItem('sidebarCollapsed');
    syncSidebarLogo(false);
}

function setupImpersonationBar() {
    document.querySelector('.impersonation-bar')?.remove();
    if (!auth.isImpersonating()) return;

    const user = auth.getUser();
    const bar = document.createElement('div');
    bar.className = 'impersonation-bar bg-success-subtle border border-success-subtle text-success-emphasis';
    bar.dataset.impersonation = 'active';
    bar.dataset.variant = 'success';
    bar.innerHTML = `<i class="bi bi-person-badge ms-2"></i>
        ${t('common.impersonating')} <strong>${user?.name || ''}</strong>
        <button class="btn btn-sm btn-outline-success ms-2 impersonation-leave-btn" id="leaveImpersonationBtn">${t('common.leaveImpersonation')}</button>`;
    document.querySelector('.main-wrapper')?.prepend(bar);

    document.getElementById('leaveImpersonationBtn')?.addEventListener('click', () => {
        auth.leaveImpersonation();
    });
}

/* ─────────────────────── Motion system ─────────────────────── */

/**
 * count-up animation — pure JS, no library
 * @param {HTMLElement} el - element with target number as textContent
 * @param {number} target - final numeric value
 * @param {number} duration - ms
 */
function animateCountUp(el, target, duration = 1400) {
    if (!el || isNaN(target)) return;
    const start = 0;
    const startTime = performance.now();
    const isFloat = !Number.isInteger(target);

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // easeOutQuart
        const eased = 1 - Math.pow(1 - progress, 4);
        const current = Math.round(start + (target - start) * eased);
        el.textContent = isFloat
            ? (start + (target - start) * eased).toFixed(1)
            : I18n.formatNumber(current);
        if (progress < 1) requestAnimationFrame(update);
        else el.textContent = isFloat ? target.toFixed(1) : I18n.formatNumber(target);
    }
    requestAnimationFrame(update);
}

/** Apply count-up to all [data-kpi] elements */
function initKpiCountUp() {
    document.querySelectorAll('[data-kpi]').forEach((el) => {
        const raw = el.dataset.countupTarget;
        if (!raw) return;
        const val = parseFloat(raw);
        if (!isNaN(val)) animateCountUp(el, val);
    });
}

/** IntersectionObserver — adds animate-in when element enters viewport */
function initIntersectionAnimations() {
    if (!('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('animate-in');
                    observer.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.12 }
    );

    document.querySelectorAll('.chart-card, .kpi-card, .card').forEach((el) => {
        observer.observe(el);
    });
}

/** Fade-in DataTable rows on draw */
function initDataTableRowAnimations() {
    document.addEventListener('draw.dt', (e) => {
        const table = e.target.closest('table');
        if (!table) return;
        table.querySelectorAll('tbody tr').forEach((row, i) => {
            row.style.animationDelay = `${i * 0.03}s`;
            row.classList.add('row-animate');
        });
    });
}

/** Smooth scroll to top on page navigation */
function initSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
        anchor.addEventListener('click', (e) => {
            const target = document.querySelector(anchor.getAttribute('href'));
            if (target) {
                e.preventDefault();
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    });
}

/* ─────────────────────── Entry point ─────────────────────── */

function resetAppSession() {
    window.__layoutCoreReady = false;
    window.__spaLoading = false;
    window.__historyNavBound = false;
    document.body.dataset.spaBound = '0';
    document.body.dataset.sidebarToggleBound = '0';
    if (typeof resetLayoutBootstrap === 'function') resetLayoutBootstrap();
    if (typeof disposePageModals === 'function') disposePageModals();
    if (window.PageRegistry) {
        PageRegistry.currentPage = null;
    }
}

window.resetAppSession = resetAppSession;
window.disposePageModals = disposePageModals;

window.addEventListener('pageshow', (event) => {
    if (event.persisted && auth.isAuthenticated()) {
        window.location.reload();
    }
});

/**
 * Entry point for every authenticated page.
 * Called after DOM ready; resolves when layout and page init are ready.
 */
async function ensureGlobalSearch() {
    const scriptPath = window.location.pathname.includes('/pages/')
        ? '../assets/js/global-search.js'
        : 'assets/js/global-search.js';
    if (typeof initGlobalSearch !== 'function') {
        await new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-global-search]');
            if (existing) {
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', reject, { once: true });
                return;
            }
            const script = document.createElement('script');
            script.src = scriptPath;
            script.dataset.globalSearch = '1';
            script.onload = resolve;
            script.onerror = reject;
            document.body.appendChild(script);
        });
    }
    initGlobalSearch();
}

async function initLayout() {
    if (typeof I18n !== 'undefined') I18n.init();

    if (!auth.isAuthenticated()) {
        window.location.href = 'login.html';
        return Promise.reject(new Error('unauthenticated'));
    }

    await Promise.all([
        loadPartial('sidebar-container', 'sidebar.html'),
        loadPartial('navbar-container', 'navbar.html'),
    ]);

    applyPermissionGates();
    highlightActiveMenu();
    syncSidebarLogo(false);
    I18n.applyTranslations();
    fillUserInfo();
    I18n.setupPreferenceControls();

    if (!window.__layoutCoreReady) {
        window.__layoutCoreReady = true;
        setupSidebarToggle();
        restoreSidebarState();
        setupSpaNavigation();
        setupHistoryNavigation();
        setupImpersonationBar();
        setupSessionTimeout();
        initSmoothScroll();
        initDataTableRowAnimations();

        if (typeof initGlobalSearch === 'function') {
            initGlobalSearch();
        } else {
            try {
                await ensureGlobalSearch();
            } catch (e) {
                console.warn('Global search script failed to load', e);
            }
        }
        document.getElementById('globalSearchBtn')?.addEventListener('click', (e) => {
            e.preventDefault();
            if (typeof openGlobalSearch === 'function') openGlobalSearch();
        });

        document.getElementById('logoutBtn')?.addEventListener('click', async (e) => {
            e.preventDefault();
            const confirmed = await confirmDialog({
                title: t('common.logout'),
                text: t('common.logoutConfirm'),
                confirmText: t('common.logout'),
            });
            if (confirmed) {
                const logoutTask = auth.logout();
                if (logoutTask && typeof logoutTask.finally === 'function') {
                    logoutTask.finally(() => {
                        if (typeof resetAppSession === 'function') resetAppSession();
                    });
                } else if (typeof resetAppSession === 'function') {
                    resetAppSession();
                }
            }
        });
    }

    setupImpersonationBar();

    requestAnimationFrame(() => {
        document.body.classList.add('page-loaded');
    });

    setTimeout(initIntersectionAnimations, 200);

    const activePage = document.body.dataset.page;
    if (window.PageRegistry && activePage) {
        await PageRegistry.run(activePage);
    }
}
