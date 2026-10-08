"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  forgotPasswordAction,
  googleSignInAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
  type AuthState,
} from "@/lib/actions/auth";

function FormError({ state }: { state: AuthState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>;
  if (state.message)
    return (
      <div role="status" className="rounded-lg bg-success/10 px-3 py-2 text-sm text-foreground">
        {state.message}
        {state.devLink && (
          <a href={state.devLink} className="mt-2 block break-all font-medium text-navy underline">
            {state.devLink}
          </a>
        )}
      </div>
    );
  return null;
}

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" size="lg" variant="brand" className="w-full" disabled={pending}>
      {pending && <Loader2 className="animate-spin" />} {children}
    </Button>
  );
}

function GoogleButton() {
  return (
    <form action={googleSignInAction}>
      <Button type="submit" variant="outline" size="lg" className="w-full">
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
          <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.4-1.6 4.1-5.4 4.1-3.3 0-5.9-2.7-5.9-6s2.6-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.6 14.6 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.2 0-.6-.1-1.1-.2-1.6H12z" />
        </svg>
        Continue with Google
      </Button>
    </form>
  );
}

function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function SignInForm({ next, google }: { next?: string; google: boolean }) {
  const [state, action, pending] = useActionState(signInAction, {});
  return (
    <div className="space-y-5">
      {google && (
        <>
          <GoogleButton />
          <Divider />
        </>
      )}
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={next ?? "/app"} />
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.fields?.email} />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">Forgot password?</Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <FormError state={state} />
        <Submit pending={pending}>Sign In</Submit>
      </form>
    </div>
  );
}

export function SignUpForm({ next, google, plan }: { next?: string; google: boolean; plan?: string }) {
  const [state, action, pending] = useActionState(signUpAction, {});
  return (
    <div className="space-y-5">
      {google && (
        <>
          <GoogleButton />
          <Divider />
        </>
      )}
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={next ?? "/app"} />
        <input type="hidden" name="plan" value={plan ?? ""} />
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Your name</Label>
          <Input id="fullName" name="fullName" autoComplete="name" required defaultValue={state.fields?.fullName} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.fields?.email} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
          <p className="text-xs text-muted-foreground">At least 10 characters.</p>
        </div>
        <FormError state={state} />
        <Submit pending={pending}>Create account</Submit>
        <p className="text-center text-xs text-muted-foreground">
          By creating an account you agree to the <Link href="/terms" className="underline">Terms of Service</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </form>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(forgotPasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <FormError state={state} />
      <Submit pending={pending}>Send reset link</Submit>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token?: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token ?? ""} />
      <div className="space-y-1.5">
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm password</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
      </div>
      <FormError state={state} />
      <Submit pending={pending}>Update password</Submit>
    </form>
  );
}
