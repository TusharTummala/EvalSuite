import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/server";

export const metadata = { title: "Examination" };

export default async function ExamLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect("/admin");
  return <>{children}</>;
}
