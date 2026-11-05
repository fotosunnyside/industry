import { DisplaySettings } from "@/components/a11y/display-settings";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-2"><Logo /><DisplaySettings /></div>
        <div className="flex flex-1 items-center justify-center py-10">
          <main id="main" tabIndex={-1} className="w-full max-w-sm">{children}</main>
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-navy lg:block">
        <div className="bg-grid absolute inset-0 opacity-40 invert" aria-hidden />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <span className="mb-6 inline-block h-2 w-12 rounded-full bg-brand" />
          <p className="max-w-md font-display text-3xl leading-tight font-extrabold">Tell us what you&apos;re building. We&apos;ll help you price the job.</p>
          <p className="mt-4 max-w-md text-white/70">Scope → quantity → cost → price → proposal → actual. Every number explainable, every cost yours.</p>
        </div>
      </div>
    </div>
  );
}
