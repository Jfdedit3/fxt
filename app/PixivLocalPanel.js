import { T } from "./Language";
export default function PixivLocalPanel() {
  return <section className="pixivLocalPanel" aria-label="Pixiv local">
    <div className="pixivLocalHeading"><strong>Pixiv local</strong><a href="https://github.com/Jfdedit3/fxt/tree/main/extensions/pixiv-session" target="_blank" rel="noreferrer"><T>Install or update the browser extension ↗</T></a></div>
    <p className="detailMeta"><T>Use your own Pixiv session locally with the Fxt extension. Your session is never sent to this server.</T></p>
    <div data-fxt-pixiv-local="" />
  </section>;
}
