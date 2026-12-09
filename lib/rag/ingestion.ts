/**
 * Document ingestion for RAG system.
 * Supports PDF (pdf-parse), DOCX (mammoth), TXT, and Markdown.
 * Includes chunking with overlap and metadata extraction.
 */

import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { embedChunks } from './embeddings';

export type DocumentType = 'pdf' | 'docx' | 'txt' | 'md' | 'unknown';

export interface DocumentMetadata {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  createdAt?: Date;
  modifiedAt?: Date;
  pageCount?: number;
  wordCount?: number;
  language?: string;
  source?: string;
  sourceId?: string;
}

export interface DocumentChunk {
  id: string;
  text: string;
  index: number;
  startChar: number;
  endChar: number;
  metadata: DocumentMetadata;
  embedding?: number[];
  tokenCount: number;
}

export interface IngestionOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  chunkStrategy?: 'fixed' | 'sentence' | 'paragraph' | 'semantic';
  minChunkSize?: number;
  maxChunkSize?: number;
  extractMetadata?: boolean;
  generateEmbeddings?: boolean;
}

export interface IngestionResult {
  documentId: string;
  source: string;
  sourceId?: string;
  metadata: DocumentMetadata;
  chunks: DocumentChunk[];
  totalChunks: number;
  totalTokens: number;
  processingTimeMs: number;
}

const DEFAULT_OPTIONS: Required<IngestionOptions> = {
  chunkSize: 512,
  chunkOverlap: 128,
  chunkStrategy: 'paragraph',
  minChunkSize: 100,
  maxChunkSize: 1024,
  extractMetadata: true,
  generateEmbeddings: true,
};

function detectDocumentType(buffer: Buffer, filename?: string): DocumentType {
  if (filename) {
    const ext = filename.toLowerCase().split('.').pop();
    if (ext === 'pdf') return 'pdf';
    if (ext === 'docx') return 'docx';
    if (ext === 'txt') return 'txt';
    if (ext === 'md' || ext === 'markdown') return 'md';
  }
  
  if (buffer.length >= 4) {
    const header = buffer.subarray(0, 4);
    if (header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46) return 'pdf';
    if (header[0] === 0x50 && header[1] === 0x4B && header[2] === 0x03 && header[3] === 0x04) return 'docx';
  }
  
  return 'unknown';
}

async function parsePdf(buffer: Buffer): Promise<{ text: string; metadata: DocumentMetadata }> {
  const data = await pdfParse(buffer);
  const metadata: DocumentMetadata = {
    title: data.info?.Title,
    author: data.info?.Author,
    subject: data.info?.Subject,
    keywords: data.info?.Keywords ? data.info.Keywords.split(',').map((k: string) => k.trim()) : undefined,
    createdAt: data.info?.CreationDate ? new Date(data.info.CreationDate) : undefined,
    modifiedAt: data.info?.ModDate ? new Date(data.info.ModDate) : undefined,
    pageCount: data.numpages,
    wordCount: data.text.split(/\s+/).filter(Boolean).length,
  };
  return { text: data.text, metadata };
}

async function parseDocx(buffer: Buffer): Promise<{ text: string; metadata: DocumentMetadata }> {
  const result = await mammoth.extractRawText({ buffer });
  const metadata: DocumentMetadata = {
    wordCount: result.value.split(/\s+/).filter(Boolean).length,
  };
  return { text: result.value, metadata };
}

function parseTxt(buffer: Buffer): { text: string; metadata: DocumentMetadata } {
  const text = buffer.toString('utf-8');
  const metadata: DocumentMetadata = {
    wordCount: text.split(/\s+/).filter(Boolean).length,
  };
  return { text, metadata };
}

function parseMd(buffer: Buffer): { text: string; metadata: DocumentMetadata } {
  const text = buffer.toString('utf-8');
  const lines = text.split('\n');
  let title: string | undefined;
  for (const line of lines) {
    if (line.startsWith('# ')) {
      title = line.slice(2).trim();
      break;
    }
  }
  const metadata: DocumentMetadata = {
    title,
    wordCount: text.split(/\s+/).filter(Boolean).length,
  };
  return { text, metadata };
}

function chunkText(
  text: string,
  options: Required<IngestionOptions>,
  metadata: DocumentMetadata
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  const { chunkSize, chunkOverlap, chunkStrategy, minChunkSize, maxChunkSize } = options;
  
  let segments: string[] = [];
  
  switch (chunkStrategy) {
    case 'sentence':
      segments = text.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 0);
      break;
    case 'paragraph':
      segments = text.split(/\n\s*\n/).filter(s => s.trim().length > 0);
      break;
    case 'semantic':
      segments = text.split(/\n\s*\n/).filter(s => s.trim().length > 0);
      if (segments.length === 1) {
        segments = text.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 0);
      }
      break;
    case 'fixed':
    default:
      for (let i = 0; i < text.length; i += chunkSize - chunkOverlap) {
        segments.push(text.slice(i, i + chunkSize));
      }
      break;
  }
  
  let currentChunk = '';
  let chunkIndex = 0;
  let charOffset = 0;
  
  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    
    const estimatedTokens = Math.ceil(trimmed.length / 4);
    
    if (currentChunk.length + trimmed.length > maxChunkSize && currentChunk.length >= minChunkSize) {
      const startChar = charOffset - currentChunk.length;
      const endChar = charOffset;
      chunks.push({
        id: crypto.randomUUID(),
        text: currentChunk.trim(),
        index: chunkIndex++,
        startChar,
        endChar,
        metadata: { ...metadata },
        tokenCount: Math.ceil(currentChunk.length / 4),
      });
      currentChunk = currentChunk.slice(-chunkOverlap) + ' ' + trimmed;
      charOffset = endChar - chunkOverlap;
    } else {
      currentChunk += (currentChunk ? ' ' : '') + trimmed;
    }
    charOffset += trimmed.length + 1;
  }
  
  if (currentChunk.trim().length >= minChunkSize) {
    const startChar = charOffset - currentChunk.length;
    const endChar = charOffset;
    chunks.push({
      id: crypto.randomUUID(),
      text: currentChunk.trim(),
      index: chunkIndex,
      startChar,
      endChar,
      metadata: { ...metadata },
      tokenCount: Math.ceil(currentChunk.length / 4),
    });
  }
  
  return chunks;
}

export async function ingestDocument(
  buffer: Buffer,
  filename?: string,
  options: IngestionOptions = {}
): Promise<IngestionResult> {
  const startTime = Date.now();
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const documentId = crypto.randomUUID();
  const source = filename ?? `doc-${documentId}`;
  
  const docType = detectDocumentType(buffer, filename);
  
  let text: string;
  let metadata: DocumentMetadata = { source };
  
  switch (docType) {
    case 'pdf':
      ({ text, metadata } = await parsePdf(buffer));
      break;
    case 'docx':
      ({ text, metadata } = await parseDocx(buffer));
      break;
    case 'txt':
      ({ text, metadata } = parseTxt(buffer));
      break;
    case 'md':
      ({ text, metadata } = parseMd(buffer));
      break;
    default:
      ({ text, metadata } = parseTxt(buffer));
  }
  
  metadata.source = source;
  metadata.sourceId = documentId;
  
  const chunks = chunkText(text, opts, metadata);
  
  if (opts.generateEmbeddings && chunks.length > 0) {
    const chunkTexts = chunks.map(c => c.text);
    const embeddings = await embedChunks(chunkTexts);
    for (let i = 0; i < chunks.length; i++) {
      chunks[i].embedding = embeddings[i];
    }
  }
  
  const totalTokens = chunks.reduce((sum, c) => sum + c.tokenCount, 0);
  const processingTimeMs = Date.now() - startTime;
  
  return {
    documentId,
    source,
    sourceId: documentId,
    metadata,
    chunks,
    totalChunks: chunks.length,
    totalTokens,
    processingTimeMs,
  };
}

export async function ingestDocuments(
  files: Array<{ buffer: Buffer; filename?: string }>,
  options: IngestionOptions = {}
): Promise<IngestionResult[]> {
  const results: IngestionResult[] = [];
  for (const file of files) {
    const result = await ingestDocument(file.buffer, file.filename, options);
    results.push(result);
  }
  return results;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function countTokens(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}