/**
 * CensusPro — Housing units
 */
(() => {
    let table;
    let modal;
    let formData = {};
    let housingMap = null;
    let markerLayer = null;
    let pickerMap = null;
    let pickerMarker = null;

    initPage('housing-units', async () => {
        if (!auth.hasPermission('housing.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        modal = getOrCreateModal('housingModal');
        formData = await api.get('/housing-units/form-data');
        fillSelect('filterProvince', formData.provinces, 'form.allProvinces');
        fillSelect('filterStatus', Object.entries(formData.record_statuses || formData.statuses || {}).map(([v, l]) => ({ id: v, name_ar: l })), 'form.allStatuses', 'id', 'name_ar');
        fillGeoSelects();
        initTable();
        bindEvents();
        await initMap();
        PageRegistry.registerReload('housing-units', async () => {
            await reloadDataTable(table, false);
            await initMap();
        });
    }, () => {
        if (housingMap) { housingMap.remove(); housingMap = null; }
        if (pickerMap) { pickerMap.remove(); pickerMap = null; }
    });

    function fillGeoSelects() {
        fillSelect('hu_province_id', formData.provinces, 'form.selectProvince');
        fillSelect('housing_status', Object.entries(formData.record_statuses || formData.statuses || {}).map(([v, l]) => ({ id: v, name_ar: l })), 'form.selectStatus', 'id', 'name_ar');
        fillSelect('hu_housing_type', formData.housing_types || [], 'form.selectHousingType', 'value', 'label');
        fillSelect('hu_occupancy_status', formData.occupancy_statuses || [], 'common.none', 'value', 'label');
        fillSelect('hu_structural_status', formData.structural_statuses || [], 'common.none', 'value', 'label');
    }

    function refreshHuGeo(prefix, provinceId, regionId, districtId, neighborhoodId) {
        const regions = formData.regions.filter((r) => String(r.province_id) === String(provinceId || ''));
        fillSelect(`${prefix}region_id`, regions, 'form.region');
        if (regionId) document.getElementById(`${prefix}region_id`).value = regionId;

        const districts = formData.districts.filter((d) => String(d.region_id) === String(regionId || ''));
        fillSelect(`${prefix}district_id`, districts, 'form.district');
        if (districtId) document.getElementById(`${prefix}district_id`).value = districtId;

        const neighborhoods = formData.neighborhoods.filter((n) => String(n.district_id) === String(districtId || ''));
        fillSelect(`${prefix}neighborhood_id`, neighborhoods, 'form.neighborhood');
        if (neighborhoodId) document.getElementById(`${prefix}neighborhood_id`).value = neighborhoodId;

        const streets = formData.streets.filter((s) => String(s.neighborhood_id) === String(neighborhoodId || ''));
        fillSelect(`${prefix}street_id`, streets, 'form.street');
    }

    async function initMap() {
        const container = document.getElementById('housingMap');
        if (!container || typeof L === 'undefined') return;
        if (housingMap) housingMap.remove();
        housingMap = L.map(container, { scrollWheelZoom: false }).setView([34.8021, 38.9968], 7);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(housingMap);
        markerLayer = L.layerGroup().addTo(housingMap);
        try {
            const { units } = await api.get('/housing-units/map');
            units.forEach((u) => {
                L.marker([u.lat, u.lng]).bindPopup(`<strong>${escapeHtml(u.code)}</strong>`).addTo(markerLayer);
            });
            if (units.length) housingMap.fitBounds(units.map((u) => [u.lat, u.lng]), { padding: [30, 30], maxZoom: 12 });
        } catch (e) { toast(e.message, 'error'); }
        setTimeout(() => housingMap?.invalidateSize(), 300);
    }

    function initPickerMap(lat = 34.8021, lng = 38.9968) {
        const el = document.getElementById('housingPickerMap');
        if (!el || typeof L === 'undefined') return;
        if (pickerMap) pickerMap.remove();
        pickerMap = L.map(el, { scrollWheelZoom: true }).setView([lat, lng], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OSM' }).addTo(pickerMap);
        pickerMarker = L.marker([lat, lng], { draggable: true }).addTo(pickerMap);
        pickerMarker.on('dragend', () => {
            const p = pickerMarker.getLatLng();
            document.getElementById('gps_lat').value = p.lat.toFixed(7);
            document.getElementById('gps_lng').value = p.lng.toFixed(7);
        });
        pickerMap.on('click', (e) => {
            pickerMarker.setLatLng(e.latlng);
            document.getElementById('gps_lat').value = e.latlng.lat.toFixed(7);
            document.getElementById('gps_lng').value = e.latlng.lng.toFixed(7);
        });
        setTimeout(() => pickerMap?.invalidateSize(), 250);
    }

    function syncPickerFromInputs() {
        const lat = parseFloat(document.getElementById('gps_lat')?.value);
        const lng = parseFloat(document.getElementById('gps_lng')?.value);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !pickerMap) return;
        const pos = [lat, lng];
        pickerMarker?.setLatLng(pos);
        pickerMap.setView(pos, pickerMap.getZoom());
    }

    function initTable() {
        table = $('#housingTable').DataTable(withTableToolbar('#housingTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            ajax: (data, cb) => {
                data.province_id = document.getElementById('filterProvince').value;
                data.status = document.getElementById('filterStatus').value;
                handleDtAjax(data, cb, api.get('/housing-units', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'code' },
                { data: 'settlement', render: (v, _t, row) => escapeHtml(v || row.address_line || t('common.none')) },
                { data: 'region', render: (r) => r?.[I18n.getLocale() === 'en' ? 'name_en' : 'name_ar'] || t('common.none') },
                { data: 'housing_type', render: (v) => label('housingUnitType', v) },
                { data: 'families_count', render: (c) => c ?? 0 },
                {
                    data: null, orderable: false,
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        ${auth.hasPermission('housing.update') ? `<button class="btn btn-outline-primary btn-edit" data-id="${row.id}"><i class="bi bi-pencil"></i></button>` : ''}
                        ${auth.hasPermission('housing.delete') ? `<button class="btn btn-outline-danger btn-del" data-id="${row.id}"><i class="bi bi-trash"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        ['filterProvince', 'filterStatus'].forEach((id) =>
            document.getElementById(id)?.addEventListener('change', () => table.ajax.reload()));
        document.getElementById('addHousingBtn')?.addEventListener('click', () => openModal());
        document.getElementById('housingForm')?.addEventListener('submit', saveUnit);
        document.getElementById('hu_province_id')?.addEventListener('change', (e) => refreshHuGeo('hu_', e.target.value));
        document.getElementById('hu_region_id')?.addEventListener('change', (e) => refreshHuGeo('hu_', document.getElementById('hu_province_id').value, e.target.value));
        document.getElementById('hu_district_id')?.addEventListener('change', (e) => refreshHuGeo('hu_', document.getElementById('hu_province_id').value, document.getElementById('hu_region_id').value, e.target.value));
        document.getElementById('hu_neighborhood_id')?.addEventListener('change', (e) => refreshHuGeo('hu_', document.getElementById('hu_province_id').value, document.getElementById('hu_region_id').value, document.getElementById('hu_district_id').value, e.target.value));
        document.getElementById('useCurrentLocationBtn')?.addEventListener('click', () => {
            if (!navigator.geolocation) return toast(t('housingUnits.geoUnavailable'), 'warning');
            navigator.geolocation.getCurrentPosition((pos) => {
                const { latitude, longitude } = pos.coords;
                document.getElementById('gps_lat').value = latitude.toFixed(7);
                document.getElementById('gps_lng').value = longitude.toFixed(7);
                initPickerMap(latitude, longitude);
            }, () => toast(t('housingUnits.geoDenied'), 'error'));
        });
        ['gps_lat', 'gps_lng'].forEach((id) => {
            document.getElementById(id)?.addEventListener('change', syncPickerFromInputs);
        });
        $('#housingTable').on('click', '.btn-edit', function () {
            const id = requireTableRowId('#housingTable', this);
            if (id != null) openModal(id);
        });
        $('#housingTable').on('click', '.btn-del', async function () {
            const id = requireTableRowId('#housingTable', this);
            if (id == null) return;
            if (!await confirmDialog({ title: t('housingUnits.deleteConfirm'), icon: 'error', confirmText: t('common.delete') })) return;
            try {
                await api.delete(`/housing-units/${id}`);
                toast(t('common.deleted'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    async function openModal(id = null) {
        document.getElementById('housingForm').reset();
        document.getElementById('housingId').value = id || '';
        const codeInput = document.querySelector('#housingForm [name="code"]');
        if (codeInput) {
            codeInput.readOnly = !id;
            codeInput.placeholder = id ? '' : 'HU-000001';
            if (!id) codeInput.value = '';
        }
        document.getElementById('housingModalTitle').textContent = id ? t('housingUnits.editModal') : t('housingUnits.addModal');
        refreshHuGeo('hu_');
        let lat = 34.8021;
        let lng = 38.9968;
        if (id) {
            const { housing_unit: u } = await api.get(`/housing-units/${id}`);
            Object.entries(u).forEach(([k, v]) => {
                const el = document.querySelector(`#housingForm [name="${k}"]`);
                if (el && v != null) el.value = v;
            });
            refreshHuGeo('hu_', u.province_id, u.region_id, u.district_id, u.neighborhood_id);
            if (u.street_id) document.getElementById('hu_street_id').value = u.street_id;
            if (u.gps_lat && u.gps_lng) { lat = Number(u.gps_lat); lng = Number(u.gps_lng); }
        }
        modal.show();
        initPickerMap(lat, lng);
    }

    async function saveUnit(e) {
        e.preventDefault();
        const id = document.getElementById('housingId').value;
        const body = Object.fromEntries(new FormData(e.target));
        Object.keys(body).forEach((k) => { if (body[k] === '') body[k] = null; });
        try {
            if (id) await api.put(`/housing-units/${id}`, body);
            else await api.post('/housing-units', body);
            toast(t('common.saved'));
            modal.hide();
            await reloadPageData();
        } catch (err) {
            if (err.errors) applyValidationErrors(e.target, err.errors);
            toast(err.message, 'error');
        }
    }
})();
