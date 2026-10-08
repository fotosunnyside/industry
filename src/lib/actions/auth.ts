"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withService } from "@/lib/db";
import { config, isGoogleAuthEnabled, isSupabaseAuthEnabled } from "@/lib/config";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/auth/password";
import { clearSession, createLocalSession } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/context";
import { supabaseServer } from "@/lib/auth/supabase";
import { sendEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rate-limit";

export interface AuthState {
  error?: string;
  message?: string;
  devLink?: string;
  fields?: Record<string, string>;
}

const Email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
const Password = z.string().min(10, "Use at least 10 characters.").max(200);

function safeNext(next: FormDataEntryValue | null): string {
  const v = typeof next === "string" ? next : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/app";
}

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "local";
}

export async function signUpAction(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z
    .object({ fullName: z.string().trim().min(2, "Enter your name.").max(120), email: Email, password: Password })
    .safeParse({ fullName: form.get("fullName"), email: form.get("email"), password: form.get("password") });
  const fields = { fullName: String(form.get("fullName") ?? ""), email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const ip = await clientIp();
  if (!(await rateLimit(`signup:${ip}`, 10, 60 * 60 * 1000)).ok) return { error: "Too many sign-up attempts. Try again later.", fields };
  const next = safeNext(form.get("next"));
  const planRaw = String(form.get("plan") ?? "");
  const plan = ["FREE", "SOLO", "PRO", "COMPANY"].includes(planRaw) ? `&plan=${planRaw}` : "";
  const { fullName, email, password } = parsed.data;

  if (isSupabaseAuthEnabled()) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName }, emailRedirectTo: `${config.appUrl}/auth/callback?next=/app/onboarding` },
    });
    if (error) return { error: error.message, fields };
    if (data.user) {
      await withService((tx) => tx`insert into users (id, email, full_name) values (${data.user!.id}, ${email}, ${fullName}) on conflict (id) do nothing`);
    }
    if (!data.session) return { message: "Check your email to confirm your account, then sign in." };
    redirect(`/app/onboarding?next=${encodeURIComponent(next)}${plan}`);
  }

  const created = await withService(async (tx) => {
    const [exists] = await tx`select 1 from users where lower(email) = ${email}`;
    if (exists) return null;
    const [u] = await tx<{ id: string }[]>`insert into users (email, full_name) values (${email}, ${fullName}) returning id`;
    await tx`insert into local_credentials (user_id, password_hash) values (${u.id}, ${await hashPassword(password)})`;
    return u.id;
  });
  if (!created) return { error: "An account with that email already exists. Sign in instead.", fields };
  await createLocalSession(created, email);
  redirect(`/app/onboarding?next=${encodeURIComponent(next)}${plan}`);
}

export async function signInAction(_: AuthState, form: FormData): Promise<AuthState> {
  const email = Email.safeParse(form.get("email"));
  const password = String(form.get("password") ?? "");
  const fields = { email: String(form.get("email") ?? "") };
  if (!email.success || !password) return { error: "Enter your email and password.", fields };
  const ip = await clientIp();
  if (!(await rateLimit(`signin:${ip}:${email.data}`, 8, 15 * 60 * 1000)).ok) return { error: "Too many attempts. Wait a few minutes and try again.", fields };
  const next = safeNext(form.get("next"));

  if (isSupabaseAuthEnabled()) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.signInWithPassword({ email: email.data, password });
    if (error) return { error: "Email or password is incorrect.", fields };
    redirect(next);
  }

  const user = await withService(async (tx) => {
    const [row] = await tx<{ id: string; email: string; passwordHash: string }[]>`
      select u.id, u.email, c.password_hash from users u join local_credentials c on c.user_id = u.id where lower(u.email) = ${email.data}`;
    return row ?? null;
  });
  // Verify even when the user doesn't exist to keep timing similar.
  const ok = await verifyPassword(password, user?.passwordHash ?? "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  if (!user || !ok) return { error: "Email or password is incorrect.", fields };
  await createLocalSession(user.id, user.email);
  redirect(next);
}

export async function signOutAction(): Promise<void> {
  await clearSession();
  redirect("/sign-in");
}

export async function googleSignInAction(): Promise<void> {
  if (!isGoogleAuthEnabled()) redirect("/sign-in?error=google_unavailable");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${config.appUrl}/auth/callback?next=/app` },
  });
  if (error || !data.url) redirect("/sign-in?error=google_failed");
  redirect(data.url);
}

export async function forgotPasswordAction(_: AuthState, form: FormData): Promise<AuthState> {
  const email = Email.safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  const ip = await clientIp();
  if (!(await rateLimit(`forgot:${ip}`, 5, 60 * 60 * 1000)).ok) return { error: "Too many requests. Try again later." };
  const generic = "If an account exists for that email, we sent a password reset link.";

  if (isSupabaseAuthEnabled()) {
    const supabase = await supabaseServer();
    await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${config.appUrl}/auth/callback?next=/reset-password` });
    return { message: generic };
  }

  const token = randomToken(32);
  const userId = await withService(async (tx) => {
    const [u] = await tx<{ id: string }[]>`select id from users where lower(email) = ${email.data}`;
    if (!u) return null;
    await tx`insert into auth_tokens (user_id, purpose, token_hash, expires_at) values (${u.id}, 'PASSWORD_RESET', ${sha256(token)}, now() + interval '1 hour')`;
    return u.id;
  });
  if (!userId) return { message: generic };
  const link = `${config.appUrl}/reset-password?token=${token}`;
  const { delivered } = await sendEmail({
    to: email.data,
    subject: "Reset your Industry Estimating password",
    text: `Use this link to reset your password. It expires in 1 hour.\n\n${link}\n\nIf you didn't request this, you can ignore this email.`,
  });
  if (!delivered && process.env.NODE_ENV !== "production") {
    return { message: `${generic} (Development: email delivery isn't configured, so the link is shown below.)`, devLink: link };
  }
  return { message: generic };
}

export async function resetPasswordAction(_: AuthState, form: FormData): Promise<AuthState> {
  const password = Password.safeParse(form.get("password"));
  if (!password.success) return { error: password.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "Passwords don't match." };

  if (isSupabaseAuthEnabled()) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.updateUser({ password: password.data });
    if (error) return { error: "Your reset link has expired. Request a new one." };
    redirect("/app");
  }

  const token = String(form.get("token") ?? "");
  if (!token) return { error: "This reset link is invalid. Request a new one." };
  const user = await withService(async (tx) => {
    const [row] = await tx<{ id: string; userId: string; email: string }[]>`
      select t.id, t.user_id, u.email from auth_tokens t join users u on u.id = t.user_id
      where t.token_hash = ${sha256(token)} and t.purpose = 'PASSWORD_RESET' and t.used_at is null and t.expires_at > now()`;
    if (!row) return null;
    await tx`update auth_tokens set used_at = now() where id = ${row.id}`;
    await tx`insert into local_credentials (user_id, password_hash) values (${row.userId}, ${await hashPassword(password.data)})
             on conflict (user_id) do update set password_hash = excluded.password_hash, updated_at = now()`;
    return row;
  });
  if (!user) return { error: "This reset link is invalid or has expired. Request a new one." };
  await createLocalSession(user.userId, user.email);
  redirect("/app");
}

/** Change password while signed in (Security settings). Requires the current password in local mode. */
export async function changePasswordAction(form: FormData): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in." };
  const next = Password.safeParse(form.get("password"));
  if (!next.success) return { ok: false, error: next.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { ok: false, error: "Passwords don't match." };
  if (!(await rateLimit(`change-password:${user.id}`, 5, 15 * 60 * 1000)).ok) return { ok: false, error: "Too many attempts. Try again in a few minutes." };

  if (isSupabaseAuthEnabled()) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.updateUser({ password: next.data });
    return error ? { ok: false, error: "Couldn't update your password. Sign in again and retry." } : { ok: true };
  }
  const current = String(form.get("current") ?? "");
  return withService(async (tx) => {
    const [row] = await tx<{ passwordHash: string }[]>`select password_hash from local_credentials where user_id = ${user.id}`;
    if (!row || !(await verifyPassword(current, row.passwordHash))) return { ok: false, error: "Your current password is incorrect." };
    await tx`update local_credentials set password_hash = ${await hashPassword(next.data)}, updated_at = now() where user_id = ${user.id}`;
    return { ok: true };
  });
}
