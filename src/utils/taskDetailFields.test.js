import {describe,it,expect} from "vitest";
import {readWaitingContext,waitingPatch,formatEstimate,dueUrgency} from "./taskDetailFields.js";
describe("Detail úkolu",()=>{
 it("strukturované čekání zachová čitelný souhrn pro staré klienty a odstraní duplicity",()=>{
   const patch=waitingPatch(["Eva Malá","eva malá","Jan"],"Potvrzení");
   expect(patch.waitingFor).toBe("Eva Malá, Jan: Potvrzení");
   expect(readWaitingContext(patch)).toEqual({people:["Eva Malá","Jan"],reason:"Potvrzení"});
   expect(readWaitingContext({...patch,waitingFor:"Nový důvod od staršího klienta"})).toEqual({people:[],reason:"Nový důvod od staršího klienta"});
   expect(waitingPatch([],"")).toEqual({waitingFor:null,waitingContext:null});
 });
 it("oddělí odhad práce od termínu",()=>{expect(formatEstimate(90)).toBe("1 h 30 min");expect(formatEstimate(null)).toBe("Bez odhadu");expect(dueUrgency({dueDate:"2026-12-17",status:"todo"},"2026-12-18","2026-12-19")).toBe("late");expect(dueUrgency({dueDate:"2026-12-17",status:"done"},"2026-12-18","2026-12-19")).toBe("normal");});
});
