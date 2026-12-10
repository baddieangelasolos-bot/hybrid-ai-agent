'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { Icon } from '@/components/Icons';
import { useApp } from './AppProviders';

interface Document {
  id: string;
  name: string;
  type: string;
  size: number;
  status: 'pending' | 'processing' | 'indexed' | 'error';
  chunks?: number;
  error?: string;
  uploadedAt: number;
}

interface RAGStats {
  totalDocuments: number;
  totalChunks: number;
  vectorStore: string;
  lastIndexed: number | null;
}

export function RAGDocumentManager() {
  const { settings, setSetting } = useApp();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [stats, setStats] = useState<RAGStats>({
    totalDocuments: 0,
    totalChunks: 0,
    vectorStore: 'memory',
    lastIndexed: null,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Load documents on mount
  useEffect(() => {
    loadDocuments();
    loadStats();
  }, []);
  
  async function loadDocuments() {
    try {
      const res = await fetch('/api/rag/native/documents');
      if (res.ok) {
        const data = await res.json();
        setDocuments(data.documents || []);
      }
    } catch (e) {
      console.error('Failed to load documents:', e);
    }
  }
  
  async function loadStats() {
    try {
      const res = await fetch('/api/rag/native/stats');
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (e) {
      console.error('Failed to load stats:', e);
    }
  }
  
  async function handleUpload(files: FileList) {
    setIsLoading(true);
    const formData = new FormData();
    
    for (const file of Array.from(files)) {
      formData.append('files', file);
    }
    
    try {
      const res = await fetch('/api/rag/native/upload', {
        method: 'POST',
        body: formData,
      });
      
      if (res.ok) {
        await loadDocuments();
        await loadStats();
      } else {
        const err = await res.json();
        alert('Upload failed: ' + (err.message || 'Unknown error'));
      }
    } catch (e) {
      alert('Upload failed: ' + (e instanceof Error ? e.message : 'Unknown error'));
    } finally {
      setIsLoading(false);
    }
  }
  
  async function handleDelete(docId: string) {
    setShowDeleteConfirm(null);
    try {
      const res = await fetch(`/api/rag/native/documents/${docId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await loadDocuments();
        await loadStats();
      } else {
        alert('Delete failed');
      }
    } catch (e) {
      alert('Delete failed: ' + (e instanceof Error ? e.message : 'Unknown error'));
    }
  }
  
  async function handleReindex() {
    setIsLoading(true);
    try {
      const res = await fetch('/api/rag/native/reindex', { method: 'POST' });
      if (res.ok) {
        await loadDocuments();
        await loadStats();
      } else {
        alert('Reindex failed');
      }
    } catch (e) {
      alert('Reindex failed');
    } finally {
      setIsLoading(false);
    }
  }
  
  async function handleClearAll() {
    if (!confirm('Delete ALL documents? This cannot be undone.')) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/rag/native/documents', { method: 'DELETE' });
      if (res.ok) {
        await loadDocuments();
        await loadStats();
      } else {
        alert('Clear failed');
      }
    } catch (e) {
      alert('Clear failed');
    } finally {
      setIsLoading(false);
    }
  }
  
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  }, []);
  
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  }, []);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files.length > 0) {
      handleUpload(e.dataTransfer.files);
    }
  }, []);
  
  const formatSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };
  
  const formatDate = (ts: number) => {
    return new Date(ts).toLocaleString();
  };
  
  const getStatusColor = (status: Document['status']) => {
    switch (status) {
      case 'indexed': return 'text-green-400';
      case 'processing': return 'text-yellow-400';
      case 'pending': return 'text-blue-400';
      case 'error': return 'text-red-400';
    }
  };
  
  const getStatusIcon = (status: Document['status']) => {
    switch (status) {
      case 'indexed': return 'check';
      case 'processing': return 'refresh';
      case 'pending': return 'activity';
      case 'error': return 'alert';
    }
  };
  
  return (
    <div className="rag-manager glass-strong rounded-2xl p-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-2">
          <Icon name="activity" size={20} className="text-purple-400" />
          <h2 className="text-lg font-semibold">RAG Document Manager</h2>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={handleReindex} 
            disabled={isLoading}
            className="ghost-btn text-sm px-3 py-1.5"
          >
            <Icon name="refresh" size={14} className={isLoading ? 'animate-spin' : ''} />
            Reindex
          </button>
          <button 
            onClick={handleClearAll} 
            disabled={isLoading || documents.length === 0}
            className="ghost-btn text-sm px-3 py-1.5 text-red-400"
          >
            <Icon name="trash" size={14} />
            Clear All
          </button>
        </div>
      </div>
      
      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="glass rounded-xl p-3">
          <div className="text-2xl font-bold text-purple-400">{stats.totalDocuments}</div>
          <div className="text-xs text-muted">Documents</div>
        </div>
        <div className="glass rounded-xl p-3">
          <div className="text-2xl font-bold text-cyan-400">{stats.totalChunks}</div>
          <div className="text-xs text-muted">Chunks</div>
        </div>
        <div className="glass rounded-xl p-3">
          <div className="text-sm font-bold capitalize">{stats.vectorStore}</div>
          <div className="text-xs text-muted">Vector Store</div>
        </div>
        <div className="glass rounded-xl p-3">
          <div className="text-sm font-bold">
            {stats.lastIndexed ? formatDate(stats.lastIndexed) : 'Never'}
          </div>
          <div className="text-xs text-muted">Last Indexed</div>
        </div>
      </div>
      
      {/* Drop Zone */}
      <div
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
          dragActive 
            ? 'border-purple-400 bg-purple-400/10' 
            : 'border-muted/30 hover:border-purple-400/50'
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md,.json"
          onChange={(e) => e.target.files && handleUpload(e.target.files)}
          className="hidden"
        />
        <Icon name={dragActive ? 'download' : 'upload'} size={32} className="mx-auto mb-2 text-muted" />
        <p className="text-sm text-muted mb-1">
          {dragActive ? 'Drop files here...' : 'Drag & drop or click to upload'}
        </p>
        <p className="text-xs text-muted">PDF, DOCX, TXT, MD, JSON (max 10MB each)</p>
      </div>
      
      {/* Document List */}
      {documents.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-medium text-muted mb-3 uppercase tracking-wide">
            Documents ({documents.length})
          </h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {documents.map((doc) => (
              <div 
                key={doc.id} 
                className="glass rounded-lg p-3 flex items-center gap-3 hover:bg-[color:var(--hover)] transition"
              >
                <div className={`flex items-center justify-center w-10 h-10 rounded-lg ${
                  doc.type === 'application/pdf' ? 'bg-red-500/20 text-red-400' :
                  doc.type.includes('word') ? 'bg-blue-500/20 text-blue-400' :
                  'bg-green-500/20 text-green-400'
                }`}>
                  <Icon 
                    name={doc.type === 'application/pdf' ? 'file' : 'file'} 
                    size={18} 
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{doc.name}</p>
                  <div className="flex items-center gap-3 text-xs text-muted">
                    <span>{formatSize(doc.size)}</span>
                    <span>•</span>
                    <span>{formatDate(doc.uploadedAt)}</span>
                    {doc.chunks && <span>{doc.chunks} chunks</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`flex items-center gap-1 text-xs ${getStatusColor(doc.status)}`}>
                    <Icon name={getStatusIcon(doc.status)} size={12} />
                    {doc.status}
                  </span>
                  {doc.error && (
                    <button 
                      className="ghost-btn text-red-400 text-xs px-2 py-1"
                      onClick={() => alert(doc.error)}
                      title="View error"
                    >
                      <Icon name="alert" size={12} />
                    </button>
                  )}
                  <button
                    onClick={() => setShowDeleteConfirm(doc.id)}
                    className="ghost-btn text-red-400 p-1.5"
                    title="Delete"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      
      {documents.length === 0 && !isLoading && (
        <div className="mt-6 text-center py-8 text-muted">
          <Icon name="activity" size={32} className="mx-auto mb-2 opacity-50" />
          <p>No documents uploaded yet</p>
          <p className="text-xs mt-1">Upload documents to enable RAG-powered chat</p>
        </div>
      )}
      
      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setShowDeleteConfirm(null)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative glass-strong rounded-2xl p-6 w-full max-w-md">
            <h3 className="font-semibold mb-2">Delete Document?</h3>
            <p className="text-sm text-muted mb-4">This will remove the document and all its chunks from the vector store.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowDeleteConfirm(null)} className="ghost-btn px-4 py-2">Cancel</button>
              <button 
                onClick={() => handleDelete(showDeleteConfirm)}
                className="neon-btn px-4 py-2 text-red-400 border-red-400"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}