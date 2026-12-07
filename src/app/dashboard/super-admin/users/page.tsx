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

  // Platform role changes remain local until Save is clicked.
  const [pendingPlatformRole, setPendingPlatformRole] =
    useState<PlatformRole>(currentPlatformRole);

  useEffect(() => {
    setPendingPlatformRole(currentPlatformRole);
  }, [currentPlatformRole]);

  const [organisationId, setOrganisationId] = useState(
    user.memberships[0]?.organisation_id ?? ""
  );

  const selectedMembership = user.memberships.find(
    (membership) =>
      membership.organisation_id === organisationId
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
  const [showAddOrganisation, setShowAddOrganisation] =
    useState(false);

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
    (organisation) =>
      !user.memberships.some(
        (membership) =>
          membership.organisation_id === organisation.id
      )
  );

  const selectedDepartments = departments.filter(
    (department) => department.organisation_id === organisationId
  );
  const newOrganisationDepartments = departments.filter(
    (department) => department.organisation_id === newOrganisationId
  );

  const isAssigned = Boolean(selectedMembership);
  const isBusy = busy !== "";

  const platformRoleChanged =
    pendingPlatformRole !== currentPlatformRole;

  const membershipChanged =
    Boolean(selectedMembership) &&
    (
      role !== selectedMembership?.role ||
      designation !== (selectedMembership?.designation ?? "") ||
      status !== selectedMembership?.status ||
      departmentId !== (selectedMembership?.department_id ?? "")
    );

  const invalidHeadAppointment =
    role === "department_head" && designation === "MD/CEO";

  const invalidNewHeadAppointment =
    newRole === "department_head" &&
    newDesignation === "MD/CEO";

  function cancelPlatformRoleChange() {
    setPendingPlatformRole(currentPlatformRole);
  }

  async function savePlatformRole() {
    if (!platformRoleChanged) return;

    const isRemoval =
      pendingPlatformRole === "regular_account";

    const description = isRemoval
      ? `Remove the elevated platform role from ${
          user.full_name || user.email
        }? The account will become a Regular Account. Existing organisation memberships will remain unchanged.`
      : `Change ${
          user.full_name || user.email
        } from ${readable(currentPlatformRole)} to ${readable(
          pendingPlatformRole
        )}?`;

    if (!window.confirm(description)) return;

    await onSetPlatformRole(user, pendingPlatformRole);
  }

  return (
    <tr className="border-b border-[var(--ws-border)] align-middle last:border-0">
      <td className="min-w-[200px] px-3 py-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-sm font-bold text-emerald-600">
            {(user.full_name || user.email || "U")
              .charAt(0)
              .toUpperCase()}
          </div>

          <div className="min-w-0">
            <p className="font-semibold text-[var(--ws-text)]">
              {user.full_name || "Name not provided"}
            </p>

            <p className="mt-1 break-all text-xs text-[var(--ws-muted)]">
              {user.email || "No email address"}
            </p>

            {user.job_title && (
              <p className="mt-1 text-xs text-[var(--ws-muted)]">
                {user.job_title}
              </p>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
              <span
                className={`rounded-full px-2 py-1 text-[10px] ${
                  user.email_confirmed
                    ? "bg-emerald-500/10 text-emerald-600"
                    : "bg-amber-500/10 text-amber-600"
                }`}
              >
                {user.email_confirmed
                  ? "Verified"
                  : "Unverified"}
              </span>
            </div>
          </div>
        </div>
      </td>

      {/* PLATFORM ROLE */}
      <td className="min-w-[190px] px-3 py-3">
        <label className="mb-1 block text-[10px] font-medium text-[var(--ws-muted)]">
          Platform account type
        </label>

        <select
          value={pendingPlatformRole}
          onChange={(event) =>
            setPendingPlatformRole(
              event.target.value as PlatformRole
            )
          }
          disabled={isBusy}
          className={inputClass}
        >
          {PLATFORM_ROLES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>

        <p className="mt-1.5 text-[10px] text-[var(--ws-muted)]">
          {currentPlatformRole === "super_admin"
            ? "Full platform control"
            : currentPlatformRole === "admin"
              ? "Platform administration"
              : currentPlatformRole === "editor"
                ? "Approved content management"
                : "Organisation-based access"}
        </p>

        {platformRoleChanged && (
          <div className="mt-3 space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2">
            <p className="text-[10px] font-semibold text-amber-600">
              Unsaved role change
            </p>

            <button
              type="button"
              onClick={() => void savePlatformRole()}
              disabled={isBusy}
              className={`${buttonClass} w-full`}
            >
              {busy === `platform-role-${user.id}`
                ? "Saving..."
                : "Save role"}
            </button>

            <button
              type="button"
              onClick={cancelPlatformRoleChange}
              disabled={isBusy}
              className={`${secondaryButtonClass} w-full`}
            >
              Cancel
            </button>
          </div>
        )}
      </td>

      {/* ORGANISATION */}
      <td className="min-w-[155px] px-3 py-3">
        <label className="mb-1 block text-[10px] font-medium text-[var(--ws-muted)]">
          Organisation
        </label>

        <select
          value={organisationId}
          onChange={(event) =>
            setOrganisationId(event.target.value)
          }
          className={inputClass}
        >
          <option value="">No organisation</option>

          {user.memberships.map((membership) => (
            <option
              key={membership.organisation_id}
              value={membership.organisation_id}
            >
              {membership.organisation_name}
            </option>
          ))}
        </select>
      </td>

      {/* ORGANISATION ROLE */}
      <td className="min-w-[155px] px-3 py-3">
        <label className="mb-1 block text-[10px] font-medium text-[var(--ws-muted)]">
          Organisation role
        </label>

        <select
          value={role}
          onChange={(event) => setRole(event.target.value)}
          disabled={!isAssigned || isBusy}
          className={inputClass}
        >
          {ORGANISATION_ROLES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </td>

      {/* DESIGNATION */}
      <td className="min-w-[150px] px-3 py-3">
        <label className="mb-1 block text-[10px] font-medium text-[var(--ws-muted)]">
          Designation
        </label>

        <select
          value={designation}
          onChange={(event) =>
            setDesignation(event.target.value)
          }
          disabled={!isAssigned || isBusy}
          className={inputClass}
        >
          <option value="">Not set</option>
                    {DESIGNATIONS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </td>

      {/* DEPARTMENT */}
      <td className="min-w-[170px] px-3 py-3">
        <label className="mb-1 block text-[10px] font-medium text-[var(--ws-muted)]">
          Department
        </label>
        <select
          value={departmentId}
          onChange={(event) => setDepartmentId(event.target.value)}
          disabled={!isAssigned || isBusy || selectedDepartments.length === 0}
          className={inputClass}
        >
          <option value="">No department</option>
          {selectedDepartments.map((department) => (
            <option key={department.id} value={department.id}>
              {departmentLabel(department)}
            </option>
          ))}
        </select>
        {isAssigned && selectedDepartments.length === 0 && (
          <p className="mt-1 text-[10px] text-[var(--ws-muted)]">
            No departments created for this organisation.
          </p>
        )}
      </td>

      {/* MEMBERSHIP STATUS */}
      <td className="min-w-[125px] px-3 py-3">
        <label className="mb-1 block text-[10px] font-medium text-[var(--ws-muted)]">
          Membership status
        </label>

        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          disabled={!isAssigned || isBusy}
          className={inputClass}
        >
          {STATUSES.map((item) => (
            <option key={item} value={item}>
              {readable(item)}
            </option>
          ))}
        </select>
      </td>

      {/* ACTIONS */}
      <td className="min-w-[170px] px-3 py-3">
        {isAssigned ? (
          <div className="space-y-2">
            {invalidHeadAppointment && (
              <p className="text-[11px] text-red-500">
                MD/CEO cannot be appointed Head of Department.
              </p>
            )}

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
                : "Save membership"}
            </button>
          </div>
        ) : (
          <p className="text-xs text-[var(--ws-muted)]">
            No organisation membership assigned.
          </p>
        )}

        {availableOrganisations.length > 0 && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() =>
                setShowAddOrganisation((current) => !current)
              }
              className="text-xs font-semibold text-emerald-500 hover:text-emerald-400"
            >
              {showAddOrganisation
                ? "− Close"
                : "+ Add organisation"}
            </button>

            {showAddOrganisation && (
              <div className="mt-2 space-y-2 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-bg)] p-2">
                <select
                  value={newOrganisationId}
                  onChange={(event) => {
                    setNewOrganisationId(event.target.value);
                    setNewDepartmentId("");
                  }}
                  className={inputClass}
                >
                  <option value="">Select organisation</option>

                  {availableOrganisations.map((organisation) => (
                    <option
                      key={organisation.id}
                      value={organisation.id}
                    >
                      {organisation.name}
                    </option>
                  ))}
                </select>

                <select
                  value={newRole}
                  onChange={(event) =>
                    setNewRole(event.target.value)
                  }
                  className={inputClass}
                >
                  {ORGANISATION_ROLES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>

                <select
                  value={newDesignation}
                  onChange={(event) =>
                    setNewDesignation(event.target.value)
                  }
                  className={inputClass}
                >
                  <option value="">Designation not set</option>

                  {DESIGNATIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>

                <select
                  value={newDepartmentId}
                  onChange={(event) =>
                    setNewDepartmentId(event.target.value)
                  }
                  disabled={!newOrganisationId || newOrganisationDepartments.length === 0}
                  className={inputClass}
                >
                  <option value="">No department</option>
                  {newOrganisationDepartments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {departmentLabel(department)}
                    </option>
                  ))}
                </select>

                <select
                  value={newStatus}
                  onChange={(event) =>
                    setNewStatus(event.target.value)
                  }
                  className={inputClass}
                >
                  {STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {readable(item)}
                    </option>
                  ))}
                </select>

                {invalidNewHeadAppointment && (
                  <p className="text-[11px] text-red-500">
                    MD/CEO cannot be appointed Head of Department.
                  </p>
                )}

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
                    : "Assign"}
                </button>
              </div>
            )}
          </div>
        )}
      </td>
    </tr>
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
  }  async function assignMembership(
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
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[1320px] table-fixed border-collapse text-left">
              <thead className="bg-[var(--ws-bg)]">
                <tr className="border-b border-[var(--ws-border)]">
                  {[
                    "Account",
                    "Platform account type",
                    "Organisation",
                    "Organisation role",
                    "Designation",
                    "Department",
                    "Status",
                    "Actions",
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="px-3 py-3 text-[10px] font-bold uppercase tracking-wider text-[var(--ws-muted)]"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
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
              </tbody>
            </table>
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