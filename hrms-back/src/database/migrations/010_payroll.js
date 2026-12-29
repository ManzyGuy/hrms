/**
 * Migration 010: Payroll
 * Creates salary structures, components, payroll periods, runs, entries, 
 * statutory configurations, payslips, and adjustments.
 * Implements database-level immutability triggers for finalised payroll runs.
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

  // 1. SALARY STRUCTURES
  await knex.schema.createTable('salary_structures', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.text('description').nullable();
    
    table.unique(['company_id', 'code']);
  });

  // 2. SALARY COMPONENTS
  await knex.schema.createTable('salary_components', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    
    table.specificType('component_type', "VARCHAR(50) NOT NULL CHECK (component_type IN ('earning', 'allowance', 'deduction', 'statutory'))");
    table.specificType('calculation_method', "VARCHAR(50) NOT NULL CHECK (calculation_method IN ('fixed', 'percentage', 'formula'))");
    
    table.boolean('is_taxable').notNullable().defaultTo(true);
    table.text('description').nullable();
    
    table.unique(['company_id', 'code']);
  });

  // 3. SALARY STRUCTURE COMPONENTS
  await knex.schema.createTable('salary_structure_components', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('structure_id').unsigned().notNullable();
    table.bigInteger('component_id').unsigned().notNullable();
    
    table.boolean('is_mandatory').notNullable().defaultTo(true);
    table.decimal('default_value', 15, 2).nullable();
    table.bigInteger('percentage_base_component_id').unsigned().nullable();
    
    table.unique(['structure_id', 'component_id']);
    
    table.foreign(['company_id', 'structure_id'])
      .references(['company_id', 'id'])
      .inTable('salary_structures')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'component_id'])
      .references(['company_id', 'id'])
      .inTable('salary_components')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 4. EMPLOYEE SALARY ASSIGNMENTS
  await knex.schema.createTable('employee_salary_assignments', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    table.bigInteger('structure_id').unsigned().notNullable();
    
    table.date('effective_from').notNullable();
    table.date('effective_to').nullable();
    
    table.decimal('basic_salary', 15, 2).notNullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'], 'fk_emp_salary_assignments_employment_record')
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'structure_id'])
      .references(['company_id', 'id'])
      .inTable('salary_structures')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');
  });

  await knex.raw(`
    ALTER TABLE employee_salary_assignments
    ADD CONSTRAINT chk_salary_assignment_dates
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
  `);

  // 5. PAYROLL PERIODS
  await knex.schema.createTable('payroll_periods', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    
    table.specificType('period_type', "VARCHAR(50) NOT NULL CHECK (period_type IN ('monthly', 'weekly', 'bi-weekly'))");
    
    table.date('start_date').notNullable();
    table.date('end_date').notNullable();
    table.date('payment_date').notNullable();
    
    table.unique(['company_id', 'code']);
  });

  await knex.raw(`
    ALTER TABLE payroll_periods
    ADD CONSTRAINT chk_payroll_period_dates
    CHECK (end_date >= start_date)
  `);

  // 6. PAYROLL RUNS
  await knex.schema.createTable('payroll_runs', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('period_id').unsigned().notNullable();
    table.string('run_name', 150).notNullable();
    
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_progress', 'pending_approval', 'approved', 'finalised', 'reversed'))");
    
    table.decimal('total_gross', 15, 2).notNullable().defaultTo(0);
    table.decimal('total_deductions', 15, 2).notNullable().defaultTo(0);
    table.decimal('total_net', 15, 2).notNullable().defaultTo(0);
    
    table.bigInteger('created_by_user_id').unsigned().notNullable();
    table.bigInteger('approved_by_user_id').unsigned().nullable();
    table.datetime('finalised_at').nullable();
    
    table.foreign(['company_id', 'period_id'])
      .references(['company_id', 'id'])
      .inTable('payroll_periods')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'created_by_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'approved_by_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');
  });

  // 7. PAYROLL ENTRIES
  await knex.schema.createTable('payroll_entries', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('run_id').unsigned().notNullable();
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();

    table.decimal('gross_pay', 15, 2).notNullable().defaultTo(0);
    table.decimal('total_deductions', 15, 2).notNullable().defaultTo(0);
    table.decimal('net_pay', 15, 2).notNullable().defaultTo(0);

    table.specificType('payment_status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid'))");

    table.foreign(['company_id', 'run_id'])
      .references(['company_id', 'id'])
      .inTable('payroll_runs')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'employment_record_id'])
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');
  });

  // 8. PAYROLL ENTRY COMPONENTS
  await knex.schema.createTable('payroll_entry_components', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('entry_id').unsigned().notNullable();
    table.bigInteger('component_id').unsigned().notNullable();

    // Duplicated for historical accuracy if component type changes later
    table.specificType('component_type', "VARCHAR(50) NOT NULL CHECK (component_type IN ('earning', 'allowance', 'deduction', 'statutory'))");
    table.decimal('amount', 15, 2).notNullable();
    table.text('description').nullable();

    table.foreign(['company_id', 'entry_id'])
      .references(['company_id', 'id'])
      .inTable('payroll_entries')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'component_id'])
      .references(['company_id', 'id'])
      .inTable('salary_components')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');
  });

  // 9. STATUTORY CONFIGURATIONS
  await knex.schema.createTable('statutory_configurations', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();

    table.specificType('rule_type', "VARCHAR(50) NOT NULL CHECK (rule_type IN ('paye', 'pension', 'other'))");
    table.json('configuration').notNullable(); // Stores brackets, rates, formulas

    table.date('effective_from').notNullable();
    table.date('effective_to').nullable();

    table.unique(['company_id', 'code']);
  });

  await knex.raw(`
    ALTER TABLE statutory_configurations
    ADD CONSTRAINT chk_statutory_config_dates
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
  `);

  // 10. PAYSLIPS
  await knex.schema.createTable('payslips', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('entry_id').unsigned().notNullable();
    table.bigInteger('employee_id').unsigned().notNullable();

    table.datetime('generated_at').notNullable().defaultTo(knex.fn.now());
    table.bigInteger('generated_by_user_id').unsigned().nullable();
    table.string('storage_key', 255).notNullable(); // Reference to protected file storage

    table.unique(['entry_id']); // 1:1 with payroll entry

    table.foreign(['company_id', 'entry_id'])
      .references(['company_id', 'id'])
      .inTable('payroll_entries')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');

    table.foreign(['company_id', 'generated_by_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');
  });

  // 11. PAYROLL ADJUSTMENTS
  await knex.schema.createTable('payroll_adjustments', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('run_id').unsigned().notNullable();
    table.bigInteger('employee_id').unsigned().notNullable();
    
    table.string('adjustment_type', 50).notNullable();
    table.decimal('amount', 15, 2).notNullable();
    table.text('reason').notNullable();
    
    table.bigInteger('approval_instance_id').unsigned().nullable();
    
    table.foreign(['company_id', 'run_id'])
      .references(['company_id', 'id'])
      .inTable('payroll_runs')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'approval_instance_id'])
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('RESTRICT');
  });

  // 12. IMMUTABILITY TRIGGERS (SDS Section 10.7)
  // Physically prevent INSERT, UPDATE, or DELETE on finalised payroll records.
  const triggers = [
    `CREATE TRIGGER trg_payroll_runs_before_update BEFORE UPDATE ON payroll_runs FOR EACH ROW BEGIN IF OLD.status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot modify a finalised payroll run'; END IF; END`,
    `CREATE TRIGGER trg_payroll_runs_before_delete BEFORE DELETE ON payroll_runs FOR EACH ROW BEGIN IF OLD.status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot delete a finalised payroll run'; END IF; END`,

    `CREATE TRIGGER trg_payroll_entries_before_insert BEFORE INSERT ON payroll_entries FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT status INTO run_status FROM payroll_runs WHERE id = NEW.run_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot insert entries into a finalised payroll run'; END IF; END`,
    `CREATE TRIGGER trg_payroll_entries_before_update BEFORE UPDATE ON payroll_entries FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT status INTO run_status FROM payroll_runs WHERE id = NEW.run_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot modify entries of a finalised payroll run'; END IF; END`,
    `CREATE TRIGGER trg_payroll_entries_before_delete BEFORE DELETE ON payroll_entries FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT status INTO run_status FROM payroll_runs WHERE id = OLD.run_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot delete entries of a finalised payroll run'; END IF; END`,

    `CREATE TRIGGER trg_payroll_entry_components_before_insert BEFORE INSERT ON payroll_entry_components FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT pr.status INTO run_status FROM payroll_runs pr JOIN payroll_entries pe ON pr.id = pe.run_id WHERE pe.id = NEW.entry_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot insert components into a finalised payroll run'; END IF; END`,
    `CREATE TRIGGER trg_payroll_entry_components_before_update BEFORE UPDATE ON payroll_entry_components FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT pr.status INTO run_status FROM payroll_runs pr JOIN payroll_entries pe ON pr.id = pe.run_id WHERE pe.id = NEW.entry_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot modify components of a finalised payroll run'; END IF; END`,
    `CREATE TRIGGER trg_payroll_entry_components_before_delete BEFORE DELETE ON payroll_entry_components FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT pr.status INTO run_status FROM payroll_runs pr JOIN payroll_entries pe ON pr.id = pe.run_id WHERE pe.id = OLD.entry_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot delete components of a finalised payroll run'; END IF; END`,

    `CREATE TRIGGER trg_payslips_before_update BEFORE UPDATE ON payslips FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT pr.status INTO run_status FROM payroll_runs pr JOIN payroll_entries pe ON pr.id = pe.run_id WHERE pe.id = NEW.entry_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot modify payslips of a finalised payroll run'; END IF; END`,
    `CREATE TRIGGER trg_payslips_before_delete BEFORE DELETE ON payslips FOR EACH ROW BEGIN DECLARE run_status VARCHAR(50); SELECT pr.status INTO run_status FROM payroll_runs pr JOIN payroll_entries pe ON pr.id = pe.run_id WHERE pe.id = OLD.entry_id; IF run_status = 'finalised' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot delete payslips of a finalised payroll run'; END IF; END`
  ];

  for (const sql of triggers) {
    await knex.raw(sql);
  }
}

export async function down(knex) {
  // 1. Drop triggers first
  const triggerNames = [
    'trg_payslips_before_delete',
    'trg_payslips_before_update',
    'trg_payroll_entry_components_before_delete',
    'trg_payroll_entry_components_before_update',
    'trg_payroll_entry_components_before_insert',
    'trg_payroll_entries_before_delete',
    'trg_payroll_entries_before_update',
    'trg_payroll_entries_before_insert',
    'trg_payroll_runs_before_delete',
    'trg_payroll_runs_before_update'
  ];

  for (const name of triggerNames) {
    await knex.raw(`DROP TRIGGER IF EXISTS ${name}`);
  }

  // 2. Drop tables in reverse order
  const tables = [
    'payroll_adjustments',
    'payslips',
    'statutory_configurations',
    'payroll_entry_components',
    'payroll_entries',
    'payroll_runs',
    'payroll_periods',
    'employee_salary_assignments',
    'salary_structure_components',
    'salary_components',
    'salary_structures'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}