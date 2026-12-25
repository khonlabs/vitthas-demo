type ChatRequest = { model: string; messages: { role: string; content: string }[] }
/** An object is the model's answer. A Response stands for a provider that refuses or is down. */
type Reply = object | Response

/** A fake AI provider with an OpenAI-style API, so tests use a real connection without a key */
export function startAiServer(reply: (request: ChatRequest) => Reply | Promise<Reply>) {
  const requests: ChatRequest[] = []
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const chat = (await request.json()) as ChatRequest
      requests.push(chat)
      const answer = await reply(chat)
      if (answer instanceof Response) return answer
      return Response.json({
        id: 'chat-1',
        created: 0,
        model: chat.model,
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: { role: 'assistant', content: JSON.stringify(answer) },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      })
    },
  })
  return { baseUrl: `${server.url}v1`, requests, stop: () => server.stop(true) }
}
