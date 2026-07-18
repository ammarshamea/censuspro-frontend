/**
 * CensusPro — Global search (header icon + Ctrl+K command palette)
 */
(() => {
    let overlay;
    let input;
    let results;
    let debounceTimer;
    let lastQuery = '';

    function tKey(key, fallback) {
        return typeof t === 'function' ? t(key, fallback) : fallback;
    }

    function resolveLink(item) {
        const type = (item.type || item.level || '').replace(/s$/, '');
        if (type === 'citizen' && item.id) {
            return `citizen-profile.html?id=${item.id}`;
        }
        const map = {
            family: 'families.html',
            region: 'regions.html',
            province: 'regions.html',
            district: 'regions.html',
            user: 'users.html',
        };
        return map[type] || item.page || 'search.html';
    }

    function renderPlaceholder() {
        results.innerHTML = `<div class="p-3 text-muted small">${tKey('globalSearch.minChars')}</div>`;
    }

    function openPalette() {
        if (!auth.hasPermission('citizens.view')) {
            toast(tKey('common.unauthorizedMsg'), 'error');
            return;
        }
        overlay.classList.remove('d-none');
        input.value = '';
        lastQuery = '';
        renderPlaceholder();
        input.focus();
    }

    function closePalette() {
        overlay.classList.add('d-none');
    }

    async function runSearch(q) {
        lastQuery = q;
        results.innerHTML = `<div class="p-3 text-center"><span class="spinner-border spinner-border-sm"></span></div>`;
        try {
            const data = await api.get('/search/global', { q, limit: 12 });
            if (input.value.trim() !== q) return;

            const groups = (data.groups || []).filter((g) => (g.items || []).length);
            if (!groups.length) {
                results.innerHTML = `<div class="p-3 text-muted small">${tKey('common.noResults')}</div>`;
                return;
            }

            results.innerHTML = groups.map((g) => {
                const items = g.items || [];
                return `<div class="search-result-group">
                    <div class="px-3 py-2 small fw-semibold text-muted bg-light border-bottom">
                        <i class="bi ${g.icon || 'bi-search'} ms-1"></i> ${escapeHtml(g.label || g.key)}
                    </div>
                    ${items.map((item) => {
                        const link = resolveLink({ ...item, type: g.key?.replace(/s$/, '') || item.type, page: g.page });
                        return `<a class="search-result-item" href="${link}" data-global-search-link>
                            <strong>${escapeHtml(item.title || item.name || item.full_name || tKey('common.none'))}</strong>
                            ${item.subtitle ? `<small class="text-muted d-block">${escapeHtml(item.subtitle)}</small>` : ''}
                        </a>`;
                    }).join('')}
                </div>`;
            }).join('');

            results.querySelectorAll('[data-global-search-link]').forEach((link) => {
                link.addEventListener('click', () => closePalette());
            });
        } catch (err) {
            if (api.isAborted?.(err)) return;
            results.innerHTML = `<div class="p-3 text-danger small">${escapeHtml(err.message || tKey('common.loadingError'))}</div>`;
        }
    }

    function bindEvents() {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closePalette();
        });

        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                openPalette();
            }
            if (e.key === 'Escape' && !overlay.classList.contains('d-none')) {
                closePalette();
            }
        });

        input.addEventListener('input', () => {
            clearTimeout(debounceTimer);
            const q = input.value.trim();
            if (q.length < 2) {
                renderPlaceholder();
                return;
            }
            debounceTimer = setTimeout(() => runSearch(q), 280);
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && lastQuery.length >= 2) {
                closePalette();
                window.location.href = `search.html?name=${encodeURIComponent(lastQuery)}`;
            }
        });
    }

    function buildPalette() {
        if (document.getElementById('globalSearchPalette')) {
            overlay = document.getElementById('globalSearchPalette');
            input = document.getElementById('globalSearchInput');
            results = document.getElementById('globalSearchResults');
            return;
        }

        overlay = document.createElement('div');
        overlay.id = 'globalSearchPalette';
        overlay.className = 'search-palette d-none';
        overlay.innerHTML = `
            <div class="search-palette-box" role="dialog" aria-modal="true" aria-label="${tKey('globalSearch.placeholder')}">
                <div class="input-group border-bottom">
                    <span class="input-group-text bg-transparent border-0"><i class="bi bi-search"></i></span>
                    <input type="search" class="form-control border-0 shadow-none" id="globalSearchInput"
                        placeholder="${tKey('globalSearch.placeholder')}" autocomplete="off">
                    <span class="input-group-text bg-transparent border-0 text-muted small">
                        <span class="search-palette-kbd">Esc</span>
                    </span>
                </div>
                <div class="search-palette-results" id="globalSearchResults"></div>
                <div class="search-palette-footer d-flex justify-content-between align-items-center">
                    <span class="text-muted">${tKey('globalSearch.hint')}</span>
                    <a href="search.html" class="text-navy fw-semibold">${tKey('globalSearch.advanced')}</a>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        input = document.getElementById('globalSearchInput');
        results = document.getElementById('globalSearchResults');
        renderPlaceholder();
        bindEvents();
    }

    function initGlobalSearch() {
        buildPalette();
        return { open: openPalette, close: closePalette };
    }

    window.initGlobalSearch = initGlobalSearch;
    window.openGlobalSearch = () => {
        if (!document.getElementById('globalSearchPalette')) initGlobalSearch();
        openPalette();
    };
    window.closeGlobalSearch = closePalette;
})();
