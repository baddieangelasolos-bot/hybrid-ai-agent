'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import type { PreviewFile } from '@/lib/preview/engine';

export interface WorkspacePreview {
  id: string;
  title: string;
  files: PreviewFile[];
  timestamp: number;
  sessionId?: string;
}

const STORAGE_KEY = 'edith-workspace-previews';
const MAX_PREVIEWS = 20;

export function useWorkspacePreview() {
  const [previews, setPreviews] = useState<WorkspacePreview[]>([]);
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  
  // Load from localStorage on init
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setPreviews(parsed.slice(-MAX_PREVIEWS));
          if (parsed.length > 0) {
            setActivePreviewId(parsed[parsed.length - 1].id);
          }
        }
      }
    } catch {
      // Ignore parse errors
    }
  }, []);
  
  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(previews.slice(-MAX_PREVIEWS)));
    } catch {
      // Ignore quota errors
    }
  }, [previews]);
  
  // Called by the agent via renderMultiFileWorkspace tool
  const addPreview = useCallback((title: string, files: PreviewFile[], sessionId?: string) => {
    const id = `preview-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const preview: WorkspacePreview = {
      id,
      title,
      files,
      timestamp: Date.now(),
      sessionId,
    };
    
    setPreviews(prev => [...prev.slice(-(MAX_PREVIEWS - 1)), preview]);
    setActivePreviewId(id);
    setIsPanelOpen(true);
    
    return { id, sessionId };
  }, []);
  
  const removePreview = useCallback((id: string) => {
    setPreviews(prev => {
      const next = prev.filter(p => p.id !== id);
      if (activePreviewId === id) {
        setActivePreviewId(next.length > 0 ? next[next.length - 1].id : null);
      }
      return next;
    });
  }, [activePreviewId]);
  
  const clearAll = useCallback(() => {
    setPreviews([]);
    setActivePreviewId(null);
    setIsPanelOpen(false);
  }, []);
  
  const activePreview = previews.find(p => p.id === activePreviewId) || null;
  
  return {
    previews,
    activePreview,
    activePreviewId,
    setActivePreviewId,
    isPanelOpen,
    setIsPanelOpen,
    addPreview,
    removePreview,
    clearAll,
  };
}

/**
 * Global registry for preview callbacks from the agent
 * The agent calls renderMultiFileWorkspace which triggers this
 */
export const previewRegistry = {
  callbacks: new Set<(title: string, files: PreviewFile[], sessionId?: string) => any>(),
  
  register(callback: (title: string, files: PreviewFile[], sessionId?: string) => any) {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  },
  
  notify(title: string, files: PreviewFile[], sessionId?: string) {
    this.callbacks.forEach(cb => {
      try {
        cb(title, files, sessionId);
      } catch (e) {
        console.error('Preview callback error:', e);
      }
    });
  },
};

/**
 * Hook to connect renderMultiFileWorkspace tool results to preview panel
 */
export function usePreviewRegistry() {
  const { addPreview } = useWorkspacePreview();
  
  useEffect(() => {
    const unregister = previewRegistry.register(addPreview);
    return () => {
      if (typeof unregister === 'function') unregister();
    };
  }, [addPreview]);
  
  return null; // This hook just registers the callback
}