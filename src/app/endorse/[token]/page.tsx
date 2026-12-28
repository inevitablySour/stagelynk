import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import { EndorseForm } from "@/components/endorsements/endorse-form";
import { auth } from "@/lib/auth";
import { loadInvite } from "@/lib/endorsements";
import { MediaPlayer } from "@/components/artists/media-player";

export const metadata: Metadata = { title: "Endorse an artist", robots: { index: false } };

export default async function EndorsePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const loaded = await loadInvite(token);
  const session = await auth();
  const next = encodeURIComponent(`/endorse/${token}`);

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-page">
        <section className="mx-auto max-w-xl px-4 py-14 sm:px-6">
          {"error" in loaded ? (
            <>
              <h1 className="text-2xl font-bold text-ink">This link can&apos;t be used</h1>
              <p className="mt-3 text-muted">{loaded.error === "expired" ? "This invite has expired. Ask the artist for a new one." : "The link is no longer active. Ask the artist for a new one."}</p>
            </>
          ) : (
            <>
              <p className="eyebrow mb-2">Endorsement</p>
              <h1 className="text-2xl font-bold text-ink sm:text-3xl">Endorse {loaded.invite.musician.stageName}</h1>
              {loaded.invite.work ? (
                <>
                  <p className="mt-3 text-muted">{loaded.invite.musician.stageName} asked what you think of one piece of their work. Your words appear under it on their profile once they approve them.</p>
                  <figure className="mt-6 space-y-3 rounded-2xl border border-line bg-surface p-4">
                    <MediaPlayer item={{ url: loaded.invite.work.url, title: loaded.invite.work.title || undefined }} />
                    <figcaption className="px-1">
                      <span className="block font-semibold text-ink">{loaded.invite.work.title || "Untitled work"}</span>
                      {(loaded.invite.work.year || loaded.invite.work.role) && <span className="text-sm text-muted">{[loaded.invite.work.year, loaded.invite.work.role].filter(Boolean).join(" · ")}</span>}
                    </figcaption>
                  </figure>
                </>
              ) : (
                <p className="mt-3 text-muted">{loaded.invite.musician.stageName} asked you to share what it was like to work with them. Your words appear on their profile once they approve them.</p>
              )}
              <div className="mt-6">
                {loaded.invite.audience === "members" && !session?.user ? (
                  <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
                    <p className="text-sm text-ink">This artist is collecting endorsements from IndieCentral members. Log in or create a free account to continue.</p>
                    <div className="flex gap-2">
                      <Button asChild><Link href={`/login?callbackUrl=${next}`}>Log in</Link></Button>
                      <Button asChild variant="outline"><Link href={`/register?callbackUrl=${next}`}>Sign up</Link></Button>
                    </div>
                  </div>
                ) : (
                  <EndorseForm token={token} artistName={loaded.invite.musician.stageName} workTitle={loaded.invite.work ? loaded.invite.work.title || "this work" : undefined} signedIn={Boolean(session?.user)} signedInName={session?.user?.name ?? undefined} />
                )}
              </div>
            </>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
