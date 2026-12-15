
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

type NotifyRequest = {
  taskId?: string;
  memberIds?: string[];
};

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = await createClient(cookieStore);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonError("You must be signed in.", 401);
    }

    const body = (await request.json()) as NotifyRequest;
    const taskId = body.taskId?.trim();

    const memberIds = [
      ...new Set(
        (body.memberIds || []).filter(
          (id): id is string =>
            typeof id === "string" && id.trim().length > 0
        )
      ),
    ];

    if (!taskId || memberIds.length === 0) {
      return jsonError("Task ID and at least one assignee are required.", 400);
    }

    if (memberIds.length > 100) {
      return jsonError("Too many recipients in one request.", 400);
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!serviceKey || !resendKey || !fromEmail || !supabaseUrl) {
      return jsonError("Notification service is not configured.", 500);
    }

    const adminClient = createSupabaseClient(supabaseUrl, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const [
      { data: task, error: taskError },
      { data: callerMemberships, error: membershipError },
      { data: isPlatformSuperAdmin },
    ] = await Promise.all([
      adminClient
        .from("tasks")
        .select(
          "id, organisation_id, department_id, title, description, due_date, priority, created_by_member_id"
        )
        .eq("id", taskId)
        .maybeSingle(),

      adminClient
        .from("organisation_members")
        .select("id, organisation_id, user_id, role, status, department_id")
        .eq("user_id", user.id)
        .eq("status", "active"),

      supabase.rpc("is_platform_super_admin"),
    ]);

    if (taskError || !task) {
      return jsonError("Task not found.", 404);
    }

    if (membershipError) {
      return jsonError("Unable to verify your organisation access.", 500);
    }

    const callerIsPlatformAdmin = isPlatformSuperAdmin === true;

    const callerMembership = (callerMemberships || []).find(
      (membership) =>
        membership.organisation_id === task.organisation_id &&
        (
          membership.role === "admin" ||
          membership.role === "organisation_admin" ||
          membership.role === "organisation-admin" ||
          membership.id === task.created_by_member_id ||
          membership.department_id === task.department_id
        )
    );

    if (!callerIsPlatformAdmin && !callerMembership) {
      return jsonError(
        "You are not authorised to notify these assignees.",
        403
      );
    }

    const { data: assignees, error: assigneeError } = await adminClient
      .from("task_assignees")
      .select("member_id, organisation_id")
      .eq("task_id", taskId)
      .eq("organisation_id", task.organisation_id)
      .in("member_id", memberIds);

    if (assigneeError) {
      return jsonError("Unable to verify task assignees.", 500);
    }

    const verifiedMemberIds = [
      ...new Set((assignees || []).map((item) => item.member_id)),
    ];

    if (verifiedMemberIds.length === 0) {
      return jsonError(
        "None of the selected employees are assigned to this task.",
        400
      );
    }

    if (!callerIsPlatformAdmin) {
      const isOrganisationAdmin =
        callerMembership?.role === "admin" ||
        callerMembership?.role === "organisation_admin" ||
        callerMembership?.role === "organisation-admin";

      const isTaskCreator =
        callerMembership?.id === task.created_by_member_id;

      const isSameDepartment =
        callerMembership?.department_id === task.department_id;

      if (!isOrganisationAdmin && !isTaskCreator && !isSameDepartment) {
        return jsonError(
          "You cannot notify assignees for this task.",
          403
        );
      }
    }

    const { data: members, error: membersError } = await adminClient
      .from("organisation_members")
      .select("id, organisation_id, user_id, status, department_id")
      .in("id", verifiedMemberIds)
      .eq("organisation_id", task.organisation_id)
      .eq("status", "active");

    if (membersError) {
      return jsonError("Unable to load recipient information.", 500);
    }

    const eligibleMembers = (members || []).filter(
      (member) => member.department_id === task.department_id
    );

    const userIds = [
      ...new Set(eligibleMembers.map((member) => member.user_id)),
    ];

    const { data: profiles, error: profilesError } = await adminClient
      .from("profiles")
      .select("id, full_name, official_email")
      .in("id", userIds);

    if (profilesError) {
      return jsonError("Unable to load employee email addresses.", 500);
    }

    const profileById = new Map(
      (profiles || []).map((profile) => [profile.id, profile])
    );

    const dueDate = task.due_date
      ? new Date(task.due_date).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "Not specified";

    let sent = 0;
    let failed = 0;

    const recipients = eligibleMembers
      .map((member) => {
        const profile = profileById.get(member.user_id);

        return {
          memberId: member.id,
          name: profile?.full_name || "Employee",
          email: profile?.official_email?.trim(),
        };
      })
      .filter(
        (
          recipient
        ): recipient is {
          memberId: string;
          name: string;
          email: string;
        } => Boolean(recipient.email)
      );

    failed += eligibleMembers.length - recipients.length;

    for (const recipient of recipients) {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [recipient.email],
            subject: `You have been assigned a task: ${task.title}`,
            html: `
              <!DOCTYPE html>
              <html>
                <body style="margin:0;padding:24px;background:#f4f6f9;font-family:Arial,sans-serif;color:#172033;">
                  <div style="max-width:600px;margin:auto;background:#ffffff;border-radius:12px;padding:32px;">
                    <h2 style="margin-top:0;color:#14243b;">New Task Assignment</h2>
                    <p>Hello ${escapeHtml(recipient.name)},</p>
                    <p>You have been assigned to the following task on Talvorah.</p>
                    <div style="background:#f5f7fa;padding:20px;border-radius:8px;margin:20px 0;">
                      <h3 style="margin-top:0;">${escapeHtml(task.title)}</h3>
                      <p>${escapeHtml(task.description || "No description provided.")}</p>
                      <p><strong>Priority:</strong> ${escapeHtml(task.priority || "Normal")}</p>
                      <p><strong>Due date:</strong> ${escapeHtml(dueDate)}</p>
                    </div>
                    <p>Log in to Talvorah to view the task and manage your progress.</p>
                    <p style="margin-top:28px;">Regards,<br/><strong>Talvorah</strong></p>
                  </div>
                </body>
              </html>
            `,
          }),
        });

        if (response.ok) {
          sent++;
        } else {
          const responseText = await response.text();
          console.error(`Resend failed for ${recipient.email}:`, responseText);
          failed++;
        }
      } catch (error) {
        console.error(`Email sending failed for ${recipient.email}:`, error);
        failed++;
      }
    }

    return NextResponse.json({
      success: true,
      sent,
      failed,
      total: eligibleMembers.length,
    });
  } catch (error) {
    console.error("Task notification error:", error);
    return jsonError(
      "An unexpected error occurred while sending notifications.",
      500
    );
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return entities[character];
  });
}
