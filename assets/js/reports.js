/**
 * CensusPro — Reports
 */
(() => {
    let previewModal;
    let templateModal;
    let builderOptions = { entities: [] };

    initPage('reports', async () => {
        if (!auth.hasPermission('reports.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        previewModal = getOrCreateModal('reportPreviewModal');
        templateModal = getOrCreateModal('templateModal');
        await loadReports();
        await loadTemplates();
        await loadLogs();
        bindTemplateEvents();
    });

    async function loadReports() {
        const grid = document.getElementById('reportsGrid');
        grid.innerHTML = '<div class="col-12 text-center py-4"><span class="spinner-border"></span></div>';
        try {
            const res = await api.get('/reports/builtin');
            const reports = res.data || [];
            grid.innerHTML = reports.map((r) => `
                <div class="col-md-6 col-lg-4">
                    <div class="report-card">
                        <div class="report-icon"><i class="bi ${r.icon || 'bi-file-earmark'}"></i></div>
                        <h6>${escapeHtml(r.title)}</h6>
                        <p class="text-muted small">${escapeHtml(r.description || '')}</p>
                        <div class="d-flex flex-wrap gap-1 mt-2">
                            <button class="btn btn-sm btn-outline-secondary btn-preview" data-key="${r.key}"><i class="bi bi-eye"></i> ${t('reports.preview')}</button>
                            ${auth.hasPermission('reports.export') ? `
                                <button class="btn btn-sm btn-navy btn-export" data-key="${r.key}" data-format="pdf"><i class="bi bi-file-pdf"></i> PDF</button>
                                <button class="btn btn-sm btn-outline-success btn-export" data-key="${r.key}" data-format="excel"><i class="bi bi-file-excel"></i> Excel</button>
                            ` : ''}
                        </div>
                        ${r.last_run ? `<div class="text-muted small mt-2">${t('reports.lastRun')} ${formatDateTime(r.last_run)}</div>` : ''}
                    </div>
                </div>`).join('');

            grid.querySelectorAll('.btn-preview').forEach((btn) => {
                btn.addEventListener('click', () => previewReport(btn.dataset.key));
            });
            grid.querySelectorAll('.btn-export').forEach((btn) => {
                btn.addEventListener('click', () => exportReport(btn.dataset.key, btn.dataset.format));
            });
        } catch (e) {
            grid.innerHTML = `<div class="col-12"><div class="alert alert-danger">${e.message}</div></div>`;
        }
    }

    async function previewReport(key) {
        showSpinner();
        try {
            const data = await api.get(`/reports/builtin/${key}/preview`);
            const rptEl = document.getElementById('reportPreviewTitle');
            if (rptEl) rptEl.textContent = data.title || t('reports.previewTitle');
            const rows = data.rows || data.data || [];
            const headers = data.columns || (rows[0] ? Object.keys(rows[0]) : []);
            document.getElementById('reportPreviewBody').innerHTML = rows.length
                ? `<div class="table-responsive"><table class="table table-sm table-striped"><thead><tr>
                    ${headers.map((h) => `<th>${escapeHtml(typeof h === 'object' ? h.label : h)}</th>`).join('')}
                    </tr></thead><tbody>${rows.slice(0, 50).map((row) => `<tr>${
                    headers.map((h) => {
                        const key = typeof h === 'object' ? h.key : h;
                        return `<td>${escapeHtml(String(row[key] ?? ''))}</td>`;
                    }).join('')
                }</tr>`).join('')}</tbody></table></div>
                ${rows.length > 50 ? `<p class="text-muted small">${t('reports.showingRows').replace('{shown}', '50').replace('{total}', String(rows.length))}</p>` : ''}`
                : `<div class="empty-state"><p>${t('reports.noData')}</p></div>`;
            previewModal.show();
        } catch (e) { toast(e.message, 'error'); }
        finally { hideSpinner(); }
    }

    async function exportReport(key, format) {
        try {
            showSpinner();
            await api.download(`/reports/builtin/${key}/export?format=${format}`, `report-${key}.${format === 'excel' ? 'xlsx' : format}`);
            toast(t('common.downloaded'));
        } catch (e) { toast(e.message, 'error'); }
        finally { hideSpinner(); }
    }

    async function loadTemplates() {
        const el = document.getElementById('templatesList');
        try {
            const res = await api.get('/reports/templates');
            const items = res.data || [];
            el.innerHTML = items.length
                ? items.map((tpl) => `<div class="d-flex justify-content-between align-items-center border-bottom py-2">
                    <div><strong>${escapeHtml(tpl.name)}</strong><br><small class="text-muted">${escapeHtml(tpl.entity_type)}</small></div>
                    <div class="btn-group btn-group-sm">
                        ${auth.hasPermission('reports.export') ? `<button class="btn btn-outline-primary btn-tpl-export" data-id="${tpl.id}"><i class="bi bi-download"></i></button>` : ''}
                        ${auth.hasPermission('reports.create') ? `<button class="btn btn-outline-danger btn-tpl-delete" data-id="${tpl.id}"><i class="bi bi-trash"></i></button>` : ''}
                    </div>
                </div>`).join('')
                : `<div class="empty-state py-3"><p class="mb-0">${t('reports.noCustomTemplates')}</p></div>`;
            el.querySelectorAll('.btn-tpl-export').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    try {
                        await api.download(`/reports/templates/${btn.dataset.id}/export?format=pdf`, `template-${btn.dataset.id}.pdf`);
                        toast(t('common.downloaded'));
                    } catch (e) { toast(e.message, 'error'); }
                });
            });
            el.querySelectorAll('.btn-tpl-delete').forEach((btn) => {
                btn.addEventListener('click', () => deleteTemplate(btn.dataset.id));
            });
        } catch (e) {
            el.innerHTML = `<div class="text-danger small">${e.message}</div>`;
        }
    }

    async function deleteTemplate(id) {
        if (!await confirmDialog({ title: t('reports.deleteTemplateConfirm'), icon: 'warning', confirmText: t('common.delete') })) return;
        try {
            await api.delete(`/reports/templates/${id}`);
            toast(t('common.deleted'));
            loadTemplates();
        } catch (e) { toast(e.message, 'error'); }
    }

    function bindTemplateEvents() {
        document.getElementById('addTemplateBtn')?.addEventListener('click', openTemplateModal);
        document.getElementById('templateEntityType')?.addEventListener('change', renderColumnCheckboxes);
        document.getElementById('templateForm')?.addEventListener('submit', saveTemplate);
    }

    async function openTemplateModal() {
        if (!builderOptions.entities.length) {
            builderOptions = await api.get('/reports/builder-options');
        }
        const entitySelect = document.getElementById('templateEntityType');
        entitySelect.innerHTML = (builderOptions.entities || []).map((e) =>
            `<option value="${e.key}">${escapeHtml(e.label)}</option>`,
        ).join('');
        document.getElementById('templateForm').reset();
        renderColumnCheckboxes();
        templateModal.show();
    }

    function renderColumnCheckboxes() {
        const entityKey = document.getElementById('templateEntityType').value;
        const entity = (builderOptions.entities || []).find((e) => e.key === entityKey);
        const container = document.getElementById('templateColumns');
        if (!entity?.columns?.length) {
            container.innerHTML = `<span class="text-muted">${t('reports.noColumns')}</span>`;
            return;
        }
        container.innerHTML = entity.columns.map((col) => `
            <label class="form-check">
                <input class="form-check-input" type="checkbox" name="columns" value="${col.key}" checked>
                <span class="form-check-label">${escapeHtml(col.label)}</span>
            </label>`).join('');
    }

    async function saveTemplate(e) {
        e.preventDefault();
        const form = e.target;
        const columns = [...form.querySelectorAll('[name="columns"]:checked')].map((c) => c.value);
        if (!columns.length) {
            toast(t('reports.selectColumns'), 'error');
            return;
        }
        const body = {
            name: form.name.value,
            entity_type: form.entity_type.value,
            columns,
            filters: {},
        };
        try {
            await api.post('/reports/templates', body);
            toast(t('common.saved'));
            templateModal.hide();
            loadTemplates();
        } catch (err) {
            if (err.errors) applyValidationErrors(form, err.errors);
            toast(err.message, 'error');
        }
    }

    async function loadLogs() {
        const el = document.getElementById('reportLogsList');
        try {
            const res = await api.get('/reports/logs');
            const items = res.data || [];
            el.innerHTML = items.length
                ? `<div class="table-responsive"><table class="table table-sm"><thead><tr><th>${t('reports.logReport')}</th><th>${t('reports.logFormat')}</th><th>${t('reports.logUser')}</th><th>${t('reports.logDate')}</th></tr></thead><tbody>
                    ${items.slice(0, 15).map((l) => `<tr><td>${l.report || l.report_type || t('common.none')}</td><td>${l.format || t('common.none')}</td><td>${l.exported_by || l.user?.name || t('common.none')}</td><td>${formatDateTime(l.created_at)}</td></tr>`).join('')}
                    </tbody></table></div>`
                : `<div class="text-muted small">${t('reports.noExportLogs')}</div>`;
        } catch (e) {
            el.innerHTML = '';
        }
    }
})();
