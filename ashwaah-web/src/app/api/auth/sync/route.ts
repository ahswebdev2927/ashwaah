import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { isAdminPhone } from "@/utils/admin-helper";

export async function POST(request: Request) {
  try {
    // Dynamically import database and firebase-admin modules to catch initialization errors
    const { db } = await import("@/db");
    const { users } = await import("@/db/schema");
    const { adminAuth } = await import("@/db/firebase-admin");

    const body = await request.json();
    const { phone: rawPhone, idToken, skipAdminSession } = body;

    let phone = rawPhone;
    let verifiedToken = idToken;

    if (idToken) {
      // 1. Firebase Token Verification
      try {
        if (!adminAuth) {
          const { firebaseInitError } = await import("@/db/firebase-admin");
          throw new Error(`Firebase adminAuth is null. Reason: ${firebaseInitError || "Unknown error during initialization"}`);
        }
        const decoded = await adminAuth.verifyIdToken(idToken);
        const firebasePhone = decoded.phone_number;
        if (!firebasePhone) {
          return NextResponse.json(
            { success: false, error: "Phone number missing in verified token" },
            { status: 400 }
          );
        }
        // Normalize the verified phone number by stripping country code (+91)
        phone = firebasePhone.replace(/^\+91/, "").replace(/\D/g, "");

        // Keep admin Firebase session cookies at 5 days; user cookies get Firebase's 14-day max.
        const sessionDays = isAdminPhone(phone) ? 5 : 14;
        const expiresIn = 1000 * 60 * 60 * 24 * sessionDays;
        verifiedToken = await adminAuth.createSessionCookie(idToken, { expiresIn });
      } catch (err: any) {
        console.error("Firebase ID Token verification failed during sync:", err.message);
        return NextResponse.json(
          { success: false, error: `Firebase Token verification failed: ${err.message}` },
          { status: 401 }
        );
      }
    } else {
      // 2. Local Mock Fallback for testing/development
      if (!phone) {
        return NextResponse.json(
          { success: false, error: "Invalid parameters" },
          { status: 400 }
        );
      }
      // For local testing, use the plaintext phone directly as the token
      verifiedToken = phone;
    }

    let user = null;
    let isNewUser = false;

    const userResult = await db.select()
      .from(users)
      .where(eq(users.phoneNumber, phone))
      .limit(1);
    
    user = userResult[0];

    const isUserAdmin = isAdminPhone(phone);

    if (!user) {
      // Register new user automatically if not found
      await db.insert(users).values({
        phoneNumber: phone,
        role: isUserAdmin ? "admin" : "user",
        lastLoginAt: new Date().toISOString(),
      });
      isNewUser = true;
    } else {
      // Update lastLoginAt and upgrade role to admin if matching admin whitelist
      await db.update(users)
        .set({ 
          lastLoginAt: new Date().toISOString(),
          ...(isUserAdmin && user.role !== "admin" ? { role: "admin" } : {})
        })
        .where(eq(users.phoneNumber, phone));
      
      if (!user.fullName) {
        isNewUser = true;
      }
    }

    // Keep admin OTP protection intact when user-side login temporarily skips OTP
    const grantAdminSession = isUserAdmin && !(skipAdminSession && !idToken);
    const cookieName = grantAdminSession ? "admin_session" : "auth_session";
    const response = NextResponse.json({ 
      success: true, 
      isNewUser, 
      message: isNewUser ? "Welcome! Please tell us your name." : "Welcome back!" 
    });

    // Keep user sessions persistent across browser restarts until explicit logout:
    // 14 days max for Firebase session cookies, 400 days (browser cap) for non-OTP user sessions.
    // Admin session stays at 5 days when verified via Firebase.
    const USER_PERSISTENT_MAX_AGE = 60 * 60 * 24 * 400;
    const maxAge = grantAdminSession
      ? (idToken ? 60 * 60 * 24 * 5 : 60 * 60 * 24 * 30)
      : (idToken ? 60 * 60 * 24 * 14 : USER_PERSISTENT_MAX_AGE);

    response.cookies.set(cookieName, verifiedToken, { 
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge,
      path: "/",
    });

    return response;

  } catch (error: any) {
    console.error(`Sync API Error:`, error);
    return NextResponse.json({ 
      success: false, 
      error: `Server sync error: ${error.message}`,
      stack: error.stack
    }, { status: 500 });
  }
}
