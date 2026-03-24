

import type { EmailTemplate } from '../../types';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

type TemplateRenderer<T> = (data: T) => RenderedEmail;
interface UserInvitedData {
  recipientName: string;
  tenantName: string;
  inviterName: string;
  role: string;
}

const userInvitedTemplate: TemplateRenderer<UserInvitedData> = (data) => ({
  subject: `You've been invited to join ${data.tenantName} on Velozity`,
  html: `<html><body style="font-family:sans-serif;color:#1a1a1a;max-width:600px;margin:0 auto;padding:40px">
    <div style="background:#0f172a;color:white;padding:24px;border-radius:8px 8px 0 0">
      <h1 style="margin:0">Velozity Global Solutions</h1>
    </div>
    <div style="background:#f8fafc;padding:32px;border-radius:0 0 8px 8px">
      <h2>Hi ${data.recipientName},</h2>
      <p><strong>${data.inviterName}</strong> has invited you to join <strong>${data.tenantName}</strong>.</p>
      <p>Your role: <span style="background:#3b82f6;color:white;padding:4px 12px;border-radius:9999px;font-size:13px">${data.role}</span></p>
      <p>Authenticate using the API key provided to you.</p>
      <p style="color:#64748b;font-size:12px">If you didn't expect this invitation, ignore this email.</p>
    </div>
  </body></html>`,
  text: `Hi ${data.recipientName},\n\n${data.inviterName} invited you to ${data.tenantName}.\nRole: ${data.role}\n\nAuthenticate using your API key.`,
});
interface ApiKeyRotatedData {
  ownerName: string;
  tenantName: string;
  keyPrefix: string;
  gracePeriodMinutes: number;
}

const apiKeyRotatedTemplate: TemplateRenderer<ApiKeyRotatedData> = (data) => ({
  subject: `[Action Required] API Key Rotated  ${data.tenantName}`,
  html: `<html><body style="font-family:sans-serif;color:#1a1a1a;max-width:600px;margin:0 auto;padding:40px">
    <div style="background:#0f172a;color:white;padding:24px;border-radius:8px 8px 0 0">
      <h1 style="margin:0">Velozity Global Solutions</h1>
    </div>
    <div style="background:#f8fafc;padding:32px;border-radius:0 0 8px 8px">
      <h2>API Key Rotated</h2>
      <p>Hi ${data.ownerName}, an API key for <strong>${data.tenantName}</strong> has been rotated.</p>
      <p>Key: <code style="background:#e2e8f0;padding:2px 6px;border-radius:4px">${data.keyPrefix}***</code></p>
      <div style="background:#fef9c3;border-left:4px solid #eab308;padding:16px;border-radius:4px">
        <strong>Grace Period Active</strong>
        <p style="margin:8px 0 0">Old key valid for <strong>${data.gracePeriodMinutes} more minutes</strong>. Update integrations now.</p>
      </div>
      <p style="color:#dc2626;margin-top:24px">If you did not rotate this key, treat it as a security incident.</p>
    </div>
  </body></html>`,
  text: `API Key Rotated  ${data.tenantName}\n\nHi ${data.ownerName},\nKey ${data.keyPrefix}*** was rotated.\nOld key valid for ${data.gracePeriodMinutes} minutes.\n\nIf you didn't do this, treat it as a security incident.`,
});
interface RateLimitWarningData {
  ownerName: string;
  tenantName: string;
  currentCount: number;
  limit: number;
  percentage: number;
}

const rateLimitWarningTemplate: TemplateRenderer<RateLimitWarningData> = (data) => ({
  subject: `[Warning] Rate Limit at ${data.percentage}%  ${data.tenantName}`,
  html: `<html><body style="font-family:sans-serif;color:#1a1a1a;max-width:600px;margin:0 auto;padding:40px">
    <div style="background:#0f172a;color:white;padding:24px;border-radius:8px 8px 0 0">
      <h1 style="margin:0">Velozity Global Solutions</h1>
    </div>
    <div style="background:#f8fafc;padding:32px;border-radius:0 0 8px 8px">
      <h2>Rate Limit Warning</h2>
      <p>Hi ${data.ownerName}, <strong>${data.tenantName}</strong> has used <strong>${data.percentage}%</strong> of its rate limit.</p>
      <div style="background:#e2e8f0;border-radius:9999px;height:12px;margin:8px 0">
        <div style="background:#f97316;border-radius:9999px;height:12px;width:${Math.min(data.percentage, 100)}%"></div>
      </div>
      <p><strong>${data.currentCount} / ${data.limit}</strong> requests used</p>
      <p>Requests will return 429 if the limit is exceeded. Consider throttling on your end.</p>
    </div>
  </body></html>`,
  text: `Rate Limit Warning  ${data.tenantName}\n\nUsage: ${data.currentCount}/${data.limit} (${data.percentage}%)\nRequests will 429 if limit exceeded.`,
});
export const templateRegistry: Record<EmailTemplate, TemplateRenderer<any>> = {
  USER_INVITED:       userInvitedTemplate,
  API_KEY_ROTATED:    apiKeyRotatedTemplate,
  RATE_LIMIT_WARNING: rateLimitWarningTemplate,
};

export function renderTemplate(name: EmailTemplate, data: Record<string, unknown>): RenderedEmail {
  const renderer = templateRegistry[name];
  if (!renderer) throw new Error(`Unknown email template: ${name}`);
  return renderer(data);
}
