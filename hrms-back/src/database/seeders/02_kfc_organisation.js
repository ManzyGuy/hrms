import crypto from 'node:crypto';

/**
 * Repeatable initial KFC organisation seeder (SDS Section 17 & 3.2).
 * Seeds Kingdom First Capital Limited, its Lilongwe & Blantyre branches,
 * initial departments, company settings, and standard company-scoped roles.
 * Does NOT invent employees, salary structures, or leave entitlements.
 */
const KFC_COMPANY = {
  name: 'Kingdom First Capital Limited',
  code: 'KFC',
  currency: 'MWK',
  timezone: 'Africa/Blantyre',
};

const KFC_BRANCHES = [
  { code: 'LLW', name: 'Lilongwe', location: 'Area 3, Plot 3/242, Lilongwe' },
  { code: 'BLZ', name: 'Blantyre', location: '17 Moir Road, Kidney Crescent, Kristwick, Blantyre' },
];

const KFC_DEPARTMENTS = [
  { code: 'MGT', name: 'Management' },
  { code: 'OPS', name: 'Operations' },
  { code: 'IT', name: 'Digital Operations and IT' },
  { code: 'FIN', name: 'Finance and Administration' },
  { code: 'HR', name: 'Human Resources' },
];

const STANDARD_ROLES = [
  {
    code: 'SYSTEM_ADMIN',
    name: 'System Administrator',
    description: 'Technical configuration and system administration',
    permissions: ['organisation.read', 'organisation.manage', 'users.read', 'users.manage', 'roles.read', 'roles.manage', 'audit.read'],
  },
  {
    code: 'HR_ADMIN',
    name: 'HR Administrator',
    description: 'Employee and HR administration',
    permissions: [
      'organisation.read', 'organisation.manage',
      'users.read', 'users.manage', 'roles.read',
      'employees.read', 'employees.create', 'employees.update', 'employees.read_sensitive', 'employees.read_self',
      'documents.read', 'documents.upload', 'documents.manage',
      'leave.read', 'leave.apply', 'leave.manage',
      'approvals.read', 'approvals.act', 'approvals.manage',
      'announcements.read', 'announcements.manage',
      'reports.workforce', 'reports.leave', 'audit.read',
      'lifecycle.manage', 'attendance.record', 'attendance.manage',
    ],
  },
  {
    code: 'HR_VIEWER',
    name: 'HR Viewer',
    description: 'Read-only access to authorised HR information',
    permissions: [
      'organisation.read', 'employees.read', 'employees.read_self',
      'documents.read', 'leave.read', 'leave.apply',
      'approvals.read', 'announcements.read',
      'reports.workforce', 'reports.leave', 'attendance.record',
    ],
  },
  {
    code: 'MANAGEMENT',
    name: 'Management',
    description: 'Management-level reporting and authorised approvals',
    permissions: [
      'organisation.read', 'employees.read', 'employees.read_self',
      'documents.read', 'leave.read', 'leave.apply',
      'approvals.read', 'approvals.act',
      'announcements.read', 'reports.workforce', 'reports.leave', 'reports.payroll',
      'attendance.record', 'payroll.read',
    ],
  },
  {
    code: 'LINE_MANAGER',
    name: 'Line Manager',
    description: 'Review and approve assigned employee requests',
    permissions: [
      'organisation.read', 'employees.read', 'employees.read_self',
      'documents.read', 'leave.read', 'leave.apply',
      'approvals.read', 'approvals.act',
      'announcements.read', 'attendance.record', 'payroll.read',
    ],
  },
  {
    code: 'PAYROLL_ADMIN',
    name: 'Payroll Administrator',
    description: 'Payroll preparation and processing',
    permissions: [
      'organisation.read', 'employees.read', 'employees.read_sensitive', 'employees.read_self',
      'documents.read', 'leave.read', 'leave.apply',
      'announcements.read', 'reports.payroll', 'audit.read',
      'attendance.record', 'payroll.read', 'payroll.manage',
    ],
  },
  {
    code: 'EMPLOYEE',
    name: 'Employee',
    description: 'Access personal information and submit requests',
    permissions: [
      'organisation.read', 'employees.read_self',
      'documents.read', 'documents.upload',
      'leave.read', 'leave.apply',
      'announcements.read', 'attendance.record', 'payroll.read',
    ],
  },
];

export async function seed(knex) {
  await knex.transaction(async (trx) => {
    // 1. Company (Kingdom First Capital Limited)
    let company = await trx('companies').where({ code: KFC_COMPANY.code }).first();
    if (!company) {
      const [companyId] = await trx('companies').insert({
        public_id: crypto.randomUUID(),
        name: KFC_COMPANY.name,
        code: KFC_COMPANY.code,
        currency: KFC_COMPANY.currency,
        timezone: KFC_COMPANY.timezone,
        is_active: true,
      });
      company = await trx('companies').where({ id: companyId }).first();
    }

    // 2. Company settings (only create if absent so manual changes are preserved)
    const existingSettings = await trx('company_settings').where({ company_id: company.id }).first();
    if (!existingSettings) {
      await trx('company_settings').insert({
        public_id: crypto.randomUUID(),
        company_id: company.id,
        settings: JSON.stringify({
          employee_number_prefix: 'KFC-EMP-',
          employee_number_padding: 6,
          approval_fallback_role_code: 'HR_ADMIN',
          approval_reminder_working_days: 3,
          approval_escalation_working_days: 5,
        }),
      });
    }

    // 3. Branches
    for (const branch of KFC_BRANCHES) {
      const existing = await trx('branches')
        .where({ company_id: company.id, code: branch.code })
        .first();
      if (!existing) {
        await trx('branches').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          name: branch.name,
          code: branch.code,
          location: branch.location,
          is_active: true,
        });
      }
    }

    // 4. Departments (company-wide: branch_id = null)
    for (const dept of KFC_DEPARTMENTS) {
      const existing = await trx('departments')
        .where({ company_id: company.id, code: dept.code })
        .first();
      if (!existing) {
        await trx('departments').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          name: dept.name,
          code: dept.code,
          branch_id: null,
          is_active: true,
        });
      }
    }

    // 5. Standard company-scoped roles & permission mappings
    const permissionRows = await trx('permissions').select('id', 'code');
    const permissionByCode = new Map(permissionRows.map((p) => [p.code, p.id]));

    for (const roleDef of STANDARD_ROLES) {
      let role = await trx('roles')
        .where({ company_id: company.id, code: roleDef.code })
        .first();

      if (!role) {
        const [roleId] = await trx('roles').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          name: roleDef.name,
          code: roleDef.code,
          description: roleDef.description,
          is_system_role: true,
          is_active: true,
        });
        role = await trx('roles').where({ id: roleId }).first();
      }

      for (const permCode of roleDef.permissions) {
        const permissionId = permissionByCode.get(permCode);
        if (!permissionId) continue;

        await trx('role_permissions')
          .insert({
            public_id: crypto.randomUUID(),
            role_id: role.id,
            permission_id: permissionId,
          })
          .onConflict(['role_id', 'permission_id'])
          .ignore();
      }
    }
  });
}
