import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { NextRequest } from "next/server";
import { cookieName, founder } from "@/lib/server/founder";
import Dashboard from "./Dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Founder · Merune", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !await founder(new NextRequest("https://localhost/admin", {
    headers: { authorization: "Bearer " + token },
  }))) notFound();
  return <Dashboard />;
}
