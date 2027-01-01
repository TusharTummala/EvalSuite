
"use client";

/*
============================================================================
Application Shell
============================================================================

Purpose:
  Provides the shared authenticated application layout for administrators
  and students.

Responsibilities:
  - Renders role-specific navigation menus.
  - Highlights the navigation item matching the current route.
  - Provides responsive desktop and mobile navigation layouts.
  - Displays the authenticated user's account information.
  - Handles logout and clears cached application queries.
  - Animates page transitions based on pathname changes.

============================================================================
*/

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  BarChart3,
  BookOpen,
  FileText,
  FolderTree,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { Logo } from "./logo";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { User } from "@/types/api";

// Defines the supported application shell variants.
type Variant = "admin" | "student";

// Centralizes navigation destinations and icons for each user role.
const NAV: Record<Variant, { href: string; label: string; icon: React.ComponentType<{ className?: string }>; exact?: boolean }[]> = {
  admin: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/admin/students", label: "Students", icon: Users },
    { href: "/admin/subjects", label: "Subjects", icon: FolderTree },
    { href: "/admin/questions", label: "Question bank", icon: BookOpen },
    { href: "/admin/exams", label: "Examinations", icon: FileText },
    { href: "/admin/audit", label: "Audit log", icon: ScrollText },
    { href: "/admin/profile", label: "Profile", icon: UserCircle },
  ],
  student: [
    { href: "/student", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/student/exams", label: "Examinations", icon: GraduationCap },
    { href: "/student/history", label: "History", icon: History },
    { href: "/student/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/student/profile", label: "Profile", icon: UserCircle },
  ],
};

/*
 * Renders the shared authenticated layout for the specified user role.
 *
 * Provides role-specific navigation, account information, responsive
 * navigation controls, logout handling, and animated page content.
 */
export function AppShell({ user, variant, children }: { user: User; variant: Variant; children: React.ReactNode }) {
  // Tracks the current route for navigation highlighting and transitions.
  const pathname = usePathname();
  const router = useRouter();

  // Provides access to the React Query cache for logout cleanup.
  const qc = useQueryClient();

  // Controls the visibility of the mobile navigation menu.
  const [open, setOpen] = useState(false);

  /*
   * Sends the logout request to the backend.
   * Clears the local query cache and redirects to the login page
   * regardless of whether the logout request succeeds or fails.
   */
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      qc.clear();
      router.push("/login");
      router.refresh();
    }
  }

  // Builds the navigation menu using the destinations configured for the current role.
  const nav = (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
      {NAV[variant].map(({ href, label, icon: Icon, exact }) => {
        // Exact entries match only their own route; other entries also match nested routes.
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4.5" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );

  // Builds the account section containing the current user's details and logout action.
  const account = (
    <div className="border-t pt-3">
      <div className="mb-2 px-1">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
      <Button variant="ghost" size="sm" className="w-full justify-start" onClick={logout}>
        <LogOut className="size-4" aria-hidden /> Sign out
      </Button>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      {/* Desktop sidebar containing the application logo, navigation, and account section. */}
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 border-r bg-card p-4 lg:flex">
        <Link href={variant === "admin" ? "/admin" : "/student"} aria-label="EvalSuite home">
          <Logo />
        </Link>
        {nav}
        {account}
      </aside>

      {/* Mobile header with a button for opening and closing navigation. */}
      <div className="flex items-center justify-between border-b bg-card px-4 py-3 lg:hidden">
        <Logo />
        <Button variant="ghost" size="icon" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
      </div>

      {/* Displays the navigation and account section when the mobile menu is expanded. */}
      {open && (
        <div className="flex flex-col gap-4 border-b bg-card p-4 lg:hidden">
          {nav}
          {account}
        </div>
      )}

      <main id="main" className="min-w-0 p-4 sm:p-6 lg:p-8">
        {/* Animates the page content whenever the current pathname changes. */}
        <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="mx-auto max-w-6xl">
          {children}
        </motion.div>
      </main>
    </div>
  );
}
