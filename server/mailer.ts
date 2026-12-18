import nodemailer from 'nodemailer';

export interface MailDeliveryResult {
  delivered: boolean;
  provider: 'brevo' | 'smtp' | 'gmail' | 'resend' | 'preview';
  previewCode?: string;
}

export async function sendVerificationOrResetEmail(params: {
  to: string;
  subject: string;
  purpose: 'verify' | 'reset';
  code: string;
  recipientName: string;
}): Promise<MailDeliveryResult> {
  const heading =
    params.purpose === 'verify'
      ? 'Verify your Chatter email address'
      : 'Reset your Chatter password';
  const bodyText = `${heading}\n\nHi ${params.recipientName},\n\nYour 6-digit Chatter code is: ${params.code}\nThis code expires in 15 minutes. If you did not request this, you can ignore this email.`;

  // Brevo HTTPS API avoids SMTP port restrictions on some hosting platforms.
  const brevoApiKey = process.env.BREVO_API_KEY?.trim();
  const brevoFrom = process.env.BREVO_FROM?.trim() || process.env.SMTP_FROM?.trim();
  if (brevoApiKey && brevoFrom) {
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoApiKey,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: brevoFrom },
          to: [{ email: params.to }],
          subject: params.subject,
          textContent: bodyText,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) return { delivered: true, provider: 'brevo' };
      const responseText = await response.text().catch(() => '');
      console.error('Brevo API rejected Chatter email:', response.status, responseText.slice(0, 500));
    } catch (error) {
      console.error('Unable to reach Brevo email API:', error);
    }
    return { delivered: false, provider: 'brevo' };
  }

  // Generic SMTP supports other SMTP providers.
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpFrom = process.env.SMTP_FROM?.trim();

  if (smtpHost && smtpUser && smtpPass && smtpFrom && Number.isFinite(smtpPort)) {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      requireTLS: smtpPort === 587,
      auth: { user: smtpUser, pass: smtpPass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    try {
      await transporter.sendMail({
        from: smtpFrom,
        to: params.to,
        subject: params.subject,
        text: bodyText,
      });
      return { delivered: true, provider: 'smtp' };
    } catch (error) {
      console.error('SMTP provider rejected Chatter email:', error);
      return { delivered: false, provider: 'smtp' };
    } finally {
      transporter.close();
    }
  }

  // Gmail SMTP remains available as an alternative.
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\\s+/g, '');
  if (gmailUser && gmailAppPassword) {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: gmailUser, pass: gmailAppPassword },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    try {
      await transporter.sendMail({
        from: `Chatter <${gmailUser}>`,
        to: params.to,
        subject: params.subject,
        text: bodyText,
      });
      return { delivered: true, provider: 'gmail' };
    } catch (error) {
      console.error('Gmail SMTP rejected Chatter email:', error);
      return { delivered: false, provider: 'gmail' };
    } finally {
      transporter.close();
    }
  }

  // Resend remains an optional alternative.
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.EMAIL_FROM?.trim();
  if (apiKey && fromAddress) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [params.to],
          subject: params.subject,
          text: bodyText,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) return { delivered: true, provider: 'resend' };
      const responseText = await res.text().catch(() => '');
      console.error('Resend rejected Chatter email:', res.status, responseText.slice(0, 500));
    } catch (error) {
      console.error('Unable to reach Resend email API:', error);
    }
    return { delivered: false, provider: 'resend' };
  }

  return {
    delivered: false,
    provider: 'preview',
    previewCode: process.env.NODE_ENV !== 'production' ? params.code : undefined,
  };
}
