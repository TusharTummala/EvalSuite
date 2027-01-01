import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/server";

export default async function Home() {
  const user = await getServerUser();
  if (!user) redirect("/login");
  redirect(user.role === "admin" ? "/admin" : "/student");
}
