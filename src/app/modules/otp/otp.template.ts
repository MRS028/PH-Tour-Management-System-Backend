/** Verification email (HTML + plain text). Inline styles for email-client support. */
export const verificationEmail = (name: string, code: string, minutes: number) => {
  const digits = code
    .split("")
    .map(
      (d) =>
        `<td style="padding:0 4px"><div style="width:44px;height:52px;line-height:52px;border:1px solid #E2E8F0;border-radius:10px;background:#F8FAFC;font-size:24px;font-weight:700;color:#0F172A;text-align:center;font-family:Arial,sans-serif">${d}</div></td>`,
    )
    .join("");

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#F1F5F9;padding:32px 12px;font-family:Arial,Helvetica,sans-serif;color:#0F172A">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td align="center">
        <table role="presentation" width="100%" style="max-width:480px;background:#FFFFFF;border-radius:16px;border:1px solid #E2E8F0" cellpadding="0" cellspacing="0">
          <tr><td style="padding:28px 32px 0">
            <div style="display:inline-block;background:#6366F1;color:#fff;border-radius:10px;padding:8px 12px;font-weight:700">✈ TourPro</div>
          </td></tr>
          <tr><td style="padding:24px 32px 8px">
            <h1 style="margin:0 0 8px;font-size:22px">Verify your email</h1>
            <p style="margin:0;color:#64748B;font-size:15px;line-height:1.6">Hi ${name}, welcome to TourPro! Enter this code to verify your email address and activate your account.</p>
          </td></tr>
          <tr><td align="center" style="padding:20px 32px">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>${digits}</tr></table>
          </td></tr>
          <tr><td style="padding:0 32px 28px">
            <p style="margin:0;color:#64748B;font-size:13px;line-height:1.6">The code expires in ${minutes} minutes. If you didn't create a TourPro account, you can safely ignore this email.</p>
          </td></tr>
        </table>
        <p style="color:#94A3B8;font-size:12px;margin-top:16px">© TourPro · Dhaka, Bangladesh</p>
      </td></tr>
    </table>
  </body>
</html>`;

  const text = `Hi ${name},\n\nYour TourPro verification code is: ${code}\nIt expires in ${minutes} minutes.\n\nIf you didn't create an account, ignore this email.`;

  return { subject: `${code} is your TourPro verification code`, html, text };
};
