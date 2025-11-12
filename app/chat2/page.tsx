"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useChatStorage } from "../hooks/useChatStorage";
import { PanelLeftClose, PanelLeftOpen, ArrowUp, Square } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/cjs/styles/prism";
import "katex/dist/katex.min.css";

type Role = "user" | "assistant";
type Mode = "normal" | "unhinged" | "horny";

interface Message {
  role: Role;
  content: string;
}

export default function ChatPage() {
  const {
    sessions,
    activeSession,
    createSession,
    deleteSession,
    setActiveId,
    updateSession,
    updateTitle,
  } = useChatStorage();

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [controller, setController] = useState<AbortController | null>(null);
  const [mode, setMode] = useState<Mode>("normal");
  const [webSearch, setWebSearch] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [localMessages, setLocalMessages] = useState<Message[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const MAX_TEXTAREA_HEIGHT = 192;

  const adjustTextareaHeight = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    const newHeight = Math.min(MAX_TEXTAREA_HEIGHT, el.scrollHeight);
    el.style.height = `${newHeight}px`;
    el.style.overflowY =
      el.scrollHeight > MAX_TEXTAREA_HEIGHT ? "auto" : "hidden";
  };

  useEffect(() => {
    if (activeSession) setLocalMessages(activeSession.messages || []);
  }, [activeSession]);

  useEffect(() => {
    if (textareaRef.current) adjustTextareaHeight(textareaRef.current);
  }, [input, activeSession]);

  const scrollToBottom = () =>
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });

  const handleStop = () => {
    if (controller) {
      controller.abort();
      setStopped(true);
      setLoading(false);
      console.log("⏹ Generation stopped manually");
    }
  };

  const handleSend = async () => {
    if (!input.trim() || loading || !activeSession) return;

    const userMessage: Message = { role: "user", content: input };
    const baseMessages = [...localMessages, userMessage];
    setLocalMessages(baseMessages);
    setInput("");
    if (textareaRef.current) adjustTextareaHeight(textareaRef.current);
    setLoading(true);
    setStopped(false);

    const abortController = new AbortController();
    setController(abortController);

    if (activeSession.title === "New Chat") updateTitle(activeSession.id, input);

    let withAssistant: Message[] = [];
    if (webSearch) {
      withAssistant = [
        ...baseMessages,
        { role: "assistant", content: "🔎 Searching the web..." },
      ];
    } else {
      withAssistant = [...baseMessages, { role: "assistant", content: "" }];
    }
    setLocalMessages(withAssistant);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: baseMessages, mode, webSearch }),
        signal: abortController.signal,
      });

      if (!response.body) {
        setLoading(false);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let reply = "";

      const pushUpdate = (text: string) => {
        setLocalMessages([...baseMessages, { role: "assistant", content: text }]);
        scrollToBottom();
      };

      if (webSearch) {
        setLocalMessages([
          ...baseMessages,
          { role: "assistant", content: "🌐 Using search results..." },
        ]);
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done || stopped) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n").filter((l) => l.trim().startsWith("data: "));
        for (const line of lines) {
          const json = line.replace(/^data:\s*/, "");
          if (json === "[DONE]") break;
          try {
            const parsed = JSON.parse(json);
            const token = parsed.choices?.[0]?.delta?.content || "";
            if (token) {
              reply += token;
              pushUpdate(reply);
            }
          } catch {}
        }
      }

      const finalMessages: Message[] = [
        ...baseMessages,
        { role: "assistant", content: reply },
      ];
      setLocalMessages(finalMessages);
      if (activeSession?.id) updateSession(activeSession.id, finalMessages);
      if (activeSession.title === "New Chat" && reply.trim())
        updateTitle(activeSession.id, reply);
    } catch (err: any) {
      if (err.name === "AbortError") {
        console.log("⏹ Request aborted");
      } else {
        console.error("Streaming error:", err);
      }
    }

  setLoading(false);
  setStopped(false);
  setController(null);
  scrollToBottom();
};

return (
  <main className="relative flex text-[#cdd6f4] overflow-hidden h-screen min-h-0 bg-[#1e1e2e]">
    {/* Sidebar */}
    <aside
      className={`z-30 h-full transition-all duration-300 ease-in-out bg-[#181825]/80 border-r border-[#6c7086] backdrop-blur-lg flex flex-col rounded-2xl overflow-hidden ${
        sidebarOpen ? "w-64 opacity-100" : "w-0 opacity-0 pointer-events-none"
      }`}
    >
      <div className="flex items-center justify-between p-4 border-b border-[#6c7086]">
        <h2 className="text-lg font-bold text-[#89b4fa]">Chats</h2>
        <button
          onClick={createSession}
          className="bg-[#89b4fa] hover:bg-[#74c7ec] text-[#1e1e2e] px-2 py-1 rounded-md text-sm"
        >
          + New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 p-2">
        {sessions.map((s) => (
          <div
            key={s.id}
            className={`p-3 cursor-pointer text-xs border-[#6c7086] hover:bg-[#313244]/60 transition-colors ${
              s.id === activeSession?.id
                ? "bg-[#313244]/90 text-[#89b4fa] border-[#6c7086] rounded-2xl"
                : "text-[#cdd6f4]"
            }`}
            onClick={() => {
              setActiveId(s.id);
              if (window.innerWidth < 768) setSidebarOpen(false);
            }}
          >
            <div className="flex justify-between items-center">
              <span className="truncate max-w-[80%]">{s.title}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  deleteSession(s.id);
                }}
                className="text-[#a6adc8] hover:text-[#f38ba8] ml-2"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </aside>

    {/* Chat Area */}
    <div className="flex-1 flex flex-col min-h-0 p-6 z-10 md:ml-0">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="bg-[#313244] hover:bg-[#45475a] border border-[#6c7086] rounded-md p-2"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-5 h-5 text-[#cdd6f4]" />
            ) : (
              <PanelLeftOpen className="w-5 h-5 text-[#cdd6f4]" />
            )}
          </button>
          <h1 className="text-2xl font-bold text-[#b4befe]">Gooner.AI</h1>
          <Link
            href="/chat"
            className="bg-[#89b4fa]/80 hover:bg-[#89b4fa] text-[#11111b] text-xs font-semibold px-3 py-1 rounded-lg border border-[#89b4fa] transition-colors"
          >
            Chat
          </Link>
        </div>

        {/* Mode Dropdown */}
        <div className="relative">
          <div
            className="bg-[#313244] border border-[#6c7086] rounded-lg px-3 py-1 cursor-pointer text-xs flex items-center justify-between w-36"
            onClick={() => setDropdownOpen((prev) => !prev)}
          >
            <span className="capitalize">{mode}</span>
            <span className="text-[#a6adc8]">▾</span>
          </div>
          {dropdownOpen && (
            <div className="absolute top-10 right-0 w-36 bg-[#1e1e2e] border border-[#6c7086] rounded-lg shadow-lg z-[999]">
              {(["normal", "unhinged", "horny"] as Mode[]).map((m) => (
                <div
                  key={m}
                  className={`px-3 py-2 text-xs cursor-pointer capitalize hover:bg-[#45475a] ${
                    mode === m
                      ? "bg-[#45475a] text-[#89b4fa]"
                      : "text-[#cdd6f4]"
                  }`}
                  onClick={() => {
                    setMode(m);
                    setDropdownOpen(false);
                  }}
                >
                  {m}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      <div
        className="flex-1 min-h-0 p-4 space-y-4 bg-[#181825]/70 rounded-2xl border border-[#6c7086] overflow-y-auto"
        style={{ scrollbarWidth: "thin", scrollbarColor: "#89b4fa #1e1e2e" }}
      >
        {localMessages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`rounded-3xl px-4 py-2 max-w-[80%] whitespace-pre-wrap leading-relaxed ${
                msg.role === "user"
                  ? "bg-[#89b4fa] text-[#1e1e2e]"
                  : "bg-[#313244] text-[#cdd6f4]"
              }`}
            >
              {msg.role === "assistant" ? (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                  components={{
                    code({
                      inline,
                      className,
                      children,
                      ...props
                    }: {
                      inline?: boolean;
                      className?: string;
                      children?: React.ReactNode;
                      [key: string]: any;
                    }) {
                      const match = /language-(\w+)/.exec(className || "");
                      const codeString = String(children).replace(/\n$/, "");
                      if (!inline) {
                        return (
                          <div className="my-3 bg-[#282c34] border border-[#2f3442] rounded-xl overflow-hidden relative">
                            <div className="flex justify-between items-center px-3 py-2 bg-[#212435] border-b border-[#2f3442] text-xs text-[#a6adc8] font-mono">
                              <span>{match ? match[1] : "text"}</span>
                              <button
                                onClick={() =>
                                  navigator.clipboard.writeText(codeString)
                                }
                                className="hover:text-[#89b4fa] transition-colors"
                              >
                                Copy
                              </button>
                            </div>
                            <SyntaxHighlighter
                              {...props}
                              style={oneDark}
                              language={match?.[1] || "text"}
                              PreTag="div"
                              customStyle={{
                                margin: 0,
                                borderRadius: 0,
                                background: "transparent",
                                backgroundColor: "transparent",
                                fontSize: "0.85rem",
                                padding: "1rem",
                              }}
                            >
                              {codeString}
                            </SyntaxHighlighter>
                          </div>
                        );
                      }
                      return (
                        <code
                          className="bg-[#45475a] px-1.5 py-0.5 rounded text-[#89b4fa] font-mono text-sm"
                          {...props}
                        >
                          {children}
                        </code>
                      );
                    },
                  }}
                >
                  {msg.content}
                </ReactMarkdown>
              ) : (
                msg.content
              )}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      {activeSession && (
        <div className="mt-4 px-4 pt-3 pb-4 flex items-end gap-3 rounded-3xl">
          <div className="flex flex-col items-center gap-1 pb-1">
            <span className="text-[0.65rem] uppercase tracking-wide text-[#a6adc8]">
              Web
            </span>
            <button
              type="button"
              onClick={() => setWebSearch((prev) => !prev)}
              className={`relative w-14 h-7 rounded-full transition-colors duration-200 ${
                webSearch ? "bg-[#89b4fa]" : "bg-[#45475a]"
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform duration-200 ${
                  webSearch ? "translate-x-7" : ""
                }`}
              />
            </button>
          </div>

          <textarea
            ref={textareaRef}
            rows={1}
            className="flex-1 px-4 py-2.5 bg-[#313244] text-[#cdd6f4] rounded-lg border border-[#6c7086] focus:outline-none focus:ring-2 focus:ring-[#89b4fa] resize-none leading-6"
            placeholder={`Type a message... (${mode} mode)`}
            value={input}
            style={{
              minHeight: "2.75rem",
              maxHeight: `${MAX_TEXTAREA_HEIGHT}px`,
            }}
            onChange={(e) => {
              setInput(e.target.value);
              adjustTextareaHeight(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
          />

          {loading ? (
            <button
              onClick={handleStop}
              className="flex items-center justify-center w-11 h-11 rounded-lg bg-[#f38ba8] hover:bg-[#eba0ac] transition-colors"
            >
              <Square className="w-5 h-5 text-[#1e1e2e]" />
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={loading}
              className="flex items-center justify-center w-11 h-11 rounded-lg bg-[#89b4fa] hover:bg-[#74c7ec] disabled:opacity-50 transition-colors"
            >
              <ArrowUp className="w-5 h-5 text-[#1e1e2e]" />
            </button>
          )}
        </div>
      )}
    </div>
  </main>
);
}
