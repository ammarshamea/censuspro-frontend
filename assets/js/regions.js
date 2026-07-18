/**
 * CensusPro — Geographic regions (lazy tree + interactive map)
 */
(() => {
    let selectedNode = null;
    let geoMap = null;
    let markerLayer = null;
    const markersByProvinceId = new Map();
    let mapResizeTimer;

    initPage('regions', async () => {
        if (!auth.hasPermission('geo.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        await Promise.all([loadTree('province'), initGeoMap()]);
        bindEvents();
        PageRegistry.registerReload('regions', async () => {
            await Promise.all([loadTree('province'), loadMapMarkers()]);
        });
    }, () => {
        if (mapResizeTimer) clearTimeout(mapResizeTimer);
        if (geoMap) {
            geoMap.remove();
            geoMap = null;
        }
        markerLayer = null;
        markersByProvinceId.clear();
    });

    function bindEvents() {
        document.getElementById('refreshTreeBtn')?.addEventListener('click', async () => {
            await Promise.all([loadTree('province'), loadMapMarkers()]);
        });
        document.getElementById('geoForm')?.addEventListener('submit', saveNode);
        document.getElementById('addGeoBtn')?.addEventListener('click', () => {
            if (selectedNode) {
                const childLevel = document.querySelector(`[data-id="${selectedNode.id}"][data-level="${selectedNode.level}"]`)?.dataset.child;
                document.querySelector('#geoForm [name="level"]').value = childLevel || 'region';
                document.querySelector('#geoForm [name="parent_id"]').value = selectedNode.id;
            }
            getOrCreateModal('geoModal')?.show();
        });
    }

    async function loadTree(level, parentId = null, container = null) {
        const target = container || document.getElementById('geoTree');
        if (!container) {
            target.innerHTML = `<div class="tree-loading"><span class="spinner-border spinner-border-sm"></span> ${t('regions.loading')}</div>`;
        }

        const params = { level };
        if (parentId) params.parent_id = parentId;
        const res = await api.get('/regions/tree', params);

        const html = res.data.map((node) => renderNode(node, res.child_level)).join('');
        if (container) {
            container.innerHTML = html || `<div class="text-muted small p-2">${t('regions.noItems')}</div>`;
            bindNodeEvents(container);
        } else {
            target.innerHTML = html || `<div class="empty-state"><i class="bi bi-geo"></i><p>${t('regions.noDivisions')}</p></div>`;
            bindNodeEvents(target);
        }
    }

    function renderNode(node, childLevel) {
        const hasChildren = node.has_children && childLevel;
        return `<div class="tree-node" data-id="${node.id}" data-level="${node.level}" data-child="${childLevel || ''}">
            <div class="tree-node-header" data-action="${hasChildren ? 'toggle' : 'select'}">
                ${hasChildren ? '<i class="bi bi-chevron-left tree-chevron"></i>' : '<i class="bi bi-dot text-muted"></i>'}
                <strong>${escapeHtml(node[I18n.getLocale() === 'en' ? 'name_en' : 'name_ar'] || node.name_ar || node.name_en || '')}</strong>
                ${node.code ? `<span class="badge text-bg-light border">${node.code}</span>` : ''}
                <span class="tree-meta">${I18n.formatNumber(node.population || 0)} ${t('regions.populationUnit')} · ${I18n.formatNumber(node.children_count || 0)} ${t('regions.childrenUnit')}</span>
            </div>
            ${hasChildren ? '<div class="tree-children d-none"></div>' : ''}
        </div>`;
    }

    function bindNodeEvents(root) {
        root.querySelectorAll('.tree-node-header[data-action="toggle"]').forEach((header) => {
            header.addEventListener('click', async () => {
                const nodeEl = header.closest('.tree-node');
                const childrenEl = nodeEl.querySelector('.tree-children');
                const chevron = header.querySelector('.tree-chevron');
                if (childrenEl.classList.contains('d-none')) {
                    childrenEl.classList.remove('d-none');
                    chevron?.classList.replace('bi-chevron-left', 'bi-chevron-down');
                    if (!childrenEl.dataset.loaded) {
                        childrenEl.innerHTML = '<div class="tree-loading"><span class="spinner-border spinner-border-sm"></span></div>';
                        await loadTree(nodeEl.dataset.child, nodeEl.dataset.id, childrenEl);
                        childrenEl.dataset.loaded = '1';
                    }
                } else {
                    childrenEl.classList.add('d-none');
                    chevron?.classList.replace('bi-chevron-down', 'bi-chevron-left');
                }
                selectNode(nodeEl);
            });
        });

        root.querySelectorAll('.tree-node-header[data-action="select"]').forEach((header) => {
            header.addEventListener('click', () => selectNode(header.closest('.tree-node')));
        });
    }

    async function selectNode(nodeEl) {
        document.querySelectorAll('.tree-node-header').forEach((h) => h.classList.remove('tree-node-selected'));
        nodeEl.querySelector('.tree-node-header')?.classList.add('tree-node-selected');
        selectedNode = { id: nodeEl.dataset.id, level: nodeEl.dataset.level };
        highlightProvinceOnMap(getProvinceNodeEl(nodeEl));
        await loadStats(selectedNode.level, selectedNode.id);
    }

    function getProvinceNodeEl(nodeEl) {
        if (!nodeEl) return null;
        if (nodeEl.dataset.level === 'province') return nodeEl;
        const parent = nodeEl.parentElement?.closest('.tree-node');
        return parent ? getProvinceNodeEl(parent) : null;
    }

    async function loadStats(level, id) {
        const panel = document.getElementById('geoStatsPanel');
        panel.innerHTML = `<div class="tree-loading text-white">${t('regions.statsLoading')}</div>`;
        try {
            const res = await api.get('/regions/stats', { level, id });
            const stats = res.stats || {};
            const node = res.node || {};
            panel.innerHTML = `
                <h6 class="mb-3">${escapeHtml(node[I18n.getLocale() === 'en' ? 'name_en' : 'name_ar'] || node.name_ar || node.name_en || '')}</h6>
                <div class="row g-2 text-center">
                    <div class="col-4"><div class="stat-value">${I18n.formatNumber(stats.population || 0)}</div><small>${t('regions.populationLabel')}</small></div>
                    <div class="col-4"><div class="stat-value">${I18n.formatNumber(stats.families || 0)}</div><small>${t('regions.familiesLabel')}</small></div>
                    <div class="col-4"><div class="stat-value">${stats.density ?? t('common.none')}</div><small>${t('regions.densityLabel')}</small></div>
                </div>`;
        } catch (e) {
            panel.innerHTML = `<div class="text-warning small">${e.message}</div>`;
        }
    }

    async function initGeoMap() {
        const container = document.getElementById('geoMap');
        if (!container || typeof L === 'undefined') return;

        if (geoMap) {
            geoMap.remove();
            geoMap = null;
        }

        geoMap = L.map(container, {
            scrollWheelZoom: true,
            zoomControl: true,
        }).setView([34.8, 38.5], 6);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 12,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(geoMap);

        markerLayer = L.layerGroup().addTo(geoMap);
        await loadMapMarkers();

        mapResizeTimer = setTimeout(() => geoMap?.invalidateSize(), 120);
    }

    async function loadMapMarkers() {
        if (!geoMap || !markerLayer) return;

        markerLayer.clearLayers();
        markersByProvinceId.clear();

        try {
            const res = await api.get('/regions/map');
            const items = res.data || [];
            if (!items.length) return;

            const maxPop = Math.max(...items.map((item) => item.population || 0), 1);
            const bounds = [];

            items.forEach((item) => {
                const latLng = [item.lat, item.lng];
                bounds.push(latLng);

                const radius = Math.max(8, Math.min(20, 8 + Math.sqrt((item.population || 0) / maxPop) * 12));
                const intensity = Math.sqrt((item.population || 0) / maxPop);
                const fillColor = mixMapColor('#b8e6cf', '#0d7a4e', intensity);

                const marker = L.circleMarker(latLng, {
                    radius,
                    color: '#fff',
                    weight: 2,
                    fillColor,
                    fillOpacity: 0.88,
                });

                const name = item[I18n.getLocale() === 'en' ? 'name_en' : 'name_ar'] || item.name_ar || item.name_en || '';
                marker.bindPopup(`
                    <div class="geo-map-popup">
                        <div class="popup-title">${escapeHtml(name)}</div>
                        <div class="popup-meta">${t('regions.mapPopulation')}: ${I18n.formatNumber(item.population || 0)}</div>
                        <div class="popup-meta">${t('regions.mapDensity')}: ${item.density ?? t('common.none')}</div>
                    </div>
                `);

                marker.on('click', () => selectProvinceFromMap(item.id));
                marker.addTo(markerLayer);
                markersByProvinceId.set(String(item.id), marker);
            });

            if (bounds.length) {
                geoMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 7 });
            }
        } catch (e) {
            if (!api.isAborted(e)) {
                console.error('Geo map load failed:', e);
            }
        }
    }

    function highlightProvinceOnMap(provinceNodeEl) {
        markersByProvinceId.forEach((marker, id) => {
            marker.setStyle({
                weight: 2,
                color: '#fff',
            });
            if (provinceNodeEl && id === provinceNodeEl.dataset.id) {
                marker.setStyle({
                    weight: 3,
                    color: '#f59e0b',
                });
                marker.bringToFront();
                geoMap?.panTo(marker.getLatLng(), { animate: true, duration: 0.35 });
            }
        });
    }

    async function selectProvinceFromMap(provinceId) {
        let nodeEl = document.querySelector(`.tree-node[data-id="${provinceId}"][data-level="province"]`);
        if (!nodeEl) {
            await loadTree('province');
            nodeEl = document.querySelector(`.tree-node[data-id="${provinceId}"][data-level="province"]`);
        }
        if (nodeEl) {
            await selectNode(nodeEl);
            nodeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    function mixMapColor(from, to, ratio) {
        const f = from.match(/\w\w/g).map((h) => parseInt(h, 16));
        const t = to.match(/\w\w/g).map((h) => parseInt(h, 16));
        const mixed = f.map((v, i) => Math.round(v + (t[i] - v) * ratio));
        return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
    }

    async function saveNode(e) {
        e.preventDefault();
        if (!auth.hasPermission('geo.create')) return;
        const form = e.target;
        const body = Object.fromEntries(new FormData(form));
        try {
            await api.post('/regions', body);
            toast(t('common.added'));
            form.reset();
            bootstrap.Modal.getInstance(document.getElementById('geoModal'))?.hide();
            await Promise.all([loadTree('province'), loadMapMarkers()]);
        } catch (err) {
            if (err.errors) applyValidationErrors(form, err.errors);
            toast(err.message, 'error');
        }
    }
})();
