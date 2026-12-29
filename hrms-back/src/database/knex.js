import knexLib from 'knex';
import knexConfig from '../../knexfile.js';
import env from '../config/env.js';

const config = knexConfig[env.NODE_ENV] || knexConfig.development;
const knex = knexLib(config);

/**
 * Verify database connectivity using a lightweight query.
 */
export async function checkDatabaseConnection() {
  await knex.raw('SELECT 1 AS ok');
  return true;
}

/**
 * Gracefully close all pooled database connections.
 */
export async function closeDatabase() {
  await knex.destroy();
}

export default knex;
