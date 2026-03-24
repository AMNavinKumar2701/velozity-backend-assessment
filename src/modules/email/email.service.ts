

import { Queue, Worker, Job } from 'bullmq';
import nodemailer from 'nodemailer';
import { config } from '../../config/env';
import { db } from '../../config/database';
import { renderTemplate } from './email.templates';
import type { EmailJobPayload, EmailTemplate } from '../../types';
const EMAIL_QUEUE_NAME = 'email_transactional';
const EMAIL_DLQ_NAME   = 'email_dead_letter';
const bullConnection = {
  host: config.REDIS_HOST,
  port: config.REDIS_PORT,
  ...(config.REDIS_PASSWORD ? { password: config.REDIS_PASSWORD } : {}),
  maxRetriesPerRequest: null as null,
};
export const emailQueue = new Queue<EmailJobPayload>(EMAIL_QUEUE_NAME, {
  connection: bullConnection,
  defaultJobOptions: {
    attempts: 3,  
    backoff: {
      type: 'exponential',
      delay: 5000,  
    },
    removeOnComplete: { age: 86400 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
});
export const deadLetterQueue = new Queue<EmailJobPayload>(EMAIL_DLQ_NAME, {
  connection: bullConnection,
  defaultJobOptions: {
    removeOnComplete: false,
    removeOnFail: false,
  },
});
const transporter = nodemailer.createTransport({
  host:   config.SMTP_HOST,
  port:   config.SMTP_PORT,
  secure: config.SMTP_PORT === 465,
  auth: {
    user: config.SMTP_USER,
    pass: config.SMTP_PASS,
  },
});
export const emailWorker = new Worker<EmailJobPayload>(
  EMAIL_QUEUE_NAME,
  async (job: Job<EmailJobPayload>) => {
    const { tenantId, recipient, template, data, emailLogId } = job.data;
    console.log(`[Email] Processing job=${job.id} template=${template} to=${recipient}`);

    await db.emailLog.update({
      where: { id: emailLogId },
      data: {
        attemptCount: { increment: 1 },
        status: 'PENDING',
        error: null, 
      },
    });

    const { subject, html, text } = renderTemplate(template as EmailTemplate, data);

    const info = await transporter.sendMail({
      from:    config.EMAIL_FROM,
      to:      recipient,
      subject,
      html,
      text,
    });

    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) {
      console.log(`[Email] Preview URL: ${previewUrl}`);
    }

    await db.emailLog.update({
      where: { id: emailLogId },
      data: {
        status:  'SENT',
        sentAt:  new Date(),
        jobId:   job.id ?? null,
        error:   null,
      },
    });

    return { messageId: info.messageId, previewUrl: previewUrl || null };
  },

  {
    connection: bullConnection,
    concurrency: 5,
  }
);

emailWorker.on('failed', async (job, error) => {
  if (!job) return;

  const maxAttempts = job.opts.attempts ?? 3;
  const isDead = job.attemptsMade >= maxAttempts;

  console.error(`[Email] Job ${job.id} failed (attempt ${job.attemptsMade}/${maxAttempts}): ${error.message}`);

  if (isDead) {
    await deadLetterQueue.add('dead', job.data, {
      jobId: `dlq-${job.id}`,
    }).catch(console.error);

    await db.emailLog.update({
      where: { id: job.data.emailLogId },
      data: { status: 'DEAD_LETTER', error: error.message, jobId: job.id ?? null },
    }).catch(console.error);

    console.error(`[Email] Job ${job.id}  dead letter queue`);
  } else {
    await db.emailLog.update({
      where: { id: job.data.emailLogId },
      data: { status: 'FAILED', error: error.message },
    }).catch(console.error);
  }
});

emailWorker.on('completed', (job) => {
  console.log(`[Email] Job ${job.id} completed successfully`);
});
export const emailService = {

  async queueUserInvited(params: {
    tenantId: string;
    tenantName: string;
    recipientEmail: string;
    recipientName: string;
    role: string;
    inviterName?: string;
  }): Promise<void> {
    const emailLog = await db.emailLog.create({
      data: {
        tenantId: params.tenantId,
        recipient: params.recipientEmail,
        templateName: 'USER_INVITED',
        status: 'PENDING',
      },
    });

    await emailQueue.add('user-invited', {
      tenantId:  params.tenantId,
      recipient: params.recipientEmail,
      template:  'USER_INVITED' as EmailTemplate,
      data: {
        recipientName: params.recipientName,
        tenantName:    params.tenantName,
        inviterName:   params.inviterName ?? 'A team member',
        role:          params.role,
      },
      emailLogId: emailLog.id,
    });
  },

  async queueApiKeyRotated(params: {
    tenantId: string;
    tenantName: string;
    ownerEmail: string;
    ownerName: string;
    keyPrefix: string;
    rotatedBy?: string;
  }): Promise<void> {
    const emailLog = await db.emailLog.create({
      data: {
        tenantId: params.tenantId,
        recipient: params.ownerEmail,
        templateName: 'API_KEY_ROTATED',
        status: 'PENDING',
      },
    });

    await emailQueue.add('api-key-rotated', {
      tenantId:  params.tenantId,
      recipient: params.ownerEmail,
      template:  'API_KEY_ROTATED' as EmailTemplate,
      data: {
        ownerName:          params.ownerName,
        tenantName:         params.tenantName,
        keyPrefix:          params.keyPrefix,
        gracePeriodMinutes: 15,
      },
      emailLogId: emailLog.id,
    });
  },

  async queueRateLimitWarning(
    tenantId: string,
    recipient: string,
    data: { currentCount: number; limit: number; percentage: number }
  ): Promise<void> {
    const emailLog = await db.emailLog.create({
      data: { tenantId, recipient, templateName: 'RATE_LIMIT_WARNING', status: 'PENDING' },
    });

    await emailQueue.add('rate-limit-warning', {
      tenantId,
      recipient,
      template:   'RATE_LIMIT_WARNING' as EmailTemplate,
      data,
      emailLogId: emailLog.id,
    });
  },
};