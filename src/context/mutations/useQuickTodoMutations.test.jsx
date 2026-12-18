// @vitest-environment jsdom
import React, { act, useState, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useQuickTodoMutations } from "./useQuickTodoMutations.js";
import * as service from "../../services/quickTodoService.js";

vi.mock("../../services/quickTodoService.js", () => ({ insertQuickTodo: vi.fn(), updateQuickTodoDB: vi.fn(), deleteQuickTodoDB: vi.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let container;
let latest;
const reportError = vi.fn();
const toast = vi.fn();
function Harness({ workspace }) {
  const [quickTodos, setQuickTodos] = useState([{id:"old",text:"Initially here",done:false}]);
  const mutations=useQuickTodoMutations({quickTodos,setQuickTodos,userId:"editor",activeWorkspaceId:workspace,reportError,toast});
  useLayoutEffect(()=>{latest={...mutations,quickTodos,setQuickTodos};},[mutations,quickTodos,setQuickTodos]);
  return null;
}
function deferred() {
  let reject;
  const promise = new Promise((_, no) => { reject=no; });
  return {promise,reject};
}
async function mount(workspace) {
  if (!root) {container=document.createElement("div");document.body.appendChild(container);root=createRoot(container);}
  await act(async()=>root.render(<Harness workspace={workspace}/>));
}
afterEach(async()=>{if(root){await act(async()=>root.unmount());container.remove();root=null;}vi.clearAllMocks();});
describe("Rychlý seznam a workspace",()=>{
  it("po odmítnutí starého zápisu neobnoví data do nového prostoru",async()=>{
    const pending=deferred();service.updateQuickTodoDB.mockReturnValueOnce(pending.promise);
    await mount("a");let result;
    await act(async()=>{result=latest.archiveQuickTodo("old");});
    expect(service.updateQuickTodoDB).toHaveBeenCalledWith("old",{done:true},"a");
    await mount("b");await act(async()=>latest.setQuickTodos([{id:"new",text:"New workspace",done:false}]));
    await act(async()=>{pending.reject(new Error("denied"));await result;});
    expect(latest.quickTodos.map(q=>q.id)).toEqual(["new"]);
    expect(reportError).not.toHaveBeenCalled();
  });
  it("neúspěšný zápis jedné položky nepřepíše jinou přidanou položku",async()=>{
    const pending=deferred();service.updateQuickTodoDB.mockReturnValueOnce(pending.promise);service.insertQuickTodo.mockResolvedValueOnce({id:"created"});
    await mount("a");let result,created;
    await act(async()=>{result=latest.updateQuickTodo("old",{text:"Changed"});});
    await act(async()=>{created=latest.addQuickTodo("New");await created.committed;});
    await act(async()=>{pending.reject(new Error("denied"));await result;});
    expect(latest.quickTodos.map(q=>q.text)).toEqual(["New","Initially here"]);
  });
});
