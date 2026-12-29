/**
 * One-command Appwrite schema provisioning script for Relay Chat.
 *
 * Usage:
 *   APPWRITE_ENDPOINT="https://cloud.appwrite.io/v1" \
 *   APPWRITE_PROJECT_ID="your-project-id" \
 *   APPWRITE_API_KEY="your-server-api-key" \
 *   node scripts/setup-appwrite.mjs
 *
 * Required API Key scopes:
 *   databases.read, databases.write, collections.read, collections.write,
 *   attributes.read, attributes.write, indexes.read, indexes.write,
 *   buckets.read, buckets.write
 */

const ENDPOINT = (process.env.APPWRITE_ENDPOINT || 'https://sgp.cloud.appwrite.io/v1').replace(/\/$/, '');
const PROJECT_ID = process.env.APPWRITE_PROJECT_ID || '6b2d54340027d7bc34ca';
const API_KEY = process.env.APPWRITE_API_KEY;
const DB_ID = process.env.APPWRITE_DATABASE_ID || '6b2d554100119298e2c9';
const PROFILES_ID = process.env.APPWRITE_PROFILES_COLLECTION_ID || '6b2d5734003c6370977d';
const CONVERSATIONS_ID = process.env.APPWRITE_CONVERSATIONS_COLLECTION_ID || '6b2d6892001eb8bfdba2';
const MESSAGES_ID = process.env.APPWRITE_MESSAGES_COLLECTION_ID || '6b2d5a49001c82a4b494';
const BUCKET_ID = process.env.APPWRITE_BUCKET_ID || '6b2d557a001d554f528c';

if (!PROJECT_ID || !API_KEY) {
  console.error('Missing APPWRITE_PROJECT_ID or APPWRITE_API_KEY environment variables.');
  process.exit(1);
}

const headers = {
  'Content-Type': 'application/json',
  'X-Appwrite-Project': PROJECT_ID,
  'X-Appwrite-Key': API_KEY,
};

async function api(method, path, body) {
  const res = await fetch(`${ENDPOINT}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }
  if (!res.ok && res.status !== 409) {
    throw new Error(`${method} ${path} failed (${res.status}): ${json.message || text}`);
  }
  return { status: res.status, data: json };
}

async function ensureDatabase() {
  const res = await api('POST', '/databases', {
    databaseId: DB_ID,
    name: 'Relay Chat',
    enabled: true,
  });
  console.log(res.status === 409 ? `Database '${DB_ID}' already exists` : `Created database '${DB_ID}'`);
}

async function ensureCollection(collectionId, name, permissions) {
  const res = await api('POST', `/databases/${DB_ID}/collections`, {
    collectionId,
    name,
    permissions,
    documentSecurity: false,
    enabled: true,
  });
  console.log(res.status === 409 ? `Collection '${collectionId}' already exists` : `Created collection '${collectionId}'`);
}

async function addAttr(collectionId, type, payload) {
  const res = await api('POST', `/databases/${DB_ID}/collections/${collectionId}/attributes/${type}`, payload);
  if (res.status !== 409) {
    console.log(`  + ${collectionId}.${payload.key} (${type})`);
  }
}

async function addIndex(collectionId, payload) {
  const res = await api('POST', `/databases/${DB_ID}/collections/${collectionId}/indexes`, payload);
  if (res.status !== 409) {
    console.log(`  + index ${collectionId}.${payload.key}`);
  }
}

async function ensureBucket() {
  const res = await api('POST', '/storage/buckets', {
    bucketId: BUCKET_ID,
    name: 'Chat Media',
    permissions: ['create("users")', 'read("users")', 'update("users")', 'delete("users")'],
    fileSecurity: false,
    enabled: true,
    maximumFileSize: 15 * 1024 * 1024,
    allowedFileExtensions: [],
    compression: 'none',
    encryption: true,
    antivirus: true,
  });
  console.log(res.status === 409 ? `Bucket '${BUCKET_ID}' already exists` : `Created bucket '${BUCKET_ID}'`);
}

async function main() {
  await ensureDatabase();

  const authPerms = ['create("users")', 'read("users")', 'update("users")', 'delete("users")'];

  // 1. Profiles collection
  await ensureCollection(PROFILES_ID, 'Profiles', authPerms);
  await addAttr(PROFILES_ID, 'string', { key: 'userId', size: 64, required: true });
  await addAttr(PROFILES_ID, 'string', { key: 'name', size: 120, required: true });
  await addAttr(PROFILES_ID, 'string', { key: 'email', size: 180, required: false, default: '' });
  await addAttr(PROFILES_ID, 'string', { key: 'phone', size: 32, required: false, default: '' });
  await addAttr(PROFILES_ID, 'string', { key: 'about', size: 240, required: false, default: 'Available on Relay' });
  await addAttr(PROFILES_ID, 'string', { key: 'avatarUrl', size: 500, required: false, default: '' });
  await addAttr(PROFILES_ID, 'boolean', { key: 'isOnline', required: false, default: false });
  await addAttr(PROFILES_ID, 'string', { key: 'lastSeen', size: 64, required: false, default: '' });
  await addIndex(PROFILES_ID, { key: 'idx_userId', type: 'unique', attributes: ['userId'] });

  // 2. Conversations collection
  await ensureCollection(CONVERSATIONS_ID, 'Conversations', authPerms);
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'type', size: 16, required: true }); // 'direct' | 'group'
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'title', size: 120, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'description', size: 300, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'avatarUrl', size: 500, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'participantIds', size: 64, required: true, array: true });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'directKey', size: 140, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'createdBy', size: 64, required: true });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'lastMessageText', size: 500, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'lastMessageSenderId', size: 64, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'lastMessageAt', size: 64, required: false, default: '' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'lastMessageStatus', size: 20, required: false, default: 'sent' });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'pinnedBy', size: 64, required: false, array: true });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'mutedBy', size: 64, required: false, array: true });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'archivedBy', size: 64, required: false, array: true });
  await addAttr(CONVERSATIONS_ID, 'string', { key: 'typingJson', size: 1000, required: false, default: '{}' });
  await addIndex(CONVERSATIONS_ID, { key: 'idx_participants', type: 'key', attributes: ['participantIds'] });

  // 3. Messages collection
  await ensureCollection(MESSAGES_ID, 'Messages', authPerms);
  await addAttr(MESSAGES_ID, 'string', { key: 'conversationId', size: 64, required: true });
  await addAttr(MESSAGES_ID, 'string', { key: 'senderId', size: 64, required: true });
  await addAttr(MESSAGES_ID, 'string', { key: 'senderName', size: 120, required: true });
  await addAttr(MESSAGES_ID, 'string', { key: 'text', size: 4000, required: false, default: '' });
  await addAttr(MESSAGES_ID, 'string', { key: 'type', size: 20, required: false, default: 'text' }); // text | image | file | audio
  await addAttr(MESSAGES_ID, 'string', { key: 'attachmentJson', size: 2000, required: false, default: '' });
  await addAttr(MESSAGES_ID, 'string', { key: 'replyToId', size: 64, required: false, default: '' });
  await addAttr(MESSAGES_ID, 'string', { key: 'replyPreview', size: 300, required: false, default: '' });
  await addAttr(MESSAGES_ID, 'string', { key: 'replySenderName', size: 120, required: false, default: '' });
  await addAttr(MESSAGES_ID, 'string', { key: 'reactionsJson', size: 2000, required: false, default: '{}' });
  await addAttr(MESSAGES_ID, 'string', { key: 'readBy', size: 64, required: false, array: true });
  await addAttr(MESSAGES_ID, 'string', { key: 'starredBy', size: 64, required: false, array: true });
  await addAttr(MESSAGES_ID, 'boolean', { key: 'edited', required: false, default: false });
  await addAttr(MESSAGES_ID, 'boolean', { key: 'deleted', required: false, default: false });
  await addAttr(MESSAGES_ID, 'string', { key: 'createdAt', size: 64, required: true });
  await addIndex(MESSAGES_ID, { key: 'idx_conversation', type: 'key', attributes: ['conversationId'] });

  // 4. Storage bucket
  await ensureBucket();

  console.log('\nRelay Appwrite provisioning complete.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
