/**
 * Who a walkie message goes to: one technician (their id), everyone ("all"), or everyone at
 * one location ("team:<location>"). Safe to use on the client.
 */
export const isBroadcast = (to: string) => to === "all" || to.startsWith("team:");
export const broadcastTeam = (to: string) => (to.startsWith("team:") ? to.slice(5) : null);
export const teamTarget = (location: string) => (location === "all" ? "all" : `team:${location}`);
/** Does a message sent to `to` reach this technician? */
export const reaches = (to: string, tech: { id: string; team: string }) => to === tech.id || to === "all" || to === `team:${tech.team}`;
