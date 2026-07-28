// claude.js
// Server-side Claude client. All AI calls flow through the backend only —
// the mobile/web apps never see or hold the API key.
//
// Set ANTHROPIC_API_KEY in your environment (.env) to go live.
// Without it, askClaude() runs in MOCK MODE so the rest of the stack
// (auth, uploads, retrieval, routing) can be developed and tested offline.

const MOCK_MODE = !process.env.ANTHROPIC_API_KEY;

async function askClaude({ system, messages, maxTokens = 1000 }) {
  if (MOCK_MODE) {
    return mockReply(system, messages);
  }

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: maxTokens,
      system,
      messages,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Claude API error ${resp.status}: ${errText}`);
  }

  const data = await resp.json();
  return (data.content || []).map((b) => b.text || '').join('\n').trim();
}

// A deterministic stand-in so every route is fully testable without a live key.
function mockReply(system, messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const wantsJson = /respond only with valid json/i.test(system || '');
  if (wantsJson) {
    if (/exam-setter/i.test(system)) {
      return JSON.stringify({
        questions: [
          {
            question: `[MOCK] Sample question about: ${lastUser?.content?.slice(0, 60)}`,
            options: ['Option A', 'Option B', 'Option C', 'Option D'],
            correctIndex: 0,
            explanation: 'This is a mock explanation — set ANTHROPIC_API_KEY for real quizzes.',
          },
        ],
      });
    }
    if (/learning-path architect/i.test(system)) {
      return JSON.stringify({
        stages: [
          { stage: '[MOCK] Foundation stage', focus: ['Topic A', 'Topic B'], note: 'Set ANTHROPIC_API_KEY for real roadmaps.' },
        ],
      });
    }
  }
  return `[MOCK REPLY — set ANTHROPIC_API_KEY for live answers] You asked: "${lastUser?.content?.slice(0, 200) || ''}"`;
}

module.exports = { askClaude, MOCK_MODE };
