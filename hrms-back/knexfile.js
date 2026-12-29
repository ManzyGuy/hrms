import env from './src/config/env.js';

const baseConfig = {
  client: 'mysql2',
  connection: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    charset: 'utf8mb4',
    // Section 9.3: DATE columns as YYYY-MM-DD strings, DATETIME treated as UTC
    dateStrings: ['DATE'],
    timezone: 'Z',
  },
  pool: {
    min: env.DB_POOL_MIN,
    max: env.DB_POOL_MAX,
    afterCreate(conn, done) {
      // Section 9.3: Database sessions must run in UTC
      conn.query("SET time_zone = '+00:00'", (err) => {
        done(err, conn);
      });
    },
  },
  migrations: {
    directory: './src/database/migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './src/database/seeders',
  },
};

export default {
  development: baseConfig,
  test: {
    ...baseConfig,
    connection: {
      ...baseConfig.connection,
      database: env.DB_TEST_NAME || `${env.DB_NAME}_test`,
    },
  },
  production: baseConfig,
};
