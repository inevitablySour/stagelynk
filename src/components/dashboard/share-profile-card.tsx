"use client";

import Link from "next/link";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Share2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { SharePanel } from "@/components/common/share-panel";

/** The creative's short profile link with ways to share it. The first share ticks off the checklist step. */
export function ShareProfileCard({ url, profilePath, stageName, alreadyShared }: { url: string; profilePath: string; stageName: string; alreadyShared: boolean }) {
  const router = useRouter();
  const recorded = useRef(alreadyShared);
  function onShared() {
    if (recorded.current) return;
    recorded.current = true;
    fetch("/api/musicians/me/share", { method: "POST" }).then((res) => { if (res.ok) router.refresh(); }).catch(() => { recorded.current = false; });
  }
  return (
    <Card id="share-profile" className="panel-soft scroll-mt-32">
      <CardContent className="grid gap-6 p-5 sm:p-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-10">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-ink"><Share2 className="h-5 w-5 text-brand" aria-hidden />Share your profile</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">Your short link for social media, your bio and messages to people who hire you. Anyone who opens it can see your work and book you.</p>
          <Link href={profilePath} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">See your public profile<ArrowUpRight className="h-4 w-4" aria-hidden /></Link>
        </div>
        <SharePanel url={url} title={`${stageName} on IndieCentral`} text="See my work and book me on IndieCentral:" onShared={onShared} />
      </CardContent>
    </Card>
  );
}
