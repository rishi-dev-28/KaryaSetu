import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { NotificationItem } from '../shared/types';
import { formatRelativeTime } from '../lib/format';
import { Button, EmptyState, ErrorBanner, LoadingState } from '../components/ui';

export function NotificationsPage({
  refreshKey,
  onSelectTask,
  onNavigate,
  onChanged,
}: {
  refreshKey: number;
  onSelectTask: (id: number) => void;
  onNavigate: (page: string) => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/notifications');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not load notifications.');
      setItems(json.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const markRead = async (id: number) => {
    try {
      const res = await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      if (!res.ok) return;
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      onChanged();
    } catch {
      setError('Could not update notification state.');
    }
  };

  const markAllRead = async () => {
    try {
      const res = await authFetch('/api/notifications/read-all', { method: 'POST' });
      if (!res.ok) throw new Error('Could not mark notifications as read.');
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notifications.');
    }
  };

  const handleOpen = async (item: NotificationItem) => {
    if (!item.isRead) await markRead(item.id);
    if (item.entityType === 'task' && item.entityId) {
      onSelectTask(item.entityId);
    } else if (item.entityType === 'team') {
      onNavigate('teams');
    } else if (item.entityType === 'event') {
      onNavigate('calendar');
    } else if (item.entityType === 'feedback') {
      onNavigate('feedback');
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">Notifications</h1>
          <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
            Task assignments, team invitations, updates, and upcoming deadline reminders.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => onNavigate('profile')}>
            Reminder preferences
          </Button>
          {unreadCount > 0 && (
            <Button size="sm" onClick={markAllRead}>
              <Check className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {loading && items.length === 0 ? (
        <LoadingState label="Loading notifications..." />
      ) : items.length === 0 ? (
        <EmptyState
          title="All caught up"
          description="Notifications for task assignments, invitations, updates, and reminders will appear here."
        />
      ) : (
        <ul className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
          {items.map((item) => (
            <li
              key={item.id}
              className={`px-5 py-4 flex items-start justify-between gap-4 ${
                item.isRead ? 'bg-white dark:bg-[#111827]' : 'bg-[#F0FDFA]/50 dark:bg-[#134E4A]/25'
              }`}
            >
              <button
                type="button"
                onClick={() => handleOpen(item)}
                className="text-left flex-1 min-w-0"
              >
                <p
                  className={`text-sm ${
                    item.isRead ? 'text-[#334155] dark:text-[#CBD5E1] font-medium' : 'text-[#0F172A] dark:text-[#F8FAFC] font-semibold'
                  }`}
                >
                  {item.title}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">{item.message}</p>
                <p className="text-[11px] text-[#94A3B8] dark:text-[#64748B] mt-1.5 tabular-nums">
                  {formatRelativeTime(item.createdAt)}
                </p>
              </button>
              {!item.isRead && (
                <button
                  type="button"
                  onClick={() => markRead(item.id)}
                  className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline whitespace-nowrap shrink-0 mt-0.5"
                >
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
