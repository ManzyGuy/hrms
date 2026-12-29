import crypto from 'node:crypto';

/**
 * Repeatable Phase 3 defaults: document categories and the default profile
 * correction approval workflow. Safe to re-run.
 */
const EMPLOYMENT_TYPES = [
  { code: 'PERMANENT', name: 'Permanent' },
  { code: 'CONTRACT', name: 'Contract' },
  { code: 'PART_TIME', name: 'Part-time' },
  { code: 'INTERN', name: 'Intern' },
];

const DOCUMENT_CATEGORIES = [
  { code: 'CONTRACT', name: 'Contracts', description: 'Employment contracts and addenda' },
  { code: 'IDENTITY', name: 'Identification', description: 'Identity and national ID copies' },
  { code: 'CERTIFICATE', name: 'Certificates', description: 'Academic and professional certificates' },
  { code: 'POLICY', name: 'Policies', description: 'Signed company policies' },
  { code: 'OTHER', name: 'Other', description: 'Other employee documents' },
];

export async function seed(knex) {
  const companies = await knex('companies').where({ is_active: true }).select('id');

  for (const company of companies) {
    // 0. Employment types
    for (const type of EMPLOYMENT_TYPES) {
      const existing = await knex('employment_types')
        .where({ company_id: company.id, code: type.code })
        .first();
      if (!existing) {
        await knex('employment_types').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          name: type.name,
          code: type.code,
          is_active: true,
        });
      }
    }

    // 1. Document categories
    for (const category of DOCUMENT_CATEGORIES) {
      const existing = await knex('document_categories')
        .where({ company_id: company.id, code: category.code })
        .first();
      if (!existing) {
        await knex('document_categories').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          name: category.name,
          code: category.code,
          description: category.description,
          is_active: true,
        });
      }
    }

    // 2. Default profile correction workflow: one HR review step.
    const existingWorkflow = await knex('approval_workflows')
      .where({ company_id: company.id, code: 'PROFILE_CORRECTION' })
      .first();
    if (!existingWorkflow) {
      const hrRole = await knex('roles')
        .where({ company_id: company.id, code: 'HR_ADMIN', is_active: true })
        .first();

      const [workflowId] = await knex('approval_workflows').insert({
        public_id: crypto.randomUUID(),
        company_id: company.id,
        name: 'Profile correction approval',
        code: 'PROFILE_CORRECTION',
        entity_type: 'profile_correction_request',
        version: 1,
        description: 'Default workflow for employee profile correction requests',
        is_active: true,
      });

      if (hrRole) {
        await knex('approval_workflow_steps').insert({
          public_id: crypto.randomUUID(),
          company_id: company.id,
          workflow_id: workflowId,
          step_order: 1,
          step_name: 'HR review',
          approver_type: 'role',
          approver_role_id: hrRole.id,
          fallback_role_id: hrRole.id,
          timeout_hours: 72,
        });
      }
    }
  }
}
