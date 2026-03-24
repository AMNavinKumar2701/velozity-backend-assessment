

import { Request } from 'express';

export interface TenantContext {
  tenantId: string;      
  userId: string;        
  apiKeyId: string;      
  role: UserRole;        
  ipAddress: string;     
}

export enum UserRole {
  OWNER = 'OWNER',
  MEMBER = 'MEMBER',
}
export interface AuthenticatedRequest extends Request {
  tenant: TenantContext;
}

export type RateLimitTier = 'global' | 'endpoint' | 'burst';

export interface RateLimitResult {
  allowed: boolean;       
  tier: RateLimitTier;    
  limit: number;          
  remaining: number;      
  resetAt: number;        
  count: number;          
}

export interface EndpointRateLimitConfig {
  limit: number;          
  keyPrefix?: string;     
}

export type AuditAction =
  | 'TENANT_CREATED'
  | 'USER_INVITED'
  | 'USER_UPDATED'
  | 'USER_DELETED'
  | 'API_KEY_CREATED'
  | 'API_KEY_ROTATED'
  | 'API_KEY_DELETED'
  | 'RESOURCE_CREATED'
  | 'RESOURCE_UPDATED'
  | 'RESOURCE_DELETED';

export type AuditResourceType = 'TENANT' | 'USER' | 'API_KEY' | 'RESOURCE';

export interface CreateAuditLogInput {
  tenantId: string;
  userId?: string;
  apiKeyId?: string;
  action: AuditAction;
  resourceType: AuditResourceType;
  resourceId?: string;
  previousValue?: Record<string, unknown>; 
  newValue?: Record<string, unknown>;      
  ipAddress?: string;
}

export type EmailTemplate =
  | 'USER_INVITED'
  | 'API_KEY_ROTATED'
  | 'RATE_LIMIT_WARNING';

export interface EmailJobPayload {
  tenantId: string;
  recipient: string;             
  template: EmailTemplate;       
  data: Record<string, unknown>; 
  emailLogId: string;            
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  data: T;
  meta?: {
    pagination?: PaginationMeta;
    [key: string]: unknown;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;           
    message: string;        
    details?: unknown;      
  };
}

export interface PaginationMeta {
  hasNextPage: boolean;
  nextCursor: string | null;  
  limit: number;
}

export interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  services: {
    database: ServiceStatus;
    redis: ServiceStatus;
    queue: QueueStatus;
  };
  performance: {
    avgResponseTimeMs: number; 
  };
}

export interface ServiceStatus {
  status: 'up' | 'down';
  latencyMs?: number; 
  error?: string;
}

export interface QueueStatus extends ServiceStatus {
  pending: number;  
  failed: number;   
  active: number;   
}
