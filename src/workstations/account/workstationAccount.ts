import { store } from '@fsdev/pluginapi';
import { v4 as uuidv4 } from 'uuid';
import { WORKSTATION_ACCOUNT, WORKSTATION_MESSAGE_ID } from '../constants';
import type { IFuncResponseAssignWorkstationAccount } from '../messages';
import { sendWorkstationRequest } from '../requests';
import type { WorkstationDetail } from '../types';
import { sha256Hex } from './sha256';

/**
 * The account of a workstation (FEATURE-2026-006). The workstation is saved first; then the window creates its account in UserManager
 * (login = code of the workstation, the fixed default password, Report-Errors) and assigns it (funcAssignWorkstationAccount).
 * The EMT backend cannot create the account: FES does not let a module send to another module, and UserManager keeps its users and
 * permissions in memory, so writing users.json or permissions.json on ILP behind its back would not let the account log in and would
 * be overwritten by the next change in UserManager. The messages are the ones of VIS/user-manager.
 */

export type AccountResult = { ok: true; userId: string } | { ok: false };

export type ProvisionResult =
  | { ok: true; workstation: WorkstationDetail }
  /**
   * LoginTaken: another user has the code as login, nothing was created. AccountFailed: UserManager did not create the account.
   * AssignFailed: the account `userId` exists but is not assigned yet; pass it again as `existingUserId` to retry without a second account.
   */
  | { ok: false; reason: 'LoginTaken' | 'AccountFailed' | 'AssignFailed'; userId?: string; response?: IFuncResponseAssignWorkstationAccount };

/** funcAddUser requests waiting for the answer of UserManager, by the id of the new user. */
const waiting = new Map<string, (created: boolean) => void>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * The id of the user a UserManager answer is about, in either shape it can reach this handler:
 * - as sent: `{ ID: <UserManager>, funcUpdateUser: <user id> }`;
 * - as rewritten by VIS/user-manager: its message handler edits the shared message object in place (`msg.ID = msg.funcUpdateUser`,
 *   `delete msg.funcUpdateUser`), and the host hands the same object to every plugin, so a plugin called after it sees `{ ID: <user id> }`.
 *   Only an id we are waiting for counts then (a fresh uuid, it cannot be a module ID).
 */
function answeredUserId(msg: Record<string, unknown>): string | undefined {
  if (msg.ID === WORKSTATION_ACCOUNT.USER_MANAGER_MESSAGE_ID && typeof msg.funcUpdateUser === 'string') {
    return msg.funcUpdateUser;
  }
  if (typeof msg.ID === 'string' && msg.funcUpdateUser === undefined && waiting.has(msg.ID)) {
    return msg.ID;
  }
  return undefined;
}

/**
 * Called for every incoming message. UserManager answers a funcAddUser that worked with the user (`funcUpdateUser: <id>`) on the
 * websocket that sent it; a refused one (e.g. the login is taken) gets no answer at all. Returns true when a request was waiting.
 */
export function resolveUserManagerAnswer(msg: unknown): boolean {
  if (!isRecord(msg) || waiting.size === 0) {
    return false;
  }
  const userId = answeredUserId(msg);
  const resolve = userId === undefined ? undefined : waiting.get(userId);
  if (userId === undefined || resolve === undefined) {
    return false;
  }
  waiting.delete(userId);
  resolve(true);
  return true;
}

function send(message: Record<string, unknown>) {
  // addMessage lives in the host's objectStore module, as for the EMT requests.
  store.commit('objectStore/addMessage', [message]);
}

/** The salt and hash of a password the way VIS/user-manager stores them: `sha256(password + salt)`, a new salt per credential. */
export function hashPassword(password: string, salt: string = uuidv4()): { Password: string; Salt: string } {
  return { Password: sha256Hex(password + salt), Salt: salt };
}

/**
 * The funcAddUser of a login-only account (no name, one credential, no group). The login is sent twice, because the two versions of
 * UserManager read it from different places and refuse or ignore the other: at the top (develop, all three keys required) and in
 * Credentials (since the Credentials schema, which does not read the keys at the top).
 */
export function buildAddUserMessage(userId: string, login: string, password: string, salt?: string): Record<string, unknown> {
  const credential = { Alias: login, ...hashPassword(password, salt) };
  return {
    ID: WORKSTATION_ACCOUNT.USER_MANAGER_MESSAGE_ID,
    funcAddUser: userId,
    FirstName: '',
    LastName: '',
    Email: '',
    Groups: [],
    AccountType: WORKSTATION_ACCOUNT.ACCOUNT_TYPE,
    ...credential,
    Credentials: [credential],
  };
}

/** Grants Report-Errors in the EMT scope to the user; UserManager changes only the members named (the others keep their rights). */
export function buildGrantReporterMessage(userId: string): Record<string, unknown> {
  return {
    ID: WORKSTATION_ACCOUNT.USER_MANAGER_MESSAGE_ID,
    funcUpdateRights: WORKSTATION_ACCOUNT.EMT_MODULE_ID,
    ScopeID: WORKSTATION_ACCOUNT.EMT_SCOPE_ID,
    Rights: [{ MemberID: userId, Permissions: { [WORKSTATION_ACCOUNT.REPORTER_PERMISSION]: true } }],
  };
}

/**
 * Creates the login-only account in UserManager and grants it Report-Errors. `ok: false` when UserManager did not confirm the account
 * in time (login taken, invalid, or UserManager not running); nothing was granted then.
 */
export function createWorkstationAccount(login: string, password: string): Promise<AccountResult> {
  const userId = uuidv4();

  const created = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(userId);
      resolve(false);
    }, WORKSTATION_ACCOUNT.CREATE_TIMEOUT_MS);
    waiting.set(userId, (value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });

  send(buildAddUserMessage(userId, login, password));

  return created.then((ok) => {
    if (!ok) {
      console.warn('[Emt][Workstations] UserManager did not create the account', login);
      return { ok: false };
    }
    send(buildGrantReporterMessage(userId));
    console.info('[Emt][Workstations] account created and granted', WORKSTATION_ACCOUNT.REPORTER_PERMISSION, login, userId);
    return { ok: true, userId };
  });
}

export function isLoginTaken(login: string, takenLogins: readonly string[]): boolean {
  const key = login.trim().toLocaleLowerCase();
  return takenLogins.some((taken) => taken.trim().toLocaleLowerCase() === key);
}

/** The backend reads the new user from ILP: right after UserManager wrote it, it may still answer "user unknown" for a moment. */
function isOnlyUnknownUser(response: IFuncResponseAssignWorkstationAccount): boolean {
  const errors = response.ValidationErrors ?? [];
  return response.Reason === 'ValidationFailed' && errors.length > 0 && errors.every((error) => error.MessageKey === 'WORKSTATION_USER_UNKNOWN');
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Sets the account on the workstation; sent again (same token, a refused request changes nothing) while the backend does not know the user yet. */
async function assignAccount(workstationId: string, userId: string): Promise<IFuncResponseAssignWorkstationAccount> {
  const token = uuidv4();
  const send = () => sendWorkstationRequest<IFuncResponseAssignWorkstationAccount>({ ID: WORKSTATION_MESSAGE_ID, funcAssignWorkstationAccount: '', WorkstationId: workstationId, CurrentUserId: userId }, token);
  let response = await send();
  for (let attempt = 1; isOnlyUnknownUser(response) && attempt < WORKSTATION_ACCOUNT.ASSIGN_ATTEMPTS; attempt++) {
    await pause(WORKSTATION_ACCOUNT.ASSIGN_RETRY_MS);
    response = await send();
  }
  return response;
}

/**
 * Gives a saved workstation its account: login = its code, password = the fixed default, Report-Errors. `existingUserId`: the account
 * of an earlier attempt that could not be assigned (no second account is created then).
 */
export async function provisionWorkstationAccount(workstation: { Id: string; Code: string }, takenLogins: readonly string[], existingUserId?: string): Promise<ProvisionResult> {
  let userId = existingUserId;
  if (userId === undefined) {
    if (isLoginTaken(workstation.Code, takenLogins)) {
      return { ok: false, reason: 'LoginTaken' };
    }
    const created = await createWorkstationAccount(workstation.Code, WORKSTATION_ACCOUNT.DEFAULT_PASSWORD);
    if (!created.ok) {
      return { ok: false, reason: 'AccountFailed' };
    }
    userId = created.userId;
  }

  const response = await assignAccount(workstation.Id, userId);
  if (response.Successful === true && response.Workstation !== undefined) {
    return { ok: true, workstation: response.Workstation };
  }
  console.warn('[Emt][Workstations] account', userId, 'not assigned to', workstation.Code, response.Reason, response.ValidationErrors);
  return { ok: false, reason: 'AssignFailed', userId, response };
}
