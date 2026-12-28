import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { OnboardingRoleForm } from "@/components/onboarding/onboarding-role-form";
import { safeCallbackPath } from "@/lib/safe-redirect";

export default async function OnboardingRolePage({ searchParams }: { searchParams: Promise<{ role?: string; next?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role === "admin") redirect("/admin/disputes");

  const [musicianProfile, venueProfile] = await Promise.all([
    prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
    prisma.venueProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
  ]);

  const { role, next } = await searchParams;
  const destination = safeCallbackPath(next);
  if (musicianProfile) redirect(destination ?? "/musician");
  if (venueProfile) redirect(destination ?? "/venue");

  return <OnboardingRoleForm initialRole={role === "musician" || role === "venue" ? role : null} next={destination} />;
}
