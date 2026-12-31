import nodemailer from 'nodemailer';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { emailLogs, profiles } from '../db/schema.ts';

const RESEND_FALLBACK_FROM = 'KaryaSetu <onboarding@resend.dev>';

const CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractDomain(fromAddress: string | undefined): string | null {
  if (!fromAddress) return null;
  const match = fromAddress.match(/@([A-Za-z0-9.-]+)/);
  return match ? match[1].toLowerCase() : null;
}

function isUsableResendFrom(fromAddress: string | undefined): boolean {
  if (!fromAddress) return false;
  const domain = extractDomain(fromAddress);
  if (!domain) return false;
  return !CONSUMER_EMAIL_DOMAINS.has(domain);
}

export function getEmailProviderConfig() {
  const resendKey = process.env['RESEND_API_KEY']?.trim();
  const resendFromEnv = process.env['RESEND_FROM']?.trim();
  const smtpHost = process.env['SMTP_HOST']?.trim();
  const smtpUser = process.env['SMTP_USER']?.trim();
  const smtpPass = process.env['SMTP_PASS']?.trim();
  const smtpFromEnv = process.env['SMTP_FROM']?.trim();

  const smtpConfigured = Boolean(smtpHost && smtpUser && smtpPass);
  const isResendSmtp = Boolean(smtpHost && smtpHost.toLowerCase().includes('resend.com'));
  const customResendFrom = isUsableResendFrom(resendFromEnv)
    ? resendFromEnv!
    : isUsableResendFrom(smtpFromEnv)
      ? smtpFromEnv!
      : null;

  // If Resend has a verified custom sender domain, prefer Resend API.
  if (resendKey && customResendFrom) {
    return { configured: true as const, provider: 'resend' as const, from: customResendFrom };
  }

  // If SMTP is configured (e.g. Gmail App Password or Resend SMTP relay).
  if (smtpConfigured) {
    if (isResendSmtp) {
      if (customResendFrom) {
        return { configured: true as const, provider: 'smtp' as const, from: customResendFrom };
      }
      return {
        configured: true as const,
        provider: 'smtp' as const,
        from: RESEND_FALLBACK_FROM,
        usingSandboxSender: true as const,
      };
    }
    const smtpFrom = smtpFromEnv || smtpUser!;
    return { configured: true as const, provider: 'smtp' as const, from: smtpFrom };
  }

  // Fall back to Resend's built-in sandbox sender so unverified consumer domains never cause HTTP 403.
  if (resendKey) {
    return {
      configured: true as const,
      provider: 'resend' as const,
      from: RESEND_FALLBACK_FROM,
      usingSandboxSender: true as const,
    };
  }

  return { configured: false as const, provider: 'none' as const, from: null };
}

function buildEmailHtml(title: string, message: string, ctaLabel?: string, ctaUrl?: string) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>');
  const safeCta =
    ctaLabel && ctaUrl && /^https?:\/\//i.test(ctaUrl)
      ? `<p style="margin:24px 0 0;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:10px 18px;background:#0F766E;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">${escapeHtml(ctaLabel)}</a></p>`
      : '';

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:20px 28px;border-bottom:1px solid #E2E8F0;">
                <span style="font-size:17px;font-weight:700;color:#0F172A;letter-spacing:-0.02em;">KaryaSetu</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:18px;font-weight:600;color:#0F172A;">${safeTitle}</h1>
                <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">${safeMessage}</p>
                ${safeCta}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;border-top:1px solid #E2E8F0;background:#F8FAFC;font-size:12px;color:#64748B;">
                Made with love from Rishi Raj Tiwari
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function sendViaResend(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });
  return response;
}

export async function sendEmailNotification(input: {
  recipientEmail: string;
  recipientProfileId?: number | null;
  subject: string;
  title: string;
  message: string;
  eventType: string;
  ctaLabel?: string;
  ctaUrl?: string;
  dedupeKey?: string | null;
  respectUserPreference?: boolean;
}): Promise<{ ok: boolean; provider: string; status: string; error?: string }> {
  const email = input.recipientEmail.trim().toLowerCase();
  if (!email) {
    return { ok: false, provider: 'none', status: 'failed', error: 'Missing recipient email.' };
  }

  const config = getEmailProviderConfig();

  try {
    // Check user opt-in preference when profile ID is provided
    if (input.respectUserPreference !== false && input.recipientProfileId) {
      const [pref] = await db
        .select({ enabled: profiles.emailNotificationsEnabled })
        .from(profiles)
        .where(eq(profiles.id, input.recipientProfileId))
        .limit(1);
      if (pref && !pref.enabled) {
        return { ok: true, provider: config.provider, status: 'muted_by_user' };
      }
    }

    // Deduplicate before sending
    if (input.dedupeKey) {
      const [existing] = await db
        .select({ id: emailLogs.id })
        .from(emailLogs)
        .where(eq(emailLogs.dedupeKey, input.dedupeKey))
        .limit(1);
      if (existing) {
        return { ok: true, provider: config.provider, status: 'deduplicated' };
      }
    }

    const appUrl = process.env['APP_URL']?.trim();
    const resolvedCtaUrl =
      input.ctaUrl ?? (appUrl && /^https?:\/\//i.test(appUrl) ? appUrl : undefined);
    const html = buildEmailHtml(input.title, input.message, input.ctaLabel, resolvedCtaUrl);
    const text = `${input.title}\n\n${input.message}${resolvedCtaUrl ? `\n\nOpen KaryaSetu: ${resolvedCtaUrl}` : ''}\n\n--\nMade with love from Rishi Raj Tiwari`;

    if (!config.configured) {
      await db
        .insert(emailLogs)
        .values({
          recipientEmail: email,
          recipientProfileId: input.recipientProfileId ?? null,
          subject: input.subject,
          eventType: input.eventType,
          status: 'skipped_unconfigured',
          provider: 'none',
          errorMessage: 'SMTP or RESEND_API_KEY is not configured yet.',
          dedupeKey: input.dedupeKey ?? null,
        })
        .onConflictDoNothing({ target: emailLogs.dedupeKey });
      return {
        ok: false,
        provider: 'none',
        status: 'skipped_unconfigured',
        error: 'No email provider is configured.',
      };
    }

    if (config.provider === 'resend') {
      const apiKey = process.env['RESEND_API_KEY']!.trim();
      let response = await sendViaResend({
        apiKey,
        from: config.from,
        to: email,
        subject: input.subject,
        html,
        text,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => 'Resend API error');
        // Retry once with Resend's sandbox sender if the configured custom domain isn't verified yet
        if (
          response.status === 403 &&
          config.from !== RESEND_FALLBACK_FROM &&
          bodyText.toLowerCase().includes('not verified')
        ) {
          response = await sendViaResend({
            apiKey,
            from: RESEND_FALLBACK_FROM,
            to: email,
            subject: input.subject,
            html,
            text,
          });
          if (!response.ok) {
            const retryText = await response.text().catch(() => 'Resend API error');
            throw new Error(`Resend HTTP ${response.status}: ${retryText.slice(0, 220)}`);
          }
        } else {
          if (
            response.status === 403 &&
            bodyText.toLowerCase().includes('only send testing emails to your own email address')
          ) {
            throw new Error(
              'Resend sandbox (onboarding@resend.dev) only delivers to your Resend account email. To email team members, configure SMTP (e.g. smtp.gmail.com with a Gmail App Password) or verify a custom domain on Resend.',
            );
          }
          throw new Error(`Resend HTTP ${response.status}: ${bodyText.slice(0, 220)}`);
        }
      }
    } else {
      const smtpHost = process.env['SMTP_HOST']!.trim();
      const port = Number(process.env['SMTP_PORT'] || 587);
      const secure = process.env['SMTP_SECURE'] === 'true' || port === 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure,
        auth: {
          user: process.env['SMTP_USER']!.trim(),
          pass: process.env['SMTP_PASS']!.trim(),
        },
      });
      try {
        await transporter.sendMail({
          from: config.from!,
          to: email,
          subject: input.subject,
          html,
          text,
        });
      } catch (smtpError) {
        const msg = smtpError instanceof Error ? smtpError.message.toLowerCase() : '';
        if (
          smtpHost.toLowerCase().includes('resend.com') &&
          config.from !== RESEND_FALLBACK_FROM &&
          msg.includes('not verified')
        ) {
          await transporter.sendMail({
            from: RESEND_FALLBACK_FROM,
            to: email,
            subject: input.subject,
            html,
            text,
          });
        } else {
          const rawMsg = smtpError instanceof Error ? smtpError.message : 'SMTP send failed';
          if (
            smtpHost.toLowerCase().includes('resend.com') &&
            msg.includes('only send testing emails to your own email address')
          ) {
            throw new Error(
              'Resend sandbox (onboarding@resend.dev) only delivers to your Resend account email. To email team members, configure direct SMTP (e.g. smtp.gmail.com with a Gmail App Password) or verify a custom domain on Resend.',
            );
          }
          throw new Error(rawMsg);
        }
      }
    }

    await db
      .insert(emailLogs)
      .values({
        recipientEmail: email,
        recipientProfileId: input.recipientProfileId ?? null,
        subject: input.subject,
        eventType: input.eventType,
        status: 'sent',
        provider: config.provider,
        dedupeKey: input.dedupeKey ?? null,
      })
      .onConflictDoNothing({ target: emailLogs.dedupeKey });

    return { ok: true, provider: config.provider, status: 'sent' };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message.slice(0, 240) : 'Send failed';
    console.error('Email notification delivery failed:', errMsg);
    await db
      .insert(emailLogs)
      .values({
        recipientEmail: email,
        recipientProfileId: input.recipientProfileId ?? null,
        subject: input.subject,
        eventType: input.eventType,
        status: 'failed',
        provider: config.provider,
        errorMessage: errMsg,
        dedupeKey: input.dedupeKey ?? null,
      })
      .onConflictDoNothing({ target: emailLogs.dedupeKey });
    return { ok: false, provider: config.provider, status: 'failed', error: errMsg };
  }
}
