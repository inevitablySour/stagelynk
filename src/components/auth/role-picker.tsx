import { ArrowRight, Sparkles, Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";

interface RolePickerProps {
  value: UserRole | null;
  onSelect: (role: UserRole) => void;
}

export function RolePicker({ value, onSelect }: RolePickerProps) {
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => onSelect("musician")}
        className={cn(
          "flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition-colors hover:border-wine-300 hover:bg-wine-50/50",
          value === "musician" ? "border-wine-500 bg-wine-50" : "border-line"
        )}
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-wine-100 text-wine-600">
          <Sparkles className="h-6 w-6" />
        </div>
        <div>
          <div className="font-semibold text-ink">I&apos;m a Creative</div>
          <div className="text-sm text-muted">
            Musician, DJ, producer, filmmaker, designer, photographer. Show your work and get hired
          </div>
        </div>
        <ArrowRight className="ml-auto h-5 w-5 text-muted" />
      </button>

      <button
        type="button"
        onClick={() => onSelect("venue")}
        className={cn(
          "flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition-colors hover:border-wine-300 hover:bg-wine-50/50",
          value === "venue" ? "border-wine-500 bg-wine-50" : "border-line"
        )}
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-copper-100 text-accent-ink">
          <Briefcase className="h-6 w-6" />
        </div>
        <div>
          <div className="font-semibold text-ink">I&apos;m Hiring</div>
          <div className="text-sm text-muted">
            Venue, studio, agency, or company. Find and book creative talent
          </div>
        </div>
        <ArrowRight className="ml-auto h-5 w-5 text-muted" />
      </button>
    </div>
  );
}
