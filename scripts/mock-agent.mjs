// A development-only mock of an ai-core agent: it speaks the ai-api-schema HTTP API with a
// scripted turn, so the app can be built and reviewed without a model or a real agent.
//
//   node scripts/mock-agent.mjs            # http://127.0.0.1:53012 (wawCode's port), token dev-token
//   PORT=4000 TOKEN=secret node scripts/mock-agent.mjs
//
// Every turn streams text, a read tool call with its result, then a tool that needs approval.
// A message containing "fail" makes the approved tool fail and the turn end with an error.
// Never use this as an agent: it has no model, no tools and a fixed token.

import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT ?? 53012);
const TOKEN = process.env.TOKEN ?? 'dev-token';
const ORIGINS = (process.env.CORS_ORIGINS ?? 'http://localhost:4200,http://127.0.0.1:4200').split(
  ',',
);
const V = '0.1';

const info = {
  schemaVersion: V,
  agent: {
    name: 'mock-agent',
    version: '0.0.0',
    description: 'A scripted agent for app development.',
  },
  model: 'mock-model',
  tools: [
    { name: 'scene.list', description: 'Lists the objects in the open scene.', access: ['read'] },
    {
      name: 'scene.delete',
      description: 'Deletes an object from the open scene.',
      access: ['delete'],
    },
  ],
};

/** @type {Map<string, any>} */
const sessions = new Map();
const running = new Map();
const pending = new Map();
const now = () => new Date().toISOString();
const sleep = (ms, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

function addSession(title) {
  const id = `s_${randomUUID().slice(0, 8)}`;
  const session = {
    schemaVersion: V,
    id,
    agent: info.agent.name,
    model: info.model,
    title,
    createdAt: now(),
    updatedAt: now(),
    messages: [],
  };
  sessions.set(id, session);
  return session;
}

const sample = addSession('Clean up the old lamp');
sample.messages.push(
  {
    id: 'm_1',
    role: 'user',
    content: [{ type: 'text', text: 'What is in the scene?' }],
    createdAt: now(),
  },
  {
    id: 'm_2',
    role: 'assistant',
    content: [
      { type: 'text', text: 'I will list the objects first.' },
      { type: 'tool_call', callId: 'c_1', tool: 'scene.list', input: {} },
    ],
    createdAt: now(),
  },
  {
    id: 'm_3',
    role: 'tool',
    content: [
      {
        type: 'tool_result',
        callId: 'c_1',
        tool: 'scene.list',
        output: 'Table, Chair, Lamp_Old',
        isError: false,
      },
    ],
    createdAt: now(),
  },
  {
    id: 'm_4',
    role: 'assistant',
    content: [{ type: 'text', text: 'The scene has a table, a chair and Lamp_Old.' }],
    createdAt: now(),
  },
);

function send(res, status, body) {
  if (body === undefined) return res.writeHead(status).end();
  res
    .writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
    .end(JSON.stringify(body));
}
const fail = (res, status, code, message) =>
  send(res, status, { schemaVersion: V, error: { code, message } });

async function readBody(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
}

async function turn(res, session, text) {
  const controller = new AbortController();
  const signal = controller.signal;
  running.set(session.id, controller);
  res.on('close', () => controller.abort());
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  let seq = 0;
  const emit = (event) => {
    if (!res.writableEnded)
      res.write(
        `data: ${JSON.stringify({ schemaVersion: V, sessionId: session.id, seq: seq++, ...event })}\n\n`,
      );
  };
  const stream = async (sentence) => {
    for (const word of sentence.split(/(?<= )/)) {
      if (signal.aborted) return;
      emit({ type: 'text', delta: word });
      await sleep(45, signal);
    }
  };
  const done = (stopReason) => {
    emit({ type: 'done', stopReason, usage: { inputTokens: 420, outputTokens: 96 } });
    running.delete(session.id);
    res.end();
  };

  session.messages.push({
    id: `m_${randomUUID().slice(0, 6)}`,
    role: 'user',
    content: [{ type: 'text', text }],
    createdAt: now(),
  });
  if (!session.title) session.title = text.slice(0, 40);
  session.updatedAt = now();

  emit({ type: 'message_start', messageId: `m_${randomUUID().slice(0, 6)}` });
  await sleep(500, signal);
  await stream('I will look at the scene first, then remove the old lamp.');
  if (signal.aborted) return done('cancelled');

  emit({
    type: 'tool_call',
    callId: 'c_list',
    tool: 'scene.list',
    input: { includeHidden: false },
    needsApproval: false,
  });
  await sleep(600, signal);
  emit({
    type: 'tool_result',
    callId: 'c_list',
    tool: 'scene.list',
    output: 'Table\nChair\nLamp_Old\nLamp_New',
    isError: false,
  });
  if (signal.aborted) return done('cancelled');

  emit({ type: 'message_start', messageId: `m_${randomUUID().slice(0, 6)}` });
  await stream('The scene has two lamps. Lamp_Old is the one to delete.');
  if (signal.aborted) return done('cancelled');
  const callId = `c_${randomUUID().slice(0, 6)}`;
  const input = { name: 'Lamp_Old' };
  emit({ type: 'tool_call', callId, tool: 'scene.delete', input, needsApproval: true });
  emit({
    type: 'approval_request',
    callId,
    tool: 'scene.delete',
    input,
    access: ['delete'],
    summary: 'Delete the object Lamp_Old from the open scene.',
  });

  const decision = await new Promise((resolve) => {
    pending.set(callId, { sessionId: session.id, resolve });
    signal.addEventListener(
      'abort',
      () => resolve({ approved: false, reason: 'the turn was cancelled' }),
      { once: true },
    );
  });
  pending.delete(callId);
  if (signal.aborted) {
    emit({
      type: 'tool_result',
      callId,
      tool: 'scene.delete',
      output: 'Denied: the turn was cancelled.',
      isError: true,
    });
    return done('cancelled');
  }
  if (!decision.approved) {
    emit({
      type: 'tool_result',
      callId,
      tool: 'scene.delete',
      output: `Denied by the user${decision.reason ? `: ${decision.reason}` : '.'}`,
      isError: true,
    });
    emit({ type: 'message_start', messageId: `m_${randomUUID().slice(0, 6)}` });
    await stream('Understood, I left Lamp_Old in the scene.');
    return done(signal.aborted ? 'cancelled' : 'end');
  }
  await sleep(500, signal);
  if (/fail/i.test(text)) {
    emit({
      type: 'tool_result',
      callId,
      tool: 'scene.delete',
      output: 'Error: the scene is read-only while Play mode runs.',
      isError: true,
    });
    emit({ type: 'error', code: 'provider_error', message: 'The model server did not answer.' });
    return done('error');
  }
  emit({
    type: 'tool_result',
    callId,
    tool: 'scene.delete',
    output: 'Deleted Lamp_Old.',
    isError: false,
  });
  emit({ type: 'message_start', messageId: `m_${randomUUID().slice(0, 6)}` });
  await stream('Done. Lamp_Old is gone and Lamp_New stays where it was.');
  session.messages.push({
    id: `m_${randomUUID().slice(0, 6)}`,
    role: 'assistant',
    content: [{ type: 'text', text: 'Done. Lamp_Old is gone.' }],
    createdAt: now(),
  });
  done(signal.aborted ? 'cancelled' : 'end');
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ORIGINS.includes(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'origin');
    res.setHeader('access-control-allow-headers', 'authorization, content-type');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return send(res, 204);
  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    return fail(
      res,
      401,
      'unauthorized',
      'Send the agent token as "Authorization: Bearer <token>".',
    );
  }
  const [, v1, resource, id, action] = new URL(req.url ?? '/', 'http://agent').pathname
    .replace(/\/+$/, '')
    .split('/');
  try {
    if (v1 !== 'v1') return fail(res, 404, 'not_found', 'No such route.');
    if (req.method === 'GET' && resource === 'info') return send(res, 200, info);
    if (resource === 'sessions' && !id) {
      if (req.method === 'GET') {
        const list = [...sessions.values()].map(({ messages, schemaVersion, ...rest }) => ({
          ...rest,
          messageCount: messages.length,
        }));
        return send(res, 200, { schemaVersion: V, sessions: list });
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        return send(res, 201, addSession(body.title));
      }
    }
    const session = id ? sessions.get(id) : undefined;
    if (resource === 'sessions' && id && !session)
      return fail(res, 404, 'not_found', `No session ${id}.`);
    if (session && !action && req.method === 'GET') return send(res, 200, session);
    if (session && req.method === 'POST') {
      if (action === 'messages') {
        const body = await readBody(req);
        if (!body.text) return fail(res, 400, 'bad_request', 'body.text is required');
        if (running.has(session.id))
          return fail(res, 409, 'busy', `Session ${session.id} is already running a turn.`);
        return await turn(res, session, body.text);
      }
      if (action === 'approvals') {
        const body = await readBody(req);
        const waiting = pending.get(body.callId);
        if (!waiting || waiting.sessionId !== session.id)
          return fail(
            res,
            404,
            'not_found',
            `No tool call ${body.callId} is waiting for approval.`,
          );
        waiting.resolve(body);
        return send(res, 204);
      }
      if (action === 'cancel') {
        running.get(session.id)?.abort();
        return send(res, 204);
      }
    }
    return fail(res, 404, 'not_found', `No route ${req.method} ${req.url}.`);
  } catch (error) {
    if (!res.headersSent) fail(res, 500, 'internal', String(error));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `mock agent on http://127.0.0.1:${PORT}  token: ${TOKEN}  CORS: ${ORIGINS.join(', ')}`,
  );
});
