import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getVerifiedPhoneFromCookie } from "@/db/auth-helper";

export async function GET() {
  try {
    const phoneNumber = await getVerifiedPhoneFromCookie("auth_session");

    if (!phoneNumber) {
      return NextResponse.json({ authenticated: false });
    }

    const userResult = await db.select()
      .from(users)
      .where(eq(users.phoneNumber, phoneNumber))
      .limit(1);

    const user = userResult[0];

    if (!user) {
      const response = NextResponse.json({ authenticated: false });
      const cookieStore = await cookies();
      cookieStore.delete("auth_session");
      return response;
    }

    const response = NextResponse.json({ 
      authenticated: true, 
      user: {
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
      } 
    });

    // Sliding renewal for non-OTP persistent user sessions so users stay logged in
    // across browser closes/reopens until they explicitly sign out.
    const cookieStore = await cookies();
    const rawToken = cookieStore.get("auth_session")?.value;
    if (rawToken && /^\d{10}$/.test(rawToken)) {
      response.cookies.set("auth_session", rawToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 400,
        path: "/",
      });
    }

    return response;
  } catch (error) {
    console.error("Session fetch error:", error);
    return NextResponse.json({ authenticated: false }, { status: 500 });
  }
}
