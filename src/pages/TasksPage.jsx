import TaskCollection from "./tasks/TaskCollection.jsx";
import React from "react";
import { useApp } from "../context/AppContext.jsx";


export default function TasksPage() {
  const { activeWorkspaceId, userId } = useApp();
  return <TaskCollection key={JSON.stringify([userId, activeWorkspaceId])} />;
}

