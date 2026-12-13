/** What a session started or found is called, kept in the state: ids only, never a credential. */
export interface RemoteHandle {
  pid?: number;
  /** Anything else the client needs to find it again (a name, never a token). */
  ref?: string;
}

export interface RemoteStartOptions {
  cwd: string;
  name: string;
  /** Absent: the client's normal mode. */
  permissionMode?: string;
}

export type RemoteStartResult =
  | { ok: true; handle: RemoteHandle; connect?: string }
  | { ok: false; reason: string; /** The client is signed out: the person has to log in again. */ auth?: boolean };

/** The only thing the core knows about a chat client's remote session; every vendor detail lives in its adapter. */
export interface RemoteClient {
  id: string;
  label: string;
  /** What to do when the client is signed out. */
  loginHint: string;
  start(o: RemoteStartOptions): Promise<RemoteStartResult>;
  isAlive(handle: RemoteHandle): Promise<boolean>;
  /** Whether the session is still registered with the client's service; absent when the client cannot say. */
  connected?(handle: RemoteHandle): Promise<boolean>;
  /** A session this client already has running that zero did not start. */
  detect(o: RemoteStartOptions): Promise<RemoteHandle | undefined>;
  stop(handle: RemoteHandle): Promise<void>;
  /** How to reach the session: its name or link. */
  describeConnect(o: RemoteStartOptions, handle: RemoteHandle): string;
}
