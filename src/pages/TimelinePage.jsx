import WorkPlan from "./plan/WorkPlan.jsx";
import React from "react";
import { useApp } from "../context/AppContext.jsx";


export default function TimelinePage() {
  const app = useApp();
  return <WorkPlan key={JSON.stringify([app.userId,app.activeWorkspaceId])} app={app} />;
}
