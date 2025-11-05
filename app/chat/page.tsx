"use client";

import { useState, useRef } from "react";
import FBMBackground from "../components/FBMBackground";


type Role = "user" | "assistant";
type Mode = "normal" | "unhinged" | "horny";

interface Message {
  role: Role;
  content: string;
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>("normal");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () =>
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const newMessages: Message[] = [...messages, { role: "user", content: input }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);
    setMessages((prev) => [...prev, { role: "assistant", content: "" }]);
    await new Promise((r) => setTimeout(r, 200));

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: newMessages, mode }),
    });

    if (!response.body) {
      setLoading(false);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let reply = "";
    const CHUNK_DELAY = 8; // faster + smoother typing
    const BATCH_SIZE = 2;  // smaller chunks per frame = smoother effect

    const pushUpdate = (text: string) => {
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = { role: "assistant", content: text };
        return updated;
      });
      scrollToBottom();
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split("\n").filter((l) => l.trim().startsWith("data: "));
      for (const line of lines) {
        const json = line.replace(/^data:\s*/, "");
        if (json === "[DONE]") break;
        try {
          const parsed = JSON.parse(json);
          const token = parsed.choices?.[0]?.delta?.content || "";
          if (token) {
            for (let i = 0; i < token.length; i += BATCH_SIZE) {
              reply += token.slice(i, i + BATCH_SIZE);
              pushUpdate(reply);
              await new Promise((r) => setTimeout(r, CHUNK_DELAY));
            }
          }
        } catch {
          // ignore partial chunks
        }
      }
    }

    setLoading(false);
    scrollToBottom();
  };

  return (
    <main className="relative min-h-screen flex flex-col items-center justify-center p-6 text-gray-200 overflow-hidden">
      {/* 🌌 Animated Shader Background */}
      <FBMBackground />

      {/* Dropdown toggle (normal / unhinged) */}
      <div className="absolute top-4 left-4 z-20">
        <div
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1 cursor-pointer text-sm flex items-center justify-between w-36 backdrop-blur-md bg-opacity-60"
          onClick={() => setDropdownOpen((prev) => !prev)}
        >
          <span className="capitalize">{mode}</span>
          <span className="text-gray-400">▾</span>
        </div>
        {dropdownOpen && (
          <div className="absolute mt-1 w-36 bg-gray-900 border border-gray-700 rounded-lg shadow-lg backdrop-blur-md bg-opacity-80">
            {(["normal", "unhinged", "horny"] as Mode[]).map((m) => (
              <div
                key={m}
                className={`px-3 py-2 text-sm cursor-pointer capitalize hover:bg-gray-700 ${
                  mode === m ? "bg-gray-700 text-blue-400" : "text-gray-300"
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

      <h1 className="text-2xl font-bold mb-4 text-blue-400 mt-6 drop-shadow-lg z-10">
        Gooner.AI
      </h1>

      {/* Chat Window */}
      <div className="w-full max-w-3xl bg-[#121212]/80 border border-gray-700 rounded-2xl flex flex-col overflow-hidden shadow-lg backdrop-blur-lg z-10">
        {/* Messages */}
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`rounded-xl px-4 py-2 max-w-[80%] whitespace-pre-wrap leading-relaxed ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white shadow-blue-900/40 shadow-md"
                    : "bg-gray-800/80 text-gray-100 shadow-black/30 shadow-sm"
                }`}
              >
                <span
                  className={
                    msg.role === "assistant" &&
                    i === messages.length - 1 &&
                    loading
                      ? "typing-cursor"
                      : ""
                  }
                >
                  {msg.content}
                </span>
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="border-t border-gray-700 p-4 bg-[#101010]/80 flex items-center gap-2 backdrop-blur-lg">
          <input
            className="flex-1 p-3 bg-gray-900/90 text-gray-100 rounded-xl border border-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder={`Type a message... (${mode} mode)`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
          />
          <button
            onClick={handleSend}
            disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl font-medium transition-colors"
          >
            Send
          </button>
        </div>
      </div>

      <style jsx>{`
        @keyframes blink {
          50% {
            border-color: transparent;
          }
        }
        .typing-cursor {
          border-right: 2px solid #3b82f6;
          animation: blink 1s step-end infinite;
        }
      `}</style>
    </main>
  );
}
