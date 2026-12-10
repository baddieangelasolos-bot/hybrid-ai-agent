'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

export type PreviewProjectType = 
  | 'html' 
  | 'react' 
  | 'vue' 
  | 'vanilla-js' 
  | 'phaser' 
  | 'threejs' 
  | 'p5js' 
  | 'canvas-game'
  | 'unknown';

export interface PreviewFile {
  path: string;
  content: string;
}

export interface PreviewConfig {
  projectType: PreviewProjectType;
  entryPoint: string;
  files: PreviewFile[];
  sandbox: boolean;
  csp: string;
}

export interface ConsoleMessage {
  type: 'log' | 'error' | 'warn' | 'info';
  message: string;
  timestamp: number;
  source?: string;
}

/**
 * Detect project type from files
 */
export function detectProjectType(files: PreviewFile[]): PreviewProjectType {
  const fileMap = new Map(files.map(f => [f.path, f.content]));
  
  // Check for package.json with dependencies
  const packageJson = fileMap.get('package.json');
  if (packageJson) {
    try {
      const pkg = JSON.parse(packageJson);
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      
      if (deps.react || deps['react-dom']) return 'react';
      if (deps.vue) return 'vue';
      if (deps.phaser) return 'phaser';
      if (deps.three) return 'threejs';
      if (deps.p5) return 'p5js';
    } catch {
      // Ignore parse errors
    }
  }
  
  // Check for HTML files with specific patterns
  const indexHtml = fileMap.get('index.html') || fileMap.get('public/index.html');
  if (indexHtml) {
    if (indexHtml.includes('phaser')) return 'phaser';
    if (indexHtml.includes('three.js') || indexHtml.includes('three.module')) return 'threejs';
    if (indexHtml.includes('p5.js') || indexHtml.includes('p5.min')) return 'p5js';
    if (indexHtml.includes('<canvas')) return 'canvas-game';
  }
  
  // Check for React entry points
  const reactEntry = fileMap.get('src/index.tsx') || fileMap.get('src/index.jsx') || 
                     fileMap.get('src/main.tsx') || fileMap.get('src/main.jsx');
  if (reactEntry && (reactEntry.includes('React') || reactEntry.includes('createRoot'))) {
    return 'react';
  }
  
  // Check for Vue entry points
  const vueEntry = fileMap.get('src/main.ts') || fileMap.get('src/main.js');
  if (vueEntry && (vueEntry.includes('createApp') || vueEntry.includes('Vue.'))) {
    return 'vue';
  }
  
  // Check for vanilla JS with canvas
  const jsFiles = Array.from(fileMap.entries()).filter(([path]) => path.endsWith('.js') || path.endsWith('.ts'));
  for (const [, content] of jsFiles) {
    if (content.includes('canvas') && (content.includes('getContext') || content.includes('requestAnimationFrame'))) {
      return 'canvas-game';
    }
  }
  
  // Default to HTML if there's an index.html
  if (indexHtml) return 'html';
  
  // Default to vanilla JS if there are JS files
  if (jsFiles.length > 0) return 'vanilla-js';
  
  return 'unknown';
}

/**
 * Generate CSP header based on project type
 */
export function generateCSP(projectType: PreviewProjectType): string {
  const base = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; ";
  const scriptSrc = "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; ";
  const styleSrc = "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; ";
  const imgSrc = "img-src 'self' data: blob: https:; ";
  const fontSrc = "font-src 'self' data: https://fonts.gstatic.com; ";
  const connectSrc = "connect-src 'self' https: wss:; ";
  const frameSrc = "frame-src 'self'; ";
  
  let extra = '';
  switch (projectType) {
    case 'react':
    case 'vue':
      extra = "script-src-elem 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com; ";
      break;
    case 'phaser':
    case 'threejs':
    case 'p5js':
      extra = "script-src-elem 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; ";
      break;
  }
  
  return base + scriptSrc + styleSrc + imgSrc + fontSrc + connectSrc + frameSrc + extra;
}

/**
 * Generate sandbox attributes for iframe
 */
export function generateSandboxAttributes(projectType: PreviewProjectType): string {
  const base = 'allow-scripts allow-same-origin allow-forms allow-pointer-lock';
  
  switch (projectType) {
    case 'phaser':
    case 'threejs':
    case 'p5js':
    case 'canvas-game':
      return base + ' allow-fullscreen';
    default:
      return base;
  }
}

/**
 * Build preview HTML from files
 */
export function buildPreviewHTML(config: PreviewConfig): string {
  const { files, projectType, entryPoint } = config;
  const fileMap = new Map(files.map(f => [f.path, f.content]));
  
  // For HTML projects, use the index.html directly if it exists
  if (projectType === 'html' || projectType === 'phaser' || projectType === 'threejs' || projectType === 'p5js' || projectType === 'canvas-game') {
    const indexHtml = fileMap.get('index.html') || fileMap.get('public/index.html');
    if (indexHtml) {
      // Inject CSP meta tag
      const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${config.csp}">`;
      return indexHtml.replace('<head>', `<head>\n    ${cspMeta}`);
    }
  }
  
  // For React/Vue, create a minimal HTML wrapper
  if (projectType === 'react' || projectType === 'vue') {
    const entryFile = fileMap.get(entryPoint) || '';
    const rootDiv = projectType === 'react' ? '<div id="root"></div>' : '<div id="app"></div>';
    
    // Collect all JS/TS files
    const scripts = Array.from(fileMap.entries())
      .filter(([path]) => path.endsWith('.js') || path.endsWith('.jsx') || path.endsWith('.ts') || path.endsWith('.tsx'))
      .map(([path, content]) => {
        // For simplicity, inline scripts (in production, use a bundler)
        return `<script type="module">\n${content}\n</script>`;
      }).join('\n');
    
    // Collect CSS files
    const styles = Array.from(fileMap.entries())
      .filter(([path]) => path.endsWith('.css'))
      .map(([, content]) => `<style>${content}</style>`)
      .join('\n');
    
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="${config.csp}">
    <title>Edith Preview</title>
    ${styles}
</head>
<body>
    ${rootDiv}
    ${scripts}
</body>
</html>`;
  }
  
  // For vanilla JS, create HTML with all scripts
  const scripts = Array.from(fileMap.entries())
    .filter(([path]) => path.endsWith('.js') || path.endsWith('.ts'))
    .map(([path, content]) => `<script type="module">\n${content}\n</script>`)
    .join('\n');
  
  const styles = Array.from(fileMap.entries())
    .filter(([path]) => path.endsWith('.css'))
    .map(([, content]) => `<style>${content}</style>`)
    .join('\n');
  
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="${config.csp}">
    <title>Edith Preview</title>
    ${styles}
</head>
<body>
    ${scripts}
</body>
</html>`;
}

/**
 * Hook for managing preview state
 */
export function usePreviewEngine(initialFiles: PreviewFile[] = []) {
  const [projectType, setProjectType] = useState<PreviewProjectType>('unknown');
  const [previewHTML, setPreviewHTML] = useState<string>('');
  const [consoleMessages, setConsoleMessages] = useState<ConsoleMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const messagePortRef = useRef<MessagePort | null>(null);
  
  // Build preview when files change
  const buildPreview = useCallback((files: PreviewFile[]) => {
    setIsLoading(true);
    setError(null);
    
    try {
      const detectedType = detectProjectType(files);
      setProjectType(detectedType);
      
      const csp = generateCSP(detectedType);
      const entryPoint = files.find(f => 
        f.path === 'index.html' || 
        f.path === 'src/index.tsx' || 
        f.path === 'src/index.jsx' ||
        f.path === 'src/main.tsx' ||
        f.path === 'src/main.jsx' ||
        f.path === 'src/main.ts' ||
        f.path === 'src/main.js'
      )?.path || 'index.html';
      
      const config: PreviewConfig = {
        projectType: detectedType,
        entryPoint,
        files,
        sandbox: true,
        csp,
      };
      
      const html = buildPreviewHTML(config);
      setPreviewHTML(html);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to build preview');
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  // Initialize with initial files
  useEffect(() => {
    if (initialFiles.length > 0) {
      buildPreview(initialFiles);
    }
  }, [initialFiles, buildPreview]);
  
  // Handle messages from iframe (console logs, errors)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'console') {
        setConsoleMessages(prev => [...prev, {
          type: event.data.level,
          message: event.data.message,
          timestamp: Date.now(),
          source: event.data.source,
        }]);
      }
    };
    
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);
  
  // Send message to iframe
  const sendToPreview = useCallback((message: any) => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(message, '*');
    }
  }, []);
  
  // Refresh preview
  const refresh = useCallback(() => {
    if (iframeRef.current) {
      iframeRef.current.srcdoc = previewHTML;
    }
  }, [previewHTML]);
  
  // Clear console
  const clearConsole = useCallback(() => {
    setConsoleMessages([]);
  }, []);
  
  return {
    projectType,
    previewHTML,
    consoleMessages,
    isLoading,
    error,
    iframeRef,
    buildPreview,
    sendToPreview,
    refresh,
    clearConsole,
  };
}