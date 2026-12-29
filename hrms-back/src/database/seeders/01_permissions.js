import crypto from 'node:crypto';

/**
 * Repeatable seeder for the global permissions catalogue (SDS Section 3.3 & 10.2).
 * Safe to re-run: preserves existing permissions and inserts any missing ones.
 */
const PERMISSIONS = [
  // Organisation
  { module: 'organisation', action: 'read', code: 'organisation.read', description: 'View company, branches, departments and designations' },
  { module: 'organisation', action: 'manage', code: 'organisation.manage', description: 'Create and update branches, departments, designations and org settings' },

  // Users & Access
  { module: 'users', action: 'read', code: 'users.read', description: 'View user accounts and company memberships' },
  { module: 'users', action: 'manage', code: 'users.manage', description: 'Create, activate, deactivate and assign company memberships' },
  { module: 'roles', action: 'read', code: 'roles.read', description: 'View company roles and permissions' },
  { module: 'roles', action: 'manage', code: 'roles.manage', description: 'Configure company roles and permission assignments' },

  // Employees
  { module: 'employees', action: 'read', code: 'employees.read', description: 'View employee directory and profiles' },
  { module: 'employees', action: 'create', code: 'employees.create', description: 'Create new employee records' },
  { module: 'employees', action: 'update', code: 'employees.update', description: 'Update employee records, employment episodes and assignments' },
  { module: 'employees', action: 'read_sensitive', code: 'employees.read_sensitive', description: 'View restricted fields such as national ID and bank details' },
  { module: 'employees', action: 'read_self', code: 'employees.read_self', description: 'View own employee profile and request corrections' },

  // Documents
  { module: 'documents', action: 'read', code: 'documents.read', description: 'View authorised documents' },
  { module: 'documents', action: 'upload', code: 'documents.upload', description: 'Upload documents' },
  { module: 'documents', action: 'manage', code: 'documents.manage', description: 'Manage document categories and permissions' },

  // Leave
  { module: 'leave', action: 'read', code: 'leave.read', description: 'View leave applications and balances' },
  { module: 'leave', action: 'apply', code: 'leave.apply', description: 'Submit own leave applications' },
  { module: 'leave', action: 'manage', code: 'leave.manage', description: 'Configure leave types, policies, allocations and holidays' },

  // Approvals
  { module: 'approvals', action: 'read', code: 'approvals.read', description: 'View approval requests and history' },
  { module: 'approvals', action: 'act', code: 'approvals.act', description: 'Approve, reject or return assigned workflow tasks' },
  { module: 'approvals', action: 'manage', code: 'approvals.manage', description: 'Configure approval workflows and delegations' },

  // Announcements & Notifications
  { module: 'announcements', action: 'read', code: 'announcements.read', description: 'Read published announcements' },
  { module: 'announcements', action: 'manage', code: 'announcements.manage', description: 'Create, publish and archive announcements' },

  // Reports & Audit
  { module: 'reports', action: 'workforce', code: 'reports.workforce', description: 'View workforce headcount and branch/department reports' },
  { module: 'reports', action: 'leave', code: 'reports.leave', description: 'View leave reports' },
  { module: 'reports', action: 'payroll', code: 'reports.payroll', description: 'View payroll reports' },
  { module: 'audit', action: 'read', code: 'audit.read', description: 'View company audit trail' },

  // Lifecycle, Attendance, Payroll
  { module: 'lifecycle', action: 'manage', code: 'lifecycle.manage', description: 'Manage onboarding, probation, transfers and exits' },
  { module: 'attendance', action: 'record', code: 'attendance.record', description: 'Record own attendance events' },
  { module: 'attendance', action: 'manage', code: 'attendance.manage', description: 'Manage shifts, attendance rules and corrections' },
  { module: 'payroll', action: 'read', code: 'payroll.read', description: 'View own payslips and authorised payroll summaries' },
  { module: 'payroll', action: 'manage', code: 'payroll.manage', description: 'Process, approve and finalise payroll runs' },
];

export async function seed(knex) {
  await knex.transaction(async (trx) => {
    for (const perm of PERMISSIONS) {
      const existing = await trx('permissions').where({ code: perm.code }).first();
      if (!existing) {
        await trx('permissions').insert({
          public_id: crypto.randomUUID(),
          module: perm.module,
          action: perm.action,
          code: perm.code,
          description: perm.description,
        });
      }
    }
  });
}
