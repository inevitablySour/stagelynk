"use client";

import { useEffect, useState } from "react";
import { CreditCard, CheckCircle2, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookingPaymentStep } from "@/components/artists/booking-payment-step";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface PaymentMethod {
  id: string;
  brand: string;
  last4: string;
  expMonth?: number;
  expYear?: number;
}

interface PaymentMethodsManagerProps {
  endpoint?: string;
  description?: string;
}

export function PaymentMethodsManager({
  endpoint = "/api/venues/me/payment-methods",
  description = "Charged when a creative accepts your booking request, or when you confirm an applicant to an open call.",
}: PaymentMethodsManagerProps) {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [ask, askDialog] = useConfirm();

  const label = (m: PaymentMethod) => `${m.brand.charAt(0).toUpperCase()}${m.brand.slice(1)} ending ${m.last4}`;

  async function loadMethods() {
    setLoading(true);
    setLoadFailed(false);
    try {
      const json = await fetch(endpoint).then((res) => res.json());
      if (!json.success) throw new Error(json.message);
      setMethods(json.data.paymentMethods);
      setDefaultId(json.data.defaultPaymentMethodId);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  /** PUT/DELETE against the endpoint; returns the server's message on failure. */
  async function send(method: "PUT" | "DELETE", paymentMethodId: string): Promise<string | null> {
    const json = await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentMethodId }),
    }).then((res) => res.json()).catch(() => null);
    return json?.success ? null : json?.message ?? "That didn't go through. Check your connection and try again.";
  }

  useEffect(() => {
    Promise.resolve().then(() => loadMethods());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint]);

  async function startAdding() {
    setError(null);
    setNotice(null);
    const json = await fetch("/api/stripe/setup-intent", { method: "POST" }).then((res) => res.json()).catch(() => null);
    if (!json) {
      setError("Card setup couldn't start. Check your connection and try again.");
      return;
    }
    if (!json.success) {
      setError(json.message ?? "Unable to start payment setup.");
      return;
    }
    setClientSecret(json.clientSecret);
    setAdding(true);
  }

  async function handleConfirmed(paymentMethodId: string) {
    const problem = await send("PUT", paymentMethodId);
    setAdding(false);
    setClientSecret(null);
    await loadMethods();
    if (problem) setError(`Your card was saved, but it couldn't be made your default: ${problem}`);
    else setNotice("Card saved. It's now your default for new bookings.");
  }

  async function makeDefault(m: PaymentMethod) {
    setBusyId(m.id);
    setError(null);
    setNotice(null);
    const problem = await send("PUT", m.id);
    setBusyId(null);
    if (problem) return setError(problem);
    setDefaultId(m.id);
    setNotice(`${label(m)} is now your default card.`);
  }

  async function remove(m: PaymentMethod) {
    const ok = await ask({
      title: `Remove ${label(m)}?`,
      body: m.id === defaultId && methods.length > 1
        ? "It's your default card, so pick another default afterwards. Bookings already paid aren't affected."
        : "Bookings already paid aren't affected. A card still needed for a booking's later payments can't be removed.",
      confirmLabel: "Remove card",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(m.id);
    setError(null);
    setNotice(null);
    const problem = await send("DELETE", m.id);
    setBusyId(null);
    if (problem) return setError(problem);
    setMethods((prev) => prev.filter((x) => x.id !== m.id));
    if (defaultId === m.id) setDefaultId(null);
    setNotice(`${label(m)} was removed.`);
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Saved cards</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {askDialog}
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}

        {loading && (
          <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />Loading your cards…</p>
        )}
        {loadFailed && !loading && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
            <span role="alert">Your saved cards couldn&apos;t be loaded.</span>
            <Button size="sm" variant="outline" onClick={() => loadMethods()}>Try again</Button>
          </div>
        )}
        {!loading && !loadFailed && methods.length === 0 && !adding && (
          <p className="text-sm text-muted">No card saved yet.</p>
        )}

        {methods.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
            <div className="flex items-center gap-3">
              <CreditCard className="h-4 w-4 text-muted" />
              <span className="text-sm text-ink">
                {m.brand.toUpperCase()} •••• {m.last4}
                {m.expMonth && m.expYear ? `, exp ${m.expMonth}/${m.expYear}` : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {m.id === defaultId ? (
                <span className="flex items-center gap-1 text-sm text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Default
                </span>
              ) : (
                <Button size="sm" variant="outline" disabled={busyId === m.id} onClick={() => makeDefault(m)}>
                  Make default
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busyId === m.id} aria-label={`Remove ${label(m)}`} onClick={() => remove(m)}>
                Remove
              </Button>
            </div>
          </div>
        ))}

        {adding && clientSecret ? (
          <BookingPaymentStep
            clientSecret={clientSecret}
            onConfirmed={handleConfirmed}
            onCancel={() => {
              setAdding(false);
              setClientSecret(null);
            }}
            helpText="Your card won't be charged now. This just saves it for future bookings."
            confirmLabel="Save card"
          />
        ) : (
          !loading && !loadFailed && <Button onClick={startAdding}>Add a card</Button>
        )}
      </CardContent>
    </Card>
  );
}
