"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useFormSaveBar } from "@/components/common/save-bar";
import type { Credential, CredentialType } from "@/types";

const TYPE_LABELS: Record<CredentialType, string> = {
  degree: "Degree",
  certificate: "Certificate",
  license: "License",
  award: "Award",
};

type DraftCredential = Omit<Credential, "id"> & { id?: string };

export function CredentialsManager({ initial }: { initial: Credential[] }) {
  const [credentials, setCredentials] = useState<DraftCredential[]>(initial);
  function addCredential() {
    setCredentials((prev) => [...prev, { type: "certificate", title: "", issuer: "", year: undefined }]);
  }

  function updateCredential(index: number, patch: Partial<DraftCredential>) {
    setCredentials((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  function removeCredential(index: number) {
    setCredentials((prev) => prev.filter((_, i) => i !== index));
  }

  useFormSaveBar("credentials", credentials, async (value) => {
    const res = await fetch("/api/musicians/me/credentials", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credentials: value
          .filter((c) => c.title.trim())
          .map((c) => ({ type: c.type, title: c.title, issuer: c.issuer, year: c.year })),
      }),
    });
    const json = await res.json();
    return json.success ? null : (json.message ?? "Unable to save credentials.");
  }, setCredentials);

  return (
    <Card id="credentials" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Credentials</CardTitle>
        <CardDescription>
          Degrees, certificates, licenses, or awards that help clients judge your experience.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {credentials.map((credential, index) => (
          <div key={credential.id ?? index} className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3">
            <div className="w-32">
              <label className="mb-1 block text-xs font-medium text-muted">Type</label>
              <select aria-label="Type"
                value={credential.type}
                onChange={(e) => updateCredential(index, { type: e.target.value as CredentialType })}
                className="h-9 w-full rounded-lg border border-field bg-surface px-2 text-sm"
              >
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-xs font-medium text-muted">Title</label>
              <Input aria-label="Title"
                placeholder="e.g. Sound Engineering Diploma"
                value={credential.title}
                onChange={(e) => updateCredential(index, { title: e.target.value })}
              />
            </div>
            <div className="min-w-[140px] flex-1">
              <label className="mb-1 block text-xs font-medium text-muted">Issued by</label>
              <Input aria-label="Issued by"
                placeholder="e.g. Point Blank Music School"
                value={credential.issuer}
                onChange={(e) => updateCredential(index, { issuer: e.target.value })}
              />
            </div>
            <div className="w-24">
              <label className="mb-1 block text-xs font-medium text-muted">Year</label>
              <Input aria-label="Year"
                type="number"
                value={credential.year ?? ""}
                onChange={(e) => updateCredential(index, { year: e.target.value ? Number(e.target.value) : undefined })}
              />
            </div>
            <Button type="button" variant="outline" size="sm" aria-label="Remove this credential" onClick={() => removeCredential(index)}>
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        ))}

        <Button type="button" variant="outline" onClick={addCredential}>
          <Plus className="mr-2 h-4 w-4" /> Add credential
        </Button>
      </CardContent>
    </Card>
  );
}
