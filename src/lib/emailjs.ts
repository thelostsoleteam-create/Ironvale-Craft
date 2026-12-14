import emailjs from '@emailjs/browser';

export const EMAILJS_CONFIG = {
  serviceId: import.meta.env.VITE_EMAILJS_SERVICE_ID || 'service_ufjq3ra',
  templateId: import.meta.env.VITE_EMAILJS_TEMPLATE_ID || 'template_991agxe',
  publicKey: import.meta.env.VITE_EMAILJS_PUBLIC_KEY || 'EFhHzAX6B_x5zEn5k',
} as const;

export interface SendEmailParams {
  toEmail: string;
  toName?: string;
  subject: string;
  message: string;
  otpCode?: string;
  fromName?: string;
  replyTo?: string;
}

export async function sendEmailViaEmailJs(params: SendEmailParams): Promise<void> {
  const cleanEmail = params.toEmail.trim();
  const recipientName = (params.toName || '').trim() || cleanEmail.split('@')[0] || 'Player';
  const otp = (params.otpCode || '').trim();

  const templateParams = {
    to_email: cleanEmail,
    email: cleanEmail,
    user_email: cleanEmail,
    to_name: recipientName,
    name: recipientName,
    user_name: recipientName,
    from_name: params.fromName?.trim() || 'Ironvale Craft',
    reply_to: params.replyTo?.trim() || 'rahinemp@gmail.com',
    subject: params.subject.trim(),
    title: params.subject.trim(),
    message: params.message.trim(),
    otp_code: otp,
    otp: otp,
    passcode: otp,
    realm_name: 'Ironvale Craft',
  };

  await emailjs.send(
    EMAILJS_CONFIG.serviceId,
    EMAILJS_CONFIG.templateId,
    templateParams,
    {
      publicKey: EMAILJS_CONFIG.publicKey,
    }
  );
}

export const EMAILJS_TEMPLATE_HTML = `<div style="margin:0;padding:24px;background-color:#0b0d0e;font-family:Arial,Helvetica,sans-serif;color:#f0ede6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#13171a;border:1px solid #262d33;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid #262d33;background-color:#0f1316;">
        <div style="font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#10b981;">Ironvale Craft</div>
        <h1 style="margin:8px 0 0;font-size:20px;line-height:1.3;color:#f0ede6;">{{subject}}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 28px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#d6dce2;">Hello {{to_name}},</p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#cbd5e1;white-space:pre-line;">{{message}}</p>
        <div style="margin:18px 0;padding:16px 20px;background-color:#0e1114;border:1px solid #1f2937;border-radius:8px;text-align:center;">
          <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#8a939e;margin-bottom:6px;">Verification / Reference Code (if applicable)</div>
          <div style="font-family:'Courier New',monospace;font-size:26px;font-weight:700;letter-spacing:6px;color:#10b981;">{{otp_code}}</div>
        </div>
        <p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#8a939e;">If you have questions, reply directly to {{reply_to}}.</p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;border-top:1px solid #262d33;background-color:#0f1316;font-size:12px;color:#7c858f;">
        Sent by {{from_name}} · Ironvale Craft Community
      </td>
    </tr>
  </table>
</div>`;
