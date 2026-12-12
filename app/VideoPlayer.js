"use client";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./Language";

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const prefKey = "fxt-video-preferences";
function readLocal(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function saveLocal(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Playback remains usable. */ } }
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function clock(value) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const tail = String(seconds % 60).padStart(2, "0");
  return hours ? hours + ":" + String(minutes).padStart(2, "0") + ":" + tail : minutes + ":" + tail;
}

export default function VideoPlayer({ src, poster, gif = false, preload = "metadata", className = "", variants = [], mediaId = src }) {
  const { t } = useLanguage();
  const player = useRef(null), video = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0), [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1), [muted, setMuted] = useState(gif);
  const [rate, setRate] = useState(1), [loop, setLoop] = useState(gif);
  const [waiting, setWaiting] = useState(false), [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [quality, setQuality] = useState("auto"), [actualSize, setActualSize] = useState("");
  const [autoNext, setAutoNext] = useState(false), [controlsVisible, setControlsVisible] = useState(true);
  const [dataSaver, setDataSaver] = useState(false), [settingsReady, setSettingsReady] = useState(false);
  const hideTimer = useRef(null), touchTimer = useRef(null), tap = useRef({ time: 0, side: "" }), pendingPosition = useRef(null), resume = useRef(null);
  const source = quality === "auto" ? src : variants.find(v => v.src === quality)?.src || src;
  const positionKey = "fxt-position:" + mediaId;
  const hls = /\.m3u8(?:[?#]|$)/i.test(source || "");
  const [reload, setReload] = useState(0);
  const hlsInstance = useRef(null);
  useEffect(() => {
    if (!hls) { const el = video.current; if (source && el.getAttribute("src") !== source) el.src = source; return; }
    const el = video.current;
    let active = true;
    if (el.canPlayType("application/vnd.apple.mpegurl")) { el.src = source; if (reload > 0) el.play().catch(() => {}); return () => { if (el.getAttribute("src") === source) { el.removeAttribute("src"); el.load(); } }; }
    import("hls.js").then(({ default: Hls }) => {
      if (!active) return;
      if (!Hls.isSupported()) { setError(true); return; }
      const instance = new Hls({ enableWorker: true, autoStartLoad: !dataSaver });
      hlsInstance.current = instance;
      instance.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) { setError(true); setWaiting(false); setPlaying(false); instance.stopLoad(); } });
      instance.loadSource(source); instance.attachMedia(el);
      if (reload > 0) instance.once(Hls.Events.MANIFEST_PARSED, () => { instance.startLoad(); el.play().catch(() => {}); });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; hlsInstance.current?.destroy(); hlsInstance.current = null; };
  }, [hls, source, reload, dataSaver]);
  useEffect(() => {
    const el = video.current;
    const prefs = readLocal(prefKey, {});
    if (typeof prefs.volume === "number") el.volume = clamp(prefs.volume, 0, 1);
    if (rates.includes(prefs.rate)) el.playbackRate = prefs.rate;
    if (!gif && typeof prefs.muted === "boolean") el.muted = prefs.muted;
    resume.current = readLocal(positionKey, null);
    const apply = () => setDataSaver(document.documentElement.dataset.dataSaver === "true");
    apply(); setSettingsReady(true); window.addEventListener("fxt-settings", apply);
    // A media error can happen before React attaches its event handlers.
    if (el.error) setError(true);
    if (el.readyState >= 1) { setDuration(Number.isFinite(el.duration) ? el.duration : 0); if (!gif && Number.isFinite(resume.current) && resume.current > 0 && resume.current < el.duration - 1) el.currentTime = resume.current; resume.current = null; }
    return () => { window.removeEventListener("fxt-settings", apply); clearTimeout(hideTimer.current); clearTimeout(touchTimer.current); };
  }, [gif, positionKey]);

  function reveal() {
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
    if (video.current && !video.current.paused) hideTimer.current = setTimeout(() => setControlsVisible(false), 3500);
  }
  function persist() {
    const el = video.current;
    if (el) saveLocal(prefKey, { volume: el.volume, muted: el.muted, rate: el.playbackRate });
  }
  function metadata() {
    const el = video.current;
    sync();
    setActualSize(el.videoWidth && el.videoHeight ? el.videoWidth + "×" + el.videoHeight : "");
    const saved = pendingPosition.current ?? resume.current;
    pendingPosition.current = null; resume.current = null;
    if (!gif && Number.isFinite(saved) && saved > 0 && saved < el.duration - 1) el.currentTime = saved;
  }
  function changeQuality(value) {
    const el = video.current;
    pendingPosition.current = el.currentTime;
    const wasPlaying = !el.paused;
    setError(false); setNotice(""); setQuality(value);
    if (wasPlaying) el.addEventListener("loadedmetadata", () => { el.play().catch(() => {}); }, { once: true });
  }
  function finish() {
    setPlaying(false); setControlsVisible(true);
    saveLocal(positionKey, 0);
    if (autoNext && !loop) {
      const videos = [...document.querySelectorAll(".fxtVideo")];
      const next = videos[videos.indexOf(video.current) + 1];
      if (next) { next.scrollIntoView({ block: "nearest" }); next.play().catch(() => {}); }
    }
  }
  function videoTap(event) {
    if (event.pointerType === "touch") {
      const bounds = event.currentTarget.getBoundingClientRect();
      const side = event.clientX < bounds.left + bounds.width / 2 ? "left" : "right";
      if (Date.now() - tap.current.time < 320 && tap.current.side === side) {
        tap.current = { time: 0, side: "" };
        clearTimeout(touchTimer.current);
        seek(video.current.currentTime + (side === "left" ? -10 : 10)); reveal(); return;
      }
      tap.current = { time: Date.now(), side };
      clearTimeout(touchTimer.current);
      touchTimer.current = setTimeout(() => { if (video.current?.paused) void toggle(); else reveal(); }, 320);
      reveal();
    }
  }

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === player.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  function sync() {
    const el = video.current;
    if (!el) return;
    setTime(el.currentTime || 0);
    setDuration(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
  }
  async function toggle() {
    const el = video.current;
    if (!el) return;
    setNotice("");
    if (!el.paused) { el.pause(); return; }
    hlsInstance.current?.startLoad();
    try { await el.play(); }
    catch (failure) { if (failure.name !== "AbortError") setNotice("Video playback failed. Try again."); }
  }
  function seek(value) {
    const el = video.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    el.currentTime = Math.max(0, Math.min(el.duration, value));
    sync();
  }
  function sound(value) {
    const el = video.current;
    el.volume = value;
    el.muted = value === 0;
  }
  function changeRate(value) { video.current.playbackRate = value; }
  async function toggleFullscreen() {
    setNotice("");
    try {
      if (document.fullscreenElement === player.current) await document.exitFullscreen();
      else if (player.current.requestFullscreen) await player.current.requestFullscreen();
      else if (video.current.webkitEnterFullscreen) video.current.webkitEnterFullscreen();
      else setNotice("Fullscreen is unavailable on this device.");
    } catch { setNotice("Fullscreen is unavailable on this device."); }
  }
  async function pip() {
    setNotice("");
    try {
      if (document.pictureInPictureElement === video.current) await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled && video.current.requestPictureInPicture) await video.current.requestPictureInPicture();
      else setNotice("Picture-in-picture is unavailable.");
    } catch { setNotice("Picture-in-picture is unavailable."); }
  }
  function keys(event) {
    if (event.target !== player.current && event.target !== video.current) return;
    const key = event.key.toLowerCase(), el = video.current;
    if (![" ", "k", "arrowleft", "arrowright", "arrowup", "arrowdown", "m", "f"].includes(key)) return;
    event.preventDefault();
    if (key === " " || key === "k") void toggle();
    if (key === "arrowleft") seek(el.currentTime - 5);
    if (key === "arrowright") seek(el.currentTime + 5);
    if (key === "arrowup") sound(Math.min(1, el.volume + 0.1));
    if (key === "arrowdown") sound(Math.max(0, el.volume - 0.1));
    if (key === "m") el.muted = !el.muted;
    if (key === "f") void toggleFullscreen();
  }
  function retry() {
    setError(false); setNotice(""); setWaiting(true);
    const el = video.current;
    if (Number.isFinite(el.currentTime)) pendingPosition.current = el.currentTime;
    if (hls) { setReload(value => value + 1); return; }
    el.load();
    void toggle();
  }
  return <section ref={player} className={"fxtVideoPlayer " + className + (playing && !controlsVisible ? " fxtVideoIdle" : "")} onPointerMove={reveal} onFocusCapture={reveal} tabIndex={0} aria-label={t("Video player")} onKeyDown={keys}>
    <div className="fxtVideoStage">
      <video ref={video} className="fxtVideo" src={hls ? undefined : source} poster={poster} playsInline autoPlay={gif && settingsReady && !dataSaver} muted={muted} loop={loop} preload={!settingsReady || dataSaver ? "none" : preload}
        aria-label={t("Post video")} onClick={event => { if (!event.nativeEvent.sourceCapabilities?.firesTouchEvents && Date.now() - tap.current.time > 400) void toggle(); }} onPointerUp={videoTap} onDoubleClick={event => { if (!event.nativeEvent.sourceCapabilities?.firesTouchEvents) void toggleFullscreen(); }}
        onLoadedMetadata={metadata} onDurationChange={sync} onTimeUpdate={() => { sync(); if (!gif && Math.floor(video.current.currentTime) % 5 === 0) saveLocal(positionKey, video.current.currentTime); }} onSeeked={sync}
        onPlay={() => { setPlaying(true); reveal(); if (!gif) document.querySelectorAll(".fxtVideo").forEach(el => { if (el !== video.current) el.pause(); }); }} onPlaying={() => { setPlaying(true); setWaiting(false); setError(false); }}
        onPause={() => { setPlaying(false); setWaiting(false); setControlsVisible(true); if (!gif) saveLocal(positionKey, video.current.currentTime); }} onEnded={finish}
        onWaiting={() => setWaiting(true)} onCanPlay={() => setWaiting(false)}
        onVolumeChange={event => { setVolume(event.currentTarget.volume); setMuted(event.currentTarget.muted); persist(); }}
        onRateChange={event => { setRate(event.currentTarget.playbackRate); persist(); }}
        onError={() => { setError(true); setWaiting(false); setPlaying(false); }} />
      {!playing && !error && <button className="fxtVideoCenter" type="button" aria-label={t("Play video")} onClick={toggle}>▶</button>}
      {waiting && playing && !error && <span className="fxtVideoSpinner" role="status" aria-label={t("Buffering video")} />}
      {error && <div className="fxtVideoError" role="status"><span>{t("Video unavailable.")}</span><button type="button" onClick={retry}>{t("Try again")}</button></div>}
    </div>
    <div className="fxtVideoControls">
      <input className="fxtVideoSeek" type="range" min="0" max={duration || 1} step="0.01" value={Math.min(time, duration)} disabled={!duration} aria-label={t("Video progress")} aria-valuetext={clock(time) + " / " + clock(duration)} onChange={event => seek(Number(event.target.value))} />
      <div className="fxtVideoActions">
        <button type="button" aria-label={t(playing ? "Pause" : "Play")} title={t(playing ? "Pause" : "Play")} onClick={toggle}>{playing ? "❚❚" : "▶"}</button>
        <button type="button" aria-label={t("Back 5 seconds")} title={t("Back 5 seconds")} disabled={!duration} onClick={() => seek(video.current.currentTime - 5)}>↶5</button>
        <button type="button" aria-label={t("Forward 5 seconds")} title={t("Forward 5 seconds")} disabled={!duration} onClick={() => seek(video.current.currentTime + 5)}>5↷</button>
        <span className="fxtVideoTime">{clock(time)} / {clock(duration)}</span>
        <span className="fxtVideoSpacer" />
        <button type="button" aria-label={t(muted ? "Unmute" : "Mute")} title={t(muted ? "Unmute" : "Mute")} onClick={() => { if (video.current.muted && video.current.volume === 0) video.current.volume = 1; video.current.muted = !video.current.muted; }}>{muted || volume === 0 ? "🔇" : "🔊"}</button>
        <input className="fxtVideoVolume" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} aria-label={t("Volume")} onChange={event => sound(Number(event.target.value))} />
        <select aria-label={t("Playback speed")} title={t("Playback speed")} value={rate} onChange={event => changeRate(Number(event.target.value))}>{rates.map(value => <option key={value} value={value}>{value}×</option>)}</select>
        {variants.length > 1 && <select aria-label={t("Video quality")} value={quality} onChange={event => changeQuality(event.target.value)}><option value="auto">{t("Auto")}</option>{variants.map(v => <option key={v.src} value={v.src}>{v.label}</option>)}</select>}
        <button type="button" aria-label={t("Autoplay next")} title={t("Autoplay next")} aria-pressed={autoNext} onClick={() => setAutoNext(value => !value)}>⏭</button>
        <button type="button" aria-label={t("Loop video")} title={t("Loop video")} aria-pressed={loop} onClick={() => setLoop(value => !value)}>↻</button>
        <button type="button" aria-label={t("Picture-in-picture")} title={t("Picture-in-picture")} onClick={pip}>▣</button>
        <button type="button" aria-label={t(fullscreen ? "Exit fullscreen" : "Fullscreen")} title={t(fullscreen ? "Exit fullscreen" : "Fullscreen")} onClick={toggleFullscreen}>⛶</button>
      </div>
      {(actualSize || quality !== "auto") && <small className="fxtVideoInfo">{actualSize}{quality !== "auto" && variants.find(v => v.src === quality)?.bitrate ? " · " + Math.round(variants.find(v => v.src === quality).bitrate / 1000) + " kb/s" : ""}</small>}
      {notice && <p className="fxtVideoNotice" role="status">{t(notice)}</p>}
    </div>
  </section>;
}
