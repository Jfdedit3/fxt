import { validId, profileId, normalizeCatalogue } from "./catalog.mjs";
const $ = id => document.getElementById(id);
let catalogue = [], page = 0, generation = 0;
const size = 25;
const status = message => { $("status").textContent = message; };
const inputId = () => $("id").value.trim();
const original = id => "https://www.pixiv.net/users/" + id;
async function activeProfile() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  const id = profileId(tab?.url);
  if (id && !$("id").value) $("id").value = id;
}
function clear() {
  generation++; catalogue=[]; page=0;
  $("results").hidden=true; $("works").replaceChildren();
  $("count").textContent=""; $("load").disabled=false;
}
function render() {
  $("results").hidden=false;
  $("works").replaceChildren();
  $("count").textContent = catalogue.length + " œuvre(s) renvoyée(s) · Page " + (page+1) + "/" + Math.max(1,Math.ceil(catalogue.length/size));
  for (const item of catalogue.slice(page*size,(page+1)*size)) {
    const li=document.createElement("li"), link=document.createElement("a"), small=document.createElement("small");
    link.href="https://www.pixiv.net/artworks/"+item.id; link.target="_blank"; link.rel="noopener noreferrer"; link.textContent="Œuvre #"+item.id+" ↗";
    small.textContent=item.label+" · Ouvrir sur Pixiv"; li.append(link,small); $("works").append(li);
  }
  $("prev").disabled=page===0; $("next").disabled=(page+1)*size>=catalogue.length;
}
async function load(id) {
  clear(); const request= generation; $("load").disabled=true;
  status("Vérification de la réponse Pixiv…");
  try {
    const tabs=await chrome.tabs.query({url:"https://www.pixiv.net/*"});
    const tab=tabs.find(t=>t.active && t.status==="complete") || tabs.find(t=>t.status==="complete");
    if (!tab?.id) {
      await chrome.tabs.create({url:original(id)});
      if(request===generation) status("Connectez-vous sur Pixiv si nécessaire, puis ouvrez de nouveau l’extension.");
      return;
    }
    const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"ISOLATED",func:async userId=>{
      if(location.origin!=="https://www.pixiv.net" || !/^[1-9]\d{0,11}$/.test(userId)) return {state:"unavailable"};
      try {
        const response=await fetch("/ajax/user/"+userId+"/profile/all?lang=en",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
        if(!response.ok) return {state:[401,403].includes(response.status)?"access":"unavailable"};
        const data=await response.json();
        if(data.error || !data.body || typeof data.body!=="object") return {state:"unavailable"};
        // Only these catalogue fields leave the Pixiv tab; no session credentials,
        // personal account details, artwork images or raw response.
        const extract=group=>group && typeof group==="object"&&!Array.isArray(group)?Object.fromEntries(Object.keys(group).filter(id=>/^[1-9]\d{0,11}$/.test(id)).map(id=>[id,null])):{};
        return {state:"ready",body:{illusts:extract(data.body.illusts),manga:extract(data.body.manga),shouldShowSensitiveNotice:data.body.shouldShowSensitiveNotice===true}};
      } catch {return {state:"unavailable"};}
    },args:[id]});
    if(request!==generation)return;
    const result=execution?.result;
    if(result?.state!=="ready") {status(result?.state==="access"?"Accès refusé par Pixiv. Vérifiez votre connexion sur le site officiel.":"Catalogue indisponible. Réessayez depuis un onglet Pixiv ouvert.");return;}
    const normalized=normalizeCatalogue(result.body);
    catalogue=normalized.works; render();
    status(normalized.filtered?"Pixiv filtre ce catalogue. Seules les œuvres autorisées par la réponse sont listées.": "Catalogue reçu. La disponibilité dépend de votre session Pixiv ; son état exact n’est pas garanti par cette réponse.");
  } catch {if(request===generation)status("Impossible de consulter Pixiv. Vérifiez les permissions de l’extension et l’onglet Pixiv.");}
  finally {if(request===generation)$("load").disabled=false;}
}
$("form").addEventListener("submit",event=>{event.preventDefault();const id=inputId();if(validId(id))void load(id);});
$("open").addEventListener("click",()=>{const id=inputId();void chrome.tabs.create({url:validId(id)?original(id):"https://www.pixiv.net/"});});
$("clear").addEventListener("click",()=>{clear();status("Aperçu local effacé. Votre connexion Pixiv n’a pas été modifiée.");});
$("prev").addEventListener("click",()=>{if(page>0){page--;render();}});
$("next").addEventListener("click",()=>{if((page+1)*size<catalogue.length){page++;render();}});
void activeProfile().catch(()=>{});
