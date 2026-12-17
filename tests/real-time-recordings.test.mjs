import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { parseCsv } from "../tools/parse-csv.mjs";
import { pageNotices } from "../tools/page-notices.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root));
const historicalBrowser = "088d42c6293b056c5bd11941a5eae915bdd11ddf";
const readHistorical = p => execFileSync("git", ["show", `${historicalBrowser}:${p}`], {cwd: root,maxBuffer:8*1024*1024});
const recordData = JSON.parse(read("data/records.json"));
const hash = (b) => createHash("sha256").update(b).digest("hex");
const revision = recordData.sourceRevision;
const fields = ["record_id","file_name","original_filename","sha256","hub_xet_hash","size_bytes","duration_seconds","width_px","height_px","encoded_frame_rate","video_codec","pixel_format","has_audio","time_base","nb_frames","work_id","paired_record_id","pairing_status","temporal_basis","clock_accuracy_status","source_role_status","demux_status","notes"];
const row = {
  record_id:"tla-1173f78b2c88e6ca", file_name:"Real_Time_Recordings/2026-10/IMG_3223.MOV",
  original_filename:"IMG_3223.MOV", sha256:"2973d1ab13cf114d738e2f1bd918717dbba049f7c326db30527c83196ef8d1a4",
  hub_xet_hash:"3ad5fd7d446d146dc404effc43c1fc1cde5c935804f6bd45b7d9802cd5ef1e52",
  size_bytes:"12032805079", duration_seconds:"1154.030000", width_px:"3840", height_px:"2160",
  encoded_frame_rate:"59.972358", video_codec:"hevc", pixel_format:"yuv420p10le", has_audio:"true", time_base:"1/600", nb_frames:"69210", work_id:"",
  paired_record_id:"tla-6e997c9a39698d6b", pairing_status:"candidate_not_calibrated", temporal_basis:"encoded_media_timeline",
  clock_accuracy_status:"not_externally_calibrated", source_role_status:"not_independently_verified_as_camera_original",
  demux_status:"passed_no_logged_errors", notes:'Creator-reported unchanged source; review said "candidate",\nnot an assigned work.'
};
const quote = (v) => /[,"\r\n]/.test(v) ? '"'+v.replaceAll('"','""')+'"' : v;
function sources(rows=[row], sourceFields=fields) {
  const csv=Buffer.from(sourceFields.join(",")+"\r\n"+rows.map(r=>sourceFields.map(f=>quote(r[f])).join(",")).join("\r\n")+"\r\n");
  const sums=Buffer.from(rows.map(r=>`${r.sha256}  ${r.file_name}`).join("\r\n")+"\r\n");
  const manifest={sourceRepository:"maxwellinked/time-lapse-artifacts",sourceRevision:revision,
    inputs:{"Real_Time_Recordings/metadata.csv":{sha256:hash(csv),sizeBytes:csv.length},"Real_Time_Recordings/SHA256SUMS":{sha256:hash(sums),sizeBytes:sums.length}}};
  return {manifest,csv,sums};
}
async function modules() {
  assert.ok(existsSync(new URL("tools/build-real-time-recordings.mjs",root)),"Real-time metadata projection is not implemented yet");
  assert.ok(existsSync(new URL("assets/real-time-recordings.js",root)),"Real-time relationship access is not implemented yet");
  return {...await import("../tools/build-real-time-recordings.mjs"),...await import("../assets/real-time-recordings.js")};
}
async function projection(rows=[row], sourceFields=fields) { const m=await modules(); return {m,p:m.buildRealTimeProjection(recordData,sources(rows,sourceFields))}; }

test("legacy real-time projection preserves source values and identifies its derived mode",async()=>{
  // Deliberately remove only the new column to reproduce the older CSV schema.
  // sources() serializes those values and binds the fixture's own bytes and hashes.
  const legacyRows=parseCsv(read("data/real-time-source/metadata.csv").toString("utf8"))
    .map(({values:{recording_mode,...original}})=>original);
  const m=await modules(),s=sources(legacyRows);
  const p=m.buildRealTimeProjection(recordData,s);
  assert.equal(p.sourceRevision,revision);assert.deepEqual(p.sourceFields,fields);
  assert.deepEqual(p.records.map(({recording_mode,...original})=>original),legacyRows);
  assert.ok(p.records.every(r=>r.recording_mode==="real_time"));
  assert.equal(p.recordingModeBasis,"documented_collection");
  assert.equal(p.sourceInputs["Real_Time_Recordings/metadata.csv"].sha256,s.manifest.inputs["Real_Time_Recordings/metadata.csv"].sha256);
  assert.equal(p.records[0].work_id,"");assert.equal(p.records[0].pairing_status,"candidate_not_calibrated");
});
test("real-time projection preserves the source-declared mode among all 24 original fields",async()=>{
  const sourceRow={...row,recording_mode:"real_time"};
  const sourceFields=[...fields,"recording_mode"];
  const {p}=await projection([sourceRow],sourceFields);
  assert.equal(p.recordingModeBasis,"source_metadata");
  assert.deepEqual(p.sourceFields,sourceFields);
  assert.deepEqual(p.records[0],sourceRow);
  assert.equal(Object.keys(p.records[0]).length,24);
});
test("real-time projection rejects blank or contradictory source modes without replacing them",async()=>{
  const m=await modules();
  for(const recording_mode of ["","time_lapse","real-time","standard-2026-08-27"]){
    assert.throws(()=>m.buildRealTimeProjection(recordData,sources([{...row,recording_mode}],[...fields,"recording_mode"])),/recording mode/i);
  }
});
test("real-time validation binds the mode basis and field counts to the source schema",async()=>{
  const {m,p:legacy}=await projection();
  const explicit={...legacy,sourceFields:[...fields,"recording_mode"],recordingModeBasis:"source_metadata"};
  assert.equal(m.validateRealTimePayload(explicit,recordData),explicit);
  for(const [payload,mutate] of [
    [legacy,q=>q.recordingModeBasis="source_metadata"],
    [explicit,q=>q.recordingModeBasis="documented_collection"],
    [explicit,q=>q.sourceFields.push("recording_mode")],
    [explicit,q=>q.records[0].unexpected="new value"],
    [explicit,q=>delete q.records[0].notes],
    [explicit,q=>delete q.records[0].recording_mode],
    [explicit,q=>q.records[0].recording_mode="time_lapse"],
  ]){
    const q=structuredClone(payload);mutate(q);
    assert.throws(()=>m.validateRealTimePayload(q,recordData));
  }
});
test("real-time projection rejects altered source bytes and mismatched checksum entries",async()=>{
  const m=await modules(),s=sources();
  assert.throws(()=>m.buildRealTimeProjection(recordData,{...s,csv:Buffer.concat([s.csv,Buffer.from("\n")])}),/source.*(hash|binding)|checksum/i);
  const bad={...row,sha256:"a".repeat(64)};const wrong=sources([bad]);wrong.sums=s.sums;wrong.manifest.inputs["Real_Time_Recordings/SHA256SUMS"]=s.manifest.inputs["Real_Time_Recordings/SHA256SUMS"];
  assert.throws(()=>m.buildRealTimeProjection(recordData,wrong),/checksum|SHA-256/i);
});
test("real-time index rejects wrong revision, duplicates, path escapes and invalid numeric metadata",async()=>{
  const {m,p}=await projection();
  for(const mutate of [q=>q.sourceRevision="a".repeat(40),q=>q.records.push({...q.records[0]}),q=>q.records[0].file_name="Real_Time_Recordings/../../private.MOV",q=>q.records[0].recording_mode="time_lapse",q=>q.records[0].size_bytes="-1",q=>q.records[0].encoded_frame_rate="NaN",q=>q.records[0].has_audio="maybe"]){
    const q=structuredClone(p);mutate(q);assert.throws(()=>m.validateRealTimePayload(q,recordData));
  }
});
test("multiple candidates and out-of-gallery relationships remain separate without inherited work data",async()=>{
  const second={...row,record_id:"tla-0000000000000001",file_name:"Real_Time_Recordings/2026-10/second.MOV",original_filename:"second.MOV",sha256:"1".repeat(64),hub_xet_hash:"2".repeat(64)};
  const outside={...second,record_id:"tla-0000000000000002",file_name:"Real_Time_Recordings/2026-10/outside.MOV",original_filename:"outside.MOV",sha256:"3".repeat(64),hub_xet_hash:"4".repeat(64),paired_record_id:"tla-ffffffffffffffff"};
  const {m,p}=await projection([row,second,outside]);
  assert.equal(m.relatedRealTimeRecords(p,row.paired_record_id).length,2);
  assert.equal(p.records.length,3);assert.ok(p.records.every(r=>r.work_id===""));
  const html=m.buildRealTimePage(p,recordData);
  assert.ok(html.includes(outside.paired_record_id));assert.ok(!html.includes(`href="./#record=${outside.paired_record_id}"`));
});
test("static real-time page escapes source notes, preserves status and uses pinned source links without a media request",async()=>{
  const dirty={...row,notes:'<img src=x onerror="alert(1)"> & "unchanged"'};
  const {m,p}=await projection([dirty]);const html=m.buildRealTimePage(p,recordData);
  assert.ok(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;unchanged&quot;'));
  assert.ok(html.includes(`id="${row.record_id}"`));assert.ok(html.includes(`href="./#record=${row.paired_record_id}"`));
  assert.ok(html.includes(`/resolve/${revision}/${row.file_name}`));assert.ok(html.includes("Candidate; timing not calibrated"));
  assert.ok(html.includes("Encoded media timeline"));assert.ok(html.includes("Not assigned in the source index"));
  assert.doesNotMatch(html,/<(?:video|audio|iframe|img)\b/i);
});
test("renamed MOVs use the published filename as their label and retain the original filename as provenance",async()=>{
  const renamed={...row,file_name:"Real_Time_Recordings/2026-10/2026-10-22.0430.RealTime.Candidate.Rec03.MOV"};
  const {m,p}=await projection([renamed]);
  assert.equal(m.realTimeDisplayFilename(p.records[0]),"2026-10-22.0430.RealTime.Candidate.Rec03.MOV");
  assert.equal(p.records[0].original_filename,"IMG_3223.MOV");
  const html=m.buildRealTimePage(p,recordData);
  assert.match(html,/<h2>2026-10-22\.0430\.RealTime\.Candidate\.Rec03\.MOV<\/h2>/);
  assert.match(html,/<dt>Original filename<\/dt><dd>IMG_3223\.MOV<\/dd>/);
  assert.ok(html.includes("Candidate; timing not calibrated"));
  assert.equal(p.records[0].work_id,"");
});
test("published real-time projection retains all five original records and remains reproducible offline",async()=>{
  const m=await modules();
  const historicalCsv=readHistorical("data/real-time-source/metadata.csv"),historicalSums=readHistorical("data/real-time-source/SHA256SUMS");
  const historicalManifest=JSON.parse(readHistorical("data/real-time-source/manifest.json"));
  const historicalRecords=JSON.parse(readHistorical("data/records.json"));
  assert.equal(hash(historicalCsv),"dc5bfd67db3463f1cdd4908c3eba8447cc142830e0d99e97e4a34f7eae18946b");
  const historical=m.buildRealTimeProjection(historicalRecords,{manifest:historicalManifest,csv:historicalCsv,sums:historicalSums});
  assert.equal(historical.records.length,5);
  assert.equal(historical.records.filter(r=>r.demux_status==="completed_with_timestamp_errors").length,2);
  const csv=read("data/real-time-source/metadata.csv"),sums=read("data/real-time-source/SHA256SUMS"),manifest=JSON.parse(read("data/real-time-source/manifest.json"));
  assert.deepEqual(csv.subarray(0,historicalCsv.length),historicalCsv);
  const checksumLines=new Set(sums.toString("utf8").match(/[^\n]*\n|[^\n]+$/g));
  for(const line of historicalSums.toString("utf8").match(/[^\n]*\n|[^\n]+$/g))assert.ok(checksumLines.has(line),"Historical checksum line changed");
  const refresh=JSON.parse(read("data/source-refresh.json"));
  if(refresh.realTime){
    assert.equal(refresh.realTime.previousRecords,historical.records.length);
    assert.equal(refresh.realTime.records,refresh.realTime.previousRecords+refresh.realTime.addedCount);
  }
  const currentReceiptPath=new URL("data/confirmed-work-refresh.json",root);
  const currentReceipt=existsSync(currentReceiptPath)?JSON.parse(readFileSync(currentReceiptPath)):null;
  const currentRefresh=currentReceipt?.realTime ?? refresh.realTime;
  const expectedCount=currentRefresh?.records ?? historical.records.length;
  if(currentReceipt?.realTime){
    assert.equal(currentReceipt.sourceRevision,recordData.sourceRevision);
    assert.equal(currentRefresh.records,currentRefresh.previousRecords+currentRefresh.addedCount);
    assert.equal(currentRefresh.addedRecords.length,currentRefresh.addedCount);
    const previousCsv=currentRefresh.previousSourceInputs["Real_Time_Recordings/metadata.csv"];
    const retainedCsv=csv.subarray(0,previousCsv.sizeBytes);
    assert.equal(hash(retainedCsv),previousCsv.sha256,"Previous confirmed RT source bytes changed");
    assert.equal(parseCsv(retainedCsv.toString("utf8")).length,currentRefresh.previousRecords);
    for(const [path,bytes] of [["metadata.csv",csv],["SHA256SUMS",sums]]){
      const input=currentRefresh.sourceInputs[`Real_Time_Recordings/${path}`];
      const output=currentReceipt.outputs[`data/real-time-source/${path}`];
      assert.deepEqual(input,{sha256:hash(bytes),sizeBytes:bytes.length});
      assert.deepEqual(output,input);
    }
  }
  assert.equal(hash(csv),manifest.inputs["Real_Time_Recordings/metadata.csv"].sha256);
  const p=m.buildRealTimeProjection(recordData,{manifest,csv,sums});assert.equal(p.records.length,expectedCount);
  if(currentReceipt?.realTime){
    assert.deepEqual(p.records.slice(currentRefresh.previousRecords).map(r=>r.record_id),currentRefresh.addedRecords);
  }
  assert.deepEqual(p.records.slice(0,historical.records.length),historical.records);
  assert.equal(p.recordingModeBasis,"source_metadata");
  assert.equal(p.sourceFields.length,24);assert.ok(p.sourceFields.includes("recording_mode"));
  assert.deepEqual(p.records,parseCsv(csv.toString("utf8")).map(({values})=>values));
  assert.deepEqual(JSON.parse(read("data/real-time-recordings.json")),p);
  assert.equal(read("real-time-recordings.html").toString(),m.buildRealTimePage(p,recordData,null,pageNotices("real-time-recordings.html")));
});
test("related-record controller ignores delayed old results and cancellation",async()=>{
  const {m,p}=await projection();const pending=[],states=[];
  const controller=m.createRelatedRecordingsController({load:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),show:s=>states.push(s)});
  const first=controller.open("tla-0000000000000000"),second=controller.open(row.paired_record_id);
  pending[1].resolve(p);await second;pending[0].reject(Error("Old failure"));await first;
  assert.equal(states.at(-1).state,"ready");assert.equal(states.at(-1).recordId,row.paired_record_id);assert.equal(states.at(-1).records[0].record_id,row.record_id);
  const count=states.length,third=controller.open(row.paired_record_id);controller.clear();pending[2].resolve(p);await third;
  assert.equal(states.length,count+1);
});
test("optional real-time lookup reports failure and supports a later retry",async()=>{
  const {m,p}=await projection();let attempts=0;const states=[];
  const controller=m.createRelatedRecordingsController({load:async()=>{if(++attempts===1)throw Error("Unavailable");return p;},show:s=>states.push(s)});
  await controller.open(row.paired_record_id);assert.equal(states.at(-1).state,"unavailable");
  await controller.open(row.paired_record_id);assert.equal(states.at(-1).state,"ready");assert.equal(states.at(-1).records.length,1);
});
