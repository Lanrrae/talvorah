
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error("Missing Supabase service configuration.");
  }

  return createSupabaseClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function PATCH(request: NextRequest) {
  try {
    const cookieStore = await cookies();
    const session = await createServerClient(cookieStore);

    const {
      data: { user },
      error: authError,
    } = await session.auth.getUser();

    if (authError || !user) {
      return jsonError("You must be signed in.", 401);
    }

    const body = await request.json();
    const membershipId = body?.membershipId;
    const organisationId = body?.organisationId;
    const departmentId =
      body?.departmentId === "" || body?.departmentId === undefined
        ? null
        : body.departmentId;

    if (
      typeof membershipId !== "string" ||
      typeof organisationId !== "string"
    ) {
      return jsonError("A valid membership and organisation are required.");
    }

    if (departmentId !== null && typeof departmentId !== "string") {
      return jsonError("Invalid department selection.");
    }

    const supabase = getServiceClient();

    // Platform Super Admins may manage department assignments platform-wide.
    const { data: platformAccess, error: platformError } = await supabase
      .from("platform_admins")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (platformError) {
      console.error("Platform permission check failed:", platformError);
      return jsonError("Unable to verify your permissions.", 500);
    }

    const isPlatformSuperAdmin =
      platformAccess?.role === "super_admin";

    // Organisation Admins may manage assignments only in their own organisation.
    if (!isPlatformSuperAdmin) {
      const { data: actorMembership, error: actorError } = await supabase
        .from("organisation_members")
        .select("id")
        .eq("user_id", user.id)
        .eq("organisation_id", organisationId)
        .eq("role", "organisation_admin")
        .eq("status", "active")
        .maybeSingle();

      if (actorError) {
        console.error("Organisation permission check failed:", actorError);
        return jsonError("Unable to verify organisation permissions.", 500);
      }

      if (!actorMembership) {
        return jsonError(
          "Only a Platform Super Admin or the Organisation Admin can change department assignments.",
          403
        );
      }
    }

    const { data: targetMembership, error: targetError } = await supabase
      .from("organisation_members")
      .select("id, organisation_id, department_id")
      .eq("id", membershipId)
      .eq("organisation_id", organisationId)
      .maybeSingle();

    if (targetError) throw targetError;

    if (!targetMembership) {
      return jsonError("The employee membership was not found.", 404);
    }

    if (departmentId !== null) {
      const { data: department, error: departmentError } = await supabase
        .from("departments")
        .select("id, organisation_id")
        .eq("id", departmentId)
        .maybeSingle();

      if (departmentError) throw departmentError;

      if (
        !department ||
        department.organisation_id !== organisationId
      ) {
        return jsonError(
          "The selected department does not belong to this organisation."
        );
      }
    }

    const { data: updatedMembership, error: updateError } = await supabase
      .from("organisation_members")
      .update({ department_id: departmentId })
      .eq("id", membershipId)
      .eq("organisation_id", organisationId)
      .select("id, organisation_id, user_id, department_id")
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({
      success: true,
      membership: updatedMembership,
      message: departmentId
        ? "Employee department assignment updated successfully."
        : "Employee removed from their department successfully.",
    });
  } catch (error: any) {
    console.error("PATCH /api/organisation/memberships/department:", error);

    return jsonError(
      error?.message || "Unable to update the employee's department.",
      500
    );
  }
}
