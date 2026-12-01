import type { IFuncWorkstationChanged } from './messages';
import type { HallCatalog, PlacementDraft, WorkstationPosition, WorkstationSummary } from './types';

/**
 * Vuex module `plugins.emt.workstationStore` (07 §1, §8), separate from `plugins.emt.objectStore`.
 * Holds the snapshot of the current user (only sent with Read-Workstations), kept up to date by the
 * `funcWorkstationChanged` push, and the last hall catalog of Visualization. Since v0.7 the marker provider
 * builds its markers from this store (realtime, ADR-016). Also the form draft of "Change position" (ADR-015).
 */

/** idle: not requested (no permission yet); forbidden/unavailable: last snapshot request failed. */
export type SnapshotState = 'idle' | 'loading' | 'loaded' | 'forbidden' | 'unavailable';

export interface WorkstationStoreState {
  workstations: Record<string, WorkstationSummary>;
  snapshotState: SnapshotState;
  /** null: no catalog received in this session. */
  catalog: HallCatalog | null;
  lastChanged: IFuncWorkstationChanged | null;
  /** "Change position" draft; memory only, dropped when leaving the mode/page, lost on reload/logout (A-36). null: none. */
  placementDraft: PlacementDraft | null;
}

const state = (): WorkstationStoreState => ({
  workstations: {},
  snapshotState: 'idle',
  catalog: null,
  lastChanged: null,
  placementDraft: null,
});

const getters = {
  getWorkstations: (state: WorkstationStoreState) => Object.values(state.workstations),
  getSnapshotState: (state: WorkstationStoreState) => state.snapshotState,
  getCatalog: (state: WorkstationStoreState) => state.catalog,
  getLastChanged: (state: WorkstationStoreState) => state.lastChanged,
  getPlacementDraft: (state: WorkstationStoreState) => state.placementDraft,
};

const mutations = {
  snapshotLoading: (state: WorkstationStoreState) => {
    state.snapshotState = 'loading';
  },
  snapshotLoaded: (state: WorkstationStoreState, workstations: WorkstationSummary[]) => {
    state.workstations = Object.fromEntries(workstations.map((ws) => [ws.Id, ws]));
    state.snapshotState = 'loaded';
  },
  /** Forbidden or Unavailable: no workstation data is kept (FR-17, NFR-06). */
  snapshotFailed: (state: WorkstationStoreState, reason: 'forbidden' | 'unavailable') => {
    state.workstations = {};
    state.snapshotState = reason;
  },
  /** Permission lost: drop everything this user may no longer see, the draft included. */
  clear: (state: WorkstationStoreState) => {
    state.workstations = {};
    state.snapshotState = 'idle';
    state.lastChanged = null;
    state.placementDraft = null;
  },
  workstationChanged: (state: WorkstationStoreState, payload: IFuncWorkstationChanged) => {
    const id = payload.funcWorkstationChanged;
    if (payload.ChangeType === 'Deleted' || payload.Workstation === null || payload.Workstation === undefined) {
      delete state.workstations[id];
    } else {
      state.workstations[id] = payload.Workstation;
    }
    state.lastChanged = payload;
  },
  /** A saved record from a create/update response; the push follows, this only avoids waiting for it. */
  upsertWorkstation: (state: WorkstationStoreState, payload: WorkstationSummary) => {
    const current = state.workstations[payload.Id];
    if (current !== undefined && current.Version > payload.Version) {
      return;
    }
    state.workstations[payload.Id] = payload;
  },
  setCatalog: (state: WorkstationStoreState, catalog: HallCatalog) => {
    state.catalog = catalog;
  },
  /** "Change position": one draft at a time; a new one replaces an old one. */
  setPlacementDraft: (state: WorkstationStoreState, draft: PlacementDraft) => {
    state.placementDraft = draft;
  },
  /** CONFIRMED of the draft's session: the picked point goes into the form (not saved yet, A-46). */
  setPlacementDraftPosition: (state: WorkstationStoreState, payload: { draftId: string; position: WorkstationPosition }) => {
    if (state.placementDraft === null || state.placementDraft.draftId !== payload.draftId) {
      return;
    }
    state.placementDraft.form.Position = payload.position;
    state.placementDraft.dirty = true;
  },
  /** Without id: always; with id: only that draft (the form restored it). */
  clearPlacementDraft: (state: WorkstationStoreState, draftId?: string) => {
    if (draftId === undefined || state.placementDraft?.draftId === draftId) {
      state.placementDraft = null;
    }
  },
};

export const workstationStore = {
  namespaced: true,
  state,
  getters,
  actions: {},
  mutations,
};
