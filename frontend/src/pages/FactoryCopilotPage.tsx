import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, History, MessageSquarePlus, Send, Terminal, Trash2, X } from 'lucide-react';
import { api, unwrap } from '../services/api';
import { LoadingState } from '../components/common/UiFeedback';

interface CopilotMessage {
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: Array<{ name: string; arguments: Record<string, unknown>; status?: string }>;
  tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  timestamp: string;
}

interface ConversationSummary {
  conversationId: string;
  title: string;
  language: 'en' | 'hi' | 'mr';
  messages: CopilotMessage[];
  updatedAt: string;
}

const SAMPLE_PROMPTS = [
  'Why is CNC-001 at risk, and how will it affect production?',
  'What is happening in the factory right now?',
  'Which machine has the highest failure risk?',
  'What is causing the production bottleneck?',
  'Which machine consumes the most energy?',
  'What maintenance should we prioritize?',
];

export const FactoryCopilotPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [language, setLanguage] = useState<'en' | 'hi' | 'mr'>('en');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [localMessages, setLocalMessages] = useState<CopilotMessage[]>([]);
  const [mobileSessionsOpen, setMobileSessionsOpen] = useState(false);

  const convosQuery = useQuery({
    queryKey: ['copilot-conversations'],
    queryFn: async () => unwrap<ConversationSummary[]>(await api.get('/copilot/conversations')),
  });

  const selectConversation = (convo: ConversationSummary) => {
    setActiveConvoId(convo.conversationId);
    setLanguage(convo.language || 'en');
    setLocalMessages(convo.messages || []);
  };

  const startNewChat = () => {
    setActiveConvoId(null);
    setLocalMessages([]);
  };

  const deleteConversation = async (id: string) => {
    await api.delete(`/copilot/conversations/${id}`);
    if (activeConvoId === id) startNewChat();
    await queryClient.invalidateQueries({ queryKey: ['copilot-conversations'] });
  };

  const sendMessage = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;

    const userMsg: CopilotMessage = {
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    setLocalMessages((prev) => [...prev, userMsg]);
    if (!promptText) setInput('');
    setSending(true);

    try {
      const res = unwrap<{
        conversationId: string;
        reply: string;
        toolCallsExecuted: Array<{ name: string; arguments: Record<string, unknown>; status?: string }>;
        tokenUsage: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
        dataTimestamp: string;
      }>(
        await api.post('/copilot/chat', {
          conversationId: activeConvoId || undefined,
          message: text,
          language,
        })
      );

      setActiveConvoId(res.conversationId);
      setLocalMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          toolCalls: res.toolCallsExecuted,
          tokenUsage: res.tokenUsage,
          timestamp: res.dataTimestamp || new Date().toISOString(),
        },
      ]);
      await queryClient.invalidateQueries({ queryKey: ['copilot-conversations'] });
    } catch {
      setLocalMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            'Unable to reach the Factory Copilot intelligence backend. Verify both backend and intelligence services are running.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  if (convosQuery.isLoading) return <LoadingState />;

  return (
    <div className="relative flex flex-col lg:grid h-[calc(100dvh-7.25rem)] sm:h-[calc(100dvh-8rem)] min-h-[480px] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Conversations Sidebar (Desktop pinned + Mobile toggleable overlay) */}
      <aside
        className={`${
          mobileSessionsOpen
            ? 'fixed inset-0 z-40 flex bg-black/60 p-3 lg:static lg:bg-transparent lg:p-0'
            : 'hidden lg:flex'
        } lg:col-span-3 overflow-hidden`}
      >
        <div className="scada-panel flex h-full w-72 max-w-[85vw] lg:w-full flex-col p-3 overflow-hidden">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                startNewChat();
                setMobileSessionsOpen(false);
              }}
              className="flex flex-1 items-center justify-center gap-2 rounded bg-[#00D5FF] py-2 text-xs font-semibold text-[#101418] hover:bg-[#00A9CC]"
            >
              <MessageSquarePlus className="h-4 w-4" /> New Operations Session
            </button>
            <button
              onClick={() => setMobileSessionsOpen(false)}
              className="rounded border border-[#34414C] p-2 text-[#9BAAB6] lg:hidden"
              aria-label="Close sessions"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between text-[11px] text-[#9BAAB6]">
            <span>Response Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'mr')}
              className="rounded border border-[#34414C] bg-[#101418] px-2 py-1 text-xs text-[#F3F6F8]"
            >
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="mr">Marathi (मराठी)</option>
            </select>
          </div>

          <div className="mt-4 flex-1 space-y-1.5 overflow-y-auto pr-1">
            {(convosQuery.data || []).map((c) => (
              <div
                key={c.conversationId}
                className={`flex items-center justify-between rounded border px-2.5 py-2 text-xs ${
                  activeConvoId === c.conversationId
                    ? 'border-[#00D5FF] bg-[#202830]'
                    : 'border-[#34414C] bg-[#101418]/60 hover:bg-[#202830]/60'
                }`}
              >
                <button
                  onClick={() => {
                    selectConversation(c);
                    setMobileSessionsOpen(false);
                  }}
                  className="min-w-0 flex-1 truncate text-left text-[#F3F6F8]"
                >
                  {c.title}
                </button>
                <button
                  onClick={() => void deleteConversation(c.conversationId)}
                  className="ml-2 text-[#9BAAB6] hover:text-[#F04438]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
        <div
          className="flex-1 lg:hidden"
          onClick={() => setMobileSessionsOpen(false)}
        />
      </aside>

      {/* Main Conversational Interface */}
      <section className="scada-panel flex min-h-0 flex-1 flex-col overflow-hidden lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#34414C] px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileSessionsOpen(true)}
              className="rounded border border-[#34414C] bg-[#202830] p-1.5 text-[#00D5FF] lg:hidden"
              title="Sessions & language"
            >
              <History className="h-4 w-4" />
            </button>
            <Bot className="hidden sm:block h-5 w-5 shrink-0 text-[#00D5FF]" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[#F3F6F8]">ForgeSphere Factory Copilot</h2>
              <p className="truncate text-[11px] text-[#9BAAB6]">
                Tool-grounded operational intelligence backed by live telemetry & calculations
              </p>
            </div>
          </div>
          <span className="hidden sm:inline-block rounded border border-[#34414C] bg-[#101418] px-2 py-0.5 text-[10px] font-mono text-[#32D583]">
            READ-ONLY SAFETY BOUNDARY
          </span>
        </div>

        {/* Message Stream */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {localMessages.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center gap-4 sm:gap-5 text-center py-4">
              <div className="max-w-lg">
                <h3 className="text-base font-semibold text-[#F3F6F8]">
                  Ask Operational Questions About Your Facility
                </h3>
                <p className="mt-1 text-xs text-[#9BAAB6]">
                  Every Copilot answer queries approved backend tools for real simulated telemetry,
                  calculated health/risk scores, OR-Tools schedules, and what-if simulations.
                </p>
              </div>
              <div className="grid max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
                {SAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => void sendMessage(p)}
                    className="rounded-md border border-[#34414C] bg-[#202830] p-3 text-left text-xs text-[#F3F6F8] hover:border-[#00D5FF]"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            localMessages.map((msg, i) => (
              <div
                key={i}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-3xl break-words rounded-lg border px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'border-[#00D5FF]/50 bg-[#00D5FF]/15 text-[#F3F6F8]'
                      : 'border-[#34414C] bg-[#202830] text-[#F3F6F8]'
                  }`}
                >
                  {msg.content}

                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#34414C] pt-2">
                      <Terminal className="h-3 w-3 text-[#00D5FF]" />
                      <span className="text-[10px] text-[#9BAAB6]">Tools queried:</span>
                      {msg.toolCalls.map((tc, idx) => (
                        <span
                          key={idx}
                          className="rounded bg-[#101418] px-1.5 py-0.5 font-mono text-[10px] text-[#00D5FF]"
                        >
                          {tc.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <span className="mt-1 font-mono text-[10px] text-[#9BAAB6]">
                  {new Date(msg.timestamp).toLocaleTimeString()}
                  {msg.tokenUsage?.totalTokens ? ` · ${msg.tokenUsage.totalTokens} tokens` : ''}
                </span>
              </div>
            ))
          )}
          {sending && (
            <div className="text-xs italic text-[#00D5FF]">
              Querying factory tools and compiling evidence-backed analysis...
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-[#34414C] bg-[#171D23] p-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about machine health, failure risk, bottlenecks, or run a what-if impact check..."
            className="flex-1 rounded border border-[#34414C] bg-[#101418] px-3 py-2.5 text-xs text-[#F3F6F8] placeholder-[#9BAAB6] focus:border-[#00D5FF] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="flex items-center gap-1.5 rounded bg-[#00D5FF] px-4 py-2.5 text-xs font-semibold text-[#101418] hover:bg-[#00A9CC] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" /> Ask
          </button>
        </form>
      </section>
    </div>
  );
};
