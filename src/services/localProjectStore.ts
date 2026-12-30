// src/services/localProjectStore.ts
import { sanitizeAndValidateCanvasDocument, sanitizeAndValidateCardState, sanitizeUrl } from './schemaValidator';

export interface SavedProject {
  id: string;
  title: string;
  type: 'card' | 'canvas';
  aspectRatio: string;
  previewDataUrl?: string;
  updatedAt: number;
  data: any;
}

const DB_NAME = 'AestheticCardStudioProjectsDB';
const STORE_NAME = 'projects';
const DB_VERSION = 1;

function openProjectsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveProjectLocally(project: SavedProject): Promise<void> {
  if (!project || typeof project !== 'object') {
    throw new Error('Invalid project structure');
  }

  const sanitizedData =
    project.type === 'canvas'
      ? sanitizeAndValidateCanvasDocument(project.data)
      : sanitizeAndValidateCardState(project.data);
  if (!sanitizedData) {
    throw new Error('Project data is invalid and could not be saved.');
  }

  const safePreviewRaw = sanitizeUrl(project.previewDataUrl, '');
  const rawPreview = safePreviewRaw.startsWith('data:image/') ? safePreviewRaw : undefined;

  // Sanitize project payload before writing to persistent storage
  const sanitizedProject: SavedProject = {
    id: typeof project.id === 'string' ? project.id.slice(0, 100) : `project_${Date.now()}`,
    title: typeof project.title === 'string' ? project.title.slice(0, 200).replace(/<\/?[a-zA-Z][^>]*>/g, '').trim() || 'Untitled Project' : 'Untitled Project',
    type: project.type === 'canvas' ? 'canvas' : 'card',
    aspectRatio: typeof project.aspectRatio === 'string' ? project.aspectRatio.slice(0, 20) : '1:1',
    previewDataUrl: rawPreview,
    updatedAt: typeof project.updatedAt === 'number' && Number.isFinite(project.updatedAt) ? project.updatedAt : Date.now(),
    data: sanitizedData,
  };

  const db = await openProjectsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(sanitizedProject);
    req.onsuccess = () => {
      db.close();
      resolve();
    };
    req.onerror = () => {
      const err = req.error;
      db.close();
      const isQuota = err?.name === 'QuotaExceededError';
      if (isQuota) {
        reject(new Error('IndexedDB storage quota reached. Please delete old projects to free space.'));
      } else {
        reject(err || new Error('Failed to save project locally.'));
      }
    };
  });
}

export async function loadAllProjectsLocally(): Promise<SavedProject[]> {
  try {
    const db = await openProjectsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rawResults: SavedProject[] = req.result || [];
        db.close();
        const validated: SavedProject[] = [];

        for (const p of rawResults) {
          if (!p || typeof p !== 'object' || !p.id || !p.data) continue;
          const projType = p.type === 'canvas' ? 'canvas' : 'card';
          const validatedData =
            projType === 'canvas'
              ? sanitizeAndValidateCanvasDocument(p.data)
              : sanitizeAndValidateCardState(p.data);
          if (!validatedData) continue;
          const safePreviewRaw = sanitizeUrl(p.previewDataUrl, '');
          const safePreview = safePreviewRaw.startsWith('data:image/') ? safePreviewRaw : undefined;
          validated.push({
            id: String(p.id).slice(0, 100),
            title: String(p.title || 'Untitled Project').slice(0, 200),
            type: projType,
            aspectRatio: String(p.aspectRatio || '1:1'),
            previewDataUrl: safePreview,
            updatedAt: typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : 0,
            data: validatedData,
          });
        }

        const sorted = validated.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(sorted);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function deleteProjectLocally(id: string): Promise<void> {
  if (typeof id !== 'string' || !id.trim()) return;
  const db = await openProjectsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => {
      db.close();
      resolve();
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}
