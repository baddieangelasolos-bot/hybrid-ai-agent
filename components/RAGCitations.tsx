'use client';

import { useState, useMemo } from 'react';
import { Icon } from '@/components/Icons';

interface CitationDisplayProps {
  citations: Citation[];
  compact?: boolean;
  onCitationClick?: (citation: Citation) => void;
}

export interface Citation {
  id: string;
  documentId: string;
  text: string;
  source: string;
  chunkIndex: number;
  score: number;
  metadata: Record<string, unknown>;
}

export function CitationDisplay({ citations, compact = false, onCitationClick }: CitationDisplayProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  
  if (!citations || citations.length === 0) return null;
  
  const citationGroups = useMemo(() => {
    // Group citations by source
    const groups = new Map<string, Citation[]>();
    for (const citation of citations) {
      const key = citation.source || 'unknown';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(citation);
    }
    return groups;
  }, [citations]);
  
  if (compact) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted">
        <Icon name="book" size={12} />
        <span>{citations.length} source{citations.length > 1 ? 's' : ''}</span>
        {citationGroups.size > 1 && (
          <span className="flex items-center gap-1">
            {Array.from(citationGroups.entries()).map(([source, cites], i) => (
              <button
                key={source}
                onClick={() => onCitationClick?.(cites[0])}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] hover:bg-[color:var(--hover)] transition"
                title={`${cites.length} chunk${cites.length > 1 ? 's' : ''} from ${source}`}
              >
                <Icon name="file" size={10} />
                <span className="truncate max-w-[120px]">{source}</span>
                <span className="bg-[color:var(--accent)]/20 text-[color:var(--accent)] px-1.5 rounded">{cites.length}</span>
              </button>
            ))}
          </span>
        )}
      </div>
    );
  }
  
  return (
    <div className="mt-3 border-t border-[color:var(--line)] pt-3">
      <div className="flex items-center gap-2 text-xs font-medium text-muted mb-2">
        <Icon name="book" size={12} />
        <span>Sources ({citations.length})</span>
      </div>
      
      <div className="space-y-2">
        {Array.from(citationGroups.entries()).map(([source, cites], groupIndex) => (
          <div key={source} className="glass rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Icon name="file" size={14} className="text-muted" />
                <span className="font-medium truncate max-w-[300px]">{source}</span>
                <span className="text-xs bg-[color:var(--accent)]/20 text-[color:var(--accent)] px-2 py-0.5 rounded">
                  {cites.length} chunk{cites.length > 1 ? 's' : ''}
                </span>
              </div>
              {cites.length > 1 && (
                <button
                  onClick={() => setExpandedIndex(expandedIndex === groupIndex ? null : groupIndex)}
                  className="ghost-btn text-xs px-2 py-1"
                >
                  <Icon name={expandedIndex === groupIndex ? 'up' : 'down'} size={12} />
                  {expandedIndex === groupIndex ? 'Hide' : 'Show'} chunks
                </button>
              )}
            </div>
            
            {(expandedIndex === groupIndex || cites.length === 1) && (
              <div className="space-y-2 ml-6 border-l-2 border-[color:var(--line)] pl-3">
                {cites.map((citation, citeIndex) => (
                  <div key={`${source}-${citeIndex}`} className="text-sm">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[color:var(--accent)] font-mono text-xs">[{citation.id}]</span>
                      <span className="text-xs text-muted">
                        Score: {(citation.score * 100).toFixed(1)}%
                        {citation.chunkIndex !== undefined && ` • Chunk: ${citation.chunkIndex}`}
                      </span>
                    </div>
                    <div className="bg-black/20 rounded p-2 text-xs font-mono text-muted max-h-32 overflow-y-auto">
                      {citation.text}
                    </div>
                    {citation.metadata && Object.keys(citation.metadata).length > 0 && (
                      <details className="text-xs">
                        <summary className="text-muted cursor-pointer">Metadata</summary>
                        <pre className="mt-1 p-2 bg-black/20 rounded overflow-auto max-h-24">
                          {JSON.stringify(citation.metadata, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function InlineCitation({ citation, onClick }: { citation: Citation; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[color:var(--accent)]/10 text-[color:var(--accent)] text-[10px] font-mono hover:bg-[color:var(--accent)]/20 transition cursor-pointer"
      title={citation.text.slice(0, 100) + '...'}
    >
      <Icon name="book" size={9} />
      [{citation.id}]
    </button>
  );
}