import {describe,it,expect,vi,beforeEach} from "vitest";
import {writeTrash} from "./trashService.js";
const mocks=vi.hoisted(()=>{
 const query={};
 for(const fn of ["update","delete","eq","select"])query[fn]=vi.fn(()=>query);
 query.single=vi.fn(async()=>({data:{id:"t",updated_at:"2026-12-18T10:00:00Z"}}));
 return {query,from:vi.fn(()=>query)};
});
vi.mock("../supabase.js",()=>({supabase:{from:mocks.from}}));
beforeEach(()=>vi.clearAllMocks());
describe("server-confirmed trash",()=>{
 it("restores only a deleted task in the current workspace",async()=>{
  const result=await writeTrash({type:"tasks",id:"t",workspaceId:"w",action:"restore"});
  expect(result.ok).toBe(true);
  expect(mocks.query.eq.mock.calls).toEqual([["id","t"],["workspace_id","w"],["status","deleted"]]);
  expect(mocks.query.update).toHaveBeenCalledWith(expect.objectContaining({status:"todo",completed_at:null}));
 });
 it("deletes only an item still in trash, without detaching links first",async()=>{
  await writeTrash({type:"projects",id:"t",workspaceId:"w",action:"delete"});
  expect(mocks.from).toHaveBeenCalledTimes(1);
  expect(mocks.query.eq.mock.calls).toContainEqual(["status","deleted"]);
  expect(mocks.query.update).not.toHaveBeenCalled();
 });
 it("undo checks the exact server version and refuses missing row",async()=>{
  mocks.query.single.mockResolvedValueOnce({data:null,error:null});
  await expect(writeTrash({type:"notes",id:"t",workspaceId:"w",action:"undo",restoredAt:"version"})).rejects.toThrow();
  expect(mocks.query.eq.mock.calls).toContainEqual(["updated_at","version"]);
  expect(mocks.query.eq.mock.calls).toContainEqual(["status","draft"]);
 });
});
