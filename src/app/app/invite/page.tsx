import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { requireUser } from "@/lib/auth/context";
import { sha256 } from "@/lib/auth/password";
import { withService } from "@/lib/db";
import { AcceptInvite } from "./accept-invite";

export const metadata: Metadata = { title: "Join your team" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ searchParams }: PageProps<"/app/invite">) {
  const user = await requireUser();
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token.slice(0, 200) : "";
  // Token lookup by hash only reveals the inviting company's name to the holder of the secret link.
  const invite = token
    ? (await withService((tx) => tx<{ companyName: string; email: string; role: string }[]>`
        select c.name as company_name, i.email, i.role from company_invitations i join companies c on c.id = i.company_id
        where i.token_hash = ${sha256(token)} and i.accepted_at is null and i.expires_at > now()`))[0]
    : undefined;
  return (
    <main id="main" tabIndex={-1} className="grid min-h-dvh place-items-center bg-steel/50 px-4 py-10">
      <div className="w-full max-w-md space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
        <Logo />
        {!invite ? (
          <>
            <h1 className="font-display text-2xl font-bold text-navy">Invitation not found</h1>
            <p className="text-sm text-muted-foreground">This invitation link is invalid, already used, or expired. Ask your teammate to send a new one.</p>
            <Link href="/app" className="text-sm font-semibold underline">Go to the app</Link>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-bold text-navy">Join {invite.companyName}</h1>
            <p className="text-sm text-muted-foreground">
              You&apos;ve been invited as <strong>{invite.role.toLowerCase()}</strong>. You&apos;re signed in as {user.email}.
            </p>
            {invite.email.toLowerCase() !== user.email.toLowerCase() ? (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                This invitation was sent to {invite.email}. Sign out and sign in with that email to accept it.
              </p>
            ) : (
              <AcceptInvite token={token} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
