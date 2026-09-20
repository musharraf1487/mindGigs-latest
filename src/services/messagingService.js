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
  getDoc,
  setDoc,
  updateDoc
} from 'firebase/firestore';

/**
 * Generates a deterministic conversation ID from two user IDs.
 */
export const getConversationId = (uid1, uid2) => {
  return [uid1, uid2].sort().join('_');
};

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
 */
export const sendMessage = async ({ conversationId, senderId, receiverId, text, senderData, receiverData }) => {
  const batch = writeBatch(db);

  const messageRef = doc(collection(db, `conversations/${conversationId}/messages`));
  batch.set(messageRef, {
    senderId,
    receiverId,
    text: text.trim(),
    read: false,
    createdAt: serverTimestamp()
  });

  const conversationRef = doc(db, 'conversations', conversationId);
  batch.set(conversationRef, {
    participants: [senderId, receiverId].sort(),
    participantDetails: {
      [senderId]: {
        name: senderData.name || '',
        image: senderData.image || '',
        handle: senderData.handle || ''
      },
      [receiverId]: {
        name: receiverData.name || '',
        image: receiverData.image || '',
        handle: receiverData.handle || ''
      }
    },
    lastMessage: {
      text: text.trim(),
      senderId,
      createdAt: serverTimestamp()
    },
    unreadCount: {
      [receiverId]: increment(1),
      [senderId]: 0
    },
    updatedAt: serverTimestamp(),
    status: 'active'
  }, { merge: true });

  await batch.commit();
};

/**
 * Marks all messages in a conversation as read for the given user
 * by resetting their unread count to 0.
 */
export const markConversationAsRead = async (conversationId, uid) => {
  const conversationRef = doc(db, 'conversations', conversationId);
  await updateDoc(conversationRef, {
    [`unreadCount.${uid}`]: 0
  });
};
