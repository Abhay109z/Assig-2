import { Check, Copy, MessageSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import type { ConversationThread, Product } from '../types';

interface RepliesViewProps {
  activeProduct: Product | null;
  conversations: ConversationThread[];
  busyAction: string | null;
  onCreateConversation: (data: {
    product_id: number;
    prospect_name: string;
    company_name: string;
    subject: string;
    sent_message: string;
    reply_message: string;
  }) => Promise<void>;
  onClassifyReply: (id: number) => Promise<void>;
}

export function RepliesView({
  activeProduct,
  conversations,
  busyAction,
  onCreateConversation,
  onClassifyReply,
}: RepliesViewProps) {
  const [selectedId, setSelectedId] = useState<number | null>(conversations[0]?.id || null);
  const [showAdd, setShowAdd] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [form, setForm] = useState({
    prospect_name: '',
    company_name: '',
    subject: '',
    sent_message: '',
    reply_message: '',
  });

  const activeThread =
    conversations.find((c) => c.id === selectedId) || conversations[0] || null;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProduct) return;
    await onCreateConversation({
      product_id: activeProduct.id,
      ...form,
    });
    setForm({
      prospect_name: '',
      company_name: '',
      subject: '',
      sent_message: '',
      reply_message: '',
    });
    setShowAdd(false);
  }

  async function copySuggestedReply(thread: ConversationThread) {
    if (!thread.classification?.suggested_reply) return;
    await navigator.clipboard.writeText(thread.classification.suggested_reply);
    setCopiedId(thread.id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#D5E8E7]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            Reply classification · {activeProduct?.name}
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Classify prospect responses offline into intent categories, next actions, and tailored
            follow-up replies.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add sample reply
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-[#D6D3CD] rounded-lg p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#18181B]">Log prospect conversation thread</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              required
              placeholder="Prospect name *"
              value={form.prospect_name}
              onChange={(e) => setForm({ ...form, prospect_name: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              required
              placeholder="Company name *"
              value={form.company_name}
              onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
            <input
              required
              placeholder="Email subject *"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Your original sent email (optional)"
            value={form.sent_message}
            onChange={(e) => setForm({ ...form, sent_message: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
          />
          <textarea
            required
            rows={4}
            placeholder="Paste the prospect's reply text *"
            value={form.reply_message}
            onChange={(e) => setForm({ ...form, reply_message: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md cursor-pointer"
            >
              Save conversation
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-2 text-xs text-[#57534E] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-[#D5E8E7] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D5E8E7]">
            <h2 className="text-sm font-semibold text-[#18181B]">
              Conversation threads ({conversations.length})
            </h2>
          </div>
          <ul className="divide-y divide-[#EFECE6]">
            {conversations.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                    activeThread?.id === c.id ? 'bg-[#EEF7F6]' : 'hover:bg-[#FAFAF8]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#18181B] truncate">{c.prospect_name}</p>
                  <p className="text-xs text-[#57534E] truncate">{c.company_name}</p>
                  <p className="text-xs text-[#78716C] truncate mt-1">
                    {c.classification ? c.classification.intent : 'Unclassified reply'}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-8 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-6">
          {!activeThread ? (
            <div className="py-12 text-center text-sm text-[#78716C]">
              Select a thread or add a prospect reply to classify it locally.
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#EFECE6]">
                <div>
                  <h2 className="text-lg font-semibold text-[#18181B]">{activeThread.subject}</h2>
                  <p className="text-xs text-[#57534E] mt-0.5">
                    {activeThread.prospect_name} · {activeThread.company_name}
                    {activeThread.engine_used ? ` · Classified via ${activeThread.engine_used}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === `reply_${activeThread.id}`}
                  onClick={() => onClassifyReply(activeThread.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  {busyAction === `reply_${activeThread.id}`
                    ? 'Classifying reply…'
                    : activeThread.classification
                      ? 'Re-classify reply'
                      : 'Classify reply'}
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-[#78716C] mb-1">Outbound sent</p>
                  <p className="text-xs text-[#57534E] bg-[#FAFAF8] border border-[#EFECE6] rounded-md p-3.5 leading-relaxed">
                    {activeThread.sent_message}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-[#18181B] mb-1">
                    Inbound reply from {activeThread.prospect_name}
                  </p>
                  <p className="text-sm text-[#18181B] bg-[#EEF7F6]/70 border border-[#D5E8E7] rounded-md p-4 leading-relaxed">
                    {activeThread.reply_message}
                  </p>
                </div>
              </div>

              {activeThread.classification ? (
                <div className="pt-5 border-t border-[#D5E8E7] space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-[#57534E]">Intent classification</p>
                      <p
                        className={`font-semibold mt-0.5 ${
                          activeThread.classification.intent.includes('Interested') ||
                          activeThread.classification.intent.includes('Referral')
                            ? 'text-[#15803D]'
                            : activeThread.classification.intent.includes('Not Interested')
                              ? 'text-[#B91C1C]'
                              : 'text-[#B45309]'
                        }`}
                      >
                        {activeThread.classification.intent}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#57534E]">Sentiment</p>
                      <p className="font-medium text-[#18181B] mt-0.5">
                        {activeThread.classification.sentiment}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#57534E]">Confidence</p>
                      <p className="font-mono tabular-nums font-semibold text-[#18181B] mt-0.5">
                        {activeThread.classification.confidence}%
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EFECE6] text-xs">
                    <div>
                      <p className="font-medium text-[#57534E] mb-1">Key takeaway</p>
                      <p className="text-[#18181B] leading-relaxed">
                        {activeThread.classification.key_takeaway}
                      </p>
                    </div>
                    <div>
                      <p className="font-medium text-[#57534E] mb-1">Recommended next step</p>
                      <p className="text-[#18181B] leading-relaxed">
                        {activeThread.classification.recommended_action}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#EFECE6] space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-[#57534E]">Suggested follow-up reply</p>
                      <button
                        type="button"
                        onClick={() => copySuggestedReply(activeThread)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                      >
                        {copiedId === activeThread.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copy response
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-[#18181B] bg-[#FAFAF8] border border-[#EFECE6] rounded-md p-3.5 leading-relaxed">
                      {activeThread.classification.suggested_reply}
                    </pre>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#78716C] pt-3 border-t border-[#EFECE6]">
                  Click “Classify reply” to extract intent, sentiment, next action, and a suggested
                  follow-up locally.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
