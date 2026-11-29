// Email for every FRC app: Brevo's HTTP API, one branded HTML layout, ready-made templates and
// campaigns. No dependencies, plain ESM, so it runs from node_modules or copied into a repo.
const API = 'https://api.brevo.com/v3';
export const DEFAULT_FROM = 'Jinx 🐈‍⬛ <hello@futile.studio>';

/** "Name <address>" as Brevo wants it. */
export function parseSender(from) {
  const m = /^(.*?)\s*<([^>]+)>$/.exec(from.trim());
  return m ? { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2].trim() } : { email: from.trim() };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function safeUrl(u) {
  const url = new URL(u);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`not an http(s) link: ${u}`);
  return url.href;
}

/**
 * One email as HTML and plain text, built from the same parts. Every part is text and gets
 * escaped; links must be http(s). `unsubscribe` adds Brevo's unsubscribe link (campaigns need it).
 */
export function layout({ app, subject, title = subject, lines = [], button, note, image, preheader = '', unsubscribe = false }) {
  const btn = button && { label: button.label, url: safeUrl(button.url) };
  const img = image && safeUrl(image);
  const p = (t, style) => `<p style="margin:0 0 16px;${style}">${esc(t).replace(/\n/g, '<br>')}</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f2ee;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1b19">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden">
${img ? `<tr><td><img src="${esc(img)}" alt="" width="560" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ''}
<tr><td style="padding:32px 32px 16px;font-size:16px;line-height:1.55">
<p style="margin:0 0 24px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#7a766e">${esc(app)}</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:650">${esc(title)}</h1>
${lines.map((l) => p(l, '')).join('\n')}
${btn ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:8px;background:#1c1b19"><a href="${esc(btn.url)}" style="display:inline-block;padding:12px 22px;color:#ffffff;text-decoration:none;font-weight:600">${esc(btn.label)}</a></td></tr></table>
<p style="margin:0 0 16px;font-size:13px;color:#7a766e">Button not working? Paste this into your browser:<br><a href="${esc(btn.url)}" style="color:#7a766e;word-break:break-all">${esc(btn.url)}</a></p>` : ''}
${note ? p(note, 'font-size:13px;color:#7a766e') : ''}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:#9a958c">${esc(app)}${unsubscribe ? ' · <a href="{{ unsubscribe }}" style="color:#9a958c">Unsubscribe</a>' : ''}</p>
</td></tr></table></body></html>`;
  const text = [title, ...lines, btn && `${btn.label}:\n${btn.url}`, note, unsubscribe && 'Unsubscribe: {{ unsubscribe }}', app]
    .filter(Boolean)
    .join('\n\n');
  return { subject, html, text };
}

// --- templates: each returns { subject, html, text } for send() -------------------------------

export const passwordReset = ({ app, url, minutes = 60 }) =>
  layout({
    app,
    subject: `Reset your ${app} password`,
    preheader: `This link works for ${minutes} minutes.`,
    lines: ['Someone asked to reset the password for this account. To choose a new one, use the button below.'],
    button: { label: 'Choose a new password', url },
    note: `The link works for ${minutes} minutes and only once. If it was not you, ignore this email: your password stays as it is.`,
  });

export const verifyEmail = ({ app, url, hours = 24 }) =>
  layout({
    app,
    subject: `Confirm your ${app} email`,
    preheader: 'One click and you are in.',
    lines: [`Confirm this address to finish setting up your ${app} account.`],
    button: { label: 'Confirm email', url },
    note: `The link works for ${hours} hours. If you did not sign up, ignore this email.`,
  });

/** Status changes, announcements, release notes: anything that is a title, a few lines and maybe a link. */
export const update = ({ app, subject, title, lines, button, note, image }) => layout({ app, subject, title, lines, button, note, image, preheader: lines?.[0] });

/** A picture with a short personal message under it. */
export const postcard = ({ app, image, message, from, subject = `A postcard from ${from}` }) =>
  layout({ app, subject, title: `From ${from}`, image, lines: [message], preheader: message });

// --- sending ----------------------------------------------------------------------------------

/**
 * One mailer per app. Without an API key nothing is sent: send() logs the subject and returns null,
 * so local development works. Link-carrying bodies are never logged, they are credentials.
 */
export function createMailer({ apiKey, from = DEFAULT_FROM, app, log = console } = {}) {
  const sender = parseSender(from);
  async function call(path, body) {
    const r = await fetch(API + path, {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`brevo ${path} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.status === 204 ? null : r.json();
  }

  return {
    enabled: Boolean(apiKey),
    /** Transactional mail. Resolves to Brevo's messageId; throws when Brevo refuses it. */
    async send(to, { subject, html, text }, { replyTo, tags } = {}) {
      if (!apiKey) {
        log.warn?.(`[mail] ${app ?? ''} not sent, no BREVO_API_KEY: ${subject}`);
        return null;
      }
      const { messageId } = await call('/smtp/email', {
        sender,
        to: [].concat(to).map((email) => ({ email })),
        subject,
        htmlContent: html,
        textContent: text,
        ...(replyTo && { replyTo: parseSender(replyTo) }),
        ...(tags && { tags }),
      });
      return messageId;
    },
    /** A Brevo campaign to contact lists. Sent at once unless scheduledAt (Date or ISO string) is given. Resolves to its id. */
    async campaign({ name, listIds, scheduledAt, ...mail }) {
      if (!apiKey) throw new Error('no BREVO_API_KEY');
      const { subject, html } = mail.html ? mail : layout({ app, unsubscribe: true, ...mail });
      const { id } = await call('/emailCampaigns', {
        name: name ?? subject,
        subject,
        sender,
        htmlContent: html,
        recipients: { listIds },
        ...(scheduledAt && { scheduledAt: new Date(scheduledAt).toISOString() }),
      });
      if (!scheduledAt) await call(`/emailCampaigns/${id}/sendNow`, {});
      return id;
    },
  };
}
