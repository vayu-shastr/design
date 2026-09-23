import {loftBlend} from "./tube-loft.js";

const clamp01=value=>Math.max(0,Math.min(1,Number(value)));

export const FRAME_MEMBER_LIBRARY=Object.freeze({
  DOWN_TUBE:Object.freeze({
    label:"Down tube",
    shortLabel:"DT",
    surfaceIds:["DOWN_TUBE"],
    authority:"CONTROLLED_K75_SECTION_FAMILY",
    sections:null
  }),
  TOP_TUBE:Object.freeze({
    label:"Top tube",
    shortLabel:"TT",
    surfaceIds:["TOP_TUBE"],
    authority:"DEVELOPMENT_SURFACE",
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:70.4,thickness:22,exponent:2.7,rotationDeg:0},
      {station:1,family:"SUPERELLIPSE",chord:80,thickness:25,exponent:2.8,rotationDeg:0}
    ]
  }),
  SEAT_TUBE:Object.freeze({
    label:"Seat tube",
    shortLabel:"ST",
    surfaceIds:["SEAT_TUBE"],
    authority:"DEVELOPMENT_SURFACE",
    sections:[
      {station:0,family:"KAMM_NACA",chord:84,thickness:28,lambda:.75,exponent:2.5,rotationDeg:0},
      {station:1,family:"KAMM_NACA",chord:66,thickness:22,lambda:.75,exponent:2.5,rotationDeg:0}
    ]
  }),
  HEAD_TUBE:Object.freeze({
    label:"Head tube",
    shortLabel:"HT",
    surfaceIds:["HEAD_TUBE"],
    authority:"DEVELOPMENT_SURFACE",
    sections:[
      {station:0,family:"ELLIPSE",chord:50,thickness:46,lambda:1,exponent:2,rotationDeg:0},
      {station:1,family:"ELLIPSE",chord:48,thickness:44,lambda:1,exponent:2,rotationDeg:0}
    ]
  }),
  CHAINSTAY:Object.freeze({
    label:"Chainstay pair",
    shortLabel:"CS",
    surfaceIds:["CHAINSTAY_L","CHAINSTAY_R"],
    authority:"DEVELOPMENT_SURFACE",
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:17,thickness:11,exponent:2.6,rotationDeg:0},
      {station:1,family:"SUPERELLIPSE",chord:25,thickness:16,exponent:2.8,rotationDeg:0}
    ]
  }),
  SEATSTAY:Object.freeze({
    label:"Seatstay pair",
    shortLabel:"SS",
    surfaceIds:["SEATSTAY_L","SEATSTAY_R"],
    authority:"DEVELOPMENT_SURFACE",
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:14,thickness:9,exponent:2.5,rotationDeg:0},
      {station:1,family:"SUPERELLIPSE",chord:20,thickness:12,exponent:2.7,rotationDeg:0}
    ]
  }),
  FORK:Object.freeze({
    label:"Fork blades",
    shortLabel:"FK",
    surfaceIds:["FORK_BLADE_L","FORK_BLADE_R","FORK_CROWN"],
    authority:"DEVELOPMENT_SURFACE",
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:30,thickness:17,exponent:2.7,rotationDeg:0},
      {station:.6,family:"SUPERELLIPSE",chord:24,thickness:14,exponent:2.6,rotationDeg:0},
      {station:1,family:"SUPERELLIPSE",chord:18,thickness:11,exponent:2.5,rotationDeg:0}
    ]
  }),
  SEATPOST:Object.freeze({
    label:"Seatpost",
    shortLabel:"SP",
    surfaceIds:["SEATPOST"],
    authority:"COMPONENT_ENVELOPE",
    sections:[
      {station:0,family:"ELLIPSE",chord:27.2,thickness:27.2,lambda:1,exponent:2,rotationDeg:0},
      {station:1,family:"ELLIPSE",chord:27.2,thickness:27.2,lambda:1,exponent:2,rotationDeg:0}
    ]
  })
});

const SURFACE_TO_MEMBER=new Map(
  Object.entries(FRAME_MEMBER_LIBRARY).flatMap(([member,spec])=>spec.surfaceIds.map(id=>[id,member]))
);

export function canonicalMemberId(id){
  const key=String(id||"").toUpperCase();
  return FRAME_MEMBER_LIBRARY[key]?key:(SURFACE_TO_MEMBER.get(key)||key);
}

export function memberLabel(id){
  const key=canonicalMemberId(id);
  return FRAME_MEMBER_LIBRARY[key]?.label||String(id||"Frame member");
}

function mix(a,b,t){
  return Number(a)+(Number(b)-Number(a))*t;
}

function normalizedSection(section){
  return {
    station:clamp01(section.station),
    family:section.family||"ELLIPSE",
    chord:Number(section.chord),
    thickness:Number(section.thickness),
    lambda:Number(section.lambda??.75),
    exponent:Number(section.exponent??2.5),
    rotationDeg:Number(section.rotationDeg??0)
  };
}

function interpolateSections(sections,station,mode="C2"){
  const controls=sections.map(normalizedSection).sort((a,b)=>a.station-b.station);
  const t=clamp01(station);
  if(t<=controls[0].station)return {...controls[0],station:t};
  if(t>=controls.at(-1).station)return {...controls.at(-1),station:t};
  for(let i=0;i<controls.length-1;i++){
    const a=controls[i],b=controls[i+1];
    if(t>=a.station&&t<=b.station){
      const raw=(t-a.station)/(b.station-a.station);
      const q=mode==="LINEAR"?raw:loftBlend(raw,"C2");
      const family=raw<.5?a.family:b.family;
      return {
        station:t,
        family,
        chord:mix(a.chord,b.chord,q),
        thickness:mix(a.thickness,b.thickness,q),
        lambda:mix(a.lambda,b.lambda,q),
        exponent:mix(a.exponent,b.exponent,q),
        rotationDeg:mix(a.rotationDeg,b.rotationDeg,q)
      };
    }
  }
  throw new Error("member section interpolation failed");
}

export function memberSectionSpec(memberId,station,baseline){
  const member=canonicalMemberId(memberId);
  const t=clamp01(station);
  if(member==="DOWN_TUBE"){
    if(!baseline?.k75?.section_morph?.length)throw new Error("K75 baseline section controls unavailable");
    const sections=baseline.k75.section_morph.map(row=>({
      station:Number(row[0]),
      family:"KAMM_NACA",
      chord:Number(row[1]),
      thickness:Number(row[2]),
      lambda:Number(baseline.k75.lambda),
      exponent:2.5,
      rotationDeg:0
    }));
    return interpolateSections(sections,t,"LINEAR");
  }
  const spec=FRAME_MEMBER_LIBRARY[member];
  if(!spec?.sections)throw new Error("unsupported frame member: "+member);
  return interpolateSections(spec.sections,t);
}

export function createMemberDrafts(baseline,station=.35){
  return Object.fromEntries(Object.keys(FRAME_MEMBER_LIBRARY).map(member=>[
    member,
    {member,station:clamp01(station),profile:memberSectionSpec(member,station,baseline),dirty:false}
  ]));
}

export function updateMemberDraft(drafts,memberId,nextDraft){
  const member=canonicalMemberId(memberId);
  if(!FRAME_MEMBER_LIBRARY[member])throw new Error("unsupported frame member: "+member);
  const previous=drafts?.[member]||{};
  const next=nextDraft||{};
  const profile=next.profile??previous.profile;
  if(!profile)throw new Error("member draft profile unavailable: "+member);
  return {
    ...(drafts||{}),
    [member]:{
      ...previous,
      ...next,
      member,
      station:clamp01(next.station??previous.station??0),
      profile:{...profile}
    }
  };
}

export function withMemberSectionOverride(memberId,sections,override){
  if(!override?.profile)return sections.map(s=>({...s}));
  const member=canonicalMemberId(memberId);
  const t=clamp01(override.station);
  const p=override.profile;
  const injected={
    station:t,
    family:p.family,
    chord:Number(p.chord),
    thickness:Number(p.thickness),
    lambda:Number(p.lambda??.75),
    exponent:Number(p.exponent??2.5),
    rotationDeg:Number(p.rotationDeg??0),
    authority:override.authorityMatch?"CONTROLLED_REFERENCE":"DEVELOPMENT_OVERRIDE",
    member
  };
  return [
    ...sections.filter(s=>Math.abs(Number(s.station)-t)>1e-7).map(s=>({...s})),
    injected
  ].sort((a,b)=>a.station-b.station);
}

export function profileMatchesSpec(profile,spec,tolerance=.02){
  if(!profile||!spec||profile.family!==spec.family)return false;
  const close=(a,b,t=tolerance)=>Math.abs(Number(a)-Number(b))<=t;
  return close(profile.chord,spec.chord)
    &&close(profile.thickness,spec.thickness)
    &&close(profile.lambda??.75,spec.lambda??.75,.001)
    &&close(profile.exponent??2.5,spec.exponent??2.5,.01)
    &&close(profile.rotationDeg??0,spec.rotationDeg??0,.01);
}
