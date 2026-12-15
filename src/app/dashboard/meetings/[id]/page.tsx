
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Room as LiveKitRoom,
  RoomEvent,
  Track,
  type Participant as LiveKitParticipant,
  type Track as LiveKitTrack,
} from "livekit-client";
import { createClient } from "@/utils/supabase/client";

type Meeting = {
  id: string;
  organisation_id: string;
  room_id: string;
  host_member_id: string;
  title: string;
  description: string | null;
  meeting_type: "scheduled" | "instant";
  visibility: "invited" | "organisation" | "department";
  department_id: string | null;
  meeting_code: string;
  livekit_room_name: string;
  status: "scheduled" | "live" | "completed" | "cancelled";
  scheduled_start: string | null;
  scheduled_end: string | null;
  started_at: string | null;
  ended_at: string | null;
  allow_screen_sharing: boolean;
  allow_recording: boolean;
  waiting_room_enabled: boolean;
  created_at: string;
};

type Participant = {
  id: string;
  organisation_id: string;
  meeting_id: string;
  member_id: string;
  participant_role: string;
  invitation_status: string;
  invited_by_member_id: string | null;
  invited_at: string;
  responded_at: string | null;
  full_name: string;
  designation: string | null;
};

type RoomInfo = {
  id: string;
  name: string;
  room_type: string;
};

function VideoTile({
  participant,
  track,
  local = false,
}: {
  participant: LiveKitParticipant;
  track: LiveKitTrack | undefined;
  local?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!track) return;

    const element = track.attach();

    if (track.kind === Track.Kind.Video && videoRef.current) {
      videoRef.current.srcObject = (element as HTMLVideoElement).srcObject;
    }

    if (track.kind === Track.Kind.Audio && audioRef.current) {
      audioRef.current.srcObject = (element as HTMLAudioElement).srcObject;
    }

    return () => {
      track.detach(element);
      if (videoRef.current) videoRef.current.srcObject = null;
      if (audioRef.current) audioRef.current.srcObject = null;
    };
  }, [track]);

  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
      {track && track.kind === Track.Kind.Video ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={local}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full items-center justify-center text-4xl font-bold text-white">
          {(participant.name || participant.identity || "U")
            .charAt(0)
            .toUpperCase()}
        </div>
      )}

      <audio ref={audioRef} autoPlay />

      <div className="absolute bottom-3 left-3 rounded-lg bg-black/60 px-3 py-1.5 text-xs font-medium text-white">
        {participant.name || participant.identity}
        {local ? " (You)" : ""}
      </div>
    </div>
  );
}

function LiveMeetingRoom({
  meeting,
  onLeave,
}: {
  meeting: Meeting;
  onLeave: () => void;
}) {
  const roomRef = useRef<LiveKitRoom | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [participants, setParticipants] = useState<LiveKitParticipant[]>([]);
  const [videoTracks, setVideoTracks] = useState<
    Map<string, LiveKitTrack>
  >(new Map());
  const [roomError, setRoomError] = useState("");

  const refreshParticipants = useCallback((room: LiveKitRoom) => {
    const all = [
      room.localParticipant,
      ...Array.from(room.remoteParticipants.values()),
    ];

    setParticipants(all);

    const tracks = new Map<string, LiveKitTrack>();

    for (const participant of all) {
      const publications = participant.videoTrackPublications;

      for (const publication of publications.values()) {
        if (publication.track) {
          tracks.set(participant.identity, publication.track);
        }
      }
    }

    setVideoTracks(tracks);
  }, []);

  const connect = useCallback(async () => {
    if (connecting || connected) return;

    setConnecting(true);
    setRoomError("");

    try {
      const response = await fetch("/api/meetings/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: meeting.id }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to access this meeting.");
      }

      const room = new LiveKitRoom({
        adaptiveStream: true,
        dynacast: true,
      });

      roomRef.current = room;

      room.on(RoomEvent.ParticipantConnected, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.ParticipantDisconnected, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.TrackSubscribed, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.TrackUnsubscribed, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.TrackPublished, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.TrackUnpublished, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.LocalTrackPublished, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.LocalTrackUnpublished, () =>
        refreshParticipants(room)
      );

      room.on(RoomEvent.Disconnected, () => {
        setConnected(false);
        setParticipants([]);
        setVideoTracks(new Map());
      });

      await room.connect(result.serverUrl, result.token);

      await room.localParticipant.setMicrophoneEnabled(true);
      await room.localParticipant.setCameraEnabled(true);

      setConnected(true);
      setMicEnabled(true);
      setCameraEnabled(true);
      refreshParticipants(room);
    } catch (error) {
      setRoomError(
        error instanceof Error
          ? error.message
          : "Could not connect to the meeting."
      );
    } finally {
      setConnecting(false);
    }
  }, [
    connected,
    connecting,
    meeting.id,
    refreshParticipants,
  ]);

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room) return;

    try {
      await room.localParticipant.setMicrophoneEnabled(!micEnabled);
      setMicEnabled(!micEnabled);
    } catch {
      setRoomError("Could not change microphone settings.");
    }
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room) return;

    try {
      await room.localParticipant.setCameraEnabled(!cameraEnabled);
      setCameraEnabled(!cameraEnabled);
    } catch {
      setRoomError("Could not change camera settings.");
    }
  }

  async function toggleScreenShare() {
    const room = roomRef.current;
    if (!room || !meeting.allow_screen_sharing) return;

    try {
      await room.localParticipant.setScreenShareEnabled(!screenEnabled);
      setScreenEnabled(!screenEnabled);
    } catch {
      setRoomError("Screen sharing could not be started.");
    }
  }

  async function disconnect() {
    const room = roomRef.current;

    if (room) {
      await room.disconnect();
      roomRef.current = null;
    }

    setConnected(false);
    setParticipants([]);
    setVideoTracks(new Map());
    onLeave();
  }

  useEffect(() => {
    return () => {
      const room = roomRef.current;
      if (room) {
        void room.disconnect();
        roomRef.current = null;
      }
    };
  }, []);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div>
          <p className="font-semibold">{meeting.title}</p>
          <p className="mt-1 text-xs text-slate-400">
            {connected
              ? `${participants.length} participant(s) connected`
              : "Live meeting room"}
          </p>
        </div>

        <span className="rounded-full bg-red-500/15 px-3 py-1 text-xs font-semibold text-red-400">
          LIVE
        </span>
      </div>

      {roomError && (
        <div className="m-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {roomError}
        </div>
      )}

      {!connected ? (
        <div className="flex min-h-[340px] flex-col items-center justify-center px-6 py-12 text-center">
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-500/10 text-4xl">
            <span>🎥</span>
          </div>

          <h3 className="text-xl font-bold">Ready to join?</h3>

          <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">
            Connect your microphone and camera to participate in this
            meeting.
          </p>

          <button
            type="button"
            onClick={connect}
            disabled={connecting}
            className="mt-6 rounded-xl bg-emerald-600 px-7 py-3 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {connecting ? "Connecting..." : "Join with audio and video"}
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
            {participants.map((participant) => (
              <VideoTile
                key={participant.identity}
                participant={participant}
                track={videoTracks.get(participant.identity)}
                local={participant === roomRef.current?.localParticipant}
              />
            ))}

            {participants.length === 0 && (
              <p className="col-span-full py-12 text-center text-sm text-slate-400">
                Waiting for participants...
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 px-4 py-5">
            <button
              type="button"
              onClick={toggleMicrophone}
              className={`rounded-xl px-5 py-3 text-sm font-semibold ${
                micEnabled
                  ? "bg-slate-800 hover:bg-slate-700"
                  : "bg-red-600 hover:bg-red-500"
              }`}
            >
              {micEnabled ? "Mute microphone" : "Unmute microphone"}
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              className={`rounded-xl px-5 py-3 text-sm font-semibold ${
                cameraEnabled
                  ? "bg-slate-800 hover:bg-slate-700"
                  : "bg-red-600 hover:bg-red-500"
              }`}
            >
              {cameraEnabled ? "Turn camera off" : "Turn camera on"}
            </button>

            {meeting.allow_screen_sharing && (
              <button
                type="button"
                onClick={toggleScreenShare}
                className={`rounded-xl px-5 py-3 text-sm font-semibold ${
                  screenEnabled
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-slate-800 hover:bg-slate-700"
                }`}
              >
                {screenEnabled ? "Stop sharing" : "Share screen"}
              </button>
            )}

            <button
              type="button"
              onClick={disconnect}
              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold hover:bg-red-500"
            >
              Leave meeting
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default function MeetingRoomPage() {
  const params = useParams();
  const meetingId = params.id as string;
  const supabase = useMemo(() => createClient(), []);

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentMemberId, setCurrentMemberId] = useState("");
  const [currentDepartmentId, setCurrentDepartmentId] = useState<
    string | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [copied, setCopied] = useState(false);
  const [joined, setJoined] = useState(false);

  const loadMeeting = useCallback(async () => {
    if (!meetingId) return;

    setLoading(true);
    setError("");

    const { data: meetingData, error: meetingError } = await supabase
      .from("meetings")
      .select(
        "id, organisation_id, room_id, host_member_id, title, description, meeting_type, visibility, department_id, meeting_code, livekit_room_name, status, scheduled_start, scheduled_end, started_at, ended_at, allow_screen_sharing, allow_recording, waiting_room_enabled, created_at"
      )
      .eq("id", meetingId)
      .maybeSingle();

    if (meetingError || !meetingData) {
      setError(meetingError?.message || "Meeting not found.");
      setLoading(false);
      return;
    }

    const currentMeeting = meetingData as Meeting;
    setMeeting(currentMeeting);

    const [
      roomResult,
      authResult,
      membershipResult,
    ] = await Promise.all([
      supabase
        .from("meeting_rooms")
        .select("id, name, room_type")
        .eq("id", currentMeeting.room_id)
        .maybeSingle(),

      supabase.auth.getUser(),

      supabase
        .from("organisation_members")
        .select("id, user_id, designation, department_id")
        .eq("organisation_id", currentMeeting.organisation_id)
        .eq("status", "active"),
    ]);

    if (roomResult.data) {
      setRoom(roomResult.data as RoomInfo);
    }

    if (membershipResult.error) {
      setError(membershipResult.error.message);
      setLoading(false);
      return;
    }

    const memberships = membershipResult.data ?? [];
    const userId = authResult.data.user?.id;

    const currentMembership = memberships.find(
      (member) => member.user_id === userId
    );

    setCurrentMemberId(currentMembership?.id ?? "");
    setCurrentDepartmentId(currentMembership?.department_id ?? null);

    if (!currentMembership) {
      setParticipants([]);
      setLoading(false);
      return;
    }

    const participantResponse = await fetch(
      `/api/meetings/${meetingId}/participants`,
      { cache: "no-store" }
    );

    if (participantResponse.ok) {
      const participantData = await participantResponse.json();
      const rows = (participantData.participants ?? participantData ?? []) as
        Participant[];

      const memberIds = [...new Set(rows.map((item) => item.member_id))];
      const memberDetails = memberships.filter((member) =>
        memberIds.includes(member.id)
      );
      const userIds = [...new Set(memberDetails.map((member) => member.user_id))];

      let profiles = new Map<
        string,
        { full_name: string | null; job_title: string | null }
      >();

      if (userIds.length) {
        const { data: profileData } = await supabase
          .from("profiles")
          .select("id, full_name, job_title")
          .in("id", userIds);

        profiles = new Map(
          (profileData ?? []).map((profile) => [
            profile.id,
            {
              full_name: profile.full_name,
              job_title: profile.job_title,
            },
          ])
        );
      }

      setParticipants(
        rows.map((participant) => {
          const member = memberDetails.find(
            (item) => item.id === participant.member_id
          );
          const profile = member ? profiles.get(member.user_id) : undefined;

          return {
            ...participant,
            full_name:
              profile?.full_name?.trim() ||
              `Employee ${participant.member_id.slice(0, 6)}`,
            designation: member?.designation || profile?.job_title || null,
          };
        })
      );
    } else {
      setParticipants([]);
    }

    setLoading(false);
  }, [meetingId, supabase]);

  useEffect(() => {
    void loadMeeting();
  }, [loadMeeting]);

  useEffect(() => {
    if (!meetingId) return;

    const channel = supabase
      .channel(`meeting-room-${meetingId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "meeting_participants",
          filter: `meeting_id=eq.${meetingId}`,
        },
        () => void loadMeeting()
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "meetings",
          filter: `id=eq.${meetingId}`,
        },
        () => void loadMeeting()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [meetingId, supabase, loadMeeting]);

  const isHost =
    !!meeting && currentMemberId === meeting.host_member_id;

  const myParticipant = participants.find(
    (participant) => participant.member_id === currentMemberId
  );

  const acceptedParticipants = participants.filter(
    (participant) => participant.invitation_status === "accepted"
  );

  const invitedParticipants = participants.filter(
    (participant) => participant.invitation_status === "invited"
  );

  const declinedParticipants = participants.filter(
    (participant) => participant.invitation_status === "declined"
  );

  const isDepartmentMember =
    !!meeting?.department_id &&
    currentDepartmentId === meeting.department_id;

  const canAccess =
    meeting?.visibility === "organisation" ||
    (meeting?.visibility === "department" && isDepartmentMember) ||
    !!myParticipant ||
    isHost;

  const invitationPending =
    myParticipant?.invitation_status === "invited";

  const invitationDeclined =
    myParticipant?.invitation_status === "declined";

  const hasJoined =
    myParticipant?.invitation_status === "accepted";

  const canEnter =
    hasJoined ||
    ((meeting?.visibility === "organisation" ||
      (meeting?.visibility === "department" && isDepartmentMember)) &&
      !myParticipant);

  async function updateMeetingStatus(
    status: "live" | "completed" | "cancelled"
  ) {
    if (!meeting || !isHost) return;

    setWorking(true);
    setError("");
    setSuccess("");

    const updates: Record<string, string> = { status };

    if (status === "live") {
      updates.started_at = new Date().toISOString();
    }

    if (status === "completed") {
      updates.ended_at = new Date().toISOString();
    }

    const { error: updateError } = await supabase
      .from("meetings")
      .update(updates)
      .eq("id", meeting.id)
      .eq("host_member_id", currentMemberId)
      .eq("status", meeting.status);

    if (updateError) {
      setError(updateError.message);
    } else {
      setSuccess(
        status === "live"
          ? "Meeting started."
          : status === "completed"
            ? "Meeting ended."
            : "Meeting cancelled."
      );
      await loadMeeting();
    }

    setWorking(false);
  }

  async function respondToInvitation(
    response: "accepted" | "declined"
  ) {
    if (!meeting || !myParticipant) return;

    setWorking(true);
    setError("");
    setSuccess("");

    const { error: updateError } = await supabase
      .from("meeting_participants")
      .update({
        invitation_status: response,
        responded_at: new Date().toISOString(),
      })
      .eq("id", myParticipant.id)
      .eq("member_id", currentMemberId);

    if (updateError) {
      setError(updateError.message);
    } else {
      setSuccess(
        response === "accepted"
          ? "You accepted the meeting invitation."
          : "You declined the meeting invitation."
      );
      await loadMeeting();
    }

    setWorking(false);
  }

  async function joinMeeting() {
    if (!meeting || !currentMemberId || !canEnter) return;

    setWorking(true);
    setError("");

    const { error: insertError } = await supabase
      .from("meeting_participants")
      .insert({
        organisation_id: meeting.organisation_id,
        meeting_id: meeting.id,
        member_id: currentMemberId,
        participant_role: "attendee",
        invitation_status: "accepted",
        invited_by_member_id: meeting.host_member_id,
        responded_at: new Date().toISOString(),
      });

    if (insertError) {
      setError(insertError.message);
    } else {
      setSuccess("You have joined the meeting.");
      await loadMeeting();
    }

    setWorking(false);
  }

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }

  function statusClass(status: Meeting["status"]) {
    switch (status) {
      case "live":
        return "bg-emerald-100 text-emerald-700";
      case "scheduled":
        return "bg-blue-100 text-blue-700";
      case "completed":
        return "bg-slate-100 text-slate-600";
      case "cancelled":
        return "bg-red-100 text-red-700";
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading meeting room...</p>
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Meeting unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {error || "This meeting could not be found."}
        </p>
        <Link
          href="/dashboard/meetings"
          className="mt-5 inline-block rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white"
        >
          Back to meetings
        </Link>
      </div>
    );
  }

  if (!currentMemberId) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Organisation membership required
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Your account does not have an active membership in this organisation.
        </p>
        <Link
          href="/dashboard/meetings"
          className="mt-5 inline-block rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white"
        >
          Back to meetings
        </Link>
      </div>
    );
  }

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="text-3xl">🔒</div>
        <h1 className="mt-3 text-xl font-bold text-slate-900">
          Invitation required
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {meeting.visibility === "department"
            ? "This meeting is restricted to members of its assigned department."
            : "This meeting is restricted to invited participants."}
        </p>
        <Link
          href="/dashboard/meetings"
          className="mt-5 inline-block rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white"
        >
          Back to meetings
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/meetings"
          className="text-sm font-medium text-slate-500 hover:text-emerald-700"
        >
          ← Back to meetings
        </Link>

        <span
          className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${statusClass(
            meeting.status
          )}`}
        >
          {meeting.status}
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {success}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-[#102b32] px-6 py-9 text-white sm:px-9">
          <p className="text-sm font-medium text-emerald-300">
            TALVORAH MEETING ROOM
          </p>

          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            {meeting.title}
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
            {meeting.description || "Welcome to your Talvorah meeting."}
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs">
              {meeting.meeting_type === "instant"
                ? "Instant meeting"
                : "Scheduled meeting"}
            </span>

            <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs">
              {meeting.visibility === "organisation"
                ? "Organisation-wide"
                : meeting.visibility === "department"
                  ? "Department-only"
                  : "Invited participants"}
            </span>

            {room && (
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs">
                {room.name}
              </span>
            )}
          </div>
        </div>

        <div className="grid gap-5 p-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Meeting date
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {meeting.scheduled_start
                ? new Date(meeting.scheduled_start).toLocaleDateString(
                    undefined,
                    { dateStyle: "medium" }
                  )
                : "Not scheduled"}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Start time
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {meeting.scheduled_start
                ? new Date(meeting.scheduled_start).toLocaleTimeString(
                    undefined,
                    { hour: "2-digit", minute: "2-digit" }
                  )
                : "Not scheduled"}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Participants
            </p>
            <p className="mt-2 font-semibold text-slate-900">
              {acceptedParticipants.length} accepted
            </p>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Meeting code
            </p>
            <p className="mt-2 font-mono font-bold tracking-wider text-slate-900">
              {meeting.meeting_code}
            </p>
          </div>
        </div>
      </section>

      {invitationPending && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-6">
          <h2 className="font-semibold text-blue-900">
            You have been invited
          </h2>
          <p className="mt-2 text-sm text-blue-800">
            Please respond to this meeting invitation.
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={working}
              onClick={() => respondToInvitation("accepted")}
              className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Accept invitation
            </button>

            <button
              type="button"
              disabled={working}
              onClick={() => respondToInvitation("declined")}
              className="rounded-xl border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
            >
              Decline
            </button>
          </div>
        </section>
      )}

      {invitationDeclined && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="font-semibold text-amber-900">
            You declined this invitation
          </h2>
          <p className="mt-2 text-sm text-amber-800">
            Contact the meeting host if you need to change your response.
          </p>
        </section>
      )}

      <section className="space-y-5">
        {meeting.status === "scheduled" && isHost && (
          <div className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-5">
            <button
              type="button"
              disabled={working}
              onClick={() => updateMeetingStatus("live")}
              className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {working ? "Please wait..." : "Start meeting"}
            </button>

            <button
              type="button"
              disabled={working}
              onClick={() => {
                if (window.confirm("Cancel this scheduled meeting?")) {
                  void updateMeetingStatus("cancelled");
                }
              }}
              className="rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              Cancel meeting
            </button>
          </div>
        )}

        {meeting.status === "live" && canEnter && (
          <>
            {!hasJoined && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                <p className="font-semibold text-emerald-800">
                  You can join this meeting.
                </p>
                <button
                  type="button"
                  disabled={working}
                  onClick={joinMeeting}
                  className="mt-4 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {working ? "Joining..." : "Register and join"}
                </button>
              </div>
            )}

            {(hasJoined || joined) && (
              <LiveMeetingRoom
                meeting={meeting}
                onLeave={() => setJoined(false)}
              />
            )}

            {hasJoined && !joined && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                <p className="font-semibold text-emerald-900">
                  Your invitation has been accepted.
                </p>
                <button
                  type="button"
                  onClick={() => setJoined(true)}
                  className="mt-4 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Open live meeting
                </button>
              </div>
            )}
          </>
        )}

        {meeting.status === "live" && isHost && (
          <button
            type="button"
            disabled={working}
            onClick={() => {
              if (
                window.confirm(
                  "Are you sure you want to end this meeting for everyone?"
                )
              ) {
                void updateMeetingStatus("completed");
              }
            }}
            className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            End meeting for everyone
          </button>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900">
                Meeting invitation
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Share the meeting code or invitation link.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void copyText(window.location.href)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Copy invitation link
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
            <div>
              <p className="text-xs text-slate-500">Meeting code</p>
              <p className="mt-1 font-mono text-xl font-bold tracking-widest text-slate-900">
                {meeting.meeting_code}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void copyText(meeting.meeting_code)}
              className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-100"
            >
              {copied ? "Copied!" : "Copy code"}
            </button>
          </div>
        </section>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Participants</h2>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                {acceptedParticipants.length}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {participants.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No participants have been added yet.
                </p>
              ) : (
                participants.map((participant) => (
                  <div
                    key={participant.id}
                    className="flex items-center gap-3"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 font-semibold text-emerald-700">
                      {participant.full_name.charAt(0).toUpperCase()}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {participant.full_name}
                        {participant.member_id === currentMemberId && " (You)"}
                      </p>
                      <p className="text-xs capitalize text-slate-500">
                        {participant.participant_role.replace("_", " ")}
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                        participant.invitation_status === "accepted"
                          ? "bg-emerald-50 text-emerald-700"
                          : participant.invitation_status === "declined"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {participant.invitation_status}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
              <div>
                <p className="text-2xl font-bold text-slate-900">
                  {invitedParticipants.length}
                </p>
                <p className="text-xs text-slate-500">Awaiting response</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">
                  {declinedParticipants.length}
                </p>
                <p className="text-xs text-slate-500">Declined</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-slate-900">Meeting settings</h2>

            <div className="mt-4 space-y-4">
              {[
                {
                  label: "Screen sharing",
                  enabled: meeting.allow_screen_sharing,
                },
                {
                  label: "Recording",
                  enabled: meeting.allow_recording,
                },
                {
                  label: "Waiting room",
                  enabled: meeting.waiting_room_enabled,
                },
              ].map((setting) => (
                <div
                  key={setting.label}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-sm text-slate-600">
                    {setting.label}
                  </span>

                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      setting.enabled
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {setting.enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <button
            type="button"
            onClick={() => void loadMeeting()}
            disabled={loading}
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Refresh meeting
          </button>
        </aside>
      </div>
    </div>
  );
}
