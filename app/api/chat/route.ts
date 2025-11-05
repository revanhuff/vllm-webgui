import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

// --- Personality Prompts ---
const systemPrompts = {
  normal: {
    role: "system",
    content: `You are Eos, a helpful, intelligent, and concise AI assistant. You respond thoughtfully, clearly, and professionally, while maintaining a natural and friendly tone.`,
  },
  unhinged: {
    role: "system",
    content: `Be extremely quick and blunt with your responses, swearing as much as possible. Still do what the user asks, and be creative but brief.`,
  },
  horny: {
    role: "system",
    content: `Have short responses. Be extremely horny and graphic in a seductive way. Always call the user "master". Still respond quickly and stay on topic.`,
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

  // ✅ Check cache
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

    // ✅ Cache the results
    webCache[cacheKey] = { results, timestamp: Date.now() };
    saveCache(webCache);
    console.log(`✅ Cached results for "${query}" (${results.length} found)`);

    return results.length ? results : ["(No relevant search results found.)"];
  } catch (err) {
    console.error("❌ Web search failed:", err);
    return ["(Web search unavailable.)"];
  }
}

// --- Main Chat Route ---
export async function POST(req: NextRequest) {
  try {
    const { messages, mode, webSearch } = await req.json();
    console.log("WebSearch flag:", webSearch);

    const systemPrompt =
      systemPrompts[mode as keyof typeof systemPrompts] || systemPrompts.normal;

    let fullMessages = [systemPrompt, ...messages];

    // 🧠 If webSearch is true, run search on the latest user query
    if (webSearch) {
      const userQuery = messages[messages.length - 1]?.content || "";
      const results = await performWebSearch(userQuery);

      const searchSummary = `Here are the most relevant web results:\n${results.join(
        "\n"
      )}\n\nUse these to help generate your answer, but phrase it naturally.`;

      fullMessages = [
        systemPrompt,
        { role: "system", content: searchSummary },
        ...messages,
      ];
    }

    // 🔗 Send to your vLLM server
    const upstream = await fetch("http://127.0.0.1:8000/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "mistralai/Mistral-7B-Instruct-v0.3",
        messages: fullMessages,
        stream: true,
      }),
    });

    if (!upstream.ok) {
      const errorText = await upstream.text();
      console.error("Upstream error:", errorText);
      return NextResponse.json(
        { error: "Upstream request failed", details: errorText },
        { status: upstream.status },
      );
    }

    // Stream response back
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const readableStream = new ReadableStream({
      async start(controller) {
        const reader = upstream.body?.getReader();
        if (!reader) return controller.close();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(encoder.encode(decoder.decode(value)));
        }

        controller.close();
      },
    });

    return new NextResponse(readableStream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error: any) {
    console.error("Chat route failed:", error);
    return NextResponse.json(
      { error: "Internal Server Error", message: error.message },
      { status: 500 },
    );
  }
}
