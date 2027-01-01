import {playersById, type Lineup, type Player} from "./draft";
import type {RunResult} from "./simulation";

export const roomSizes = [2, 4, 8, 16] as const;
export const turnSeconds = [20, 30, 45] as const;
export const roomLifetime = 4 * 60 * 60 * 1000;
export const validRoomCode = /^[A-HJ-NP-Z2-9]{7}$/;
export type SquadChange = "team" | "year";
export type SquadChanges = Record<SquadChange, boolean>;

export interface Seat {
  lineup: Lineup;
  ready: boolean;
  setupRevision?: number;
  confirmed: boolean;
  rerolls: number;
  cpu?: boolean;
}

// A season card has its own ID. Ownership follows the cricketer across all
// franchises and years, and only committed picks count, never CPU reserves.
export function draftedBy(seats: readonly Seat[]) {
  const taken = new Map<string, {player: Player; team: string}>();
  for (const {lineup} of seats) {
    for (const id of lineup.ids) {
      const player = playersById.get(id);
      if (player) taken.set(player.person, {player, team: lineup.name});
    }
  }
  return taken;
}

export interface Fixture {
  round: string;
  home: number;
  away: number;
  winner: number;
  result: RunResult;
}

export interface RoomState {
  code: string;
  revision: number;
  expires: number;
  size: typeof roomSizes[number];
  seconds: typeof turnSeconds[number];
  blind: boolean;
  locked: boolean;
  phase: "lobby" | "draft" | "confirm" | "finished";
  seats: Seat[];
  turn: number;
  turnAt: number;
  lastPick?: {team: number; id: string; position: number};
  squad?: string;
  changes?: SquadChanges;
  options?: Record<string, number[]>;
  fixtures: Fixture[];
}

export type RoomView = RoomState & {me: number; now: number};

export function roundName(size: number) {
  return size === 2 ? "Final" : size === 4 ? "Semifinal" : size === 8 ? "Quarterfinal" : "Round of 16";
}
