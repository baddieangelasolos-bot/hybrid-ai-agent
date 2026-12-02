'use client';

import { useEffect, useRef } from 'react';
import { ACTIVE_TASK_STATUSES, addNotification, fetchTasks, notificationsForTransition, runWorkerTick } from '@/lib/tasks-client';
import type { TaskRecord } from '@/lib/tasks/types';

/**
 * Global task watcher. Runs on every page so task completions, failures and approval
 * requests become notifications even when the Taskbar is closed. Detection is idempotent:
 * a (task, status) pair is only notified once.
 */
export default function TaskBridge() {
  const prevRef = useRef<Map<string, TaskRecord>>(new Map());

  useEffect(() => {
    let alive = true;

    async function tick() {
      const r = await fetchTasks(false);
      if (!alive || r.error) return;
      for (const t of r.tasks) {
        const n = notificationsForTransition(prevRef.current.get(t.id), t);
        if (n) void addNotification(n);
      }
      prevRef.current = new Map(r.tasks.map((t) => [t.id, t]));
      const hasActive = r.tasks.some((t) => ACTIVE_TASK_STATUSES.includes(t.status));
      if (hasActive) void runWorkerTick();
    }

    void tick();
    const iv = window.setInterval(() => void tick(), 20000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, []);

  return null;
}
