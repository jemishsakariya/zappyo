// The Zappyo Game SDK for Unity WebGL: a C# side for ZappyoSdk.jslib.
//
// Add this component to one game object in the first scene, keep its name, and call its methods from
// your game. Outside a WebGL build (in the Editor, for example) every call does nothing, and the answers
// are the same as outside Zappyo: no features, no ad, nothing saved.
using System;
using System.Runtime.InteropServices;
using UnityEngine;

public class ZappyoSdk : MonoBehaviour
{
    public static ZappyoSdk Instance { get; private set; }

    /// <summary>The features this game may use: LIFECYCLE, ADS_INTERSTITIAL, ADS_REWARDED, PROGRESS.</summary>
    public string[] Features { get; private set; } = new string[0];

    public event Action<string[]> Initialized;
    public event Action<string> Paused;
    public event Action<string> Resumed;
    public event Action<bool> MuteChanged;

    private Action<string, bool> adFinished;
    private Action<bool> progressSaved;
    private Action<string> progressLoaded;

#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] private static extern void ZappyoInitialize(string objectName);
    [DllImport("__Internal")] private static extern void ZappyoLoadingProgress(float percent);
    [DllImport("__Internal")] private static extern void ZappyoGameReady();
    [DllImport("__Internal")] private static extern void ZappyoGameStarted();
    [DllImport("__Internal")] private static extern void ZappyoGamePaused();
    [DllImport("__Internal")] private static extern void ZappyoGameResumed();
    [DllImport("__Internal")] private static extern void ZappyoGameOver(int hasScore, double score);
    [DllImport("__Internal")] private static extern void ZappyoFatalError(string message);
    [DllImport("__Internal")] private static extern void ZappyoRequestAd(string adType);
    [DllImport("__Internal")] private static extern void ZappyoSaveProgress(string json);
    [DllImport("__Internal")] private static extern void ZappyoLoadProgress();
#endif

    private void Awake()
    {
        Instance = this;
        DontDestroyOnLoad(gameObject);
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoInitialize(gameObject.name);
#else
        OnZappyoInitialized("");
#endif
    }

    /// <summary>Loading progress, 0 to 100, for the player's progress bar.</summary>
    public void LoadingProgress(float percent)
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoLoadingProgress(percent);
#endif
    }

    /// <summary>The game has loaded and can be shown. Call it once the first scene is ready.</summary>
    public void GameReady()
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoGameReady();
#endif
    }

    public void GameStarted()
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoGameStarted();
#endif
    }

    public void GamePaused()
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoGamePaused();
#endif
    }

    public void GameResumed()
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoGameResumed();
#endif
    }

    /// <summary>A round ended: a natural break. The score is optional.</summary>
    public void GameOver(double? score = null)
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoGameOver(score.HasValue ? 1 : 0, score ?? 0);
#endif
    }

    /// <summary>The game cannot go on; the player shows its error screen.</summary>
    public void FatalError(string message)
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoFatalError(message);
#endif
    }

    /// <summary>
    /// Asks for an ad ("interstitial" or "rewarded") and calls <paramref name="finished"/> with the status
    /// ("shown", "skipped", "unavailable") and whether to give the reward. It is always called.
    /// </summary>
    public void RequestAd(string adType, Action<string, bool> finished)
    {
        adFinished = finished;
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoRequestAd(adType);
#else
        OnZappyoAdResult("{\"status\":\"unavailable\",\"rewarded\":false}");
#endif
    }

    /// <summary>Saves a small JSON text (at most 16 KiB) and calls <paramref name="saved"/> with the result.</summary>
    public void SaveProgress(string json, Action<bool> saved)
    {
        progressSaved = saved;
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoSaveProgress(json);
#else
        OnZappyoProgressSaved("false");
#endif
    }

    /// <summary>Calls <paramref name="loaded"/> with the saved JSON text, or null when there is none.</summary>
    public void LoadProgress(Action<string> loaded)
    {
        progressLoaded = loaded;
#if UNITY_WEBGL && !UNITY_EDITOR
        ZappyoLoadProgress();
#else
        OnZappyoProgressLoaded("");
#endif
    }

    // Called by ZappyoSdk.jslib with SendMessage.

    private void OnZappyoInitialized(string features)
    {
        Features = features.Length == 0 ? new string[0] : features.Split(',');
        Initialized?.Invoke(Features);
    }

    [Serializable]
    private class AdResult
    {
        public string status;
        public bool rewarded;
    }

    private void OnZappyoAdResult(string json)
    {
        AdResult result = JsonUtility.FromJson<AdResult>(json);
        Action<string, bool> finished = adFinished;
        adFinished = null;
        finished?.Invoke(result.status, result.rewarded);
    }

    private void OnZappyoProgressSaved(string ok)
    {
        Action<bool> saved = progressSaved;
        progressSaved = null;
        saved?.Invoke(ok == "true");
    }

    private void OnZappyoProgressLoaded(string json)
    {
        Action<string> loaded = progressLoaded;
        progressLoaded = null;
        loaded?.Invoke(json.Length == 0 ? null : json);
    }

    private void OnZappyoPause(string reason) => Paused?.Invoke(reason);

    private void OnZappyoResume(string reason) => Resumed?.Invoke(reason);

    private void OnZappyoMute(string muted) => MuteChanged?.Invoke(muted == "true");
}
