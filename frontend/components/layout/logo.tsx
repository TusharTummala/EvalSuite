import { ClipboardCheck } from "lucide-react";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <ClipboardCheck className="size-4.5" aria-hidden />
      </span>
      EvalSuite
    </span>
  );
}
