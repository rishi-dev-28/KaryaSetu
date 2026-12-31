import React, { useEffect, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { Profile } from '../shared/types';
import { readImageFileAsDataUrl } from '../lib/format';
import {
  Avatar,
  Button,
  ErrorBanner,
  FieldLabel,
  Input,
  SuccessBanner,
  Textarea,
} from '../components/ui';

export function ProfilePage({
  profile,
  onProfileUpdated,
}: {
  profile: Profile;
  onProfileUpdated: (next: Profile) => void;
}) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [courseOrOrg, setCourseOrOrg] = useState(profile.courseOrOrg ?? '');
  const [designation, setDesignation] = useState(profile.designation ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [reminderLeadHours, setReminderLeadHours] = useState(profile.reminderLeadHours || '24,1');
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(
    profile.emailNotificationsEnabled ?? true,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setFullName(profile.fullName);
    setCourseOrOrg(profile.courseOrOrg ?? '');
    setDesignation(profile.designation ?? '');
    setBio(profile.bio ?? '');
    setAvatarUrl(profile.avatarUrl);
    setReminderLeadHours(profile.reminderLeadHours || '24,1');
    setEmailNotificationsEnabled(profile.emailNotificationsEnabled ?? true);
  }, [profile]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          courseOrOrg: courseOrOrg.trim() || null,
          designation: designation.trim() || null,
          bio: bio.trim() || null,
          avatarUrl,
          reminderLeadHours: reminderLeadHours.trim(),
          emailNotificationsEnabled,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not save profile.');
      onProfileUpdated(json.profile);
      setNotice('Profile and notification preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Profile & settings
        </h1>
        <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
          Update how your details appear across teams and configure deadline & email reminders.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <Avatar name={fullName || profile.fullName} src={avatarUrl} size="lg" />
          <div className="space-y-1.5">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-[#334155]/60 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Change photo
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="sr-only"
              />
            </label>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{profile.email}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="prof-name" required>
              Full name
            </FieldLabel>
            <Input
              id="prof-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div>
            <FieldLabel htmlFor="prof-role">Designation</FieldLabel>
            <Input
              id="prof-role"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g., CS Student, Team Lead, Developer"
            />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="prof-org">Course or organisation</FieldLabel>
          <Input
            id="prof-org"
            value={courseOrOrg}
            onChange={(e) => setCourseOrOrg(e.target.value)}
            placeholder="e.g., B.Tech Computer Science"
          />
        </div>

        <div>
          <FieldLabel htmlFor="prof-bio">Short bio</FieldLabel>
          <Textarea
            id="prof-bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={3}
            placeholder="Optional short introduction"
          />
        </div>

        <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-4">
          <div>
            <FieldLabel htmlFor="prof-reminders">Deadline reminder lead times (hours)</FieldLabel>
            <Input
              id="prof-reminders"
              value={reminderLeadHours}
              onChange={(e) => setReminderLeadHours(e.target.value)}
              placeholder="24,1"
            />
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1.5">
              Comma-separated hours before a deadline or event (for example,{' '}
              <span className="font-mono">24,1</span> reminds you 24 hours and 1 hour ahead).
            </p>
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={emailNotificationsEnabled}
              onChange={(e) => setEmailNotificationsEnabled(e.target.checked)}
              className="mt-0.5 rounded border-[#CBD5E1] dark:border-[#475569] text-[#0F766E] focus:ring-[#0F766E]"
            />
            <span className="text-sm">
              <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9] block">
                Receive email notifications
              </span>
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Get emailed about task assignments, comments, status changes, team invitations, and
                upcoming deadline reminders.
              </span>
            </span>
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </Button>
        </div>
      </form>
    </div>
  );
}
