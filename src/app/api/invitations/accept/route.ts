import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const supabase = await createClient(cookieStore);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        {
          error:
            "Your session has expired. Please open your invitation again.",
        },
        { status: 401 }
      );
    }

    const metadata = user.user_metadata || {};

    const firstName =
      typeof metadata.first_name === "string"
        ? metadata.first_name.trim()
        : "";

    const lastName =
      typeof metadata.last_name === "string"
        ? metadata.last_name.trim()
        : "";

    if (
      !firstName ||
      !lastName ||
      firstName.length > 50 ||
      lastName.length > 50
    ) {
      return NextResponse.json(
        {
          error:
            "Your first name and last name are missing or invalid. Please return to the account setup page and enter both names.",
        },
        { status: 400 }
      );
    }

    const fullName = `${firstName} ${lastName}`;
    const email = user.email?.trim().toLowerCase() || null;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Supabase server configuration is missing.");
    }

    const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: user.id,
        full_name: fullName,
        ...(email ? { official_email: email } : {}),
      },
      { onConflict: "id" }
    );

    if (profileError) {
      console.error("Invitation profile update error:", profileError);

      return NextResponse.json(
        {
          error:
            "Your name could not be saved to your employee profile. Please try again.",
        },
        { status: 500 }
      );
    }

    const { data: updatedMemberships, error: updateError } = await admin
      .from("organisation_members")
      .update({
        status: "active",
        joined_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .eq("status", "invited")
      .select("id");

    if (updateError) {
      console.error("Invitation membership activation error:", updateError);

      return NextResponse.json(
        {
          error:
            "Your profile was saved, but membership activation failed. Please try again.",
        },
        { status: 500 }
      );
    }

    if (!updatedMemberships || updatedMemberships.length === 0) {
      const { data: activeMemberships, error: activeError } = await admin
        .from("organisation_members")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "active")
        .limit(1);

      if (activeError || !activeMemberships?.length) {
        return NextResponse.json(
          {
            error:
              "No pending organisation invitation was found for this account.",
          },
          { status: 404 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      message: "Your Talvorah account is ready.",
      profile: {
        firstName,
        lastName,
        fullName,
        email,
      },
    });
  } catch (error) {
    console.error("Invitation acceptance error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to complete your invitation.",
      },
      { status: 500 }
    );
  }
}