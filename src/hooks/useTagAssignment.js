import { useCallback, useLayoutEffect, useRef } from "react";
import { useConfirm } from "../components/Confirm.jsx";
import { useToast } from "../components/Toast.jsx";
import { tagsPilot } from "../context/tagPilot.js";
import { keyForTags, readTags, planTagAssignments } from "../context/tagStudio.js";

// Personal tag preferences run only on a deliberate assignment. The existing
// task save remains the author of actual shared task mutations.
export function useTagAssignment(userId,workspaceId,tags,members=[]) {
  const confirm=useConfirm(),toast=useToast();
  const scope=useRef(null);
  useLayoutEffect(()=>{
    const key=keyForTags(userId,workspaceId);
    scope.current=key;
    return ()=>{scope.current=null};
  },[userId,workspaceId]);
  return useCallback(async (task,previousIds=[])=>{
    if(!tagsPilot||!workspaceId)return task;
    const key=keyForTags(userId,workspaceId);
    if(scope.current!==key)return null;
    const plan=planTagAssignments(readTags(key),tags,task,previousIds,members);
    if(plan.error){toast(plan.error,"error");return null;}
    if(plan.actions.length){
      if(!confirm)return null;
      const accepted=await confirm("Použít nastavené akce štítků? "+plan.actions.join(" · "),{confirmLabel:"Použít",confirmColor:"var(--accent)"});
      if(!accepted||scope.current!==key)return null;
    }
    return {...task,...plan.patch};
  },[userId,workspaceId,tags,members,confirm,toast]);
}
