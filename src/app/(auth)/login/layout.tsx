import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { homeForRole } from "@/lib/role-home";

/** Someone already signed in goes straight to their dashboard instead of signing in again. */
export default async function SignedOutOnlyLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (session?.user?.id) redirect(homeForRole(session.user.role));
  return children;
}
