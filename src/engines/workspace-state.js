export const WORKSPACE_SCHEMA="VYNDI_ENGINEERING_WORKSPACE_V1";
export function exportWorkspaceState(state){
  return {
    schema:WORKSPACE_SCHEMA,
    createdAt:new Date().toISOString(),
    state:JSON.parse(JSON.stringify(state))
  };
}
export function importWorkspaceState(payload){
  if(payload?.schema!==WORKSPACE_SCHEMA)throw new Error("unsupported workspace schema");
  if(!payload.state||typeof payload.state!=="object")throw new Error("workspace state missing");
  return JSON.parse(JSON.stringify(payload.state));
}
