import { db } from '../config/firebase';
import {
  doc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  increment,
  updateDoc
} from 'firebase/firestore';

/**
 * Generates a deterministic conversation ID from two user IDs.
 * firestore.rules pins a conversation's id to exactly this, so there is only
 * ever one thread per pair of users.
 */
export const getConversationId = (uid1, uid2) => {
  return [uid1, uid2].sort().join('_');
};

/**
 * Only a real URL is copied into a conversation doc. Some older user docs
 * carry an inlined data: image, which would bloat every conversation that
 * person is in toward Firestore's 1 MB doc limit.
 */
export const avatarUrl = (url) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '');

/**
 * Subscribes to all conversations the given user participates in,
 * ordered by most-recently updated first.
 * Returns the unsubscribe function.
 */
export const subscribeToConversations = (uid, onUpdate, onError) => {
  const q = query(
    collection(db, 'conversations'),
    where('participants', 'array-contains', uid),
    orderBy('updatedAt', 'desc')
  );

  const unsubscribe = onSnapshot(q, onUpdate, onError);
  return unsubscribe;
};

/**
 * Live total of unread messages across all of a user's conversations — the
 * dashboard's nav badge. Same query as the inbox itself, so no extra index.
 */
export const subscribeToUnreadTotal = (uid, onTotal) => {
  return subscribeToConversations(
    uid,
    (snapshot) => {
      const total = snapshot.docs.reduce((sum, d) => sum + (d.data().unreadCount?.[uid] || 0), 0);
      onTotal(total);
    },
    (err) => console.error('Unread count listener error:', err)
  );
};

/**
 * Subscribes to all messages within a conversation,
 * ordered by creation time ascending.
 * Returns the unsubscribe function.
 */
export const subscribeToMessages = (conversationId, onUpdate, onError) => {
  const q = query(
    collection(db, `conversations/${conversationId}/messages`),
    orderBy('createdAt', 'asc')
  );

  const unsubscribe = onSnapshot(q, onUpdate, onError);
  return unsubscribe;
};

/**
 * Sends a message using a batched write:
 * 1. Creates the message document in the messages subcollection.
 * 2. Upserts the conversation document with participant details,
 *    last message preview, unread counts, and timestamps.
 *
 * One batch, so the first message and the conversation it creates land
 * together — the message rules read the parent with getAfter() for this.
 */
export const sendMessage = async ({ conversationId, senderId, receiverId, text, senderData, receiverData }) => {
  const batch = writeBatch(db);
  const body = text.trim();

  const messageRef = doc(collection(db, `conversations/${conversationId}/messages`));
  batch.set(messageRef, {
    senderId,
    receiverId,
    text: body,
    createdAt: serverTimestamp()
  });

  const conversationRef = doc(db, 'conversations', conversationId);
  batch.set(conversationRef, {
    participants: [senderId, receiverId].sort(),
    participantDetails: {
      [senderId]: {
        name: senderData.name || '',
        image: avatarUrl(senderData.image),
        handle: senderData.handle || ''
      },
      [receiverId]: {
        name: receiverData.name || '',
        image: avatarUrl(receiverData.image),
        handle: receiverData.handle || ''
      }
    },
    lastMessage: {
      text: body.slice(0, 200),
      senderId,
      createdAt: serverTimestamp()
    },
    unreadCount: {
      [receiverId]: increment(1),
      [senderId]: 0
    },
    // Sending is also reading: you've obviously seen everything above it.
    lastReadAt: {
      [senderId]: serverTimestamp()
    },
    updatedAt: serverTimestamp(),
    status: 'active'
  }, { merge: true });

  await batch.commit();
};

/**
 * Marks a conversation as read for the given user: zeroes their unread count
 * and stamps lastReadAt, which the other side reads as a "seen" receipt.
 */
export const markConversationAsRead = async (conversationId, uid) => {
  const conversationRef = doc(db, 'conversations', conversationId);
  await updateDoc(conversationRef, {
    [`unreadCount.${uid}`]: 0,
    [`lastReadAt.${uid}`]: serverTimestamp()
  });
};
