import crypto from 'node:crypto';

/**
 * Repeatable Phase 4 defaults: standard leave types and the default leave
 * approval workflow. No leave allocations or entitlements are seeded: those
 * need organisational confirmation (SDS 6 & 17.5). Safe to re-run.
 */
const LEAVE_TYPES = [
  {
    code: 'ANNUAL',
    name: 'Annual Leave',
    is_paid: true,
    allows_negative_balance: false,
    requires_supporting_document: false,
  },
  {
    code: 'SICK',
    name: 'Sick Leave',
    is_paid: true,
    allows_negative_balance: false,
    requires_supporting_document: true,
  },
  {
    code: 'MATERNITY',
    name: 'Maternity Leave',
    is_paid: true,
    allows_negative_balance: false,
    requires_supporting_document: false,
  },
  {
    code: 'UNPAID',
    name: 'Unpaid Leave',
    is_paid: false,
    allows_negative_balance: true,
    requires_supporting_document: false,
  },
];

export async function seed(knex) {
  const companies = await knex('companies').where({ is_active: true }).select('id');

  for (const company of companies) {
    // 1. Leave types
    for (const type of LEAVE_TYPES) {
      // eslint-disable-next-line no-await-in-loop
      const existing = await knex('leave_types')
        .where({ company_id: company.id, code: type.code })
        .first();
      if (!existing) {
        // eslint-disable-next-line no-await-in-loop
        await knex('leave_types').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          name: type.name,
          code: type.code,
          is_paid: type.is_paid,
          allows_negative_balance: type.allows_negative_balance,
          requires_supporting_document: type.requires_supporting_document,
          is_active: true,
        });
      }
    }

    // 2. Default leave approval workflow: line manager step with HR fallback.
    // eslint-disable-next-line no-await-in-loop
    const existingWorkflow = await knex('approval_workflows')
      .where({ company_id: company.id, code: 'LEAVE_APPROVAL' })
      .first();
    if (!existingWorkflow) {
      // eslint-disable-next-line no-await-in-loop
      const hrRole = await knex('roles')
        .where({ company_id: company.id, code: 'HR_ADMIN', is_active: true })
        .first();

      // eslint-disable-next-line no-await-in-loop
      const [workflowId] = await knex('approval_workflows').insert({
        public_id: crypto.randomUUID(),
        company_id: company.id,
        name: 'Leave approval',
        code: 'LEAVE_APPROVAL',
        entity_type: 'leave_application',
        version: 1,
        description: 'Default workflow for leave applications: line manager review, HR fallback',
        is_active: true,
      });

      // eslint-disable-next-line no-await-in-loop
      await knex('approval_workflow_steps').insert({
        public_id: crypto.randomUUID(),
        company_id: company.id,
        workflow_id: workflowId,
        step_order: 1,
        step_name: 'Line manager review',
        approver_type: 'line_manager',
        fallback_role_id: hrRole?.id ?? null,
        timeout_hours: 48,
      });
    }
  }
}
