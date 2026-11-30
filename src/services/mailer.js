import nodemailer from 'nodemailer';
import { env as defaultEnv } from '../config/env.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Creates a non-blocking SMTP notification service for incoming project inquiries.
 */
export function createMailer(config = defaultEnv) {
  let transporter = null;

  function getTransporter() {
    if (!config.SMTP_ENABLED) return null;
    if (!transporter) {
      transporter = nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE,
        auth: {
          user: config.SMTP_USER,
          pass: config.SMTP_PASS,
        },
      });
    }
    return transporter;
  }

  return {
    enabled: config.SMTP_ENABLED,

    async notifyNewInquiry(inquiry) {
      const client = getTransporter();
      if (!client) {
        return { sent: false, reason: 'smtp-not-configured' };
      }

      const subject = `New Project Inquiry (${inquiry.projectType}) — ${inquiry.name}`;
      const text = [
        `New inquiry submitted on ${config.SITE_URL}`,
        '',
        `Name: ${inquiry.name}`,
        `Email: ${inquiry.email}`,
        `Phone / Company: ${inquiry.phone || '-'}`,
        `Project Type: ${inquiry.projectType}`,
        `Submitted At: ${inquiry.createdAt}`,
        '',
        'Project Details:',
        inquiry.message,
        '',
        `Manage in Admin Panel: ${config.SITE_URL}/admin`,
      ].join('\n');

      const html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f1410;color:#eef2ea;padding:24px;border:1px solid #28362a;">
          <p style="font-size:11px;letter-spacing:1.4px;color:#c5e992;margin:0 0 12px;">SHREYCRAFT · NEW INQUIRY</p>
          <h2 style="margin:0 0 16px;font-size:20px;color:#ffffff;">${escapeHtml(inquiry.name)} (${escapeHtml(inquiry.projectType)})</h2>
          <p style="margin:6px 0;font-size:13px;"><strong>Email:</strong> ${escapeHtml(inquiry.email)}</p>
          <p style="margin:6px 0;font-size:13px;"><strong>Phone / Company:</strong> ${escapeHtml(inquiry.phone || '-')}</p>
          <p style="margin:6px 0 16px;font-size:13px;"><strong>Submitted:</strong> ${escapeHtml(inquiry.createdAt)}</p>
          <div style="background:#161d17;border:1px solid #2b3a2d;padding:14px;font-size:13px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(inquiry.message)}</div>
          <p style="margin:18px 0 0;font-size:12px;color:#98a596;">Open Admin Panel: <a href="${escapeHtml(config.SITE_URL)}/admin" style="color:#c5e992;">${escapeHtml(config.SITE_URL)}/admin</a></p>
        </div>
      `;

      try {
        const info = await client.sendMail({
          from: config.SMTP_FROM,
          to: config.OWNER_EMAIL,
          replyTo: inquiry.email,
          subject,
          text,
          html,
        });
        return { sent: true, messageId: info.messageId };
      } catch (err) {
        console.warn('SMTP inquiry notification failed:', err.message);
        return { sent: false, reason: 'smtp-send-failed', error: err.message };
      }
    },

    async close() {
      if (transporter && typeof transporter.close === 'function') {
        transporter.close();
        transporter = null;
      }
    },
  };
}
