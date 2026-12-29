/**
 * Migration 004: Documents and Audit
 * Creates document categories, document metadata, employee-document relationships,
 * and the append-only audit log. Resolves the deferred profile_photo_id foreign key.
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

  // 1. DOCUMENT CATEGORIES
  await knex.schema.createTable('document_categories', (table) => {
    addCompanyScopedBase(table);
    
    table.string('name', 100).notNullable();
    table.string('code', 50).notNullable();
    table.text('description').nullable();
    
    table.unique(['company_id', 'code']);
  });

  // 2. DOCUMENTS (Metadata and storage references)
  await knex.schema.createTable('documents', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('category_id').unsigned().nullable();
    table.string('original_filename', 255).notNullable();
    table.string('storage_key', 255).notNullable(); // Generated path/name on disk
    table.string('mime_type', 100).notNullable();
    table.bigInteger('file_size').unsigned().notNullable();
    table.string('checksum', 64).nullable(); // SHA-256 hash for integrity
    
    table.bigInteger('uploaded_by_user_id').unsigned().notNullable();
    
    table.string('access_classification', 50).notNullable().defaultTo('internal'); // public, internal, confidential, restricted
    table.string('upload_status', 50).notNullable().defaultTo('quarantined'); // quarantined, available, rejected
    
    table.unique(['company_id', 'storage_key']);
    
    table.foreign(['company_id', 'category_id'])
      .references(['company_id', 'id'])
      .inTable('document_categories')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
      
    table.foreign('uploaded_by_user_id')
      .references('id')
      .inTable('users')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 3. EMPLOYEE DOCUMENTS (Relationship table)
  await knex.schema.createTable('employee_documents', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('employee_id').unsigned().notNullable();
    table.bigInteger('document_id').unsigned().notNullable();
    
    // Prevent linking the same document to the same employee twice
    table.unique(['company_id', 'employee_id', 'document_id']);
    
    table.foreign(['company_id', 'employee_id'])
      .references(['company_id', 'id'])
      .inTable('employees')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    table.foreign(['company_id', 'document_id'])
      .references(['company_id', 'id'])
      .inTable('documents')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });

  // 4. AUDIT LOGS (Strictly append-only)
  await knex.schema.createTable('audit_logs', (table) => {
    table.bigIncrements('id').primary();
    // Note: No public_id. Audit logs are internal and not individually addressed via API.
    
    table.bigInteger('company_id').unsigned().nullable(); // Nullable for system-wide actions
    table.bigInteger('user_id').unsigned().nullable(); // Nullable for automated system actions
    
    table.string('action', 50).notNullable(); // e.g., 'create', 'update', 'login', 'approve'
    table.string('entity_type', 50).notNullable(); // e.g., 'employee', 'leave_application'
    table.uuid('entity_public_id').nullable(); // The public_id of the affected record
    
    table.json('details').nullable(); // Before/after values (sensitive data must be excluded by the service layer)
    
    table.string('ip_address', 45).nullable(); // Supports IPv6
    table.text('user_agent').nullable();
    
    table.datetime('created_at').notNullable().defaultTo(knex.fn.now());
    // Note: No updated_at column. This table is append-only.
    
    // Indexes for efficient querying of audit trails
    table.index(['company_id', 'entity_type', 'entity_public_id']);
    table.index(['user_id']);
    table.index(['created_at']);
    
    table.foreign('company_id')
      .references('id')
      .inTable('companies')
      .onDelete('SET NULL')
      .onUpdate('CASCADE');
      
    table.foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL')
      .onUpdate('CASCADE');
  });

  // 5. RESOLVE DEFERRED FOREIGN KEY: employees.profile_photo_id
  await knex.schema.alterTable('employees', (table) => {
    table.foreign(['company_id', 'profile_photo_id'])
      .references(['company_id', 'id'])
      .inTable('documents')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });
}

export async function down(knex) {
  // 1. Remove the foreign key from employees first
  await knex.schema.alterTable('employees', (table) => {
    table.dropForeign(['company_id', 'profile_photo_id']);
  });

  // 2. Drop tables in reverse order
  const tables = [
    'audit_logs',
    'employee_documents',
    'documents',
    'document_categories'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}