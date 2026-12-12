"use client";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./Language";

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
function clock(value) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const tail = String(seconds % 60).padStart(2, "0");
  return hours ? hours + ":" + String(minutes).padStart(2, "0") + ":" + tail : minutes + ":" + tail;
}

export default function VideoPlayer({ src, poster, gif = false, preload = "metadata", className = "" }) {
  const { t } = useLanguage();
  const player = useRef(null), video = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0), [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1), [muted, setMuted] = useState(gif);
  const [rate, setRate] = useState(1), [loop, setLoop] = useState(gif);
  const [waiting, setWaiting] = useState(false), [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const [fullscreen, setFullscreen] = useState(false);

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
    video.current.load();
    void toggle();
  }
  return <section ref={player} className={"fxtVideoPlayer " + className} tabIndex={0} aria-label={t("Video player")} onKeyDown={keys}>
    <div className="fxtVideoStage">
      <video ref={video} className="fxtVideo" src={src} poster={poster} playsInline autoPlay={gif} muted={muted} loop={loop} preload={preload}
        aria-label={t("Post video")} onClick={toggle} onDoubleClick={toggleFullscreen}
        onLoadedMetadata={sync} onDurationChange={sync} onTimeUpdate={sync} onSeeked={sync}
        onPlay={() => setPlaying(true)} onPlaying={() => { setPlaying(true); setWaiting(false); setError(false); }}
        onPause={() => { setPlaying(false); setWaiting(false); }} onEnded={() => setPlaying(false)}
        onWaiting={() => setWaiting(true)} onCanPlay={() => setWaiting(false)}
        onVolumeChange={event => { setVolume(event.currentTarget.volume); setMuted(event.currentTarget.muted); }}
        onRateChange={event => setRate(event.currentTarget.playbackRate)}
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
        <button type="button" aria-label={t("Loop video")} title={t("Loop video")} aria-pressed={loop} onClick={() => setLoop(value => !value)}>↻</button>
        <button type="button" aria-label={t("Picture-in-picture")} title={t("Picture-in-picture")} onClick={pip}>▣</button>
        <button type="button" aria-label={t(fullscreen ? "Exit fullscreen" : "Fullscreen")} title={t(fullscreen ? "Exit fullscreen" : "Fullscreen")} onClick={toggleFullscreen}>⛶</button>
      </div>
      {notice && <p className="fxtVideoNotice" role="status">{t(notice)}</p>}
    </div>
  </section>;
}
