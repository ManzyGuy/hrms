/**
 * Migration 006: Leave Management
 * Creates leave types, policies, allocations, applications, the append-only 
 * leave ledger, public holidays, and blackout periods.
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

  // 1. LEAVE TYPES
  await knex.schema.createTable('leave_types', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    
    table.boolean('is_paid').notNullable().defaultTo(true);
    table.boolean('allows_negative_balance').notNullable().defaultTo(false);
    table.boolean('requires_supporting_document').notNullable().defaultTo(false);
    
    table.unique(['company_id', 'code']);
  });

  // 2. LEAVE POLICIES
  await knex.schema.createTable('leave_policies', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.text('description').nullable();
    
    table.unique(['company_id', 'code']);
  });

  // 3. LEAVE POLICY ENTITLEMENTS
  await knex.schema.createTable('leave_policy_entitlements', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('leave_policy_id').unsigned().notNullable();
    table.bigInteger('leave_type_id').unsigned().notNullable();
    
    table.decimal('entitlement_days', 5, 2).notNullable();
    table.string('accrual_type', 50).notNullable().defaultTo('upfront'); // upfront, monthly, none
    table.decimal('accrual_rate', 5, 2).nullable(); // Days per period if accrual_type is monthly
    table.decimal('max_carry_forward_days', 5, 2).notNullable().defaultTo(0);
    table.integer('carry_forward_expiry_months').unsigned().nullable();
    
    table.unique(['leave_policy_id', 'leave_type_id']);
    
    table.foreign(['company_id', 'leave_policy_id'])
      .references(['company_id', 'id'])
      .inTable('leave_policies')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'leave_type_id'])
      .references(['company_id', 'id'])
      .inTable('leave_types')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 4. EMPLOYEE LEAVE ALLOCATIONS
  await knex.schema.createTable('employee_leave_allocations', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('leave_type_id').unsigned().notNullable();
    table.bigInteger('leave_policy_entitlement_id').unsigned().nullable(); // Null if manually allocated
    
    table.date('cycle_start_date').notNullable();
    table.date('cycle_end_date').notNullable();
    
    // Prevent duplicate allocations for the same employee, type, and cycle
    table.unique(['employee_id', 'leave_type_id', 'cycle_start_date'], 'uq_emp_leave_alloc_type_cycle');
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'leave_type_id'])
      .references(['company_id', 'id'])
      .inTable('leave_types')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'leave_policy_entitlement_id'], 'fk_emp_leave_alloc_entitlement')
      .references(['company_id', 'id'])
      .inTable('leave_policy_entitlements')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  await knex.raw(`
    ALTER TABLE employee_leave_allocations
    ADD CONSTRAINT chk_leave_allocation_dates
    CHECK (cycle_end_date >= cycle_start_date)
  `);

  // 5. LEAVE APPLICATIONS
  await knex.schema.createTable('leave_applications', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('leave_type_id').unsigned().notNullable();
    
    // 1:1 relationship with the approval instance governing this application
    table.bigInteger('approval_instance_id').unsigned().notNullable().unique();
    
    table.date('start_date').notNullable();
    table.date('end_date').notNullable();
    
    // Half-day support
    table.specificType('start_day_type', "VARCHAR(20) NOT NULL DEFAULT 'full' CHECK (start_day_type IN ('full', 'first_half', 'second_half'))");
    table.specificType('end_day_type', "VARCHAR(20) NOT NULL DEFAULT 'full' CHECK (end_day_type IN ('full', 'first_half', 'second_half'))");
    
    table.decimal('total_days', 5, 2).notNullable();
    table.text('reason').nullable();
    
    table.bigInteger('covering_employee_id').unsigned().nullable();
    
    // Denormalized status for easier querying, kept in sync with approval_instance
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'returned', 'cancelled'))");
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'leave_type_id'])
      .references(['company_id', 'id'])
      .inTable('leave_types')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'covering_employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    // Composite FK to approval_instances
    table.foreign(['company_id', 'approval_instance_id'])
      .references(['company_id', 'id'])
      .inTable('approval_instances')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  await knex.raw(`
    ALTER TABLE leave_applications
    ADD CONSTRAINT chk_leave_application_dates
    CHECK (end_date >= start_date)
  `);

  // 6. LEAVE TRANSACTIONS (Strictly append-only ledger)
  await knex.schema.createTable('leave_transactions', (table) => {
    table.bigIncrements('id').primary();
    // Note: No public_id. Ledger entries are internal historical records.
    
    table.bigInteger('company_id').unsigned().notNullable();
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('leave_allocation_id').unsigned().nullable();
    table.bigInteger('leave_application_id').unsigned().nullable();
    
    table.specificType('transaction_type', "VARCHAR(50) NOT NULL CHECK (transaction_type IN ('allocation', 'accrual', 'carry_forward', 'hold', 'hold_release', 'usage', 'adjustment', 'reversal', 'expiry', 'encashment'))");
    
    table.date('transaction_date').notNullable();
    
    // Signed decimal: positive for credits, negative for debits
    table.decimal('days', 6, 2).notNullable(); 
    
    // Running balance for performance/audit (source of truth is still the SUM of all transactions)
    table.decimal('balance_after', 6, 2).notNullable();
    
    table.string('reference_type', 50).nullable(); // e.g., 'leave_application', 'manual_adjustment'
    table.bigInteger('reference_id').unsigned().nullable();
    
    table.text('comments').nullable();
    table.string('idempotency_key', 100).nullable();
    table.bigInteger('created_by_user_id').unsigned().nullable(); // Null for automated system accruals

    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    // Note: No updated_at column. This table is append-only.

    // Indexes for efficient balance calculation and ledger queries
    table.unique(['company_id', 'idempotency_key']);
    table.index(['company_id', 'employee_id', 'leave_allocation_id'], 'idx_leave_transactions_allocation');
    table.index(['transaction_date']);
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'leave_allocation_id'])
      .references(['company_id', 'id'])
      .inTable('employee_leave_allocations')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'leave_application_id'])
      .references(['company_id', 'id'])
      .inTable('leave_applications')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign('created_by_user_id')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL')
      .onUpdate('CASCADE');
  });

  // 6b. LEAVE BALANCES (Cached balance updated in same transaction as ledger per SDS 10.5)
  await knex.schema.createTable('leave_balances', (table) => {
    addCompanyScopedBase(table);

    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('leave_type_id').unsigned().notNullable();
    table.bigInteger('leave_allocation_id').unsigned().nullable();

    table.date('cycle_start_date').notNullable();
    table.date('cycle_end_date').notNullable();

    table.decimal('allocated_days', 6, 2).notNullable().defaultTo(0);
    table.decimal('accrued_days', 6, 2).notNullable().defaultTo(0);
    table.decimal('carried_forward_days', 6, 2).notNullable().defaultTo(0);
    table.decimal('pending_days', 6, 2).notNullable().defaultTo(0);
    table.decimal('taken_days', 6, 2).notNullable().defaultTo(0);
    table.decimal('available_days', 6, 2).notNullable().defaultTo(0);

    table.unique(['company_id', 'employee_id', 'leave_type_id', 'cycle_start_date'], 'uq_leave_balances_employee_type_cycle');

    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');

    table.foreign(['company_id', 'leave_type_id'])
      .references(['company_id', 'id'])
      .inTable('leave_types')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');

    table.foreign(['company_id', 'leave_allocation_id'])
      .references(['company_id', 'id'])
      .inTable('employee_leave_allocations')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 7. PUBLIC HOLIDAYS
  await knex.schema.createTable('public_holidays', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.date('holiday_date').notNullable();
    table.boolean('is_recurring').notNullable().defaultTo(false);
    table.text('description').nullable();
    
    table.unique(['company_id', 'holiday_date']);
  });

  // 8. LEAVE BLACKOUT PERIODS
  await knex.schema.createTable('leave_blackout_periods', (table) => {
    addCompanyScopedBase(table);
    
    // Nullable leave_type_id means the blackout applies to ALL leave types
    table.bigInteger('leave_type_id').unsigned().nullable();
    
    table.date('start_date').notNullable();
    table.date('end_date').notNullable();
    table.string('reason', 255).notNullable();
    
    table.foreign(['company_id', 'leave_type_id'])
      .references(['company_id', 'id'])
      .inTable('leave_types')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  await knex.raw(`
    ALTER TABLE leave_blackout_periods
    ADD CONSTRAINT chk_leave_blackout_dates
    CHECK (end_date >= start_date)
  `);
}

export async function down(knex) {
  const tables = [
    'leave_blackout_periods',
    'public_holidays',
    'leave_balances',
    'leave_transactions',
    'leave_applications',
    'employee_leave_allocations',
    'leave_policy_entitlements',
    'leave_policies',
    'leave_types'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}