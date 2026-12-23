// Klíče místního úložiště sdílené mezi obrazovkou a synchronizací.
export const tasksKey = (user, space) => "zentero:tasks:" + JSON.stringify([user, space]);
export const projectsKey = (user, space) => "zt:projects:" + JSON.stringify([user, space]);
export const dashboardKey = (user, space) => "zt:dashboard:v1:" + JSON.stringify([user, space]);
