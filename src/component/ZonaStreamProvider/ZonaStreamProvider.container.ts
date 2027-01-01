import {
  registerZonaStreamHandler,
  ZonaRuntimeStream,
  ZonaStreamRequest,
} from '../../source/playback/ZonaStreamBridge';

export type ZonaProviderRequest = Omit<ZonaStreamRequest, 'requestId'>;

interface PendingRequest {
  waitingTimeout?: ReturnType<typeof setTimeout>;
  request: ZonaProviderRequest;
  resolve: (streams: ZonaRuntimeStream[]) => void;
  reject: (error: Error) => void;
}

let reloadProvider: (() => void) | undefined;
let needsReload = false;
let recoveryTimer: ReturnType<typeof setTimeout> | undefined;

const clearRecovery = () => {
  clearTimeout(recoveryTimer);
  recoveryTimer = undefined;
};

const recoverProvider = () => {
  clearRecovery();
  needsReload = false;
  reloadProvider?.();
};

let nextRequestId = 1;
let webViewReady = false;
let sendRequest: ((request: ZonaStreamRequest) => void) | null = null;
let activeRequest: PendingRequest | null = null;
let activeRequestId: string | null = null;
let activeRequestTimeout: ReturnType<typeof setTimeout> | null = null;

const ZONA_STREAM_REQUEST_TIMEOUT_MS = 30_000;

const requestQueue: PendingRequest[] = [];

const createRequestId = (): string => {
  const id = String(nextRequestId);
  nextRequestId += 1;
  return id;
};

const clearActiveRequestTimeout = (): void => {
  if (activeRequestTimeout !== null) {
    clearTimeout(activeRequestTimeout);
    activeRequestTimeout = null;
  }
};

const failActiveRequest = (error: Error): void => {
  if (!activeRequest) {
    return;
  }

  clearActiveRequestTimeout();

  const pending = activeRequest;
  activeRequest = null;
  activeRequestId = null;

  pending.reject(error);
  processNext();
};

const processNext = (): void => {
  if (activeRequest || !requestQueue.length) return;

  if (!webViewReady || !sendRequest) {
    // Only the head of the queue is waiting for provider readiness.
    const pending = requestQueue[0];
    if (pending.waitingTimeout !== undefined) return;
    pending.waitingTimeout = setTimeout(() => {
      if (requestQueue[0] !== pending) return;
      requestQueue.shift();
      needsReload = !webViewReady;
      clearRecovery();
      pending.reject(new Error('Zona stream provider did not become available within 30 seconds. Try again.'));
      processNext();
    }, ZONA_STREAM_REQUEST_TIMEOUT_MS);
    if (!webViewReady && reloadProvider) {
      if (needsReload) recoverProvider();
      else recoveryTimer = setTimeout(recoverProvider, 8_000);
    }
    return;
  }

  activeRequest = requestQueue.shift()!;
  if (activeRequest.waitingTimeout) clearTimeout(activeRequest.waitingTimeout);

  const request: ZonaStreamRequest = {
    requestId: createRequestId(),
    ...activeRequest.request,
  };

  activeRequestId = request.requestId;

  try {
    activeRequestTimeout = setTimeout(() => {
      const requestId = request.requestId;

      if (activeRequestId !== requestId) return;
      setZonaStreamWebViewReady(false);
      if (!requestQueue.length) recoverProvider();

      failActiveRequest(
        new Error(
          `Zona stream request timed out after ${ZONA_STREAM_REQUEST_TIMEOUT_MS} ms (requestId=${requestId})`,
        ),
      );
    }, ZONA_STREAM_REQUEST_TIMEOUT_MS);
    sendRequest(request);
  } catch (error) {
    if (activeRequestId !== request.requestId) return;
    setZonaStreamWebViewReady(false);
    failActiveRequest(
      error instanceof Error
        ? error
        : new Error(String(error)),
    );
  }
};

export const setZonaStreamWebViewReady = (ready: boolean): void => {
  webViewReady = ready;

  needsReload = !ready;
  if (ready) {
    clearRecovery();
    processNext();
  }
};

export const setZonaStreamWebViewSender = (
  sender: ((request: ZonaStreamRequest) => void) | null,
): void => {
  sendRequest = sender;

  if (sender) {
    processNext();
  }
};

export const resolveZonaStreamRequest = (
  requestId: string,
  streams: ZonaRuntimeStream[],
): void => {
  if (!activeRequest || activeRequestId !== requestId) {
    return;
  }

  const pending = activeRequest;

  clearActiveRequestTimeout();

  activeRequest = null;
  activeRequestId = null;

  pending.resolve(streams);
  processNext();
};

export const rejectZonaStreamRequest = (
  requestId: string,
  error: string,
  disconnected = false,
): void => {
  if (!activeRequest || activeRequestId !== requestId) {
    return;
  }

  const pending = activeRequest;

  clearActiveRequestTimeout();

  activeRequest = null;
  activeRequestId = null;

  if (disconnected) setZonaStreamWebViewReady(false);
  pending.reject(new Error(error || 'Zona stream request failed'));
  processNext();
};

export const rejectActiveZonaStreamRequest = (
  error: string,
): void => {
  if (!activeRequest && !webViewReady && requestQueue.length) {
    const waiting = requestQueue.shift()!;
    clearTimeout(waiting.waitingTimeout);
    clearRecovery();
    waiting.reject(new Error(error || 'Zona stream provider unavailable'));
    processNext();
    return;
  }
  failActiveRequest(
    new Error(error || 'Zona stream request failed'),
  );
};

export const requestZonaStreamsFromProvider = (
  request: ZonaProviderRequest,
): Promise<ZonaRuntimeStream[]> =>
  new Promise((resolve, reject) => {
    const pending: PendingRequest = { request, resolve, reject };
    requestQueue.push(pending);
    processNext();
  });

export const registerZonaProviderBridge = (reload?: () => void): (() => void) => {
  reloadProvider = reload;
  const unregister = registerZonaStreamHandler(
    requestZonaStreamsFromProvider,
  );

  return () => {
    unregister();
    clearRecovery();
    reloadProvider = undefined;
    needsReload = false;

    for (const pending of requestQueue.splice(0)) {
      if (pending.waitingTimeout) clearTimeout(pending.waitingTimeout);
      pending.reject(new Error('Zona stream provider was unmounted'));
    }

    if (activeRequest) {
      failActiveRequest(
        new Error('Zona stream provider was unmounted'),
      );
    }

    sendRequest = null;
    webViewReady = false;
  };
};
