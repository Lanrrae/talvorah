"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

type PlatformRole =
  | "super_admin"
  | "admin"
  | "editor"
  | "regular_account";

type Membership = {
  id?: string;
  organisation_id: string;
  organisation_name: string;
  role: string;
  status: string;
  designation: string | null;
  department_id?: string | null;
};

type Organisation = {
  id: string;
  name: string;
};

type Department = {
  id: string;
  organisation_id: string;
  name: string;
  created_at?: string | null;
};

type User = {
  id: string;
  email: string;
  full_name: string;
  job_title: string;
  created_at: string;
  email_confirmed: boolean;
  platform_role: string | null;
  memberships: Membership[];
};

const PLATFORM_ROLES: {
  value: PlatformRole;
  label: string;
}[] = [
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Admin" },
  { value: "editor", label: "Editor" },
  { value: "regular_account", label: "Regular Account" },
];

const ORGANISATION_ROLES = [
  { value: "organisation_admin", label: "Organisation Admin" },
  { value: "department_head", label: "Department Head" },
  { value: "manager", label: "Manager" },
  { value: "employee", label: "Employee" },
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

const STATUSES = ["active", "invited", "suspended"];

const inputClass =
  "w-full min-w-0 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-bg)] px-2.5 py-2 text-xs text-[var(--ws-text)] outline-none focus:border-emerald-500";

const buttonClass =
  "rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40";

const secondaryButtonClass =
  "rounded-lg border border-[var(--ws-border)] px-3 py-2.5 text-xs font-semibold text-[var(--ws-text)] hover:bg-black/5 disabled:opacity-40";

function readable(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function departmentLabel(department: Department) {
  if (!department.created_at) return department.name;

  const createdAt = new Date(department.created_at);
  if (Number.isNaN(createdAt.getTime())) return department.name;

  return `${department.name} — created ${createdAt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`;
}

function getPlatformRole(user: User): PlatformRole {
  if (
    user.platform_role === "super_admin" ||
    user.platform_role === "admin" ||
    user.platform_role === "editor"
  ) {
    return user.platform_role;
  }

  return "regular_account";
}

async function postAction(payload: Record<string, unknown>) {
  const response = await fetch("/api/super-admin/users", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();

  if (!response.ok || result.success === false) {
    throw new Error(result.error || "The operation failed.");
  }

  return result;
}

function UserRow({
  user,
  organisations,
  departments,
  busy,
  onSaveMembership,
  onAssignMembership,
  onSetPlatformRole,
}: {
  user: User;
  organisations: Organisation[];
  departments: Department[];
  busy: string;
  onSaveMembership: (
    userId: string,
    organisationId: string,
    role: string,
    designation: string,
    status: string,
    departmentId: string
  ) => Promise<void>;
  onAssignMembership: (
    userId: string,
    organisationId: string,
    role: string,
    designation: string,
    status: string,
    departmentId: string
  ) => Promise<void>;
  onSetPlatformRole: (
    user: User,
    role: PlatformRole
  ) => Promise<void>;
}) {
  const currentPlatformRole = getPlatformRole(user);

  const [pendingPlatformRole, setPendingPlatformRole] =
    useState<PlatformRole>(currentPlatformRole);

  const [organisationId, setOrganisationId] = useState(
    user.memberships[0]?.organisation_id ?? ""
  );

  const selectedMembership = user.memberships.find(
    (item) => item.organisation_id === organisationId
  );

  const [role, setRole] = useState(
    selectedMembership?.role ?? "employee"
  );

  const [designation, setDesignation] = useState(
    selectedMembership?.designation ?? ""
  );

  const [status, setStatus] = useState(
    selectedMembership?.status ?? "active"
  );

  const [departmentId, setDepartmentId] = useState(
    selectedMembership?.department_id ?? ""
  );

  const [newOrganisationId, setNewOrganisationId] = useState("");
  const [newRole, setNewRole] = useState("employee");
  const [newDesignation, setNewDesignation] = useState("");
  const [newStatus, setNewStatus] = useState("active");
  const [newDepartmentId, setNewDepartmentId] = useState("");
  const [showAddOrganisation, setShowAddOrganisation] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setPendingPlatformRole(currentPlatformRole);
  }, [currentPlatformRole]);

  useEffect(() => {
    setRole(selectedMembership?.role ?? "employee");
    setDesignation(selectedMembership?.designation ?? "");
    setStatus(selectedMembership?.status ?? "active");
    setDepartmentId(selectedMembership?.department_id ?? "");
  }, [
    selectedMembership?.role,
    selectedMembership?.designation,
    selectedMembership?.status,
    selectedMembership?.department_id,
    organisationId,
  ]);

  const availableOrganisations = organisations.filter(
    (org) =>
      !user.memberships.some(
        (membership) => membership.organisation_id === org.id
      )
  );

  const selectedDepartments = departments.filter(
    (item) => item.organisation_id === organisationId
  );

  const newOrganisationDepartments = departments.filter(
    (item) => item.organisation_id === newOrganisationId
  );

  const isAssigned = Boolean(selectedMembership);
  const isBusy = busy !== "";
  const platformRoleChanged =
    pendingPlatformRole !== currentPlatformRole;

  const membershipChanged =
    Boolean(selectedMembership) &&
    (role !== selectedMembership?.role ||
      designation !== (selectedMembership?.designation ?? "") ||
      status !== selectedMembership?.status ||
      departmentId !== (selectedMembership?.department_id ?? ""));

  const invalidHeadAppointment =
    role === "department_head" && designation === "MD/CEO";

  const invalidNewHeadAppointment =
    newRole === "department_head" && newDesignation === "MD/CEO";

  async function savePlatformRole() {
    if (!platformRoleChanged) return;

    const isRemoval = pendingPlatformRole === "regular_account";

    const description = isRemoval
      ? `Remove the elevated platform role from ${user.full_name || user.email}? The account will become a Regular Account. Existing organisation memberships will remain unchanged.`
      : `Change ${user.full_name || user.email} from ${readable(currentPlatformRole)} to ${readable(pendingPlatformRole)}?`;

    if (!window.confirm(description)) return;

    await onSetPlatformRole(user, pendingPlatformRole);
  }

  const displayName = user.full_name?.trim() || "Name not provided";

  const initials = (
    user.full_name?.trim() ||
    user.email ||
    "U"
  )
    .charAt(0)
    .toUpperCase();

  return (
    <article className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-base font-bold text-emerald-600">
            {initials}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-semibold text-[var(--ws-text)]">
                {displayName}
              </h3>

              <span
                className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                  user.email_confirmed
                    ? "bg-emerald-500/10 text-emerald-600"
                    : "bg-amber-500/10 text-amber-600"
                }`}
              >
                {user.email_confirmed ? "Verified" : "Unverified"}
              </span>
            </div>

            <p className="mt-1 break-all text-xs text-[var(--ws-muted)]">
              {user.email || "No email address"}
            </p>

            {user.job_title && (
              <p className="mt-1 text-xs text-[var(--ws-muted)]">
                {user.job_title}
              </p>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-slate-500/10 px-2.5 py-1 text-[10px] font-medium text-[var(--ws-muted)]">
                Platform: {readable(currentPlatformRole)}
              </span>

              {user.memberships.map((membership) => (
                <span
                  key={membership.id || membership.organisation_id}
                  className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-600"
                >
                  {membership.organisation_name}
                </span>
              ))}

              {user.memberships.length === 0 && (
                <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] text-amber-600">
                  No organisation assigned
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className={`${secondaryButtonClass} shrink-0`}
        >
          {expanded ? "Close account settings" : "Manage account"}
          <span className="ml-1">{expanded ? "−" : "+"}</span>
        </button>
      </div>

      {expanded && (
        <div className="mt-5 border-t border-[var(--ws-border)] pt-5">
          <div className="grid gap-5 xl:grid-cols-2">
            <section className="rounded-xl border border-[var(--ws-border)] p-4">
              <div className="mb-3">
                <h4 className="text-sm font-semibold text-[var(--ws-text)]">
                  Platform access
                </h4>

                <p className="mt-1 text-xs text-[var(--ws-muted)]">
                  Controls access to Talvorah itself, independently of
                  organisation permissions.
                </p>
              </div>

              <label className="mb-1.5 block text-xs font-medium text-[var(--ws-muted)]">
                Platform account type
              </label>

              <select
                value={pendingPlatformRole}
                onChange={(e) =>
                  setPendingPlatformRole(
                    e.target.value as PlatformRole
                  )
                }
                disabled={
                  isBusy || currentPlatformRole === "super_admin"
                }
                className={inputClass}
              >
                {PLATFORM_ROLES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>

              {currentPlatformRole === "super_admin" && (
                <p className="mt-2 text-xs text-amber-600">
                  Super Admin access is protected and cannot be downgraded
                  here.
                </p>
              )}

              {platformRoleChanged && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void savePlatformRole()}
                    disabled={isBusy}
                    className={buttonClass}
                  >
                    {busy === `platform-role-${user.id}`
                      ? "Saving..."
                      : "Save platform role"}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPendingPlatformRole(currentPlatformRole)
                    }
                    disabled={isBusy}
                    className={secondaryButtonClass}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[var(--ws-border)] p-4">
              <div className="mb-3">
                <h4 className="text-sm font-semibold text-[var(--ws-text)]">
                  Organisation membership
                </h4>

                <p className="mt-1 text-xs text-[var(--ws-muted)]">
                  Choose an organisation to review or update this user’s role,
                  designation and department.
                </p>
              </div>

              <label className="mb-1.5 block text-xs font-medium text-[var(--ws-muted)]">
                Organisation
              </label>

              <select
                value={organisationId}
                onChange={(e) => setOrganisationId(e.target.value)}
                className={inputClass}
              >
                <option value="">Select an assigned organisation</option>

                {user.memberships.map((item) => (
                  <option
                    key={item.organisation_id}
                    value={item.organisation_id}
                  >
                    {item.organisation_name}
                  </option>
                ))}
              </select>

              {isAssigned ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Organisation role
                    </span>

                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      disabled={isBusy}
                      className={inputClass}
                    >
                      {ORGANISATION_ROLES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Designation
                    </span>

                    <select
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      disabled={isBusy}
                      className={inputClass}
                    >
                      <option value="">Not set</option>

                      {DESIGNATIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Department
                    </span>

                    <select
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      disabled={
                        isBusy || selectedDepartments.length === 0
                      }
                      className={inputClass}
                    >
                      <option value="">No department</option>

                      {selectedDepartments.map((item) => (
                        <option key={item.id} value={item.id}>
                          {departmentLabel(item)}
                        </option>
                      ))}
                    </select>

                    {selectedDepartments.length === 0 && (
                      <span className="mt-1 block text-[10px] text-[var(--ws-muted)]">
                        No departments exist for this organisation.
                      </span>
                    )}
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Membership status
                    </span>

                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      disabled={isBusy}
                      className={inputClass}
                    >
                      {STATUSES.map((item) => (
                        <option key={item} value={item}>
                          {readable(item)}
                        </option>
                      ))}
                    </select>
                  </label>

                  {invalidHeadAppointment && (
                    <p className="sm:col-span-2 text-xs text-red-500">
                      An MD/CEO cannot be appointed Head of Department.
                    </p>
                  )}

                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        !membershipChanged ||
                        invalidHeadAppointment
                      }
                      onClick={() =>
                        void onSaveMembership(
                          user.id,
                          organisationId,
                          role,
                          designation,
                          status,
                          departmentId
                        )
                      }
                      className={buttonClass}
                    >
                      {busy === `update-${user.id}-${organisationId}`
                        ? "Saving..."
                        : "Save membership changes"}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-[var(--ws-muted)]">
                  This account has no membership in the selected organisation.
                </p>
              )}
            </section>
          </div>

          {availableOrganisations.length > 0 && (
            <section className="mt-4 rounded-xl border border-dashed border-[var(--ws-border)] p-4">
              <button
                type="button"
                onClick={() =>
                  setShowAddOrganisation((value) => !value)
                }
                className="text-sm font-semibold text-emerald-600"
              >
                {showAddOrganisation
                  ? "− Cancel organisation assignment"
                  : "+ Assign user to another organisation"}
              </button>

              {showAddOrganisation && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Organisation
                    </span>

                    <select
                      value={newOrganisationId}
                      onChange={(e) => {
                        setNewOrganisationId(e.target.value);
                        setNewDepartmentId("");
                      }}
                      className={inputClass}
                    >
                      <option value="">Select organisation</option>

                      {availableOrganisations.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Organisation role
                    </span>

                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value)}
                      className={inputClass}
                    >
                      {ORGANISATION_ROLES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Designation
                    </span>

                    <select
                      value={newDesignation}
                      onChange={(e) => setNewDesignation(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Not set</option>

                      {DESIGNATIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Department
                    </span>

                    <select
                      value={newDepartmentId}
                      onChange={(e) => setNewDepartmentId(e.target.value)}
                      disabled={
                        !newOrganisationId ||
                        newOrganisationDepartments.length === 0
                      }
                      className={inputClass}
                    >
                      <option value="">No department</option>

                      {newOrganisationDepartments.map((item) => (
                        <option key={item.id} value={item.id}>
                          {departmentLabel(item)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                      Membership status
                    </span>

                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className={inputClass}
                    >
                      {STATUSES.map((item) => (
                        <option key={item} value={item}>
                          {readable(item)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        !newOrganisationId ||
                        invalidNewHeadAppointment
                      }
                      onClick={() =>
                        void onAssignMembership(
                          user.id,
                          newOrganisationId,
                          newRole,
                          newDesignation,
                          newStatus,
                          newDepartmentId
                        )
                      }
                      className={`${buttonClass} w-full`}
                    >
                      {busy === `assign-${user.id}-${newOrganisationId}`
                        ? "Assigning..."
                        : "Assign organisation"}
                    </button>
                  </div>

                  {invalidNewHeadAppointment && (
                    <p className="sm:col-span-2 xl:col-span-3 text-xs text-red-500">
                      An MD/CEO cannot be appointed Head of Department.
                    </p>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </article>
  );
}

export default function SuperAdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showCreateOrganisation, setShowCreateOrganisation] =
    useState(false);

  const [organisationName, setOrganisationName] = useState("");
  const [initialAdminId, setInitialAdminId] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/super-admin/users", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.error || "Unable to load users."
        );
      }

      const normalizedUsers: User[] = (
        result.users ?? []
      ).map((user: any) => ({
        id: user.id ?? user.user_id,
        email: user.email ?? "",
        full_name: user.full_name ?? "",
        job_title: user.job_title ?? "",
        created_at: user.created_at ?? "",
        email_confirmed: Boolean(
          user.email_confirmed_at ?? user.email_confirmed
        ),
        platform_role: user.platform_role ?? null,
        memberships: (user.memberships ?? []).map(
          (membership: any) => ({
            id: membership.id,
            organisation_id: membership.organisation_id,
            organisation_name:
              membership.organisation?.name ??
              membership.organisation_name ??
              "Unnamed organisation",
            role: membership.role ?? "employee",
            status: membership.status ?? "active",
            designation: membership.designation ?? null,
            department_id: membership.department_id ?? null,
          })
        ),
      }));

      setUsers(normalizedUsers);
      setOrganisations(result.organisations ?? []);
      setDepartments(result.departments ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load platform users."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return users;

    return users.filter((user) => {
      const organisationNames = user.memberships
        .map((membership) => membership.organisation_name)
        .join(" ");

      return [
        user.full_name,
        user.email,
        user.job_title,
        user.id,
        organisationNames,
      ]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [users, search]);

  const superAdminCount = users.filter(
    (user) => user.platform_role === "super_admin"
  ).length;

  const adminCount = users.filter(
    (user) => user.platform_role === "admin"
  ).length;

  const editorCount = users.filter(
    (user) => user.platform_role === "editor"
  ).length;

  const regularCount = users.filter(
    (user) => !user.platform_role
  ).length;

  const membershipCount = users.reduce(
    (total, user) =>
      total + user.memberships.length,
    0
  );

  const activeMembershipCount = users.reduce(
    (total, user) =>
      total +
      user.memberships.filter(
        (membership) => membership.status === "active"
      ).length,
    0
  );

  async function runAction(
    key: string,
    payload: Record<string, unknown>,
    successMessage: string
  ) {
    setBusy(key);
    setError("");
    setNotice("");

    try {
      await postAction(payload);
      setNotice(successMessage);
      await loadUsers();
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Operation failed."
      );
      return false;
    } finally {
      setBusy("");
    }
  }

  async function setPlatformRole(
    user: User,
    requestedRole: PlatformRole
  ) {
    const currentRole = getPlatformRole(user);

    if (currentRole === requestedRole) return;

    const isRemoval =
      requestedRole === "regular_account";

    const payload = isRemoval
      ? {
          action: "remove_platform_role",
          userId: user.id,
        }
      : {
          action: "set_platform_role",
          userId: user.id,
          role: requestedRole,
        };

    await runAction(
      `platform-role-${user.id}`,
      payload,
      isRemoval
        ? "Platform role removed. Account is now a Regular Account."
        : `Platform role changed to ${readable(requestedRole)}.`
    );
  }

  async function createOrganisation(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!organisationName.trim()) {
      setError("Enter an organisation name.");
      return;
    }

    const succeeded = await runAction(
      "create-organisation",
      {
        action: "create_organisation",
        name: organisationName.trim(),
        adminUserId: initialAdminId || null,
      },
      "Organisation created successfully."
    );

    if (succeeded) {
      setOrganisationName("");
      setInitialAdminId("");
      setShowCreateOrganisation(false);
    }
  }

  async function assignMembership(
    userId: string,
    organisationId: string,
    role: string,
    designation: string,
    status: string,
    departmentId: string
  ) {
    const confirmed = window.confirm(
      "Assign this user to the selected organisation with these access settings?"
    );

    if (!confirmed) return;

    await runAction(
      `assign-${userId}-${organisationId}`,
      {
        action: "assign_membership",
        userId,
        organisationId,
        role,
        designation: designation || null,
        status,
        departmentId: departmentId || null,
      },
      "User assigned to the organisation successfully."
    );
  }

  async function updateMembership(
    userId: string,
    organisationId: string,
    role: string,
    designation: string,
    status: string,
    departmentId: string
  ) {
    const user = users.find(
      (item) => item.id === userId
    );

    const membership = user?.memberships.find(
      (item) =>
        item.organisation_id === organisationId
    );

    if (!membership?.id) {
      setError(
        "Membership ID is missing. Refresh and try again."
      );
      return;
    }

    await runAction(
      `update-${userId}-${organisationId}`,
      {
        action: "update_membership",
        membershipId: membership.id,
        role,
        designation: designation || null,
        status,
        departmentId: departmentId || null,
      },
      "Organisation membership updated successfully."
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[2px] text-emerald-500">
            Platform Control Centre
          </p>

          <h1 className="mt-2 text-3xl font-bold text-[var(--ws-text)]">
            User Management
          </h1>

          <p className="mt-2 text-sm text-[var(--ws-muted)]">
            Manage registered accounts, platform access and organisation
            memberships from one place.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setShowCreateOrganisation((current) => !current)
            }
            className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {showCreateOrganisation
              ? "Close organisation form"
              : "+ Create organisation"}
          </button>

          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loading || busy !== ""}
            className="rounded-xl border border-[var(--ws-border)] px-5 py-3 text-sm font-semibold text-[var(--ws-text)] hover:bg-black/5 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-600">
          {notice}
        </div>
      )}

      {showCreateOrganisation && (
        <section className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5">
          <h2 className="font-semibold text-[var(--ws-text)]">
            Create a new organisation
          </h2>

          <p className="mt-1 text-sm text-[var(--ws-muted)]">
            You can optionally select an existing account as its initial
            Organisation Admin.
          </p>

          <form
            onSubmit={createOrganisation}
            className="mt-4 grid gap-4 md:grid-cols-2"
          >
            <label>
              <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                Organisation name
              </span>

              <input
                value={organisationName}
                onChange={(event) =>
                  setOrganisationName(event.target.value)
                }
                required
                placeholder="Enter organisation name"
                className={inputClass}
              />
            </label>

            <label>
              <span className="mb-1.5 block text-xs text-[var(--ws-muted)]">
                Initial Organisation Admin (optional)
              </span>

              <select
                value={initialAdminId}
                onChange={(event) =>
                  setInitialAdminId(event.target.value)
                }
                className={inputClass}
              >
                <option value="">
                  Create without assigning an admin
                </option>

                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.full_name || user.email} — {user.email}
                  </option>
                ))}
              </select>
            </label>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={
                  busy !== "" || !organisationName.trim()
                }
                className={buttonClass}
              >
                {busy === "create-organisation"
                  ? "Creating..."
                  : "Create organisation"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* SUMMARY */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Registered users",
            value: users.length,
          },
          {
            label: "Organisations",
            value: organisations.length,
          },
          {
            label: "Platform Super Admins",
            value: superAdminCount,
          },
          {
            label: "Active memberships",
            value: activeMembershipCount,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4"
          >
            <p className="text-sm text-[var(--ws-muted)]">
              {item.label}
            </p>

            <p className="mt-2 text-3xl font-bold text-[var(--ws-text)]">
              {item.value}
            </p>

            {item.label === "Active memberships" && (
              <p className="mt-1 text-xs text-[var(--ws-muted)]">
                {membershipCount} total memberships
              </p>
            )}
          </div>
        ))}
      </section>

      {/* ACCOUNT TYPE COUNTS */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Super Admin", value: superAdminCount },
          { label: "Admin", value: adminCount },
          { label: "Editor", value: editorCount },
          { label: "Regular Account", value: regularCount },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] px-4 py-3"
          >
            <p className="text-xs text-[var(--ws-muted)]">
              {item.label}
            </p>

            <p className="mt-1 text-xl font-bold text-[var(--ws-text)]">
              {item.value}
            </p>
          </div>
        ))}
      </section>

      {/* USER TABLE */}
      <section className="overflow-hidden rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)]">
        <div className="flex flex-col justify-between gap-4 border-b border-[var(--ws-border)] p-4 md:flex-row md:items-center">
          <div>
            <h2 className="font-semibold text-[var(--ws-text)]">
              All registered accounts
            </h2>

            <p className="mt-1 text-xs text-[var(--ws-muted)]">
              Platform access and organisation roles are managed separately.
            </p>
          </div>

          <input
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            placeholder="Search name, email or organisation..."
            className={`${inputClass} md:max-w-sm`}
          />
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-[var(--ws-muted)]">
            Loading registered users...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-12 text-center text-sm text-[var(--ws-muted)]">
            {search
              ? "No matching accounts found."
              : "No registered accounts found."}
          </div>
        ) : (
          <div className="space-y-3 p-3 sm:p-4">
            {filteredUsers.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                organisations={organisations}
                departments={departments}
                busy={busy}
                onSaveMembership={updateMembership}
                onAssignMembership={assignMembership}
                onSetPlatformRole={setPlatformRole}
              />
            ))}
          </div>
        )}

        <div className="border-t border-[var(--ws-border)] px-5 py-3 text-xs text-[var(--ws-muted)]">
          Showing {filteredUsers.length} of {users.length} registered accounts
        </div>
      </section>

      {/* ROLE DEFINITIONS */}
      <section className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5">
        <h2 className="font-semibold text-[var(--ws-text)]">
          Platform access definitions
        </h2>

        <div className="mt-3 grid gap-4 text-sm text-[var(--ws-muted)] md:grid-cols-2">
          <div>
            <p className="font-semibold text-[var(--ws-text)]">
              Super Admin
            </p>
            <p className="mt-1">
              Full platform control, including assigning platform roles,
              managing organisations, employee designations and Department
              Head appointments.
            </p>
          </div>

          <div>
            <p className="font-semibold text-[var(--ws-text)]">
              Admin
            </p>
            <p className="mt-1">
              Platform administration within assigned permissions. Cannot
              override or remove Super Admin access.
            </p>
          </div>

          <div>
            <p className="font-semibold text-[var(--ws-text)]">
              Editor
            </p>
            <p className="mt-1">
              Approved content work, including circulars, documents and
              announcements. Does not grant platform role-management
              permissions.
            </p>
          </div>

          <div>
            <p className="font-semibold text-[var(--ws-text)]">
              Regular Account
            </p>
            <p className="mt-1">
              No elevated platform role. Access is determined by
              organisation membership and assigned permissions.
            </p>
          </div>

          <div className="md:col-span-2">
            <p className="font-semibold text-[var(--ws-text)]">
              Organisation roles are separate
            </p>

            <p className="mt-1">
              Organisation Admin, Department Head, Manager and Employee
              are organisation-level roles. Designations are also separate:
              Officer 2, Officer 1, Assistant Manager, Manager, Senior
              Manager, Principal Manager, General Manager, Executive
              Director and MD/CEO. MD/CEO cannot be appointed Head of
              Department.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}