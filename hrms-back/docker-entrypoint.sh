#!/bin/sh
set -e

echo "Running database migrations..."
npx knex migrate:latest

echo "Running seeders..."
npx knex seed:run

echo "Starting API server..."
exec node src/server.js
