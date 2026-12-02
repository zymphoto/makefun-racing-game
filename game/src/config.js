// Sunset Sprint — every tuning number and colour in one place.
// The world is a 2400x1600 circuit; the renderer follows the car with a
// camera, so no rule below depends on the screen size. The playfield the
// HUD draws on is a fixed 1280x720 logical area.

export const FIELD = { width: 1280, height: 720 };
export const WORLD = { width: 2400, height: 1600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race; the finish line only counts after every checkpoint. */
export const LAPS = 3;

/** Track centreline control points (Catmull-Rom loop) in world coordinates. */
export const TRACK_POINTS = [
  [420, 1180], [700, 1330], [1080, 1360], [1480, 1300], [1820, 1380],
  [2060, 1180], [1980, 880], [2080, 560], [1860, 330], [1500, 260],
  [1180, 380], [900, 240], [560, 300], [380, 560], [520, 840],
  [360, 1020],
];
export const TRACK_HALF_WIDTH = 78;
export const CURB_WIDTH = 14;

/** Car tuning: px/s and radians. Speed shown as km/h is speed * KMH. */
export const CAR = {
  length: 46,
  width: 24,
  accel: 520,
  brake: 900,
  reverseMax: 180,
  maxSpeed: 640,
  offTrackMaxSpeed: 260,
  steerRate: 2.9,
  grip: 7.5,
  offTrackGrip: 3.2,
  drag: 0.35,
  /** km/h shown per px/s of speed. */
  kmh: 0.42,
};

export const COUNTDOWN = 3;

/** Checkpoints as fractions of the centreline loop (finish is 0/1). */
export const CHECKPOINTS = [0.25, 0.5, 0.75];

export const PALETTE = {
  sky: '#1b1035',
  grassA: '#2e7d46',
  grassB: '#2a6f3e',
  grassDark: '#256338',
  asphalt: '#3a3f4a',
  asphaltEdge: '#2c303a',
  curbRed: '#e23b3b',
  curbWhite: '#f5f2e8',
  line: '#f5f2e8',
  lineYellow: '#f7c948',
  car: '#ff5a3c',
  carDark: '#c22e18',
  carGlass: '#bfe8ff',
  carAccent: '#ffd23c',
  rival: '#3fa9f5',
  tree: '#1d5c2e',
  treeLight: '#2f8a44',
  sand: '#e8c97a',
  water: '#2f7fb8',
  grandstand: '#8a6fb8',
  panel: '#14101f',
  panelEdge: '#3d3358',
  text: '#fff7e8',
  muted: '#c9b8e8',
  gold: '#ffd23c',
  red: '#ff5a5a',
  green: '#7be495',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-sprint.best';
