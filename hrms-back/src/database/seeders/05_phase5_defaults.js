import crypto from 'node:crypto';

const WORKFLOWS = [
  {
    code: 'EMPLOYMENT_CHANGE',
    name: 'Employment change approval',
    entity_type: 'employment_change',
    description: 'Default workflow for promotions, transfers and contract changes: HR review',
    step: { step_name: 'HR review', approver_type: 'role', role_code: 'HR_ADMIN', timeout_hours: 72 },
  },
  {
    code: 'EMPLOYEE_EXIT',
    name: 'Employee exit approval',
    entity_type: 'employee_exit',
    description: 'Default workflow for resignation and termination: HR review',
    step: { step_name: 'HR review', approver_type: 'role', role_code: 'HR_ADMIN', timeout_hours: 72 },
  },
  {
    code: 'PROBATION_REVIEW',
    name: 'Probation review approval',
    entity_type: 'probation_review',
    description: 'Default workflow for probation reviews: HR review',
    step: { step_name: 'HR review', approver_type: 'role', role_code: 'HR_ADMIN', timeout_hours: 72 },
  },
];

export async function seed(knex) {
  const companies = await knex('companies').where({ is_active: true }).select('id');

  for (const company of companies) {
    for (const wf of WORKFLOWS) {
      // eslint-disable-next-line no-await-in-loop
      const existing = await knex('approval_workflows')
        .where({ company_id: company.id, code: wf.code })
        .first();
      if (existing) continue;

      // eslint-disable-next-line no-await-in-loop
      const role = await knex('roles')
        .where({ company_id: company.id, code: wf.step.role_code, is_active: true })
        .first();

      // eslint-disable-next-line no-await-in-loop
      const [workflowId] = await knex('approval_workflows').insert({
        public_id: crypto.randomUUID(),
        company_id: company.id,
        name: wf.name,
        code: wf.code,
        entity_type: wf.entity_type,
        version: 1,
        description: wf.description,
        is_active: true,
      });

      // eslint-disable-next-line no-await-in-loop
      await knex('approval_workflow_steps').insert({
        public_id: crypto.randomUUID(),
        company_id: company.id,
        workflow_id: workflowId,
        step_order: 1,
        step_name: wf.step.step_name,
        approver_type: wf.step.approver_type,
        approver_role_id: role?.id ?? null,
        fallback_role_id: role?.id ?? null,
        timeout_hours: wf.step.timeout_hours,
      });
    }
  }
}
