export interface MailDeliveryResult {
  delivered: boolean;
  provider: 'resend' | 'preview';
  previewCode?: string;
}

export async function sendVerificationOrResetEmail(params: {
  to: string;
  subject: string;
  purpose: 'verify' | 'reset';
  code: string;
  recipientName: string;
}): Promise<MailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.EMAIL_FROM?.trim() || 'Chatter <noreply@chatter.app>';

  if (apiKey) {
    try {
      const heading =
        params.purpose === 'verify'
          ? 'Verify your Chatter email address'
          : 'Reset your Chatter password';
      const bodyText = `${heading}\n\nHi ${params.recipientName},\n\nYour 6-digit Chatter verification code is: ${params.code}\nThis code expires in 15 minutes.`;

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
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        return { delivered: true, provider: 'resend' };
      }
      const responseText = await res.text().catch(() => '');
      console.error('Resend rejected Chatter email:', res.status, responseText.slice(0, 500));
    } catch (error) {
      console.error('Unable to reach Resend email API:', error);
    }
  }

  return {
    delivered: false,
    provider: 'preview',
    previewCode: process.env.NODE_ENV !== 'production' ? params.code : undefined,
  };
}
