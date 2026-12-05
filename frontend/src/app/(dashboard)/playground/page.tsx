'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getAuthUser } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { MarkdownContent } from '@/components/web/markdown-content';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
    Bot,
    Search,
    Compass,
    ChevronRight,
    SquareTerminal,
    Pencil,
    Download,
} from 'lucide-react';

const API_BASE =
    process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:5082';

const DEFAULT_CODE = `const fib := fn (n : int) -> int => return n if n < 2 else (fib(n - 1) + fib(n - 2));

const main := fn => {
	print("Hello from Calibre!");
	let mut total := 0;

	for i in 1..10 =>
		total += i;
	
    print("sum: " & total);
	
    let result := fib(28);
	print(result);
};
`;

interface RunResult {
    ok: boolean;
    timedOut: boolean;
    output: string;
    error: string;
    exitCode: number;
}

interface ChatMessage {
    role: 'user' | 'assistant';
    text: string;
}

interface SavedScript {
    id?: string;
    userId?: string;
    name?: string;
    description?: string;
    code?: string;
    shareCode?: string;
    published?: boolean;
}

export default function PlaygroundPage() {
    const [code, setCode] = useState(DEFAULT_CODE);
    const [output, setOutput] = useState('');
    const [error, setError] = useState('');
    const [running, setRunning] = useState(false);

    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [canSend, setCanSend] = useState(true);
    const [models, setModels] = useState<string[]>(['caimex']);
    const [model, setModel] = useState('caimex');

    const chatBottomRef = useRef<HTMLDivElement>(null);

    const [scriptName, setScriptName] = useState('');
    const [savedScripts, setSavedScripts] = useState<SavedScript[]>([]);
    const [shareCode, setShareCode] = useState<string | null>(null);
    const [scriptId, setScriptId] = useState<string | null>(null);
    const [scriptPublished, setScriptPublished] = useState(false);
    const [saving, setSaving] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
    const [publicScripts, setPublicScripts] = useState<SavedScript[]>([]);

    const searchParams = useSearchParams();
    const [userId, setUserId] = useState('')

    useEffect(() => {
        const syncAuth = () =>
            setUserId(getAuthUser()?.id ?? 'anonymous')
        syncAuth()

        window.addEventListener('auth-changed', syncAuth)
        window.addEventListener('storage', syncAuth)

        return () => {
            window.removeEventListener('auth-changed', syncAuth)
            window.removeEventListener('storage', syncAuth)
        }
    }, [])

    useEffect(() => {
        const shared = searchParams.get('script');
        if (shared) {
            fetch(`${API_BASE}/api/scripts/code/${shared}`)
                .then((r) => (r.ok ? r.json() : null))
                .then((s: SavedScript | null) => {
                    if (s?.code) {
                        setCode(s.code);
                        setScriptName(s.name ?? '');
                        setShareCode(s.shareCode ?? shared);
                        setScriptId(s.id ?? null);
                        setScriptPublished(!!s.published);
                        setActiveScriptId(s.id ?? null);
                    }
                })
                .catch(() => {});
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!userId) return;

        fetch(`${API_BASE}/api/scripts/user/${userId}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((list: SavedScript[]) => setSavedScripts(list ?? []))
            .catch(() => {});

        fetch(`${API_BASE}/api/scripts/public`)
            .then((r) => (r.ok ? r.json() : []))
            .then((list: SavedScript[]) => setPublicScripts(list ?? []))
            .catch(() => {});
    }, [userId]);

    const filteredScripts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return savedScripts;

        return savedScripts.filter(
            (s) =>
                s.name?.toLowerCase().includes(q) ||
                s.description?.toLowerCase().includes(q) ||
                s.code?.toLowerCase().includes(q)
        );
    }, [savedScripts, searchQuery]);

    const filteredPublic = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        
        const list = q
            ? publicScripts.filter(
                  (s) =>
                      s.name?.toLowerCase().includes(q) ||
                      s.description?.toLowerCase().includes(q)
              )
            : publicScripts;

        return list.slice(0, 30);
    }, [publicScripts, searchQuery]);

    const loadScript = (s: SavedScript) => {
        if (s.code) {
            setCode(s.code);
            setScriptName(s.name ?? '');
            setShareCode(s.shareCode ?? null);
            setScriptId(s.id ?? null);
            setScriptPublished(!!s.published);
            setActiveScriptId(s.id ?? null);
        }
    };

    const renameScript = async (s: SavedScript) => {
        const name = window.prompt('Rename script:', s.name ?? '');
        if (!name?.trim() || !s.id) return;

        try {
            const res = await fetch(`${API_BASE}/api/scripts/${s.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name.trim() }),
            });
            
            const updated = (await res.json()) as SavedScript;
            
            setSavedScripts((prev) =>
                prev.map((x) => (x.id === s.id ? { ...x, ...updated } : x))
            );

            if (s.id === savedScripts.find((x) => x.shareCode === shareCode)?.id) {
                setScriptName(updated.name ?? name.trim());
            }
        } catch {}
    };

    const downloadScript = (s: SavedScript) => {
        if (!s.code) return;
        
        const blob = new Blob([s.code], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');

        a.href = url;
        a.download = `${(s.name ?? 'script').replace(/[^\w-]+/g, '_')}.cal`;
        a.click();
        
        URL.revokeObjectURL(url);
    };

    useEffect(() => {
        fetch(`${API_BASE}/api/ai/models`)
            .then((r) => r.json())
            .then((data: string[]) => {
                if (Array.isArray(data) && data.length > 0) {
                    setModels(data);
                    setModel((m) => (data.includes(m) ? m : data[0]));
                }
            })
            .catch(() => {});
    }, []);

    useEffect(() => {
        chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, canSend]);

    const runCode = async () => {
        setRunning(true);
        setOutput('');
        setError('');

        try {
            const res = await fetch(`${API_BASE}/api/code/run`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
            });

            const data = (await res.json()) as RunResult;
            setOutput(data.output ?? '');
            setError(data.error ?? '');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Request failed');
        } finally {
            setRunning(false);
        }
    };

    const sendMessage = async () => {
        const text = input.trim();
        if (!text || !canSend) return;

        const nextMessages: ChatMessage[] = [
            ...messages,
            { role: 'user', text },
        ];

        setMessages(nextMessages);
        setInput('');
        setCanSend(false);

        try {
            const res = await fetch(`${API_BASE}/api/code/ai`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    code,
                    model,
                    messages: nextMessages,
                }),
            });
            
            const data = (await res.json()) as { text?: string };

            setMessages((prev) => [
                ...prev,
                { role: 'assistant', text: data.text ?? '(no response)' },
            ]);
        } catch (e) {
            setMessages((prev) => [
                ...prev,
                {
                    role: 'assistant',
                    text: `Error: ${e instanceof Error ? e.message : 'Request failed'}`,
                },
            ]);
        } finally {
            setCanSend(true);
        }
    };

    const saveScript = async () => {
        const name = scriptName.trim() || 'Untitled script';
        setSaving(true);

        try {
            const res = await fetch(`${API_BASE}/api/scripts`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, name, code }),
            });
            
            const s = (await res.json()) as SavedScript;

            setShareCode(s.shareCode ?? null);
            setScriptId(s.id ?? null);
            setScriptPublished(!!s.published);
            setScriptName(s.name ?? name);
            setActiveScriptId(s.id ?? null);

            setSavedScripts((prev) => [
                { ...s, id: s.id },
                ...prev.filter((x) => x.id !== s.id),
            ]);
        } finally {
            setSaving(false);
        }
    };

    const shareScript = async () => {
        if (!shareCode) return;
        const url = `${window.location.origin}/playground?script=${shareCode}`;

        try {
            await navigator.clipboard.writeText(url);
        } catch {
            window.prompt('Copy share link:', url);
        }
    };

    const publishScript = async () => {
        if (!scriptId) return;
        const next = !scriptPublished;

        try {
            const res = await fetch(`${API_BASE}/api/scripts/${scriptId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ published: next }),
            });

            const updated = (await res.json()) as SavedScript;
            setScriptPublished(!!updated.published);
            
            setSavedScripts((prev) =>
                prev.map((x) => (x.id === scriptId ? { ...x, ...updated } : x))
            );
            
            setPublicScripts((prev) => {
                const rest = prev.filter((x) => x.id !== scriptId);
                return updated.published ? [updated, ...rest] : rest;
            });
        } catch {}
    };

    const onEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            
            const el = e.currentTarget;
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const next = code.slice(0, start) + '\t' + code.slice(end);

            setCode(next);
            
            requestAnimationFrame(() => {
                el.selectionStart = el.selectionEnd = start + 1;
            });
        }

        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            void runCode();
        }
    };

    return (
        <div className="flex h-full flex-col gap-4 p-4">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-2xl font-bold">Playground</h1>
                    <p className="text-sm text-muted-foreground">
                        Write and run small scripts. Ctrl+Enter to run.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <input
                        value={scriptName}
                        onChange={(e) => setScriptName(e.target.value)}
                        placeholder="Script name"
                        className="h-8 w-40 rounded-md border bg-background px-2 text-xs outline-none focus:ring-1 focus:ring-ring"
                    />
                    <Button
                        onClick={saveScript}
                        disabled={saving}
                        size="sm"
                        variant="secondary"
                    >
                        {saving ? 'Saving…' : 'Save'}
                    </Button>
                    <Button
                        onClick={shareScript}
                        disabled={!shareCode}
                        size="sm"
                        variant="outline"
                    >
                        Share link
                    </Button>
                    <Button
                        onClick={publishScript}
                        disabled={!scriptId}
                        size="sm"
                        variant={scriptPublished ? 'secondary' : 'outline'}
                    >
                        {scriptPublished ? 'Unpublish' : 'Publish'}
                    </Button>
                    <Button onClick={runCode} disabled={running} size="sm">
                        {running ? 'Running…' : 'Run'}
                    </Button>
                </div>
            </div>

            <style>{`
                .fc-card { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 16px; position: relative; overflow: hidden; }
                .fc-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(251,191,36,0.3), transparent); opacity: 0; transition: opacity 0.25s; }
                .fc-input { background: rgba(255,255,255,0.05) !important; border: 1px solid rgba(255,255,255,0.1) !important; color: #fafaf9 !important; border-radius: 10px !important; transition: border-color 0.2s !important; }
                .fc-input:focus { border-color: rgba(251,191,36,0.4) !important; outline: none !important; box-shadow: 0 0 0 3px rgba(251,191,36,0.08) !important; }
                .fc-input::placeholder { color: rgba(255,255,255,0.25) !important; }
                .group-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.06); background: rgba(255,255,255,0.02); transition: all 0.2s; cursor: pointer; width: 100%; text-align: left; }
                .group-row:hover { border-color: rgba(251,191,36,0.2); background: rgba(251,191,36,0.04); }
                .group-row.active { border-color: rgba(251,191,36,0.3); background: rgba(251,191,36,0.06); }
                .section-label { font-size: 0.63rem; letter-spacing: 0.1em; text-transform: uppercase; font-weight: 600; color: rgba(255,255,255,0.22); display: flex; align-items: center; gap: 6px; }
                .script-row-actions { display: flex; gap: 2px; opacity: 0; transition: opacity 0.15s; }
                .group-row:hover .script-row-actions { opacity: 1; }
                .script-row-actions button { color: rgba(255,255,255,0.35); padding: 2px; border-radius: 4px; }
                .script-row-actions button:hover { color: #fbbf24; background: rgba(251,191,36,0.08); }
            `}</style>

            <div
                className="grid flex-1 gap-4"
                style={{
                    gridTemplateColumns:
                        '13rem minmax(0,1fr) minmax(0,1fr)',
                    minHeight: 0,
                }}
            >
                {/* Pane 1 — Scripts */}
                <div
                    className="fc-card p-4 flex flex-col gap-3"
                    style={{ height: 'calc(100vh - 200px)', minHeight: 480 }}
                >
                    <div className="relative">
                        <Search
                            size={14}
                            className="absolute left-3 top-1/2 -translate-y-1/2"
                            style={{ color: 'rgba(255,255,255,0.3)' }}
                        />
                        <Input
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search scripts…"
                            className="fc-input pl-9"
                        />
                    </div>

                    <div className="section-label">
                        <SquareTerminal size={10} /> Your scripts
                    </div>
                    <div
                        style={{
                            flex: 1,
                            overflowY: 'auto',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                        }}
                    >
                        {filteredScripts.map((s) => (
                            <button
                                key={s.id}
                                onClick={() => loadScript(s)}
                                className={`group-row ${activeScriptId === s.id ? 'active' : ''}`}
                            >
                                <span
                                    style={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: '50%',
                                        background: '#22d3ee',
                                        flexShrink: 0,
                                    }}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div
                                        style={{
                                            fontSize: '0.83rem',
                                            fontWeight: 600,
                                            color: '#fafaf9',
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                        }}
                                    >
                                        {s.name || 'Untitled'}
                                    </div>
                                    <div
                                        style={{
                                            fontSize: '0.67rem',
                                            color: 'rgba(255,255,255,0.25)',
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                        }}
                                    >
                                        {s.published
                                            ? 'Public'
                                            : s.shareCode
                                              ? `Share: ${s.shareCode}`
                                              : 'Not shared'}
                                    </div>
                                </div>
                                <span className="script-row-actions">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            renameScript(s);
                                        }}
                                        title="Rename"
                                    >
                                        <Pencil size={11} />
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            downloadScript(s);
                                        }}
                                        title="Download .cal"
                                    >
                                        <Download size={11} />
                                    </button>
                                </span>
                                {activeScriptId === s.id && (
                                    <ChevronRight
                                        size={11}
                                        style={{ color: '#fbbf24', flexShrink: 0 }}
                                    />
                                )}
                            </button>
                        ))}
                        {filteredScripts.length === 0 && (
                            <div
                                style={{
                                    textAlign: 'center',
                                    paddingTop: '2rem',
                                    color: 'rgba(255,255,255,0.18)',
                                    fontSize: '0.8rem',
                                }}
                            >
                                <SquareTerminal
                                    size={22}
                                    style={{ margin: '0 auto 8px', opacity: 0.25 }}
                                />
                                No scripts yet.
                            </div>
                        )}
                    </div>

                    {/* Discover */}
                    <div
                        style={{
                            borderTop: '1px solid rgba(255,255,255,0.06)',
                            paddingTop: 10,
                        }}
                    >
                        <div className="section-label mb-2">
                            <Compass size={9} /> Public
                        </div>
                        <div
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 5,
                                maxHeight: 130,
                                overflowY: 'auto',
                            }}
                        >
                            {filteredPublic
                                .filter((s) => s.userId !== userId)
                                .map((s) => (
                                    <button
                                        key={s.id}
                                        onClick={() => loadScript(s)}
                                        className="group-row"
                                        style={{ padding: '7px 10px' }}
                                    >
                                        <span
                                            style={{
                                                width: 7,
                                                height: 7,
                                                borderRadius: '50%',
                                                background: '#22d3ee',
                                                flexShrink: 0,
                                            }}
                                        />
                                        <span
                                            style={{
                                                fontSize: '0.78rem',
                                                color: 'rgba(255,255,255,0.55)',
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                flex: 1,
                                            }}
                                        >
                                            {s.name || 'Untitled'}
                                        </span>
                                    </button>
                                ))}
                            {filteredPublic.filter((s) => s.userId !== userId)
                                .length === 0 && (
                                <p
                                    style={{
                                        fontSize: '0.72rem',
                                        color: 'rgba(255,255,255,0.18)',
                                        textAlign: 'center',
                                        padding: '6px 0',
                                    }}
                                >
                                    None found
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                <Textarea
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    onKeyDown={onEditorKeyDown}
                    spellCheck={false}
                    className="min-h-[320px] flex-1 resize-none rounded-md border bg-muted/30 p-3 font-mono text-sm leading-6 outline-none focus:ring-1 focus:ring-ring"
                />

                <div className="flex flex-col gap-4">
                    <Card className="flex flex-col">
                        <CardHeader>
                            <CardTitle className="text-base">Output</CardTitle>
                        </CardHeader>
                        <CardContent className="flex-1">
                            <pre className="overflow-auto whitespace-pre-wrap rounded-md bg-muted/30 p-3 font-mono text-sm">
                                {output ||
                                    (error
                                        ? ''
                                        : 'Run your code to see output…')}
                            </pre>
                            {error && (
                                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-destructive/40 bg-destructive/10 p-3 font-mono text-sm text-destructive">
                                    {error}
                                </pre>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="flex flex-1 flex-col">
                        <CardContent className="flex flex-1 flex-col gap-2">
                            <div className="flex-1 space-y-2 overflow-y-auto rounded-md bg-muted/20 p-2">
                                {messages.length === 0
                                ? (
                                    <p className="p-2 text-xs text-muted-foreground">
                                        Ask about Calibre, your code, or ask
                                        for help debugging. The assistant can
                                        see your current editor contents.
                                    </p>
                                ): messages.map((m, i) => (
                                    <div
                                        key={i}
                                        className={
                                            m.role === 'user'
                                                ? 'ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-muted px-3.5 py-2.5 text-sm leading-relaxed text-foreground'
                                                : 'mr-auto max-w-[85%] rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2.5 text-sm leading-relaxed text-foreground'
                                        }
                                    >
                                        <MarkdownContent content={m.text} />
                                    </div>
                                ))}
                                {!canSend && (
                                    <div className="mr-8 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                                        Thinking…
                                    </div>
                                )}
                                <div ref={chatBottomRef} />
                            </div>

                            <div className="flex items-center gap-2">
                                <Bot className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                                <Select
                                    value={model}
                                    onValueChange={
                                        setModel
                                    }
                                >
                                    <SelectTrigger className="h-7 text-xs flex-1">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {models.length ===
                                            0 ? (
                                            <SelectItem
                                                value="caimex"
                                                className="text-xs"
                                            >
                                                caimex
                                            </SelectItem>
                                        ) : (
                                            models.map(
                                                (m) => (
                                                    <SelectItem
                                                        key={m}
                                                        value={
                                                            m
                                                        }
                                                        className="text-xs"
                                                    >
                                                        {m}
                                                    </SelectItem>
                                                )
                                            )
                                        )}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center gap-2">
                                <Input
                                    placeholder="Ask about your code…"
                                    value={input}
                                    onChange={(e) =>
                                        setInput(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (
                                            e.key === 'Enter' &&
                                            !e.shiftKey
                                        ) {
                                            e.preventDefault();
                                            void sendMessage();
                                        }
                                    }}
                                    className="flex-1 h-9 rounded-xl bg-muted/40 text-sm"
                                />
                                <Button
                                    onClick={sendMessage}
                                    disabled={!canSend || !input.trim()}
                                    size="sm"
                                >
                                    Send
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
