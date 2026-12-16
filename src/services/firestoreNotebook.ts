import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DEFAULT_SETTINGS, SEED_METHODS, SEED_RECORDS } from '../data/seedData';
import type {
  Attachment,
  AttachmentKind,
  AuthUser,
  ErrorRecord,
  MethodLibraryItem,
  UserSettings,
} from '../types/sen';
import {
  sanitizeDocId,
  sanitizeErrorRecord,
  sanitizeMethodItem,
  sanitizeUserSettings,
} from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

const MAX_ATTACHMENT_DATAURL_CHARS = 750_000;
const FIRESTORE_ATT_PREFIX = 'firestore://';

// In-memory cache for fetched attachment dataUrls keyed by `${uid}:${attId}`
const attachmentDataUrlCache = new Map<string, string>();

function cacheKey(uid: string, attId: string): string {
  return `${uid}:${attId}`;
}

export function extractFirestoreAttachmentId(url: string | undefined | null): string | null {
  if (!url || !url.startsWith(FIRESTORE_ATT_PREFIX)) return null;
  const raw = url.slice(FIRESTORE_ATT_PREFIX.length).trim();
  return raw ? sanitizeDocId(raw, 'att') : null;
}

function timestampToIso(val: unknown, fallbackIso = new Date().toISOString()): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallbackIso;
    }
  }
  if (typeof val === 'string' && val.trim()) {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : fallbackIso;
  }
  return fallbackIso;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function buildDefaultSettingsForUser(displayName: string): UserSettings {
  return sanitizeUserSettings(
    {
      ...DEFAULT_SETTINGS,
      displayName: displayName.trim().slice(0, 80) || 'Học sinh',
      dismissedCrossInsights: [],
    },
    displayName
  );
}

export async function ensureUserProfileDoc(
  firebaseUser: FirebaseUser
): Promise<{ user: AuthUser; settings: UserSettings }> {
  const uid = sanitizeDocId(firebaseUser.uid, 'usr');
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const fallbackName =
    (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Học sinh')
      .trim()
      .slice(0, 100) || 'Học sinh';
  const email = (firebaseUser.email || `${uid}@google.local`).trim().slice(0, 200);

  if (!snap.exists()) {
    const settings = buildDefaultSettingsForUser(fallbackName);
    const payload = stripUndefinedDeep({
      id: uid,
      email,
      fullName: fallbackName,
      settings,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await setDoc(userRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    return {
      user: {
        id: uid,
        email,
        fullName: fallbackName,
        createdAt: new Date().toISOString(),
      },
      settings,
    };
  }

  const data = snap.data() as Record<string, unknown>;
  const storedFullName =
    typeof data.fullName === 'string' && data.fullName.trim()
      ? data.fullName.trim().slice(0, 100)
      : fallbackName;
  const storedEmail =
    typeof data.email === 'string' && data.email.trim() ? data.email.trim() : email;
  const settings = sanitizeUserSettings(data.settings, storedFullName);

  return {
    user: {
      id: uid,
      email: storedEmail,
      fullName: storedFullName,
      createdAt: timestampToIso(data.createdAt),
    },
    settings,
  };
}

export async function saveUserProfileAndSettings(
  uid: string,
  params: { fullName?: string; settings: UserSettings }
): Promise<{ fullName?: string; settings: UserSettings }> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const userPath = `users/${cleanUid}`;
  const userRef = doc(db, 'users', cleanUid);
  const sanitizedSettings = sanitizeUserSettings(params.settings, params.settings.displayName);

  const updatePayload: Record<string, unknown> = {
    settings: stripUndefinedDeep(sanitizedSettings),
    updatedAt: serverTimestamp(),
  };

  let cleanFullName: string | undefined;
  if (typeof params.fullName === 'string') {
    cleanFullName = params.fullName.trim().slice(0, 100);
    if (cleanFullName.length < 2) {
      throw new Error('Họ và tên tài khoản phải có ít nhất 2 ký tự.');
    }
    updatePayload.fullName = cleanFullName;
  }

  try {
    await updateDoc(userRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  return { fullName: cleanFullName, settings: sanitizedSettings };
}

export async function loadNotebookForUser(uid: string): Promise<{
  records: ErrorRecord[];
  methods: MethodLibraryItem[];
}> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const recordsColPath = `users/${cleanUid}/errorRecords`;
  const methodsColPath = `users/${cleanUid}/methods`;

  let recordsSnap;
  try {
    const recordsQuery = query(
      collection(db, recordsColPath),
      where('ownerId', '==', cleanUid),
      limit(200)
    );
    recordsSnap = await getDocs(recordsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, recordsColPath);
  }

  let methodsSnap;
  try {
    const methodsQuery = query(
      collection(db, methodsColPath),
      where('ownerId', '==', cleanUid),
      limit(200)
    );
    methodsSnap = await getDocs(methodsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, methodsColPath);
  }

  const records: ErrorRecord[] = [];
  for (const docSnap of recordsSnap.docs) {
    const raw = docSnap.data() as Record<string, unknown>;
    const sanitized = sanitizeErrorRecord({
      ...raw,
      id: docSnap.id,
      createdAt: timestampToIso(raw.createdAt),
      updatedAt: timestampToIso(raw.updatedAt),
    });
    if (sanitized) {
      records.push(sanitized);
    }
  }
  records.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const methods: MethodLibraryItem[] = [];
  for (const docSnap of methodsSnap.docs) {
    const raw = docSnap.data() as Record<string, unknown>;
    const sanitized = sanitizeMethodItem({
      ...raw,
      id: docSnap.id,
      createdAt: timestampToIso(raw.createdAt),
      updatedAt: timestampToIso(raw.updatedAt),
    });
    if (sanitized) {
      methods.push(sanitized);
    }
  }
  methods.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  return { records, methods };
}

export async function uploadAttachmentToFirestore(
  uid: string,
  params: {
    id?: string;
    recordId: string;
    kind: AttachmentKind;
    mimeType: string;
    fileName: string;
    sizeBytes: number;
    dataUrl: string;
  }
): Promise<Attachment> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const cleanRecordId = sanitizeDocId(params.recordId || 'draft', 'err');
  const cleanAttId = sanitizeDocId(
    params.id || `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    'att'
  );

  if (!/^data:image\/[a-zA-Z0-9.+-]+;base64,.+$/.test(params.dataUrl)) {
    throw new Error('Ảnh tải lên không đúng định dạng hình ảnh hợp lệ.');
  }
  if (params.dataUrl.length > MAX_ATTACHMENT_DATAURL_CHARS) {
    throw new Error('Ảnh vẫn vượt giới hạn lưu trữ sau khi nén. Vui lòng chọn ảnh gọn hơn.');
  }

  const attPath = `users/${cleanUid}/attachments/${cleanAttId}`;
  const attRef = doc(db, attPath);
  const commaIdx = params.dataUrl.indexOf(',');
  const computedBytes =
    commaIdx >= 0 ? Math.floor(((params.dataUrl.length - commaIdx - 1) * 3) / 4) : params.sizeBytes;
  const safeSizeBytes = Math.min(MAX_ATTACHMENT_DATAURL_CHARS, Math.max(0, Math.round(computedBytes)));
  const safeFileName = (params.fileName || 'image.jpg').trim().slice(0, 180) || 'image.jpg';
  const safeMimeType = (params.mimeType || 'image/jpeg').trim().slice(0, 64) || 'image/jpeg';

  let alreadyExists = false;
  try {
    const existingSnap = await getDoc(attRef);
    alreadyExists = existingSnap.exists();
  } catch {
    alreadyExists = false;
  }

  // Because attachments are immutable (`allow update: if false`), mint a fresh ID if colliding
  const finalAttId = alreadyExists
    ? sanitizeDocId(`att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 'att')
    : cleanAttId;
  const finalPath = `users/${cleanUid}/attachments/${finalAttId}`;
  const finalRef = doc(db, finalPath);

  const payload = {
    id: finalAttId,
    ownerId: cleanUid,
    recordId: cleanRecordId,
    kind: params.kind,
    mimeType: safeMimeType,
    fileName: safeFileName,
    sizeBytes: safeSizeBytes,
    dataUrl: params.dataUrl,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(finalRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, finalPath);
  }

  attachmentDataUrlCache.set(cacheKey(cleanUid, finalAttId), params.dataUrl);

  return {
    id: finalAttId,
    kind: params.kind,
    dataUrl: `${FIRESTORE_ATT_PREFIX}${finalAttId}`,
    mimeType: safeMimeType,
    fileName: safeFileName,
    sizeBytes: safeSizeBytes,
    createdAt: new Date().toISOString(),
  };
}

export async function getAttachmentDataUrl(uid: string, dataUrlOrRef: string): Promise<string | null> {
  if (!dataUrlOrRef) return null;
  if (dataUrlOrRef.startsWith('data:image/')) return dataUrlOrRef;

  const attId = extractFirestoreAttachmentId(dataUrlOrRef);
  if (!attId) return null;

  const cleanUid = sanitizeDocId(uid, 'usr');
  const key = cacheKey(cleanUid, attId);
  const cached = attachmentDataUrlCache.get(key);
  if (cached) return cached;

  const attPath = `users/${cleanUid}/attachments/${attId}`;
  try {
    const snap = await getDoc(doc(db, attPath));
    if (!snap.exists()) return null;
    const data = snap.data() as { dataUrl?: unknown };
    if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
      attachmentDataUrlCache.set(key, data.dataUrl);
      return data.dataUrl;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, attPath);
  }
}

export async function resolveImagePayloadsForGemini(
  uid: string | undefined,
  images: Array<{ dataUrl: string; label?: string }> | undefined
): Promise<Array<{ dataUrl: string; label?: string }>> {
  if (!images || images.length === 0) return [];
  const resolved: Array<{ dataUrl: string; label?: string }> = [];

  for (const item of images.slice(0, 6)) {
    if (!item?.dataUrl) continue;
    if (item.dataUrl.startsWith('data:image/')) {
      resolved.push({ dataUrl: item.dataUrl, label: item.label });
      continue;
    }
    if (uid && item.dataUrl.startsWith(FIRESTORE_ATT_PREFIX)) {
      const actual = await getAttachmentDataUrl(uid, item.dataUrl);
      if (actual && actual.startsWith('data:image/')) {
        resolved.push({ dataUrl: actual, label: item.label });
      }
    }
  }
  return resolved;
}

async function extractInlineAttachmentsFromRecord(
  uid: string,
  record: ErrorRecord
): Promise<ErrorRecord> {
  const nextAttachments: Attachment[] = [];
  for (const att of record.attachments) {
    if (att.dataUrl.startsWith('data:image/')) {
      const uploaded = await uploadAttachmentToFirestore(uid, {
        id: att.id,
        recordId: record.id,
        kind: att.kind,
        mimeType: att.mimeType,
        fileName: att.fileName,
        sizeBytes: att.sizeBytes,
        dataUrl: att.dataUrl,
      });
      nextAttachments.push(uploaded);
    } else {
      nextAttachments.push(att);
    }
  }

  const nextExerciseAttempts = [];
  for (const exAtt of record.exerciseAttempts) {
    if (exAtt.attachmentDataUrl && exAtt.attachmentDataUrl.startsWith('data:image/')) {
      const uploaded = await uploadAttachmentToFirestore(uid, {
        id: `exatt-${exAtt.id}`,
        recordId: record.id,
        kind: 'review_attempt',
        mimeType: 'image/jpeg',
        fileName: `practice-${exAtt.id}.jpg`,
        sizeBytes: exAtt.attachmentDataUrl.length,
        dataUrl: exAtt.attachmentDataUrl,
      });
      nextExerciseAttempts.push({
        ...exAtt,
        attachmentDataUrl: uploaded.dataUrl,
      });
    } else {
      nextExerciseAttempts.push(exAtt);
    }
  }

  return {
    ...record,
    attachments: nextAttachments,
    exerciseAttempts: nextExerciseAttempts,
  };
}

function buildRecordMutableFields(record: ErrorRecord) {
  const sanitizedReviewCard = {
    dueAt: record.reviewCard.dueAt,
    stability: Math.min(3650, Math.max(0.1, Number(record.reviewCard.stability) || 1)),
    difficulty: Math.min(10, Math.max(1, Number(record.reviewCard.difficulty) || 5)),
    reps: Math.max(0, Math.round(record.reviewCard.reps || 0)),
    lapses: Math.max(0, Math.round(record.reviewCard.lapses || 0)),
    state: record.reviewCard.state,
    ...(record.reviewCard.lastReviewAt ? { lastReviewAt: record.reviewCard.lastReviewAt } : {}),
  };

  return stripUndefinedDeep({
    title: record.title.slice(0, 300),
    subject: record.subject.slice(0, 100),
    topic: (record.topic || 'Chưa phân loại').slice(0, 160),
    promptText: record.promptText.slice(0, 20000),
    ocrText: record.ocrText.slice(0, 20000),
    learnerAttemptText: record.learnerAttemptText.slice(0, 20000),
    teacherCorrectionText: record.teacherCorrectionText.slice(0, 20000),
    learnerReflection: record.learnerReflection.slice(0, 4000),
    tags: record.tags.slice(0, 30),
    status: record.status,
    errorCategory: record.errorCategory,
    rootCause: record.rootCause.slice(0, 2000),
    firstIncorrectStepSummary: record.firstIncorrectStepSummary.slice(0, 2000),
    reoccurrenceCount: Math.max(1, Math.min(1000, Math.round(record.reoccurrenceCount || 1))),
    hasReadExplanation: Boolean(record.hasReadExplanation),
    attachments: record.attachments.slice(0, 20),
    analysis: record.analysis ?? null,
    exerciseAttempts: record.exerciseAttempts.slice(0, 100),
    understandingResponses: record.understandingResponses.slice(0, 50),
    reviewCard: sanitizedReviewCard,
    reviewLogs: record.reviewLogs.slice(0, 200),
    confirmedHypotheses: record.confirmedHypotheses.slice(0, 30),
    archived: Boolean(record.archived),
    originalAttemptDate: /^\d{4}-\d{2}-\d{2}$/.test(record.originalAttemptDate)
      ? record.originalAttemptDate
      : new Date().toISOString().slice(0, 10),
  });
}

export async function upsertRecordInFirestore(
  uid: string,
  rawRecord: ErrorRecord
): Promise<ErrorRecord> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const sanitized = sanitizeErrorRecord(rawRecord);
  if (!sanitized) {
    throw new Error('Dữ liệu bản ghi lỗi sai không hợp lệ.');
  }
  const compact = await extractInlineAttachmentsFromRecord(cleanUid, sanitized);
  const recordPath = `users/${cleanUid}/errorRecords/${compact.id}`;
  const recordRef = doc(db, recordPath);

  let existingSnap;
  try {
    existingSnap = await getDoc(recordRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, recordPath);
  }

  const mutableFields = buildRecordMutableFields(compact);
  if (!existingSnap.exists()) {
    const createPayload = {
      id: compact.id,
      ownerId: cleanUid,
      ...mutableFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(recordRef, createPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, recordPath);
    }
  } else {
    const updatePayload = {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(recordRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, recordPath);
    }
  }

  return {
    ...compact,
    updatedAt: new Date().toISOString(),
  };
}

export async function deleteAttachmentFromFirestore(
  uid: string,
  recordId: string,
  attId: string
): Promise<ErrorRecord | null> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const cleanRecordId = sanitizeDocId(recordId, 'err');
  const cleanAttId = sanitizeDocId(attId, 'att');

  attachmentDataUrlCache.delete(cacheKey(cleanUid, cleanAttId));

  const attPath = `users/${cleanUid}/attachments/${cleanAttId}`;
  try {
    await deleteDoc(doc(db, attPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, attPath);
  }

  const recPath = `users/${cleanUid}/errorRecords/${cleanRecordId}`;
  let recSnap;
  try {
    recSnap = await getDoc(doc(db, recPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, recPath);
  }

  if (!recSnap.exists()) return null;
  const raw = recSnap.data() as Record<string, unknown>;
  const current = sanitizeErrorRecord({
    ...raw,
    id: recSnap.id,
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  });
  if (!current) return null;

  const nextRecord: ErrorRecord = {
    ...current,
    attachments: current.attachments.filter((a) => a.id !== cleanAttId),
    updatedAt: new Date().toISOString(),
  };
  return upsertRecordInFirestore(cleanUid, nextRecord);
}

export async function deleteRecordInFirestore(uid: string, recordId: string): Promise<void> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const cleanRecordId = sanitizeDocId(recordId, 'err');
  const attColPath = `users/${cleanUid}/attachments`;

  try {
    const q = query(
      collection(db, attColPath),
      where('ownerId', '==', cleanUid),
      where('recordId', '==', cleanRecordId),
      limit(50)
    );
    const attSnaps = await getDocs(q);
    for (const attDoc of attSnaps.docs) {
      attachmentDataUrlCache.delete(cacheKey(cleanUid, attDoc.id));
      await deleteDoc(attDoc.ref);
    }
  } catch {
    // Non-fatal cleanup if index/attachments query fails; proceed with deleting main record
  }

  const recPath = `users/${cleanUid}/errorRecords/${cleanRecordId}`;
  try {
    await deleteDoc(doc(db, recPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, recPath);
  }
}

export async function upsertMethodInFirestore(
  uid: string,
  rawMethod: MethodLibraryItem
): Promise<MethodLibraryItem> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const sanitized = sanitizeMethodItem(rawMethod);
  if (!sanitized) {
    throw new Error('Dữ liệu phương pháp giải không hợp lệ.');
  }

  const methodPath = `users/${cleanUid}/methods/${sanitized.id}`;
  const methodRef = doc(db, methodPath);

  let existingSnap;
  try {
    existingSnap = await getDoc(methodRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, methodPath);
  }

  const mutableFields = stripUndefinedDeep({
    title: sanitized.title.slice(0, 300),
    subject: sanitized.subject.slice(0, 100),
    topic: (sanitized.topic || 'Tổng quát').slice(0, 160),
    recognitionSignals: sanitized.recognitionSignals.slice(0, 30),
    coreIdea: sanitized.coreIdea.slice(0, 3000),
    conditions: sanitized.conditions.slice(0, 30),
    limitations: sanitized.limitations.slice(0, 30),
    commonTraps: sanitized.commonTraps.slice(0, 30),
    steps: sanitized.steps.slice(0, 40),
    linkedErrorIds: sanitized.linkedErrorIds.slice(0, 100),
  });

  if (!existingSnap.exists()) {
    try {
      await setDoc(methodRef, {
        id: sanitized.id,
        ownerId: cleanUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, methodPath);
    }
  } else {
    try {
      await updateDoc(methodRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, methodPath);
    }
  }

  return {
    ...sanitized,
    updatedAt: new Date().toISOString(),
  };
}

export async function deleteMethodInFirestore(uid: string, methodId: string): Promise<void> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const cleanMethodId = sanitizeDocId(methodId, 'meth');
  const methodPath = `users/${cleanUid}/methods/${cleanMethodId}`;
  try {
    await deleteDoc(doc(db, methodPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, methodPath);
  }
}

async function deleteAllUserSubcollections(uid: string): Promise<void> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const subcollections = ['errorRecords', 'methods', 'attachments'] as const;
  for (const sub of subcollections) {
    const colPath = `users/${cleanUid}/${sub}`;
    try {
      const snap = await getDocs(
        query(collection(db, colPath), where('ownerId', '==', cleanUid), limit(200))
      );
      for (const d of snap.docs) {
        if (sub === 'attachments') {
          attachmentDataUrlCache.delete(cacheKey(cleanUid, d.id));
        }
        await deleteDoc(d.ref);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colPath);
    }
  }
}

export async function importOrSeedNotebookInFirestore(
  uid: string,
  params: {
    records: ErrorRecord[];
    methods: MethodLibraryItem[];
    settings: UserSettings;
    currentSettings: UserSettings;
    mode: 'merge' | 'replace';
  }
): Promise<{
  records: ErrorRecord[];
  methods: MethodLibraryItem[];
  settings: UserSettings;
}> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  const existing = await loadNotebookForUser(cleanUid);

  if (params.mode === 'replace') {
    await deleteAllUserSubcollections(cleanUid);
    for (const rec of params.records) {
      await upsertRecordInFirestore(cleanUid, rec);
    }
    for (const m of params.methods) {
      await upsertMethodInFirestore(cleanUid, m);
    }
    const nextSettings = sanitizeUserSettings(params.settings, params.currentSettings.displayName);
    await saveUserProfileAndSettings(cleanUid, { settings: nextSettings });
  } else {
    const existingRecordIds = new Set(existing.records.map((r) => r.id));
    for (const rec of params.records) {
      const cleanId = sanitizeDocId(rec.id, 'err');
      if (!existingRecordIds.has(cleanId)) {
        await upsertRecordInFirestore(cleanUid, { ...rec, id: cleanId });
        existingRecordIds.add(cleanId);
      }
    }

    const existingMethodIds = new Set(existing.methods.map((m) => m.id));
    const existingMethodTitles = new Set(existing.methods.map((m) => m.title.trim().toLowerCase()));
    for (const m of params.methods) {
      const cleanId = sanitizeDocId(m.id, 'meth');
      if (!existingMethodIds.has(cleanId) && !existingMethodTitles.has(m.title.trim().toLowerCase())) {
        await upsertMethodInFirestore(cleanUid, { ...m, id: cleanId });
        existingMethodIds.add(cleanId);
        existingMethodTitles.add(m.title.trim().toLowerCase());
      }
    }

    const existingSubjNames = new Set(
      params.currentSettings.subjects.map((s) => s.name.toLowerCase())
    );
    const mergedSubjects = [...params.currentSettings.subjects];
    for (const s of params.settings.subjects) {
      if (!existingSubjNames.has(s.name.toLowerCase())) {
        mergedSubjects.push(s);
        existingSubjNames.add(s.name.toLowerCase());
      }
    }
    const mergedSettings = sanitizeUserSettings(
      { ...params.currentSettings, subjects: mergedSubjects },
      params.currentSettings.displayName
    );
    await saveUserProfileAndSettings(cleanUid, { settings: mergedSettings });
  }

  const finalData = await loadNotebookForUser(cleanUid);
  const userSnap = await getDoc(doc(db, `users/${cleanUid}`));
  const finalSettings = userSnap.exists()
    ? sanitizeUserSettings(
        (userSnap.data() as Record<string, unknown>).settings,
        params.currentSettings.displayName
      )
    : params.currentSettings;

  return {
    records: finalData.records,
    methods: finalData.methods,
    settings: finalSettings,
  };
}

export async function seedDemoNotebookInFirestore(
  uid: string,
  currentSettings: UserSettings,
  mode: 'merge' | 'replace'
) {
  return importOrSeedNotebookInFirestore(uid, {
    records: SEED_RECORDS,
    methods: SEED_METHODS,
    settings: currentSettings,
    currentSettings,
    mode,
  });
}

export async function clearAllNotebookInFirestore(
  uid: string,
  fallbackDisplayName: string
): Promise<{ records: ErrorRecord[]; methods: MethodLibraryItem[]; settings: UserSettings }> {
  const cleanUid = sanitizeDocId(uid, 'usr');
  await deleteAllUserSubcollections(cleanUid);
  const resetSettings = buildDefaultSettingsForUser(fallbackDisplayName);
  await saveUserProfileAndSettings(cleanUid, { settings: resetSettings });
  return { records: [], methods: [], settings: resetSettings };
}
