
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const authError =
    url.searchParams.get("error_description") ||
    url.searchParams.get("error");

  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);

  if (authError) {
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent(authError)}`,
        url.origin
      )
    );
  }

  let verificationError: string | null = null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verificationError = error?.message ?? null;
  } else if (tokenHash && type === "invite") {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "invite",
    });
    verificationError = error?.message ?? null;
  } else {
    verificationError = "The invitation link is invalid or incomplete.";
  }

  if (verificationError) {
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent(verificationError)}`,
        url.origin
      )
    );
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.redirect(
      new URL(
        "/login?error=Invitation verification failed. Please try again.",
        url.origin
      )
    );
  }

  return NextResponse.redirect(
    new URL("/accept-invitation", url.origin)
  );
}
