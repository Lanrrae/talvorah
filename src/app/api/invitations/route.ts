import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

const allowedRoles = ["department_head", "manager", "employee"];

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = await createClient(cookieStore);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "You must be logged in to invite employees." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { firstName, lastName, email, organisationId, role } = body;

    if (
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof email !== "string" ||
      typeof organisationId !== "string" ||
      !organisationId ||
      typeof role !== "string"
    ) {
      return NextResponse.json(
        {
          error:
            "First name, last name, email, organisation and role are required.",
        },
        { status: 400 }
      );
    }

    const cleanFirstName = firstName.trim();
    const cleanLastName = lastName.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (
      cleanFirstName.length < 1 ||
      cleanFirstName.length > 50 ||
      cleanLastName.length < 1 ||
      cleanLastName.length > 50
    ) {
      return NextResponse.json(
        {
          error:
            "First name and last name must each contain between 1 and 50 characters.",
        },
        { status: 400 }
      );
    }

    const cleanName = `${cleanFirstName} ${cleanLastName}`;

    if (
      cleanName.length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return NextResponse.json(
        { error: "Please enter a valid email address and name." },
        { status: 400 }
      );
    }

    if (!allowedRoles.includes(role)) {
      return NextResponse.json(
        { error: "This role cannot be assigned through an invitation." },
        { status: 400 }
      );
    }

    const {
      data: superAdminResult,
      error: superAdminError,
    } = await supabase.rpc("is_platform_super_admin");

    if (superAdminError) {
      console.error("Super Admin verification error:", superAdminError);

      return NextResponse.json(
        { error: "Unable to verify your platform permissions." },
        { status: 500 }
      );
    }

    const isPlatformSuperAdmin = superAdminResult === true;

    if (!isPlatformSuperAdmin) {
      const { data: membership, error: membershipError } = await supabase
        .from("organisation_members")
        .select("role")
        .eq("organisation_id", organisationId)
        .eq("user_id", user.id)
        .eq("status", "active")
        .maybeSingle();

      if (
        membershipError ||
        !membership ||
        membership.role !== "organisation_admin"
      ) {
        return NextResponse.json(
          {
            error:
              "Only organisation administrators or Platform Super Admins can invite employees.",
          },
          { status: 403 }
        );
      }
    }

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

    const { data: organisation, error: organisationError } = await admin
      .from("organisations")
      .select("id")
      .eq("id", organisationId)
      .maybeSingle();

    if (organisationError || !organisation) {
      return NextResponse.json(
        { error: "The selected organisation could not be found." },
        { status: 404 }
      );
    }

    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
      new URL(request.url).origin;

    const redirectTo = `${siteUrl}/auth/callback?next=/accept-invitation`;

    const { data: invitation, error: invitationError } =
      await admin.auth.admin.inviteUserByEmail(normalizedEmail, {
        data: {
          first_name: cleanFirstName,
          last_name: cleanLastName,
          full_name: cleanName,
          name: cleanName,
        },
        redirectTo,
      });

    if (invitationError || !invitation.user) {
      console.error("Invitation error:", invitationError);

      return NextResponse.json(
        {
          error:
            invitationError?.message || "Unable to send the invitation.",
        },
        { status: 400 }
      );
    }

    const invitedUserId = invitation.user.id;

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: invitedUserId,
        full_name: cleanName,
        official_email: normalizedEmail,
      },
      { onConflict: "id" }
    );

    if (profileError) {
      console.error("Invited profile creation error:", profileError);

      return NextResponse.json(
        {
          error:
            "The invitation was sent, but the employee profile could not be saved. Please contact an administrator.",
        },
        { status: 500 }
      );
    }

    const { error: insertError } = await admin
      .from("organisation_members")
      .insert({
        organisation_id: organisationId,
        user_id: invitedUserId,
        role,
        status: "invited",
      });

    if (insertError) {
      console.error("Membership creation error:", insertError);

      return NextResponse.json(
        {
          error:
            "The invitation was sent, but membership creation failed. Please contact an administrator.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Invitation sent successfully to ${cleanName} (${normalizedEmail}).`,
      invitedUser: {
        id: invitedUserId,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        fullName: cleanName,
        email: normalizedEmail,
        role,
        organisationId,
        status: "invited",
      },
    });
  } catch (error) {
    console.error("Employee invitation API error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred while sending the invitation.",
      },
      { status: 500 }
    );
  }
}