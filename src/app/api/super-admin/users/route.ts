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

const MEMBERSHIP_STATUSES = ["active", "inactive", "suspended"];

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
    console.error("Platform access check failed:", error);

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
      platformRolesResult,
    ] = await Promise.all([
      getAllAuthUsers(supabase),
      supabase.from("profiles").select("*"),
      supabase.from("organisation_members").select("*"),
      supabase.from("organisations").select("*"),
      supabase.from("platform_admins").select("user_id, role"),
    ]);

    if (profilesResult.error) throw profilesResult.error;
    if (membershipsResult.error) throw membershipsResult.error;
    if (organisationsResult.error) throw organisationsResult.error;
    if (platformRolesResult.error) throw platformRolesResult.error;

    const profiles = profilesResult.data ?? [];
    const memberships = membershipsResult.data ?? [];
    const organisations = organisationsResult.data ?? [];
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

      return {
        id: authUser.id,
        user_id: authUser.id,
        email: authUser.email ?? "",
        full_name:
          profile?.full_name ??
          authUser.user_metadata?.full_name ??
          authUser.user_metadata?.name ??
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
          (membership: any) =>
            membership.status === "active"
        ).length,
        total_memberships: memberships.length,
      },
    });
  } catch (error: any) {
    console.error(
      "GET /api/super-admin/users:",
      error
    );

    return jsonError(
      error?.message ??
        "Unable to load registered accounts.",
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
    const action = body.action;

    // Assign or change a platform role.
    if (
      action === "set_platform_role" ||
      action === "make_super_admin"
    ) {
      const userId = body.userId;
      const role = body.role ?? "super_admin";

      if (
        !userId ||
        !PLATFORM_ROLES.includes(role)
      ) {
        return jsonError(
          "A valid user ID and platform role are required."
        );
      }

      if (
        userId === auth.user.id &&
        role !== "super_admin"
      ) {
        return jsonError(
          "You cannot remove or change your own Super Admin access."
        );
      }

      const { data: targetUser, error: targetError } =
        await supabase.auth.admin.getUserById(userId);

      if (targetError || !targetUser.user) {
        return jsonError(
          "The selected account could not be found.",
          404
        );
      }

      const {
        data: existingRole,
        error: existingRoleError,
      } = await supabase
        .from("platform_admins")
        .select("user_id, role")
        .eq("user_id", userId)
        .maybeSingle();

      if (existingRoleError) throw existingRoleError;

      if (
        existingRole?.role === "super_admin" &&
        role !== "super_admin"
      ) {
        const { count, error: countError } =
          await supabase
            .from("platform_admins")
            .select("*", {
              count: "exact",
              head: true,
            })
            .eq("role", "super_admin");

        if (countError) throw countError;

        if ((count ?? 0) <= 1) {
          return jsonError(
            "The last Platform Super Admin cannot be demoted."
          );
        }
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
        message: `Platform role updated to ${role}.`,
      });
    }

    // Remove platform access. Account becomes Regular.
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

      const {
        data: existingRole,
        error: existingRoleError,
      } = await supabase
        .from("platform_admins")
        .select("user_id, role")
        .eq("user_id", userId)
        .maybeSingle();

      if (existingRoleError) throw existingRoleError;

      if (existingRole?.role === "super_admin") {
        const { count, error: countError } =
          await supabase
            .from("platform_admins")
            .select("*", {
              count: "exact",
              head: true,
            })
            .eq("role", "super_admin");

        if (countError) throw countError;

        if ((count ?? 0) <= 1) {
          return jsonError(
            "The last Platform Super Admin cannot be removed."
          );
        }
      }

      const { error } = await supabase
        .from("platform_admins")
        .delete()
        .eq("user_id", userId);

      if (error) throw error;

      return NextResponse.json({
        success: true,
        message:
          "Platform access removed. The account is now a Regular Account.",
      });
    }

    // Create an organisation and optionally assign its first admin.
    if (action === "create_organisation") {
      const name = String(body.name ?? "").trim();
      const adminUserId = body.adminUserId || null;

      if (!name) {
        return jsonError(
          "Organisation name is required."
        );
      }

      const {
        data: organisation,
        error: organisationError,
      } = await supabase
        .from("organisations")
        .insert({ name })
        .select("*")
        .single();

      if (organisationError) throw organisationError;

      if (adminUserId) {
        const {
          data: targetUser,
          error: targetError,
        } = await supabase.auth.admin.getUserById(
          adminUserId
        );

        if (targetError || !targetUser.user) {
          await supabase
            .from("organisations")
            .delete()
            .eq("id", organisation.id);

          return jsonError(
            "The selected administrator account was not found."
          );
        }

        const { error: membershipError } =
          await supabase
            .from("organisation_members")
            .insert({
              organisation_id: organisation.id,
              user_id: adminUserId,
              role: "organisation_admin",
              status: "active",
            });

        if (membershipError) {
          await supabase
            .from("organisations")
            .delete()
            .eq("id", organisation.id);

          throw membershipError;
        }
      }

      return NextResponse.json({
        success: true,
        organisation,
        message:
          "Organisation created successfully.",
      });
    }

    // Assign a user to an organisation.
    if (action === "assign_membership") {
      const userId = body.userId;
      const organisationId = body.organisationId;
      const role = body.role as OrganisationRole;
      const designation = body.designation || null;
      const departmentId = body.departmentId || null;
      const status = body.status || "active";

      if (
        !userId ||
        !organisationId ||
        !ORGANISATION_ROLES.includes(role)
      ) {
        return jsonError(
          "User, organisation and a valid organisation role are required."
        );
      }

      if (!MEMBERSHIP_STATUSES.includes(status)) {
        return jsonError(
          "Invalid membership status."
        );
      }

      if (
        designation &&
        !DESIGNATIONS.includes(designation)
      ) {
        return jsonError(
          "Invalid employee designation."
        );
      }

      if (
        role === "department_head" &&
        designation === "MD/CEO"
      ) {
        return jsonError(
          "An MD/CEO cannot be appointed Head of Department."
        );
      }

      const {
        data: existingMembership,
        error: existingError,
      } = await supabase
        .from("organisation_members")
        .select("id")
        .eq("user_id", userId)
        .eq("organisation_id", organisationId)
        .maybeSingle();

      if (existingError) throw existingError;

      if (existingMembership) {
        return jsonError(
          "This user is already a member of this organisation."
        );
      }

      const { data: membership, error } =
        await supabase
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
        message:
          "Organisation membership assigned successfully.",
      });
    }

    // Update an existing organisation membership.
    if (action === "update_membership") {
      const membershipId = body.membershipId;

      if (!membershipId) {
        return jsonError(
          "A membership ID is required."
        );
      }

      const {
        data: existingMembership,
        error: lookupError,
      } = await supabase
        .from("organisation_members")
        .select("*")
        .eq("id", membershipId)
        .maybeSingle();

      if (lookupError) throw lookupError;

      if (!existingMembership) {
        return jsonError(
          "The organisation membership was not found.",
          404
        );
      }

      const updates: Record<string, any> = {};

      if (body.role !== undefined) {
        if (
          !ORGANISATION_ROLES.includes(body.role)
        ) {
          return jsonError(
            "Invalid organisation role."
          );
        }

        updates.role = body.role;
      }

      if (body.status !== undefined) {
        if (
          !MEMBERSHIP_STATUSES.includes(body.status)
        ) {
          return jsonError(
            "Invalid membership status."
          );
        }

        updates.status = body.status;
      }

      if (body.designation !== undefined) {
        if (
          body.designation !== null &&
          body.designation !== "" &&
          !DESIGNATIONS.includes(body.designation)
        ) {
          return jsonError(
            "Invalid employee designation."
          );
        }

        updates.designation =
          body.designation || null;
      }

      const nextRole =
        updates.role ?? existingMembership.role;

      const nextDesignation =
        updates.designation !== undefined
          ? updates.designation
          : existingMembership.designation;

      if (
        nextRole === "department_head" &&
        nextDesignation === "MD/CEO"
      ) {
        return jsonError(
          "An MD/CEO cannot be appointed Head of Department."
        );
      }

      if (Object.keys(updates).length === 0) {
        return jsonError(
          "No membership changes were supplied."
        );
      }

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