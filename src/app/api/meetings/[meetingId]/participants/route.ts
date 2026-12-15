
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

type RouteContext = {
  params: Promise<{ meetingId: string }>;
};

type AccessResult =
  | {
      error: string;
      status: number;
    }
  | {
      meeting: {
        id: string;
        organisation_id: string;
        host_member_id: string;
        visibility: string;
        department_id: string | null;
        room_id: string;
      };
      requester: {
        id: string;
        role: string;
        department_id: string | null;
      };
      isHost: boolean;
      isAdmin: boolean;
      canManage: boolean;
      canViewParticipants: boolean;
    };

async function getMeetingAccess(
  meetingId: string,
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<AccessResult> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Authentication required.", status: 401 };
  }

  const { data: meeting, error: meetingError } = await supabase
    .from("meetings")
    .select(
      "id, organisation_id, host_member_id, visibility, department_id, room_id"
    )
    .eq("id", meetingId)
    .maybeSingle();

  if (meetingError || !meeting) {
    return { error: "Meeting not found.", status: 404 };
  }

  const { data: requester, error: requesterError } = await supabase
    .from("organisation_members")
    .select("id, role, department_id")
    .eq("organisation_id", meeting.organisation_id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (requesterError || !requester) {
    return {
      error: "You are not an active member of this organisation.",
      status: 403,
    };
  }

  const isHost = requester.id === meeting.host_member_id;
  const isAdmin = requester.role === "organisation_admin";
  const canManage = isHost || isAdmin;

  let canViewParticipants = canManage;

  if (!canViewParticipants && meeting.visibility === "organisation") {
    canViewParticipants = true;
  }

  if (!canViewParticipants && meeting.visibility === "department") {
    const { data: room } = await supabase
      .from("meeting_rooms")
      .select("department_id")
      .eq("id", meeting.room_id)
      .eq("organisation_id", meeting.organisation_id)
      .maybeSingle();

    const departmentId = meeting.department_id || room?.department_id;

    canViewParticipants =
      !!departmentId && requester.department_id === departmentId;
  }

  if (!canViewParticipants) {
    const { data: participant, error: participantError } = await supabase
      .from("meeting_participants")
      .select("id, invitation_status")
      .eq("meeting_id", meeting.id)
      .eq("organisation_id", meeting.organisation_id)
      .eq("member_id", requester.id)
      .maybeSingle();

    if (participantError) {
      return {
        error: "Unable to verify your meeting access.",
        status: 500,
      };
    }

    canViewParticipants =
      participant?.invitation_status === "accepted";
  }

  return {
    meeting,
    requester,
    isHost,
    isAdmin,
    canManage,
    canViewParticipants,
  };
}

export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { meetingId } = await params;
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);

    const access = await getMeetingAccess(meetingId, supabase);

    if ("error" in access) {
      return NextResponse.json(
        { error: access.error },
        { status: access.status }
      );
    }

    if (!access.canViewParticipants) {
      return NextResponse.json(
        { error: "Accept your invitation to view meeting participants." },
        { status: 403 }
      );
    }

    const { data: participants, error } = await supabase
      .from("meeting_participants")
      .select(
        "id, member_id, participant_role, invitation_status, invited_at, responded_at"
      )
      .eq("meeting_id", meetingId)
      .eq("organisation_id", access.meeting.organisation_id)
      .order("invited_at", { ascending: true });

    if (error) {
      console.error("Meeting participants error:", error);

      return NextResponse.json(
        { error: "Unable to retrieve meeting participants." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { participants: participants ?? [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Get participants error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: RouteContext
) {
  try {
    const { meetingId } = await params;
    const body = await request.json();
    const memberIds = body?.memberIds;

    if (
      !Array.isArray(memberIds) ||
      memberIds.length === 0 ||
      memberIds.length > 100 ||
      memberIds.some(
        (id: unknown) => typeof id !== "string" || !id.trim()
      )
    ) {
      return NextResponse.json(
        { error: "Provide between 1 and 100 valid member IDs." },
        { status: 400 }
      );
    }

    const uniqueMemberIds = [...new Set(memberIds as string[])];

    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);

    const access = await getMeetingAccess(meetingId, supabase);

    if ("error" in access) {
      return NextResponse.json(
        { error: access.error },
        { status: access.status }
      );
    }

    if (!access.canManage) {
      return NextResponse.json(
        {
          error:
            "Only the meeting host or organisation admin can invite participants.",
        },
        { status: 403 }
      );
    }

    const { meeting, requester } = access;

    const { data: validMembers, error: membersError } = await supabase
      .from("organisation_members")
      .select("id, department_id")
      .eq("organisation_id", meeting.organisation_id)
      .eq("status", "active")
      .in("id", uniqueMemberIds);

    if (membersError) {
      console.error("Participant validation error:", membersError);

      return NextResponse.json(
        { error: "Unable to verify the selected participants." },
        { status: 500 }
      );
    }

    if (!validMembers || validMembers.length !== uniqueMemberIds.length) {
      return NextResponse.json(
        {
          error:
            "One or more selected people are not active members of this organisation.",
        },
        { status: 400 }
      );
    }

    if (meeting.visibility === "department") {
      const { data: room } = await supabase
        .from("meeting_rooms")
        .select("department_id")
        .eq("id", meeting.room_id)
        .eq("organisation_id", meeting.organisation_id)
        .maybeSingle();

      const departmentId = meeting.department_id || room?.department_id;

      if (
        !departmentId ||
        validMembers.some((member) => member.department_id !== departmentId)
      ) {
        return NextResponse.json(
          {
            error:
              "Departmental meetings can only include members of that department.",
          },
          { status: 400 }
        );
      }
    }

    const targetIds = uniqueMemberIds.filter(
      (memberId) => memberId !== meeting.host_member_id
    );

    if (targetIds.length === 0) {
      return NextResponse.json(
        { error: "The meeting host is already registered." },
        { status: 400 }
      );
    }

    const { data: existing, error: existingError } = await supabase
      .from("meeting_participants")
      .select("id, member_id, invitation_status")
      .eq("organisation_id", meeting.organisation_id)
      .eq("meeting_id", meeting.id)
      .in("member_id", targetIds);

    if (existingError) {
      console.error("Existing participant lookup error:", existingError);

      return NextResponse.json(
        { error: "Unable to check existing invitations." },
        { status: 500 }
      );
    }

    const existingRows = existing ?? [];
    const existingIds = new Set(existingRows.map((row) => row.member_id));

    const invitations = targetIds
      .filter((memberId) => !existingIds.has(memberId))
      .map((memberId) => ({
        organisation_id: meeting.organisation_id,
        meeting_id: meeting.id,
        member_id: memberId,
        participant_role: "attendee",
        invitation_status: "invited",
        invited_by_member_id: requester.id,
      }));

    if (invitations.length > 0) {
      const { error: insertError } = await supabase
        .from("meeting_participants")
        .insert(invitations);

      if (insertError) {
        console.error("Participant invitation insert error:", insertError);

        return NextResponse.json(
          { error: "Unable to save new meeting invitations." },
          { status: 500 }
        );
      }
    }

    const declinedRows = existingRows.filter(
      (row) => row.invitation_status === "declined"
    );

    for (const row of declinedRows) {
      const { error: updateError } = await supabase
        .from("meeting_participants")
        .update({
          invitation_status: "invited",
          invited_by_member_id: requester.id,
          invited_at: new Date().toISOString(),
          responded_at: null,
        })
        .eq("id", row.id);

      if (updateError) {
        console.error("Re-invitation error:", updateError);

        return NextResponse.json(
          { error: "Unable to resend one or more invitations." },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      {
        success: true,
        invitedCount: invitations.length + declinedRows.length,
        message: "Meeting invitations have been saved.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Participant invitation error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred while inviting participants." },
      { status: 500 }
    );
  }
}
