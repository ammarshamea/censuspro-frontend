/**
 * CensusPro — Instant sidebar/navbar from session cache (prevents flash on reload)
 */
function injectLayoutCache() {
    const pairs = [
        ['sidebar-container', 'sidebar.html'],
        ['navbar-container', 'navbar.html'],
    ];
    pairs.forEach(([id, file]) => {
        const el = document.getElementById(id);
        const cached = sessionStorage.getItem(`cp_layout_v6_${file}`);
        if (!el || !cached) return;
        const marker = id === 'sidebar-container' ? '#appSidebar' : '.topbar';
        if (!el.querySelector(marker)) {
            el.innerHTML = cached;
        }
    });
}

function injectNavbarCache() {
    const el = document.getElementById('navbar-container');
    const cached = sessionStorage.getItem('cp_layout_v6_navbar.html');
    if (!el || !cached) return;
    if (!el.querySelector('.topbar')) {
        el.innerHTML = cached;
    }
}

injectLayoutCache();
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        injectLayoutCache();
        injectNavbarCache();
    });
} else {
    injectNavbarCache();
}
