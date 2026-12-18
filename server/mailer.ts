import nodemailer from 'nodemailer';

export interface MailDeliveryResult {
  delivered: boolean;
  provider: 'gmail' | 'resend' | 'preview';
  previewCode?: string;
}

export async function sendVerificationOrResetEmail(params: {
  to: string;
  subject: string;
  purpose: 'verify' | 'reset';
  code: string;
  recipientName: string;
}): Promise<MailDeliveryResult> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  const heading =
    params.purpose === 'verify'
      ? 'Verify your Chatter email address'
      : 'Reset your Chatter password';
  const bodyText = `${heading}\n\nHi ${params.recipientName},\n\nYour 6-digit Chatter code is: ${params.code}\nThis code expires in 15 minutes. If you did not request this, you can ignore this email.`;

  // Gmail SMTP works without a custom domain. Use a Google App Password,
  // never the account's normal password.
  if (gmailUser && gmailAppPassword) {
    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: gmailUser, pass: gmailAppPassword },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
      await transporter.sendMail({
        from: `Chatter <${gmailUser}>`,
        to: params.to,
        subject: params.subject,
        text: bodyText,
      });
      transporter.close();
      return { delivered: true, provider: 'gmail' };
    } catch (error) {
      console.error('Gmail SMTP rejected Chatter email:', error);
      return { delivered: false, provider: 'gmail' };
    }
  }

  // Keep Resend as an optional alternative when Gmail SMTP is not configured.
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
