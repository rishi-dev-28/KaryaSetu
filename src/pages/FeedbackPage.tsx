import React, { useEffect, useState } from 'react';
import { Loader2, Paperclip } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  type FeedbackItem,
  type Profile,
} from '../shared/types';
import { formatRelativeTime, readImageFileAsDataUrl } from '../lib/format';
import {
  Button,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  Select,
  SuccessBanner,
  Textarea,
  getStatusColorClass,
} from '../components/ui';

export function FeedbackPage({ profile }: { profile: Profile }) {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General Feedback');
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/feedback');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not load feedback.');
      setItems(json.feedback ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load feedback.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setAttachmentUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || description.trim().length < 5) {
      setError('Please enter a title and at least a brief description.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          attachmentUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not submit feedback.');
      setTitle('');
      setDescription('');
      setCategory('General Feedback');
      setAttachmentUrl(null);
      setNotice('Thank you. Your feedback has been submitted and recorded.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminUpdate = async (
    itemId: number,
    status: string,
    resolutionNotes: string,
  ) => {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/feedback/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolutionNotes: resolutionNotes.trim() || null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not update status.');
      setNotice('Feedback status updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Feedback & suggestions
        </h1>
        <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
          Report a bug, request a feature, or suggest improvements to KaryaSetu.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-4"
        >
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Submit new feedback</h2>

          <div>
            <FieldLabel htmlFor="fb-title" required>
              Title
            </FieldLabel>
            <Input
              id="fb-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary"
              required
            />
          </div>

          <div>
            <FieldLabel htmlFor="fb-cat">Category</FieldLabel>
            <Select
              id="fb-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {FEEDBACK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel htmlFor="fb-desc" required>
              Description
            </FieldLabel>
            <Textarea
              id="fb-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="Include steps to reproduce for bugs or context for suggestions."
              required
            />
          </div>

          <div>
            <FieldLabel htmlFor="fb-file">Attachment (optional image)</FieldLabel>
            <label className="flex items-center gap-2 rounded-lg border border-dashed border-[#CBD5E1] dark:border-[#334155] px-3 py-2.5 text-xs text-[#475569] dark:text-[#CBD5E1] hover:border-[#0F766E] dark:hover:border-[#2DD4BF] cursor-pointer">
              <Paperclip className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {attachmentUrl ? 'Image attached (click to replace)' : 'Attach PNG, JPG, or WebP'}
              </span>
              <input
                id="fb-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAttachment}
                className="sr-only"
              />
            </label>
            {attachmentUrl && (
              <button
                type="button"
                onClick={() => setAttachmentUrl(null)}
                className="text-xs text-[#B91C1C] dark:text-[#F87171] hover:underline mt-1"
              >
                Remove attachment
              </button>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit feedback
          </Button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            {profile.isPlatformAdmin ? 'All submissions (Admin review)' : 'Your submissions'}
          </h2>

          {loading && items.length === 0 ? (
            <LoadingState label="Loading feedback..." />
          ) : items.length === 0 ? (
            <EmptyState
              title="No feedback submitted yet"
              description="Your submitted bugs, requests, and suggestions will appear here with live status updates."
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <FeedbackRow
                  key={item.id}
                  item={item}
                  isAdmin={profile.isPlatformAdmin}
                  onUpdate={handleAdminUpdate}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FeedbackRow({
  item,
  isAdmin,
  onUpdate,
}: {
  item: FeedbackItem;
  isAdmin: boolean;
  onUpdate: (id: number, status: string, notes: string) => void;
}) {
  const [status, setStatus] = useState(item.status);
  const [notes, setNotes] = useState(item.resolutionNotes ?? '');

  return (
    <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{item.title}</h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
            {[
              item.category,
              isAdmin ? item.authorName : null,
              formatRelativeTime(item.createdAt),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className={`text-xs font-medium shrink-0 ${getStatusColorClass(item.status)}`}>
          {item.status}
        </span>
      </div>

      <p className="text-sm text-[#334155] dark:text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
        {item.description}
      </p>

      {item.attachmentUrl && (
        <img
          src={item.attachmentUrl}
          alt={`Attachment for ${item.title}`}
          referrerPolicy="no-referrer"
          className="max-h-56 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] object-contain bg-[#F8FAFC] dark:bg-[#0F172A]"
        />
      )}

      {!isAdmin && item.resolutionNotes && (
        <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#1E293B] px-3.5 py-2.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
          <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Resolution note: </span>
          {item.resolutionNotes}
        </div>
      )}

      {isAdmin && (
        <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label={`Status for ${item.title}`}
              value={status}
              onChange={(e) => setStatus(e.target.value as FeedbackItem['status'])}
              className="text-xs py-1.5 w-auto min-w-[150px]"
            >
              {FEEDBACK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional resolution note"
              className="text-xs py-1.5 flex-1 min-w-[180px]"
            />
            <Button size="sm" onClick={() => onUpdate(item.id, status, notes)}>
              Update
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
