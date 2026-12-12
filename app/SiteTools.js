"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useLanguage } from "./Language";
import Link from "next/link";
const storage = "fxt-site-settings-v1";
const defaults = { theme: "dark", dataSaver: false, recordHistory: false, favorites: [], history: [] };
function load() { try { const saved = JSON.parse(localStorage.getItem(storage)) || {}; return { ...defaults, ...saved, theme: ["dark","light","amoled"].includes(saved.theme) ? saved.theme : "dark", favorites: Array.isArray(saved.favorites) ? saved.favorites.filter(safePath).slice(0,100) : [], history: Array.isArray(saved.history) ? saved.history.filter(safePath).slice(0,100) : [] }; } catch { return defaults; } }
function safePath(path) { return typeof path === "string" && /^\/(?!\/)[a-zA-Z0-9_@.~-]+(?:\/[a-zA-Z0-9_@.~-]+)*\/?$/.test(path) && !path.includes("..") && path.length < 500 && !/^\/(?:api|_next|status|unavailable)(?:\/|$)/.test(path); }
function apply(value) { document.documentElement.dataset.theme = value.theme; document.documentElement.dataset.dataSaver = String(value.dataSaver); window.dispatchEvent(new Event("fxt-settings")); }
function update(fn) { const value = fn(load()); try { localStorage.setItem(storage, JSON.stringify(value)); } catch { /* Local storage may be disabled. */ } apply(value); return value; }

export default function SiteTools() {
  const { t } = useLanguage(), path = usePathname();
  const [settings, setSettings] = useState(defaults), [expanded, setExpanded] = useState(false), [install, setInstall] = useState(null);
  useEffect(() => {
    const value = update(previous => previous.recordHistory && safePath(path) ? { ...previous, history: [path, ...previous.history.filter(item => item !== path)].slice(0,100) } : previous);
    setSettings(value);
  }, [path]);
  useEffect(() => {
    const sync = () => { const value = load(); setSettings(value); apply(value); };
    const prompt = event => { event.preventDefault(); setInstall(event); };
    window.addEventListener("storage", sync); window.addEventListener("beforeinstallprompt", prompt);
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { window.removeEventListener("storage", sync); window.removeEventListener("beforeinstallprompt", prompt); };
  }, []);
  const change = patch => setSettings(update(value => ({ ...value, ...patch })));
  const favorite = settings.favorites.includes(path);
  return <aside className="fxtSiteTools">
    <div className="fxtToolsBar">
      <button type="button" onClick={() => setExpanded(value => !value)} aria-expanded={expanded}>⚙ {t("Settings")}</button>
      {safePath(path) && <button type="button" onClick={() => setSettings(update(value => ({ ...value, favorites: favorite ? value.favorites.filter(item => item !== path) : [path, ...value.favorites].slice(0,100) })))} aria-pressed={favorite}>{favorite ? "★ " + t("Remove favorite") : "☆ " + t("Save favorite")}</button>}
      {install && <button type="button" onClick={async () => { try { await install.prompt(); } finally { setInstall(null); } }}>{t("Install Fxt")}</button>}
    </div>
    {expanded && <div className="fxtToolsPanel">
      <label>{t("Theme")} <select value={settings.theme} onChange={event => change({ theme: event.target.value })}><option value="dark">{t("Dark")}</option><option value="light">{t("Light")}</option><option value="amoled">AMOLED</option></select></label>
      <label><input type="checkbox" checked={settings.dataSaver} onChange={event => change({ dataSaver: event.target.checked })} /> {t("Data saver")}</label>
      <label><input type="checkbox" checked={settings.recordHistory} onChange={event => change({ recordHistory: event.target.checked })} /> {t("Record history")}</label>
      <details><summary>{t("Favorites")} ({settings.favorites.length})</summary><ul>{settings.favorites.map(item => <li key={item}><Link href={item}>{item}</Link></li>)}</ul><button type="button" onClick={() => change({ favorites: [] })}>{t("Clear favorites")}</button></details>
      <details><summary>{t("History")} ({settings.history.length})</summary><ul>{settings.history.map(item => <li key={item}><Link href={item}>{item}</Link></li>)}</ul><button type="button" onClick={() => change({ history: [] })}>{t("Clear history")}</button></details>
    </div>}
  </aside>;
}
