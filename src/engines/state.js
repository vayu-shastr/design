const ORDER=["geometry","cad","clearance","mesh","fea","plyStress","failure","laminate","manufacturing","validation"];
export function createState(){
  return Object.fromEntries(ORDER.map((k,i)=>[k,{status:i===0?"LIVE":"UNSOLVED",revision:0,evidence:null}]));
}
export function invalidateFrom(state,node,reason="upstream change"){
  const i=ORDER.indexOf(node);
  if(i<0) throw new Error("Unknown state node: "+node);
  for(let n=i+1;n<ORDER.length;n++){
    const k=ORDER[n];
    state[k]={...state[k],status:"STALE",evidence:{reason,invalidatedBy:node,at:new Date().toISOString()}};
  }
  state[node]={...state[node],status:"LIVE",revision:(state[node].revision||0)+1};
  return state;
}
export function markSolved(state,node,evidence){
  if(!ORDER.includes(node)) throw new Error("Unknown state node: "+node);
  state[node]={...state[node],status:"SOLVED",revision:(state[node].revision||0)+1,evidence};
  return state;
}
export function markValidated(state,node,evidence){
  if(!ORDER.includes(node)) throw new Error("Unknown state node: "+node);
  state[node]={...state[node],status:"VALIDATED",revision:(state[node].revision||0)+1,evidence};
  return state;
}
export {ORDER as STATE_ORDER};
