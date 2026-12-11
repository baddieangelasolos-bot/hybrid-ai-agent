import { 
  Notification, 
  CreateNotificationInput, 
  NotificationQuery, 
  NotificationStats,
  NotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
  NotificationTrigger,
} from './types';
import { getStorageAdapter } from '@/lib/storage-adapter';
import type { StorageAdapter } from '@/lib/storage-adapter';

const NOTIFICATIONS_PREFIX = 'notifications/';
const PREFERENCES_PREFIX = 'notifications/preferences/';
const TRIGGERS_PREFIX = 'notifications/triggers/';
const MAX_NOTIFICATIONS_PER_USER = 1000;

export interface NotificationStore {
  create(input: CreateNotificationInput): Promise<Notification>;
  get(id: string): Promise<Notification | null>;
  list(query: NotificationQuery): Promise<Notification[]>;
  markAsRead(id: string): Promise<Notification | null>;
  markAllAsRead(userId: string): Promise<number>;
  delete(id: string): Promise<boolean>;
  deleteAll(userId: string): Promise<number>;
  getStats(userId: string): Promise<NotificationStats>;
  getPreferences(userId: string): Promise<NotificationPreferences>;
  updatePreferences(userId: string, prefs: Partial<NotificationPreferences>): Promise<NotificationPreferences>;
  createTrigger(trigger: Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'>): Promise<NotificationTrigger>;
  getTrigger(id: string): Promise<NotificationTrigger | null>;
  listTriggers(userId: string): Promise<NotificationTrigger[]>;
  updateTrigger(id: string, patch: Partial<NotificationTrigger>): Promise<NotificationTrigger | null>;
  deleteTrigger(id: string): Promise<boolean>;
}

class NotificationStoreImpl implements NotificationStore {
  private adapterPromise: Promise<StorageAdapter> | null = null;
  private memoryCache = new Map<string, Notification[]>();
  private triggersCache = new Map<string, NotificationTrigger[]>();

  private async getAdapter(): Promise<StorageAdapter> {
    if (!this.adapterPromise) {
      this.adapterPromise = getStorageAdapter('notifications');
    }
    return this.adapterPromise;
  }

  private getCacheKey(userId: string): string {
    return `${NOTIFICATIONS_PREFIX}${userId}`;
  }

  private async loadUserNotifications(userId: string): Promise<Notification[]> {
    const cacheKey = this.getCacheKey(userId);
    if (this.memoryCache.has(cacheKey)) {
      return this.memoryCache.get(cacheKey)!;
    }

    const adapter = await this.getAdapter();
    try {
      const keys = await adapter.list(NOTIFICATIONS_PREFIX);
      const userKeys = keys.filter(k => k.startsWith(`${userId}/`));
      const notifications: Notification[] = [];
      
      for (const key of userKeys) {
        const data = await adapter.load<Notification>(key);
        if (data) notifications.push(data);
      }
      
      notifications.sort((a, b) => b.createdAt - a.createdAt);
      this.memoryCache.set(cacheKey, notifications);
      return notifications;
    } catch {
      return [];
    }
  }

  private async saveUserNotifications(userId: string, notifications: Notification[]): Promise<void> {
    const adapter = await this.getAdapter();
    const cacheKey = this.getCacheKey(userId);
    
    try {
      const existingKeys = await adapter.list(`${NOTIFICATIONS_PREFIX}${userId}/`);
      for (const key of existingKeys) {
        await adapter.delete(key);
      }
      
      for (const notification of notifications.slice(0, MAX_NOTIFICATIONS_PER_USER)) {
        const key = `${NOTIFICATIONS_PREFIX}${userId}/${notification.id}`;
        await adapter.save(key, notification);
      }
      
      this.memoryCache.set(cacheKey, notifications);
    } catch (error) {
      console.error('[notifications:store] Failed to save notifications:', error);
    }
  }

  async create(input: CreateNotificationInput): Promise<Notification> {
    const now = Date.now();
    const notification: Notification = {
      id: crypto.randomUUID(),
      userId: input.userId,
      type: input.type,
      level: input.level ?? (() => {
        switch (input.type) {
          case 'task-completed':
          case 'deployment-completed':
          case 'checkpoint-ready':
          case 'approval-granted':
            return 'success';
          case 'task-failed':
          case 'error':
          case 'approval-denied':
            return 'error';
          case 'task-needs-approval':
          case 'task-paused-quota':
          case 'approval-requested':
          case 'mention':
            return 'warning';
          default:
            return 'info';
        }
      })(),
      title: input.title,
      message: input.message,
      read: false,
      createdAt: now,
      updatedAt: now,
      linkTo: input.linkTo,
      actionLabel: input.actionLabel,
      taskId: input.taskId,
      metadata: input.metadata,
    };

    const notifications = await this.loadUserNotifications(input.userId);
    notifications.unshift(notification);
    await this.saveUserNotifications(input.userId, notifications);

    return notification;
  }

  async get(id: string): Promise<Notification | null> {
    const adapter = await this.getAdapter();
    const keys = await adapter.list(NOTIFICATIONS_PREFIX);
    
    for (const key of keys) {
      const data = await adapter.load<Notification>(key);
      if (data && data.id === id) {
        return data;
      }
    }
    return null;
  }

  async list(query: NotificationQuery): Promise<Notification[]> {
    const notifications = await this.loadUserNotifications(query.userId);
    
    let filtered = notifications;

    if (query.unreadOnly) {
      filtered = filtered.filter(n => !n.read);
    }

    if (query.type) {
      filtered = filtered.filter(n => n.type === query.type);
    }

    if (query.level) {
      filtered = filtered.filter(n => n.level === query.level);
    }

    if (query.since) {
      filtered = filtered.filter(n => n.createdAt >= query.since!);
    }

    if (query.until) {
      filtered = filtered.filter(n => n.createdAt <= query.until!);
    }

    if (query.offset) {
      filtered = filtered.slice(query.offset);
    }

    if (query.limit) {
      filtered = filtered.slice(0, query.limit);
    }

    return filtered;
  }

  async markAsRead(id: string): Promise<Notification | null> {
    const adapter = await this.getAdapter();
    const keys = await adapter.list(NOTIFICATIONS_PREFIX);
    
    for (const key of keys) {
      const data = await adapter.load<Notification>(key);
      if (data && data.id === id) {
        const updated: Notification = {
          ...data,
          read: true,
          updatedAt: Date.now(),
        };
        await adapter.save(key, updated);
        
        const userId = data.userId;
        const cacheKey = this.getCacheKey(userId);
        const cached = this.memoryCache.get(cacheKey);
        if (cached) {
          const idx = cached.findIndex(n => n.id === id);
          if (idx >= 0) {
            cached[idx] = updated;
            this.memoryCache.set(cacheKey, cached);
          }
        }
        
        return updated;
      }
    }
    return null;
  }

  async markAllAsRead(userId: string): Promise<number> {
    const notifications = await this.loadUserNotifications(userId);
    let count = 0;
    
    for (const notification of notifications) {
      if (!notification.read) {
        notification.read = true;
        notification.updatedAt = Date.now();
        count++;
      }
    }
    
    await this.saveUserNotifications(userId, notifications);
    return count;
  }

  async delete(id: string): Promise<boolean> {
    const adapter = await this.getAdapter();
    const keys = await adapter.list(NOTIFICATIONS_PREFIX);
    
    for (const key of keys) {
      const data = await adapter.load<Notification>(key);
      if (data && data.id === id) {
        await adapter.delete(key);
        
        const userId = data.userId;
        const cacheKey = this.getCacheKey(userId);
        const cached = this.memoryCache.get(cacheKey);
        if (cached) {
          this.memoryCache.set(cacheKey, cached.filter(n => n.id !== id));
        }
        return true;
      }
    }
    return false;
  }

  async deleteAll(userId: string): Promise<number> {
    const adapter = await this.getAdapter();
    const keys = await adapter.list(`${NOTIFICATIONS_PREFIX}${userId}/`);
    
    for (const key of keys) {
      await adapter.delete(key);
    }
    
    const count = keys.length;
    this.memoryCache.delete(this.getCacheKey(userId));
    return count;
  }

  async getStats(userId: string): Promise<NotificationStats> {
    const notifications = await this.loadUserNotifications(userId);
    
    const byType: Record<string, number> = {};
    const byLevel: Record<string, number> = {};
    let unread = 0;
    
    for (const n of notifications) {
      byType[n.type] = (byType[n.type] || 0) + 1;
      byLevel[n.level] = (byLevel[n.level] || 0) + 1;
      if (!n.read) unread++;
    }
    
    return {
      total: notifications.length,
      unread,
      byType: byType as NotificationStats['byType'],
      byLevel: byLevel as NotificationStats['byLevel'],
    };
  }

  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const adapter = await this.getAdapter();
    const key = `${PREFERENCES_PREFIX}${userId}`;
    
    try {
      const prefs = await adapter.load<NotificationPreferences>(key);
      if (prefs) return prefs;
    } catch {
      // ignore
    }
    
    return {
      userId,
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      updatedAt: Date.now(),
    };
  }

  async updatePreferences(userId: string, prefs: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
    const adapter = await this.getAdapter();
    const current = await this.getPreferences(userId);
    const updated: NotificationPreferences = {
      ...current,
      ...prefs,
      userId,
      updatedAt: Date.now(),
    };
    
    const key = `${PREFERENCES_PREFIX}${userId}`;
    await adapter.save(key, updated);
    return updated;
  }

  async createTrigger(trigger: Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'>): Promise<NotificationTrigger> {
    const adapter = await this.getAdapter();
    const now = Date.now();
    const newTrigger: NotificationTrigger = {
      ...trigger,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    
    const key = `${TRIGGERS_PREFIX}${newTrigger.id}`;
    await adapter.save(key, newTrigger);
    return newTrigger;
  }

  async getTrigger(id: string): Promise<NotificationTrigger | null> {
    const adapter = await this.getAdapter();
    const key = `${TRIGGERS_PREFIX}${id}`;
    return adapter.load<NotificationTrigger>(key);
  }

  async listTriggers(userId: string): Promise<NotificationTrigger[]> {
    const adapter = await this.getAdapter();
    const keys = await adapter.list(TRIGGERS_PREFIX);
    const triggers: NotificationTrigger[] = [];
    
    for (const key of keys) {
      const data = await adapter.load<NotificationTrigger>(key);
      if (data) triggers.push(data);
    }
    
    return triggers.filter(t => t.name.startsWith(userId) || true);
  }

  async updateTrigger(id: string, patch: Partial<NotificationTrigger>): Promise<NotificationTrigger | null> {
    const adapter = await this.getAdapter();
    const key = `${TRIGGERS_PREFIX}${id}`;
    const existing = await adapter.load<NotificationTrigger>(key);
    
    if (!existing) return null;
    
    const updated: NotificationTrigger = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    };
    
    await adapter.save(key, updated);
    return updated;
  }

  async deleteTrigger(id: string): Promise<boolean> {
    const adapter = await this.getAdapter();
    const key = `${TRIGGERS_PREFIX}${id}`;
    
    try {
      await adapter.delete(key);
      return true;
    } catch {
      return false;
    }
  }
}

export const notificationStore = new NotificationStoreImpl();