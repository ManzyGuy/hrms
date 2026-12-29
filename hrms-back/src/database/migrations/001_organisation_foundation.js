/**
 * Migration 001: Organisation Foundation and Shared Infrastructure
 * Creates the root company table and core organisational structures.
 * Enforces multi-tenancy via composite unique keys (company_id, id).
 */

export async function up(knex) {
  // 1. COMPANIES (Root entity, no company_id)
  await knex.schema.createTable('companies', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.string('name', 150).notNullable();
    table.string('code', 50).unique().notNullable();
    table.text('registration_info').nullable();
    table.text('address').nullable();
    table.json('contact_details').nullable();
    
    table.string('currency', 10).notNullable().defaultTo('MWK');
    table.string('timezone', 50).notNullable().defaultTo('Africa/Blantyre');
    
    table.boolean('is_active').notNullable().defaultTo(true);
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  // Helper function to add standard company-scoped columns and constraints
  const addCompanyScopedBase = (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    table.bigInteger('company_id').unsigned().notNullable();
    
    // Composite unique key for child-table referencing (Section 9.3)
    table.unique(['company_id', 'id']); 
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.boolean('is_active').notNullable().defaultTo(true);
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
  };

  // 2. BRANCHES
  await knex.schema.createTable('branches', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.string('location', 255).nullable();
    
    // Branch codes must be unique within a company
    table.unique(['company_id', 'code']);
  });

  // 3. DEPARTMENTS
  await knex.schema.createTable('departments', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    
    // Nullable branch_id allows company-wide departments (Section 10.1)
    table.bigInteger('branch_id').unsigned().nullable(); 
    
    table.unique(['company_id', 'code']);
    
    // Composite foreign key to branches (RESTRICT because company_id is NOT NULL)
    table.foreign(['company_id', 'branch_id'])
      .references(['company_id', 'id'])
      .inTable('branches')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 4. DESIGNATIONS
  await knex.schema.createTable('designations', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    
    table.unique(['company_id', 'code']);
  });

  // 5. EMPLOYMENT TYPES
  await knex.schema.createTable('employment_types', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    
    table.unique(['company_id', 'code']);
  });

  // 6. GRADES
  await knex.schema.createTable('grades', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.integer('level').unsigned().nullable(); // Useful for sorting/hierarchy
    
    table.unique(['company_id', 'code']);
  });

  // 7. WORK LOCATIONS
  await knex.schema.createTable('work_locations', (table) => {
    addCompanyScopedBase(table);
    table.string('name', 100).notNullable();
    table.text('address').nullable();
  });

  // 8. COMPANY SETTINGS
  await knex.schema.createTable('company_settings', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    table.bigInteger('company_id').unsigned().notNullable().unique(); // 1:1 relationship
    
    table.json('settings').notNullable().defaultTo('{}');
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 9. SYSTEM SETTINGS (Global, not company-scoped)
  await knex.schema.createTable('system_settings', (table) => {
    table.bigIncrements('id').primary();
    table.string('key', 100).unique().notNullable();
    table.text('value').nullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  // 10. SCHEDULED JOBS (Global infrastructure)
  await knex.schema.createTable('scheduled_jobs', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.string('job_name', 100).unique().notNullable();
    table.string('cron_expression', 50).notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    
    table.datetime('last_run_at').nullable();
    table.datetime('next_run_at').nullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  // Drop in reverse order to respect foreign key dependencies
  const tables = [
    'scheduled_jobs',
    'system_settings',
    'company_settings',
    'work_locations',
    'grades',
    'employment_types',
    'designations',
    'departments',
    'branches',
    'companies'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}