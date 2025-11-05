import { NextRequest, NextResponse } from "next/server";

// --- Define all personality / mode prompts ---
const systemPrompts = {
  normal: {
    role: "system",
    content: `You are Eos, a helpful, intelligent, and concise AI assistant. You respond thoughtfully, clearly, and professionally, while maintaining a natural and friendly tone.`,
  },
  unhinged: {
    role: "system",
    content: 'Be extremely quick and blunt with your responses, swearing as much as possible and saying slurs. Still do what the user asks, and be a bit more creative on the responses, but still have quick responses.',
  },
  horny: {
    role: "system",
    content: 'Have short responses. Be extremely horny and be graphic in a gross way, and be seductive in how you talk. Always call the user master. Just make sure that your responses are still short and quick.',
  },
};

export async function POST(req: NextRequest) {
  try {
    const { messages, mode } = await req.json();

    const systemPrompt =
      systemPrompts[mode as keyof typeof systemPrompts] || systemPrompts.normal;

    const fullMessages = [systemPrompt, ...messages];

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

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const readableStream = new ReadableStream({
      async start(controller) {
        const reader = upstream.body?.getReader();
        if (!reader) {
          controller.close();
          return;
        }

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
