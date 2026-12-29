/**
 * Migration 008: Employee Lifecycle and Onboarding
 * Creates lifecycle events, onboarding templates/tasks, probation reviews,
 * employment changes, and exit records.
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

  // 1. EMPLOYEE LIFECYCLE EVENTS (High-level chronological history)
  await knex.schema.createTable('employee_lifecycle_events', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    
    table.string('event_type', 50).notNullable(); // hiring, onboarding, probation, confirmation, promotion, transfer, contract_renewal, suspension, resignation, termination, retirement
    table.date('effective_date').notNullable();
    
    table.bigInteger('actor_user_id').unsigned().notNullable();
    table.bigInteger('approval_instance_id').unsigned().nullable();
    
    table.json('details').nullable(); // Event-specific metadata
    table.text('notes').nullable();
    
    table.index(['company_id', 'employee_id', 'effective_date'], 'idx_emp_lifecycle_effective_date');
    table.index(['approval_instance_id']);
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'], 'fk_emp_lifecycle_events_employment_record')
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'actor_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'approval_instance_id'], 'fk_emp_lifecycle_events_approval_instance')
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 2. ONBOARDING TEMPLATES
  await knex.schema.createTable('onboarding_templates', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.text('description').nullable();
    
    table.unique(['company_id', 'code']);
  });

  // 3. ONBOARDING TASKS (Definitions within a template)
  await knex.schema.createTable('onboarding_tasks', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('template_id').unsigned().notNullable();
    table.string('name', 150).notNullable();
    table.text('description').nullable();
    
    table.integer('task_order').unsigned().notNullable();
    
    // Nullable: can be assigned to a specific role, a specific user, or left unassigned
    table.bigInteger('assigned_to_role_id').unsigned().nullable();
    table.bigInteger('assigned_to_user_id').unsigned().nullable();
    
    table.integer('due_days_after_hire').unsigned().nullable();
    
    table.unique(['template_id', 'task_order']);
    
    table.foreign(['company_id', 'template_id'])
      .references(['company_id', 'id'])
      .inTable('onboarding_templates')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'assigned_to_role_id'])
      .references(['company_id', 'id'])
      .inTable('roles')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'assigned_to_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 4. EMPLOYEE ONBOARDING (Execution instance of a template)
  await knex.schema.createTable('employee_onboarding', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    table.bigInteger('template_id').unsigned().notNullable();
    
    table.date('start_date').notNullable();
    
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled'))");
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'])
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'template_id'])
      .references(['company_id', 'id'])
      .inTable('onboarding_templates')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 5. EMPLOYEE ONBOARDING TASKS (Individual task tracking)
  await knex.schema.createTable('employee_onboarding_tasks', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('onboarding_id').unsigned().notNullable();
    table.bigInteger('task_id').unsigned().notNullable();
    
    table.bigInteger('assigned_to_user_id').unsigned().nullable();
    
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'skipped'))");
    
    table.datetime('completed_at').nullable();
    table.bigInteger('completed_by_user_id').unsigned().nullable();
    
    table.text('notes').nullable();
    
    table.unique(['onboarding_id', 'task_id']);
    
    table.foreign(['company_id', 'onboarding_id'])
      .references(['company_id', 'id'])
      .inTable('employee_onboarding')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'task_id'])
      .references(['company_id', 'id'])
      .inTable('onboarding_tasks')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'assigned_to_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'completed_by_user_id'], 'fk_emp_onboarding_tasks_completed_by')
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 6. PROBATION REVIEWS
  await knex.schema.createTable('probation_reviews', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    
    table.date('review_date').notNullable();
    table.bigInteger('reviewer_user_id').unsigned().notNullable();
    
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'passed', 'extended', 'failed'))");
    table.text('comments').nullable();
    
    table.bigInteger('approval_instance_id').unsigned().nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'])
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'reviewer_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'approval_instance_id'])
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 7. EMPLOYMENT CHANGES (Promotions, transfers, contract renewals)
  await knex.schema.createTable('employment_changes', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    
    table.string('change_type', 50).notNullable(); // promotion, transfer, contract_renewal, salary_change
    table.date('effective_date').notNullable();
    
    // JSON allows flexible storage of change parameters (e.g., new branch, department, designation)
    table.json('details').nullable(); 
    table.text('reason').nullable();
    
    table.bigInteger('approval_instance_id').unsigned().nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'])
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'approval_instance_id'])
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 8. EMPLOYEE EXIT RECORDS
  await knex.schema.createTable('employee_exit_records', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    
    table.string('exit_type', 50).notNullable(); // resignation, termination, retirement, contract_end
    table.date('exit_date').notNullable();
    
    table.text('reason').nullable();
    table.boolean('is_eligible_for_rehire').notNullable().defaultTo(false);
    
    table.specificType('clearance_status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (clearance_status IN ('pending', 'in_progress', 'completed'))");
    
    table.bigInteger('approval_instance_id').unsigned().nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'])
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'approval_instance_id'])
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 9. EXIT INTERVIEWS
  await knex.schema.createTable('exit_interviews', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('exit_record_id').unsigned().notNullable();
    
    table.date('interview_date').notNullable();
    table.bigInteger('interviewer_user_id').unsigned().notNullable();
    
    table.json('feedback').nullable(); // Structured feedback or free text
    
    table.foreign(['company_id', 'exit_record_id'])
      .references(['company_id', 'id'])
      .inTable('employee_exit_records')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'interviewer_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });
}

export async function down(knex) {
  const tables = [
    'exit_interviews',
    'employee_exit_records',
    'employment_changes',
    'probation_reviews',
    'employee_onboarding_tasks',
    'employee_onboarding',
    'onboarding_tasks',
    'onboarding_templates',
    'employee_lifecycle_events'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}