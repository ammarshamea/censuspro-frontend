/**
 * CensusPro — DataTables helpers, shared utilities, and SPA page registry
 */

function getDataTablesLang() {
    if (typeof I18n !== 'undefined') return I18n.getDataTablesLang();
    return {
        processing: 'Loading...',
        search: 'Search:',
        lengthMenu: 'Show _MENU_ entries',
        info: 'Showing _START_ to _END_ of _TOTAL_ entries',
        infoEmpty: 'No entries',
        infoFiltered: '(filtered from _MAX_ total)',
        zeroRecords: 'No matching records',
        emptyTable: 'No data available',
        paginate: { first: 'First', previous: 'Prev', next: 'Next', last: 'Last' },
    };
}

function getDTArabic() {
    return getDataTablesLang();
}

/** Age 0 is not used — show placeholder instead. */
function formatAge(age) {
    if (age == null || age === '' || Number(age) === 0) {
        return typeof t === 'function' ? t('common.none') : '—';
    }
    return age;
}

/** Latest birth date that yields minimum age of 1 year (YYYY-MM-DD). */
function maxBirthDateMinAgeOne() {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    return d.toISOString().slice(0, 10);
}

/** Read a query param from the current URL or a pending SPA navigation href. */
function getPageQueryParam(name, href) {
    const source = href || window.__spaPendingHref || window.location.href;
    try {
        return new URL(source, window.location.href).searchParams.get(name);
    } catch (_e) {
        return new URLSearchParams(window.location.search).get(name);
    }
}

/** Return the DataTables row object for a button inside the table body. */
function getTableRowData(table, button) {
    const $table = typeof table === 'string' ? $(table) : table;
    if (!$table?.length || !button) return null;
    const api = $table.DataTable();
    if (!api) return null;
    return api.row($(button).closest('tr')).data() || null;
}

/** Return a row primary key from a table action button. */
function getTableRowId(table, button) {
    const row = getTableRowData(table, button);
    const id = row?.id;
    if (id === undefined || id === null || id === '') return null;
    return id;
}

/** Toast and abort when a table action has no row id. */
function requireTableRowId(table, button) {
    const id = getTableRowId(table, button);
    if (id == null) {
        toast(typeof t === 'function' ? t('common.missingId') : 'Missing ID', 'error');
        return null;
    }
    return id;
}

/**
 * Merges page filters and DataTables length/search into one toolbar row.
 */
function withTableToolbar(selector, options = {}) {
    const tableId = String(selector).replace(/^#/, '');
    const userInitComplete = options.initComplete;

    options.dom = options.dom ?? 'lfrtip';

    options.initComplete = function onTableInit(settings, json) {
        const wrapper = $(settings.nTableWrapper);
        let toolbar = document.querySelector(`[data-table-toolbar="${tableId}"]`);

        if (!toolbar) {
            const tableEl = document.getElementById(tableId);
            const card = tableEl?.closest('.card');
            if (card) {
                toolbar = document.createElement('div');
                toolbar.className = 'table-toolbar table-toolbar-dt-only';
                toolbar.dataset.tableToolbar = tableId;
                const body = card.querySelector('.card-body') || tableEl.parentElement;
                card.insertBefore(toolbar, body);
            }
        }

        if (toolbar) {
            const lengthEl = wrapper.find('.dataTables_length').get(0);
            const filterEl = wrapper.find('.dataTables_filter').get(0);
            let dtSlot = toolbar.querySelector('.table-toolbar-dt');

            if (!dtSlot) {
                dtSlot = document.createElement('div');
                dtSlot.className = 'table-toolbar-dt';
                toolbar.appendChild(dtSlot);
            }

            if (lengthEl) {
                lengthEl.classList.add('toolbar-length');
                dtSlot.appendChild(lengthEl);
            }
            if (filterEl) {
                filterEl.classList.add('toolbar-search');
                dtSlot.appendChild(filterEl);
            }

            wrapper.children('.row').each(function cleanupRow() {
                if (!this.querySelector('.dataTable')
                    && !this.querySelector('.dataTables_length')
                    && !this.querySelector('.dataTables_filter')) {
                    $(this).remove();
                }
            });
        }

        if (typeof userInitComplete === 'function') {
            userInitComplete.call(this, settings, json);
        }
    };

    return options;
}

window.withTableToolbar = withTableToolbar;

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text ?? '';
    return div.innerHTML;
}

function formatDate(iso) {
    return typeof I18n !== 'undefined' ? I18n.formatDate(iso) : (iso ? new Date(iso).toLocaleDateString() : '—');
}

function formatDateTime(iso) {
    return typeof I18n !== 'undefined' ? I18n.formatDateTime(iso) : (iso ? new Date(iso).toLocaleString() : '—');
}

function resolvePlaceholder(placeholder) {
    if (placeholder === null || placeholder === undefined) return '';
    if (typeof placeholder === 'string' && placeholder.includes('.') && typeof t === 'function') {
        const translated = t(placeholder);
        if (translated && translated !== placeholder) return translated;
    }
    return String(placeholder);
}

function fillSelect(id, items, placeholder, valueKey = 'id', labelKey = 'name_ar') {
    const el = document.getElementById(id);
    if (!el) return;
    const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
    const altLabelKey = locale === 'en' ? 'name_en' : 'name_ar';
    const ph = resolvePlaceholder(placeholder);
    el.innerHTML = ph !== '' ? `<option value="">${escapeHtml(ph)}</option>` : '';
    (items || []).forEach((item) => {
        const val = typeof item === 'object' ? (item[valueKey] ?? item.value) : item;
        const label = typeof item === 'object'
            ? (locale === 'en'
                ? (item.name_en ?? item[labelKey] ?? item.name_ar ?? item.name ?? item.label)
                : (item[labelKey] ?? item.name_ar ?? item.name_en ?? item.name ?? item.label))
            : item;
        el.insertAdjacentHTML('beforeend', `<option value="${val}">${escapeHtml(label)}</option>`);
    });
}

const searchableSelectRegistry = new WeakMap();

function destroySearchableSelect(wrap) {
    if (!wrap) return;
    const state = searchableSelectRegistry.get(wrap);
    if (!state) return;
    state.abort?.abort();
    document.removeEventListener('click', state.onDocClick, true);
    searchableSelectRegistry.delete(wrap);
    wrap.innerHTML = '';
}

function initSearchableSelect(wrap, {
    name,
    placeholder = '',
    searchPlaceholder = '',
    minChars = 2,
    fetchItems,
    value = '',
    label = '',
    required = false,
    onChange = null,
} = {}) {
    if (!wrap || typeof fetchItems !== 'function') return null;

    destroySearchableSelect(wrap);

    const ph = resolvePlaceholder(placeholder);
    const searchPh = resolvePlaceholder(searchPlaceholder) || ph;
    const hiddenName = name || wrap.dataset.field || 'id';

    wrap.classList.add('searchable-select');
    wrap.innerHTML = `
        <input type="hidden" name="${escapeHtml(hiddenName)}" value="${escapeHtml(value ?? '')}">
        <input type="text" class="form-control searchable-select-input" autocomplete="off"
            placeholder="${escapeHtml(searchPh)}" value="${escapeHtml(label ?? '')}" ${required ? 'required' : ''}>
        <div class="searchable-select-menu d-none" role="listbox"></div>`;

    const hidden = wrap.querySelector('input[type="hidden"]');
    const input = wrap.querySelector('.searchable-select-input');
    const menu = wrap.querySelector('.searchable-select-menu');
    let debounceTimer = null;
    let activeIndex = -1;
    let lastItems = [];

    function setValue(id, text) {
        hidden.value = id ?? '';
        input.value = text ?? '';
        wrap.classList.toggle('is-selected', !!id);
        if (typeof onChange === 'function') onChange(id || null, text || '');
    }

    function closeMenu() {
        menu.classList.add('d-none');
        activeIndex = -1;
    }

    function openMenu() {
        menu.classList.remove('d-none');
    }

    function renderItems(items) {
        lastItems = items || [];
        if (!lastItems.length) {
            menu.innerHTML = `<div class="searchable-select-empty">${escapeHtml(typeof t === 'function' ? t('common.noResults') : 'No results')}</div>`;
            openMenu();
            return;
        }
        menu.innerHTML = lastItems.map((item, idx) => `
            <button type="button" class="searchable-select-item${idx === activeIndex ? ' active' : ''}"
                data-index="${idx}" data-id="${escapeHtml(String(item.id))}">
                ${escapeHtml(item.label)}
            </button>`).join('');
        openMenu();
    }

    async function runSearch(term) {
        const state = searchableSelectRegistry.get(wrap);
        state?.abort?.abort();
        const controller = new AbortController();
        if (state) state.abort = controller;

        try {
            const items = await fetchItems(term, controller.signal);
            if (controller.signal.aborted) return;
            renderItems(items);
        } catch (err) {
            if (typeof api !== 'undefined' && api.isAborted(err)) return;
            menu.innerHTML = `<div class="searchable-select-empty text-danger">${escapeHtml(err.message || 'Error')}</div>`;
            openMenu();
        }
    }

    function onDocClick(e) {
        if (!wrap.contains(e.target)) closeMenu();
    }

    input.addEventListener('input', () => {
        const term = input.value.trim();
        if (!term) {
            setValue('', '');
            closeMenu();
            return;
        }
        if (hidden.value && term !== input.dataset.selectedLabel) {
            hidden.value = '';
            wrap.classList.remove('is-selected');
        }
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            if (term.length < minChars) {
                menu.innerHTML = `<div class="searchable-select-empty">${escapeHtml(typeof t === 'function' ? t('common.searchMinChars') : 'Type at least 2 characters')}</div>`;
                openMenu();
                return;
            }
            void runSearch(term);
        }, 280);
    });

    input.addEventListener('focus', () => {
        const term = input.value.trim();
        if (term.length >= minChars) void runSearch(term);
    });

    input.addEventListener('keydown', (e) => {
        if (menu.classList.contains('d-none') || !lastItems.length) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeIndex = Math.min(activeIndex + 1, lastItems.length - 1);
            renderItems(lastItems);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeIndex = Math.max(activeIndex - 1, 0);
            renderItems(lastItems);
        } else if (e.key === 'Enter' && activeIndex >= 0) {
            e.preventDefault();
            const item = lastItems[activeIndex];
            setValue(item.id, item.label);
            input.dataset.selectedLabel = item.label;
            closeMenu();
        } else if (e.key === 'Escape') {
            closeMenu();
        }
    });

    menu.addEventListener('click', (e) => {
        const btn = e.target.closest('.searchable-select-item');
        if (!btn) return;
        const item = lastItems[Number(btn.dataset.index)];
        if (!item) return;
        setValue(item.id, item.label);
        input.dataset.selectedLabel = item.label;
        closeMenu();
    });

    document.addEventListener('click', onDocClick, true);

    const state = { abort: null, onDocClick };
    searchableSelectRegistry.set(wrap, state);

    if (value && label) {
        input.dataset.selectedLabel = label;
        wrap.classList.add('is-selected');
    }

    return {
        setValue,
        getValue: () => hidden.value,
        clear: () => {
            setValue('', '');
            delete input.dataset.selectedLabel;
            closeMenu();
        },
        destroy: () => destroySearchableSelect(wrap),
    };
}

window.initSearchableSelect = initSearchableSelect;
window.destroySearchableSelect = destroySearchableSelect;

function handleApiError(err, onError) {
    if (typeof api !== 'undefined' && api.isAborted(err)) return true;
    if (typeof onError === 'function') onError(err);
    return false;
}

window.handleApiError = handleApiError;

/** DataTables server-side AJAX helper — always invokes callback except on intentional abort. */
function handleDtAjax(data, callback, promise) {
    Promise.resolve(promise)
        .then((res) => callback(res))
        .catch((e) => {
            if (typeof api !== 'undefined' && api.isAborted(e)) return;
            const msg = e?.message || (typeof t === 'function' ? t('common.error') : 'Error');
            if (typeof toast === 'function') toast(msg, 'error');
            callback({ draw: data.draw, recordsTotal: 0, recordsFiltered: 0, data: [] });
        });
}

window.handleDtAjax = handleDtAjax;

/** Reload a DataTable instance (or selector) without resetting pagination by default. */
function reloadDataTable(table, resetPaging = false) {
    if (!table || typeof $ === 'undefined' || !$.fn.DataTable) return Promise.resolve();

    let dt;
    if (typeof table === 'string') {
        const sel = table.startsWith('#') ? table : `#${table}`;
        if (!$.fn.DataTable.isDataTable(sel)) return Promise.resolve();
        dt = $(sel).DataTable();
    } else {
        dt = table;
    }

    if (!dt?.ajax) return Promise.resolve();

    return new Promise((resolve) => {
        try {
            dt.ajax.reload(resolve, resetPaging);
        } catch (_e) {
            resolve();
        }
    });
}

window.reloadDataTable = reloadDataTable;

function reloadAllDataTables() {
    const root = document.getElementById('pageContent') || document;
    const tasks = [];
    root.querySelectorAll('table').forEach((el) => {
        if ($.fn.DataTable.isDataTable(el)) {
            tasks.push(reloadDataTable($(el).DataTable(), false));
        }
    });
    return Promise.all(tasks);
}

window.reloadAllDataTables = reloadAllDataTables;

function denyAccess(containerId = 'pageContent') {
    const el = document.getElementById(containerId);
    if (!el) return;
    const title = typeof t === 'function' ? t('common.unauthorized') : 'Unauthorized';
    const msg = typeof t === 'function' ? t('common.unauthorizedMsg') : 'You do not have permission to access this page.';
    el.innerHTML = `<div class="card"><div class="card-body under-development"><i class="bi bi-shield-lock"></i><h3>${title}</h3><p>${msg}</p></div></div>`;
}

/** Safe Bootstrap modal — returns null when the element is not in the DOM. */
function getOrCreateModal(id) {
    const el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el || typeof bootstrap === 'undefined') return null;
    return bootstrap.Modal.getOrCreateInstance(el);
}

window.getOrCreateModal = getOrCreateModal;

function label(map, key) {
    if (typeof I18n !== 'undefined') return I18n.label(map, key);
    return key || '—';
}

function destroyPageState() {
    const root = document.getElementById('pageContent') || document;
    if (typeof $ !== 'undefined' && $.fn.DataTable) {
        root.querySelectorAll('table').forEach((table) => {
            if ($.fn.DataTable.isDataTable(table)) {
                try { $(table).DataTable().clear().destroy(); } catch (e) { /* ignore */ }
            }
        });
    }
    if (typeof CPCharts !== 'undefined' && CPCharts.destroyAll) {
        try {
            CPCharts.destroyAll();
        } catch (e) {
            console.warn('Chart cleanup failed:', e);
        }
    }
    root.querySelectorAll('.modal.show').forEach((modal) => {
        try {
            const inst = typeof bootstrap !== 'undefined' ? bootstrap.Modal.getInstance(modal) : null;
            if (inst) inst.hide();
        } catch (e) {
            console.warn('Modal cleanup failed:', e);
        }
    });
    root.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((el) => {
        try {
            const tip = typeof bootstrap !== 'undefined' ? bootstrap.Tooltip.getInstance(el) : null;
            tip?.dispose();
        } catch (e) {
            console.warn('Tooltip cleanup failed:', e);
        }
    });
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('padding-right');
}

const CITIZEN_FIELD_LABEL_KEYS = {
    national_id: 'form.nationalId',
    full_name: 'form.fullName',
    father_name: 'form.fatherName',
    mother_name: 'form.motherName',
    gender: 'form.gender',
    birth_date: 'form.birthDate',
    nationality: 'form.nationality',
    province_id: 'form.province',
    region_id: 'form.region',
    district_id: 'form.district',
    neighborhood_id: 'form.neighborhood',
    street_id: 'form.street',
    marital_status: 'form.maritalStatus',
    phone: 'form.phone',
    email: 'form.email',
    education: 'form.education',
    job: 'form.job',
    profession: 'form.profession',
    housing_type: 'form.housingType',
    health_status: 'form.healthStatus',
    photo: 'citizenProfile.photoTitle',
};

function citizenFieldLabel(field) {
    const key = CITIZEN_FIELD_LABEL_KEYS[field];
    return key && typeof t === 'function' ? t(key) : field;
}

function renderCitizenMissingFields(fields) {
    const list = Array.isArray(fields) ? fields : [];
    if (!list.length) {
        return `<p class="text-success mb-0"><i class="bi bi-check-circle"></i> ${t('citizenProfile.allFieldsComplete')}</p>`;
    }
    return `<ul class="list-unstyled mb-0 d-flex flex-wrap gap-1">${list.map((f) =>
        `<li><span class="missing-field-badge">${escapeHtml(citizenFieldLabel(f))}</span></li>`
    ).join('')}</ul>`;
}

window.citizenFieldLabel = citizenFieldLabel;
window.renderCitizenMissingFields = renderCitizenMissingFields;

const PageRegistry = {
    pages: new Map(),
    reloaders: new Map(),
    currentPage: null,

    register(name, initFn, destroyFn) {
        if (name && typeof initFn === 'function') {
            this.pages.set(name, { init: initFn, destroy: destroyFn });
        }
    },

    registerReload(name, reloadFn) {
        if (name && typeof reloadFn === 'function') {
            this.reloaders.set(name, reloadFn);
        }
    },

    async reloadData(name) {
        const target = name || this.currentPage;
        if (!target) return;

        const fn = this.reloaders.get(target);
        if (fn) {
            try {
                await fn();
            } catch (e) {
                console.warn('Page reload failed:', target, e);
            }
            return;
        }

        if (typeof reloadAllDataTables === 'function') {
            await reloadAllDataTables();
        }
    },

    async run(name, options = {}) {
        if (!name) return;

        const force = options.force === true;
        const prevPage = this.currentPage;

        if (prevPage === name && !force) {
            await this.reloadData(name);
            return;
        }

        if (prevPage) {
            const prev = this.pages.get(prevPage);
            if (prev?.destroy) {
                try { await prev.destroy(); } catch (e) { console.warn('Page destroy failed:', prevPage, e); }
            }
            if (typeof api !== 'undefined' && api.cancelPageRequests) {
                api.cancelPageRequests(prevPage);
            }
            destroyPageState();
            if (typeof hideSpinner === 'function') hideSpinner();
        }

        if (typeof api !== 'undefined' && api.beginPageScope) {
            api.beginPageScope(name);
        }

        this.currentPage = name;
        const entry = this.pages.get(name);
        if (!entry?.init) {
            console.warn('PageRegistry: no init handler for', name);
            return;
        }

        try {
            await entry.init();
        } catch (e) {
            if (typeof api !== 'undefined' && api.isAborted(e)) return;
            console.error('PageRegistry init failed:', name, e);
        }
    },

    async refresh(options = {}) {
        if (this.currentPage) await this.run(this.currentPage, options);
    },
};

window.PageRegistry = PageRegistry;
window.reloadPageData = () => PageRegistry.reloadData();

let layoutBootstrapped = false;

function resetLayoutBootstrap() {
    layoutBootstrapped = false;
}

window.resetLayoutBootstrap = resetLayoutBootstrap;

function initPage(pageOrInit, initOrDestroy, destroyFn) {
    let pageName;
    let initFn;
    let destroy;

    if (typeof pageOrInit === 'string') {
        pageName = pageOrInit;
        initFn = initOrDestroy;
        destroy = destroyFn;
    } else {
        pageName = window.__spaTargetPage || document.body?.dataset?.page;
        initFn = pageOrInit;
        destroy = initOrDestroy;
    }

    if (!pageName || typeof initFn !== 'function') return;
    PageRegistry.register(pageName, initFn, destroy);

    if (window.__spaLoading) return;

    if (!layoutBootstrapped) {
        layoutBootstrapped = true;
        const boot = async () => {
            try {
                await initLayout();
            } catch (e) {
                if (e?.message !== 'unauthenticated') {
                    console.error('initLayout failed:', e);
                    const main = document.getElementById('pageContent') || document.querySelector('main.content');
                    if (main && !main.querySelector('.under-development')) {
                        const msg = typeof t === 'function' ? t('common.loadingError') : 'Failed to load page';
                        main.insertAdjacentHTML('afterbegin',
                            `<div class="alert alert-danger mb-3">${msg}</div>`);
                    }
                }
            }
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', boot);
        } else {
            boot();
        }
    }
}
