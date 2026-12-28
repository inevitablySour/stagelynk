import Link from "next/link";
import { LogoMark } from "@/components/brand/logo-mark";
import { APP_NAME } from "@/config";
import { AmbientGlow } from "@/components/common/ambient-glow";

export function AuthLayout({ children, maxWidth = "max-w-md" }: { children: React.ReactNode; maxWidth?: string }) {
  return (
    <div className="display-headings relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-page px-4 py-12">
      <AmbientGlow />
      <div className={`relative w-full ${maxWidth}`}>
        <Link href="/" className="mb-8 flex items-center justify-center gap-2 font-bold text-xl">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-fill text-on-brand">
            <LogoMark className="h-6 w-6" />
          </div>
          <span className="text-brand">{APP_NAME}</span>
        </Link>
        {children}
      </div>
    </div>
  );
}
