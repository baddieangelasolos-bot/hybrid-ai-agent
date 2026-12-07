'use client';

import { useEffect, useState, useCallback } from 'react';
import { Icon } from '@/components/Icons';
import { createPortal } from 'react-dom';
import { useApp } from './AppProviders';

export interface Notification {
  id: string;
  type: 'task_complete' | 'session_ready' | 'approval_needed' | 'error' | 'info' | 'warning';
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
  actionUrl?: string;
  actionLabel?: string;
  metadata?: Record<string, unknown>;
}

const NOTIFICATION_TYPES = {
  task_complete: { icon: 'check', color: 'var(--good)', label: 'Task Complete' },
  session_ready: { icon: 'play', color: 'var(--accent)', label: 'Session Ready' },
  approval_needed: { icon: 'lock', color: 'var(--warn)', label: 'Approval Needed' },
  error: { icon: 'alert', color: 'var(--bad)', label: 'Error' },
  info: { icon: 'info', color: 'var(--muted)', label: 'Info' },
  warning: { icon: 'alert', color: 'var(--warn)', label: 'Warning' },
} as const;

const STORAGE_KEY = 'hya:notifications';
const MAX_NOTIFICATIONS = 100;

function loadNotifications(): Notification[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveNotifications(notifications: Notification[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notifications.slice(0, MAX_NOTIFICATIONS)));
  } catch {
    // storage can be blocked
  }
}

export function addNotification(notification: Omit<Notification, 'id' | 'timestamp' | 'read'>): Notification {
  const newNotification: Notification = {
    ...notification,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    read: false,
  };
  const notifications = [newNotification, ...loadNotifications()];
  saveNotifications(notifications);
  
  // Dispatch event for real-time updates
  window.dispatchEvent(new CustomEvent('hya:notification', { detail: newNotification }));
  
  // Request permission for web push if not granted
  if (Notification.permission === 'default') {
    Notification.requestPermission();
  }
  
  return newNotification;
}

export function getNotifications(): Notification[] {
  return loadNotifications();
}

export function markAsRead(id: string): void {
  const notifications = loadNotifications().map((n) => 
    n.id === id ? { ...n, read: true } : n
  );
  saveNotifications(notifications);
}

export function markAllAsRead(): void {
  const notifications = loadNotifications().map((n) => ({ ...n, read: true }));
  saveNotifications(notifications);
}

export function removeNotification(id: string): void {
  const notifications = loadNotifications().filter((n) => n.id !== id);
  saveNotifications(notifications);
}

export function clearAllNotifications(): void {
  saveNotifications([]);
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<Notification[]>(() => loadNotifications());
  const [unreadCount, setUnreadCount] = useState(0);
  const { settings } = useApp();

  const refresh = useCallback(() => {
    const loaded = loadNotifications();
    setNotifications(loaded);
    setUnreadCount(loaded.filter((n) => !n.read).length);
  }, []);

  useEffect(() => {
    refresh();
    const handleNotification = (event: CustomEvent<Notification>) => {
      setNotifications((prev) => [event.detail, ...prev].slice(0, MAX_NOTIFICATIONS));
      setUnreadCount((prev) => prev + 1);
    };
    window.addEventListener('hya:notification', handleNotification as EventListener);
    return () => window.removeEventListener('hya:notification', handleNotification as EventListener);
  }, []);

  const markAsRead = useCallback((id: string) => {
    markAsRead(id);
    refresh();
  }, [refresh]);

  const markAllAsRead = useCallback(() => {
    markAllAsRead();
    refresh();
  }, [refresh]);

  const remove = useCallback((id: string) => {
    removeNotification(id);
    refresh();
  }, [refresh]);

  const clearAll = useCallback(() => {
    clearAllNotifications();
    refresh();
  }, [refresh]);

  // Web Push notification support
  useEffect(() => {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker.ready.then((registration) => {
        registration.pushManager.getSubscription().then((subscription) => {
          if (!subscription && settings.pushNotifications) {
            // Subscribe to push notifications
            const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
            if (vapidPublicKey) {
              registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
              });
            }
          }
        });
      });
    }
  }, [settings.pushNotifications]);

  return { notifications, unreadCount, markAsRead, markAllAsRead, remove, clearAll, refresh };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NotificationCenter({ isOpen, onClose }: NotificationCenterProps) {
  const { notifications, unreadCount, markAsRead, markAllAsRead, remove, clearAll } = useNotifications();

  if (!isOpen) return null;

  const typeConfig = NOTIFICATION_TYPES;
  
  const unreadNotifications = notifications.filter((n) => !n.read);
  const readNotifications = notifications.filter((n) => n.read);

  const handleActionClick = (notification: Notification) => {
    if (notification.actionUrl) {
      window.location.href = notification.actionUrl;
    }
    markAsRead(notification.id);
    onClose();
  };

  return createPortal(
    <div className='fixed inset-0 z-[60]' role='dialog' aria-modal='true' aria-label='Notifications'>
      <div className='backdrop-in absolute inset-0 bg-black/30' onClick={onClose} />
      <aside className='drawer-in glass-strong absolute inset-y-0 right-0 flex w-[90%] max-w-[420px] flex-col' style={{ borderRadius: '24px 0 0 24px', boxShadow: 'var(--shadow)' }}>
        <div className='flex items-center justify-between px-4 py-3 border-b border-[color:var(--line)]'>
          <div className='flex items-center gap-2'>
            <span style={{ color: 'var(--accent)' }}><Icon name='bell' size={18} /></span>
            <span className='text-[16px] font-semibold'>Notifications</span>
            {unreadCount > 0 && (
              <span className='text-[12px] font-bold px-2 py-0.5 rounded-full' style={{ background: 'var(--bad)', color: '#fff' }}>
                {unreadCount}
              </span>
            )}
          </div>
          <div className='flex items-center gap-2'>
            {unreadCount > 0 && (
              <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={markAllAsRead}>
                Mark all read
              </button>
            )}
            {notifications.length > 0 && (
              <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={clearAll}>
                Clear all
              </button>
            )}
            <button className='icon-btn !h-8 !w-8' aria-label='Close notifications' onClick={onClose}>
              <Icon name='x' size={18} />
            </button>
          </div>
        </div>
        
        <div className='scroll-thin flex-1 overflow-y-auto p-3'>
          {notifications.length === 0 && (
            <div className='flex flex-col items-center justify-center py-12'>
            <span style={{ color: 'var(--muted)' }}><Icon name='bell' size={24} className='mb-2' /></span>
              <p className='text-xs text-[color:var(--muted)]'>No notifications yet</p>
            </div>
          )}

          {unreadNotifications.length > 0 && (
            <div className='mb-3'>
              <div className='flex items-center justify-between px-2 py-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>
                <span>Unread ({unreadNotifications.length})</span>
                <button className='text-xs' style={{ color: 'var(--accent)' }} onClick={markAllAsRead}>Mark all read</button>
              </div>
              <div className='space-y-1'>
                {unreadNotifications.map((n) => (
                  <NotificationItem 
                    key={n.id} 
                    notification={n} 
                    onClick={handleActionClick}
                    onMarkRead={markAsRead}
                    onRemove={remove}
                  />
                ))}
              </div>
            </div>
          )}

          {readNotifications.length > 0 && (
            <div>
              <div className='flex items-center justify-between px-2 py-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>
                <span>Read ({readNotifications.length})</span>
                <button className='text-xs' style={{ color: 'var(--accent)' }} onClick={clearAll}>Clear all</button>
              </div>
              <div className='space-y-1'>
                {readNotifications.map((n) => (
                  <NotificationItem 
                    key={n.id} 
                    notification={n} 
                    onClick={handleActionClick}
                    onMarkRead={markAsRead}
                    onRemove={remove}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className='px-3 pb-3 pt-2 border-t border-[color:var(--line)]'>
          <p className='text-center text-[11px] text-[color:var(--muted)]'>
            {notifications.length === 0 ? 'No notifications' : `${notifications.length} total • ${unreadCount} unread`}
          </p>
        </div>
      </aside>
    </div>,
    document.body,
  );
}

function NotificationItem({
  notification,
  onClick,
  onMarkRead,
  onRemove,
}: {
  notification: Notification;
  onClick: (n: Notification) => void;
  onMarkRead: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const typeConfig = NOTIFICATION_TYPES[notification.type];
  const timeAgo = formatTimeAgo(notification.timestamp);

  return (
    <div 
      className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${notification.read ? 'bg-[color:var(--surface)]' : 'bg-[color:var(--accent)/5] border-[color:var(--accent)/30]'}`}
      onClick={() => onClick(notification)}
    >
      <div className='flex-none w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0' style={{ background: `color-mix(in srgb, ${typeConfig.color} 15%, transparent)`, color: typeConfig.color }}>
        <Icon name={typeConfig.icon} size={14} />
      </div>
      <div className='min-w-0 flex-1'>
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0'>
            <div className='flex items-center gap-1.5 mb-0.5'>
              <span className='font-medium text-[13px] truncate'>{notification.title}</span>
              <span className='text-[10px] font-medium px-1.5 py-0.5 rounded' style={{ background: `color-mix(in srgb, ${typeConfig.color} 15%, transparent)`, color: typeConfig.color }}>
                {typeConfig.label}
              </span>
            </div>
            <p className='text-[12px] text-[color:var(--muted)] line-clamp-2'>{notification.message}</p>
          </div>
          <div className='flex flex-col items-end gap-1 flex-shrink-0'>
            <span className='text-[10px] text-[color:var(--muted)]'>{timeAgo}</span>
            <button 
              className='icon-btn !h-6 !w-6 opacity-0 group-hover:opacity-100 transition-opacity'
              onClick={(e) => { e.stopPropagation(); onRemove(notification.id); }}
              aria-label='Dismiss'
            >
              <Icon name='x' size={12} />
            </button>
          </div>
        </div>
        {notification.actionUrl && notification.actionLabel && (
          <button 
            className='mt-2 w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium transition-colors'
            onClick={(e) => { e.stopPropagation(); window.location.href = notification.actionUrl!; }}
            style={{ background: 'color-mix(in srgb, var(--accent) 12%, transparent)', color: 'var(--accent)' }}
          >
            {notification.actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function formatTimeAgo(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}