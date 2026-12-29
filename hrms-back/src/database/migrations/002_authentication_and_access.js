/**
 * Migration 002: Authentication and Access
 * Creates users, roles, permissions, and company-scoped access control tables.
 * Enforces multi-tenancy via composite unique keys and foreign keys.
 */

export async function up(knex) {
  // 1. USERS (Global authentication identities)
  await knex.schema.createTable('users', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.string('email', 255).unique().notNullable();
    table.string('password_hash', 255).notNullable(); // Argon2id hash
    table.string('first_name', 100).notNullable();
    table.string('last_name', 100).notNullable();
    
    table.boolean('is_platform_admin').notNullable().defaultTo(false);
    table.boolean('is_active').notNullable().defaultTo(true);
    
    table.datetime('last_login_at').nullable();
    table.integer('failed_login_attempts').unsigned().notNullable().defaultTo(0);
    table.datetime('locked_until').nullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  // 2. COMPANY MEMBERSHIPS
  await knex.schema.createTable('company_memberships', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('company_id').unsigned().notNullable();
    table.bigInteger('user_id').unsigned().notNullable();
    
    table.boolean('is_active').notNullable().defaultTo(true);
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    
    // Composite unique keys for company-scoped referencing (SDS 10.2)
    table.unique(['company_id', 'user_id']);
    table.unique(['company_id', 'id']);
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 3. ROLES (Company-scoped)
  await knex.schema.createTable('roles', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('company_id').unsigned().notNullable();
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.text('description').nullable();
    
    table.boolean('is_system_role').notNullable().defaultTo(false);
    table.boolean('is_active').notNullable().defaultTo(true);
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    
    table.unique(['company_id', 'code']);
    table.unique(['company_id', 'id']); // Required for composite FKs from user_roles
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 4. PERMISSIONS (Global catalogue)
  await knex.schema.createTable('permissions', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.string('module', 50).notNullable(); // e.g., 'employees', 'leave'
    table.string('action', 50).notNullable(); // e.g., 'create', 'read', 'approve'
    table.string('code', 100).unique().notNullable(); // e.g., 'employees.create'
    table.text('description').nullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    
    table.unique(['module', 'action']);
  });

  // 5. ROLE PERMISSIONS
  await knex.schema.createTable('role_permissions', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('role_id').unsigned().notNullable();
    table.bigInteger('permission_id').unsigned().notNullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    
    table.unique(['role_id', 'permission_id']);
    
    table.foreign('role_id')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign('permission_id')
      .references('id')
      .inTable('permissions')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 6. MEMBERSHIP ROLES (Company-scoped role assignments per SDS 10.2 / 16.3)
  await knex.schema.createTable('membership_roles', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();

    table.bigInteger('company_id').unsigned().notNullable();
    table.bigInteger('membership_id').unsigned().notNullable();
    table.bigInteger('role_id').unsigned().notNullable();

    table.datetime('granted_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());

    table.unique(['company_id', 'membership_id', 'role_id']);

    // Composite FK: Ensures membership belongs to THIS company
    table.foreign(['company_id', 'membership_id'])
      .references(['company_id', 'id'])
      .inTable('company_memberships')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');

    // Composite FK: Ensures role belongs to THIS company
    table.foreign(['company_id', 'role_id'])
      .references(['company_id', 'id'])
      .inTable('roles')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 7. USER MFA FACTORS
  await knex.schema.createTable('user_mfa_factors', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('user_id').unsigned().notNullable();
    table.string('factor_type', 50).notNullable(); // e.g., 'totp'
    table.binary('secret_encrypted', 255).notNullable(); // AES-256-GCM encrypted
    table.string('encryption_key_id', 50).notNullable();
    
    table.boolean('is_verified').notNullable().defaultTo(false);
    table.boolean('is_active').notNullable().defaultTo(true);
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    table.datetime('updated_at').notNullable().defaultTo(knex.fn.now());
    
    table.foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 7b. USER MFA RECOVERY CODES (Hashed one-time recovery codes per SDS 10.2)
  await knex.schema.createTable('user_mfa_recovery_codes', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();

    table.bigInteger('user_id').unsigned().notNullable();
    table.string('code_hash', 255).notNullable();
    table.datetime('used_at').nullable();
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());

    table.index(['user_id', 'used_at']);

    table.foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 8. PASSWORD RESET TOKENS
  await knex.schema.createTable('password_reset_tokens', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('user_id').unsigned().notNullable();
    table.string('token_hash', 255).notNullable(); // Hash of the random token
    table.datetime('expires_at').notNullable();
    table.datetime('used_at').nullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    
    table.index('token_hash');
    
    table.foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 9. USER SESSIONS
  await knex.schema.createTable('user_sessions', (table) => {
    table.bigIncrements('id').primary();
    table.uuid('public_id').unique().notNullable();
    
    table.bigInteger('user_id').unsigned().notNullable();
    table.bigInteger('company_id').unsigned().nullable(); // Nullable until company is selected
    
    table.string('session_hash', 255).notNullable(); // Hash of the opaque session ID
    table.string('ip_address', 45).notNullable(); // Supports IPv6
    table.text('user_agent').nullable();
    
    table.datetime('expires_at').notNullable();
    table.datetime('last_activity_at').notNullable();
    table.datetime('mfa_verified_at').nullable();
    table.datetime('revoked_at').nullable();

    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    
    table.index('session_hash');
    
    table.foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('SET NULL')
      .onUpdate('CASCADE');
  });
}

export async function down(knex) {
  // Drop in reverse order to respect foreign key dependencies
  const tables = [
    'user_sessions',
    'password_reset_tokens',
    'user_mfa_recovery_codes',
    'user_mfa_factors',
    'membership_roles',
    'role_permissions',
    'permissions',
    'roles',
    'company_memberships',
    'users'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}