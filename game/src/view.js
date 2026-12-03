// Velocity Circuit — view constants: the screen size and the chase-camera zoom.
// One place owns these numbers so the renderer and the race loop agree on what
// the player can see: a zoomed-in chase view, close enough that the cars read
// as race cars (not dots on a map) while still showing the road ahead.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// How much the world is magnified on screen. At 1.45 the player car is ~38 px
// long on a 1280 px frame and roughly 600 px of road ahead stays visible —
// enough to brake for a corner you can see coming, tight enough that speed,
// drift and the pack beside you are visible in a single screenshot.
export const CAMERA_ZOOM = 1.45;
