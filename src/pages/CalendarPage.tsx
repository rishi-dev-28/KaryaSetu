import React, { useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from 'date-fns';
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  EVENT_CATEGORIES,
  type CalendarEventItem,
  type TaskItem,
  type TeamSummary,
} from '../shared/types';
import { getSafeHref } from '../lib/format';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
} from '../components/ui';

type CalendarMode = 'month' | 'week' | 'day';

export function CalendarPage({
  teams,
  refreshKey,
  onSelectTask,
}: {
  teams: TeamSummary[];
  refreshKey: number;
  onSelectTask: (id: number) => void;
}) {
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [deadlines, setDeadlines] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<CalendarMode>('month');
  const [cursor, setCursor] = useState<Date>(() => new Date());

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEventItem | null>(null);
  const [defaultDate, setDefaultDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [deleteTarget, setDeleteTarget] = useState<CalendarEventItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/calendar');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not load calendar.');
      setEvents(json.events ?? []);
      setDeadlines(json.taskDeadlines ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load calendar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const itemsByDate = useMemo(() => {
    const map = new Map<
      string,
      { events: CalendarEventItem[]; tasks: TaskItem[] }
    >();
    const ensure = (key: string) => {
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { events: [], tasks: [] };
        map.set(key, bucket);
      }
      return bucket;
    };

    for (const ev of events) {
      ensure(ev.eventDate).events.push(ev);
    }
    for (const task of deadlines) {
      if (!task.deadline) continue;
      const d = new Date(task.deadline);
      if (Number.isNaN(d.getTime())) continue;
      const key = format(d, 'yyyy-MM-dd');
      ensure(key).tasks.push(task);
    }
    return map;
  }, [events, deadlines]);

  const stepPrev = () => {
    if (mode === 'month') setCursor((d) => subMonths(d, 1));
    else if (mode === 'week') setCursor((d) => subWeeks(d, 1));
    else setCursor((d) => addDays(d, -1));
  };

  const stepNext = () => {
    if (mode === 'month') setCursor((d) => addMonths(d, 1));
    else if (mode === 'week') setCursor((d) => addWeeks(d, 1));
    else setCursor((d) => addDays(d, 1));
  };

  const headingLabel =
    mode === 'month'
      ? format(cursor, 'MMMM yyyy')
      : mode === 'week'
        ? `${format(startOfWeek(cursor), 'MMM d')} – ${format(endOfWeek(cursor), 'MMM d, yyyy')}`
        : format(cursor, 'EEEE, MMMM d, yyyy');

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor));
    const end = endOfWeek(endOfMonth(cursor));
    const list: Date[] = [];
    let current = start;
    while (current <= end) {
      list.push(current);
      current = addDays(current, 1);
    }
    return list;
  }, [cursor]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(cursor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [cursor]);

  const handleDeleteEvent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await authFetch(`/api/calendar/events/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not delete event.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete event.');
    } finally {
      setDeleting(false);
    }
  };

  const openNewEvent = (dateStr?: string) => {
    setEditingEvent(null);
    setDefaultDate(dateStr ?? format(cursor, 'yyyy-MM-dd'));
    setEventModalOpen(true);
  };

  const dayKey = format(cursor, 'yyyy-MM-dd');
  const dayBucket = itemsByDate.get(dayKey) ?? { events: [], tasks: [] };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">Calendar</h1>
          <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
            View task deadlines alongside meetings, submissions, and scheduled events.
          </p>
        </div>
        <Button onClick={() => openNewEvent()}>
          <Plus className="h-4 w-4" />
          New event
        </Button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={stepPrev} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setCursor(new Date())}>
            Today
          </Button>
          <Button size="sm" variant="secondary" onClick={stepNext} aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <h2 className="text-sm sm:text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC] ml-2">
            {headingLabel}
          </h2>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-[#1E293B] rounded-lg">
          {(['month', 'week', 'day'] as CalendarMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                mode === m
                  ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-[#F8FAFC] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {loading && events.length === 0 && deadlines.length === 0 ? (
        <LoadingState label="Loading calendar..." />
      ) : mode === 'month' ? (
        <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-7 border-b border-[#E2E8F0] dark:border-[#1E293B] text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="px-3 py-2.5 text-center border-r last:border-r-0 border-[#E2E8F0] dark:border-[#1E293B]">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthDays.map((day) => {
                const key = format(day, 'yyyy-MM-dd');
                const bucket = itemsByDate.get(key);
                const isTodayCell = isSameDay(day, new Date());
                const inMonth = isSameMonth(day, cursor);
                return (
                  <div
                    key={key}
                    className={`min-h-[108px] border-b border-r border-[#E2E8F0] dark:border-[#1E293B] p-2 ${
                      inMonth ? 'bg-white dark:bg-[#111827]' : 'bg-[#F8FAFC] dark:bg-[#0F172A]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCursor(day);
                          setMode('day');
                        }}
                        className={`text-xs tabular-nums px-1.5 py-0.5 rounded-md ${
                          isTodayCell
                            ? 'bg-[#0F766E] dark:bg-[#14B8A6] text-white font-semibold'
                            : inMonth
                              ? 'text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                              : 'text-[#94A3B8] dark:text-[#64748B]'
                        }`}
                      >
                        {format(day, 'd')}
                      </button>
                      <button
                        type="button"
                        aria-label={`Add event on ${key}`}
                        onClick={() => openNewEvent(key)}
                        className="text-[#94A3B8] dark:text-[#64748B] hover:text-[#0F766E] dark:hover:text-[#2DD4BF] text-xs px-1"
                      >
                        +
                      </button>
                    </div>
                    <div className="space-y-1">
                      {bucket?.events.slice(0, 2).map((ev) => (
                        <button
                          key={`e-${ev.id}`}
                          type="button"
                          onClick={() => {
                            setEditingEvent(ev);
                            setEventModalOpen(true);
                          }}
                          className="w-full text-left text-[11px] px-1.5 py-1 rounded bg-[#F0FDFA] dark:bg-[#134E4A]/40 text-[#0F766E] dark:text-[#2DD4BF] border border-[#CCFBF1] dark:border-[#115E59] truncate block hover:bg-[#CCFBF1]/60"
                        >
                          {ev.startTime ? `${ev.startTime} ` : ''}
                          {ev.title}
                        </button>
                      ))}
                      {bucket?.tasks.slice(0, 2).map((task) => (
                        <button
                          key={`t-${task.id}`}
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className={`w-full text-left text-[11px] px-1.5 py-1 rounded border truncate block ${
                            task.isOverdue
                              ? 'bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[#B91C1C] dark:text-[#F87171] border-[#FECACA] dark:border-[#7F1D1D]'
                              : 'bg-[#F8FAFC] dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]'
                          }`}
                        >
                          Due: {task.title}
                        </button>
                      ))}
                      {((bucket?.events.length ?? 0) + (bucket?.tasks.length ?? 0)) > 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCursor(day);
                            setMode('day');
                          }}
                          className="text-[11px] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] px-1"
                        >
                          +{(bucket?.events.length ?? 0) + (bucket?.tasks.length ?? 0) - 4} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : mode === 'week' ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const key = format(day, 'yyyy-MM-dd');
            const bucket = itemsByDate.get(key);
            const isTodayCell = isSameDay(day, new Date());
            return (
              <div
                key={key}
                className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-3 min-h-[200px] flex flex-col gap-2"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                  <span
                    className={`text-xs font-semibold ${
                      isTodayCell ? 'text-[#0F766E] dark:text-[#2DD4BF]' : 'text-[#0F172A] dark:text-[#F8FAFC]'
                    }`}
                  >
                    {format(day, 'EEE d')}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add event on ${key}`}
                    onClick={() => openNewEvent(key)}
                    className="text-xs text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F766E] dark:hover:text-[#2DD4BF]"
                  >
                    +
                  </button>
                </div>
                {bucket?.events.map((ev) => (
                  <button
                    key={`e-${ev.id}`}
                    type="button"
                    onClick={() => {
                      setEditingEvent(ev);
                      setEventModalOpen(true);
                    }}
                    className="text-left text-xs rounded-lg p-2 bg-[#F0FDFA] dark:bg-[#134E4A]/40 text-[#0F766E] dark:text-[#2DD4BF] border border-[#CCFBF1] dark:border-[#115E59]"
                  >
                    <p className="font-medium truncate">{ev.title}</p>
                    {ev.startTime && <p className="opacity-80 tabular-nums">{ev.startTime}</p>}
                  </button>
                ))}
                {bucket?.tasks.map((t) => (
                  <button
                    key={`t-${t.id}`}
                    type="button"
                    onClick={() => onSelectTask(t.id)}
                    className={`text-left text-xs rounded-lg p-2 border ${
                      t.isOverdue
                        ? 'bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[#B91C1C] dark:text-[#F87171] border-[#FECACA] dark:border-[#7F1D1D]'
                        : 'bg-[#F8FAFC] dark:bg-[#0F172A] text-[#334155] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B]'
                    }`}
                  >
                    <p className="font-medium truncate">{t.title}</p>
                    <p className="opacity-80 text-[11px]">Task deadline</p>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Schedule for {headingLabel}</h3>
            <Button size="sm" variant="secondary" onClick={() => openNewEvent(dayKey)}>
              <Plus className="h-3.5 w-3.5" />
              Add event
            </Button>
          </div>

          {dayBucket.events.length === 0 && dayBucket.tasks.length === 0 ? (
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-6">
              Nothing scheduled for this day.
            </p>
          ) : (
            <div className="space-y-4">
              {dayBucket.events.map((ev) => {
                const href = getSafeHref(ev.referenceUrl);
                return (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] p-4 flex flex-wrap items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ev.title}</p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {[
                          ev.startTime ? `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}` : 'All day',
                          ev.category,
                          ev.teamName ?? 'Personal',
                        ].join(' · ')}
                      </p>
                      {ev.description && (
                        <p className="text-sm text-[#334155] dark:text-[#CBD5E1] pt-1">{ev.description}</p>
                      )}
                      {href && (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#0F766E] dark:text-[#2DD4BF] hover:underline pt-1"
                        >
                          Open reference
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    {ev.canManage && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingEvent(ev);
                            setEventModalOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setDeleteTarget(ev)}
                          aria-label={`Delete ${ev.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}

              {dayBucket.tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onSelectTask(task.id)}
                  className="w-full text-left rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#0F766E] dark:hover:border-[#2DD4BF] p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC]">{task.title}</p>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      Task deadline · {task.teamName ?? 'Personal'} · {task.status}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium tabular-nums ${
                      task.isOverdue ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {task.deadline ? format(new Date(task.deadline), 'h:mm a') : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <EventFormModal
        open={eventModalOpen}
        event={editingEvent}
        defaultDate={defaultDate}
        teams={teams}
        onClose={() => setEventModalOpen(false)}
        onSaved={load}
        onRequestDelete={(ev) => {
          setEventModalOpen(false);
          setDeleteTarget(ev);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete event"
        message={`Delete "${deleteTarget?.title}" from the calendar?`}
        busy={deleting}
        onConfirm={handleDeleteEvent}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function EventFormModal({
  open,
  event,
  defaultDate,
  teams,
  onClose,
  onSaved,
  onRequestDelete,
}: {
  open: boolean;
  event: CalendarEventItem | null;
  defaultDate: string;
  teams: TeamSummary[];
  onClose: () => void;
  onSaved: () => void;
  onRequestDelete: (ev: CalendarEventItem) => void;
}) {
  const adminTeams = teams.filter((t) => t.role === 'admin');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [category, setCategory] = useState('Meeting');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [teamId, setTeamId] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (event) {
      setTitle(event.title);
      setDescription(event.description ?? '');
      setEventDate(event.eventDate);
      setStartTime(event.startTime ?? '');
      setEndTime(event.endTime ?? '');
      setCategory(event.category);
      setReferenceUrl(event.referenceUrl ?? '');
      setTeamId(event.teamId ?? '');
    } else {
      setTitle('');
      setDescription('');
      setEventDate(defaultDate);
      setStartTime('');
      setEndTime('');
      setCategory('Meeting');
      setReferenceUrl('');
      setTeamId('');
    }
  }, [open, event, defaultDate]);

  const readOnly = Boolean(event && !event.canManage);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        eventDate,
        startTime: startTime || null,
        endTime: endTime || null,
        category,
        referenceUrl: referenceUrl.trim() || null,
        ...(event ? {} : { teamId: teamId ? Number(teamId) : null }),
      };
      const res = await authFetch(
        event ? `/api/calendar/events/${event.id}` : '/api/calendar/events',
        {
          method: event ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Could not save event.');
        return;
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save event.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={event ? (readOnly ? 'Event details' : 'Edit event') : 'New event'}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <div>
          <FieldLabel htmlFor="ev-title" required>
            Title
          </FieldLabel>
          <Input
            id="ev-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Weekly standup"
            disabled={readOnly}
            required
          />
        </div>

        <div>
          <FieldLabel htmlFor="ev-desc">Description</FieldLabel>
          <Textarea
            id="ev-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            disabled={readOnly}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <FieldLabel htmlFor="ev-date" required>
              Date
            </FieldLabel>
            <Input
              id="ev-date"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              disabled={readOnly}
              required
            />
          </div>
          <div>
            <FieldLabel htmlFor="ev-start">Start time</FieldLabel>
            <Input
              id="ev-start"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div>
            <FieldLabel htmlFor="ev-end">End time</FieldLabel>
            <Input
              id="ev-end"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={readOnly}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="ev-cat">Category</FieldLabel>
            <Select
              id="ev-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={readOnly}
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="ev-team">Workspace</FieldLabel>
            <Select
              id="ev-team"
              value={teamId}
              disabled={Boolean(event)}
              onChange={(e) => setTeamId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Personal</option>
              {(event ? teams : adminTeams).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="ev-ref">Reference link</FieldLabel>
          <Input
            id="ev-ref"
            type="url"
            value={referenceUrl}
            onChange={(e) => setReferenceUrl(e.target.value)}
            placeholder="https://meet.example.com/..."
            disabled={readOnly}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
          {event && event.canManage ? (
            <Button type="button" variant="danger" size="sm" onClick={() => onRequestDelete(event)}>
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              {readOnly ? 'Close' : 'Cancel'}
            </Button>
            {!readOnly && (
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {event ? 'Save changes' : 'Create event'}
              </Button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
