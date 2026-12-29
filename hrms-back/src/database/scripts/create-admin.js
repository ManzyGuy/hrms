/**
 * Create (or update) a System Administrator user for a company.
 *
 * Usage:
 *   node src/database/scripts/create-admin.js --email admin@kfc.mw --password "..." [--company KFC]
 *   npm run create:admin -- --email admin@kfc.mw --password "..."
 */
import crypto from 'node:crypto';
import argon2 from 'argon2';
import knex from '../../database/knex.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key.startsWith('--')) {
      args[key.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = args.email || process.env.ADMIN_EMAIL;
  const password = args.password || process.env.ADMIN_PASSWORD;
  const companyCode = args.company || process.env.ADMIN_COMPANY || 'KFC';
  const firstName = args.first || 'System';
  const lastName = args.last || 'Administrator';

  if (!email || !password) {
    console.error('Usage: node src/database/scripts/create-admin.js --email <email> --password <password> [--company KFC]');
    process.exit(1);
  }
  if (password.length < 12) {
    console.error('Password must be at least 12 characters');
    process.exit(1);
  }

  const company = await knex('companies').where({ code: companyCode, is_active: true }).first();
  if (!company) {
    console.error(`Company with code ${companyCode} not found. Run the seeders first.`);
    process.exit(1);
  }

  const role = await knex('roles')
    .where({ company_id: company.id, code: 'SYSTEM_ADMIN', is_active: true })
    .first();
  if (!role) {
    console.error('SYSTEM_ADMIN role not found for this company. Run the seeders first.');
    process.exit(1);
  }

  let user = await knex('users').where({ email: email.toLowerCase() }).first();
  if (!user) {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const [userId] = await knex('users').insert({
      public_id: crypto.randomUUID(),
      email: email.toLowerCase(),
      password_hash: passwordHash,
      first_name: firstName,
      last_name: lastName,
      is_platform_admin: false,
      is_active: true,
    });
    user = await knex('users').where({ id: userId }).first();
    console.log(`Created user ${email}`);
  } else {
    console.log(`User ${email} already exists; keeping the existing password`);
  }

  let membership = await knex('company_memberships')
    .where({ company_id: company.id, user_id: user.id })
    .first();
  if (!membership) {
    const [membershipId] = await knex('company_memberships').insert({
      public_id: crypto.randomUUID(),
      company_id: company.id,
      user_id: user.id,
      is_active: true,
    });
    membership = await knex('company_memberships').where({ id: membershipId }).first();
  }

  await knex('membership_roles')
    .insert({
      public_id: crypto.randomUUID(),
      company_id: company.id,
      membership_id: membership.id,
      role_id: role.id,
    })
    .onConflict(['company_id', 'membership_id', 'role_id'])
    .ignore();

  console.log(`System Administrator ready: ${email} (company ${company.code}, user ${user.public_id})`);
}

main()
  .then(async () => {
    await knex.destroy();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('Failed to create admin user:', error.message);
    await knex.destroy().catch(() => {});
    process.exit(1);
  });
