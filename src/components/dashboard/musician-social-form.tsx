"use client";

import { useState } from "react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { SocialLinks } from "@/types";
import { LINK_FIELDS, LINK_KEYS, portfolioKindsFor, sectionsFor, type LinkKey } from "@/lib/portfolio-links";

export function MusicianSocialForm({ initial, categoryGroupSlugs = [] }: { initial: SocialLinks; categoryGroupSlugs?: string[] }) {
  const [links, setLinks] = useState<SocialLinks>(initial);

  const sections = sectionsFor(portfolioKindsFor(categoryGroupSlugs));
  const shown = new Set(sections.flatMap((section) => section.keys));
  const extras = LINK_KEYS.filter((key) => !shown.has(key) && links[key]);
  const update = (key: LinkKey, value: string) => setLinks((prev) => ({ ...prev, [key]: value }));

  useFormSaveBar("musician-links", links, async (v) => {
    const res = await fetch("/api/musicians/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ socialLinks: v }),
    });
    const json = await res.json();
    if (!json.success) return json.errors?.fieldErrors?.socialLinks?.join(" ") ?? json.message ?? "Unable to save links.";
    return null;
  }, setLinks);

  return (
    <Card id="links" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Social & Portfolio Links</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted">The links below match the categories you picked. Change your categories above to see the other set.</p>
        {sections.map((section) => (
          <fieldset key={section.title} className="space-y-3">
            <legend className="text-sm font-semibold text-ink">{section.title}</legend>
            <p className="-mt-1 text-xs text-muted">{section.hint}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {section.keys.map((key) => (
                <div key={key}>
                  <label className="mb-1.5 block text-sm font-medium">{LINK_FIELDS[key].label}</label>
                  <Input aria-label={LINK_FIELDS[key].label} placeholder={LINK_FIELDS[key].placeholder} value={links[key] ?? ""} onChange={(e) => update(key, e.target.value)} />
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        {extras.length > 0 && (
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-ink">Other links</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {extras.map((key) => (
                <div key={key}>
                  <label className="mb-1.5 block text-sm font-medium">{LINK_FIELDS[key].label}</label>
                  <Input aria-label={LINK_FIELDS[key].label} placeholder={LINK_FIELDS[key].placeholder} value={links[key] ?? ""} onChange={(e) => update(key, e.target.value)} />
                </div>
              ))}
            </div>
          </fieldset>
        )}
      </CardContent>
    </Card>
  );
}
