/** Shared, email-client-safe HTML layout (inline styles, tables). */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export interface EmailRow {
  label: string;
  value: string;
}

interface LayoutOptions {
  /** small coloured label above the title, e.g. "Payment received" */
  badge?: { text: string; color: string };
  title: string;
  intro: string;
  rows?: EmailRow[];
  cta?: { text: string; url: string };
  outro?: string;
}

export const emailLayout = ({ badge, title, intro, rows = [], cta, outro }: LayoutOptions) => {
  const rowsHtml = rows
    .map(
      (r) =>
        `<tr><td style="padding:8px 0;color:#64748B;font-size:14px">${esc(r.label)}</td><td style="padding:8px 0;color:#0F172A;font-size:14px;font-weight:600;text-align:right">${esc(r.value)}</td></tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#F1F5F9;padding:32px 12px;font-family:Arial,Helvetica,sans-serif;color:#0F172A">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
      <table role="presentation" width="100%" style="max-width:520px;background:#FFFFFF;border-radius:16px;border:1px solid #E2E8F0" cellpadding="0" cellspacing="0">
        <tr><td style="padding:28px 32px 0">
          <div style="display:inline-block;background:#6366F1;color:#fff;border-radius:10px;padding:8px 12px;font-weight:700">✈ TourPro</div>
        </td></tr>
        <tr><td style="padding:24px 32px 8px">
          ${badge ? `<div style="display:inline-block;margin-bottom:10px;padding:4px 10px;border-radius:999px;background:${badge.color}1A;color:${badge.color};font-size:12px;font-weight:700">${esc(badge.text)}</div>` : ""}
          <h1 style="margin:0 0 8px;font-size:22px">${esc(title)}</h1>
          <p style="margin:0;color:#64748B;font-size:15px;line-height:1.6;white-space:pre-line">${esc(intro)}</p>
        </td></tr>
        ${rows.length ? `<tr><td style="padding:12px 32px"><table role="presentation" width="100%" style="border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0">${rowsHtml}</table></td></tr>` : ""}
        ${cta ? `<tr><td style="padding:16px 32px"><a href="${cta.url}" style="display:inline-block;background:#6366F1;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${esc(cta.text)}</a></td></tr>` : ""}
        ${outro ? `<tr><td style="padding:8px 32px 28px"><p style="margin:0;color:#64748B;font-size:13px;line-height:1.6">${esc(outro)}</p></td></tr>` : `<tr><td style="height:20px"></td></tr>`}
      </table>
      <p style="color:#94A3B8;font-size:12px;margin-top:16px">© TourPro · Dhaka, Bangladesh · hello@tourpro.app</p>
    </td></tr></table>
  </body>
</html>`;

  const text = [title, "", intro, "", ...rows.map((r) => `${r.label}: ${r.value}`), cta ? `\n${cta.text}: ${cta.url}` : "", outro ? `\n${outro}` : ""].join("\n");
  return { html, text };
};
