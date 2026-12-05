'use client';

import { useEffect, useRef, useState } from 'react';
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
import { Bot } from 'lucide-react';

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

            const data = (await res.json()) as RunResult & { error?: string };
            
            if ('timedOut' in data) {
                setOutput(data.output ?? '');
                setError(data.error ?? '');
            } else {
                setError(data.error ?? 'Request failed');
            }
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
                <Button onClick={runCode} disabled={running} size="sm">
                    {running ? 'Running…' : 'Run'}
                </Button>
            </div>

            <div className="grid flex-1 gap-4 lg:grid-cols-2">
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
