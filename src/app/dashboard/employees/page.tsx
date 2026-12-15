
"use client";

import OrganisationSwitcher from "@/components/OrganisationSwitcher";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";

type Employee = {
  id: string;
  user_id: string;
  role: string;
  status: string;
  joined_at: string | null;
  department_id: string | null;
};

type EmployeeProfile = {
  id: string;
  full_name: string | null;
  job_title: string | null;
  avatar_url: string | null;
  official_email: string | null;
};

type Department = {
  id: string;
  name: string;
  organisation_id: string;
};

export default function EmployeesPage() {
  const supabase = useMemo(() => createClient(), []);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [profiles, setProfiles] = useState<Record<string, EmployeeProfile>>({});
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentSelections, setDepartmentSelections] = useState<
    Record<string, string>
  >({});
  const [organisationId, setOrganisationId] = useState("");
  const [actorMemberId, setActorMemberId] = useState<string | null>(null);
  const [actorRole, setActorRole] = useState("");
  const [isPlatformSuperAdmin, setIsPlatformSuperAdmin] = useState(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("employee");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [savingMembershipId, setSavingMembershipId] = useState<string | null>(
    null
  );
  const [showInvite, setShowInvite] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const canManageDepartments =
    isPlatformSuperAdmin || actorRole === "organisation_admin";

  const getSelectedOrganisation = () => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem("talvorah_organisation_id") || "";
  };

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        setEmployees([]);
        setProfiles({});
        setDepartments([]);
        setError("Please log in to view your organisation's employees.");
        return;
      }

      const { data: superAdminResult, error: superAdminError } =
        await supabase.rpc("is_platform_super_admin");

      if (superAdminError) throw superAdminError;

      const platformAdmin = superAdminResult === true;
      setIsPlatformSuperAdmin(platformAdmin);

      const selectedOrg = getSelectedOrganisation();

      if (!selectedOrg) {
        setEmployees([]);
        setProfiles({});
        setDepartments([]);
        setOrganisationId("");
        setActorMemberId(null);
        setActorRole("");
        setError(
          "Please select an organisation using the organisation switcher."
        );
        return;
      }

      setOrganisationId(selectedOrg);

      const { data: membership, error: membershipError } = await supabase
        .from("organisation_members")
        .select("id, organisation_id, role, status")
        .eq("user_id", user.id)
        .eq("organisation_id", selectedOrg)
        .eq("status", "active")
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!platformAdmin && !membership) {
        setEmployees([]);
        setProfiles({});
        setDepartments([]);
        setActorMemberId(null);
        setActorRole("");
        setError("You do not have an active membership in this organisation.");
        return;
      }

      setActorMemberId(membership?.id || null);
      setActorRole(membership?.role || "");

      const [employeesResult, departmentsResult] = await Promise.all([
        supabase
          .from("organisation_members")
          .select("id, user_id, role, status, joined_at, department_id")
          .eq("organisation_id", selectedOrg)
          .order("joined_at", { ascending: false, nullsFirst: false }),

        supabase
          .from("departments")
          .select("id, name, organisation_id")
          .eq("organisation_id", selectedOrg)
          .order("name", { ascending: true }),
      ]);

      if (employeesResult.error) throw employeesResult.error;
      if (departmentsResult.error) throw departmentsResult.error;

      const loadedEmployees = (employeesResult.data || []) as Employee[];
      const loadedDepartments = (departmentsResult.data || []) as Department[];

      setEmployees(loadedEmployees);
      setDepartments(loadedDepartments);

      const selections: Record<string, string> = {};
      for (const employee of loadedEmployees) {
        selections[employee.user_id] = employee.department_id || "";
      }
      setDepartmentSelections(selections);

      const userIds = [
        ...new Set(loadedEmployees.map((employee) => employee.user_id)),
      ];

      if (userIds.length === 0) {
        setProfiles({});
        return;
      }

      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, job_title, avatar_url, official_email")
        .in("id", userIds);

      if (profileError) {
        console.error("Employee profile loading error:", profileError);
        setProfiles({});
      } else {
        const profileMap: Record<string, EmployeeProfile> = {};

        for (const profile of (profileData || []) as EmployeeProfile[]) {
          profileMap[profile.id] = profile;
        }

        setProfiles(profileMap);
      }
    } catch (err) {
      console.error("Employees loading error:", err);
      setEmployees([]);
      setProfiles({});
      setDepartments([]);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load employees. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadEmployees();

    const handleOrganisationChange = () => {
      setMessage("");
      setError("");
      void loadEmployees();
    };

    window.addEventListener(
      "talvorah:organisation-changed",
      handleOrganisationChange
    );

    return () => {
      window.removeEventListener(
        "talvorah:organisation-changed",
        handleOrganisationChange
      );
    };
  }, [loadEmployees]);

  function employeeName(employee: Employee) {
    const profile = profiles[employee.user_id];

    return (
      profile?.full_name?.trim() ||
      profile?.official_email ||
      `Employee ${employee.user_id.slice(0, 8)}`
    );
  }

  function employeeEmail(employee: Employee) {
    return profiles[employee.user_id]?.official_email || "";
  }

  function employeeDesignation(employee: Employee) {
    return profiles[employee.user_id]?.job_title || "";
  }

  function departmentName(departmentId: string | null) {
    if (!departmentId) return "Unassigned";
    return departments.find((department) => department.id === departmentId)
      ?.name || "Department unavailable";
  }

  function formatJoinedDate(value: string | null) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Not available";

    return date.toLocaleDateString();
  }

  async function saveDepartment(employee: Employee) {
    if (!organisationId || !canManageDepartments) return;

    const selectedDepartmentId =
      departmentSelections[employee.user_id] || null;

    if (selectedDepartmentId === employee.department_id) return;

    setSavingMembershipId(employee.user_id);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        "/api/organisation/memberships/department",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            membershipId: employee.id,
            organisationId,
            departmentId: selectedDepartmentId,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to update department.");
      }

      setMessage(
        result.message || "Employee department updated successfully."
      );

      await loadEmployees();
    } catch (err) {
      console.error("Department assignment error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update the employee's department."
      );
    } finally {
      setSavingMembershipId(null);
    }
  }

  async function inviteEmployee(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!organisationId) {
      setError("Please select an organisation before inviting an employee.");
      return;
    }

    const cleanFirstName = firstName.trim();
    const cleanLastName = lastName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanFirstName || !cleanLastName) {
      setError("Please enter both the employee's first name and last name.");
      return;
    }

    if (!cleanEmail) {
      setError("Please enter the employee's email address.");
      return;
    }

    setSending(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          firstName: cleanFirstName,
          lastName: cleanLastName,
          email: cleanEmail,
          organisationId,
          role,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Invitation failed.");
      }

      const invitedName = `${cleanFirstName} ${cleanLastName}`;

      setMessage(result.message || "Invitation sent successfully.");
      setFirstName("");
      setLastName("");
      setEmail("");
      setRole("employee");
      setShowInvite(false);

      const { error: auditError } = await supabase.rpc("write_audit_log", {
        p_organisation_id: organisationId,
        p_category: "employee",
        p_action: "employee_invited",
        p_title: "Employee invitation sent",
        p_description: `An invitation was sent to ${invitedName} (${cleanEmail}).`,
        p_entity_type: "organisation_member",
        p_entity_id: null,
        p_actor_member_id: actorMemberId,
        p_acting_as: isPlatformSuperAdmin
          ? "Platform Super Admin"
          : "Organisation member",
        p_before_data: null,
        p_after_data: {
          first_name: cleanFirstName,
          last_name: cleanLastName,
          full_name: invitedName,
          email: cleanEmail,
          role,
          invitation_status: "sent",
        },
        p_metadata: {
          source: "employees",
          organisation_id: organisationId,
        },
      });

      if (auditError) {
        console.error("Audit logging failed:", auditError);
        setMessage(
          "Invitation sent successfully, but its audit record could not be saved."
        );
      }

      await loadEmployees();
    } catch (err) {
      console.error("Employee invitation error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while sending the invitation."
      );
    } finally {
      setSending(false);
    }
  }

  const filteredEmployees = employees.filter((employee) => {
    const searchableText = [
      employeeName(employee),
      employeeEmail(employee),
      employeeDesignation(employee),
      departmentName(employee.department_id),
      employee.user_id,
      employee.role,
      employee.status,
    ]
      .join(" ")
      .toLowerCase();

    return searchableText.includes(search.toLowerCase().trim());
  });

  const activeCount = employees.filter(
    (employee) => employee.status === "active"
  ).length;

  const invitedCount = employees.filter(
    (employee) => employee.status === "invited"
  ).length;

  return (
    <div className="min-h-screen bg-[#09090f] text-white">
      <aside className="fixed left-0 top-0 hidden h-screen w-64 border-r border-white/10 bg-[#0d0d15] p-6 lg:block">
        <Link href="/dashboard" className="mb-12 block">
          <h1 className="text-2xl font-bold tracking-tight">
            Talvorah<span className="text-purple-500">.</span>
          </h1>
          <p className="mt-1 text-xs text-gray-500">
            Organisation Workspace
          </p>
        </Link>

        <div className="mb-6 mt-4">
          <OrganisationSwitcher />
        </div>

        <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-gray-500">
          Workspace
        </p>

        <nav className="space-y-2">
          {[
            ["Overview", "/dashboard"],
            ["Organisation", "/dashboard/organisation"],
            ["Departments", "/dashboard/departments"],
            ["Employees", "/dashboard/employees"],
            ["Projects", "/dashboard/projects"],
            ["Tasks", "/dashboard/tasks"],
            ["Messages", "/dashboard/messages"],
            ["Meetings", "/dashboard/meetings"],
            ["Documents", "/dashboard/documents"],
            ["Settings", "/dashboard/settings"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className={`block rounded-xl px-4 py-3 text-sm transition ${
                href === "/dashboard/employees"
                  ? "bg-purple-600/20 text-purple-300"
                  : "text-gray-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <main className="lg:ml-64">
        <header className="flex flex-col justify-between gap-4 border-b border-white/10 px-6 py-6 sm:flex-row sm:items-center lg:px-10">
          <div>
            <p className="text-sm text-gray-500">Workspace / Employees</p>
            <h2 className="mt-2 text-2xl font-bold">Employees</h2>
            <p className="mt-1 text-sm text-gray-400">
              Manage your organisation&apos;s workforce and invitations.
            </p>
          </div>

          <button
            onClick={() => {
              setError("");
              setMessage("");
              setShowInvite(true);
            }}
            disabled={!organisationId}
            className="rounded-xl bg-purple-600 px-5 py-3 text-sm font-semibold transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Invite Employee
          </button>
        </header>

        <section className="p-6 lg:p-10">
          {message && (
            <div className="mb-6 rounded-xl border border-green-500/20 bg-green-500/10 p-4 text-sm text-green-300">
              {message}
            </div>
          )}

          {error && (
            <div className="mb-6 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
              {error}
            </div>
          )}

          <div className="mb-8 grid gap-4 sm:grid-cols-3">
            <StatCard label="Total Members" value={employees.length} />
            <StatCard label="Active Members" value={activeCount} />
            <StatCard label="Pending Invitations" value={invitedCount} />
          </div>

          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-semibold">Employee Directory</h3>
              <p className="mt-1 text-sm text-gray-500">
                View employees, their roles and department assignments.
              </p>
            </div>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, role or department..."
              className="w-full rounded-xl border border-white/10 bg-[#12121c] px-4 py-3 text-sm outline-none focus:border-purple-500 sm:max-w-xs"
            />
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#11111a]">
            <div className="hidden grid-cols-12 gap-3 border-b border-white/10 px-5 py-4 text-xs font-semibold uppercase tracking-wider text-gray-500 lg:grid">
              <div className="col-span-4">Employee</div>
              <div className="col-span-2">Role</div>
              <div className="col-span-2">Department</div>
              <div className="col-span-2">Status</div>
              <div className="col-span-2">Joined</div>
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Loading organisation members...
              </div>
            ) : filteredEmployees.length === 0 ? (
              <div className="p-12 text-center">
                <div className="mb-3 text-3xl">👥</div>
                <h4 className="font-semibold">No members found</h4>
                <p className="mt-2 text-sm text-gray-500">
                  Invite employees to start building your organisation&apos;s
                  workforce.
                </p>
              </div>
            ) : (
              filteredEmployees.map((employee) => {
                const profile = profiles[employee.user_id];
                const selection =
                  departmentSelections[employee.user_id] ?? "";
                const changed =
                  selection !== (employee.department_id || "");
                const saving =
                  savingMembershipId === employee.user_id;

                return (
                  <div
                    key={employee.user_id}
                    className="grid grid-cols-1 gap-4 border-b border-white/5 px-5 py-5 last:border-0 lg:grid-cols-12 lg:items-center lg:gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-3 lg:col-span-4">
                      {profile?.avatar_url ? (
                        <img
                          src={profile.avatar_url}
                          alt={employeeName(employee)}
                          className="h-10 w-10 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-600/20 text-sm font-bold text-purple-300">
                          {employeeName(employee)
                            .trim()
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {employeeName(employee)}
                        </p>

                        {employeeEmail(employee) && (
                          <p className="mt-1 truncate text-xs text-gray-500">
                            {employeeEmail(employee)}
                          </p>
                        )}

                        {employeeDesignation(employee) && (
                          <p className="mt-1 truncate text-xs text-gray-400">
                            {employeeDesignation(employee)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-sm capitalize text-gray-300 lg:col-span-2">
                      <span className="text-xs text-gray-500 lg:hidden">
                        Role:{" "}
                      </span>
                      {employee.role.replaceAll("_", " ")}
                    </div>

                    <div className="lg:col-span-2">
                      {canManageDepartments ? (
                        <div className="space-y-2">
                          <select
                            value={selection}
                            onChange={(e) =>
                              setDepartmentSelections((current) => ({
                                ...current,
                                [employee.user_id]: e.target.value,
                              }))
                            }
                            disabled={saving}
                            className="w-full rounded-lg border border-white/10 bg-[#0c0c14] px-3 py-2 text-sm outline-none focus:border-purple-500 disabled:opacity-50"
                          >
                            <option value="">Unassigned</option>
                            {departments.map((department) => (
                              <option
                                key={department.id}
                                value={department.id}
                              >
                                {department.name}
                              </option>
                            ))}
                          </select>

                          {changed && (
                            <button
                              onClick={() => void saveDepartment(employee)}
                              disabled={saving}
                              className="rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold hover:bg-purple-500 disabled:opacity-50"
                            >
                              {saving ? "Saving..." : "Save Department"}
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-gray-300">
                          {departmentName(employee.department_id)}
                        </p>
                      )}
                    </div>

                    <div className="lg:col-span-2">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                          employee.status === "active"
                            ? "bg-green-500/10 text-green-400"
                            : employee.status === "invited"
                              ? "bg-yellow-500/10 text-yellow-400"
                              : "bg-gray-500/10 text-gray-400"
                        }`}
                      >
                        {employee.status}
                      </span>
                    </div>

                    <div className="text-xs text-gray-500 lg:col-span-2">
                      <span className="lg:hidden">Joined: </span>
                      {formatJoinedDate(employee.joined_at)}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {canManageDepartments && (
            <p className="mt-4 text-xs text-gray-500">
              You can assign an unassigned employee, transfer an employee to
              another department, or select Unassigned to remove an assignment.
            </p>
          )}
        </section>
      </main>

      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#151521] p-7 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold">Invite an Employee</h3>
                <p className="mt-1 text-sm text-gray-400">
                  Send an invitation to join your organisation.
                </p>
              </div>

              <button
                onClick={() => setShowInvite(false)}
                className="text-xl text-gray-400 hover:text-white"
                aria-label="Close invitation form"
              >
                ×
              </button>
            </div>

            <form onSubmit={inviteEmployee} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm text-gray-300">
                    First Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={1}
                    maxLength={50}
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full rounded-xl border border-white/10 bg-[#0c0c14] px-4 py-3 text-sm outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-gray-300">
                    Last Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={1}
                    maxLength={50}
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full rounded-xl border border-white/10 bg-[#0c0c14] px-4 py-3 text-sm outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm text-gray-300">
                  Employee Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c14] px-4 py-3 text-sm outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-gray-300">
                  Organisation Access Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c14] px-4 py-3 text-sm outline-none focus:border-purple-500"
                >
                  <option value="employee">Employee</option>
                </select>
                <p className="mt-2 text-xs text-gray-500">
                  Official designations and Head of Department appointments
                  remain managed separately by the Platform Super Admin.
                </p>
              </div>

              <div className="rounded-xl border border-purple-500/20 bg-purple-500/10 p-4 text-xs leading-6 text-purple-200">
                The employee will receive an invitation email. Their
                organisation access will be activated after they accept and
                complete the account setup.
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInvite(false)}
                  className="flex-1 rounded-xl border border-white/10 px-4 py-3 text-sm text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={sending || !organisationId}
                  className="flex-1 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? "Sending..." : "Send Invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#11111a] p-6">
      <p className="text-sm text-gray-400">{label}</p>
      <p className="mt-3 text-3xl font-bold">{value}</p>
    </div>
  );
}
