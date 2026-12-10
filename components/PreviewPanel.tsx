'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Icon } from '@/components/Icons';
import { usePreviewEngine, type PreviewFile, type ConsoleMessage } from '@/lib/preview/engine';

interface PreviewPanelProps {
  files: PreviewFile[];
  title?: string;
  onClose?: () => void;
  onFullscreen?: () => void;
}

const PREVIEW_STATE_KEY = 'edith-preview-panel-state';

interface PreviewPanelState {
  deviceFrame: 'none' | 'mobile' | 'tablet' | 'desktop';
  consoleFilter: 'all' | 'error' | 'warn' | 'log' | 'info';
  showConsole: boolean;
  isFullscreen: boolean;
}

function loadPreviewState(): PreviewPanelState {
  if (typeof window === 'undefined') return getDefaultState();
  try {
    const stored = localStorage.getItem(PREVIEW_STATE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return { ...getDefaultState(), ...parsed };
    }
  } catch {
    // Ignore parse errors
  }
  return getDefaultState();
}

function getDefaultState(): PreviewPanelState {
  return {
    deviceFrame: 'none',
    consoleFilter: 'all',
    showConsole: false,
    isFullscreen: false,
  };
}

function savePreviewState(state: PreviewPanelState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREVIEW_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function PreviewPanel({ files, title, onClose, onFullscreen }: PreviewPanelProps) {
  const initialState = loadPreviewState();
  const [isFullscreen, setIsFullscreen] = useState(initialState.isFullscreen);
  const [showConsole, setShowConsole] = useState(initialState.showConsole);
  const [consoleFilter, setConsoleFilter] = useState(initialState.consoleFilter);
  const [deviceFrame, setDeviceFrame] = useState(initialState.deviceFrame);
  
  // Save state when it changes
  useEffect(() => {
    savePreviewState({ deviceFrame, consoleFilter, showConsole, isFullscreen });
  }, [deviceFrame, consoleFilter, showConsole, isFullscreen]);
  
  const {
    projectType,
    previewHTML,
    consoleMessages,
    isLoading,
    error,
    iframeRef,
    buildPreview,
    refresh,
    clearConsole,
  } = usePreviewEngine(files);
  
  // Rebuild when files change
  useEffect(() => {
    if (files.length > 0) {
      buildPreview(files);
    }
  }, [files, buildPreview]);
  
  // Filter console messages
  const filteredMessages = consoleMessages.filter(msg => 
    consoleFilter === 'all' || msg.type === consoleFilter
  );
  
  // Error counts for badge
  const errorCount = consoleMessages.filter(m => m.type === 'error').length;
  const warnCount = consoleMessages.filter(m => m.type === 'warn').length;
  
  // Device frame styles
  const getDeviceFrameStyle = () => {
    switch (deviceFrame) {
      case 'mobile':
        return { width: '375px', height: '667px', borderRadius: '24px', boxShadow: '0 0 0 8px #333, 0 0 0 10px #111' };
      case 'tablet':
        return { width: '768px', height: '1024px', borderRadius: '16px', boxShadow: '0 0 0 6px #444' };
      case 'desktop':
        return { width: '100%', height: '100%', borderRadius: '0', boxShadow: 'none' };
      default:
        return { width: '100%', height: '100%', borderRadius: '0', boxShadow: 'none' };
    }
  };
  
  if (isLoading) {
    return (
      <div className="preview-panel loading">
        <div className="preview-toolbar">
          <span className="preview-title">{title || 'Preview'}</span>
          <div className="spinner" />
        </div>
        <div className="preview-content">
          <div className="loading-overlay">Building preview...</div>
        </div>
      </div>
    );
  }
  
  if (error) {
    return (
      <div className="preview-panel error">
        <div className="preview-toolbar">
          <span className="preview-title">{title || 'Preview'}</span>
          <button onClick={onClose} className="toolbar-btn" title="Close">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="preview-content">
          <div className="error-message">
            <Icon name="alert" size={32} />
            <p>Preview Error</p>
            <pre>{error}</pre>
            <button onClick={refresh} className="btn-retry">
              <Icon name="refresh" size={16} /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  }
  
  const toolbarButtons = (
    <>
      <div className="toolbar-group">
        <span className="project-type-badge">{projectType}</span>
        {errorCount > 0 && (
          <span className="console-badge error" title={`${errorCount} errors`}>
            <Icon name="alert" size={12} /> {errorCount}
          </span>
        )}
        {warnCount > 0 && (
          <span className="console-badge warn" title={`${warnCount} warnings`}>
            <Icon name="alert" size={12} /> {warnCount}
          </span>
        )}
      </div>
      
      <div className="toolbar-group">
        <select 
          value={deviceFrame} 
          onChange={e => setDeviceFrame(e.target.value as any)}
          className="device-select"
          title="Device frame"
        >
          <option value="none">🖥️ Desktop</option>
          <option value="mobile">📱 Mobile</option>
          <option value="tablet">📟 Tablet</option>
          <option value="desktop">💻 Desktop</option>
        </select>
      </div>
      
      <div className="toolbar-group">
        <button onClick={refresh} className="toolbar-btn" title="Refresh (Cmd+R)">
          <Icon name="refresh" size={16} />
        </button>
        <button onClick={() => setShowConsole(!showConsole)} className={`toolbar-btn ${showConsole ? 'active' : ''}`} title="Console">
          <Icon name="terminal" size={16} />
        </button>
        <button onClick={onFullscreen} className="toolbar-btn" title="Fullscreen">
          <Icon name={isFullscreen ? 'code' : 'activity'} size={16} />
        </button>
        <button onClick={onClose} className="toolbar-btn" title="Close">
          <Icon name="x" size={16} />
        </button>
      </div>
    </>
  );
  
  return (
    <div className={`preview-panel ${isFullscreen ? 'fullscreen' : ''}`}>
      <div className="preview-toolbar">
        <span className="preview-title">{title || 'Live Preview'}</span>
        {toolbarButtons}
      </div>
      
      <div className="preview-content">
        <div 
          className="preview-frame-wrapper"
          style={getDeviceFrameStyle()}
        >
          <iframe
            ref={iframeRef}
            srcDoc={previewHTML}
            sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-fullscreen"
            className="preview-iframe"
            title="Interactive Preview"
          />
        </div>
      </div>
      
      {showConsole && (
        <div className="preview-console">
          <div className="console-header">
            <span>Console</span>
            <div className="console-controls">
              <select value={consoleFilter} onChange={e => setConsoleFilter(e.target.value as any)} className="console-filter">
                <option value="all">All</option>
                <option value="error">Errors</option>
                <option value="warn">Warnings</option>
                <option value="log">Logs</option>
                <option value="info">Info</option>
              </select>
              <button onClick={clearConsole} className="toolbar-btn" title="Clear">
                <Icon name="trash" size={14} />
              </button>
            </div>
          </div>
          <div className="console-messages">
            {filteredMessages.length === 0 ? (
              <div className="console-empty">No console messages</div>
            ) : (
              filteredMessages.map((msg, i) => (
                <div key={i} className={`console-message ${msg.type}`}>
                  <span className="console-time">
                    {new Date(msg.timestamp).toLocaleTimeString()}
                  </span>
                  <span className="console-type">{msg.type.toUpperCase()}</span>
                  <span className="console-text">{msg.message}</span>
                  {msg.source && <span className="console-source">{msg.source}</span>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// CSS-in-JS styles (or use CSS modules)
const styles = `
.preview-panel {
  display: flex;
  flex-direction: column;
  background: var(--bg-secondary, #1e1e1e);
  border: 1px solid var(--border-color, #333);
  border-radius: 8px;
  overflow: hidden;
  font-family: system-ui, sans-serif;
  height: 100%;
  min-height: 400px;
}

.preview-panel.fullscreen {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9999;
  border-radius: 0;
  height: 100vh;
}

.preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--bg-tertiary, #252525);
  border-bottom: 1px solid var(--border-color, #333);
  gap: 12px;
  flex-wrap: wrap;
}

.preview-title {
  font-weight: 600;
  font-size: 14px;
  color: var(--text-primary, #fff);
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.project-type-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--accent-bg, #3b82f6);
  color: white;
  text-transform: uppercase;
  font-weight: 600;
}

.console-badge {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.console-badge.error { background: #ef4444; color: white; }
.console-badge.warn { background: #f59e0b; color: white; }

.device-select {
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border-color, #333);
  background: var(--bg-secondary, #1e1e1e);
  color: var(--text-primary, #fff);
  font-size: 12px;
}

.toolbar-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary, #aaa);
  cursor: pointer;
  transition: all 0.15s ease;
}

.toolbar-btn:hover {
  background: var(--bg-hover, #333);
  color: var(--text-primary, #fff);
}

.toolbar-btn.active {
  background: var(--accent-bg, #3b82f6);
  color: white;
}

.preview-content {
  flex: 1;
  position: relative;
  overflow: hidden;
  background: white;
}

.preview-frame-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 400px;
  background: #f0f0f0;
  padding: 20px;
  box-sizing: border-box;
}

.preview-iframe {
  width: 100%;
  height: 100%;
  min-height: 400px;
  border: none;
  border-radius: 4px;
  background: white;
  box-shadow: 0 4px 20px rgba(0,0,0,0.1);
}

.preview-panel.fullscreen .preview-frame-wrapper {
  padding: 0;
}

.preview-panel.fullscreen .preview-iframe {
  border-radius: 0;
  box-shadow: none;
}

.preview-console {
  border-top: 1px solid var(--border-color, #333);
  background: var(--bg-tertiary, #1a1a1a);
  max-height: 200px;
  display: flex;
  flex-direction: column;
}

.console-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--bg-secondary, #1e1e1e);
  border-bottom: 1px solid var(--border-color, #333);
  font-size: 12px;
  font-weight: 600;
}

.console-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.console-filter {
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border-color, #333);
  background: var(--bg-secondary, #1e1e1e);
  color: var(--text-primary, #fff);
  font-size: 11px;
}

.console-messages {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  font-family: 'Monaco', 'Menlo', monospace;
  font-size: 11px;
  line-height: 1.5;
}

.console-empty {
  color: var(--text-muted, #666);
  text-align: center;
  padding: 20px;
}

.console-message {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 4px;
  margin-bottom: 4px;
  word-break: break-word;
}

.console-message:hover {
  background: var(--bg-hover, #333);
}

.console-time {
  color: var(--text-muted, #666);
  font-size: 10px;
  white-space: nowrap;
}

.console-type {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 2px;
  font-weight: 600;
  text-transform: uppercase;
  white-space: nowrap;
}

.console-message.error .console-type { background: #ef4444; color: white; }
.console-message.warn .console-type { background: #f59e0b; color: white; }
.console-message.log .console-type { background: #3b82f6; color: white; }
.console-message.info .console-type { background: #22c55e; color: white; }

.console-text {
  flex: 1;
  color: var(--text-primary, #fff);
}

.console-source {
  color: var(--text-muted, #666);
  font-size: 10px;
}

.loading-overlay, .error-message {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 300px;
  padding: 20px;
  text-align: center;
  color: var(--text-secondary, #aaa);
}

.error-message pre {
  background: #1a1a1a;
  padding: 12px;
  border-radius: 6px;
  overflow: auto;
  max-width: 100%;
  text-align: left;
  font-size: 12px;
  color: #f87171;
}

.btn-retry {
  margin-top: 12px;
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: var(--accent-bg, #3b82f6);
  color: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid var(--border-color, #333);
  border-top-color: var(--accent, #3b82f6);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
`;

// Inject styles
if (typeof document !== 'undefined' && !document.getElementById('preview-panel-styles')) {
  const styleEl = document.createElement('style');
  styleEl.id = 'preview-panel-styles';
  styleEl.textContent = styles;
  document.head.appendChild(styleEl);
}