import { StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  rejectActiveZonaStreamRequest,
  rejectZonaStreamRequest,
  registerZonaProviderBridge,
  resolveZonaStreamRequest,
  setZonaStreamWebViewReady,
  setZonaStreamWebViewSender,
} from './ZonaStreamProvider.container';
import {
  ZonaRuntimeStream,
  ZonaStreamProviderProps,
  ZonaStreamRequest,
} from './ZonaStreamProvider.type';

const PLAYER_URL =
  'https://kinoserial.online/?projectId=1&projectName=zona';

const injectedJavaScript = `
(function() {
  var provider = null;
  var ready = false;

  function send(data) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(data));
    } catch (e) {}
  }

  function safeString(value) {
    try {
      return String(value);
    } catch (e) {
      return '[String ERROR]';
    }
  }

  function normalizeStream(stream) {
    var source = stream && stream.source
      ? stream.source
      : {};

    return {
      source: {
        url: source.url || '',
        headers: source.headers || {}
      },
      translation: stream && stream.translation || '',
      language: stream && stream.language || '',
      resolution: stream && stream.resolution || '',
      quality: stream && stream.quality || '',
      isTrailer: !!(stream && stream.isTrailer),
      subtitles:
        stream && Array.isArray(stream.subtitles)
          ? stream.subtitles
          : [],
      parameters:
        stream && stream.parameters
          ? stream.parameters
          : {}
    };
  }

  async function waitForProvider() {
    var key = 'ru.zona.stream.site';
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        if (!window[key]) {
          var hint = document.getElementById('zona-loader-preload');
          var url = new URL((hint && hint.getAttribute('href')) || '/loader.js', location.href);
          if (url.origin !== location.origin) throw new Error('Unexpected Zona loader origin');
          await new Promise(function(resolve, reject) {
            var script = document.createElement('script');
            script.src = url.href;
            script.onload = resolve;
            script.onerror = function() { script.remove(); reject(new Error('Zona loader unavailable')); };
            document.head.appendChild(script);
          });
        }
        provider = await window[key].createStreamsProvider({
          getStreamDurationInMicroseconds: function() { return '1000000000'; }
        });
        if (!provider || typeof provider.getStreams !== 'function') throw new Error('Invalid Zona provider');
        ready = true;
        send({type: 'ready'});
        return;
      } catch (error) {
        if (attempt) send({type: 'provider-error', error: safeString(error)});
        else await new Promise(function(resolve) { setTimeout(resolve, 900); });
      }
    }
  }

  function handleRequest(message) {
    if (!ready || !provider) {
      send({
        type: 'error',
        requestId: message.requestId,
        error: 'Zona runtime provider is not ready'
      });
      return;
    }

    var runtimeGetStreams = provider.getStreams;

    
    send({
      type: 'debug',
      message:
        'getStreams type=' +
        safeString(typeof runtimeGetStreams)
    });
if (typeof runtimeGetStreams !== 'function') {
      send({
        type: 'error',
        requestId: message.requestId,
        error: 'Zona getStreams is not available'
      });
      return;
    }

    var streams = [];

    var callbacks = {
      onStreamsReceived: function(chunk) {
                send({
          type: 'debug',
          message: 'onStreamsReceived called'
        });
try {
          var parsed =
            typeof chunk === 'string'
              ? JSON.parse(chunk)
              : chunk;

          var chunkStreams =
            parsed &&
            Array.isArray(parsed.videoStreams)
              ? parsed.videoStreams
              : [];

          for (var i = 0; i < chunkStreams.length; i++) {
            streams.push(
              normalizeStream(chunkStreams[i])
            );
          }
        } catch (e) {
          send({
            type: 'error',
            requestId: message.requestId,
            error:
              'Zona stream parse error: ' +
              safeString(e)
          });
        }
      },

      onCompletion: function() {
                send({
          type: 'debug',
          message: 'onCompletion called'
        });
send({
          type: 'result',
          requestId: message.requestId,
          streams: streams
        });
      }
    };    try {
      send({
        type: 'debug',
        message:
          'before getStreams kp=' +
          safeString(message.kinopoiskId) +
          ', episode=' +
          safeString(message.episodeKey)
      });

      runtimeGetStreams.call(
        provider,
        Number(message.kinopoiskId),
        false,
        message.episodeKey || null,
        callbacks
      );
    
      send({
        type: 'debug',
        message: 'after getStreams call'
      });} catch (e) {
      send({
        type: 'error',
        requestId: message.requestId,
        error:
          'Zona getStreams call failed: ' +
          safeString(e)
      });
    }
  }

  window.__zonaStreamProviderRequest = function(rawMessage) {
    try {
      var message =
        typeof rawMessage === 'string'
          ? JSON.parse(rawMessage)
          : rawMessage;

      if (message && message.type === 'request') {
        handleRequest(message);
      }
    } catch (e) {
      send({
        type: 'error',
        requestId: '',
        error: 'Zona request bridge error: ' + safeString(e)
      });
    }
  };

  document.addEventListener(
    'message',
    function(event) {
      try {
        var message = JSON.parse(event.data);

        if (message && message.type === 'request') {
          handleRequest(message);
        }
      } catch (e) {}
    }
  );

  window.addEventListener(
    'message',
    function(event) {
      try {
        var message = JSON.parse(event.data);

        if (message && message.type === 'request') {
          handleRequest(message);
        }
      } catch (e) {}
    }
  );

  waitForProvider();
})();
true;
`;

const ZonaStreamProvider = ({
  onReadyChange,
}: ZonaStreamProviderProps) => {
  const webViewRef = useRef<WebView>(null);
  const [generation, setGeneration] = useState(0);

  const sendRequest = useCallback(
    (request: ZonaStreamRequest) => {
      const payload = JSON.stringify({
        type: 'request',
        requestId: request.requestId,
        kinopoiskId: request.kinopoiskId,
        episodeKey: request.episodeKey,
      });

      const script =
        'window.__zonaStreamProviderRequest(' +
        JSON.stringify(payload) +
        '); true;';

      const webView = webViewRef.current;

      if (!webView) {
        throw new Error('Zona WebView is not available');
      }

      Promise.resolve(webView.injectJavaScript(script)).catch((error) => {
        rejectZonaStreamRequest(request.requestId, String(error), true);
      });
    },
    [],
  );

  useEffect(() => {
    const unregister = registerZonaProviderBridge(() => setGeneration((value) => value + 1));

    setZonaStreamWebViewSender(sendRequest);

    return () => {
      setZonaStreamWebViewSender(null);
      unregister();
    };
  }, [sendRequest]);
  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const message = JSON.parse(event.nativeEvent.data);

        if (message?.type === 'provider-error') {
          setZonaStreamWebViewReady(false);
          onReadyChange?.(false);
          rejectActiveZonaStreamRequest('Zona: ' + String(message.error || 'Provider unavailable'));
          return;
        }
        if (message?.type === 'ready') {
          setZonaStreamWebViewReady(true);
          onReadyChange?.(true);
          return;
        }

        if (message?.type === 'result') {
          resolveZonaStreamRequest(
            String(message.requestId),
            Array.isArray(message.streams)
              ? message.streams as ZonaRuntimeStream[]
              : [],
          );
          return;
        }

        if (message?.type === 'error') {
          rejectZonaStreamRequest(
            String(message.requestId),
            String(message.error ?? 'Zona stream request failed'),
          );
        }
      } catch {
        // Ignore unrelated WebView messages.
      }
    },
    [onReadyChange],
  );

  const source = useMemo(
    () => ({ uri: PLAYER_URL }),
    [],
  );

  return (
    <View pointerEvents="none" style={styles.container}>
      <WebView
        key={generation}
        ref={webViewRef}
        onRenderProcessGone={() => {
          setZonaStreamWebViewReady(false);
          onReadyChange?.(false);
          rejectActiveZonaStreamRequest('Zona WebView stopped');
        }}
        source={source}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        incognito={false}
        originWhitelist={['*']}
        setSupportMultipleWindows={false}
        injectedJavaScript={injectedJavaScript}
        onMessage={handleMessage}
        onError={(event) => {
          setZonaStreamWebViewReady(false);
          onReadyChange?.(false);

          rejectActiveZonaStreamRequest(
            `Zona WebView error: ${event.nativeEvent.description || 'unknown error'}`,
          );
        }}
        onHttpError={(event) => {
          if (event.nativeEvent.url && event.nativeEvent.url !== PLAYER_URL) return;
          setZonaStreamWebViewReady(false);
          onReadyChange?.(false);

          rejectActiveZonaStreamRequest(
            `Zona WebView HTTP error: ${event.nativeEvent.statusCode} ${event.nativeEvent.description || ''}`.trim(),
          );
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0.01,
    left: -10,
    top: -10,
  },
});

export default ZonaStreamProvider;
export { ZonaStreamProvider };
