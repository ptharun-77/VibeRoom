import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Smile,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { ChatMessage, RoomMember, UserProfile } from '../../types';
import { isStageEmojiReaction, PICKER_EMOJIS } from '../../services/chatService';
import { LiquidButton } from '../ui/LiquidButton';

interface RoomChatPanelProps {
  messages: ChatMessage[];
  members: RoomMember[];
  currentUser: UserProfile | null;
  isMember: boolean;
  canModerateChat: boolean;
  isLoadingMessages: boolean;
  isLoadingOlder: boolean;
  hasMoreOlder: boolean;
  chatError: string | null;
  realtimeStatus: 'idle' | 'connecting' | 'subscribed' | 'error';
  onJoinRoom: () => void;
  onRefreshMessages: () => void;
  onLoadOlder: () => void;
  onSendMessage: (content: string) => Promise<{ error: string | null }>;
  onRetryFailed: (tempId: string) => Promise<void>;
  onDismissFailed: (tempId: string) => void;
  onDeleteMessage: (messageId: string) => Promise<void>;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isNaN(date.getTime())) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return iso.includes('T') ? iso.split('T')[1].substring(0, 5) : 'now';
}

export const RoomChatPanel: React.FC<RoomChatPanelProps> = ({
  messages,
  members,
  currentUser,
  isMember,
  canModerateChat,
  isLoadingMessages,
  isLoadingOlder,
  hasMoreOlder,
  chatError,
  realtimeStatus,
  onJoinRoom,
  onRefreshMessages,
  onLoadOlder,
  onSendMessage,
  onRetryFailed,
  onDismissFailed,
  onDeleteMessage,
}) => {
  const [messageInput, setMessageInput] = useState('');
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const prevCountRef = useRef(0);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 90;
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (messages.length > prevCountRef.current && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMember || !messageInput.trim()) return;
    const contentToSend = messageInput;
    setMessageInput('');
    setIsEmojiPickerOpen(false);
    stickToBottomRef.current = true;
    const res = await onSendMessage(contentToSend);
    if (res.error) {
      // Failed message remains visible with Retry/Dismiss in the list
    }
  };

  const handleSendQuickEmoji = async (emoji: string) => {
    if (!isMember) return;
    setIsEmojiPickerOpen(false);
    stickToBottomRef.current = true;
    await onSendMessage(emoji);
  };

  if (!isMember) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <Lock className="w-7 h-7 text-[#F09ACB] opacity-85" />
        <p className="text-sm font-semibold text-[#F8F4FC]">Room chat is members-only</p>
        <p className="text-xs text-[#C4B8D4] max-w-xs leading-relaxed">
          Join this public room as a Listener to read persistent chat history, send emoji reactions, and talk with members.
        </p>
        <LiquidButton variant="primary" size="sm" onClick={onJoinRoom}>
          <UserPlus className="w-3.5 h-3.5" />
          <span>Join Room</span>
        </LiquidButton>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col p-3.5 sm:p-5 overflow-hidden">
      {/* Header status & refresh */}
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 text-[11px] text-[#B4B4C4]">
          <span
            className={`w-2 h-2 rounded-full ${
              realtimeStatus === 'subscribed'
                ? 'bg-[#1DB954]'
                : realtimeStatus === 'error'
                ? 'bg-rose-400'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span>
            {realtimeStatus === 'subscribed'
              ? 'Live chat connected'
              : realtimeStatus === 'error'
              ? 'Chat sync degraded'
              : 'Connecting chat...'}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefreshMessages}
          disabled={isLoadingMessages}
          className="inline-flex items-center gap-1.5 text-[11px] text-[#C4B8D4] hover:text-[#F8F4FC] bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 px-2.5 py-1 rounded-full transition cursor-pointer disabled:opacity-50"
          title="Reload persisted chat messages"
        >
          <RefreshCw
            className={`w-3 h-3 ${isLoadingMessages ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {chatError && (
        <div
          role="alert"
          className="mb-2.5 rounded-2xl bg-red-950/50 border border-red-500/35 px-3 py-2 text-[11px] text-red-200 flex items-center gap-2"
        >
          <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          <span className="truncate">{chatError}</span>
        </div>
      )}

      {/* Chronological Messages List */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto space-y-3 pr-1"
      >
        {hasMoreOlder && (
          <div className="text-center pb-1">
            <button
              type="button"
              onClick={onLoadOlder}
              disabled={isLoadingOlder}
              className="text-[11px] font-semibold text-[#F09ACB] hover:text-[#F8F4FC] bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 px-3 py-1 rounded-full transition cursor-pointer disabled:opacity-50"
            >
              {isLoadingOlder ? 'Loading older messages...' : 'Load older messages'}
            </button>
          </div>
        )}

        {isLoadingMessages && messages.length === 0 ? (
          <div className="py-16 flex flex-col items-center gap-2 text-xs text-[#C4B8D4]">
            <Loader2 className="w-5 h-5 text-[#F09ACB] animate-spin" />
            <span>Loading chat history...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="py-16 text-center space-y-2 text-[#968AA8]">
            <MessageSquare className="w-6 h-6 mx-auto opacity-45" />
            <p className="text-xs font-medium text-[#C4B8D4]">No messages yet</p>
            <p className="text-[11px] text-[#968AA8]">
              Start the conversation or drop an emoji reaction!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = currentUser?.id === msg.user_id;
            const memberRecord = members.find((m) => m.user_id === msg.user_id);
            const senderProfile = msg.profile || memberRecord?.profile;
            const senderName =
              senderProfile?.display_name || senderProfile?.username || 'Member';
            const avatarUrl = senderProfile?.avatar_url;
            const isEmojiBubble = isStageEmojiReaction(msg.content);
            const isFailed = msg.deliveryStatus === 'failed';
            const isSending = msg.deliveryStatus === 'sending';
            const canDelete =
              !isFailed &&
              !isSending &&
              (isOwn || canModerateChat);

            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={`flex gap-2.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
              >
                {/* Sender Avatar */}
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={senderName}
                    className="w-7 h-7 rounded-full object-cover border border-white/15 shrink-0 mt-0.5"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#F09ACB]/35 to-[#8B5CF6]/45 border border-white/15 flex items-center justify-center text-[11px] font-bold text-[#F8F4FC] shrink-0 mt-0.5">
                    {senderName.charAt(0).toUpperCase()}
                  </div>
                )}

                <div
                  className={`flex flex-col max-w-[82%] ${
                    isOwn ? 'items-end' : 'items-start'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-[#968AA8] mb-1 px-1">
                    <span
                      className={`font-semibold ${
                        isOwn ? 'text-[#F09ACB]' : 'text-[#F8F4FC]'
                      }`}
                    >
                      {isOwn ? 'You' : senderName}
                    </span>
                    <span className="text-[10px] text-[#968AA8] font-mono">
                      {formatMessageTime(msg.created_at)}
                    </span>
                  </div>

                  <div className="group flex items-start gap-1.5">
                    {isOwn && canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === msg.id}
                        onClick={() => {
                          setDeletingId(msg.id);
                          void onDeleteMessage(msg.id).finally(() =>
                            setDeletingId(null)
                          );
                        }}
                        className="opacity-75 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#7C7C8E] hover:text-rose-400 transition cursor-pointer mt-0.5"
                        title="Delete message"
                        aria-label="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <div
                      className={`rounded-2xl px-3.5 py-2 leading-relaxed break-words shadow-sm ${
                        isFailed
                          ? 'bg-rose-950/60 border border-rose-500/45 text-rose-100 text-xs'
                          : isEmojiBubble
                          ? 'bg-white/[0.06] border border-white/10 text-2xl py-1.5 px-3'
                          : isOwn
                          ? 'bg-[#1DB954]/18 border border-[#1DB954]/35 text-[#F5F5F7] text-xs'
                          : 'bg-[#181822] border border-white/[0.08] text-[#F5F5F7] text-xs'
                      }`}
                    >
                      {msg.content}
                    </div>

                    {!isOwn && canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === msg.id}
                        onClick={() => {
                          setDeletingId(msg.id);
                          void onDeleteMessage(msg.id).finally(() =>
                            setDeletingId(null)
                          );
                        }}
                        className="opacity-75 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#7C7C8E] hover:text-rose-400 transition cursor-pointer mt-0.5"
                        title="Delete message"
                        aria-label="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {isSending && (
                    <span className="text-[10px] text-zinc-500 mt-1 px-1">
                      Sending...
                    </span>
                  )}

                  {isFailed && (
                    <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-red-300">
                      <span>{msg.deliveryError || 'Failed to send'}</span>
                      <button
                        type="button"
                        onClick={() => void onRetryFailed(msg.id)}
                        className="inline-flex items-center gap-0.5 text-emerald-300 hover:text-emerald-200 font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Retry</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissFailed(msg.id)}
                        className="inline-flex items-center text-zinc-400 hover:text-white cursor-pointer"
                        aria-label="Dismiss failed message"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      {/* Emoji Picker Popover */}
      <AnimatePresence>
        {isEmojiPickerOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="mt-2 p-2.5 rounded-2xl bg-[#17112F]/95 border border-white/15 shadow-xl space-y-2 backdrop-blur-xl"
          >
            <div className="flex items-center justify-between text-[10px] text-[#C4B8D4] px-1">
              <span>Click to insert, or tap Send Emoji</span>
              <button
                type="button"
                onClick={() => setIsEmojiPickerOpen(false)}
                className="text-[#C4B8D4] hover:text-[#F8F4FC] cursor-pointer"
                aria-label="Close emoji picker"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PICKER_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() =>
                    setMessageInput((prev) => `${prev}${emoji}`)
                  }
                  onDoubleClick={() => void handleSendQuickEmoji(emoji)}
                  className="text-lg p-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.12] border border-white/10 transition cursor-pointer"
                  title={`Insert ${emoji} (double-click to send immediately)`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Message Composer */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
          className={`w-10 h-10 flex items-center justify-center rounded-full border transition cursor-pointer shrink-0 ${
            isEmojiPickerOpen
              ? 'bg-[#1DB954]/20 border-[#1DB954]/50 text-[#1DB954]'
              : 'bg-[#0A0A0D] border-white/12 text-[#B4B4C4] hover:text-[#F5F5F7] hover:border-white/25'
          }`}
          title="Open emoji picker"
          aria-label="Toggle emoji picker"
        >
          <Smile className="w-4 h-4" />
        </button>

        <input
          type="text"
          maxLength={1000}
          placeholder="Message the listening room..."
          value={messageInput}
          onChange={(e) => setMessageInput(e.target.value)}
          className="flex-1 min-w-0 min-h-[42px] bg-[#0A0A0D] border border-white/12 focus:border-[#1DB954] rounded-full px-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E]"
        />

        <LiquidButton
          type="submit"
          variant="primary"
          size="sm"
          disabled={!messageInput.trim()}
          className="px-3.5 py-2.5 shrink-0"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </LiquidButton>
      </form>
    </div>
  );
};
