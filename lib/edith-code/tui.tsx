import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { render, Box, Text, useInput, useStdout, useFocus } from 'ink';
import TextInput from 'ink-text-input';
import { WebSocket } from 'ws';
import chalk from 'chalk';
import boxen from 'boxen';
import { edithCodeManager, type CodeSession, type TuiLayout } from './manager';
import { syncIn, syncOut } from './sync';

const COLORS = {
  primary: 'greenBright',
  secondary: 'magentaBright',
  accent: 'yellowBright',
  danger: 'redBright',
  warning: 'yellowBright',
  info: 'blueBright',
  muted: 'gray',
  background: 'black',
  surface: 'black',
  border: 'gray',
  text: 'white',
  textMuted: 'gray',
};

type Panel = 'chat' | 'files' | 'diff' | 'logs' | 'tasks' | 'commandPalette';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: number;
  streaming?: boolean;
}

interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
  gitStatus?: 'added' | 'modified' | 'deleted' | 'untracked' | 'ignored' | 'clean';
  expanded?: boolean;
  depth: number;
}

interface DiffLine {
  type: 'add' | 'remove' | 'context';
  content: string;
  lineNumber?: { old?: number; new?: number };
}

interface ApprovalPrompt {
  id: string;
  sessionId: string;
  filePath: string;
  diff: string;
  onApprove: () => void;
  onDeny: () => void;
}

interface CommandPaletteItem {
  id: string;
  label: string;
  description: string;
  action: () => void;
  shortcut?: string;
}

const PanelTitle = ({ title, active, children }: { title: string; active: boolean; children?: React.ReactNode }) => (
  <Box flexDirection="row" alignItems="center" marginBottom={1}>
    <Text color={active ? COLORS.primary : COLORS.text}>{title}</Text>
    {children && <Text color={COLORS.textMuted}>{children}</Text>}
    {active && <Text color={COLORS.primary}>*</Text>}
  </Box>
);

const ChatPanel = ({ messages, onSend, streaming, isFocused }: { messages: ChatMessage[]; onSend: (text: string) => void; streaming: boolean; isFocused: boolean }) => {
  const [inputValue, setInputValue] = useState('');
  const { focus } = useFocus();

  useInput((input, key) => {
    if (key.return && input) {
      onSend(input);
      setInputValue('');
    }
  }, { isActive: isFocused });

  return (
    <Box flexDirection="column" borderStyle="single" borderColor={isFocused ? COLORS.primary : COLORS.border} paddingX={1} flexGrow={1} minHeight={10}>
      <PanelTitle title="Chat" active={isFocused}>
        <Text color={streaming ? COLORS.primary : COLORS.textMuted}>{streaming ? '|' : ''}</Text>
      </PanelTitle>
      <Box flexDirection="column" flexGrow={1} overflowY="hidden" marginBottom={1}>
        {messages.map((msg) => (
          <Box key={msg.id} flexDirection="column" marginBottom={1}>
            <Box flexDirection="row" marginBottom={0}>
              <Text color={msg.role === 'user' ? COLORS.primary : msg.role === 'assistant' ? COLORS.secondary : msg.role === 'system' ? COLORS.warning : COLORS.info} bold>
                {msg.role === 'user' ? 'You' : msg.role === 'assistant' ? 'EDITH' : msg.role.toUpperCase()}
              </Text>
              <Text color={COLORS.textMuted}>
                {new Date(msg.timestamp).toLocaleTimeString()}
              </Text>
            </Box>
            <Text color={COLORS.text}>
              {msg.content}
            </Text>
          </Box>
        ))}
      </Box>
      <Box borderStyle="single" borderTopColor={COLORS.border} paddingTop={1}>
        <TextInput
          value={inputValue}
          onChange={setInputValue}
          placeholder="Type a message... (Enter to send)"
          focus={isFocused}
        />
      </Box>
    </Box>
  );
};

const FileTreeItem = ({ node, onSelect, onToggle, selectedPath }: { node: FileNode; onSelect: (path: string) => void; onToggle: (path: string) => void; selectedPath: string }) => {
  const isSelected = selectedPath === node.path;
  const gitColor = node.gitStatus === 'added' ? 'greenBright' :
                   node.gitStatus === 'modified' ? 'yellowBright' :
                   node.gitStatus === 'deleted' ? 'redBright' :
                   node.gitStatus === 'untracked' ? 'blueBright' :
                   node.gitStatus === 'ignored' ? 'gray' : 'gray';

  const gitIcon = node.gitStatus === 'added' ? 'A' :
                  node.gitStatus === 'modified' ? 'M' :
                  node.gitStatus === 'deleted' ? 'D' :
                  node.gitStatus === 'untracked' ? '?' :
                  node.gitStatus === 'ignored' ? '!' : ' ';

  return (
    <Box flexDirection="row" paddingLeft={node.depth * 2}>
      {node.isDirectory && node.children !== undefined ? (
        <Box><Text color={gitColor}>{node.expanded ? 'v' : '>'}</Text></Box>
      ) : (
        <Box><Text> </Text></Box>
      )}
      <Text
        color={isSelected ? 'greenBright' : gitColor}
        bold={isSelected}
      >
        {gitIcon} {node.name}
      </Text>
    </Box>
  );
};

const FileTree = ({ nodes, onSelect, onToggle, selectedPath, expandedPaths, isFocused }: {
  nodes: FileNode[];
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  selectedPath: string;
  expandedPaths: Set<string>;
  isFocused: boolean;
}) => {
  const renderNodes = (nodes: FileNode[]) => {
    return nodes.map((node) => {
      const expanded = expandedPaths.has(node.path);
      const children = expanded && node.children ? renderNodes(node.children) : null;
      return (
        <Box key={node.path} flexDirection="column">
          <FileTreeItem node={{ ...node, expanded }} onSelect={onSelect} onToggle={onToggle} selectedPath={selectedPath} />
          {children}
        </Box>
      );
    });
  };

  return (
    <Box flexDirection="column" borderStyle="single" borderColor={isFocused ? COLORS.primary : COLORS.border} paddingX={1} flexGrow={1} minHeight={10}>
      <PanelTitle title="Files" active={isFocused} />
      <Box flexDirection="column" flexGrow={1}>
        {renderNodes(nodes)}
      </Box>
      <Box borderStyle="single" borderTopColor={COLORS.border} paddingTop={1} marginTop={1}>
        <Text color={COLORS.textMuted}>
          Up/Down Navigate  Left/Right Expand  Enter Select  Tab Next Panel
        </Text>
      </Box>
    </Box>
  );
};

const DiffViewer = ({ diff, isFocused }: { diff: string; isFocused: boolean }) => {
  const [scrollOffset, setScrollOffset] = useState(0);

  const diffLines = useMemo(() => {
    if (!diff) return [] as DiffLine[];
    const lines = diff.split('\n');
    const result: DiffLine[] = [];
    let oldLine = 1;
    let newLine = 1;
    
    for (const line of lines) {
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) {
        result.push({ type: 'context', content: line });
        continue;
      }
      if (line.startsWith('+')) {
        result.push({ type: 'add', content: line, lineNumber: { new: newLine++ } });
      } else if (line.startsWith('-')) {
        result.push({ type: 'remove', content: line, lineNumber: { old: oldLine++ } });
      } else {
        result.push({ type: 'context', content: line, lineNumber: { old: oldLine++, new: newLine++ } });
      }
    }
    return result;
  }, [diff]);

  useInput((input, key) => {
    if (key.upArrow) setScrollOffset((o) => Math.max(0, o - 1));
    if (key.downArrow) setScrollOffset((o) => Math.min(diffLines.length - 1, o + 1));
    if (key.pageUp) setScrollOffset((o) => Math.max(0, o - 20));
    if (key.pageDown) setScrollOffset((o) => Math.min(diffLines.length - 1, o + 20));
  }, { isActive: isFocused });

  const visibleLines = diffLines.slice(scrollOffset, scrollOffset + 30);

  return (
    <Box flexDirection="column" borderStyle="single" borderColor={isFocused ? COLORS.primary : COLORS.border} paddingX={1} flexGrow={1} minHeight={10}>
      <PanelTitle title="Diff" active={isFocused} />
      <Box flexDirection="column" flexGrow={1}>
        {visibleLines.length === 0 ? (
          <Text color={COLORS.textMuted}>No diff to display</Text>
        ) : (
          visibleLines.map((line, i) => (
            <Box key={i} flexDirection="row" paddingX={1}>
              <Text color={COLORS.textMuted}>
                {line.lineNumber?.old ?? ''}
              </Text>
              <Text color={COLORS.textMuted}>
                {line.lineNumber?.new ?? ''}
              </Text>
              <Text
                color={line.type === 'add' ? 'greenBright' :
                       line.type === 'remove' ? 'redBright' :
                       COLORS.textMuted}
              >
                {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}{line.content}
              </Text>
            </Box>
          ))
        )}
      </Box>
      <Box borderStyle="single" borderTopColor={COLORS.border} paddingTop={1} marginTop={1}>
        <Text color={COLORS.textMuted}>
          Up/Down Scroll  PgUp/PgDn  Tab Next Panel
        </Text>
      </Box>
    </Box>
  );
};

const LogsPanel = ({ logs, isFocused }: { logs: string[]; isFocused: boolean }) => {
  const [scrollOffset, setScrollOffset] = useState(0);

  useInput((input, key) => {
    if (key.upArrow) setScrollOffset((o) => Math.max(0, o - 1));
    if (key.downArrow) setScrollOffset((o) => Math.min(logs.length - 1, o + 1));
    if (key.pageUp) setScrollOffset((o) => Math.max(0, o - 20));
    if (key.pageDown) setScrollOffset((o) => Math.min(logs.length - 1, o + 20));
  }, { isActive: isFocused });

  const visibleLogs = logs.slice(Math.max(0, logs.length - 20 - scrollOffset), logs.length - scrollOffset);

  return (
    <Box flexDirection="column" borderStyle="single" borderColor={isFocused ? COLORS.primary : COLORS.border} paddingX={1} height={10}>
      <PanelTitle title="Logs" active={isFocused} />
      <Box flexDirection="column" flexGrow={1}>
        {visibleLogs.map((log, i) => (
          <Text key={i} color={COLORS.textMuted}>
            {log}
          </Text>
        ))}
      </Box>
    </Box>
  );
};

const TasksPanel = ({ session, isFocused }: { session: CodeSession | null; isFocused: boolean }) => {
  if (!session) {
    return (
      <Box borderStyle="single" borderColor={isFocused ? COLORS.primary : COLORS.border} paddingX={1} flexGrow={1} minHeight={10}>
        <PanelTitle title="Tasks" active={isFocused} />
        <Text color={COLORS.textMuted}>No active session</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" borderStyle="single" borderColor={isFocused ? COLORS.primary : COLORS.border} paddingX={1} flexGrow={1} minHeight={10}>
      <PanelTitle title="Tasks" active={isFocused} />
      <Box flexDirection="column" marginBottom={1}>
        <Box flexDirection="row" marginBottom={1}>
          <Text color={COLORS.primary} bold>Session: </Text>
          <Text>{session.title}</Text>
        </Box>
        <Box flexDirection="row" marginBottom={1}>
          <Text color={COLORS.primary} bold>Goal: </Text>
          <Text>{session.goal}</Text>
        </Box>
        <Box flexDirection="row" marginBottom={1}>
          <Text color={COLORS.primary} bold>Mode: </Text>
          <Text color={session.mode === 'build' ? COLORS.danger : COLORS.warning}>{session.mode.toUpperCase()}</Text>
        </Box>
        <Box flexDirection="row" marginBottom={1}>
          <Text color={COLORS.primary} bold>Status: </Text>
          <Text color={session.status === 'running' ? COLORS.primary : session.status === 'waiting_approval' ? COLORS.warning : COLORS.textMuted}>
            {session.status}
          </Text>
        </Box>
        {session.requiresApproval && !session.approved && (
          <Box flexDirection="row" marginBottom={1}>
            <Text color={COLORS.danger} bold>Requires Approval</Text>
          </Box>
        )}
        {session.repository && (
          <Box flexDirection="row" marginBottom={1}>
            <Text color={COLORS.primary} bold>Repo: </Text>
            <Text>{session.repository}</Text>
          </Box>
        )}
        {session.branch && (
          <Box flexDirection="row" marginBottom={1}>
            <Text color={COLORS.primary} bold>Branch: </Text>
            <Text color={COLORS.primary}>{session.branch}</Text>
          </Box>
        )}
      </Box>
      <Box borderStyle="single" borderTopColor={COLORS.border} paddingTop={1}>
        <Text color={COLORS.textMuted}>
          Tab to switch panels
        </Text>
      </Box>
    </Box>
  );
};

const ApprovalModal = ({ prompt, onClose }: { prompt: ApprovalPrompt | null; onClose: () => void }) => {
  if (!prompt) return null;

  useInput((input, key) => {
    if (input === 'y' || input === 'Y') {
      prompt.onApprove();
      onClose();
    }
    if (input === 'n' || input === 'N' || key.escape) {
      prompt.onDeny();
      onClose();
    }
  }, { isActive: true });

  const modalContent = boxen(
    `File: ${chalk.green(prompt.filePath)}\n\nThis change requires approval in build mode.\n\n${prompt.diff}\n\nPress Y to approve, N to deny, Esc to cancel`,
    {
      padding: 1,
      margin: 1,
      borderStyle: 'double',
      borderColor: 'yellow',
      backgroundColor: '#1e293b',
      title: 'Approval Required',
      titleAlignment: 'center',
    }
  );

  return (
    <Box>
      <Text>{modalContent}</Text>
    </Box>
  );
};

const CommandPalette = ({ isOpen, onClose, items }: { isOpen: boolean; onClose: () => void; items: CommandPaletteItem[] }) => {
  if (!isOpen) return null;

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filter, setFilter] = useState('');
  const { focus } = useFocus();

  const filteredItems = items.filter(
    (item) => item.label.toLowerCase().includes(filter.toLowerCase()) ||
              item.description.toLowerCase().includes(filter.toLowerCase())
  );

  useInput((input, key) => {
    if (key.escape) {
      onClose();
      setFilter('');
      setSelectedIndex(0);
      return;
    }
    if (key.upArrow) setSelectedIndex((i) => Math.max(0, i - 1));
    if (key.downArrow) setSelectedIndex((i) => Math.min(filteredItems.length - 1, i + 1));
    if (key.return && filteredItems[selectedIndex]) {
      filteredItems[selectedIndex].action();
      onClose();
      setFilter('');
      setSelectedIndex(0);
    }
    if (input && !key.return && !key.upArrow && !key.downArrow && !key.escape) {
      setFilter((f) => f + input);
      setSelectedIndex(0);
    }
    if (key.backspace) {
      setFilter((f) => f.slice(0, -1));
      setSelectedIndex(0);
    }
  }, { isActive: true });

  useEffect(() => {
    focus('');
  }, [isOpen]);

  return (
    <Box borderStyle="double" borderColor={COLORS.primary} height={30} paddingX={1} flexDirection="column">
      <PanelTitle title="Command Palette" active={true} />
      <TextInput
        value={filter}
        onChange={setFilter}
        placeholder="Type to filter commands... (Esc to close)"
        focus={true}
      />
      <Box flexDirection="column" marginTop={1} height={20}>
        {filteredItems.map((item, i) => (
          <Box
            key={item.id}
            flexDirection="row"
            justifyContent="space-between"
            paddingX={1}
            paddingY={0}
          >
            <Text color={i === selectedIndex ? 'white' : COLORS.text}>{item.label}</Text>
            <Text color={i === selectedIndex ? 'white' : COLORS.textMuted}>{item.description}</Text>
            {item.shortcut && <Text color={i === selectedIndex ? 'white' : COLORS.textMuted}>{item.shortcut}</Text>}
          </Box>
        ))}
        {filteredItems.length === 0 && (
          <Text color={COLORS.textMuted}>No matching commands</Text>
        )}
      </Box>
    </Box>
  );
};

const StatusBar = ({ activePanel, session, wsConnected, layout }: {
  activePanel: Panel;
  session: CodeSession | null;
  wsConnected: boolean;
  layout: TuiLayout;
}) => {
  const panels: Panel[] = ['chat', 'files', 'diff', 'logs', 'tasks', 'commandPalette'];
  const panelLabels = { chat: 'Chat', files: 'Files', diff: 'Diff', logs: 'Logs', tasks: 'Tasks', commandPalette: 'Cmd' };

  return (
    <Box
      flexDirection="row"
      justifyContent="space-between"
      alignItems="center"
      paddingX={1}
      paddingY={0}
      borderStyle="single"
      borderColor={COLORS.border}
    >
      <Box flexDirection="row" gap={2}>
        {panels.map((p) => (
          <Text
            key={p}
            color={activePanel === p ? COLORS.primary : COLORS.textMuted}
            bold={activePanel === p}
          >
            {panelLabels[p]} {activePanel === p ? '*' : 'o'}
          </Text>
        ))}
      </Box>
      <Box flexDirection="row" gap={2}>
        {session && (
          <>
            <Text color={session.mode === 'build' ? COLORS.danger : COLORS.warning}>{session.mode.toUpperCase()}</Text>
            <Text color={session.status === 'running' ? COLORS.primary : COLORS.textMuted}>{session.status}</Text>
          </>
        )}
        <Text color={wsConnected ? COLORS.primary : COLORS.danger}>
          {wsConnected ? '* Connected' : 'o Disconnected'}
        </Text>
        <Text color={COLORS.textMuted}>{layout.cols}x{layout.rows}</Text>
      </Box>
    </Box>
  );
};

export const App = () => {
  const { stdout } = useStdout();
  const layout = edithCodeManager.getLayout(stdout.columns ?? 120, stdout.rows ?? 40);

  const [activePanel, setActivePanel] = useState<Panel>('chat');
  const [sessions, setSessions] = useState<CodeSession[]>([]);
  const [currentSession, setCurrentSession] = useState<CodeSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [fileTree, setFileTree] = useState<FileNode[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [diff, setDiff] = useState<string>('');
  const [logs, setLogs] = useState<string[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [approvalPrompt, setApprovalPrompt] = useState<ApprovalPrompt | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [ws, setWs] = useState<WebSocket | null>(null);

  const isFilesFocused = activePanel === 'files' || activePanel === 'diff' || activePanel === 'tasks';
  const isLogsFocused = activePanel === 'logs';

  const addLog = useCallback((log: string) => {
    setLogs((prev) => [...prev.slice(-200), `[${new Date().toLocaleTimeString()}] ${log}`]);
  }, []);

  const connectWebSocket = useCallback(async () => {
    try {
      const serverUrl = process.env.EDITH_SERVER_URL || 'http://localhost:3000';
      const wsUrl = serverUrl.replace(/^http/, 'ws') + '/api/edith-code/ws';
      const password = process.env.APP_PASSWORD || '';

      const socket = new WebSocket(wsUrl, {
        headers: {
          'x-app-password': password,
        },
      });

      socket.on('open', () => {
        setWsConnected(true);
        addLog('WebSocket connected');
        // Authenticate with the server
        socket.send(JSON.stringify({ type: 'init', password }));
        if (currentSession) {
          socket.send(JSON.stringify({ type: 'join', sessionId: currentSession.id }));
        }
      });

      socket.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          handleWebSocketMessage(msg);
        } catch (e) {
          addLog(`Failed to parse message: ${e}`);
        }
      });

      socket.on('close', () => {
        setWsConnected(false);
        addLog('WebSocket disconnected');
        setTimeout(connectWebSocket, 5000);
      });

      socket.on('error', (err) => {
        addLog(`WebSocket error: ${err.message}`);
      });

      setWs(socket);
    } catch (e) {
      addLog(`Failed to connect: ${e}`);
    }
  }, [currentSession, addLog]);

  const handleWebSocketMessage = useCallback((msg: any) => {
    switch (msg.type) {
      case 'session_list':
        setSessions(msg.sessions);
        if (msg.sessions.length > 0 && !currentSession) {
          setCurrentSession(msg.sessions[0]);
        }
        break;
      case 'session_created':
        setSessions((prev) => [msg.session, ...prev]);
        setCurrentSession(msg.session);
        break;
      case 'session_updated':
        setSessions((prev) => prev.map((s) => (s.id === msg.session.id ? msg.session : s)));
        if (currentSession?.id === msg.session.id) {
          setCurrentSession(msg.session);
        }
        break;
      case 'chat_message':
        setMessages((prev) => [...prev, { ...msg.message, id: msg.message.id || crypto.randomUUID() }]);
        setStreaming(false);
        break;
      case 'chat_stream':
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.messageId);
          if (idx >= 0) {
            const newMsgs = [...prev];
            newMsgs[idx] = { ...newMsgs[idx], content: newMsgs[idx].content + msg.token, streaming: true };
            return newMsgs;
          }
          return [...prev, { id: msg.messageId, role: 'assistant', content: msg.token, timestamp: Date.now(), streaming: true }];
        });
        setStreaming(true);
        break;
      case 'file_tree':
        setFileTree(msg.tree);
        break;
      case 'file_diff':
        setDiff(msg.diff);
        break;
      case 'approval_request':
        setApprovalPrompt({
          id: msg.id,
          sessionId: msg.sessionId,
          filePath: msg.filePath,
          diff: msg.diff,
          onApprove: () => { ws?.send(JSON.stringify({ type: 'approval_response', id: msg.id, approved: true })); return true; },
          onDeny: () => { ws?.send(JSON.stringify({ type: 'approval_response', id: msg.id, approved: false })); return true; },
        });
        break;
      case 'approval_response':
        setApprovalPrompt(null);
        addLog(msg.approved ? 'Change approved' : 'Change denied');
        break;
      case 'task_update':
        if (currentSession?.id === msg.sessionId) {
          setCurrentSession((s) => s ? { ...s, status: msg.status, updatedAt: Date.now() } : null);
        }
        break;
      case 'log':
        addLog(msg.message);
        break;
      default:
        addLog(`Unknown message type: ${msg.type}`);
    }
  }, [currentSession, addLog]);

  const sendMessage = useCallback((text: string) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', content: text, timestamp: Date.now() }]);
    ws.send(JSON.stringify({ type: 'chat', message: text, sessionId: currentSession?.id }));
  }, [ws, currentSession]);

  const createSession = useCallback(async (opts: { title: string; goal: string; repository?: string; mode?: 'plan' | 'build' }) => {
    await syncIn();
    const session = edithCodeManager.createSession({
      userId: 'local',
      title: opts.title,
      goal: opts.goal,
      repository: opts.repository,
      mode: opts.mode || 'plan',
      workspacePath: process.cwd(),
    });
    await syncOut();
    setSessions((prev) => [session, ...prev]);
    setCurrentSession(session);
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'create_session', session }));
    }
    addLog(`Created session: ${session.title}`);
  }, [addLog]);

  const switchSession = useCallback((sessionId: string) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (session) {
      setCurrentSession(session);
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'join', sessionId: session.id }));
      }
      addLog(`Switched to session: ${session.title}`);
    }
  }, [sessions, addLog]);

  const toggleFileExpand = useCallback((path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const selectFile = useCallback((path: string) => {
    setSelectedFile(path);
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'get_diff', sessionId: currentSession?.id, filePath: path }));
    }
  }, [ws, currentSession]);

  const handleKeyPress = useCallback((input: string, key: any) => {
    if (key.escape && commandPaletteOpen) {
      setCommandPaletteOpen(false);
      return;
    }
    if (key.ctrl && key.name === 'p') {
      setCommandPaletteOpen(true);
      return;
    }
    if (key.tab) {
      const panels: Panel[] = ['chat', 'files', 'diff', 'logs', 'tasks', 'commandPalette'];
      const idx = panels.indexOf(activePanel);
      setActivePanel(panels[(idx + 1) % panels.length]);
      return;
    }
    if (key.ctrl && key.name === 'n') {
      createSession({ title: 'New Session', goal: 'New coding task' });
      return;
    }
    if (key.ctrl && key.name === 's') {
      switchSession(sessions[0]?.id || '');
      return;
    }
  }, [activePanel, commandPaletteOpen, createSession, sessions, switchSession]);

  useInput(handleKeyPress);

  useEffect(() => {
    connectWebSocket();
    syncIn().then(() => {
      setSessions(edithCodeManager.listSessions('local'));
      const lastSession = edithCodeManager.listSessions('local')[0];
      if (lastSession) setCurrentSession(lastSession);
    });
    return () => {
      ws?.close();
    };
  }, []);

  const commandPaletteItems: CommandPaletteItem[] = useMemo(() => [
    { id: 'new_session', label: 'New Session', description: 'Create a new coding session', action: () => createSession({ title: 'New Session', goal: 'New coding task' }), shortcut: 'Ctrl+N' },
    { id: 'switch_session', label: 'Switch Session', description: 'Switch to another session', action: () => {}, shortcut: 'Ctrl+S' },
    { id: 'toggle_mode', label: 'Toggle Plan/Build Mode', description: 'Switch between plan and build mode', action: () => {
      if (currentSession) {
        edithCodeManager.setMode(currentSession.id, currentSession.mode === 'plan' ? 'build' : 'plan');
        setCurrentSession((s) => s ? { ...s, mode: s.mode === 'plan' ? 'build' : 'plan' } : null);
      }
    }, shortcut: 'Ctrl+M' },
    { id: 'approve_build', label: 'Approve Build', description: 'Approve current build session', action: () => {
      if (currentSession && currentSession.requiresApproval) {
        edithCodeManager.setApproval(currentSession.id, true);
        setCurrentSession((s) => s ? { ...s, approved: true, status: 'running' } : null);
      }
    }, shortcut: 'Ctrl+A' },
    { id: 'create_branch', label: 'Create Feature Branch', description: 'Create a GitHub feature branch', action: async () => {
      if (currentSession) {
        try {
          const branch = await edithCodeManager.createFeatureBranch(currentSession.id);
          addLog(`Created branch: ${branch}`);
        } catch (e) {
          addLog(`Failed to create branch: ${e}`);
        }
      }
    }, shortcut: 'Ctrl+B' },
    { id: 'merge_branch', label: 'Merge Branch', description: 'Merge feature branch via PR', action: async () => {
      if (currentSession) {
        try {
          const result = await edithCodeManager.mergeFeatureBranch(currentSession.id);
          addLog(result.merged ? `Merged: ${result.prUrl}` : 'Merge failed');
        } catch (e) {
          addLog(`Failed to merge: ${e}`);
        }
      }
    }, shortcut: 'Ctrl+R' },
    { id: 'refresh_files', label: 'Refresh File Tree', description: 'Reload the file tree', action: () => {
      if (ws?.readyState === WebSocket.OPEN && currentSession) {
        ws.send(JSON.stringify({ type: 'get_file_tree', sessionId: currentSession.id }));
      }
    }, shortcut: 'Ctrl+F' },
    { id: 'clear_logs', label: 'Clear Logs', description: 'Clear the logs panel', action: () => setLogs([]), shortcut: 'Ctrl+L' },
    { id: 'quit', label: 'Quit', description: 'Exit the TUI', action: () => { ws?.close(); process.exit(0); }, shortcut: 'Ctrl+Q' },
  ], [currentSession, createSession, addLog, ws]);

  const rightTopPanel = activePanel === 'files' ? (
    <FileTree
      nodes={fileTree}
      onSelect={selectFile}
      onToggle={toggleFileExpand}
      selectedPath={selectedFile}
      expandedPaths={expandedPaths}
      isFocused={isFilesFocused}
    />
  ) : activePanel === 'diff' ? (
    <DiffViewer diff={diff} isFocused={isFilesFocused} />
  ) : activePanel === 'tasks' ? (
    <TasksPanel session={currentSession} isFocused={isFilesFocused} />
  ) : (
    <FileTree
      nodes={fileTree}
      onSelect={selectFile}
      onToggle={toggleFileExpand}
      selectedPath={selectedFile}
      expandedPaths={expandedPaths}
      isFocused={isFilesFocused}
    />
  );

  const rightBottomPanel = (
    <LogsPanel logs={logs} isFocused={isLogsFocused} />
  );

  return (
    <Box flexDirection="column" height="100%">
      <Box flexDirection="row" flexGrow={1} minHeight={0}>
        <Box width="50%" minWidth={40} flexGrow={1}>
          <ChatPanel messages={messages} onSend={sendMessage} streaming={streaming} isFocused={activePanel === 'chat'} />
        </Box>
        <Box width="50%" minWidth={40} flexGrow={1} flexDirection="column" minHeight={0}>
          <Box flexGrow={1} minHeight={0}>{rightTopPanel}</Box>
          <Box height={10} minHeight={8}>{rightBottomPanel}</Box>
        </Box>
      </Box>
      <StatusBar activePanel={activePanel} session={currentSession} wsConnected={wsConnected} layout={layout} />
      <ApprovalModal prompt={approvalPrompt} onClose={() => setApprovalPrompt(null)} />
      <CommandPalette isOpen={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} items={commandPaletteItems} />
    </Box>
  );
};

export async function runTui(): Promise<void> {
  await syncIn();
  const sessions = edithCodeManager.listSessions('local');
  
  const { unmount } = render(<App />);

  process.on('SIGINT', () => {
    unmount();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    unmount();
    process.exit(0);
  });
}

export default App;