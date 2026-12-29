/**
 * Migration 003: Employee Management
 * Creates employee identities, employment records, effective-dated assignments,
 * and related personal/banking data. Enforces multi-tenancy via composite keys.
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

  // 1. EMPLOYEES (Core identity within a company)
  await knex.schema.createTable('employees', (table) => {
    addCompanyScopedBase(table);
    
    table.string('employee_number', 30).notNullable();
    table.string('first_name', 100).notNullable();
    table.string('middle_name', 100).nullable();
    table.string('last_name', 100).notNullable();
    
    table.date('date_of_birth').nullable();
    table.string('gender', 30).nullable();
    table.string('marital_status', 30).nullable();
    table.string('nationality', 100).nullable();
    
    // Encrypted National ID fields
    table.binary('national_id_encrypted', 255).nullable();
    table.string('national_id_key_id', 50).nullable();
    table.specificType('national_id_blind_index', 'CHAR(64)').nullable(); // HMAC-SHA-256 for exact match
    
    // Deferred FK: profile_photo_id references documents (added in Migration 004)
    table.bigInteger('profile_photo_id').unsigned().nullable();
    
    table.unique(['company_id', 'employee_number']);
    table.unique(['company_id', 'national_id_blind_index']);
  });

  // 2. EMPLOYEE ACCOUNTS (Links employee identity to user login)
  await knex.schema.createTable('employee_accounts', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('company_id').unsigned().notNullable();
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('user_id').unsigned().notNullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    
    table.unique(['employee_id']); // 1:1 relationship per employee
    table.unique(['company_id', 'user_id']); // At most one employee record per user per company (SDS 10.3)

    // Composite FK ensures employee belongs to this company
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');

    // Composite FK ensures user holds a membership in this company (SDS 16.4)
    table.foreign(['company_id', 'user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 3. EMPLOYEE CONTACTS
  await knex.schema.createTable('employee_contacts', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('contact_type', 50).notNullable(); // 'phone', 'email'
    table.string('value', 255).notNullable();
    table.boolean('is_primary').notNullable().defaultTo(false);
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 4. EMPLOYEE ADDRESSES
  await knex.schema.createTable('employee_addresses', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('address_type', 50).notNullable(); // 'residential', 'postal'
    table.string('address_line1', 255).notNullable();
    table.string('address_line2', 255).nullable();
    table.string('city', 100).nullable();
    table.string('state', 100).nullable();
    table.string('postal_code', 50).nullable();
    table.string('country', 100).notNullable().defaultTo('Malawi');
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 5. EMERGENCY CONTACTS
  await knex.schema.createTable('emergency_contacts', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('full_name', 150).notNullable();
    table.string('relationship', 100).nullable();
    table.string('phone', 50).nullable();
    table.string('email', 255).nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 6. EMPLOYEE BANK ACCOUNTS
  await knex.schema.createTable('employee_bank_accounts', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('bank_name', 100).notNullable();
    table.string('branch_name', 100).nullable();
    table.string('account_name', 150).notNullable();
    
    // Encrypted account number fields (SDS 15.2)
    table.binary('account_number_encrypted', 255).notNullable();
    table.string('account_number_key_id', 50).notNullable();
    table.specificType('account_number_blind_index', 'CHAR(64)').notNullable();
    table.specificType('account_number_last4', 'CHAR(4)').notNullable();
    
    table.boolean('is_primary').notNullable().defaultTo(false);
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 7. EMPLOYMENT RECORDS (Episodes/Contracts)
  await knex.schema.createTable('employment_records', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_type_id').unsigned().notNullable();
    
    table.date('start_date').notNullable();
    table.date('end_date').nullable(); // NULL means open-ended
    table.date('probation_start_date').nullable();
    table.date('probation_end_date').nullable();
    table.date('confirmation_date').nullable();
    table.string('contract_reference', 100).nullable();
    table.string('employment_status', 50).notNullable().defaultTo('active');
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_type_id'])
      .references(['company_id', 'id'])
      .inTable('employment_types')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 8. EMPLOYEE ASSIGNMENTS (Effective-dated organisational roles)
  await knex.schema.createTable('employee_assignments', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    
    table.bigInteger('branch_id').unsigned().nullable();
    table.bigInteger('department_id').unsigned().nullable();
    table.bigInteger('designation_id').unsigned().nullable();
    table.bigInteger('grade_id').unsigned().nullable();
    
    table.boolean('is_primary').notNullable().defaultTo(true);
    table.bigInteger('reports_to_employee_id').unsigned().nullable();
    
    table.date('effective_from').notNullable();
    table.date('effective_to').nullable(); // Inclusive, NULL = open-ended
    
    table.string('assignment_status', 50).notNullable().defaultTo('active');
    table.text('change_reason').nullable();
    
    // Composite Foreign Keys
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
      
    table.foreign(['company_id', 'branch_id'])
      .references(['company_id', 'id'])
      .inTable('branches')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'department_id'])
      .references(['company_id', 'id'])
      .inTable('departments')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'designation_id'])
      .references(['company_id', 'id'])
      .inTable('designations')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'grade_id'])
      .references(['company_id', 'id'])
      .inTable('grades')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // Self-referencing composite FK for reporting line
    table.foreign(['company_id', 'reports_to_employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // Raw SQL for MariaDB Generated Column & Unique Index (Section 10.3)
  // This enforces: "At most one open primary assignment per employment episode"
  await knex.raw(`
    ALTER TABLE employee_assignments
    ADD COLUMN open_primary_key INT GENERATED ALWAYS AS (
      CASE WHEN is_primary = 1 AND effective_to IS NULL THEN 1 ELSE NULL END
    ) VIRTUAL
  `);
  
  await knex.raw(`
    ALTER TABLE employee_assignments
    ADD UNIQUE INDEX idx_single_open_primary (employment_record_id, open_primary_key)
  `);

  // Raw SQL for CHECK constraint on date ranges
  await knex.raw(`
    ALTER TABLE employee_assignments
    ADD CONSTRAINT chk_effective_dates 
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
  `);

  // 9. EMPLOYEE DEPENDANTS
  await knex.schema.createTable('employee_dependants', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('full_name', 150).notNullable();
    table.string('relationship', 100).nullable();
    table.date('date_of_birth').nullable();
    table.string('gender', 30).nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 10. EMPLOYEE QUALIFICATIONS
  await knex.schema.createTable('employee_qualifications', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('qualification_type', 100).notNullable();
    table.string('institution', 200).nullable();
    table.integer('year_of_completion').unsigned().nullable();
    table.string('certificate_reference', 100).nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 11. EMPLOYEE EXPERIENCES
  await knex.schema.createTable('employee_experiences', (table) => {
    addCompanyScopedBase(table);
    table.bigInteger('employee_id').unsigned().notNullable();
    table.string('company_name', 200).notNullable();
    table.string('job_title', 150).notNullable();
    table.date('start_date').notNullable();
    table.date('end_date').nullable();
    table.text('responsibilities').nullable();
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });
}

export async function down(knex) {
  const tables = [
    'employee_experiences',
    'employee_qualifications',
    'employee_dependants',
    'employee_assignments',
    'employment_records',
    'employee_bank_accounts',
    'emergency_contacts',
    'employee_addresses',
    'employee_contacts',
    'employee_accounts',
    'employees'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}