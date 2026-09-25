import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Send, MessageSquare, User, ArrowLeft, CheckCheck } from 'lucide-react';
import {
  getConversationId,
  subscribeToConversations,
  subscribeToMessages,
  sendMessage,
  markConversationAsRead
} from '../../../services/messagingService';

// Mirrors the cap in firestore.rules (conversations/{id}/messages create).
const MAX_MESSAGE_LENGTH = 4000;

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

/** Returns a human-friendly relative time string. */
function relativeTime(firebaseTs) {
  if (!firebaseTs) return '';
  const date = firebaseTs.toDate ? firebaseTs.toDate() : new Date(firebaseTs);
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Formats a timestamp into a readable time for message bubbles. */
function formatMessageTime(firebaseTs) {
  if (!firebaseTs) return '';
  const date = firebaseTs.toDate ? firebaseTs.toDate() : new Date(firebaseTs);
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** Extracts the other participant's details from a conversation doc. */
function getOtherParticipant(convo, currentUid) {
  if (!convo.participantDetails) return { uid: '', name: 'Unknown', image: '', handle: '' };
  const otherUid = convo.participants?.find(p => p !== currentUid) || '';
  const details = convo.participantDetails[otherUid] || {};
  return { uid: otherUid, name: details.name || 'Unknown', image: details.image || '', handle: details.handle || '' };
}

/* ─── Inline styles ───────────────────────────────────────────────────────── */

const S = {
  container: {
    display: 'flex', flexDirection: 'row',
    height: 'calc(100vh - 160px)', minHeight: '520px',
    background: '#fff', borderRadius: 14,
    border: '1px solid rgba(0,0,0,0.06)', overflow: 'hidden',
  },

  /* ── Sidebar ── */
  sidebar: {
    width: 320, flexShrink: 0,
    borderRight: '1px solid #f1f5f9',
    display: 'flex', flexDirection: 'column',
  },
  sidebarHeader: {
    padding: '18px 20px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    borderBottom: '1px solid #f1f5f9',
  },
  sidebarTitle: {
    fontSize: 18, fontWeight: 700, color: 'var(--gd)',
    display: 'flex', alignItems: 'center', gap: 8,
  },
  unreadTotal: {
    background: 'var(--teal)', color: '#fff', fontSize: 11, fontWeight: 700,
    borderRadius: 99, minWidth: 22, height: 22,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    padding: '0 7px', lineHeight: 1,
  },
  convoList: {
    flex: 1, overflowY: 'auto', padding: '6px 0',
  },
  convoItem: (active) => ({
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '12px 18px', cursor: 'pointer',
    background: active ? 'rgba(26,184,160,0.08)' : 'transparent',
    borderLeft: active ? '3px solid var(--teal)' : '3px solid transparent',
    transition: 'background 0.15s, border-color 0.15s',
  }),
  avatar: (size = 42) => ({
    width: size, height: size, borderRadius: '50%', objectFit: 'cover',
    flexShrink: 0, background: '#f1f5f9',
  }),
  avatarFallback: (size = 42) => ({
    width: size, height: size, borderRadius: '50%',
    flexShrink: 0, background: '#f1f5f9',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: 'var(--mu)',
  }),
  convoMeta: { flex: 1, minWidth: 0 },
  convoName: { fontWeight: 600, fontSize: 14, color: 'var(--gd)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  convoPreview: {
    fontSize: 13, color: 'var(--mu)',
    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
    marginTop: 2,
  },
  convoRight: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0,
  },
  convoTime: { fontSize: 11, color: 'var(--mu)', whiteSpace: 'nowrap' },
  unreadBadge: {
    background: 'var(--teal)', color: '#fff', fontSize: 11, fontWeight: 700,
    borderRadius: 99, minWidth: 20, height: 20,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    padding: '0 6px', lineHeight: 1,
  },

  /* ── Chat pane ── */
  chatPane: {
    flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0,
  },
  chatTopBar: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '14px 20px', borderBottom: '1px solid #f1f5f9',
    background: '#fff',
  },
  chatTopName: { fontWeight: 700, fontSize: 15, color: 'var(--gd)' },
  chatTopHandle: { fontSize: 13, color: 'var(--mu)' },
  viewProfile: {
    marginLeft: 'auto', fontSize: 13, fontWeight: 600, color: 'var(--teal)',
    cursor: 'pointer', background: 'none', border: 'none', padding: '4px 10px',
    borderRadius: 8, transition: 'background 0.15s',
  },
  backBtn: {
    background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mu)',
    padding: 4, display: 'flex', alignItems: 'center', borderRadius: 6,
  },
  messageThread: {
    flex: 1, overflowY: 'auto', padding: '20px 24px',
    display: 'flex', flexDirection: 'column', gap: 6,
  },
  bubbleWrap: (isMine) => ({
    display: 'flex', flexDirection: 'column',
    alignItems: isMine ? 'flex-end' : 'flex-start',
    maxWidth: '70%', alignSelf: isMine ? 'flex-end' : 'flex-start',
  }),
  bubble: (isMine) => ({
    padding: '10px 16px',
    borderRadius: isMine ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
    background: isMine ? 'var(--teal)' : '#f1f5f9',
    color: isMine ? '#fff' : 'var(--gd)',
    fontSize: 14, lineHeight: 1.55, wordBreak: 'break-word',
    maxWidth: '100%',
  }),
  bubbleTime: (isMine) => ({
    fontSize: 11, color: isMine ? 'var(--mu)' : 'var(--mu)',
    marginTop: 3, display: 'flex', alignItems: 'center', gap: 4,
  }),
  inputBar: {
    borderTop: '1px solid #f1f5f9', padding: '14px 20px',
    display: 'flex', alignItems: 'flex-end', gap: 10,
    background: '#fff',
  },
  textarea: {
    flex: 1, resize: 'none', borderWidth: 1, borderStyle: 'solid', borderColor: '#e2e8f0',
    borderRadius: 10, padding: '10px 14px', fontSize: 14,
    fontFamily: 'var(--fu)', lineHeight: 1.5,
    outline: 'none', background: '#f8fafc',
    maxHeight: 120, overflow: 'auto',
    transition: 'border-color 0.15s',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
    background: 'var(--teal)',
    color: '#ffffff',
    boxShadow: '0 2px 8px rgba(25, 181, 166, 0.25)',
    transition: 'all 0.15s ease',
  },

  /* ── Empty state ── */
  emptyState: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: 14,
    color: 'var(--mu)', padding: 40,
  },
  emptyIcon: {
    width: 64, height: 64, borderRadius: 16,
    background: 'rgba(26,184,160,0.08)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: 'var(--teal)',
  },
  emptyText: { fontSize: 15, fontWeight: 500, textAlign: 'center' },
  emptySubtext: { fontSize: 13, color: 'var(--mu)', textAlign: 'center', maxWidth: 260 },

  /* ── Sidebar empty ── */
  sidebarEmpty: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: 10,
    color: 'var(--mu)', padding: 30,
  },

  /* ── Date divider ── */
  dateDivider: {
    display: 'flex', alignItems: 'center', gap: 12,
    margin: '12px 0 6px', padding: '0 8px',
  },
  dateLine: { flex: 1, height: 1, background: '#e2e8f0' },
  dateLabel: {
    fontSize: 11, fontWeight: 600, color: 'var(--mu)',
    padding: '2px 10px', background: '#f8fafc', borderRadius: 99,
    whiteSpace: 'nowrap', letterSpacing: '0.02em',
  },
};

/* ─── Component ───────────────────────────────────────────────────────────── */

/** Firestore Timestamp | Date | null → epoch ms (0 when unknown). */
function toMillis(ts) {
  if (!ts) return 0;
  if (ts.toMillis) return ts.toMillis();
  const d = ts instanceof Date ? ts : new Date(ts);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

/**
 * `user` is the Firestore user doc (name / image / handle) and is what the
 * other side sees as the sender. `currentUser` is the Firebase Auth user and is
 * only used for the uid — Auth carries no handle, and its displayName is often
 * empty for email/password accounts.
 */
export function Messaging({ currentUser, user = null, initialTargetUser = null, notify, nav }) {
  const uid = currentUser?.uid;
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeTargetUser, setActiveTargetUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(true);
  // A "Message X" click waiting for the inbox to load, so it can open the
  // existing thread with X or, failing that, a blank draft addressed to them.
  const [pendingTarget, setPendingTarget] = useState(initialTargetUser);

  const threadRef = useRef(null);
  const textareaRef = useRef(null);

  // Re-arm when a new target arrives while this section is already mounted
  // (e.g. the profile's Message button pressed with the dashboard open).
  useEffect(() => {
    if (initialTargetUser?.uid) setPendingTarget(initialTargetUser);
  }, [initialTargetUser?.uid]);

  // Always the live doc from the listener, so unread counts and the other
  // side's lastReadAt stay current while the thread is open.
  const selectedConvo = conversations.find(c => c.id === selectedId) || null;

  /* ── Scroll helper ── */
  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (threadRef.current) {
        threadRef.current.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
      }
    });
  }, []);

  /* ── Subscribe to conversations ── */
  useEffect(() => {
    if (!uid) return;

    const unsubscribe = subscribeToConversations(
      uid,
      (snapshot) => {
        // 'estimate' so a just-sent message's pending serverTimestamp reads as
        // "now" instead of null (which sorted and rendered as 1970).
        setConversations(snapshot.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })));
        setLoadingConversations(false);
      },
      (err) => {
        console.error('Conversations listener error:', err);
        setLoadingConversations(false);
        notify?.('Could not load your messages. Please refresh.', 'error');
      }
    );

    return () => unsubscribe();
  }, [uid]);

  /* ── Resolve a pending "Message X" target once the inbox has loaded ── */
  useEffect(() => {
    if (!pendingTarget?.uid || loadingConversations || !uid) return;
    setPendingTarget(null);

    if (pendingTarget.uid === uid) {
      notify?.('You cannot message yourself.', 'warn');
      return;
    }
    const existing = conversations.find(c => c.id === getConversationId(uid, pendingTarget.uid));
    if (existing) {
      setSelectedId(existing.id);
      setActiveTargetUser(getOtherParticipant(existing, uid));
    } else {
      // A draft: no conversation doc exists until the first message is sent.
      setSelectedId(null);
      setActiveTargetUser({
        uid: pendingTarget.uid,
        name: pendingTarget.name || '',
        image: pendingTarget.image || '',
        handle: pendingTarget.handle || '',
      });
    }
    setInputText('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTarget, loadingConversations, uid]);

  /* ── Subscribe to messages for the selected conversation ── */
  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }

    const unsubscribe = subscribeToMessages(
      selectedId,
      (snapshot) => {
        setMessages(snapshot.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })));
        scrollToBottom();
      },
      (err) => console.error('Messages listener error:', err)
    );

    return () => unsubscribe();
  }, [selectedId, scrollToBottom]);

  /* ── Read state ── */
  // Stamp lastReadAt on open (the other side's "Seen"), and again whenever a
  // message lands in the thread you're looking at — otherwise the unread badge
  // counts messages you watched arrive.
  const myUnread = selectedConvo?.unreadCount?.[uid] || 0;
  useEffect(() => {
    if (!selectedId || !uid) return;
    markConversationAsRead(selectedId, uid).catch(err => console.error('Mark read failed:', err));
  }, [selectedId, uid]);

  useEffect(() => {
    if (!selectedId || !uid || myUnread === 0) return;
    if (document.visibilityState !== 'visible') return;
    markConversationAsRead(selectedId, uid).catch(err => console.error('Mark read failed:', err));
  }, [selectedId, uid, myUnread]);

  // Coming back to a backgrounded tab with the thread open counts as reading it.
  useEffect(() => {
    if (!selectedId || !uid) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && myUnread > 0) {
        markConversationAsRead(selectedId, uid).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [selectedId, uid, myUnread]);

  /* ── Select a conversation from the sidebar ── */
  const handleSelectConvo = useCallback((convo) => {
    setSelectedId(convo.id);
    setActiveTargetUser(getOtherParticipant(convo, uid));
    setInputText('');
  }, [uid]);

  const closeChat = useCallback(() => {
    setSelectedId(null);
    setActiveTargetUser(null);
    setMessages([]);
  }, []);

  /* ── Send message ── */
  const handleSend = useCallback(async () => {
    const text = inputText.trim();
    if (!text || sending || !activeTargetUser?.uid || !uid) return;
    if (text.length > MAX_MESSAGE_LENGTH) {
      notify?.(`Messages can be at most ${MAX_MESSAGE_LENGTH} characters.`, 'warn');
      return;
    }

    setSending(true);
    const convoId = getConversationId(uid, activeTargetUser.uid);

    try {
      await sendMessage({
        conversationId: convoId,
        senderId: uid,
        receiverId: activeTargetUser.uid,
        text,
        senderData: {
          name: user?.name || currentUser.displayName || (currentUser.email || '').split('@')[0] || 'User',
          image: user?.image || currentUser.photoURL || '',
          handle: user?.handle || '',
        },
        receiverData: activeTargetUser,
      });

      setInputText('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      // A draft just became a real conversation — select it so the thread
      // subscribes. The conversations listener fills in the rest.
      if (selectedId !== convoId) setSelectedId(convoId);
      scrollToBottom();
    } catch (err) {
      console.error('Send failed:', err);
      notify?.('Failed to send message. Please try again.', 'error');
    } finally {
      setSending(false);
    }
  }, [inputText, sending, activeTargetUser, uid, user, currentUser, selectedId, scrollToBottom, notify]);

  /* ── Keyboard handler for textarea ── */
  const handleKeyDown = useCallback((e) => {
    // isComposing: Enter confirms an IME candidate (CJK input) — not a send.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  }, [handleSend]);

  /* ── Auto-resize textarea ── */
  const handleInput = useCallback((e) => {
    setInputText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, []);

  /* ── Computed values ── */
  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount?.[uid] || 0), 0);

  const showChat = !!activeTargetUser?.uid;

  // "Seen" — the other participant has read up to here.
  const otherReadAt = toMillis(selectedConvo?.lastReadAt?.[activeTargetUser?.uid]);

  /* ── Date divider logic ── */
  function shouldShowDateDivider(msgs, idx) {
    if (idx === 0) return true;
    const curr = new Date(toMillis(msgs[idx].createdAt));
    const prev = new Date(toMillis(msgs[idx - 1].createdAt));
    return curr.toDateString() !== prev.toDateString();
  }

  function formatDividerDate(ts) {
    if (!ts) return '';
    const date = ts.toDate ? ts.toDate() : new Date(ts);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  const tooLong = inputText.trim().length > MAX_MESSAGE_LENGTH;
  const cantSend = !inputText.trim() || sending || tooLong;

  /* ─── Render ────────────────────────────────────────────────────────────── */
  return (
    <div style={S.container} className={`msg-shell${showChat ? ' has-chat' : ''}`}>
      {/* ── Left Sidebar ── */}
      <div style={S.sidebar} className="msg-sidebar">
        <div style={S.sidebarHeader}>
          <div style={S.sidebarTitle}>
            <MessageSquare size={20} />
            Messages
            {totalUnread > 0 && <span style={S.unreadTotal}>{totalUnread}</span>}
          </div>
        </div>

        <div style={S.convoList}>
          {loadingConversations ? (
            <div style={S.sidebarEmpty}>
              <span style={{ fontSize: 13 }}>Loading conversations…</span>
            </div>
          ) : conversations.length === 0 ? (
            <div style={S.sidebarEmpty}>
              <MessageSquare size={32} style={{ color: 'var(--mu)', opacity: 0.4 }} />
              <span style={{ fontSize: 13, textAlign: 'center' }}>No conversations yet</span>
            </div>
          ) : (
            conversations.map(convo => {
              const other = getOtherParticipant(convo, uid);
              const unread = convo.unreadCount?.[uid] || 0;
              const isActive = selectedId === convo.id;
              return (
                <div
                  key={convo.id}
                  style={S.convoItem(isActive)}
                  onClick={() => handleSelectConvo(convo)}
                  onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'rgba(0,0,0,0.02)'; }}
                  onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                >
                  {other.image ? (
                    <img src={other.image} alt={other.name} style={S.avatar(42)} />
                  ) : (
                    <div style={S.avatarFallback(42)}>
                      <User size={20} />
                    </div>
                  )}
                  <div style={S.convoMeta}>
                    <div style={{ ...S.convoName, fontWeight: unread > 0 ? 700 : 600 }}>{other.name}</div>
                    <div style={{ ...S.convoPreview, color: unread > 0 ? 'var(--gd)' : 'var(--mu)' }}>
                      {convo.lastMessage?.senderId === uid && (
                        <span style={{ marginRight: 4, opacity: 0.7 }}>You: </span>
                      )}
                      {convo.lastMessage?.text || 'Start a conversation'}
                    </div>
                  </div>
                  <div style={S.convoRight}>
                    <span style={S.convoTime}>
                      {relativeTime(convo.lastMessage?.createdAt || convo.updatedAt)}
                    </span>
                    {unread > 0 && <span style={S.unreadBadge}>{unread}</span>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ── Right Pane ── */}
      {showChat ? (
        <div style={S.chatPane} className="msg-chat">
          {/* Top bar */}
          <div style={S.chatTopBar}>
            <button
              style={S.backBtn}
              onClick={closeChat}
              title="Back to conversations"
            >
              <ArrowLeft size={18} />
            </button>
            {activeTargetUser.image ? (
              <img src={activeTargetUser.image} alt={activeTargetUser.name} style={S.avatar(36)} />
            ) : (
              <div style={S.avatarFallback(36)}>
                <User size={18} />
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={S.chatTopName}>{activeTargetUser.name || 'Unknown'}</div>
              {activeTargetUser.handle && (
                <div style={S.chatTopHandle}>@{activeTargetUser.handle}</div>
              )}
            </div>
            {/* Only experts have a public profile, and only experts have a
                handle — so the handle is the tell. */}
            {activeTargetUser.handle && (
              <button
                style={S.viewProfile}
                onClick={() => nav('public-profile', { expertId: activeTargetUser.uid })}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(26,184,160,0.08)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
              >
                View Profile
              </button>
            )}
          </div>

          {/* Messages thread */}
          <div style={S.messageThread} ref={threadRef}>
            {messages.length === 0 ? (
              <div style={{ ...S.emptyState, padding: 0 }}>
                <div style={S.emptyIcon}>
                  <MessageSquare size={28} />
                </div>
                <span style={S.emptyText}>No messages yet</span>
                <span style={S.emptySubtext}>
                  Send a message to start chatting with {activeTargetUser.name || 'them'}
                </span>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isMine = msg.senderId === uid;
                const seen = isMine && otherReadAt > 0 && toMillis(msg.createdAt) <= otherReadAt;
                return (
                  <React.Fragment key={msg.id}>
                    {shouldShowDateDivider(messages, idx) && (
                      <div style={S.dateDivider}>
                        <div style={S.dateLine} />
                        <span style={S.dateLabel}>{formatDividerDate(msg.createdAt)}</span>
                        <div style={S.dateLine} />
                      </div>
                    )}
                    <div style={S.bubbleWrap(isMine)}>
                      <div style={{ ...S.bubble(isMine), whiteSpace: 'pre-wrap' }}>{msg.text}</div>
                      <div style={S.bubbleTime(isMine)}>
                        {formatMessageTime(msg.createdAt)}
                        {seen && (
                          <CheckCheck size={14} style={{ color: 'var(--teal)', marginLeft: 2 }} aria-label="Seen" />
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })
            )}
          </div>

          {/* Input bar */}
          <div style={S.inputBar}>
            <textarea
              ref={textareaRef}
              style={{ ...S.textarea, ...(tooLong ? { borderColor: '#e84444' } : {}) }}
              rows={1}
              placeholder="Type a message…"
              value={inputText}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              onFocus={(e) => { if (!tooLong) e.target.style.borderColor = 'var(--teal)'; }}
              onBlur={(e) => { if (!tooLong) e.target.style.borderColor = '#e2e8f0'; }}
            />
            <button
              type="button"
              style={{
                ...S.sendBtn,
                opacity: cantSend ? 0.45 : 1,
                pointerEvents: cantSend ? 'none' : 'auto',
                cursor: cantSend ? 'not-allowed' : 'pointer',
              }}
              onClick={handleSend}
              disabled={cantSend}
              title={tooLong ? `Max ${MAX_MESSAGE_LENGTH} characters` : 'Send message'}
            >
              <Send size={18} color="#ffffff" style={{ transform: 'translateX(1px)' }} />
            </button>
          </div>
        </div>
      ) : (
        /* ── Empty state — no conversation selected ── */
        <div style={S.emptyState} className="msg-chat">
          <div style={S.emptyIcon}>
            <MessageSquare size={28} />
          </div>
          <span style={S.emptyText}>Select a conversation to start chatting</span>
          <span style={S.emptySubtext}>
            Choose from your existing conversations on the left, or message someone from their profile.
          </span>
        </div>
      )}
    </div>
  );
}
