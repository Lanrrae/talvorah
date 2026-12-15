import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

type PlatformRole = "super_admin" | "admin" | "editor";

type OrganisationRole =
  | "organisation_admin"
  | "department_head"
  | "manager"
  | "employee";

const PLATFORM_ROLES: PlatformRole[] = [
  "super_admin",
  "admin",
  "editor",
];

const ORGANISATION_ROLES: OrganisationRole[] = [
  "organisation_admin",
  "department_head",
  "manager",
  "employee",
];

const DESIGNATIONS = [
  "Officer 2",
  "Officer 1",
  "Assistant Manager",
  "Manager",
  "Senior Manager",
  "Principal Manager",
  "General Manager",
  "Executive Director",
  "MD/CEO",
];

const MEMBERSHIP_STATUSES = ["active", "invited", "suspended"];

function jsonError(message: string, status = 400) {
  return NextResponse.json(
    { success: false, error: message },
    { status }
  );
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createSupabaseClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function authorizeSuperAdmin() {
  const cookieStore = await cookies();
  const session = await createServerClient(cookieStore);

  const {
    data: { user },
    error: authError,
  } = await session.auth.getUser();

  if (authError || !user) {
    return {
      authorized: false as const,
      response: jsonError("You must be signed in.", 401),
    };
  }

  const supabase = getServiceClient();

  const { data: platformAccess, error } = await supabase
    .from("platform_admins")
    .select("user_id, role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error(
      "Platform access check failed:",
      JSON.stringify({
        message: error?.message ?? String(error),
        code: error?.code ?? null,
        details: error?.details ?? null,
        hint: error?.hint ?? null,
      })
    );

    return {
      authorized: false as const,
      response: jsonError(
        "Unable to verify platform permissions.",
        500
      ),
    };
  }

  if (platformAccess?.role !== "super_admin") {
    return {
      authorized: false as const,
      response: jsonError(
        "Only a Platform Super Admin can manage platform accounts.",
        403
      ),
    };
  }

  return {
    authorized: true as const,
    user,
    supabase,
  };
}

async function getAllAuthUsers(
  supabase: ReturnType<typeof getServiceClient>
) {
  const users: any[] = [];
  let page = 1;
  const perPage = 100;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });

    if (error) throw error;

    users.push(...data.users);

    if (data.users.length < perPage) break;

    page += 1;
  }

  return users;
}

export async function GET() {
  try {
    const auth = await authorizeSuperAdmin();

    if (!auth.authorized) {
      return auth.response;
    }

    const supabase = auth.supabase;

    const [
      authUsers,
      profilesResult,
      membershipsResult,
      organisationsResult,
      departmentsResult,
      platformRolesResult,
    ] = await Promise.all([
      getAllAuthUsers(supabase),
      supabase.from("profiles").select("*"),
      supabase.from("organisation_members").select("*"),
      supabase.from("organisations").select("*"),
      supabase
        .from("departments")
        .select("id, organisation_id, name, created_at")
        .order("name", { ascending: true }),
      supabase.from("platform_admins").select("user_id, role"),
    ]);

    if (profilesResult.error) throw profilesResult.error;
    if (membershipsResult.error) throw membershipsResult.error;
    if (organisationsResult.error) throw organisationsResult.error;
    if (departmentsResult.error) throw departmentsResult.error;
    if (platformRolesResult.error) throw platformRolesResult.error;

    const profiles = profilesResult.data ?? [];
    const memberships = membershipsResult.data ?? [];
    const organisations = organisationsResult.data ?? [];
    const departments = departmentsResult.data ?? [];
    const platformRoles = platformRolesResult.data ?? [];

    const profileMap = new Map(
      profiles.map((profile: any) => [profile.id, profile])
    );

    const platformRoleMap = new Map(
      platformRoles.map((item: any) => [
        item.user_id,
        item.role,
      ])
    );

    const organisationMap = new Map(
      organisations.map((organisation: any) => [
        organisation.id,
        organisation,
      ])
    );

    const users = authUsers.map((authUser: any) => {
      const profile: any = profileMap.get(authUser.id);

      const userMemberships = memberships
        .filter(
          (membership: any) =>
            membership.user_id === authUser.id
        )
        .map((membership: any) => ({
          ...membership,
          organisation:
            organisationMap.get(
              membership.organisation_id
            ) ?? null,
        }));

      const profileName =
        typeof profile?.full_name === "string"
          ? profile.full_name.trim()
          : "";

      const metadataFullName =
        typeof authUser.user_metadata?.full_name === "string"
          ? authUser.user_metadata.full_name.trim()
          : "";

      const metadataName =
        typeof authUser.user_metadata?.name === "string"
          ? authUser.user_metadata.name.trim()
          : "";

      return {
        id: authUser.id,
        user_id: authUser.id,
        email: authUser.email ?? "",
        full_name:
          profileName ||
          metadataFullName ||
          metadataName ||
          "",
        phone: profile?.phone ?? "",
        avatar_url: profile?.avatar_url ?? "",
        job_title: profile?.job_title ?? "",
        created_at: authUser.created_at,
        last_sign_in_at:
          authUser.last_sign_in_at ?? null,
        email_confirmed_at:
          authUser.email_confirmed_at ?? null,
        platform_role:
          platformRoleMap.get(authUser.id) ?? null,
        memberships: userMemberships,
      };
    });

    return NextResponse.json({
      success: true,
      users,
      organisations,
      departments,
      memberships,
      summary: {
        registered_users: users.length,
        organisations: organisations.length,
        super_admins: platformRoles.filter(
          (item: any) => item.role === "super_admin"
        ).length,
        admins: platformRoles.filter(
          (item: any) => item.role === "admin"
        ).length,
        editors: platformRoles.filter(
          (item: any) => item.role === "editor"
        ).length,
        regular_accounts: users.filter(
          (user: any) => !user.platform_role
        ).length,
        active_memberships: memberships.filter(
          (membership: any) => membership.status === "active"
        ).length,
        total_memberships: memberships.length,
      },
    });
  } catch (error: any) {
    console.error("GET /api/super-admin/users:", error);

    return jsonError(
      error?.message ?? "Unable to load platform users.",
      500
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorizeSuperAdmin();

    if (!auth.authorized) {
      return auth.response;
    }

    const supabase = auth.supabase;
    const body = await request.json();
    const action = body?.action;

    if (!action || typeof action !== "string") {
      return jsonError("A valid action is required.");
    }

    // SET PLATFORM ROLE
    if (action === "set_platform_role") {
      const userId = body.userId;
      const role = body.role as PlatformRole;

      if (!userId || !PLATFORM_ROLES.includes(role)) {
        return jsonError("A valid user and platform role are required.");
      }

      if (userId === auth.user.id && role !== "super_admin") {
        return jsonError(
          "You cannot remove your own Super Admin access."
        );
      }

      const { data: targetAccess, error: targetError } =
        await supabase
          .from("platform_admins")
          .select("user_id, role")
          .eq("user_id", userId)
          .maybeSingle();

      if (targetError) throw targetError;

      if (
        targetAccess?.role === "super_admin" &&
        role !== "super_admin"
      ) {
        return jsonError(
          "A Super Admin cannot be changed to another platform role."
        );
      }

      const { error } = await supabase
        .from("platform_admins")
        .upsert(
          {
            user_id: userId,
            role,
          },
          { onConflict: "user_id" }
        );

      if (error) throw error;

      return NextResponse.json({
        success: true,
        message: "Platform role updated successfully.",
      });
    }

    // REMOVE PLATFORM ROLE
    if (action === "remove_platform_role") {
      const userId = body.userId;

      if (!userId) {
        return jsonError("A user ID is required.");
      }

      if (userId === auth.user.id) {
        return jsonError(
          "You cannot remove your own Super Admin access."
        );
      }

      const { data: targetAccess, error: targetError } =
        await supabase
          .from("platform_admins")
          .select("user_id, role")
          .eq("user_id", userId)
          .maybeSingle();

      if (targetError) throw targetError;

      if (targetAccess?.role === "super_admin") {
        return jsonError(
          "A Super Admin cannot be removed by this action."
        );
      }

      const { error } = await supabase
        .from("platform_admins")
        .delete()
        .eq("user_id", userId);

      if (error) throw error;

      return NextResponse.json({
        success: true,
        message: "Platform role removed successfully.",
      });
    }

    // CREATE ORGANISATION
    if (action === "create_organisation") {
      const name = String(body.name ?? "").trim();
      const adminUserId = body.adminUserId || null;

      if (!name) {
        return jsonError("An organisation name is required.");
      }

      const { data: organisation, error } = await supabase
        .from("organisations")
        .insert({
          name,
          created_by: auth.user.id,
        })
        .select("*")
        .single();

      if (error) throw error;

      if (adminUserId) {
        const { error: membershipError } = await supabase
          .from("organisation_members")
          .insert({
            user_id: adminUserId,
            organisation_id: organisation.id,
            role: "organisation_admin",
            status: "active",
            designation: null,
            department_id: null,
          });

        if (membershipError) {
          console.error(
            "Initial organisation admin assignment failed:",
            membershipError
          );

          return jsonError(
            "The organisation was created, but the initial admin membership could not be assigned: " +
              membershipError.message,
            500
          );
        }
      }

      return NextResponse.json({
        success: true,
        organisation,
        message: "Organisation created successfully.",
      });
    }

    // ASSIGN MEMBERSHIP
    if (action === "assign_membership") {
      const userId = body.userId;
      const organisationId = body.organisationId;
      const role = body.role as OrganisationRole;
      const designation = body.designation || null;
      const status = body.status;
      const departmentId = body.departmentId || null;

      if (!userId || !organisationId) {
        return jsonError(
          "A user and organisation are required."
        );
      }

      if (!ORGANISATION_ROLES.includes(role)) {
        return jsonError("Select a valid organisation role.");
      }

      if (!MEMBERSHIP_STATUSES.includes(status)) {
        return jsonError("Select a valid membership status.");
      }

      if (
        designation !== null &&
        !DESIGNATIONS.includes(designation)
      ) {
        return jsonError("Select a valid employee designation.");
      }

      if (
        role === "department_head" &&
        designation === "MD/CEO"
      ) {
        return jsonError(
          "An MD/CEO cannot be appointed Head of Department."
        );
      }

      const { data: existingMembership, error: existingError } =
        await supabase
          .from("organisation_members")
          .select("id")
          .eq("user_id", userId)
          .eq("organisation_id", organisationId)
          .maybeSingle();

      if (existingError) throw existingError;

      if (existingMembership) {
        return jsonError(
          "This user already belongs to the selected organisation. Update the existing membership instead."
        );
      }

      if (departmentId) {
        const { data: department, error: departmentError } =
          await supabase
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
            "The selected department does not belong to the selected organisation."
          );
        }
      }

      const { data: membership, error } = await supabase
        .from("organisation_members")
        .insert({
          user_id: userId,
          organisation_id: organisationId,
          role,
          status,
          designation,
          department_id: departmentId,
        })
        .select("*")
        .single();

      if (error) throw error;

      return NextResponse.json({
        success: true,
        membership,
        message: "User assigned to the organisation successfully.",
      });
    }

    // UPDATE MEMBERSHIP
    if (action === "update_membership") {
      const membershipId = body.membershipId;
      const role = body.role as OrganisationRole;
      const designation = body.designation || null;
      const status = body.status;
      const departmentId = body.departmentId || null;

      if (!membershipId) {
        return jsonError("A membership ID is required.");
      }

      if (!ORGANISATION_ROLES.includes(role)) {
        return jsonError("Select a valid organisation role.");
      }

      if (!MEMBERSHIP_STATUSES.includes(status)) {
        return jsonError("Select a valid membership status.");
      }

      if (
        designation !== null &&
        !DESIGNATIONS.includes(designation)
      ) {
        return jsonError("Select a valid employee designation.");
      }

      if (
        role === "department_head" &&
        designation === "MD/CEO"
      ) {
        return jsonError(
          "An MD/CEO cannot be appointed Head of Department."
        );
      }

      const { data: currentMembership, error: currentError } =
        await supabase
          .from("organisation_members")
          .select("id, organisation_id")
          .eq("id", membershipId)
          .maybeSingle();

      if (currentError) throw currentError;

      if (!currentMembership) {
        return jsonError("The organisation membership was not found.", 404);
      }

      if (departmentId) {
        const { data: department, error: departmentError } =
          await supabase
            .from("departments")
            .select("id, organisation_id")
            .eq("id", departmentId)
            .maybeSingle();

        if (departmentError) throw departmentError;

        if (
          !department ||
          department.organisation_id !==
            currentMembership.organisation_id
        ) {
          return jsonError(
            "The selected department does not belong to this organisation."
          );
        }
      }

      const updates = {
        role,
        designation,
        status,
        department_id: departmentId,
      };

      const {
        data: updatedMembership,
        error,
      } = await supabase
        .from("organisation_members")
        .update(updates)
        .eq("id", membershipId)
        .select("*")
        .single();

      if (error) throw error;

      return NextResponse.json({
        success: true,
        membership: updatedMembership,
        message:
          "Organisation membership updated successfully.",
      });
    }

    return jsonError("Unsupported action.");
  } catch (error: any) {
    console.error(
      "POST /api/super-admin/users:",
      error
    );

    return jsonError(
      error?.message ??
        "The requested operation could not be completed.",
      500
    );
  }
}