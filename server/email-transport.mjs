import nodemailer from 'nodemailer';

export const emailTransportMode = (env = process.env) => !env.CASA_EMAIL_TRANSPORT || env.CASA_EMAIL_TRANSPORT === 'gateway'
  ? 'gateway' : env.CASA_EMAIL_TRANSPORT === 'smtp' ? 'smtp' : 'invalid';

export function smtpConfiguration(env = process.env) {
  const mode = emailTransportMode(env);
  if (mode === 'gateway') return { ready: true, mode };
  if (mode === 'invalid') return { ready: false, mode, reason: 'The email transport setting is invalid. Ask the site owner to correct it.' };
  const port = Number(env.SMTP_PORT || 465);
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || ![465, 587].includes(port)) {
    return { ready: false, mode: 'smtp', reason: 'SMTP sender settings are incomplete. Ask the site owner to configure the sender.' };
  }
  return { ready: true, mode: 'smtp', host: env.SMTP_HOST, port, user: env.SMTP_USER,
    pass: env.SMTP_PASS, from: env.SMTP_FROM || env.SMTP_USER,
    fromName: env.SMTP_FROM_NAME || 'Casa Hijama' };
}

function beforeSend(code) {
  const error = new Error(code);
  error.code = code;
  error.preSend = true;
  return error;
}

function knownPreSend(error) {
  const command = String(error?.command || '').toUpperCase();
  return ['CONN', 'EHLO', 'STARTTLS', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(command)
    || ['EAUTH', 'EENVELOPE', 'ENOTFOUND', 'ECONNREFUSED'].includes(error?.code);
}

// Response-shaped result preserves the existing outbox acknowledgement contract.
// An SMTP acceptance is not proof that a recipient inbox received the message.
export async function sendCasaMail(mail, { gatewayUrl, env = process.env,
  createTransport = nodemailer.createTransport, fetchImpl = fetch } = {}) {
  if (emailTransportMode(env) === 'gateway') {
    return fetchImpl(gatewayUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mail), signal: AbortSignal.timeout(5000) });
  }
  const config = smtpConfiguration(env);
  if (!config.ready) throw beforeSend('SMTP_NOT_CONFIGURED');
  if (!Array.isArray(mail.to) || mail.to.length !== 1 || !mail.to[0]) throw beforeSend('SMTP_RECIPIENT_INVALID');
  let transport;
  try {
    transport = createTransport({ host: config.host, port: config.port, secure: config.port === 465,
      requireTLS: config.port === 587, auth: { user: config.user, pass: config.pass },
      tls: { rejectUnauthorized: true }, connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000 });
    const result = await transport.sendMail({ from: { name: config.fromName, address: config.from },
      to: mail.to[0], subject: mail.subject, text: mail.text, replyTo: mail.replyTo });
    if (!result?.messageId || !result?.accepted?.includes(mail.to[0])) throw new Error('SMTP_ACK_UNCERTAIN');
    return { ok: true, json: async () => ({ success: true, messageId: result.messageId }) };
  } catch (error) {
    if (error?.preSend || knownPreSend(error)) throw beforeSend('SMTP_PRE_SEND');
    throw new Error('SMTP_HANDOFF_UNCERTAIN');
  } finally {
    transport?.close?.();
  }
}
