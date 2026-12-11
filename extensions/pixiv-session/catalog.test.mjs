import test from "node:test";
import assert from "node:assert/strict";
import {profileId,normalizeCatalogue} from "./catalog.mjs";
test("recognizes exact Fxt and Pixiv profile URLs only",()=>{
  assert.equal(profileId("https://fxt-pi.vercel.app/pixiv/users/123?artwork=456"),"123");
  assert.equal(profileId("https://www.pixiv.net/en/users/123/artworks"),"123");
  assert.equal(profileId("https://www.pixiv.net.evil.example/users/123"),null);
  assert.equal(profileId("https://www.pixiv.net/artworks/123"),null);
});
test("empty filtered catalogues remain distinguishable from ordinary empty catalogues",()=>{
  assert.deepEqual(normalizeCatalogue({illusts:[],manga:[],shouldShowSensitiveNotice:true}),{works:[],filtered:true});
  assert.deepEqual(normalizeCatalogue({illusts:[],manga:[]}),{works:[],filtered:false});
});
test("valid IDs are sorted and deduplicated without retaining raw metadata",()=>{
  assert.deepEqual(normalizeCatalogue({illusts:{"123":{secret:"not retained"},"125":null,"bad":null},manga:{"123":null}}).works,[{id:"125",label:"Illustration"},{id:"123",label:"Manga"}]);
});
