import nodemailer from "nodemailer";

export type Mail = { to: string; subject: string; html: string; text?: string };

// Adapter pattern (spec §12.1): real SMTP when configured, console fallback
// otherwise (dev / mock default — never fail boot for missing mail config).
const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT ?? 587);
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;
const from =
  process.env.SMTP_FROM ?? "Alffy Educom <no-reply@alffyeducom.com>";

const transporter =
  host && user && pass
    ? nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } })
    : null;

export async function sendMail(mail: Mail): Promise<void> {
  if (!transporter) {
    console.log(`[mail:mock] to=${mail.to} subject=${mail.subject}`);
    return;
  }
  await transporter.sendMail({ from, ...mail });
}

export function otpEmail(otp: string): Pick<Mail, "subject" | "html"> {
  return {
    subject: "Your Alffy Educom verification code",
    html: `<p>Your verification code is <strong>${otp}</strong>. It expires in 5 minutes.</p>`,
  };
}
