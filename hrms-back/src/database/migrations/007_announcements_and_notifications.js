/**
 * Migration 007: Announcements and Notifications
 * Creates organisational announcements, audience targeting, 
 * and the user notification/read-tracking system.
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

  // 1. ANNOUNCEMENTS
  await knex.schema.createTable('announcements', (table) => {
    addCompanyScopedBase(table);
    
    table.string('title', 200).notNullable();
    table.text('content').notNullable();
    table.string('summary', 500).nullable();
    
    table.bigInteger('published_by_user_id').unsigned().notNullable();
    
    table.datetime('publish_at').notNullable();
    table.datetime('expires_at').nullable();
    
    table.boolean('is_pinned').notNullable().defaultTo(false);
    
    // CHECK constraint for status
    table.specificType('status', "VARCHAR(50) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'expired', 'archived'))");
    
    table.index(['company_id', 'status', 'publish_at']);
    
    // Composite FK to company_memberships
    table.foreign(['company_id', 'published_by_user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('RESTRICT')
      .onUpdate('CASCADE');
  });

  // 2. ANNOUNCEMENT AUDIENCES (Targeting)
  await knex.schema.createTable('announcement_audiences', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('announcement_id').unsigned().notNullable();
    
    // Polymorphic targeting
    table.string('target_type', 50).notNullable(); // 'all', 'branch', 'department', 'designation', 'grade', 'employment_type', 'user'
    table.bigInteger('target_id').unsigned().nullable(); // Null if target_type is 'all'
    
    // Prevent duplicate targeting rules for the same announcement
    table.unique(['announcement_id', 'target_type', 'target_id'], 'uq_announcement_audiences_target');
    
    // Composite FK to announcements
    table.foreign(['company_id', 'announcement_id'])
      .references(['company_id', 'id'])
      .inTable('announcements')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    // Note: target_id is polymorphic, so no strict FK. 
    // The service layer must ensure the target belongs to the company.
  });

  // 3. NOTIFICATIONS (Broadcast/Event messages)
  await knex.schema.createTable('notifications', (table) => {
    addCompanyScopedBase(table);
    
    table.string('title', 200).notNullable();
    table.text('message').notNullable();
    
    table.string('notification_type', 50).notNullable(); // 'approval_request', 'approval_action', 'leave_status', 'announcement', 'system', 'lifecycle'
    
    // Polymorphic reference to the entity that triggered the notification
    table.string('reference_type', 50).nullable(); // e.g., 'approval_instance', 'announcement'
    table.bigInteger('reference_id').unsigned().nullable(); // Internal ID of the referenced entity
    table.uuid('reference_public_id').nullable(); // Public ID for frontend routing
    
    table.index(['company_id', 'notification_type', 'created_at']);
    table.index(['reference_type', 'reference_id']);
  });

  // 4. NOTIFICATION READS (Per-user read/dismiss tracking)
  await knex.schema.createTable('notification_reads', (table) => {
    addCompanyScopedBase(table);
    
    table.bigInteger('notification_id').unsigned().notNullable();
    table.bigInteger('user_id').unsigned().notNullable();
    
    table.datetime('read_at').nullable();
    table.datetime('dismissed_at').nullable();
    
    // A user can only have one read record per notification
    table.unique(['notification_id', 'user_id']);
    
    // Composite FK to notifications
    table.foreign(['company_id', 'notification_id'])
      .references(['company_id', 'id'])
      .inTable('notifications')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
      
    // Composite FK to company_memberships
    table.foreign(['company_id', 'user_id'])
      .references(['company_id', 'user_id'])
      .inTable('company_memberships')
      .onDelete('CASCADE')
      .onUpdate('CASCADE');
  });
}

export async function down(knex) {
  const tables = [
    'notification_reads',
    'notifications',
    'announcement_audiences',
    'announcements'
  ];
  
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}