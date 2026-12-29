import test from "node:test";
import assert from "node:assert/strict";
import { compare, summary } from "./verifica-nas.mjs";

const data = (prefix="") => ({
  user:"test",
  songs:["a","b"].map(title=>({id:prefix+title, title, artist:"Artista", duration:61, plays:1, last:"2026", liked:1})),
  lists:[{name:"Lista",tracks:["a","a","b"].map(id=>prefix+id)}],
});
test("ID diversi e duplicati in ordine",()=>{
  const pc=data(),nas=data("x");
  assert.equal(compare(pc,nas).abbinati,2);
  assert.equal(compare(pc,nas).differenze.playlist,0);
  nas.lists[0].tracks.reverse();
  assert.equal(compare(pc,nas).differenze.playlist,1);
});
test("file assenti, preferiti, date e conteggi",()=>{
  const pc=data(),nas=data();
  Object.assign(nas.songs[0],{plays:3,last:"2027",liked:0,missing:1});
  assert.deepEqual(compare(pc,nas).differenze,{indisponibiliNAS:1,mancanti:0,ambigui:0,preferiti:1,conteggi:1,date:1,playlist:0});
  assert.equal(summary(nas).ascolti,4);
});
test("MusicBrainz prevale sui tag",()=>{
  const pc=data(),nas=data();
  pc.songs[0].mb=nas.songs[0].mb="abc";
  nas.songs[0].title="cambiato";
  assert.equal(compare(pc,nas).abbinati,2);
});
test("non forza abbinamenti ambigui e segnala assenze",()=>{
  const nas=data();
  nas.songs[1].title="a";
  const result=compare(data(),nas);
  assert.equal(result.differenze.ambigui,1);
  assert.equal(result.differenze.mancanti,1);
});
test("blocca il confronto fra account diversi",()=>{
  assert.throws(()=>compare(data(),{...data(),user:"altro"}),/Account/);
});
