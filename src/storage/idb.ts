/** Minimal IndexedDB plumbing shared by Vizio's persistent stores.
 * Every operation opens, uses, and closes its own connection, so nothing has
 * to outlive a call and a blocked upgrade can never wedge the app. */

export function openDatabase(
  factory: IDBFactory | undefined,
  name: string,
  version: number,
  create: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  if (!factory)
    return Promise.reject(
      Error("This browser has no IndexedDB storage available."),
    );
  const { promise, resolve, reject } = Promise.withResolvers<IDBDatabase>();
  let settled = false;
  const request = factory.open(name, version);
  request.onupgradeneeded = () => create(request.result);
  request.onerror = () =>
    reject(request.error ?? Error("Could not open local storage."));
  request.onblocked = () => {
    settled = true;
    reject(
      Error(
        "Local storage is blocked by another tab. Close older Vizio tabs and try again.",
      ),
    );
  };
  request.onsuccess = () => {
    if (settled) {
      request.result.close();
      return;
    }
    request.result.onversionchange = () => request.result.close();
    resolve(request.result);
  };
  return promise;
}

/** Run one transaction. `body` issues requests from the given stores, calls
 * `settle` with the final value (resolved once the transaction commits), or
 * `fail` to roll the whole transaction back with the given error. Requests
 * must be issued synchronously from `body` or from another request's success
 * callback, or the transaction auto-commits early. */
export function runTransaction<T>(
  db: IDBDatabase,
  storeNames: string[],
  mode: IDBTransactionMode,
  body: (
    stores: Record<string, IDBObjectStore>,
    settle: (value: T) => void,
    fail: (error: unknown) => void,
  ) => void,
): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const tx = db.transaction(storeNames, mode);
  let result: T;
  let settled = false;
  let failure: unknown;
  tx.oncomplete = () => {
    if (settled) resolve(result);
  };
  tx.onabort = () =>
    reject(
      failure ??
        tx.error ??
        Error("The local storage transaction was cancelled."),
    );
  tx.onerror = () => {};
  const stores: Record<string, IDBObjectStore> = {};
  for (const name of storeNames) stores[name] = tx.objectStore(name);
  try {
    body(
      stores,
      (value) => {
        result = value;
        settled = true;
      },
      (error) => {
        failure = error;
        tx.abort();
      },
    );
  } catch (error) {
    failure = error;
    tx.abort();
  }
  return promise;
}
