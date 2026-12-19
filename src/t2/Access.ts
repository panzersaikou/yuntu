import type { Prefs } from "../indoor/plan";

export type Point = { lng: number; lat: number };
export type Place = {
  id: string;
  name: string;
  address: string;
  location: Point;
};
type Mode = "driving" | "transit" | "walking";
export type RoadStep = {
  mode: Mode;
  instruction: string;
  distance_m: number | null;
  duration_s: number | null;
  polyline: Point[];
};
export type AccessLeg = {
  provider: "amap" | "demo";
  travel: Mode | "taxi";
  entry: Prefs["origin"];
  crs: "GCJ-02";
  mode: Mode;
  origin: Place;
  destination: Place;
  departure_at: string;
  arrival_at: string;
  distance_m: number;
  duration_s: number;
  steps: RoadStep[];
  polyline: Point[];
};
