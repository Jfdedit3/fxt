import {validId,normalizeCatalogue} from "./catalog.mjs";
import {readLocal} from "./local-read.mjs";
const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search),kind=query.get("kind"),id=query.get("id");
const valid=["users","artworks"].includes(kind)&&validId(id);
let works=[],page=0,generation=0;const size=24;
const state=(label,message="")=>{$("status").textContent=label;$("message").textContent=message;};
const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
const link=(id)=>{const a=make("a","Ouvrir sur Pixiv ↗");a.href="https://www.pixiv.net/artworks/"+id;a.target="_blank";a.rel="noopener noreferrer";return a;};
function clear(){generation++;works=[];page=0;$("results").hidden=true;$("works").replaceChildren();$("load").disabled=!valid;}
function render(){
  const filtered=works.filter(w=>$("filter").value==="all"||$("filter").value===w.label);
  page=Math.min(page,Math.max(0,Math.ceil(filtered.length/size)-1));
  $("works").replaceChildren();
  $("count").textContent=filtered.length.toLocaleString("fr-FR")+" œuvre(s) · "+(page+1)+"/"+Math.max(1,Math.ceil(filtered.length/size));
  for(const w of filtered.slice(page*size,(page+1)*size)){const card=make("article","");card.className="work";card.append(make("strong","#"+w.id),make("small",w.label),link(w.id));$("works").append(card);}
  $("prev").disabled=page===0;$("next").disabled=(page+1)*size>=filtered.length;
}
async function load(){
  if(!valid)return;
  clear();const run=generation;$("load").disabled=true;state("Chargement…");
  try{
    const result=await readLocal(kind,id);if(run!==generation)return;
    if(result.state!=="ready"){state("Indisponible",result.state==="no-tab"?"Ouvre Pixiv dans un onglet de cette fenêtre, connecte-toi si nécessaire, puis réessaie.":result.state==="access"?"Pixiv refuse l’accès. Vérifie ta session sur le site officiel.":"Aucune réponse exploitable. Réessaie depuis Pixiv.");return;}
    $("results").hidden=false;
    const profile=kind==="users";$("filter").hidden=!profile;$("pages").hidden=!profile;
    if(profile){const c=normalizeCatalogue(result.body);works=c.works;render();state("Catalogue local reçu",c.filtered?"Pixiv signale un catalogue filtré.":"Données disponibles selon la réponse de Pixiv.");}
    else{const b=result.body;$("count").textContent="Informations de l’œuvre";const card=make("article","");card.className="work detail";card.append(make("strong",b.sensitive?"Œuvre sensible #"+id:b.title||"#"+id),make("p",b.author||"Auteur non renseigné"));for(const [k,label] of [["pages","Pages"],["likes","J’aime"],["views","Vues"],["bookmarks","Favoris"]])if(b[k]!=null)card.append(make("p",label+" : "+b[k].toLocaleString("fr-FR")));card.append(link(id));$("works").append(card);state("Informations locales reçues");}
  }catch{if(run===generation)state("Indisponible","Vérifie les permissions et l’onglet Pixiv.");}
  finally{if(run===generation)$("load").disabled=false;}
}
$("open").href=valid?"https://www.pixiv.net/"+kind+"/"+id:"https://www.pixiv.net/";
$("load").disabled=!valid;
$("load").addEventListener("click",()=>void load());
$("clear").addEventListener("click",()=>{clear();$("auto").checked=false;void chrome.storage.local.set({pixivAuto:false});state("Effacé","Aperçu local effacé. La connexion Pixiv reste inchangée.");});
$("filter").addEventListener("change",()=>{page=0;render();});
$("prev").addEventListener("click",()=>{if(page>0){page--;render();}});
$("next").addEventListener("click",()=>{page++;render();});
$("auto").addEventListener("change",()=>{void chrome.storage.local.set({pixivAuto:$("auto").checked});if($("auto").checked)void load();});
if(valid)chrome.storage.local.get("pixivAuto").then(({pixivAuto})=>{$("auto").checked=pixivAuto===true;if(pixivAuto===true)void load();}).catch(()=>{});
