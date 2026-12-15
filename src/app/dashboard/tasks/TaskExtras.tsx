"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type TaskExtrasProps = {
  taskId: string;
  organisationId: string;
  memberId: string;
  departmentId: string | null;
  taskTitle: string;
  taskDescription: string | null;
  canManageCirculars: boolean;
};

type TaskAttachment = {
  id: string;
  task_id: string;
  organisation_id: string;
  file_name: string;
  file_path: string;
  file_type: string;
  file_size: number;
  uploaded_by_member_id: string | null;
  created_at: string;
};

const BUCKET = "task-attachments";
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

const inputClass =
  "w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] px-4 py-3 text-sm text-[var(--ws-text)] outline-none focus:border-[var(--ws-accent)]";

function generateMemoReference() {
  const year = new Date().getFullYear();
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();

  return `MEMO/${year}/${random}`;
}

function generateCircularReference() {
  return `CIR/${new Date().getFullYear()}/${Math.floor(
    100000 + Math.random() * 900000
  )}`;
}

function safeFileName(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(-120);
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function TaskExtras({
  taskId,
  organisationId,
  memberId,
  departmentId,
  taskTitle,
  taskDescription,
  canManageCirculars,
}: TaskExtrasProps) {
  const supabase = useMemo(() => createClient(), []);

  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [loadingAttachments, setLoadingAttachments] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [openingId, setOpeningId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showMemoComposer, setShowMemoComposer] = useState(false);
  const [memoSubject, setMemoSubject] = useState("");
  const [memoBody, setMemoBody] = useState("");
  const [savingMemo, setSavingMemo] = useState(false);

  const [showCircularComposer, setShowCircularComposer] = useState(false);
  const [circularTitle, setCircularTitle] = useState("");
  const [circularBody, setCircularBody] = useState("");
  const [circularDate, setCircularDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [savingCircular, setSavingCircular] = useState(false);

  const loadAttachments = useCallback(async () => {
    setLoadingAttachments(true);
    setError("");

    try {
      const { data, error: queryError } = await supabase
        .from("task_attachments")
        .select(
          "id, task_id, organisation_id, file_name, file_path, file_type, file_size, uploaded_by_member_id, created_at"
        )
        .eq("task_id", taskId)
        .eq("organisation_id", organisationId)
        .order("created_at", { ascending: false });

      if (queryError) throw queryError;

      setAttachments((data || []) as TaskAttachment[]);
    } catch (err) {
      console.error("Task attachments loading failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load task attachments."
      );
    } finally {
      setLoadingAttachments(false);
    }
  }, [supabase, taskId, organisationId]);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  async function uploadFiles(files: FileList | null) {
    if (!files?.length) return;

    if (!memberId) {
      setError("Your organisation membership could not be verified.");
      return;
    }

    const selectedFiles = Array.from(files);

    const invalidFile = selectedFiles.find(
      (file) =>
        !ALLOWED_TYPES.includes(file.type) ||
        file.size > MAX_FILE_SIZE ||
        file.size === 0
    );

    if (invalidFile) {
      setError(
        `${invalidFile.name} is not supported. Upload PDF, JPG, PNG, WEBP or GIF files up to 10 MB each.`
      );
      return;
    }

    setUploading(true);
    setError("");
    setSuccess("");

    const uploadedPaths: string[] = [];

    try {
      for (const file of selectedFiles) {
        const filePath = `${taskId}/${crypto.randomUUID()}-${safeFileName(
          file.name
        )}`;

        const { error: storageError } = await supabase.storage
          .from(BUCKET)
          .upload(filePath, file, {
            cacheControl: "3600",
            contentType: file.type,
            upsert: false,
          });

        if (storageError) throw storageError;

        uploadedPaths.push(filePath);

        const { error: rowError } = await supabase
          .from("task_attachments")
          .insert({
            task_id: taskId,
            organisation_id: organisationId,
            file_name: file.name,
            file_path: filePath,
            file_type: file.type,
            file_size: file.size,
            uploaded_by_member_id: memberId,
          });

        if (rowError) {
          await supabase.storage.from(BUCKET).remove([filePath]);
          uploadedPaths.pop();
          throw rowError;
        }
      }

      setSuccess(
        `${uploadedPaths.length} attachment(s) uploaded successfully.`
      );

      await loadAttachments();
    } catch (err) {
      console.error("Task attachment upload failed:", err);

      if (uploadedPaths.length) {
        const { error: cleanupError } = await supabase.storage
          .from(BUCKET)
          .remove(uploadedPaths);

        if (cleanupError) {
          console.error("Attachment cleanup failed:", cleanupError);
        }
      }

      setError(
        err instanceof Error
          ? err.message
          : "Unable to upload task attachments."
      );
    } finally {
      setUploading(false);
    }
  }

  async function openAttachment(attachment: TaskAttachment) {
    setOpeningId(attachment.id);
    setError("");

    try {
      const { data, error: signedUrlError } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(attachment.file_path, 60);

      if (signedUrlError) throw signedUrlError;

      if (!data?.signedUrl) {
        throw new Error("A secure download link could not be created.");
      }

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      console.error("Opening task attachment failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open this attachment."
      );
    } finally {
      setOpeningId("");
    }
  }

  async function deleteAttachment(attachment: TaskAttachment) {
    if (
      !window.confirm(
        `Delete "${attachment.file_name}" from this task?`
      )
    ) {
      return;
    }

    setDeletingId(attachment.id);
    setError("");
    setSuccess("");

    try {
      const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .remove([attachment.file_path]);

      if (storageError) throw storageError;

      const { error: rowError } = await supabase
        .from("task_attachments")
        .delete()
        .eq("id", attachment.id)
        .eq("task_id", taskId)
        .eq("organisation_id", organisationId);

      if (rowError) throw rowError;

      setAttachments((current) =>
        current.filter((item) => item.id !== attachment.id)
      );

      setSuccess("Attachment deleted.");
    } catch (err) {
      console.error("Task attachment deletion failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete this attachment. Your permissions may not allow deletion."
      );
    } finally {
      setDeletingId("");
    }
  }

  async function createMemoDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!organisationId || !memberId) {
      setError("Your organisation membership could not be verified.");
      return;
    }

    if (!memoSubject.trim() || !memoBody.trim()) {
      setError("Enter the memo subject and content.");
      return;
    }

    setSavingMemo(true);

    try {
      const { data: memo, error: memoError } = await supabase
        .from("memos")
        .insert({
          organisation_id: organisationId,
          reference_number: generateMemoReference(),
          subject: memoSubject.trim(),
          body: memoBody.trim(),
          created_by_member_id: memberId,
          originating_department_id: departmentId || null,
          source_task_id: taskId,
          status: "draft",
        })
        .select("id, reference_number")
        .single();

      if (memoError) throw memoError;

      setSuccess(
        `Memo draft ${memo.reference_number} created and linked to this task.`
      );

      setShowMemoComposer(false);
      setMemoSubject("");
      setMemoBody("");
    } catch (err) {
      console.error("Task memo draft creation failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create the memo draft."
      );
    } finally {
      setSavingMemo(false);
    }
  }

  async function createCircularDraft(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!canManageCirculars) {
      setError("You are not authorised to create or manage circulars.");
      return;
    }

    if (!organisationId || !memberId) {
      setError("Your organisation membership could not be verified.");
      return;
    }

    if (
      !circularTitle.trim() ||
      !circularBody.trim() ||
      !circularDate ||
      !issuingAuthority.trim()
    ) {
      setError(
        "Enter the circular title, content, date and issuing authority."
      );
      return;
    }

    setSavingCircular(true);

    try {
      const { data: circular, error: circularError } = await supabase
        .from("circulars")
        .insert({
          organisation_id: organisationId,
          reference_number: generateCircularReference(),
          title: circularTitle.trim(),
          body: circularBody.trim(),
          circular_date: circularDate,
          issuing_department_id: departmentId || null,
          issuing_authority: issuingAuthority.trim(),
          created_by_member_id: memberId,
          source_task_id: taskId,
          is_published: false,
          is_archived: false,
          published_at: null,
          updated_at: new Date().toISOString(),
        })
        .select("id, reference_number")
        .single();

      if (circularError) throw circularError;

      setSuccess(
        `Circular draft ${circular.reference_number} created and linked to this task.`
      );

      setShowCircularComposer(false);
      setCircularTitle("");
      setCircularBody("");
      setCircularDate(new Date().toISOString().slice(0, 10));
      setIssuingAuthority("");
    } catch (err) {
      console.error("Task circular draft creation failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create the circular draft."
      );
    } finally {
      setSavingCircular(false);
    }
  }

  return (
    <section className="mt-5 space-y-4 border-t border-[var(--ws-border)] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Task Files & Documents</h3>
          <p className="mt-1 text-xs text-[var(--ws-muted)]">
            Attach supporting files or prepare a memo or circular from this task.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAttachments()}
          disabled={loadingAttachments}
          className="rounded-lg border border-[var(--ws-border)] px-3 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {loadingAttachments ? "Loading..." : "Refresh files"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-700">
          {success}
        </div>
      )}

      <div className="rounded-xl border border-[var(--ws-border)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold">Attachments</h4>
            <p className="mt-1 text-xs text-[var(--ws-muted)]">
              PDF and image files. Maximum 10 MB per file.
            </p>
          </div>

          <label
            className={`cursor-pointer rounded-lg bg-[var(--ws-accent)] px-4 py-2.5 text-xs font-semibold text-white ${
              uploading ? "pointer-events-none opacity-50" : ""
            }`}
          >
            {uploading ? "Uploading..." : "+ Upload files"}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,application/pdf,image/jpeg,image/png,image/webp,image/gif"
              multiple
              disabled={uploading}
              className="hidden"
              onChange={(event) => {
                void uploadFiles(event.target.files);
                event.currentTarget.value = "";
              }}
            />
          </label>
        </div>

        <div className="mt-4 space-y-2">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--ws-border)] p-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="text-xl">
                  {attachment.file_type === "application/pdf" ? "📄" : "🖼️"}
                </span>

                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {attachment.file_name}
                  </p>
                  <p className="text-xs text-[var(--ws-muted)]">
                    {formatFileSize(attachment.file_size)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={openingId === attachment.id}
                  onClick={() => void openAttachment(attachment)}
                  className="rounded-lg border border-[var(--ws-border)] px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {openingId === attachment.id ? "Opening..." : "View"}
                </button>

                <button
                  type="button"
                  disabled={deletingId === attachment.id}
                  onClick={() => void deleteAttachment(attachment)}
                  className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 disabled:opacity-50"
                >
                  {deletingId === attachment.id ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          ))}

          {!attachments.length && !loadingAttachments && (
            <p className="py-5 text-center text-xs text-[var(--ws-muted)]">
              No attachments have been added to this task yet.
            </p>
          )}

          {loadingAttachments && (
            <p className="py-4 text-center text-xs text-[var(--ws-muted)]">
              Loading attachments...
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setMemoSubject(`Re: ${taskTitle}`);
            setMemoBody(
              `This memo relates to the task "${taskTitle}".\n\n${taskDescription || ""}\n\n`
            );
            setShowMemoComposer((value) => !value);
            setShowCircularComposer(false);
          }}
          className="rounded-xl border border-[var(--ws-border)] p-4 text-left transition hover:border-[var(--ws-accent)]"
        >
          <span className="text-lg">📝</span>
          <span className="mt-2 block text-sm font-semibold">
            Draft Memo
          </span>
          <span className="mt-1 block text-xs text-[var(--ws-muted)]">
            Create a memo linked to this task.
          </span>
        </button>

        {canManageCirculars && (
          <button
            type="button"
            onClick={() => {
              setCircularTitle(`Re: ${taskTitle}`);
              setCircularBody(
                `This circular relates to the task "${taskTitle}".\n\n${taskDescription || ""}\n\n`
              );
              setShowCircularComposer((value) => !value);
              setShowMemoComposer(false);
            }}
            className="rounded-xl border border-[var(--ws-border)] p-4 text-left transition hover:border-[var(--ws-accent)]"
          >
            <span className="text-lg">📢</span>
            <span className="mt-2 block text-sm font-semibold">
              Draft Circular
            </span>
            <span className="mt-1 block text-xs text-[var(--ws-muted)]">
              Prepare an unpublished circular linked to this task.
            </span>
          </button>
        )}
      </div>

      {showMemoComposer && (
        <form
          onSubmit={createMemoDraft}
          className="space-y-4 rounded-xl border border-[var(--ws-border)] p-4"
        >
          <h4 className="font-semibold">New Memo Draft</h4>

          <div>
            <label className="mb-2 block text-xs font-semibold">
              Subject
            </label>
            <input
              required
              value={memoSubject}
              onChange={(event) => setMemoSubject(event.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold">
              Memo Content
            </label>
            <textarea
              required
              rows={6}
              value={memoBody}
              onChange={(event) => setMemoBody(event.target.value)}
              className={inputClass}
            />
          </div>

          <p className="text-xs text-[var(--ws-muted)]">
            This creates a draft in the existing Memos workflow. Routing recipients and submission are completed from the Memos section.
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMemoComposer(false)}
              className="rounded-lg border border-[var(--ws-border)] px-4 py-2 text-sm"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={savingMemo}
              className="rounded-lg bg-[var(--ws-accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {savingMemo ? "Saving..." : "Save Memo Draft"}
            </button>
          </div>
        </form>
      )}

      {showCircularComposer && (
        <form
          onSubmit={createCircularDraft}
          className="space-y-4 rounded-xl border border-[var(--ws-border)] p-4"
        >
          <h4 className="font-semibold">New Circular Draft</h4>

          <div>
            <label className="mb-2 block text-xs font-semibold">
              Circular Title
            </label>
            <input
              required
              value={circularTitle}
              onChange={(event) => setCircularTitle(event.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold">
              Circular Content
            </label>
            <textarea
              required
              rows={6}
              value={circularBody}
              onChange={(event) => setCircularBody(event.target.value)}
              className={inputClass}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-xs font-semibold">
                Circular Date
              </label>
              <input
                required
                type="date"
                value={circularDate}
                onChange={(event) => setCircularDate(event.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-semibold">
                Issuing Authority
              </label>
              <input
                required
                value={issuingAuthority}
                onChange={(event) => setIssuingAuthority(event.target.value)}
                placeholder="Enter issuing authority"
                className={inputClass}
              />
            </div>
          </div>

          <p className="text-xs text-[var(--ws-muted)]">
            This creates an unpublished circular draft. Publishing remains under the existing Circulars permissions and workflow.
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCircularComposer(false)}
              className="rounded-lg border border-[var(--ws-border)] px-4 py-2 text-sm"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={savingCircular}
              className="rounded-lg bg-[var(--ws-accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {savingCircular ? "Saving..." : "Save Circular Draft"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}