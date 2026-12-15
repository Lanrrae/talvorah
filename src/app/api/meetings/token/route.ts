
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AccessToken } from "livekit-server-sdk";
import { createClient } from "@/utils/supabase/server";
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const meetingId = body?.meetingId;

    if (typeof meetingId !== "string" || !meetingId.trim()) {
      return NextResponse.json(
        { error: "A valid meeting ID is required." },
        { status: 400 }
      );
    }

    const livekitUrl = process.env.LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!livekitUrl || !apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "Video conferencing is not configured." },
        { status: 500 }
      );
    }

    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { data: meeting, error: meetingError } = await supabase
      .from("meetings")
      .select(
        "id, organisation_id, room_id, host_member_id, visibility, department_id, livekit_room_name, status, allow_screen_sharing"
      )
      .eq("id", meetingId)
      .maybeSingle();

    if (meetingError || !meeting) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    if (meeting.status !== "live") {
      return NextResponse.json(
        { error: "This meeting is not currently live." },
        { status: 409 }
      );
    }

    const { data: member, error: memberError } = await supabase
      .from("organisation_members")
      .select("id, role, department_id")
      .eq("organisation_id", meeting.organisation_id)
      .eq("user_id", user.id)
      .eq("status", "active")
      .maybeSingle();

    if (memberError || !member) {
      return NextResponse.json(
        { error: "You are not an active member of this organisation." },
        { status: 403 }
      );
    }

    const isHost = member.id === meeting.host_member_id;
    const isAdmin = member.role === "organisation_admin";

    const { data: room } = await supabase
      .from("meeting_rooms")
      .select("id, department_id, room_type, is_active")
      .eq("id", meeting.room_id)
      .eq("organisation_id", meeting.organisation_id)
      .maybeSingle();

    if (!room || !room.is_active) {
      return NextResponse.json(
        { error: "The meeting room is unavailable." },
        { status: 409 }
      );
    }

    let canJoin = isHost || isAdmin;

    if (!canJoin && meeting.visibility === "organisation") {
      canJoin = true;
    }

    if (!canJoin && meeting.visibility === "department") {
      const meetingDepartmentId =
        meeting.department_id || room.department_id;

      canJoin =
        !!meetingDepartmentId &&
        member.department_id === meetingDepartmentId;
    }

    let participant: {
      id: string;
      invitation_status: string;
    } | null = null;

    if (!canJoin) {
      const { data, error: participantError } = await supabase
        .from("meeting_participants")
        .select("id, invitation_status")
        .eq("meeting_id", meeting.id)
        .eq("organisation_id", meeting.organisation_id)
        .eq("member_id", member.id)
        .maybeSingle();

      if (participantError) {
        return NextResponse.json(
          { error: "Unable to verify your meeting invitation." },
          { status: 500 }
        );
      }

      participant = data;

      canJoin = participant?.invitation_status === "accepted";
    }

    if (!canJoin) {
      return NextResponse.json(
        {
          error:
            "You must accept a meeting invitation or belong to the meeting's authorised group before joining.",
        },
        { status: 403 }
      );
    }

    const livekitRoomName = meeting.livekit_room_name;

    if (!livekitRoomName) {
      return NextResponse.json(
        { error: "This meeting has no configured video room." },
        { status: 500 }
      );
    }

    const accessToken = new AccessToken(apiKey, apiSecret, {
      identity: member.id,
      name: user.email || member.id,
      ttl: "2h",
    });

    accessToken.addGrant({
      roomJoin: true,
      room: livekitRoomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await accessToken.toJwt();

    return NextResponse.json(
      {
        success: true,
        token,
        serverUrl: livekitUrl,
        roomName: livekitRoomName,
        canShareScreen: meeting.allow_screen_sharing,
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("LiveKit token generation error:", error);

    return NextResponse.json(
      { error: "Unable to generate a meeting access token." },
      { status: 500 }
    );
  }
}
