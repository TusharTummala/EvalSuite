import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-semibold text-primary">404</p>
      <p className="text-muted-foreground">We couldn&apos;t find that page.</p>
      <Link href="/" className="text-sm font-medium text-primary underline">
        Back to EvalSuite
      </Link>
    </main>
  );
}
