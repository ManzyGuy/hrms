/**
 * Migration 009: Attendance
 * Creates shift definitions, employee shift assignments, immutable attendance events,
 * daily attendance records, attendance corrections, devices, and rules.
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

  // 1. SHIFTS
  await knex.schema.createTable('shifts', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.time('start_time').notNullable();
    table.time('end_time').notNullable();
    table.boolean('is_overnight').notNullable().defaultTo(false); // For shifts crossing midnight
    
    table.integer('grace_period_minutes').unsigned().notNullable().defaultTo(0);
    table.integer('late_threshold_minutes').unsigned().notNullable().defaultTo(0);
    table.integer('early_leave_threshold_minutes').unsigned().notNullable().defaultTo(0);
    
    table.text('description').nullable();
    
    table.unique(['company_id', 'code']);
  });

  // 2. ATTENDANCE DEVICES
  await knex.schema.createTable('attendance_devices', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.string('device_type', 50).notNullable(); // 'biometric', 'mobile_app', 'web_portal', 'manual'
    table.string('location', 255).nullable();
    table.json('configuration').nullable(); // Device-specific settings (e.g., IP, API keys)
    
    table.unique(['company_id', 'code']);
  });

  // 3. ATTENDANCE RULES
  await knex.schema.createTable('attendance_rules', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.string('rule_type', 50).notNullable(); // 'overtime_calculation', 'late_deduction', 'half_day_threshold'
    table.json('configuration').notNullable();
    
    table.date('effective_from').notNullable();
    table.date('effective_to').nullable();
    
    table.unique(['company_id', 'code']);
  });

  await knex.raw(`
    ALTER TABLE attendance_rules
    ADD CONSTRAINT chk_attendance_rules_dates
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
  `);

  // 4. EMPLOYEE SHIFT ASSIGNMENTS (Effective-dated)
  await knex.schema.createTable('employee_shift_assignments', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('employment_record_id').unsigned().notNullable();
    table.bigInteger('shift_id').unsigned().notNullable();
    
    table.date('effective_from').notNullable();
    table.date('effective_to').nullable();
    table.string('assignment_status', 50).notNullable().defaultTo('active');
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'employment_record_id'], 'fk_emp_shift_assignments_employment_record')
      .references(['company_id', 'id'])
      .inTable('employment_records')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'shift_id'])
      .references(['company_id', 'id'])
      .inTable('shifts')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  await knex.raw(`
    ALTER TABLE employee_shift_assignments
    ADD CONSTRAINT chk_shift_assignment_dates
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
  `);

  // 5. ATTENDANCE EVENTS (Strictly append-only raw events)
  await knex.schema.createTable('attendance_events', (table) => {
    table.bigIncrements('id').primary();
    // Note: No public_id. Raw events are internal historical records.
    
    table.bigInteger('company_id').unsigned().notNullable();
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('device_id').unsigned().nullable();
    
    table.specificType('event_type', "VARCHAR(50) NOT NULL CHECK (event_type IN ('check_in', 'check_out'))");
    table.datetime('event_timestamp').notNullable(); // Stored in UTC
    table.date('work_date').notNullable(); // Derived in Africa/Blantyre by the service layer
    
    table.json('raw_payload').nullable(); // For biometric data or extra metadata
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    // Note: No updated_at column. This table is append-only.
    
    table.index(['company_id', 'employee_id', 'work_date']);
    table.index(['event_timestamp']);
    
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
      
    table.foreign(['company_id', 'device_id'])
      .references(['company_id', 'id'])
      .inTable('attendance_devices')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 6. ATTENDANCE RECORDS (Daily interpreted summaries)
  await knex.schema.createTable('attendance_records', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.date('work_date').notNullable();
    table.bigInteger('shift_id').unsigned().nullable();
    
    table.datetime('check_in_time').nullable(); // Actual first check-in (UTC)
    table.datetime('check_out_time').nullable(); // Actual last check-out (UTC)
    
    table.decimal('scheduled_hours', 5, 2).nullable();
    table.decimal('worked_hours', 5, 2).nullable();
    table.integer('late_minutes').unsigned().notNullable().defaultTo(0);
    table.integer('early_leave_minutes').unsigned().notNullable().defaultTo(0);
    table.integer('overtime_minutes').unsigned().notNullable().defaultTo(0);
    
    table.specificType('attendance_status', "VARCHAR(50) NOT NULL DEFAULT 'absent' CHECK (attendance_status IN ('present', 'absent', 'half_day', 'on_leave', 'public_holiday', 'weekend', 'missing_checkout'))");
    
    table.boolean('is_correction_applied').notNullable().defaultTo(false);
    
    // One record per employee per work date
    table.unique(['employee_id', 'work_date']);
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'shift_id'])
      .references(['company_id', 'id'])
      .inTable('shifts')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 7. ATTENDANCE CORRECTIONS (Routed through the approval engine)
  await knex.schema.createTable('attendance_corrections', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.date('work_date').notNullable();
    table.bigInteger('requested_by_user_id').unsigned().notNullable();
    
    // 1:1 relationship with the approval instance governing this correction
    table.bigInteger('approval_instance_id').unsigned().notNullable().unique();
    
    table.string('correction_type', 50).notNullable(); // 'missed_check_in', 'missed_check_out', 'time_adjustment'
    table.json('original_event_details').nullable();
    table.json('proposed_event_details').notNullable();
    table.text('reason').notNullable();
    
    // Denormalized status for easier querying, kept in sync with approval_instance
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'returned'))");
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'requested_by_user_id'])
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
}

export async function down(knex) {
  const tables = [
    'attendance_corrections',
    'attendance_records',
    'attendance_events',
    'employee_shift_assignments',
    'attendance_rules',
    'attendance_devices',
    'shifts'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}