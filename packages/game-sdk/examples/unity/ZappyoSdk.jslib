// The Zappyo Game SDK bridge for Unity WebGL builds.
//
// Put this file in Assets/Plugins/WebGL/ and ZappyoSdk.cs anywhere under Assets/. The build's index.html
// must load zappyo-sdk.js before the Unity loader (see README.md in this folder). Each function below is
// called from C# through [DllImport("__Internal")]; answers go back to the game object named in
// ZappyoInitialize with SendMessage, as strings. The file is plain ES5 (no arrow functions, no trailing
// commas in calls), which every Unity version with WebGL accepts.
//
// Answers sent to the game object:
//   OnZappyoInitialized(features)   the features this game may use, comma-separated ("" outside Zappyo)
//   OnZappyoAdResult(json)          {"status":"shown"|"skipped"|"unavailable","rewarded":true|false}
//   OnZappyoProgressSaved(ok)       "true" or "false"
//   OnZappyoProgressLoaded(json)    the saved JSON text, or "" when there is none
//   OnZappyoPause(reason)           "ad", "visibility" or "user"
//   OnZappyoResume(reason)
//   OnZappyoMute(muted)             "true" or "false"

var ZappyoBridge = {
  $ZappyoBridgeState: {
    objectName: '',

    // The SDK from zappyo-sdk.js. Without it every call does nothing, as the SDK does outside Zappyo.
    sdk: function () {
      return typeof window !== 'undefined' && window.ZappyoGameSDK ? window.ZappyoGameSDK : null;
    },

    send: function (method, value) {
      if (ZappyoBridgeState.objectName !== '') {
        SendMessage(ZappyoBridgeState.objectName, method, value);
      }
    },
  },

  ZappyoInitialize: function (objectNamePointer) {
    ZappyoBridgeState.objectName = UTF8ToString(objectNamePointer);
    var sdk = ZappyoBridgeState.sdk();
    if (sdk === null) {
      ZappyoBridgeState.send('OnZappyoInitialized', '');
      return;
    }
    sdk.on('pause', function (event) {
      ZappyoBridgeState.send('OnZappyoPause', event.reason);
    });
    sdk.on('resume', function (event) {
      ZappyoBridgeState.send('OnZappyoResume', event.reason);
    });
    sdk.on('mute', function (event) {
      ZappyoBridgeState.send('OnZappyoMute', event.muted ? 'true' : 'false');
    });
    sdk.initialize().then(function (features) {
      ZappyoBridgeState.send('OnZappyoInitialized', features.join(','));
    });
  },

  ZappyoLoadingProgress: function (percent) {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      sdk.loadingProgress(percent);
    }
  },

  ZappyoGameReady: function () {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      sdk.gameReady();
    }
  },

  ZappyoGameStarted: function () {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      sdk.gameStarted();
    }
  },

  ZappyoGamePaused: function () {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      sdk.gamePaused();
    }
  },

  ZappyoGameResumed: function () {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      sdk.gameResumed();
    }
  },

  // hasScore is 1 when score is to be sent, 0 for a round without one.
  ZappyoGameOver: function (hasScore, score) {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      if (hasScore) {
        sdk.gameOver(score);
      } else {
        sdk.gameOver();
      }
    }
  },

  ZappyoFatalError: function (messagePointer) {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk !== null) {
      sdk.fatalError(UTF8ToString(messagePointer));
    }
  },

  ZappyoRequestAd: function (adTypePointer) {
    var sdk = ZappyoBridgeState.sdk();
    var unavailable = '{"status":"unavailable","rewarded":false}';
    if (sdk === null) {
      ZappyoBridgeState.send('OnZappyoAdResult', unavailable);
      return;
    }
    sdk.requestAd(UTF8ToString(adTypePointer)).then(function (result) {
      ZappyoBridgeState.send('OnZappyoAdResult', JSON.stringify(result));
    });
  },

  // json is the progress as JSON text, at most 16 KiB.
  ZappyoSaveProgress: function (jsonPointer) {
    var sdk = ZappyoBridgeState.sdk();
    var data;
    try {
      data = JSON.parse(UTF8ToString(jsonPointer));
    } catch (error) {
      ZappyoBridgeState.send('OnZappyoProgressSaved', 'false');
      return;
    }
    if (sdk === null) {
      ZappyoBridgeState.send('OnZappyoProgressSaved', 'false');
      return;
    }
    var sendSaved = function (ok) {
      ZappyoBridgeState.send('OnZappyoProgressSaved', ok ? 'true' : 'false');
    };
    var sendFailed = function () {
      sendSaved(false);
    };
    sdk.saveProgress(data).then(sendSaved, sendFailed);
  },

  ZappyoLoadProgress: function () {
    var sdk = ZappyoBridgeState.sdk();
    if (sdk === null) {
      ZappyoBridgeState.send('OnZappyoProgressLoaded', '');
      return;
    }
    sdk.loadProgress().then(function (data) {
      ZappyoBridgeState.send('OnZappyoProgressLoaded', data === null ? '' : JSON.stringify(data));
    });
  },
};

autoAddDeps(ZappyoBridge, '$ZappyoBridgeState');
mergeInto(LibraryManager.library, ZappyoBridge);
