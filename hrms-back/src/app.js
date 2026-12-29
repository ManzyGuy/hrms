import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import env from './config/env.js';
import { checkDatabaseConnection } from './database/knex.js';
import { sendSuccess } from './utils/response.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { errorHandler } from './middleware/errorHandler.js';
import { csrfProtection } from './middleware/csrfProtection.js';
import authRoutes from './modules/auth/auth.routes.js';
import organisationRoutes from './modules/organisation/organisation.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import rolesRoutes from './modules/users/roles.routes.js';
import employeesRoutes from './modules/employees/employees.routes.js';
import documentsRoutes from './modules/documents/documents.routes.js';
import approvalsRoutes from './modules/approvals/approvals.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import leaveRoutes from './modules/leave/leave.routes.js';
import portalRoutes from './modules/portal/portal.routes.js';
import announcementsRoutes from './modules/announcements/announcements.routes.js';
import notificationsRoutes from './modules/notifications/notifications.routes.js';
import lifecycleRoutes from './modules/lifecycle/lifecycle.routes.js';

const app = express();

// Trust reverse proxy in self-hosted production deployments (for Secure cookies & client IP)
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    credentials: true,
  }),
);
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(csrfProtection);

// API v1 base router
const apiV1 = express.Router();
apiV1.use('/auth', authRoutes);
apiV1.use(organisationRoutes);
apiV1.use(usersRoutes);
apiV1.use(rolesRoutes);
apiV1.use(employeesRoutes);
apiV1.use(documentsRoutes);
apiV1.use(approvalsRoutes);
apiV1.use(reportsRoutes);
apiV1.use(auditRoutes);
apiV1.use(leaveRoutes);
apiV1.use(portalRoutes);
apiV1.use(announcementsRoutes);
apiV1.use(notificationsRoutes);
apiV1.use(lifecycleRoutes);

apiV1.get('/health', async (req, res) => {
  const checkDb = req.query.db === 'true';
  let database = 'skipped';

  if (checkDb) {
    try {
      await checkDatabaseConnection();
      database = 'connected';
    } catch {
      return res.status(503).json({
        success: false,
        message: 'Database health check failed',
        data: {
          status: 'degraded',
          database: 'disconnected',
          timestamp: new Date().toISOString(),
        },
      });
    }
  }

  return sendSuccess(res, {
    message: 'Service healthy',
    data: {
      status: 'ok',
      environment: env.NODE_ENV,
      timezone: env.APP_TIMEZONE,
      database,
      timestamp: new Date().toISOString(),
    },
  });
});

app.use('/api/v1', apiV1);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
