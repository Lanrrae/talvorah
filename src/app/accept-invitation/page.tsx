"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

export default function AcceptInvitationPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingInvitation, setCheckingInvitation] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadInvitationDetails() {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (cancelled) return;

      if (userError || !user) {
        setError(
          "Your invitation session has expired. Please open your invitation email again."
        );
        setCheckingInvitation(false);
        return;
      }

      const metadata = user.user_metadata || {};

      const savedFirstName =
        typeof metadata.first_name === "string"
          ? metadata.first_name.trim()
          : "";

      const savedLastName =
        typeof metadata.last_name === "string"
          ? metadata.last_name.trim()
          : "";

      const savedFullName =
        typeof metadata.full_name === "string"
          ? metadata.full_name.trim()
          : typeof metadata.name === "string"
            ? metadata.name.trim()
            : "";

      const nameParts = savedFullName.split(/\s+/).filter(Boolean);

      setFirstName(savedFirstName || nameParts[0] || "");
      setLastName(
        savedLastName || (nameParts.length > 1 ? nameParts.slice(1).join(" ") : "")
      );

      setCheckingInvitation(false);
    }

    void loadInvitationDetails();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const cleanFirstName = firstName.trim();
    const cleanLastName = lastName.trim();

    if (!cleanFirstName || !cleanLastName) {
      setError("Please enter both your first name and last name.");
      return;
    }

    if (cleanFirstName.length > 50 || cleanLastName.length > 50) {
      setError("Your first name and last name must not exceed 50 characters.");
      return;
    }

    if (password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error(
          "Your invitation session has expired. Please open your invitation email again."
        );
      }

      const fullName = `${cleanFirstName} ${cleanLastName}`;

      const { error: updateError } = await supabase.auth.updateUser({
        password,
        data: {
          first_name: cleanFirstName,
          last_name: cleanLastName,
          full_name: fullName,
          name: fullName,
        },
      });

      if (updateError) {
        throw new Error(updateError.message);
      }

      const response = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to activate your account."
        );
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      console.error("Invitation acceptance error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete your account setup. Please try again."
      );
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-black px-6 py-10">
      <div className="w-full max-w-md">
        <div className="mb-10">
          <h1 className="mb-3 text-4xl font-bold text-white">
            Welcome to Talvorah
          </h1>

          <p className="text-gray-400">
            Confirm your name and set your password to complete your account
            setup.
          </p>
        </div>

        {checkingInvitation ? (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-6 text-center text-sm text-gray-400">
            Checking your invitation...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-white">
                  First name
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
                  className="w-full rounded-xl border border-gray-700 bg-gray-900 p-4 text-white outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-white">
                  Last name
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
                  className="w-full rounded-xl border border-gray-700 bg-gray-900 p-4 text-white outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-white">
                Create password
              </label>

              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-xl border border-gray-700 bg-gray-900 p-4 text-white outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-white">
                Confirm password
              </label>

              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Enter your password again"
                className="w-full rounded-xl border border-gray-700 bg-gray-900 p-4 text-white outline-none focus:border-purple-500"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-white p-4 font-bold text-black transition hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? "Setting up your account..."
                : "Complete account setup"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}