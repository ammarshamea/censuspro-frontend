/**
 * CensusPro - Citizen profile page
 */
(() => {
    let citizenId = null;
    let qrModal;
    let familyDetailModal;
    let familyTreeObjectUrl = null;

    initPage('citizen-profile', async () => {
        if (!auth.hasPermission('citizens.view')) return denyAccess();
        applyPermissionGates(document.getElementById('pageContent'));
        qrModal = getOrCreateModal('qrModal');
        familyDetailModal = getOrCreateModal('familyDetailModal');
        citizenId = getPageQueryParam('id');
        const profileBody = document.getElementById('profileBody');
        if (!citizenId) {
            profileBody.innerHTML = `<div class="alert alert-warning">${t('citizenProfile.noId')}</div>`;
            return;
        }
        await loadProfile(citizenId);
        PageRegistry.registerReload('citizen-profile', () => (citizenId ? loadProfile(citizenId) : Promise.resolve()));
    }, () => {
        revokeFamilyTreeUrl();
    });

    async function loadProfile(id) {
        const profileBody = document.getElementById('profileBody');
        try {
            const data = await api.get(`/citizens/${id}`);
            const c = data.citizen || data;
            const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
            const provinceName = c.province?.[locale === 'en' ? 'name_en' : 'name_ar'] || c.province?.name_ar || t('common.none');

            document.getElementById('profileName').textContent = c.full_name;
            profileBody.innerHTML = `
                ${renderPhotoSection(c, id)}
                ${renderMissingFieldsCard(c.missing_fields || [])}
                <div class="row g-3 mb-3">
                    <div class="col-md-4"><strong>${t('form.nationalId')}:</strong> ${escapeHtml(c.national_id)}</div>
                    <div class="col-md-4"><strong>${t('form.gender')}:</strong> ${label('gender', c.gender)}</div>
                    <div class="col-md-4"><strong>${t('form.age')}:</strong> ${formatAge(c.age)}</div>
                    <div class="col-md-4"><strong>${t('form.fatherName')}:</strong> ${escapeHtml(c.father_name || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.motherName')}:</strong> ${escapeHtml(c.mother_name || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.phone')}:</strong> ${escapeHtml(c.phone || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.email')}:</strong> ${escapeHtml(c.email || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('table.completeness')}:</strong> <span class="badge text-bg-primary">${c.completeness_score}%</span></div>
                    <div class="col-md-4"><strong>${t('form.status')}:</strong> ${label('status', c.status)}</div>
                    <div class="col-md-4"><strong>${t('form.education')}:</strong> ${label('education', c.education)}</div>
                    <div class="col-md-4"><strong>${t('form.maritalStatus')}:</strong> ${label('marital', c.marital_status)}</div>
                    <div class="col-md-4"><strong>${t('form.job')}:</strong> ${escapeHtml(c.job || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.healthStatus')}:</strong> ${label('health', c.health_status)}</div>
                    <div class="col-md-4"><strong>${t('citizenProfile.nationality')}:</strong> ${escapeHtml(c.nationality || t('common.none'))}</div>
                    <div class="col-md-4"><strong>${t('form.province')}:</strong> ${provinceName}</div>
                    ${c.notes ? `<div class="col-12"><strong>${t('form.notes')}:</strong> ${escapeHtml(c.notes)}</div>` : ''}
                </div>
                ${renderFamily(data.family)}
                <div class="d-flex flex-wrap gap-2 mb-4">
                    <button class="btn btn-outline-secondary btn-sm" id="showQrBtn"><i class="bi bi-qr-code"></i> ${t('citizenProfile.qrBtn')}</button>
                    <button class="btn btn-outline-primary btn-sm" id="downloadCardBtn"><i class="bi bi-person-vcard"></i> ${t('citizenProfile.cardBtn')}</button>
                    ${auth.hasPermission('citizens.update') && c.status !== 'deceased'
                        ? `<button class="btn btn-outline-danger btn-sm" id="markDeceasedBtn"><i class="bi bi-heartbreak"></i> ${t('citizenProfile.deceasedBtn')}</button>` : ''}
                    ${auth.hasPermission('citizens.approve') ? `<button class="btn btn-success btn-sm" id="submitApproval"><i class="bi bi-check2-square"></i> ${t('citizenProfile.submitApproval')}</button>` : ''}
                    <a class="btn btn-outline-secondary btn-sm" href="citizens.html"><i class="bi bi-arrow-right"></i> ${t('common.back')}</a>
                </div>
                ${renderAttachments(data.attachments || [], id)}
                ${renderAuditTrail(data.audit_trail || [])}`;

            document.getElementById('showQrBtn')?.addEventListener('click', () => showQr(id));
            document.getElementById('downloadCardBtn')?.addEventListener('click', () => downloadCard(id, c.national_id));
            document.getElementById('markDeceasedBtn')?.addEventListener('click', () => markDeceased(id));
            document.getElementById('uploadPhotoBtn')?.addEventListener('click', () => document.getElementById('citizenPhotoInput')?.click());
            document.getElementById('citizenPhotoInput')?.addEventListener('change', (e) => uploadPhoto(id, e));
            document.getElementById('deletePhotoBtn')?.addEventListener('click', () => deletePhoto(id));
            document.getElementById('submitApproval')?.addEventListener('click', async () => {
                const res = await api.post('/approvals/submit', { citizen_id: Number(id) });
                toast(res.auto_approved ? t('citizenProfile.autoApproved') : t('citizenProfile.approvalSent'));
            });
            bindAttachmentEvents(id);
            document.querySelector('.btn-view-family')?.addEventListener('click', (e) => {
                const familyId = e.currentTarget.dataset.familyId;
                if (familyId) showFamilyDetail(familyId);
            });
        } catch (err) {
            profileBody.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
        }
    }

    function renderMissingFieldsCard(fields) {
        const list = Array.isArray(fields) ? fields : [];
        return `<div class="card mb-3 missing-fields-card ${list.length ? 'missing-fields-card--warn' : 'missing-fields-card--ok'}">
            <div class="card-header py-2 missing-fields-card__header">
                <i class="bi bi-${list.length ? 'exclamation-triangle' : 'check-circle'}"></i>
                ${t('citizenProfile.missingFieldsTitle')}
                ${list.length ? `<span class="badge missing-fields-count ms-1">${list.length}</span>` : ''}
            </div>
            <div class="card-body py-2">${renderCitizenMissingFields(list)}</div>
        </div>`;
    }

    function renderPhotoSection(c, id) {
        const photoSrc = c.photo_url || CP_IMAGES.defaultAvatar;
        const canEdit = auth.hasPermission('citizens.update');
        return `<div class="card mb-3">
            <div class="card-body d-flex flex-wrap align-items-center gap-3">
                <img src="${photoSrc}" id="citizenPhotoPreview" class="avatar-preview" alt="${escapeHtml(c.full_name)}"
                    onerror="this.onerror=null;this.src='${CP_IMAGES.defaultAvatar}';">
                <div>
                    <div class="fw-semibold mb-1">${t('citizenProfile.photoTitle')}</div>
                    <div class="text-muted small mb-2">${t('citizenProfile.photoHint')}</div>
                    ${canEdit ? `<div class="d-flex gap-2 flex-wrap">
                        <button type="button" class="btn btn-sm btn-navy" id="uploadPhotoBtn"><i class="bi bi-camera"></i> ${t('citizenProfile.uploadPhoto')}</button>
                        ${c.photo_url ? `<button type="button" class="btn btn-sm btn-outline-danger" id="deletePhotoBtn"><i class="bi bi-trash"></i> ${t('citizenProfile.deletePhoto')}</button>` : ''}
                    </div>
                    <input type="file" id="citizenPhotoInput" accept="image/jpeg,image/png,image/webp" hidden>` : ''}
                </div>
            </div>
        </div>`;
    }

    async function uploadPhoto(id, e) {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('photo', file);
        try {
            await api.postForm(`/citizens/${id}/photo`, fd);
            toast(t('citizenProfile.photoSaved'));
            await loadProfile(id);
        } catch (err) {
            toast(err.errors?.photo?.[0] || err.message, 'error');
        }
        e.target.value = '';
    }

    async function deletePhoto(id) {
        if (!await confirmDialog({ title: t('citizenProfile.deletePhotoConfirm'), icon: 'warning', confirmText: t('common.delete') })) return;
        try {
            await api.delete(`/citizens/${id}/photo`);
            toast(t('common.deleted'));
            await loadProfile(id);
        } catch (err) { toast(err.message, 'error'); }
    }

    function renderFamily(family) {
        if (!family) return '';
        const members = (family.members || []).map((m) =>
            `<tr><td>${escapeHtml(m.full_name)}</td><td>${label('gender', m.gender)}</td><td>${formatAge(m.age)}</td><td>${escapeHtml(m.relationship || t('common.none'))}</td></tr>`,
        ).join('');
        return `<div class="card mb-3">
            <div class="card-header d-flex justify-content-between align-items-center">
                <span>${t('citizenProfile.familySection')}</span>
                <button type="button" class="btn btn-sm btn-link btn-view-family" data-family-id="${family.id}">
                    ${t('citizenProfile.viewFamily')} #${escapeHtml(family.household_number || family.id)}
                </button>
            </div>
            <div class="card-body p-0">
                <table class="table table-sm mb-0"><thead><tr>
                    <th>${t('form.fullName')}</th><th>${t('form.gender')}</th><th>${t('form.age')}</th><th>${t('families.memberRelationship')}</th>
                </tr></thead><tbody>${members || `<tr><td colspan="4" class="text-muted">${t('families.noMembers')}</td></tr>`}</tbody></table>
            </div>
        </div>`;
    }

    function revokeFamilyTreeUrl() {
        if (familyTreeObjectUrl) {
            URL.revokeObjectURL(familyTreeObjectUrl);
            familyTreeObjectUrl = null;
        }
    }

    async function renderFamilyTree(family) {
        const loadingEl = document.getElementById('familyTreeLoading');
        const imageWrap = document.getElementById('familyTreeImageWrap');
        const imageEl = document.getElementById('familyTreeImage');
        const errorEl = document.getElementById('familyTreeError');

        revokeFamilyTreeUrl();
        imageWrap?.classList.add('d-none');
        errorEl?.classList.add('d-none');
        loadingEl?.classList.remove('d-none');

        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
        const treePath = `/families/${family.id}/family-tree`;

        try {
            const { blob } = await api.fetchBlob(treePath, { locale, _: Date.now() });
            if (blob.size < 100) throw new Error(t('families.treeUnavailable'));

            familyTreeObjectUrl = URL.createObjectURL(blob);
            if (imageEl) {
                imageEl.src = familyTreeObjectUrl;
                imageEl.alt = t('families.treeTitle');
            }
            loadingEl?.classList.add('d-none');
            imageWrap?.classList.remove('d-none');
        } catch (e) {
            if (api.isAborted(e)) return;
            loadingEl?.classList.add('d-none');
            if (errorEl) {
                errorEl.textContent = e.message || t('families.treeUnavailable');
                errorEl.classList.remove('d-none');
            }
        }
    }

    async function showFamilyDetail(id) {
        if (!id) {
            toast(t('common.missingId'), 'error');
            return;
        }

        let data;
        try {
            data = await api.get(`/families/${id}`);
        } catch (e) {
            toast(e.message, 'error');
            return;
        }

        const f = data.family;
        const stats = data.stats || {};
        const members = data.members || [];
        const locale = typeof I18n !== 'undefined' ? I18n.getLocale() : 'ar';
        const provinceName = f.province?.[locale === 'en' ? 'name_en' : 'name_ar'] || f.province?.name_ar || f.province?.name_en || t('common.none');

        document.getElementById('familyDetailTitle').textContent = `${t('families.detailTitlePrefix')} ${f.household_number}`;
        document.getElementById('familyDetailBody').innerHTML = `
            <div class="row g-3 mb-3">
                <div class="col-md-4"><strong>${t('families.detailHeadLabel')}:</strong> ${escapeHtml(f.head?.full_name || t('common.none'))}</div>
                <div class="col-md-4"><strong>${t('families.detailMembersLabel')}:</strong> ${stats.members_count ?? f.members_count ?? t('common.none')}</div>
                <div class="col-md-4"><strong>${t('families.detailProvinceLabel')}:</strong> ${provinceName}</div>
            </div>
            <div class="mb-3" id="familyTreeSection">
                <h6 class="mb-2"><i class="bi bi-diagram-3"></i> ${t('families.treeTitle')}</h6>
                <div id="familyTreeLoading" class="text-center py-4 text-muted">
                    <span class="spinner-border spinner-border-sm me-2"></span>${t('families.treeLoading')}
                </div>
                <div id="familyTreeImageWrap" class="d-none">
                    <img id="familyTreeImage" class="family-tree-preview" alt="">
                </div>
                <div id="familyTreeError" class="d-none alert alert-warning small mb-0 mt-2"></div>
            </div>
            <h6>${t('families.membersSectionTitle')}</h6>
            <div class="table-responsive"><table class="table table-sm">
                <thead><tr><th>${t('families.memberName')}</th><th>${t('families.memberRelationship')}</th><th>${t('families.memberGender')}</th><th>${t('families.memberAge')}</th></tr></thead>
                <tbody>${members.map((m) => `<tr>
                    <td>${m.citizen ? `<a href="citizen-profile.html?id=${m.citizen.id}">${escapeHtml(m.citizen.full_name)}</a>` : t('common.none')}</td>
                    <td>${escapeHtml(m.relationship || t('common.none'))}</td>
                    <td>${label('gender', m.citizen?.gender)}</td>
                    <td>${formatAge(m.citizen?.age)}</td>
                </tr>`).join('') || `<tr><td colspan="4" class="text-muted text-center">${t('families.noMembers')}</td></tr>`}
                </tbody></table></div>`;

        familyDetailModal.show();
        renderFamilyTree(f);
    }

    function renderAttachments(attachments, id) {
        if (!auth.hasPermission('attachments.view')) return '';
        const rows = attachments.map((a) => `
            <tr>
                <td>${escapeHtml(a.file_name)}</td>
                <td>${escapeHtml(a.category || t('common.none'))}</td>
                <td>${formatDateTime(a.created_at)}</td>
                <td>
                    <button class="btn btn-sm btn-outline-primary btn-dl-att" data-id="${a.id}"><i class="bi bi-download"></i></button>
                    ${auth.hasPermission('attachments.delete') ? `<button class="btn btn-sm btn-outline-danger btn-del-att" data-id="${a.id}"><i class="bi bi-trash"></i></button>` : ''}
                </td>
            </tr>`).join('');
        return `<div class="card mb-3">
            <div class="card-header d-flex justify-content-between align-items-center">
                <span>${t('citizenProfile.attachments')}</span>
                ${auth.hasPermission('attachments.upload') ? `<button class="btn btn-sm btn-navy" id="uploadAttBtn"><i class="bi bi-upload"></i> ${t('citizenProfile.uploadAttachment')}</button>` : ''}
            </div>
            <div class="card-body p-0">
                <input type="file" id="attachmentInput" hidden>
                <table class="table table-sm mb-0"><thead><tr>
                    <th>${t('citizenProfile.fileName')}</th><th>${t('citizenProfile.category')}</th><th>${t('table.createdAt')}</th><th>${t('table.actions')}</th>
                </tr></thead><tbody id="attachmentsBody">${rows || `<tr><td colspan="4" class="text-muted p-3">${t('citizenProfile.noAttachments')}</td></tr>`}</tbody></table>
            </div>
        </div>`;
    }

    function renderAuditTrail(trail) {
        if (!trail.length) return '';
        return `<div class="card mb-3">
            <div class="card-header">${t('citizenProfile.auditTrail')}</div>
            <div class="card-body p-0">
                <table class="table table-sm mb-0"><thead><tr>
                    <th>${t('table.action')}</th><th>${t('table.user')}</th><th>${t('table.createdAt')}</th>
                </tr></thead><tbody>${trail.map((l) => `
                    <tr><td>${escapeHtml(l.action)}</td><td>${escapeHtml(l.user?.name || t('common.none'))}</td><td>${formatDateTime(l.created_at)}</td></tr>
                `).join('')}</tbody></table>
            </div>
        </div>`;
    }

    function bindAttachmentEvents(id) {
        document.getElementById('uploadAttBtn')?.addEventListener('click', () => document.getElementById('attachmentInput')?.click());
        document.getElementById('attachmentInput')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const fd = new FormData();
            fd.append('file', file);
            fd.append('attachable_type', 'citizen');
            fd.append('attachable_id', id);
            fd.append('category', 'document');
            try {
                await api.postForm('/attachments', fd);
                toast(t('common.saved'));
                await loadProfile(id);
            } catch (err) { toast(err.message, 'error'); }
            e.target.value = '';
        });
        document.querySelectorAll('.btn-dl-att').forEach((btn) => {
            btn.addEventListener('click', async () => {
                try {
                    await api.download(`/attachments/${btn.dataset.id}/download`, 'attachment');
                    toast(t('common.downloaded'));
                } catch (e) { toast(e.message, 'error'); }
            });
        });
        document.querySelectorAll('.btn-del-att').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!await confirmDialog({ title: t('citizenProfile.deleteAttachment'), icon: 'warning', confirmText: t('common.delete') })) return;
                try {
                    await api.delete(`/attachments/${btn.dataset.id}`);
                    toast(t('common.deleted'));
                    await loadProfile(id);
                } catch (e) { toast(e.message, 'error'); }
            });
        });
    }

    async function showQr(id) {
        const container = document.getElementById('qrContainer');
        container.innerHTML = `<div class="text-center py-3"><span class="spinner-border"></span></div>`;
        qrModal.show();
        try {
            const token = api.getToken();
            const res = await fetch(`${API_BASE_URL}/citizens/${id}/qr`, {
                headers: { Authorization: `Bearer ${token}`, Accept: 'image/svg+xml' },
            });
            if (!res.ok) throw new Error(t('citizenProfile.qrError'));
            container.innerHTML = await res.text();
        } catch (e) {
            container.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
        }
    }

    async function downloadCard(id, nationalId) {
        try {
            await api.download(`/citizens/${id}/card`, `citizen-card-${nationalId}.pdf`);
            toast(t('common.downloaded'));
        } catch (e) { toast(e.message, 'error'); }
    }

    async function markDeceased(id) {
        if (!await confirmDialog({
            title: t('citizenProfile.deceasedConfirm'),
            text: t('citizenProfile.deceasedHint'),
            icon: 'warning',
            confirmText: t('common.confirm'),
        })) return;
        try {
            await api.post(`/citizens/${id}/deceased`);
            toast(t('citizenProfile.deceasedDone'));
            await loadProfile(id);
        } catch (e) { toast(e.message, 'error'); }
    }
})();
