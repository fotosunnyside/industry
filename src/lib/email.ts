import "server-only";

/**
 * Transactional email. Uses Resend when RESEND_API_KEY is configured; otherwise
 * logs to the server console (development) and reports that delivery is not configured.
 */
export async function sendEmail(msg: { to: string; subject: string; text: string }): Promise<{ delivered: boolean }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email:dev] To: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}`);
    return { delivered: false };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "Industry Estimating <no-reply@industryestimating.com>", to: msg.to, subject: msg.subject, text: msg.text }),
  });
  return { delivered: res.ok };
}
