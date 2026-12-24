import 'dotenv/config';
import { logger, toLogError } from './config/logger.js';
import { verifyEmailConfig } from './config/email.js';
import { createApp } from './server.js';

const app = createApp();

// Start server
const PORT = parseInt(process.env.PORT || '3000');

// Verify email config on startup
verifyEmailConfig().catch((error) => {
  logger.error('Email configuration verification failed', {
    error: toLogError(error),
  });
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    error: toLogError(reason),
  });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', {
    error: toLogError(error),
  });
});

const server = app.listen(PORT, () => {
  logger.info('Bhaga-Banti server started', {
    port: PORT,
    serverUrl: `http://localhost:${PORT}`,
    docsUrl: `http://localhost:${PORT}/api-docs`,
    authUrl: `http://localhost:${PORT}/api/auth`,
  });
});

server.on('error', (error) => {
  logger.error('HTTP server failed', {
    error: toLogError(error),
  });
});

export default app;
