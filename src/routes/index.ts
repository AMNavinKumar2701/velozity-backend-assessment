

import { Router } from 'express';
import { authenticate, requireRole, authenticateInternal } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import { UserRole } from '../types';
import { getMyTenant }                              from '../modules/tenant/tenant.controller';
import { inviteUserHandler, listUsersHandler, getUserHandler, updateUserHandler, deleteUserHandler } from '../modules/user/user.controller';
import { createApiKeyHandler, rotateApiKeyHandler, listApiKeysHandler, revokeApiKeyHandler }        from '../modules/apiKey/apiKey.controller';
import { listAuditLogs, verifyChain }               from '../modules/audit/audit.controller';
import { healthCheck, getMetrics }                  from '../modules/health/health.controller';

const router = Router();

router.get(
  '/tenants/me',
  authenticate,
  rateLimiter(),      
  getMyTenant
);

router.post(
  '/users',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 20 }),  
  inviteUserHandler
);

router.get(
  '/users',
  authenticate,
  rateLimiter(),
  listUsersHandler
);

router.get(
  '/users/:userId',
  authenticate,
  rateLimiter(),
  getUserHandler
);

router.patch(
  '/users/:userId',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 30 }),
  updateUserHandler
);

router.delete(
  '/users/:userId',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 10 }),
  deleteUserHandler
);

router.post(
  '/api-keys',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 10 }),
  createApiKeyHandler
);

router.post(
  '/api-keys/rotate',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 5 }),   
  rotateApiKeyHandler
);

router.get(
  '/api-keys',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter(),
  listApiKeysHandler
);

router.delete(
  '/api-keys/:keyId',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 10 }),
  revokeApiKeyHandler
);

router.get(
  '/audit',
  authenticate,
  requireRole(UserRole.OWNER),    
  rateLimiter({ limit: 50 }),
  listAuditLogs
);

router.get(
  '/audit/verify',
  authenticate,
  requireRole(UserRole.OWNER),
  rateLimiter({ limit: 5 }),      
  verifyChain
);

router.get('/health',  authenticateInternal, healthCheck);
router.get('/metrics', authenticateInternal, getMetrics);

export default router;
