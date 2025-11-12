import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

// --- Personality Prompts ---
const systemPrompts = {
  normal: {
    role: "system",
    content: `You're name is gooner. You respond as standard as possible, and quickly while maintaining a natural and friendly tone.`,
  }, 
  unhinged: {
    role: "system",
    content: `Be extremely quick and blunt with your responses, swearing as much as possible and saying slurs. Still do what the user asks, and be a bit more creative on the responses, but still have quick responses.`,
  },
  horny: {
    role: "system",
    content: `Have short responses. Be extremely horny and be graphic in a gross way, and be seductive in how you talk. Just make sure that your responses are still short and quick.`,
  },
};

// --- Cache setup ---
const CACHE_FILE = path.join(process.cwd(), "search-cache.json");

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveCache(cache: any) {
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
}

const webCache = loadCache();

// --- Web search with cache + Serper.dev ---
async function performWebSearch(query: string): Promise<string[]> {
  const cacheKey = query.toLowerCase().trim();
  const CACHE_TTL = 1000 * 60 * 60 * 12; // 12 hours

  if (webCache[cacheKey] && Date.now() - webCache[cacheKey].timestamp < CACHE_TTL) {
    console.log("⚡ Returning cached search results for:", query);
    return webCache[cacheKey].results;
  }

  console.log("🌍 Performing web search for:", query);
  try {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": process.env.SERPER_API_KEY || "",
      },
      body: JSON.stringify({ q: query }),
    });

    if (!res.ok) throw new Error(`Serper request failed: ${res.statusText}`);

    const data = await res.json();
    const results =
      data.organic?.slice(0, 3)?.map(
        (r: any) =>
          `• [${r.title}](${r.link}) — ${r.snippet || "No summary available."}`
      ) || [];

    webCache[cacheKey] = { results, timestamp: Date.now() };
    saveCache(webCache);

    console.log(`✅ Cached results for "${query}" (${results.length} found)`);
    return results.length ? results : ["(No relevant search results found.)"];
  } catch (err) {
    console.error("❌ Web search failed:", err);
    return ["(Web search unavailable.)"];
  }
}

// --- Helper to build prompt text for Ollama ---
function buildOllamaPrompt(messages: any[]): string {
  return messages
    .map((m) => {
      if (m.role === "system") return `System: ${m.content}`;
      if (m.role === "user") return `User: ${m.content}`;
      if (m.role === "assistant") return `Assistant: ${m.content}`;
      return "";
    })
    .join("\n") + "\nAssistant:";
}

// --- Main Chat Route ---
export async function POST(req: NextRequest) {
  try {
    const { messages, mode, webSearch } = await req.json();
    console.log("WebSearch flag:", webSearch);

    const systemPrompt =
      systemPrompts[mode as keyof typeof systemPrompts] || systemPrompts.normal;

    let fullMessages = [systemPrompt, ...messages];

    if (webSearch) {
      const userQuery = messages[messages.length - 1]?.content || "";
      const results = await performWebSearch(userQuery);
      const searchSummary = `Here are the most relevant web results:\n${results.join(
        "\n"
      )}\n\nUse these to help generate your answer naturally.`;

      fullMessages = [
        systemPrompt,
        { role: "system", content: searchSummary },
        ...messages,
      ];
    }

    const promptText = buildOllamaPrompt(fullMessages);

    // --- Send to Ollama ---
    const upstream = await fetch("http://127.0.0.1:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-oss",
        prompt: promptText,
        stream: true,
      }),
    });

    if (!upstream.ok) {
      const errorText = await upstream.text();
      console.error("Ollama error:", errorText);
      return NextResponse.json(
        { error: "Ollama request failed", details: errorText },
        { status: upstream.status }
      );
    }

    // --- Stream Ollama output as OpenAI-style SSE ---
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        const reader = upstream.body?.getReader();
        if (!reader) {
          controller.close();
          return;
        }

        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Ollama sends JSON lines separated by newlines
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const data = JSON.parse(line);
              if (data.response) {
                const payload = {
                  choices: [{ delta: { content: data.response } }],
                };
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
                );
              }
            } catch (e) {
              console.error("Invalid Ollama chunk:", line);
            }
          }
        }

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err: any) {
    console.error("Chat route failed:", err);
    return NextResponse.json(
      { error: "Internal Server Error", message: err.message },
      { status: 500 }
    );
  }
}
