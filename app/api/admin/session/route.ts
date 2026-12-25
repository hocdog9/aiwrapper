import { NextRequest, NextResponse } from "next/server";
import { bearerToken } from "@/lib/server/auth";
import { cookieName, founder } from "@/lib/server/founder";

export async function POST(request: NextRequest) {
  if (!(await founder(request))) return new Response(null, { status: 403 });
  const response = NextResponse.json({ authorized: true });
  response.cookies.set(cookieName, bearerToken(request)!, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: 600,
  });
  return response;
}
