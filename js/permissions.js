const ROLE_DEFINITIONS = [
    { id: 'admin', label: 'Admin SHE', description: 'Kelola semua data dan modul.' },
    { id: 'petugas_she', label: 'Petugas SHE', description: 'Menginput inspeksi SHE dan Patrol 5R serta memverifikasi temuan.' },
    { id: 'petugas_apar', label: 'Petugas APAR', description: 'Menginput inspeksi pada area yang ditugaskan, melihat dashboard dan riwayat inspeksi sendiri, serta mengakses peta APAR.' },
    { id: 'supervisor', label: 'Supervisor', description: 'Menginput patroli 5R dan temuan pada area sesuai scope.' },
    { id: 'pic_area', label: 'PIC Area', description: 'Melihat riwayat dan memperbarui temuan pada area yang ditugaskan untuk tiap modul.' }
];
const ROLE_LABELS = Object.fromEntries(ROLE_DEFINITIONS.map(role => [role.id, role.label]));
const CORE_MODULE_IDS = new Set(['apar', 'patrol5r', 'accident', 'users']);
const MODULE_ROLE_ACCESS = {
    peta_apar: ['admin', 'petugas_she', 'petugas_apar'],
    apar: ['petugas_apar', 'petugas_she'],
    // REVISI: halaman master APAR tidak termasuk hak akses Petugas APAR.
    apar_master: ['petugas_she'],
    inspeksi_apar: ['petugas_apar', 'petugas_she'],
    riwayat_apar: ['petugas_apar', 'petugas_she'],
    laporan_apar: ['petugas_she'],
    apar_belum_inspeksi: ['petugas_apar', 'petugas_she'],
    apar_kadaluarsa: ['petugas_apar', 'petugas_she'],
    // REVISI: Item Check hanya dapat dikelola admin.
    itemcheck: [],
    keuangan: [],
    inspeksi_baru_apar: ['petugas_apar'],
    accident: ['petugas_she'],
    area_apar: [],
    patrol5r: ['petugas_she', 'supervisor', 'pic_area'],
    users: [],
    'form-builder': [],
    area_management: []
};
const CUSTOM_MODULE_ROLES = ['petugas_she', 'supervisor'];

function customModuleList(data) {
    return (data && Array.isArray(data.forms) ? data.forms : [])
        .filter(form => form && typeof form.id === 'string' && !CORE_MODULE_IDS.has(form.id));
}

function activeCustomModules(data) {
    return customModuleList(data).filter(form => form.active !== false);
}

function findCustomModule(data, module) {
    return customModuleList(data).find(form => form.id === module) || null;
}

function isModuleAvailable(data, module) {
    if (Object.prototype.hasOwnProperty.call(MODULE_ROLE_ACCESS, module) || module === 'apar_followup') return true;
    const form = findCustomModule(data, module);
    return !!form && form.active !== false;
}

function permissionUser(user, data) {
    const candidate = user || me();
    if (!candidate) return null;
    const db = data || (typeof load === 'function' ? load() : null);
    const stored = db && (db.users || []).find(item => item.nik === candidate.nik);
    const current = stored || candidate;
    const roles = normalizeRoles(current);
    const activeRole = isValidActiveRole(current, candidate.activeRole) ? candidate.activeRole : null;
    const requiresRoleSelection = roleSelectionRequired(current);
    const activeRoles = activeRole === 'inspektur'
        ? roles.filter(role => ['supervisor', 'petugas_apar'].includes(role))
        : activeRole === 'pic_area' ? ['pic_area'] : [];
    return {
        ...current,
        activeRole,
        roles: requiresRoleSelection ? activeRoles : roles,
        scope: current.scope || {}
    };
}

function hasRole(user, role, data) {
    const current = permissionUser(user, data);
    return !!current && current.roles.includes(role);
}

function isAdmin() {
    return hasRole(me(), 'admin');
}

function canExportReports(user, data) {
    return hasRole(user, 'admin', data) || hasRole(user, 'petugas_she', data);
}

function canAccessModule(user, module, data) {
    const current = permissionUser(user, data);
    if (!current) return false;
    const db = data || (typeof load === 'function' ? load() : null);
    if (!isModuleAvailable(db, module)) return false;
    if (current.roles.includes('admin')) return true;

    if (module === 'apar_followup') {
        return current.roles.includes('pic_area') &&
            Object.values(modulePicAssignments(db, 'apar')).includes(current.nik);
    }

    if (Object.prototype.hasOwnProperty.call(MODULE_ROLE_ACCESS, module)) {
        if (MODULE_ROLE_ACCESS[module].some(role => current.roles.includes(role))) return true;
        return module === 'apar' && current.roles.includes('pic_area') &&
            Object.values(modulePicAssignments(db, 'apar')).includes(current.nik);
    }

    const isCustomModule = !!findCustomModule(db, module);
    const hasModuleAccess = Array.isArray(current.moduleIds) && current.moduleIds.includes(module);
    const isAssignedPic = current.roles.includes('pic_area') &&
        Object.values(modulePicAssignments(db, module)).includes(current.nik);
    return !!isCustomModule && (isAssignedPic || hasModuleAccess && CUSTOM_MODULE_ROLES.some(role => current.roles.includes(role)));
}

function modulePicAssignments(data, module) {
    const db = data || (typeof load === 'function' ? load() : null);
    const assignments = db && db.moduleAreaPics && db.moduleAreaPics[module];
    return assignments && typeof assignments === 'object' && !Array.isArray(assignments) ? assignments : {};
}

function assignedModulePicAreas(data, nik) {
    const db = data || (typeof load === 'function' ? load() : null);
    return Object.entries(db && db.moduleAreaPics || {}).flatMap(([module, assignments]) =>
        isModuleAvailable(db, module)
            ? Object.entries(assignments || {}).filter(([, picId]) => picId === nik).map(([areaId]) => ({ module, areaId }))
            : []
    );
}

function canManageModule(user, module, data) {
    const current = permissionUser(user, data);
    if (!current) return false;
    const db = data || (typeof load === 'function' ? load() : null);
    if (!isModuleAvailable(db, module)) return false;
    if (current.roles.includes('admin')) return true;
    if (module === 'apar') {
        return current.roles.includes('petugas_apar');
    }
    if (module === 'patrol5r') return current.roles.includes('petugas_she');
    if (module === 'accident') return current.roles.includes('petugas_she');
    const isCustomModule = !!findCustomModule(db, module);
    return !!isCustomModule && current.roles.includes('petugas_she') && canAccessModule(current, module, db);
}

function canViewData(user, item, module, data) {
    const current = permissionUser(user, data);
    if (!current || !item) return false;
    const db = data || (typeof load === 'function' ? load() : null);
    const inferredModule = module || item.formId || (item.bag ? 'patrol5r' : 'apar');
    if (!isModuleAvailable(db, inferredModule)) return false;
    if (current.roles.includes('admin')) return true;

    const scope = current.scope || {};
    if (inferredModule === 'apar') {
        if (current.roles.includes('petugas_apar')) {
            const inspectionAreaIds = Array.isArray(scope.aparInspectionAreaIds) ? scope.aparInspectionAreaIds : scope.aparAreaIds;
            return Array.isArray(inspectionAreaIds) && inspectionAreaIds.includes(item.areaId);
        }
        if (current.roles.includes('petugas_she')) return Array.isArray(scope.aparAreaIds) && scope.aparAreaIds.includes(item.areaId);
        return current.roles.includes('pic_area') && modulePicAssignments(db, 'apar')[item.areaId] === current.nik;
    }
    if (inferredModule === 'accident') return canAccessModule(current, inferredModule, db);
    const isPatrolModule = inferredModule === 'patrol5r';
    const isCustomModule = !!findCustomModule(db, inferredModule);
    if (!isPatrolModule && !isCustomModule) return false;
    if (isCustomModule && !canAccessModule(current, inferredModule, db)) return false;
    if (current.roles.includes('petugas_she')) return true;
    if (current.roles.includes('supervisor') && Array.isArray(scope.patrolAreaIds) && scope.patrolAreaIds.includes(item.bag)) return true;
    return current.roles.includes('pic_area') && modulePicAssignments(db, inferredModule)[item.bag] === current.nik;
}

function canUpdateFinding(user, finding, data, module) {
    const current = permissionUser(user, data);
    if (!current || !finding) return false;
    const item = finding.x || finding;
    const moduleId = module || item.formId || 'patrol5r';
    const areaId = moduleId === 'apar' ? item.areaId : item.bag;
    return isModuleAvailable(data, moduleId) && canAccessModule(current, moduleId, data) &&
        current.roles.includes('pic_area') && !!areaId && modulePicAssignments(data, moduleId)[areaId] === current.nik;
}

function canVerifyFinding(user, finding, data) {
    const current = permissionUser(user, data);
    if (!current || !finding) return false;
    return current.roles.some(role => ['admin', 'petugas_she'].includes(role));
}

function guardModule(module) {
    if (canAccessModule(me(), module)) return true;
    alert('Akses ditolak');
    location.href = ROOT + 'launcher.html';
    return false;
}

function guardAdmin() {
    if (isAdmin()) return true;
    alert('Akses ditolak');
    location.href = ROOT + 'launcher.html';
    return false;
}
