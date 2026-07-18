/**
 * CensusPro — Tasks
 */
(() => {
    let table;
    let taskModal;
    let detailModal;
    let formData = {};

    initPage('tasks', async () => {
        if (!auth.hasPermission('tasks.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        taskModal = getOrCreateModal('taskModal');
        detailModal = getOrCreateModal('taskDetailModal');
        formData = await api.get('/tasks/form-data');
        fillSelect('filterStatus', Object.entries(formData.statuses).map(([v, l]) => ({ id: v, name_ar: l })), 'form.allStatuses', 'id', 'name_ar');
        fillSelect('assigned_to', formData.users, 'form.unassigned');
        initTable();
        bindEvents();
        PageRegistry.registerReload('tasks', () => reloadDataTable(table, false));
    });

    function initTable() {
        table = $('#tasksTable').DataTable(withTableToolbar('#tasksTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            order: [[4, 'asc']],
            ajax: (data, callback) => {
                data.status = document.getElementById('filterStatus').value;
                if (document.getElementById('filterMine').checked) data.mine = 1;
                handleDtAjax(data, callback, api.get('/tasks', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'title' },
                { data: 'status', render: (s) => `<span class="badge text-bg-light border">${label('status', s)}</span>` },
                { data: 'priority', render: (p) => label('priority', p) },
                { data: 'assignee', render: (a) => a?.name || t('common.none') },
                { data: 'due_at', render: (d, _t, row) => row.is_overdue ? `<span class="text-danger">${formatDate(d)}</span>` : formatDate(d) },
                {
                    data: null,
                    orderable: false,
                    render: (_d, _t, row) => `<div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-secondary btn-view" data-id="${row.id}"><i class="bi bi-eye"></i></button>
                        ${auth.hasPermission('tasks.update') ? `<button class="btn btn-outline-primary btn-edit" data-id="${row.id}"><i class="bi bi-pencil"></i></button>` : ''}
                        ${auth.hasPermission('tasks.delete') ? `<button class="btn btn-outline-danger btn-del" data-id="${row.id}"><i class="bi bi-trash"></i></button>` : ''}
                    </div>`,
                },
            ],
        }));
    }

    function bindEvents() {
        ['filterStatus', 'filterMine'].forEach((id) =>
            document.getElementById(id)?.addEventListener('change', () => table.ajax.reload()));
        document.getElementById('addTaskBtn')?.addEventListener('click', () => openModal());
        document.getElementById('taskForm')?.addEventListener('submit', saveTask);
        $('#tasksTable').on('click', '.btn-view', function () {
            const id = requireTableRowId('#tasksTable', this);
            if (id != null) showDetail(id);
        });
        $('#tasksTable').on('click', '.btn-edit', function () {
            const id = requireTableRowId('#tasksTable', this);
            if (id != null) openModal(id);
        });
        $('#tasksTable').on('click', '.btn-del', async function () {
            const id = requireTableRowId('#tasksTable', this);
            if (id == null) return;
            if (!await confirmDialog({ title: t('tasks.deleteConfirm'), icon: 'error', confirmText: t('common.delete') })) return;
            try {
                await api.delete(`/tasks/${id}`);
                toast(t('common.deleted'));
                await reloadPageData();
            } catch (e) { toast(e.message, 'error'); }
        });
    }

    async function openModal(id = null) {
        document.getElementById('taskForm').reset();
        document.getElementById('taskId').value = id || '';
        const tmtEl = document.getElementById('taskModalTitle');
        if (tmtEl) tmtEl.textContent = id ? t('tasks.editModal') : t('tasks.addModal');
        fillSelect('task_assigned_to', formData.users, 'form.unassigned');
        if (id) {
            const data = await api.get(`/tasks/${id}`);
            const t = data.task;
            ['title', 'description', 'status', 'priority'].forEach((k) => {
                const el = document.querySelector(`#taskForm [name="${k}"]`);
                if (el && t[k]) el.value = t[k];
            });
            if (t.due_at) document.querySelector('#taskForm [name="due_at"]').value = t.due_at.slice(0, 10);
            if (t.assignee) document.getElementById('task_assigned_to').value = t.assignee.id;
        }
        taskModal.show();
    }

    async function saveTask(e) {
        e.preventDefault();
        const form = e.target;
        const id = document.getElementById('taskId').value;
        const body = Object.fromEntries(new FormData(form));
        body.assigned_to = body.assigned_to || null;
        try {
            if (id) await api.put(`/tasks/${id}`, body);
            else await api.post('/tasks', body);
            toast(t('common.saved'));
            taskModal.hide();
            await reloadPageData();
        } catch (err) {
            if (err.errors) applyValidationErrors(form, err.errors);
            toast(err.message, 'error');
        }
    }

    async function showDetail(id) {
        const data = await api.get(`/tasks/${id}`);
        const t = data.task;
        const tdtEl = document.getElementById('taskDetailTitle');
        if (tdtEl) tdtEl.textContent = t.title;
        document.getElementById('taskDetailBody').innerHTML = `
            <p>${escapeHtml(t.description || t('common.none'))}</p>
            <div class="row g-2 small mb-3">
                <div class="col-md-4"><strong>${t('tasks.statusLabel')}</strong> ${label('status', t.status)}</div>
                <div class="col-md-4"><strong>${t('tasks.priorityLabel')}</strong> ${label('priority', t.priority)}</div>
                <div class="col-md-4"><strong>${t('tasks.assigneeLabel')}</strong> ${t.assignee?.name || t('common.none')}</div>
            </div>
            <h6>${t('tasks.comments')}</h6>
            <div id="taskComments">${(t.comments || []).map((c) =>
                `<div class="border-bottom py-2 small"><strong>${c.user?.name || ''}</strong> — ${formatDateTime(c.created_at)}<br>${escapeHtml(c.body)}</div>`
            ).join('') || `<p class="text-muted">${t('tasks.noComments')}</p>`}</div>
            ${auth.hasPermission('tasks.update') ? `<form id="commentForm" class="mt-3"><textarea class="form-control mb-2" name="body" rows="2" placeholder="${t('tasks.addCommentPlaceholder')}" required></textarea><button class="btn btn-sm btn-navy">${t('common.submit')}</button></form>` : ''}`;
        document.getElementById('commentForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            await api.post(`/tasks/${id}/comments`, { body: e.target.body.value });
            toast(t('tasks.commentSent'));
            showDetail(id);
        });
        detailModal.show();
    }
})();
