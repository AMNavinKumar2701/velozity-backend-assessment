

import 'express-async-errors';

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import routes from './routes';
import { globalErrorHandler, notFoundHandler, responseTimeRecorder } from './middleware/errorHandler';
import { config } from './config/env';
const app = express();
app.use(helmet());
app.use(cors({
  origin: config.isProduction ? process.env.ALLOWED_ORIGINS?.split(',') : '*',
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(config.isDevelopment ? 'dev' : 'combined'));
app.use(responseTimeRecorder);
app.use('/api/v1', routes);
app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
