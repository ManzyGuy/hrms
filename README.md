# HRMS

Human resources management system with a React frontend, Node.js/Express API, and MariaDB database.

## Repository layout

- `hrms-back/` — API, database migrations and seeders, and Docker Compose configuration.
- `hrms-front/` — React and Vite web application.
- `prototype/` — desktop and mobile HTML interface prototypes and design system.

## Run with Docker Compose

Requirements: Docker Compose and Node-compatible container support.

1. Create the backend environment file:

   ```sh
   cp hrms-back/.env.example hrms-back/.env
   ```

   In PowerShell, use `Copy-Item hrms-back/.env.example hrms-back/.env`.
2. From `hrms-back/`, start the services:

   ```sh
   docker compose up --build
   ```

   The API container runs database migrations and seeders at startup.
3. Open the web app at <http://localhost:5173>. The API listens at <http://localhost:4000>.

The Compose defaults and example environment values are for local development only. Replace credentials and configure encryption keys before using any non-local environment. Never commit `.env` files or real employee documents.

## Development and checks

Install dependencies separately in `hrms-back/` and `hrms-front/` with `npm ci`.

- API: `npm run dev` to start, `npm test` to run tests.
- Web: `npm run dev` to start Vite, `npm run lint` to lint, and `npm run build` to build.

The frontend expects the API at `http://localhost:4000/api/v1`.
