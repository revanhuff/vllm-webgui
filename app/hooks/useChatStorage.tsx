"use client";

import { useEffect, useState } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
}

const STORAGE_KEY = "gooner-ai-chat-sessions";

export function useChatStorage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  // --- Load from localStorage on mount ---
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as ChatSession[];
        setSessions(parsed);
        if (parsed.length > 0) setActiveId(parsed[0].id);
      } else {
        // create first session
        const first: ChatSession = {
          id: (typeof crypto !== "undefined" && crypto.randomUUID)
  ? crypto.randomUUID()
  : Math.random().toString(36).substring(2, 10),
          title: "New Chat",
          messages: [],
          createdAt: Date.now(),
        };
        setSessions([first]);
        setActiveId(first.id);
        localStorage.setItem(STORAGE_KEY, JSON.stringify([first]));
      }
    } catch (err) {
      console.error("Failed to load chat sessions:", err);
    }
  }, []);

  // --- Persist sessions to localStorage ---
  useEffect(() => {
    if (sessions.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    }
  }, [sessions]);

  const activeSession = sessions.find((s) => s.id === activeId) || null;

  // --- Create new chat session ---
  const createSession = () => {
    const newSession: ChatSession = {
      id: (typeof crypto !== "undefined" && crypto.randomUUID)
  ? crypto.randomUUID()
  : Math.random().toString(36).substring(2, 10),
      title: "New Chat",
      messages: [],
      createdAt: Date.now(),
    };
    setSessions((prev) => [newSession, ...prev]);
    setActiveId(newSession.id);
  };

  // --- Delete chat session ---
  const deleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeId === id) {
      const remaining = sessions.filter((s) => s.id !== id);
      setActiveId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  // --- Update chat session messages ---
  const updateSession = (id: string, newMessages: Message[]) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, messages: newMessages } : s))
    );
  };

  // --- Rename chat session title ---
  const updateTitle = (id: string, newTitle: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: newTitle } : s))
    );
  };

  return {
    sessions,
    activeSession,
    activeId,
    createSession,
    deleteSession,
    setActiveId,
    updateSession,
    updateTitle,
  };
}