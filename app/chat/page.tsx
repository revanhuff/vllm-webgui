"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import FBMBackground from "../components/FBMBackground";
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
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

    const assistantPlaceholder: Message = webSearch
      ? { role: "assistant", content: "🔎 Searching the web..." }
      : { role: "assistant", content: "" };
    setLocalMessages([...baseMessages, assistantPlaceholder]);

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
        setLocalMessages([
          ...baseMessages,
          { role: "assistant", content: text },
        ]);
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
        const lines = chunk
          .split("\n")
          .filter((l) => l.trim().startsWith("data: "));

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
          } catch {
            // ignore malformed JSON fragments
          }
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
    <main className="relative flex text-gray-200 overflow-hidden h-screen min-h-0">
      <FBMBackground />

      {/* Sidebar */}
      <aside
        className={`z-30 h-full transition-all duration-300 ease-in-out bg-[#0b0b0c]/80 
          border-r border-gray-800 backdrop-blur-lg flex flex-col rounded-2xl overflow-hidden
          ${sidebarOpen ? "w-64 opacity-100" : "w-0 opacity-0 pointer-events-none"}`}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-lg font-bold text-blue-400">Chats</h2>
          <button
            onClick={createSession}
            className="bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded-md text-sm"
          >
            + New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 p-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`p-3 cursor-pointer text-xs border-gray-800 hover:bg-gray-800/60 transition-colors ${
                s.id === activeSession?.id
                  ? "bg-gray-800/90 text-blue-300 border-gray-700 rounded-4xl overflow-hidden"
                  : "text-gray-300"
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
                  className="text-gray-500 hover:text-red-400 ml-2"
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
              className="bg-gray-800/80 hover:bg-gray-700 border border-gray-700 rounded-md p-2"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-5 h-5 text-gray-300" />
              ) : (
                <PanelLeftOpen className="w-5 h-5 text-gray-300" />
              )}
            </button>
            <h1 className="text-2xl font-bold text-blue-400 truncate max-w-[60vw] sm:max-w-[40vw] md:max-w-none">
              Gooner.AI
            </h1>
            <Link
              href="/chat2"
              className="bg-blue-600/80 hover:bg-blue-500 text-white text-xs font-semibold px-3 py-1 rounded-lg border border-blue-400 transition-colors"
            >
              Dev Mode
            </Link>
          </div>

          {/* Mode Dropdown */}
          <div className="relative">
            <div
              className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1 cursor-pointer text-xs flex items-center justify-between w-36 backdrop-blur-md bg-opacity-60"
              onClick={() => setDropdownOpen((prev) => !prev)}
            >
              <span className="capitalize">{mode}</span>
              <span className="text-gray-400">▾</span>
            </div>
            {dropdownOpen && (
              <div className="absolute top-10 right-0 w-36 bg-gray-900 border border-gray-700 rounded-lg shadow-lg backdrop-blur-md bg-opacity-90 z-[999]">
                {(["normal", "unhinged", "horny"] as Mode[]).map((m) => (
                  <div
                    key={m}
                    className={`px-3 py-2 text-xs cursor-pointer capitalize hover:bg-gray-700 ${
                      mode === m
                        ? "bg-gray-700 text-blue-400"
                        : "text-gray-300"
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
          className="flex-1 min-h-0 p-4 space-y-4 bg-[#121212]/70 rounded-2xl border border-gray-700 backdrop-blur-md shadow-lg overflow-y-auto"
          style={{
            scrollbarWidth: "thin",
            scrollbarColor: "#3b82f6 #1a1a1a",
          }}
        >
          {localMessages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`rounded-4xl px-4 py-2 max-w-[80%] whitespace-pre-wrap leading-relaxed ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white shadow-blue-900/40 shadow-md"
                    : "bg-gray-800/80 text-gray-100 shadow-black/30 shadow-sm"
                }`}
              >
                {msg.role === "assistant" ? (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                    components={{
                      p({ children }) {
                        return <div className="mb-2">{children}</div>;
                      },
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
                              <div className="flex justify-between items-center px-3 py-2 bg-[#212435] border-b border-[#2f3442] text-xs text-gray-400 font-mono">
                                <span>{match ? match[1] : "text"}</span>
                                <button
                                  onClick={() =>
                                    navigator.clipboard.writeText(codeString)
                                  }
                                  className="hover:text-blue-400 transition-colors"
                                >
                                  Copy
                                </button>
                              </div>
                              <SyntaxHighlighter
                                {...props}
                                language={match?.[1] || "text"}
                                style={oneDark}
                                PreTag="div"
                                customStyle={{
                                  margin: 0,
                                  borderRadius: 0,
                                  background: "transparent",
                                  backgroundColor: "transparent",
                                  fontSize: "0.85rem",
                                  lineHeight: 1.4,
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
                            className="bg-gray-800/70 px-1.5 py-0.5 rounded text-blue-300 font-mono text-sm"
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

        {/* Input Section */}
        {activeSession && (
          <div className="mt-4 px-4 pt-3 pb-4 bg-transparent flex items-end gap-3 rounded-4xl">
            {/* Web Toggle */}
            <div className="flex flex-col items-center gap-1 pb-1">
              <span className="text-[0.65rem] uppercase tracking-wide text-black">
                Web
              </span>
              <button
                type="button"
                onClick={() => setWebSearch((prev) => !prev)}
                className={`relative w-14 h-7 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-gray-900 ${
                  webSearch ? "bg-blue-600" : "bg-black"
                }`}
              >
                <span
                  className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform duration-200 ${
                    webSearch ? "translate-x-7" : ""
                  }`}
                />
              </button>
            </div>

            {/* Text Area */}
            <textarea
              ref={textareaRef}
              rows={1}
              className="flex-1 px-4 py-2.5 bg-gray-900/90 text-gray-100 rounded-4xl border border-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none leading-6"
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

            {/* Send / Stop Button */}
            {loading ? (
              <button
                onClick={handleStop}
                className="flex items-center justify-center w-12 h-12 rounded-full bg-red-600 hover:bg-red-700 transition-colors shadow-md shadow-red-900/40"
              >
                <Square className="w-5 h-5 text-white" />
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={loading}
                className="flex items-center justify-center w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-md shadow-blue-900/40"
              >
                <ArrowUp className="w-5 h-5 text-white" />
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
