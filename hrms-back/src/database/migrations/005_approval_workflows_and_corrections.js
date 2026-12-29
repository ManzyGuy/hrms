/**
 * Migration 005: Approval Workflows and Correction Requests
 * Creates the reusable approval engine and the employee correction request module.
 * Enforces multi-tenancy and user-membership via composite foreign keys.
 */

export async function up(knex) {
  // Helper to add standard company-scoped base columns
  const addCompanyScopedBase = (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    table.bigInteger('company_id').unsigned().notNullable();
    table.unique(['company_id', 'id']); // For composite FKs
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.boolean('is_active').notNullable().defaultTo(true);
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
  };

  // 1. APPROVAL WORKFLOWS (Versioned definitions)
  await knex.schema.createTable('approval_workflows', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable(); // e.g., 'LEAVE_APPROVAL', 'PROFILE_CORRECTION'
    table.string('entity_type', 50).notNullable(); // e.g., 'leave_application', 'employee_correction_request'
    table.integer('version').unsigned().notNullable().defaultTo(1);
    table.text('description').nullable();
    
    // A company can only have one active version of a specific workflow code at a time
    table.unique(['company_id', 'code', 'version']);
    table.index(['company_id', 'entity_type', 'is_active']);
  });

  // 2. APPROVAL WORKFLOW STEPS
  await knex.schema.createTable('approval_workflow_steps', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('workflow_id').unsigned().notNullable();
    table.integer('step_order').unsigned().notNullable();
    table.string('step_name', 100).notNullable();
    
    table.string('approver_type', 50).notNullable(); // 'role', 'line_manager', 'named_user'
    
    // Nullable based on approver_type
    table.bigInteger('approver_role_id').unsigned().nullable();
    table.bigInteger('approver_user_id').unsigned().nullable();
    table.bigInteger('fallback_role_id').unsigned().nullable();
    
    table.integer('timeout_hours').unsigned().nullable();
    table.bigInteger('escalation_role_id').unsigned().nullable();
    
    table.unique(['workflow_id', 'step_order']);
    
    // Composite FK to workflows
    table.foreign(['company_id', 'workflow_id'])
      .references(['company_id', 'id'])
      .inTable('approval_workflows')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    // Composite FKs to roles (ensures roles belong to this company)
    table.foreign(['company_id', 'approver_role_id'])
      .references(['company_id', 'id'])
      .inTable('roles')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'fallback_role_id'])
      .references(['company_id', 'id'])
      .inTable('roles')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'escalation_role_id'])
      .references(['company_id', 'id'])
      .inTable('roles')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // Composite FK to company_memberships (ensures named approver is a member of this company)
    table.foreign(['company_id', 'approver_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 3. APPROVAL INSTANCES (Executions)
  await knex.schema.createTable('approval_instances', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('workflow_id').unsigned().notNullable();
    
    // Polymorphic link to the target entity (e.g., leave_application, employee_correction_request)
    table.string('entity_type', 50).notNullable();
    table.bigInteger('entity_id').unsigned().notNullable(); // Internal ID of the target entity
    
    table.bigInteger('requested_by_user_id').unsigned().notNullable();

    table.bigInteger('current_step_id').unsigned().nullable();
    table.integer('cycle_no').unsigned().notNullable().defaultTo(1);
    table.datetime('due_at').nullable();
    
    // Indexes for efficient querying of pending approvals and entity lookups
    table.index(['entity_type', 'entity_id']);
    table.index(['company_id', 'status', 'requested_by_user_id']);
    
    // Composite FK to workflows
    table.foreign(['company_id', 'workflow_id'])
      .references(['company_id', 'id'])
      .inTable('approval_workflows')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // Composite FK to steps
    table.foreign(['company_id', 'current_step_id'])
      .references(['company_id', 'id'])
      .inTable('approval_workflow_steps')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // Composite FK to company_memberships for requester
    table.foreign(['company_id', 'requested_by_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // CHECK constraint for status
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'returned', 'approved', 'rejected', 'cancelled'))");
  });

  // 4. APPROVAL ACTIONS (Strictly append-only decisions)
  await knex.schema.createTable('approval_actions', (table) => {
    table.bigIncrements('id').primary();
    // Note: No public_id. Actions are internal historical records.
    
    table.bigInteger('company_id').unsigned().notNullable();
    table.bigInteger('instance_id').unsigned().notNullable();
    table.bigInteger('step_id').unsigned().nullable(); // Null for initial submission
    
    table.bigInteger('actor_user_id').unsigned().notNullable();
    
    table.string('action', 50).notNullable(); // submitted, approved, rejected, returned, escalated, delegated, cancelled
    table.text('comments').nullable();
    
    table.datetime('acted_at').notNullable().defaultTo(knex.fn.now());
    // Note: No updated_at column. This table is append-only.
    
    table.index(['instance_id']);
    table.index(['actor_user_id']);
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign('instance_id')
      .references('id')
      .inTable('approval_instances')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'step_id'])
      .references(['company_id', 'id'])
      .inTable('approval_workflow_steps')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // Composite FK to company_memberships for actor
    table.foreign(['company_id', 'actor_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 5. APPROVAL DELEGATIONS
  await knex.schema.createTable('approval_delegations', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('delegator_user_id').unsigned().notNullable();
    table.bigInteger('delegate_user_id').unsigned().notNullable();
    
    // Nullable workflow_id means delegation applies to ALL workflows for the delegator
    table.bigInteger('workflow_id').unsigned().nullable();
    
    table.date('start_date').notNullable();
    table.date('end_date').notNullable();
    
    table.index(['company_id', 'delegator_user_id', 'start_date', 'end_date'], 'idx_approval_delegations_scope');
    
    // Composite FKs to company_memberships
    table.foreign(['company_id', 'delegator_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'delegate_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'workflow_id'])
      .references(['company_id', 'id'])
      .inTable('approval_workflows')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  await knex.raw(`
    ALTER TABLE approval_delegations
    ADD CONSTRAINT chk_approval_delegations_dates
    CHECK (end_date >= start_date)
  `);

  // 5b. APPROVAL TASKS (Resolved approvers and stage state per SDS 12.1)
  await knex.schema.createTable('approval_tasks', (table) => {
    addCompanyScopedBase(table);

    table.bigInteger('instance_id').unsigned().notNullable();
    table.bigInteger('step_id').unsigned().notNullable();

    table.bigInteger('assigned_user_id').unsigned().nullable();
    table.bigInteger('assigned_role_id').unsigned().nullable();
    table.bigInteger('delegated_from_user_id').unsigned().nullable();

    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'returned', 'reassigned', 'escalated', 'blocked', 'cancelled'))");

    table.datetime('due_at').nullable();
    table.datetime('reminded_at').nullable();
    table.datetime('escalated_at').nullable();
    table.datetime('acted_at').nullable();

    table.index(['company_id', 'status', 'assigned_user_id']);
    table.index(['company_id', 'status', 'assigned_role_id']);

    table.foreign(['company_id', 'instance_id'])
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');

    table.foreign(['company_id', 'step_id'])
      .references(['company_id', 'id'])
      .inTable('approval_workflow_steps')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');

    table.foreign(['company_id', 'assigned_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');

    table.foreign(['company_id', 'assigned_role_id'])
      .references(['company_id', 'id'])
      .inTable('roles')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');

    table.foreign(['company_id', 'delegated_from_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 6. PROFILE CORRECTION REQUESTS (FR-EMP-009, FR-EMP-010, SDS 16.6)
  await knex.schema.createTable('profile_correction_requests', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('requested_by_user_id').unsigned().notNullable();
    
    // 1:1 relationship with the approval instance governing this request
    table.bigInteger('approval_instance_id').unsigned().notNullable().unique();
    
    table.string('field_name', 100).notNullable(); // e.g., 'date_of_birth', 'bank_account_number'
    table.text('current_value').nullable(); // JSON or string representation
    table.text('proposed_value').notNullable(); // JSON or string representation
    table.text('reason').notNullable();
    
    // Denormalized status for easier querying, kept in sync with approval_instance by the service layer
    table.string('status', 50).notNullable().defaultTo('pending'); 
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'requested_by_user_id'], 'fk_profile_corr_requests_requester')
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign('approval_instance_id')
      .references('id')
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });
}

export async function down(knex) {
  const tables = [
    'profile_correction_requests',
    'approval_tasks',
    'approval_delegations',
    'approval_actions',
    'approval_instances',
    'approval_workflow_steps',
    'approval_workflows'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}