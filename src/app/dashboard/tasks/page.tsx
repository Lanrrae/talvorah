"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type TaskStatus =
  | "todo"
  | "in_progress"
  | "review"
  | "completed"
  | "cancelled";

type TaskPriority = "low" | "medium" | "high" | "urgent";

type Task = {
  id: string;
  organisation_id: string;
  project_id: string | null;
  department_id: string | null;
  title: string;
  description: string | null;
  assigned_to_member_id: string | null;
  created_by_member_id: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  visibility: "public" | "private";
  created_at?: string;
};

type Department = {
  id: string;
  name: string;
  head_member_id: string | null;
};

type Member = {
  id: string;
  user_id: string;
  department_id: string | null;
  role: string;
  status: string;
};

type Profile = {
  id: string;
  full_name: string | null;
  job_title: string | null;
  avatar_url: string | null;
};

const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "review", label: "In Review" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const inputClass =
  "w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] px-4 py-3 text-sm text-[var(--ws-text)] outline-none focus:border-[var(--ws-accent)]";

export default function TasksPage() {
  const supabase = useMemo(() => createClient(), []);

  const [organisationId, setOrganisationId] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});

  const [myMemberId, setMyMemberId] = useState("");
  const [myDepartmentId, setMyDepartmentId] = useState("");
  const [myRole, setMyRole] = useState("");
  const [isPlatformSuperAdmin, setIsPlatformSuperAdmin] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [view, setView] = useState<"list" | "board">("list");

  const [showCreate, setShowCreate] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [visibility, setVisibility] =
    useState<"public" | "private">("public");

  const isOrganisationAdmin =
    myRole === "organisation_admin" ||
    myRole === "organization_admin";

  const isDepartmentHead = useCallback(
    (id: string) =>
      departments.some(
        (department) =>
          department.id === id &&
          department.head_member_id === myMemberId
      ),
    [departments, myMemberId]
  );

  const canCreateInDepartment = useCallback(
    (id: string) =>
      isPlatformSuperAdmin ||
      (!!myMemberId && (isOrganisationAdmin || isDepartmentHead(id))),
    [isPlatformSuperAdmin, myMemberId, isOrganisationAdmin, isDepartmentHead]
  );

  const canCreate =
    isPlatformSuperAdmin ||
    (!!myMemberId && (isOrganisationAdmin || isDepartmentHead(myDepartmentId)));

  const departmentName = (id: string | null) =>
    departments.find((department) => department.id === id)?.name ||
    "Unassigned";

  const memberName = (memberId: string | null) => {
    if (!memberId) return "Unassigned";

    const member = members.find((item) => item.id === memberId);
    if (!member) return "Employee";

    const profile = profiles[member.user_id];

    return (
      profile?.full_name ||
      profile?.job_title ||
      `Employee ${member.id.slice(0, 6)}`
    );
  };

  const memberDesignation = (memberId: string | null) => {
    if (!memberId) return "";

    const member = members.find((item) => item.id === memberId);
    if (!member) return "";

    const profile = profiles[member.user_id];

    return profile?.job_title || member.role.replaceAll("_", " ");
  };

  const loadData = useCallback(async () => {
    const activeOrganisation =
      localStorage.getItem("talvorah_organisation_id") || "";

    setLoading(true);
    setError("");
    setNotice("");

    if (!activeOrganisation) {
      setOrganisationId("");
      setTasks([]);
      setDepartments([]);
      setMembers([]);
      setProfiles({});
      setMyMemberId("");
      setMyDepartmentId("");
      setMyRole("");
      setIsPlatformSuperAdmin(false);
      setError("Select an organisation using the organisation switcher.");
      setLoading(false);
      return;
    }

    setOrganisationId(activeOrganisation);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Please sign in again.");

      const { data: adminData, error: adminError } =
        await supabase.rpc("is_platform_super_admin");

      if (adminError) throw adminError;

      const platformAdmin = adminData === true;
      setIsPlatformSuperAdmin(platformAdmin);

      const { data: membershipData, error: membershipError } =
        await supabase
          .from("organisation_members")
          .select("id, user_id, department_id, role, status")
          .eq("organisation_id", activeOrganisation)
          .eq("user_id", user.id)
          .eq("status", "active")
          .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membershipData && !platformAdmin) {
        setMyMemberId("");
        setMyDepartmentId("");
        setMyRole("");
        setTasks([]);
        setDepartments([]);
        setMembers([]);
        setProfiles({});
        setError("You do not have active access to this organisation.");
        return;
      }

      setMyMemberId(membershipData?.id || "");
      setMyDepartmentId(membershipData?.department_id || "");
      setMyRole(membershipData?.role || (platformAdmin ? "super_admin" : ""));

      const [
        { data: taskData, error: taskError },
        { data: departmentData, error: departmentError },
        { data: memberData, error: memberError },
      ] = await Promise.all([
        supabase
          .from("tasks")
          .select("*")
          .eq("organisation_id", activeOrganisation)
          .order("created_at", { ascending: false }),

        supabase
          .from("departments")
          .select("id, name, head_member_id")
          .eq("organisation_id", activeOrganisation)
          .order("name"),

        supabase
          .from("organisation_members")
          .select("id, user_id, department_id, role, status")
          .eq("organisation_id", activeOrganisation)
          .eq("status", "active"),
      ]);

      if (taskError) throw taskError;
      if (departmentError) throw departmentError;
      if (memberError) throw memberError;

      const loadedMembers = (memberData || []) as Member[];
      const userIds = [...new Set(loadedMembers.map((m) => m.user_id))];

      let profileMap: Record<string, Profile> = {};

      if (userIds.length > 0) {
        const { data: profileData, error: profileError } =
          await supabase
            .from("profiles")
            .select("id, full_name, job_title, avatar_url")
            .in("id", userIds);

        if (profileError) {
          console.error("Employee profile loading error:", profileError);
        } else {
          for (const profile of (profileData || []) as Profile[]) {
            profileMap[profile.id] = profile;
          }
        }
      }

      setTasks((taskData || []) as Task[]);
      setDepartments((departmentData || []) as Department[]);
      setMembers(loadedMembers);
      setProfiles(profileMap);
      setDepartmentId(membershipData?.department_id || "");
    } catch (err) {
      console.error("Tasks loading error:", err);

      setError(
        err instanceof Error ? err.message : "Unable to load tasks."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    loadData();

    const handleOrganisationChanged = () => {
      setTasks([]);
      setDepartments([]);
      setMembers([]);
      setProfiles({});
      setMyMemberId("");
      setMyDepartmentId("");
      setMyRole("");
      setShowCreate(false);
      setSelectedTask(null);
      loadData();
    };

    window.addEventListener(
      "talvorah:organisation-changed",
      handleOrganisationChanged
    );

    return () => {
      window.removeEventListener(
        "talvorah:organisation-changed",
        handleOrganisationChanged
      );
    };
  }, [loadData]);

  async function writeTaskAudit({
    action,
    title: auditTitle,
    description: auditDescription,
    task,
    beforeData,
    afterData,
  }: {
    action: string;
    title: string;
    description: string;
    task: Task;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
  }) {
    if (!myMemberId) return false;

    const { error: auditError } = await supabase.rpc("write_audit_log", {
      p_organisation_id: organisationId,
      p_category: "task",
      p_action: action,
      p_title: auditTitle,
      p_description: auditDescription,
      p_entity_type: "task",
      p_entity_id: task.id,
      p_actor_member_id: myMemberId,
      p_acting_as: myRole.replaceAll("_", " "),
      p_before_data: beforeData || null,
      p_after_data: afterData || null,
      p_metadata: {
        source: "tasks",
        department_id: task.department_id,
        assigned_to_member_id: task.assigned_to_member_id,
        visibility: task.visibility,
      },
    });

    if (auditError) {
      console.error("Task audit logging failed:", auditError);
      return false;
    }

    return true;
  }

  async function createTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!title.trim() || !departmentId || !assignedTo) {
      setError("Complete the task title, department and assignee.");
      return;
    }

    if (!isPlatformSuperAdmin && !myMemberId) {
      setError("An active organisation membership is required to create tasks.");
      return;
    }

    if (!canCreateInDepartment(departmentId)) {
      setError(
        "Only a Platform Super Admin, Organisation Admin or the relevant Department Head can assign tasks to this department."
      );
      return;
    }

    const selectedMember = members.find(
      (member) => member.id === assignedTo
    );

    if (
      !selectedMember ||
      selectedMember.department_id !== departmentId
    ) {
      setError("The selected employee must belong to the task department.");
      return;
    }

    setSaving(true);

    try {
      const { data, error: insertError } = await supabase
        .from("tasks")
        .insert({
          organisation_id: organisationId,
          department_id: departmentId,
          title: title.trim(),
          description: description.trim() || null,
          assigned_to_member_id: assignedTo,
          created_by_member_id: myMemberId || null,
          priority,
          status: "todo",
          due_date: dueDate || null,
          visibility,
        })
        .select("*")
        .single();

      if (insertError) throw insertError;

      const createdTask = data as Task;
      setTasks((current) => [createdTask, ...current]);

      const auditSaved = await writeTaskAudit({
        action: "task_created",
        title: "Task created",
        description: `The task "${createdTask.title}" was assigned to ${memberName(assignedTo)}.`,
        task: createdTask,
        afterData: {
          title: createdTask.title,
          description: createdTask.description,
          department_id: createdTask.department_id,
          assigned_to_member_id: createdTask.assigned_to_member_id,
          priority: createdTask.priority,
          status: createdTask.status,
          due_date: createdTask.due_date,
          visibility: createdTask.visibility,
        },
      });

      setShowCreate(false);
      setTitle("");
      setDescription("");
      setAssignedTo("");
      setPriority("medium");
      setDueDate("");
      setVisibility("public");

      setNotice(
        auditSaved
          ? "Task created successfully."
          : "Task created, but its audit record could not be saved."
      );
    } catch (err) {
      console.error("Task creation error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to create task. Check your permissions."
      );
    } finally {
      setSaving(false);
    }
  }

  function canUpdateTask(task: Task) {
    return (
      isPlatformSuperAdmin ||
      (!!myMemberId && task.assigned_to_member_id === myMemberId)
    );
  }

  async function updateStatus(task: Task, newStatus: string) {
    if (task.status === newStatus || saving) return;

    if (!canUpdateTask(task)) {
      setError("Only the assigned employee can update this task.");
      return;
    }

    if (
      !isPlatformSuperAdmin &&
      !["todo", "in_progress", "review"].includes(newStatus)
    ) {
      setError(
        "Task completion and cancellation require authorised supervisory action."
      );
      return;
    }

    setError("");
    setNotice("");
    setSaving(true);

    const previousStatus = task.status;

    try {
      const { data, error: updateError } = await supabase
        .from("tasks")
        .update({ status: newStatus })
        .eq("id", task.id)
        .eq("organisation_id", organisationId)
        .select("*")
        .maybeSingle();

      if (updateError) throw updateError;

      if (!data) {
        throw new Error(
          "The task was not updated. You may no longer have permission to change it."
        );
      }

      const updatedTask = data as Task;

      const auditSaved = await writeTaskAudit({
        action: "task_status_changed",
        title: "Task status changed",
        description: `The status of "${task.title}" changed from ${previousStatus} to ${newStatus}.`,
        task: updatedTask,
        beforeData: { status: previousStatus },
        afterData: { status: newStatus },
      });

      setTasks((current) =>
        current.map((item) =>
          item.id === task.id ? updatedTask : item
        )
      );

      setSelectedTask(updatedTask);

      setNotice(
        auditSaved
          ? "Task status updated."
          : "Task status updated, but its audit record could not be saved."
      );
    } catch (err) {
      console.error("Task status update error:", err);

      setError(
        err instanceof Error ? err.message : "Unable to update task."
      );
    } finally {
      setSaving(false);
    }
  }

  function statusLabel(status: string) {
    return STATUSES.find((item) => item.value === status)?.label || status;
  }

  function priorityLabel(value: string) {
    return PRIORITIES.find((item) => item.value === value)?.label || value;
  }

  function statusStyle(status: string) {
    const styles: Record<string, string> = {
      completed: "bg-green-500/10 text-green-600",
      in_progress: "bg-blue-500/10 text-blue-600",
      review: "bg-purple-500/10 text-purple-600",
      cancelled: "bg-slate-500/10 text-slate-500",
      todo: "bg-amber-500/10 text-amber-600",
    };

    return styles[status] || styles.todo;
  }

  function priorityStyle(value: string) {
    const styles: Record<string, string> = {
      urgent: "text-red-600",
      high: "text-orange-600",
      medium: "text-amber-600",
      low: "text-slate-500",
    };

    return styles[value] || styles.low;
  }

  const today = new Date().toISOString().slice(0, 10);

  const overdue = tasks.filter(
    (task) =>
      task.due_date &&
      task.due_date < today &&
      !["completed", "cancelled"].includes(task.status)
  ).length;

  const dueToday = tasks.filter(
    (task) =>
      task.due_date === today &&
      !["completed", "cancelled"].includes(task.status)
  ).length;

  const totalTasks = tasks.length;
  const pending = tasks.filter((task) => task.status === "todo").length;
  const inProgress = tasks.filter(
    (task) => task.status === "in_progress"
  ).length;
  const completed = tasks.filter(
    (task) => task.status === "completed"
  ).length;

  const filteredTasks = tasks.filter((task) => {
    const query = search.toLowerCase();

    const matchesSearch =
      task.title.toLowerCase().includes(query) ||
      (task.description || "").toLowerCase().includes(query) ||
      departmentName(task.department_id).toLowerCase().includes(query) ||
      memberName(task.assigned_to_member_id).toLowerCase().includes(query);

    const matchesStatus =
      filter === "all" || task.status === filter;

    const matchesPriority =
      priorityFilter === "all" || task.priority === priorityFilter;

    const matchesDepartment =
      departmentFilter === "all" ||
      task.department_id === departmentFilter;

    return (
      matchesSearch &&
      matchesStatus &&
      matchesPriority &&
      matchesDepartment
    );
  });

  function formatDate(date: string | null) {
    if (!date) return "Not set";

    return new Date(`${date}T00:00:00`).toLocaleDateString();
  }

  function openCreate() {
    setError("");
    setNotice("");
    setDepartmentId(myDepartmentId || "");
    setAssignedTo("");
    setShowCreate(true);
  }

  function StatCard({
    label,
    value,
    description,
    icon,
    danger,
  }: {
    label: string;
    value: number;
    description: string;
    icon: string;
    danger?: boolean;
  }) {
    return (
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-sm text-[var(--ws-muted)]">{label}</span>
          <span className="text-xl text-[var(--ws-muted)]">{icon}</span>
        </div>
        <p
          className={`mt-4 text-3xl font-bold ${
            danger ? "text-red-600" : "text-[var(--ws-text)]"
          }`}
        >
          {loading ? "—" : value}
        </p>
        <p className="mt-2 text-xs text-[var(--ws-muted)]">
          {description}
        </p>
      </div>
    );
  }

  function TaskCard({ task }: { task: Task }) {
    return (
      <button
        type="button"
        onClick={() => setSelectedTask(task)}
        className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 text-left transition hover:border-[var(--ws-accent)] hover:shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="font-semibold text-[var(--ws-text)]">
            {task.title}
          </p>
          <span
            className={`shrink-0 text-xs font-semibold ${priorityStyle(task.priority)}`}
          >
            {priorityLabel(task.priority)}
          </span>
        </div>

        <p className="mt-2 text-xs text-[var(--ws-muted)]">
          {departmentName(task.department_id)}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="max-w-[65%] truncate text-xs text-[var(--ws-muted)]">
            {memberName(task.assigned_to_member_id)}
          </span>
          <span className="text-xs text-[var(--ws-muted)]">
            {formatDate(task.due_date)}
          </span>
        </div>

        <div className="mt-3">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle(task.status)}`}>
            {statusLabel(task.status)}
          </span>
        </div>
      </button>
    );
  }

  return (
    <div className="space-y-7 text-[var(--ws-text)]">

      {/* PAGE HEADER */}

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-[var(--ws-muted)]">
            Management / Tasks
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            Task Management
          </h1>
          <p className="mt-2 text-sm text-[var(--ws-muted)]">
            Assign work, monitor responsibilities and track organisational progress.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="rounded-xl border border-[var(--ws-border)] px-4 py-3 text-sm font-semibold hover:bg-black/5 disabled:opacity-50"
          >
            ↻ Refresh
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={openCreate}
              className="rounded-xl bg-[var(--ws-accent)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
            >
              + Create Task
            </button>
          )}
        </div>
      </div>

      {/* ROLE INFORMATION */}

      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-[var(--ws-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ws-accent)]">
          {isPlatformSuperAdmin
            ? "Platform Super Admin"
            : myRole
              ? myRole.replaceAll("_", " ")
              : "No active membership"}
        </span>

        {isPlatformSuperAdmin && (
          <span className="text-xs text-[var(--ws-muted)]">
            Platform administrator
          </span>
        )}
      </div>

      {/* ERROR AND SUCCESS MESSAGES */}

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold">Attention required</p>
              <p className="mt-1">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setError("")}
              className="font-bold"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm text-green-700">
          {notice}
        </div>
      )}

      {/* STATISTICS */}

      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Task Overview</h2>
          <span className="text-xs text-[var(--ws-muted)]">
            Based on accessible tasks
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Total Tasks"
            value={totalTasks}
            description="All accessible assignments"
            icon="▤"
          />
          <StatCard
            label="To Do"
            value={pending}
            description="Awaiting commencement"
            icon="○"
          />
          <StatCard
            label="In Progress"
            value={inProgress}
            description="Currently being executed"
            icon="◷"
          />
          <StatCard
            label="Completed"
            value={completed}
            description="Approved or completed tasks"
            icon="✓"
          />
          <StatCard
            label="Overdue"
            value={overdue}
            description="Past their due date"
            icon="!"
            danger
          />
          <StatCard
            label="Due Today"
            value={dueToday}
            description="Require attention today"
            icon="◷"
          />
        </div>
      </div>

      {/* TASK WORKSPACE */}

      <section className="overflow-hidden rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] shadow-sm">

        <div className="border-b border-[var(--ws-border)] p-5 md:p-6">
          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div>
              <h2 className="text-xl font-bold">Tasks Workspace</h2>
              <p className="mt-1 text-sm text-[var(--ws-muted)]">
                Search, filter and monitor organisational assignments.
              </p>
            </div>

            <div className="flex rounded-xl border border-[var(--ws-border)] p-1">
              <button
                type="button"
                onClick={() => setView("list")}
                className={`rounded-lg px-4 py-2 text-sm font-medium ${
                  view === "list"
                    ? "bg-[var(--ws-accent)] text-white"
                    : "text-[var(--ws-muted)]"
                }`}
              >
                ☰ List
              </button>

              <button
                type="button"
                onClick={() => setView("board")}
                className={`rounded-lg px-4 py-2 text-sm font-medium ${
                  view === "board"
                    ? "bg-[var(--ws-accent)] text-white"
                    : "text-[var(--ws-muted)]"
                }`}
              >
                ▦ Board
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tasks or employees..."
              className={inputClass}
            />

            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className={inputClass}
            >
              <option value="all">All statuses</option>
              {STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(event) => setPriorityFilter(event.target.value)}
              className={inputClass}
            >
              <option value="all">All priorities</option>
              {PRIORITIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>

            <select
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
              className={inputClass}
            >
              <option value="all">All departments</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* TASK CONTENT */}

        <div className="p-5 md:p-6">

          {loading ? (
            <div className="py-20 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-[var(--ws-border)] border-t-[var(--ws-accent)]" />
              <p className="mt-4 text-sm text-[var(--ws-muted)]">
                Loading tasks...
              </p>
            </div>
          ) : error && tasks.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-4xl">🔒</p>
              <h3 className="mt-4 font-semibold">
                Organisation access required
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--ws-muted)]">
                Check the selected organisation and database permissions, then try again.
              </p>
              <button
                type="button"
                onClick={loadData}
                className="mt-5 rounded-xl bg-[var(--ws-accent)] px-5 py-3 text-sm font-semibold text-white"
              >
                Try Again
              </button>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="py-16 text-center">
              <div className="text-4xl">📋</div>
              <h3 className="mt-4 font-semibold">No tasks found</h3>
              <p className="mt-2 text-sm text-[var(--ws-muted)]">
                No tasks match your current filters.
              </p>

              {canCreate && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-5 rounded-xl bg-[var(--ws-accent)] px-5 py-3 text-sm font-semibold text-white"
                >
                  Create your first task
                </button>
              )}
            </div>
          ) : view === "list" ? (

            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--ws-border)] text-xs uppercase tracking-wide text-[var(--ws-muted)]">
                    <th className="pb-4 pr-4">Task</th>
                    <th className="pb-4 pr-4">Department</th>
                    <th className="pb-4 pr-4">Assigned To</th>
                    <th className="pb-4 pr-4">Priority</th>
                    <th className="pb-4 pr-4">Deadline</th>
                    <th className="pb-4 pr-4">Status</th>
                    <th className="pb-4">Visibility</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredTasks.map((task) => (
                    <tr
                      key={task.id}
                      className="cursor-pointer border-b border-[var(--ws-border)] last:border-0 hover:bg-black/[0.025]"
                      onClick={() => setSelectedTask(task)}
                    >
                      <td className="py-5 pr-4">
                        <p className="font-semibold">{task.title}</p>
                        <p className="mt-1 max-w-xs truncate text-xs text-[var(--ws-muted)]">
                          {task.description || "No description provided"}
                        </p>
                      </td>

                      <td className="py-5 pr-4 text-[var(--ws-muted)]">
                        {departmentName(task.department_id)}
                      </td>

                      <td className="py-5 pr-4">
                        <p className="font-medium">
                          {memberName(task.assigned_to_member_id)}
                        </p>
                        <p className="mt-1 text-xs capitalize text-[var(--ws-muted)]">
                          {memberDesignation(task.assigned_to_member_id)}
                        </p>
                      </td>

                      <td className={`py-5 pr-4 font-semibold ${priorityStyle(task.priority)}`}>
                        {priorityLabel(task.priority)}
                      </td>

                      <td className="py-5 pr-4 text-[var(--ws-muted)]">
                        {formatDate(task.due_date)}
                      </td>

                      <td className="py-5 pr-4">
                        <span className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(task.status)}`}>
                          {statusLabel(task.status)}
                        </span>
                      </td>

                      <td className="py-5 text-xs capitalize text-[var(--ws-muted)]">
                        {task.visibility || "public"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

          ) : (

            <div className="grid gap-5 lg:grid-cols-3">
              {[
                { status: "todo", title: "To Do" },
                { status: "in_progress", title: "In Progress" },
                { status: "review", title: "In Review" },
                { status: "completed", title: "Completed" },
                { status: "cancelled", title: "Cancelled" },
              ].map((column) => {
                const columnTasks = filteredTasks.filter(
                  (task) => task.status === column.status
                );

                return (
                  <div
                    key={column.status}
                    className="min-w-0 rounded-xl bg-[var(--ws-bg,#f5f7fa)] p-3"
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-sm font-bold">
                        {column.title}
                      </h3>
                      <span className="rounded-full bg-[var(--ws-surface)] px-2.5 py-1 text-xs">
                        {columnTasks.length}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {columnTasks.map((task) => (
                        <TaskCard key={task.id} task={task} />
                      ))}

                      {columnTasks.length === 0 && (
                        <p className="py-5 text-center text-xs text-[var(--ws-muted)]">
                          No tasks
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* CREATE TASK MODAL */}

      {showCreate && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/60 p-4">
          <div className="my-8 w-full max-w-2xl rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 shadow-2xl md:p-8">

            <div className="mb-6 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">Create New Task</h2>
                <p className="mt-1 text-sm text-[var(--ws-muted)]">
                  Assign a responsibility to an employee.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-2xl text-[var(--ws-muted)]"
              >
                ×
              </button>
            </div>

            <form onSubmit={createTask} className="space-y-5">

              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Task Title
                </label>
                <input
                  required
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Enter task title"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Description and Instructions
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Describe the expected work..."
                  className={inputClass}
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">

                <div>
                  <label className="mb-2 block text-sm font-semibold">
                    Department
                  </label>
                  <select
                    required
                    value={departmentId}
                    onChange={(event) => {
                      setDepartmentId(event.target.value);
                      setAssignedTo("");
                    }}
                    className={inputClass}
                  >
                    <option value="">Select department</option>
                    {departments
                      .filter((department) =>
                        isPlatformSuperAdmin || isOrganisationAdmin
                          ? true
                          : department.id === myDepartmentId &&
                            isDepartmentHead(department.id)
                      )
                      .map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">
                    Assign To
                  </label>
                  <select
                    required
                    value={assignedTo}
                    onChange={(event) => setAssignedTo(event.target.value)}
                    className={inputClass}
                  >
                    <option value="">Select employee</option>
                    {members
                      .filter(
                        (member) => member.department_id === departmentId
                      )
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {memberName(member.id)}
                          {memberDesignation(member.id)
                            ? ` — ${memberDesignation(member.id)}`
                            : ""}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(event) =>
                      setPriority(event.target.value as TaskPriority)
                    }
                    className={inputClass}
                  >
                    {PRIORITIES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="mb-3 block text-sm font-semibold">
                  Task Visibility
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={`cursor-pointer rounded-xl border p-4 ${
                    visibility === "public"
                      ? "border-[var(--ws-accent)] bg-[var(--ws-accent-soft)]"
                      : "border-[var(--ws-border)]"
                  }`}>
                    <input
                      type="radio"
                      name="visibility"
                      value="public"
                      checked={visibility === "public"}
                      onChange={() => setVisibility("public")}
                      className="mr-2 accent-green-600"
                    />
                    <span className="font-semibold">Public</span>
                    <p className="mt-2 text-xs text-[var(--ws-muted)]">
                      Visible to permitted members of the task department.
                    </p>
                  </label>

                  <label className={`cursor-pointer rounded-xl border p-4 ${
                    visibility === "private"
                      ? "border-[var(--ws-accent)] bg-[var(--ws-accent-soft)]"
                      : "border-[var(--ws-border)]"
                  }`}>
                    <input
                      type="radio"
                      name="visibility"
                      value="private"
                      checked={visibility === "private"}
                      onChange={() => setVisibility("private")}
                      className="mr-2 accent-green-600"
                    />
                    <span className="font-semibold">Private</span>
                    <p className="mt-2 text-xs text-[var(--ws-muted)]">
                      Visible only to the assigned employee and authorised supervisors.
                    </p>
                  </label>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 pt-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-[var(--ws-border)] px-5 py-3 text-sm font-semibold"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[var(--ws-accent)] px-6 py-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Creating..." : "Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TASK DETAILS */}

      {selectedTask && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/60 p-4">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 shadow-2xl md:p-8">

            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-muted)]">
                  Task Details
                </p>
                <h2 className="mt-2 text-xl font-bold">
                  {selectedTask.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="text-2xl text-[var(--ws-muted)]"
              >
                ×
              </button>
            </div>

            <div className="mt-6 space-y-5">

              <div>
                <p className="text-xs text-[var(--ws-muted)]">Description</p>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {selectedTask.description || "No description provided."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-[var(--ws-muted)]">Department</p>
                  <p className="mt-1 text-sm font-semibold">
                    {departmentName(selectedTask.department_id)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--ws-muted)]">Assigned To</p>
                  <p className="mt-1 text-sm font-semibold">
                    {memberName(selectedTask.assigned_to_member_id)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--ws-muted)]">Priority</p>
                  <p className={`mt-1 text-sm font-semibold ${priorityStyle(selectedTask.priority)}`}>
                    {priorityLabel(selectedTask.priority)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--ws-muted)]">Deadline</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatDate(selectedTask.due_date)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--ws-muted)]">Visibility</p>
                  <p className="mt-1 text-sm font-semibold capitalize">
                    {selectedTask.visibility}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--ws-muted)]">Status</p>
                  <span className={`mt-1 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusStyle(selectedTask.status)}`}>
                    {statusLabel(selectedTask.status)}
                  </span>
                </div>
              </div>

              {canUpdateTask(selectedTask) &&
                !["completed", "cancelled"].includes(selectedTask.status) && (
                <div className="border-t border-[var(--ws-border)] pt-5">
                  <label className="mb-2 block text-sm font-semibold">
                    Update Your Task Status
                  </label>

                  <select
                    value={selectedTask.status}
                    disabled={saving}
                    onChange={(event) =>
                      updateStatus(selectedTask, event.target.value)
                    }
                    className={inputClass}
                  >
                    {STATUSES
                      .filter((item) =>
                        isPlatformSuperAdmin ||
                        ["todo", "in_progress", "review"].includes(item.value)
                      )
                      .map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.value === "review" ? "Submit for Review" : item.label}
                        </option>
                      ))}
                  </select>

                  <p className="mt-2 text-xs text-[var(--ws-muted)]">
                    {isPlatformSuperAdmin
                      ? "Platform Super Admin can administer every task status."
                      : "Submit completed work for supervisory review. Official approval will be implemented in the next stage."}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="w-full rounded-xl border border-[var(--ws-border)] px-5 py-3 text-sm font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}