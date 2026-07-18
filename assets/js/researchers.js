/**
 * CensusPro — Field researchers (DataEntry scoped list)
 */
(() => {
    let table;

    initPage('researchers', async () => {
        if (!auth.hasPermission('users.view')) return denyAccess();
        table = $('#researchersTable').DataTable(withTableToolbar('#researchersTable', {
            serverSide: true,
            processing: true,
            language: getDataTablesLang(),
            ajax: (data, cb) => {
                data.role = 'DataEntry';
                handleDtAjax(data, cb, api.get('/users', new URLSearchParams($.param(data))));
            },
            columns: [
                { data: 'name' },
                { data: 'email' },
                { data: 'province', render: (p) => p?.name_ar || t('common.none') },
                { data: 'is_active', render: (a) => a ? t('common.yes') : t('common.no') },
            ],
        }));
        PageRegistry.registerReload('researchers', () => reloadDataTable(table, false));
    });
})();
